import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buildAasCatalog } from '../tools/build-aas-catalog.mjs';
import { normalizeAasCatalog } from '../lib/core.js';

const goodMd = (name) => `---\nname: ${name}\ndescription: ${name} does a useful thing.\n---\n\n# ${name}\n`;
const badMd = '---\nname: Bad_Name\ndescription: legacy\nrisk: high\n---\n\nbody\n';

async function fixtureRepo(t) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'aas-build-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const files = {
    'skills_index.json': JSON.stringify([
      { id: 'good-one', path: 'skills/good-one', category: 'design', name: 'Good One', description: 'Good description', risk: 'low', source: 'community', date_added: '2026-02-27', license: 'MIT', tags: ['design'] },
      { id: 'nested/two', path: 'skills/nested/good-two', category: 'design', name: 'Good Two', description: '', risk: 'unknown', source: 'unknown', date_added: null, license: 'NOASSERTION' },
      { id: 'bad-name', path: 'skills/bad-name', category: 'design', name: 'Bad Name', description: 'Bad one', risk: 'high', source: 'community', date_added: null, license: 'MIT' },
      { id: 'dup-name', path: 'skills/dup-name', category: 'design', name: 'Duplicate', description: 'Same internal name', risk: 'low', source: 'community', date_added: null, license: 'MIT' },
      { id: 'escape', path: 'skills/../escape', category: 'design', name: 'Escape', description: 'x', risk: 'low', source: 'community', date_added: null, license: 'MIT' },
      { id: 'missing-file', path: 'skills/missing-file', category: 'design', name: 'Missing File', description: 'x', risk: 'low', source: 'community', date_added: null, license: 'MIT' },
    ]),
    'data/editorial-bundles.json': JSON.stringify({ bundles: [
      { id: 'essentials', name: 'Essentials', description: 'Core pack', skills: [{ id: 'good-one', summary: 's' }, { id: 'bad-name', summary: 's' }] },
      { id: 'other', name: 'Other', description: '', skills: [{ id: 'nested/two', summary: 's' }, { id: 'ghost', summary: 's' }] },
    ] }),
    'package.json': JSON.stringify({ version: '23.5.0' }),
    'skills/good-one/SKILL.md': goodMd('good-one'),
    'skills/good-one/LICENSE': 'MIT License\n',
    'skills/nested/good-two/SKILL.md': goodMd('good-two'),
    'skills/bad-name/SKILL.md': badMd,
    'skills/dup-name/SKILL.md': goodMd('good-one'),
    'skills/missing-file/README.md': '# no skill file\n',
  };
  for (const [rel, text] of Object.entries(files)) {
    const abs = path.join(dir, ...rel.split('/'));
    await fsp.mkdir(path.dirname(abs), { recursive: true });
    await fsp.writeFile(abs, text, 'utf8');
  }
  return dir;
}

test('buildAasCatalog: validates SKILL.md per entry, enriches bundles and reports blocked reasons', async (t) => {
  const repoDir = await fixtureRepo(t);
  const raw = await buildAasCatalog({ repoDir, now: () => Date.parse('2026-12-28T00:00:00.000Z') });
  assert.equal(raw.schemaVersion, 1);
  assert.equal(raw.generatedAt, '2026-12-28T00:00:00.000Z');
  assert.deepEqual(raw.upstream, { repo: 'sickn33/agentic-awesome-skills', branch: 'main', version: '23.5.0' });
  const byId = Object.fromEntries(raw.skills.map((s) => [s.id, s]));
  assert.equal(raw.skills.length, 6);
  assert.equal(byId['aas:good-one'].installable, true);
  assert.equal(byId['aas:good-one'].installName, 'good-one');
  assert.equal(byId['aas:good-one'].license, 'MIT');
  assert.deepEqual(byId['aas:good-one'].bundles, ['essentials']);
  assert.equal(byId['aas:nested/two'].installable, true);
  assert.equal(byId['aas:nested/two'].installName, 'good-two');
  assert.equal(byId['aas:nested/two'].license, '');
  assert.equal(byId['aas:nested/two'].description, 'good-two does a useful thing.');
  assert.equal(byId['aas:bad-name'].installable, false);
  assert.equal(byId['aas:bad-name'].blockedReason, 'invalid-skill');
  assert.match(byId['aas:bad-name'].blockedDetail, /Bad_Name/);
  assert.equal(byId['aas:dup-name'].installable, false);
  assert.equal(byId['aas:dup-name'].blockedReason, 'duplicate-name');
  assert.equal(byId['aas:escape'].blockedReason, 'bad-path');
  assert.equal(byId['aas:missing-file'].blockedReason, 'missing-skill-file');
  assert.equal(raw.meta.totalSkills, 6);
  assert.equal(raw.meta.installableCount, 2);
  assert.deepEqual(raw.bundles.find((b) => b.id === 'essentials').skillIds, ['aas:good-one', 'aas:bad-name']);
  assert.deepEqual(raw.categories.map((c) => c.slug), ['design']);
  assert.equal(raw.categories[0].skillCount, 6);
  const canon = normalizeAasCatalog(raw);
  assert.equal(canon.skills.filter((s) => s.installMode === 'direct').length, 2);
  assert.equal(canon.collections.find((c) => c.slug === 'other').skillIds.join(','), 'aas:nested/two');
  const bad = canon.skills.find((s) => s.id === 'aas:bad-name');
  assert.equal(bad.installMode, 'unavailable');
  assert.match(bad.blockedDetail, /Bad_Name/);
});
