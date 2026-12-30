import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  normalizeAasCatalog,
  normalizeAnthropicCatalog,
  normalizeCatalog,
} from '../lib/core.js';
import { getQiaomuZh, getAasZh } from '../lib/zh-overlay.js';
import {
  clearPermissionAuditCache,
  getPermissionAudit,
  permissionFor,
} from '../lib/permission-audit.js';

const readJson = (file) => JSON.parse(readFileSync(new URL('../' + file, import.meta.url), 'utf8'));
const audit = readJson('data/permission-audit.json');
const auditEntries = Object.entries(audit.skills);
const cjk = /[\u3400-\u9fff]/;

test('permission audit: six defined levels, required colors, and complete packable coverage', () => {
  assert.equal(audit.schemaVersion, 1);
  assert.deepEqual(audit.levels.map((level) => level.level), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(audit.levels.map((level) => level.color), ['white', 'green', 'yellow', 'yellow', 'yellow', 'red']);
  assert.equal(auditEntries.length, 4316);
  const counts = { aas: 0, anthropic: 0, qiaomu: 0 };
  for (const [id, entry] of auditEntries) {
    if (id.startsWith('aas:')) counts.aas += 1;
    else if (id.startsWith('anthropic:')) counts.anthropic += 1;
    else counts.qiaomu += 1;
    assert.ok(Number.isInteger(entry.level) && entry.level >= 0 && entry.level <= 5, `${id} has a level from 0 to 5`);
    assert.ok(typeof entry.scope === 'string' && entry.scope.trim() !== '', `${id} has a permission scope`);
    assert.match(entry.scope, cjk, `${id} permission scope is written in Chinese`);
    assert.match(audit.basis, /静态/);
    assert.match(audit.basis, /不是安全/);
  }
  assert.deepEqual(counts, { aas: 3977, anthropic: 18, qiaomu: 321 });
});

test('permission audit lookup is cached, read-only and falls back to no assessment', () => {
  clearPermissionAuditCache();
  const first = getPermissionAudit();
  assert.equal(first.levels.length, 6);
  const known = auditEntries.find(([id]) => id.startsWith('aas:'))[0];
  const raw = audit.skills[known];
  assert.deepEqual(permissionFor(known), {
    level: raw.level,
    scope: raw.scope,
    color: audit.levels[raw.level].color,
    impact: audit.levels[raw.level].impact,
  });
  assert.equal(permissionFor('unknown:not-in-snapshot'), null);
  assert.equal(permissionFor(''), null);
  assert.equal(permissionFor(null), null);
});

test('normalizers attach permission level, color and scope to packable entries only', () => {
  const aas = normalizeAasCatalog(readJson('data/aas-catalog.json'));
  const anthropic = normalizeAnthropicCatalog(readJson('data/anthropic-catalog.json'));
  for (const skill of [...aas.skills, ...anthropic.skills]) {
    const expected = audit.skills[skill.id];
    if (skill.installMode === 'direct') {
      assert.ok(expected, `${skill.id} is present in the permission audit`);
      assert.equal(skill.permissionLevel, expected.level);
      assert.equal(skill.permissionScope, expected.scope);
      assert.equal(skill.permissionLevelColor, audit.levels[expected.level].color);
    } else {
      assert.equal(skill.permissionLevel, null, `${skill.id} is not assessed when unavailable`);
      assert.equal(skill.permissionScope, '');
      assert.equal(skill.permissionLevelColor, '');
    }
  }
  // Canonical output can be normalized again without dropping the permission fields.
  assert.deepEqual(normalizeAasCatalog(aas).skills, aas.skills);
  assert.deepEqual(normalizeAnthropicCatalog(anthropic).skills, anthropic.skills);

  const qiaomuZh = getQiaomuZh().skills;
  const qiaomuIds = auditEntries.map(([id]) => id).filter((id) => !id.startsWith('aas:') && !id.startsWith('anthropic:'));
  assert.equal(qiaomuIds.length, 321);
  const raw = {
    meta: { title: 'Skill 推荐网' },
    categories: [],
    collections: [],
    trending: [],
    skills: qiaomuIds.map((id) => ({
      id,
      name: qiaomuZh[id].name,
      description: qiaomuZh[id].description,
      githubRawUrl: 'https://raw.githubusercontent.com/example/repo/main/skills/example/SKILL.md',
    })),
  };
  const qiaomu = normalizeCatalog(raw);
  for (const skill of qiaomu.skills) {
    assert.equal(skill.permissionLevel, audit.skills[skill.id].level);
    assert.equal(skill.permissionScope, audit.skills[skill.id].scope);
    assert.equal(skill.permissionLevelColor, audit.levels[audit.skills[skill.id].level].color);
  }
  assert.deepEqual(normalizeCatalog(qiaomu).skills, qiaomu.skills);
});

test('every packable skill has a non-empty Chinese description in the Chinese catalog', () => {
  const aas = normalizeAasCatalog(readJson('data/aas-catalog.json'));
  const anthropic = normalizeAnthropicCatalog(readJson('data/anthropic-catalog.json'));
  for (const skill of [...aas.skills, ...anthropic.skills]) {
    if (skill.installMode !== 'direct') continue;
    assert.ok(skill.descriptionZh && skill.descriptionZh.trim() !== '', `${skill.id} has descriptionZh`);
    assert.match(skill.descriptionZh, cjk, `${skill.id} Chinese description contains Chinese text`);
  }

  const qiaomuZh = getQiaomuZh().skills;
  const aasZh = getAasZh().skills;
  for (const [id, entry] of auditEntries) {
    if (id.startsWith('aas:')) {
      const overlay = aasZh[id.slice(4)];
      assert.ok(overlay && cjk.test(String(overlay.descriptionZh || '')), `${id} overlay has a Chinese description`);
    } else if (!id.startsWith('anthropic:')) {
      const overlay = qiaomuZh[id];
      assert.ok(overlay && cjk.test(String(overlay.descriptionZh || '')), `${id} overlay has a Chinese description`);
      assert.ok(typeof overlay.description === 'string' && overlay.description.trim() !== '', `${id} overlay keeps its source text for exact matching`);
    }
  }
});
