import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import { normalizeCatalog, normalizeAasCatalog } from '../lib/core.js';
import { getAasZh, getQiaomuZh, matchedZh } from '../lib/zh-overlay.js';
import { collectAasJobs, collectQiaomuJobs, buildOverlays } from '../tools/translate-catalog-zh.mjs';

const aasZh = getAasZh();
const qiaomuZh = getQiaomuZh();
const AAS_SKILL_ID_FOR_TEST = 'brainstorming';
const AAS_ENTRY = aasZh.skills[AAS_SKILL_ID_FOR_TEST];
const CAT = aasZh.categories.design;
const BUNDLE = aasZh.bundles.essentials;
const Q_ID = 'install:react:vercel-labs-agent-skills-vercel-react-best-practices';
const Q_ENTRY = qiaomuZh.skills[Q_ID];

test('zh overlay: shipped overlays exist and matchedZh only trusts an exact original-text match', () => {
  assert.ok(AAS_ENTRY && AAS_ENTRY.titleZh && AAS_ENTRY.descriptionZh, 'shipped AAS overlay has a translated entry');
  assert.ok(Q_ENTRY && Q_ENTRY.titleZh && Q_ENTRY.descriptionZh, 'shipped qiaomu overlay has a translated entry');
  assert.equal(matchedZh(AAS_ENTRY, 'title', AAS_ENTRY.title, 'titleZh'), AAS_ENTRY.titleZh);
  assert.equal(matchedZh(AAS_ENTRY, 'description', AAS_ENTRY.description, 'descriptionZh'), AAS_ENTRY.descriptionZh);
  assert.equal(matchedZh(AAS_ENTRY, 'title', 'Upstream renamed this skill', 'titleZh'), '', 'stale overlay is ignored');
  assert.equal(matchedZh(undefined, 'title', 'x', 'titleZh'), '');
  assert.equal(matchedZh({ title: 'x', titleZh: '' }, 'title', 'x', 'titleZh'), '');
});

test('normalizeAasCatalog: attaches Chinese display copy and category/bundle labels from the overlay', () => {
  const raw = {
    schemaVersion: 1,
    generatedAt: '2026-12-27T00:00:00.000Z',
    categories: [{ slug: 'design', name: CAT.name, skillCount: 1 }],
    bundles: [{ id: 'essentials', name: BUNDLE.name, description: BUNDLE.description, skillIds: ['aas:brainstorming'] }],
    skills: [
      { id: 'aas:brainstorming', rawId: 'brainstorming', title: AAS_ENTRY.title, description: AAS_ENTRY.description, path: 'skills/brainstorming', category: 'design', risk: 'critical', source: 'community', dateAdded: '2026-02-27', license: 'MIT', licenseSource: 'obra/superpowers', licenseAttribution: 'Adapted from obra/superpowers', tags: ['design'], installName: 'brainstorming', installable: true, blockedReason: '', blockedDetail: '', bundles: ['essentials'] },
    ],
  };
  const c = normalizeAasCatalog(raw);
  const s = c.skills[0];
  assert.equal(s.titleZh, AAS_ENTRY.titleZh);
  assert.equal(s.descriptionZh, AAS_ENTRY.descriptionZh);
  assert.equal(s.summaryZh, AAS_ENTRY.descriptionZh);
  assert.equal(c.categories[0].nameZh, CAT.nameZh);
  assert.equal(s.categoryNameZh, CAT.nameZh);
  assert.equal(c.collections[0].nameZh, BUNDLE.nameZh);
  assert.equal(c.collections[0].descriptionZh, BUNDLE.descriptionZh);
  assert.equal(s.name, AAS_ENTRY.title, 'original English title is kept');
  assert.equal(s.description, AAS_ENTRY.description, 'original description is kept');
  // idempotent on canonical output, including overlay fields
  const twice = normalizeAasCatalog(c);
  assert.deepEqual(twice.skills, c.skills);
  assert.deepEqual(twice.collections, c.collections);
  // upstream text change invalidates the cached translation instead of showing a stale one
  const changed = normalizeAasCatalog({ ...raw, skills: [{ ...raw.skills[0], title: 'Brainstorming v2', description: 'Brand new upstream copy.' }] });
  assert.equal(changed.skills[0].titleZh, '');
  assert.equal(changed.skills[0].descriptionZh, '');
  assert.equal(changed.skills[0].summaryZh, '');
});

test('normalizeCatalog: qiaomu entries gain missing Chinese copy from the overlay without touching existing Chinese fields', () => {
  const raw = {
    meta: { title: 'Skill 推荐网' },
    categories: [{ slug: 'install-react', name: 'React' }],
    skills: [
      { id: Q_ID, name: Q_ENTRY.name, description: Q_ENTRY.description, collection: 'install', sourceLabel: '安装热度榜', categorySlug: 'install-react', categoryName: 'React', githubRawUrl: 'https://raw.githubusercontent.com/x/y/main/skills/a/SKILL.md' },
      { id: 'community:ai:already-zh', name: 'already-zh', description: '已经写好的中文简介', summaryZh: '原有中文摘要', collection: 'community', sourceLabel: '社区榜', categorySlug: 'install-react', categoryName: 'React', githubRawUrl: 'https://raw.githubusercontent.com/x/y/main/skills/b/SKILL.md' },
    ],
    trending: [],
    collections: [],
  };
  const c = normalizeCatalog(raw);
  const a = c.skills.find((s) => s.id === Q_ID);
  assert.equal(a.titleZh, Q_ENTRY.titleZh);
  assert.equal(a.descriptionZh, Q_ENTRY.descriptionZh);
  assert.equal(a.name, Q_ENTRY.name);
  assert.equal(a.description, Q_ENTRY.description);
  const b = c.skills.find((s) => s.id === 'community:ai:already-zh');
  assert.equal(b.summaryZh, '原有中文摘要', 'existing Chinese summary is never overridden');
  assert.equal(b.descriptionZh, '');
  const changed = normalizeCatalog({ ...raw, skills: [{ ...raw.skills[0], description: 'Totally different upstream copy' }] });
  assert.equal(changed.skills[0].descriptionZh, '');
  assert.equal(changed.skills[0].titleZh, Q_ENTRY.titleZh, 'title still matches its own original text');
});

test('translate script: job collection dedupes, skips CJK, and buildOverlays emits originals alongside translations', () => {
  const aas = {
    skills: [
      { rawId: 'alpha', id: 'aas:alpha', title: 'Alpha Tool', description: '已经中文的简介' },
      { rawId: 'alpha', id: 'aas:alpha', title: 'Alpha Tool', description: 'Does things.' },
    ],
    categories: [{ slug: 'x', name: 'X' }],
    bundles: [{ id: 'b1', name: 'Bundle One', description: 'Bundle desc' }],
  };
  const jobs = collectAasJobs(aas);
  assert.deepEqual(jobs.map((j) => j.kind + ':' + j.text), ['title:Alpha Tool', 'desc:Does things.', 'title:X', 'title:Bundle One', 'desc:Bundle desc']);
  const qjobs = collectQiaomuJobs({ catalog: { skills: [{ name: 'Alpha Tool', description: '已经中文' }], categories: [], collections: [] } });
  assert.deepEqual(qjobs.map((j) => j.kind + ':' + j.text), ['title:Alpha Tool']);
  const key = (role, text) => role + ':' + crypto.createHash('sha256').update(text, 'utf8').digest('hex');
  const cache = {
    [key('title', 'Alpha Tool')]: '阿尔法工具',
    [key('desc', 'Does things.')]: '做事情。',
    [key('title', 'X')]: 'X',
    [key('title', 'Bundle One')]: '组合一',
    [key('desc', 'Bundle desc')]: '合集说明',
    [key('title', 'Alpha Tool')]: '阿尔法工具',
    [key('desc', '已经中文的简介')]: 'SHOULD NOT BE USED',
  };
  const out = buildOverlays({ aas, qiaomu: { skills: [{ id: 'q1', name: 'Alpha Tool', description: '已经中文的简介' }], categories: [], collections: [] }, cache });
  assert.equal(out.aasOverlay.skills.alpha.title, 'Alpha Tool');
  assert.equal(out.aasOverlay.skills.alpha.titleZh, '阿尔法工具');
  assert.equal(out.aasOverlay.skills.alpha.description, 'Does things.');
  assert.equal(out.aasOverlay.skills.alpha.descriptionZh, '做事情。');
  assert.deepEqual(out.aasOverlay.categories, {}, 'an identical label is not stored as a translation');
  assert.equal(out.aasOverlay.bundles.b1.nameZh, '组合一');
  assert.equal(out.aasOverlay.bundles.b1.descriptionZh, '合集说明');
  assert.equal(out.qiaomuOverlay.skills.q1.titleZh, '阿尔法工具');
  assert.equal(out.qiaomuOverlay.skills.q1.descriptionZh, undefined, 'already-Chinese description is never overridden');
});

test('client: language toggle, original mode and permission label helpers are present', async () => {
  const src = await fsp.readFile(new URL('../client.js', import.meta.url), 'utf8');
  for (const key of ['aria.lang', 'lang.zh', 'lang.original', 'translated.note', 'translated.heroNote', 'permission.badge', 'permission.scopeTitle', 'permission.disclaimer', 'fact.permission', 'permission.impact.0', 'permission.impact.1', 'permission.impact.2', 'permission.impact.3', 'permission.impact.4', 'permission.impact.5']) {
    assert.ok(src.includes("'" + key + "':"), 'missing locale key ' + key);
  }
  assert.match(src, /'lang\.zh': '中文'/);
  assert.match(src, /'lang\.original': '原文'/);
  assert.match(src, /'translated\.note': '机器翻译，仅供参考，原文为准。'/);
  assert.match(src, /function hasCjk\(value\)/);
  assert.match(src, /function displayTitle\(skill, showOriginal\)/);
  assert.match(src, /function cardValue\(skill, lang, showOriginal\)/);
  assert.match(src, /function cardFit\(skill, lang, showOriginal\)/);
  assert.match(src, /var originState = useState\(false\);\s+var showOriginal = originState\[0\], setShowOriginal = originState\[1\];/);
  assert.match(src, /'data-lang-mode': 'zh'/);
  assert.match(src, /'data-lang-mode': 'original'/);
  assert.match(src, /function permissionLevel\(value\)/);
  assert.match(src, /function permissionColorClass\(level\)/);
  assert.match(src, /function permissionLabel\(level\)/);
  assert.doesNotMatch(src, /risk\.level\.|fact\.risk|risk\.badge|function riskText|skill\.risk/);
  assert.match(src, /showOriginal \? skill\.name : \(skill\.titleZh \|\| skill\.name\)/);
  assert.match(src, /h\('h1', \{ className: 'sm-detail-title' \}, displayTitle\(skill, showOriginal\)\)/);
  assert.match(src, /sm-translated-note/);
  assert.match(src, /h\('h1', \{ className: 'sm-col-title' \}, showOriginal \? col\.name : \(col\.nameZh \|\| col\.name\)\)/);
  assert.match(src, /inCatalog \? \(showOriginal \? entry\.name : \(inCatalog\.titleZh \|\| entry\.name\)\) : \(entry\.name \|\| entry\.slug\)/);
});
