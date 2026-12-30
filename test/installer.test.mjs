import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { MarketError, normalizeCatalog, parseSkillFrontmatter } from '../lib/core.js';
import { SkillStore } from '../lib/installer.js';

const md = (name, extra = '') => `---\nname: ${name}\ndescription: ${name} does something useful.${extra}\n---\n\n# ${name}\n\nBody.\n`;

function rawCatalog(skills) {
  return { meta: { title: 'Skill 推荐网' }, categories: [{ slug: 'c', name: 'C', collection: 'install' }], skills, trending: [], collections: [] };
}

function entry(name, over = {}) {
  return {
    id: `install:c:${name}`,
    name,
    collection: 'install',
    sourceLabel: '安装热度榜',
    githubRepo: 'o/r',
    githubBranch: 'main',
    sourceSkillPath: `skills/${name}/SKILL.md`,
    githubRawUrl: `https://raw.githubusercontent.com/o/r/main/skills/${name}/SKILL.md`,
    githubUrl: `https://github.com/o/r/blob/main/skills/${name}/SKILL.md`,
    installCommand: `npx skills add https://github.com/o/r --skill ${name}`,
    cardValueZh: '卡片文案',
    ...over,
  };
}

function tempHome(t) {
  return fsp.mkdtemp(path.join(os.tmpdir(), 'skill-market-test-')).then((dir) => { t.after(() => fsp.rm(dir, { recursive: true, force: true })); return dir; });
}

function make(t, opts) { return tempHome(t).then((tmp) => {
  let clock = Date.parse('2026-12-27T00:00:00.000Z');
  const { skills = [], files = {}, probe = true } = opts || {};
  const github = {
    getTextFile: async (repo, p, branch) => {
      const text = files?.[repo]?.[branch]?.[p];
      if (text === undefined) throw new MarketError('not-found', 'GitHub 上找不到对应的文件', { status: 404 });
      return { text, sha: 'sha-' + p, size: Buffer.byteLength(text, 'utf8') };
    },
    getTree: async (repo, branch) => ({
      truncated: false,
      blobs: Object.entries(files?.[repo]?.[branch] || {}).map(([p, text]) => ({ path: p, size: Buffer.byteLength(text, 'utf8'), sha: 'sha-' + p })),
    }),
  };
  let failCatalog = false;
  const store = new SkillStore({
    dshHome: path.join(tmp, 'dsh-home'),
    github,
    now: () => clock,
    sleep: async () => {},
    fetchImpl: async () => {
      if (failCatalog) throw new Error('offline');
      return { ok: true, status: 200, json: async () => rawCatalog(skills) };
    },
  });
  if (probe) {
    store.probeSkills = async () => {
      const names = new Set();
      let dirs = [];
      try { dirs = await fsp.readdir(store.skillsRoot, { withFileTypes: true }); } catch { return names; }
      for (const d of dirs) {
        if (!d.isDirectory()) continue;
        try {
          const text = await fsp.readFile(path.join(store.skillsRoot, d.name, 'SKILL.md'), 'utf8');
          const fm = parseSkillFrontmatter(text);
          if (fm.ok) names.add(fm.name);
        } catch { /* not a skill */ }
      }
      return names;
    };
  }
  return { store, tmp, tick: (ms = 1000) => { clock += ms; }, setFail: (v) => { failCatalog = v; } };
}); }

test('catalog: fetched once, served from the 10-minute cache, falls back to cache when offline', async (t) => {
  let calls = 0;
  const tmp = await tempHome(t);
  let offline = false;
  const store = new SkillStore({
    dshHome: path.join(tmp, 'home'),
    now: (() => { let c = 1000; return () => c; })(),
    fetchImpl: async () => {
      calls += 1;
      if (offline) throw new Error('offline');
      return { ok: true, status: 200, json: async () => rawCatalog([entry('foo')]) };
    },
  });
  const first = await store.getCatalog();
  assert.equal(first.source, 'network');
  assert.equal(first.catalog.skills[0].installMode, 'direct');
  await store.getCatalog();
  assert.equal(calls, 1, 'second call inside TTL must not hit the network');
  offline = true;
  const forced = await store.getCatalog({ force: true });
  assert.equal(forced.stale, true);
  assert.equal(forced.source, 'cache');
  assert.equal(forced.catalog.skills.length, 1);
  assert.match(forced.warning, /offline|连/);
  // A fresh store on the same home can still use the disk cache.
  const store2 = new SkillStore({ dshHome: path.join(tmp, 'home'), fetchImpl: async () => { throw new Error('offline'); } });
  const fromDisk = await store2.getCatalog();
  assert.equal(fromDisk.source, 'cache');
  assert.equal(fromDisk.catalog.skills[0].name, 'foo');
  // With no cache at all the error is actionable.
  const empty = new SkillStore({ dshHome: path.join(tmp, 'empty-home'), fetchImpl: async () => { throw new Error('offline'); } });
  await assert.rejects(() => empty.getCatalog(), (e) => e.code === 'catalog-network' && e.status === 502 && e.next.includes('重试'));
});

test('install: writes SKILL.md and text siblings, skips binaries/hidden folders, records manifest, becomes visible', async (t) => {
  const files = { 'o/r': { main: {
    'skills/foo/SKILL.md': md('foo'),
    'skills/foo/reference.md': '# ref',
    'skills/foo/scripts/run.py': 'print(1)',
    'skills/foo/logo.png': 'binary',
    'skills/foo/.env': 'SECRET=1',
    'skills/foo/.hidden/x.md': 'hidden',
    'skills/foo/node_modules/a/index.js': 'x',
  } } };
  const { store } = await make(t, { skills: [entry('foo')], files });
  const result = await store.install('install:c:foo');
  assert.equal(result.updated, false);
  assert.equal(result.entry.skillName, 'foo');
  assert.equal(result.entry.visible, true);
  assert.equal(result.entry.docPath, 'skills/foo/SKILL.md');
  assert.deepEqual(result.entry.files.slice().sort(), ['SKILL.md', 'reference.md', 'scripts/run.py']);
  const root = store.skillsRoot;
  assert.equal(await fsp.readFile(path.join(root, 'foo', 'SKILL.md'), 'utf8'), md('foo'));
  assert.equal(await fsp.readFile(path.join(root, 'foo', 'scripts', 'run.py'), 'utf8'), 'print(1)');
  await assert.rejects(() => fsp.stat(path.join(root, 'foo', 'logo.png')), { code: 'ENOENT' });
  await assert.rejects(() => fsp.stat(path.join(root, 'foo', '.env')), { code: 'ENOENT' });
  const listed = await store.listInstalled();
  assert.equal(listed.entries.length, 1);
  assert.equal(listed.entries[0].slug, 'foo');
  assert.equal(listed.entries[0].exists, true);
  assert.equal(listed.entries[0].visible, true);
  assert.equal(listed.probed, true);
  // Nothing left behind in tmp.
  const tmpEntries = await fsp.readdir(store.tmpRoot).catch(() => []);
  assert.deepEqual(tmpEntries, []);
});

test('install: resolves a README entry through the repository tree by folder name', async (t) => {
  const files = { 'vercel/ai': { main: {
    'README.md': '# readme',
    'skills/ai-sdk/SKILL.md': md('ai-sdk'),
    'skills/ai-sdk/reference.md': 'ref',
    'skills/other/SKILL.md': md('other'),
  } } };
  const { store } = await make(t, { skills: [entry('ai-sdk', { githubRepo: 'vercel/ai', sourceSkillPath: 'README.md', githubRawUrl: 'https://raw.githubusercontent.com/vercel/ai/main/README.md' })], files });
  const result = await store.install('install:c:ai-sdk');
  assert.equal(result.entry.docPath, 'skills/ai-sdk/SKILL.md');
  assert.deepEqual(result.entry.files.slice().sort(), ['SKILL.md', 'reference.md']);
  assert.equal(result.entry.visible, true);
});

test('install: refuses doc-only entries, invalid SKILL.md, name clashes and foreign folders without touching them', async (t) => {
  const files = {
    'o/r': { main: {
      'README.md': '# readme',
      'skills/good/SKILL.md': md('good'),
      'skills/good/reference.md': 'ref',
      'skills/invalid-invocation/SKILL.md': '---\nname: invalid-invocation\ndescription: x\ndisableModelInvocation: true\n---\n',
      'skills/broken/SKILL.md': '# no frontmatter at all\n',
      'skills/dup-a/SKILL.md': md('same-skill'),
      'skills/dup-b/SKILL.md': md('same-skill'),
      'skills/foreign/SKILL.md': md('foreign'),
    } },
  };
  const skills = [
    entry('next-best-practices', { sourceSkillPath: 'README.md' }),
    entry('invalid-invocation'),
    entry('broken'),
    entry('dup-a'),
    entry('dup-b'),
    entry('foreign'),
    entry('good'),
  ];
  const { store } = await make(t, { skills, files });
  await assert.rejects(() => store.install('install:c:next-best-practices'), (e) => e.code === 'not-installable' && e.status === 409 && /skills\.sh|原文/.test(e.next));
  await assert.rejects(() => store.install('install:c:invalid-invocation'), (e) => e.code === 'invalid-skill' && e.status === 422 && /disableModelInvocation/.test(e.detail));
  await assert.rejects(() => store.install('install:c:broken'), (e) => e.code === 'invalid-skill' && e.status === 422);
  await assert.rejects(() => store.install('install:c:nope'), (e) => e.code === 'not-found');
  await store.install('install:c:dup-a');
  await assert.rejects(() => store.install('install:c:dup-b'), (e) => e.code === 'name-conflict' && e.status === 409 && /dup-a/.test(e.message));

  // A folder the user created by hand (not in the manifest) must never be overwritten.
  await fsp.mkdir(path.join(store.skillsRoot, 'foreign'), { recursive: true });
  await fsp.writeFile(path.join(store.skillsRoot, 'foreign', 'mine.txt'), 'keep me', 'utf8');
  await assert.rejects(() => store.install('install:c:foreign'), (e) => e.code === 'exists-external' && e.status === 409);
  assert.equal(await fsp.readFile(path.join(store.skillsRoot, 'foreign', 'mine.txt'), 'utf8'), 'keep me');
  const manifest = await store.readManifest();
  assert.deepEqual(Object.keys(manifest.entries), ['dup-a']);
});

test('reinstall: replaces files, keeps installedAt, advances updatedAt and reports the update', async (t) => {
  const files = { 'o/r': { main: { 'skills/foo/SKILL.md': md('foo'), 'skills/foo/old.md': 'old', 'skills/foo/reference.md': 'ref' } } };
  const { store, tick } = await make(t, { skills: [entry('foo')], files });
  const first = await store.install('install:c:foo');
  tick(60000);
  delete files['o/r'].main['skills/foo/old.md'];
  delete files['o/r'].main['skills/foo/reference.md'];
  const second = await store.install('install:c:foo');
  assert.equal(second.updated, true);
  assert.equal(second.entry.installedAt, first.entry.installedAt);
  assert.notEqual(second.entry.updatedAt, first.entry.updatedAt);
  await assert.rejects(() => fsp.stat(path.join(store.skillsRoot, 'foo', 'old.md')), { code: 'ENOENT' });
  await assert.rejects(() => fsp.stat(path.join(store.skillsRoot, 'foo', 'reference.md')), { code: 'ENOENT' });
  assert.equal((await store.listInstalled()).entries.length, 1);
  assert.deepEqual((await fsp.readdir(store.tmpRoot).catch(() => [])), []);
});

test('uninstall: removes only skills this market installed and is idempotent about missing records', async (t) => {
  const files = { 'o/r': { main: { 'skills/foo/SKILL.md': md('foo'), 'skills/bar/SKILL.md': md('bar') } } };
  const { store } = await make(t, { skills: [entry('foo'), entry('bar')], files });
  await store.install('install:c:foo');
  await store.install('install:c:bar');
  await fsp.mkdir(path.join(store.skillsRoot, 'handmade'), { recursive: true });
  const removed = await store.uninstall('foo');
  assert.equal(removed.ok, true);
  await assert.rejects(() => fsp.stat(path.join(store.skillsRoot, 'foo')), { code: 'ENOENT' });
  assert.equal((await fsp.stat(path.join(store.skillsRoot, 'bar'))).isDirectory(), true);
  assert.equal((await fsp.stat(path.join(store.skillsRoot, 'handmade'))).isDirectory(), true);
  await assert.rejects(() => store.uninstall('foo'), (e) => e.code === 'not-installed' && e.status === 404);
  await assert.rejects(() => store.uninstall('handmade'), (e) => e.code === 'not-installed');
  await assert.rejects(() => store.uninstall('../x'), (e) => e.code === 'bad-request');
  // The deleted folder is gone even though the user deleted it outside the market: uninstall still clears the record.
  await store.uninstall('bar');
  assert.deepEqual(Object.keys((await store.readManifest()).entries), []);
});

test('install: a manifest write failure rolls the folder back', async (t) => {
  const files = { 'o/r': { main: { 'skills/foo/SKILL.md': md('foo') } } };
  const { store } = await make(t, { skills: [entry('foo')], files });
  store.writeManifest = async () => { throw new Error('disk full'); };
  await assert.rejects(() => store.install('install:c:foo'), (e) => e.code === 'write-failed' && /撤销/.test(e.message));
  await assert.rejects(() => fsp.stat(path.join(store.skillsRoot, 'foo')), { code: 'ENOENT' });
});

test('reinstall: a manifest write failure restores the previous version', async (t) => {
  const files = { 'o/r': { main: { 'skills/foo/SKILL.md': md('foo'), 'skills/foo/old.md': 'old' } } };
  const { store, tick } = await make(t, { skills: [entry('foo')], files });
  const first = await store.install('install:c:foo');
  tick(60000);
  files['o/r'].main['skills/foo/SKILL.md'] = md('foo', ' v2');
  delete files['o/r'].main['skills/foo/old.md'];
  files['o/r'].main['skills/foo/new.md'] = 'new';
  const realWrite = store.writeManifest.bind(store);
  store.writeManifest = async () => { throw new Error('disk full'); };
  await assert.rejects(() => store.install('install:c:foo'), (e) => e.code === 'write-failed' && /恢复/.test(e.message));
  store.writeManifest = realWrite;
  const skill = await fsp.readFile(path.join(store.skillsRoot, 'foo', 'SKILL.md'), 'utf8');
  assert.equal(skill, md('foo'));
  assert.equal(await fsp.readFile(path.join(store.skillsRoot, 'foo', 'old.md'), 'utf8'), 'old');
  await assert.rejects(() => fsp.stat(path.join(store.skillsRoot, 'foo', 'new.md')), { code: 'ENOENT' });
  const { entries } = await store.listInstalled();
  assert.equal(entries.length, 1);
  assert.equal(entries[0].updatedAt, first.entry.updatedAt);
  assert.deepEqual((await fsp.readdir(store.tmpRoot).catch(() => [])), []);
});

test('install: a duplicate request for the same skill is refused while the first is still queued', async (t) => {
  const files = { 'o/r': { main: { 'skills/foo/SKILL.md': md('foo') } } };
  const { store } = await make(t, { skills: [entry('foo')], files });
  const first = store.install('install:c:foo');
  await assert.rejects(() => store.install('install:c:foo'), (e) => e.code === 'busy' && e.status === 409);
  await first;
  // Once finished the same skill can be installed again (reinstall).
  const again = await store.install('install:c:foo');
  assert.equal(again.updated, true);
  assert.equal(store.installing.size, 0);
});

test('install: refuses the Mondo skill now included with dsh-image-MCP, without touching disk', async (t) => {
  const { store } = await make(t, { skills: [entry('qiaomu-mondo-poster-design')], files: {} });
  await assert.rejects(() => store.install('install:c:qiaomu-mondo-poster-design'), (e) => {
    assert.equal(e.code, 'bundled-in-dsh-image-mcp');
    assert.equal(e.status, 409);
    assert.match(e.message, /dsh-image-MCP 1\.3\.0/);
    assert.match(e.next, /generate_mondo_poster/);
    return true;
  });
  assert.equal(store.installing.size, 0);
  await assert.rejects(() => fsp.stat(store.skillsRoot), { code: 'ENOENT' });
  assert.deepEqual((await store.readManifest()).entries, {});
});

test('installed: marks only old Mondo records as migrated and leaves other installs alone', async (t) => {
  const { store, tmp } = await make(t, { skills: [entry('alpha')], files: {}, probe: false });
  store.pluginRoot = path.join(tmp, 'packed-plugins');
  await store.writeManifest({
    entries: {
      'alpha': {
        slug: 'alpha', name: 'alpha', skillName: 'alpha', skillId: 'install:c:alpha',
        files: ['SKILL.md'], installedAt: '2026-12-01T00:00:00.000Z',
      },
      'qiaomu-mondo-poster-design': {
        slug: 'qiaomu-mondo-poster-design', name: 'Mondo Poster Design', skillName: 'qiaomu-mondo-poster-design',
        skillId: 'install:c:qiaomu-mondo-poster-design', files: ['SKILL.md'], installedAt: '2026-12-02T00:00:00.000Z',
      },
      'plugin:dsh-skill-pack-qiaomu-mondo-poster-design': {
        kind: 'plugin', slug: 'dsh-skill-pack-qiaomu-mondo-poster-design',
        packageName: 'dsh-skill-pack-qiaomu-mondo-poster-design', scope: 'skill',
        title: 'Mondo Poster Design', skills: [{ name: 'qiaomu-mondo-poster-design', skillId: 'install:c:qiaomu-mondo-poster-design' }],
        files: ['package.json'], installedAt: '2026-12-03T00:00:00.000Z',
      },
      'plugin:dsh-skill-pack-alpha': {
        kind: 'plugin', slug: 'dsh-skill-pack-alpha', packageName: 'dsh-skill-pack-alpha', scope: 'skill',
        title: 'alpha', skills: [{ name: 'alpha', skillId: 'install:c:alpha' }],
        files: ['package.json'], installedAt: '2026-12-04T00:00:00.000Z',
      },
    },
  });
  const result = await store.listInstalled();
  assert.equal(result.builtins, undefined, 'skill market must not add a generic built-ins list');
  const bySlug = new Map(result.entries.map((item) => [item.slug, item]));
  assert.equal(bySlug.get('alpha').migratedTo, undefined);
  assert.equal(bySlug.get('plugin:dsh-skill-pack-alpha').migratedTo, undefined);
  for (const slug of ['qiaomu-mondo-poster-design', 'plugin:dsh-skill-pack-qiaomu-mondo-poster-design']) {
    assert.equal(bySlug.get(slug).migratedTo.pluginName, 'dsh-image-MCP');
    assert.equal(bySlug.get(slug).migratedTo.sinceVersion, '1.3.0');
    assert.equal(bySlug.get(slug).migratedTo.tool, 'generate_mondo_poster');
  }
});

/* ------------------------------------------------------- Task 4: catalog sources */

function aasRaw(entries, bundles = []) {
  return {
    schemaVersion: 1, generatedAt: '2026-12-28T00:00:00.000Z',
    upstream: { repo: 'sickn33/agentic-awesome-skills', branch: 'main', version: '23.5.0' },
    meta: { title: 'Agentic Awesome Skills', totalSkills: entries.length, installableCount: entries.filter((e) => e.installable !== false).length },
    categories: [{ slug: 'general', name: 'general', description: '', skillCount: entries.length }],
    bundles,
    skills: entries,
  };
}
function aasEntry(over = {}) {
  return { id: 'aas:brainstorming', rawId: 'brainstorming', title: 'Brainstorming', description: 'Turns vague ideas into validated designs.', path: 'skills/brainstorming', category: 'general', risk: 'critical', source: 'community', dateAdded: '2026-02-27', license: 'MIT', licenseSource: '', licenseAttribution: '', tags: [], installName: 'brainstorming', installable: true, blockedReason: '', blockedDetail: '', bundles: [], ...over };
}

test('catalog sources: qiaomu and aas keep separate memory/disk caches and fetch urls', async (t) => {
  const tmp = await tempHome(t);
  const seen = [];
  const store = new SkillStore({
    dshHome: path.join(tmp, 'home'),
    catalogUrl: 'https://qiaomu.test/a.json',
    aasCatalogUrl: 'https://aas.test/b.json',
    now: (() => { let c = 1000; return () => c; })(),
    fetchImpl: async (url) => {
      seen.push(String(url));
      if (String(url) === 'https://aas.test/b.json') return { ok: true, status: 200, json: async () => aasRaw([aasEntry()]) };
      return { ok: true, status: 200, json: async () => rawCatalog([entry('foo')]) };
    },
  });
  const b = await store.getCatalog({ source: 'aas' });
  assert.equal(b.source, 'network');
  assert.equal(b.catalog.meta.title, 'Agentic Awesome Skills');
  assert.equal(b.catalog.skills[0].id, 'aas:brainstorming');
  const a = await store.getCatalog();
  assert.equal(a.catalog.meta.title, 'Skill 推荐网');
  assert.equal(a.catalog.skills[0].id, 'install:c:foo');
  await store.getCatalog({ source: 'aas' });
  await store.getCatalog({ source: 'qiaomu' });
  assert.deepEqual(seen, ['https://aas.test/b.json', 'https://qiaomu.test/a.json']);
  assert.ok((await fsp.stat(path.join(tmp, 'home', 'skill-market', 'catalog-cache-aas.json'))).isFile());
  assert.ok((await fsp.stat(path.join(tmp, 'home', 'skill-market', 'catalog-cache-qiaomu.json'))).isFile());
  await assert.rejects(() => store.getCatalog({ source: 'nope' }), (e) => e.code === 'bad-source' && e.status === 400);
});

test('catalog sources: aas remote failure falls back to its own disk cache; legacy cache file still serves qiaomu', async (t) => {
  const tmp = await tempHome(t);
  const home = path.join(tmp, 'home');
  const primary = new SkillStore({
    dshHome: home, aasCatalogUrl: 'https://aas.test/b.json', now: () => 1000,
    fetchImpl: async (url) => String(url) === 'https://aas.test/b.json'
      ? { ok: true, status: 200, json: async () => aasRaw([aasEntry()]) }
      : { ok: true, status: 200, json: async () => rawCatalog([entry('other')]) },
  });
  await primary.getCatalog({ source: 'aas' });
  const offline = new SkillStore({ dshHome: home, aasCatalogUrl: 'https://aas.test/b.json', now: () => 1000, fetchImpl: async () => { throw new Error('offline'); } });
  const b = await offline.getCatalog({ source: 'aas' });
  assert.equal(b.source, 'cache');
  assert.equal(b.stale, true);
  assert.match(b.warning, /offline|Agentic/);
  assert.equal(b.catalog.skills[0].id, 'aas:brainstorming');
  await fsp.writeFile(path.join(home, 'skill-market', 'catalog-cache.json'), JSON.stringify({ savedAt: new Date(500).toISOString(), catalog: normalizeCatalog(rawCatalog([entry('legacy')])) }), 'utf8');
  const legacy = new SkillStore({ dshHome: home, now: () => 2000, fetchImpl: async () => { throw new Error('offline'); } });
  const a = await legacy.getCatalog();
  assert.equal(a.source, 'cache');
  assert.equal(a.catalog.skills[0].name, 'legacy');
});

test('catalog sources: aas bundled file is read when no url is configured; missing file is actionable', async (t) => {
  const tmp = await tempHome(t);
  const file = path.join(tmp, 'aas-catalog.json');
  await fsp.writeFile(file, JSON.stringify(aasRaw([aasEntry()])), 'utf8');
  const store = new SkillStore({ dshHome: path.join(tmp, 'home'), aasCatalogPath: file, now: () => 1000, fetchImpl: async () => { throw new Error('must not fetch bundled catalog'); } });
  const first = await store.getCatalog({ source: 'aas' });
  assert.equal(first.source, 'bundled');
  assert.equal(first.stale, false);
  assert.equal(first.catalog.skills[0].name, 'Brainstorming');
  await fsp.rm(file);
  const again = await store.getCatalog({ source: 'aas', force: true });
  assert.equal(again.source, 'cache');
  assert.equal(again.stale, true);
  const missing = new SkillStore({ dshHome: path.join(tmp, 'empty'), aasCatalogPath: path.join(tmp, 'nope.json'), fetchImpl: async () => { throw new Error('offline'); } });
  await assert.rejects(() => missing.getCatalog({ source: 'aas' }), (e) => e instanceof MarketError && e.code === 'catalog-missing' && e.status === 502 && e.next.includes('tools/build-aas-catalog.mjs'));
});

/* ------------------------------------------------- Task 5: source-aware installs */

test('install aas: slug comes from installName, manifest records marketSource, LICENSE sibling is kept', async (t) => {
  const tmp = await tempHome(t);
  const store = new SkillStore({
    dshHome: path.join(tmp, 'home'),
    aasCatalogUrl: 'https://aas.test/b.json',
    now: (() => { let c = 1000; return () => c; })(),
    sleep: async () => {},
    fetchImpl: async (url) => ({ ok: true, status: 200, json: async () => (String(url).includes('aas.test') ? aasRaw([aasEntry()]) : rawCatalog([entry('other')])) }),
    github: {
      getTextFile: async (repo, p) => {
        if (repo !== 'sickn33/agentic-awesome-skills') throw new MarketError('not-found', 'repo', { status: 404 });
        if (p === 'skills/brainstorming/SKILL.md') return { text: md('brainstorming'), sha: 's1', size: 10 };
        if (p === 'skills/brainstorming/LICENSE') return { text: 'MIT License\n', sha: 's2', size: 12 };
        throw new MarketError('not-found', p, { status: 404 });
      },
      getTree: async () => ({ truncated: false, blobs: [
        { path: 'skills/brainstorming/SKILL.md', size: 1000, sha: 's1' },
        { path: 'skills/brainstorming/LICENSE', size: 12, sha: 's2' },
        { path: 'skills/brainstorming/logo.png', size: 5, sha: 's3' },
      ] }),
    },
  });
  const r = await store.install('aas:brainstorming', { source: 'aas' });
  assert.equal(r.entry.slug, 'brainstorming');
  assert.equal(r.entry.name, 'Brainstorming');
  assert.equal(r.entry.marketSource, 'aas');
  assert.ok(r.entry.files.includes('LICENSE'));
  assert.ok(!r.entry.files.includes('logo.png'));
  const text = await fsp.readFile(path.join(tmp, 'home', 'skills', 'brainstorming', 'LICENSE'), 'utf8');
  assert.match(text, /MIT License/);
  const manifest = JSON.parse(await fsp.readFile(path.join(tmp, 'home', 'skill-market', 'installed.json'), 'utf8'));
  assert.equal(manifest.entries.brainstorming.marketSource, 'aas');
  assert.equal(manifest.entries.brainstorming.skillName, 'brainstorming');
  const listed = await store.listInstalled();
  assert.equal(listed.entries[0].marketSource, 'aas');

  await assert.rejects(() => store.install('brainstorming'), (e) => e.code === 'not-found' && e.status === 404); // default source is qiaomu: B ids are invisible there
});

test('install aas: blocked entries are refused with the validation reason and nothing is written', async (t) => {
  const tmp = await tempHome(t);
  const blocked = aasEntry({ id: 'aas:bad_name', rawId: 'bad_name', title: 'Bad Name', installName: '', installable: false, blockedReason: 'invalid-skill', blockedDetail: 'SKILL.md 的 name「Bad_Name」不是小写字母、数字和连字符组成的名称。' });
  let githubCalls = 0;
  const store = new SkillStore({
    dshHome: path.join(tmp, 'home'), aasCatalogUrl: 'https://aas.test/b.json', fetchImpl: async () => ({ ok: true, status: 200, json: async () => aasRaw([blocked]) }),
    github: { getTextFile: async () => { githubCalls += 1; throw new Error('must not download'); }, getTree: async () => ({ truncated: false, blobs: [] }) },
  });
  await assert.rejects(() => store.install('aas:bad_name', { source: 'aas' }), (e) => e instanceof MarketError && e.code === 'entry-blocked' && e.status === 422 && e.next.includes('原文') && /Bad_Name/.test(e.detail));
  assert.equal(githubCalls, 0);
  await assert.rejects(() => fsp.stat(path.join(tmp, 'home', 'skills', 'bad_name')), (e) => e.code === 'ENOENT');
});

test('install: same DSH name from the other source is refused with 409 and a next step to uninstall first', async (t) => {
  const tmp = await tempHome(t);
  const files = { 'o/r': { main: { 'skills/brainstorming/SKILL.md': md('brainstorming') } }, 'sickn33/agentic-awesome-skills': { main: { 'skills/brainstorming/SKILL.md': md('brainstorming') } } };
  const withAas = (extra = {}) => new SkillStore({
    dshHome: path.join(tmp, 'home'), aasCatalogUrl: 'https://aas.test/b.json', sleep: async () => {}, now: () => 1000,
    fetchImpl: async (url) => String(url) === 'https://aas.test/b.json'
      ? { ok: true, status: 200, json: async () => aasRaw([aasEntry({ title: 'Brainstorming (AAS)', risk: 'critical' })]) }
      : { ok: true, status: 200, json: async () => rawCatalog([entry('brainstorming')]) },
    github: {
      getTextFile: async (repo, p, branch) => { const text = files[repo]?.[branch]?.[p]; if (text === undefined) throw new MarketError('not-found', p, { status: 404 }); return { text, sha: 'x', size: Buffer.byteLength(text) }; },
      getTree: async (repo, branch) => ({ truncated: false, blobs: Object.entries(files[repo]?.[branch] || {}).map(([p, text]) => ({ path: p, size: Buffer.byteLength(text), sha: 'x' })) }),
    },
    ...extra,
  });
  const store = withAas();
  await store.install('install:c:brainstorming'); // A first
  await assert.rejects(() => store.install('aas:brainstorming', { source: 'aas' }), (e) => e instanceof MarketError && e.code === 'name-conflict' && e.status === 409 && e.next.includes('先') && e.next.includes('卸载') && e.next.includes('brainstorming'));
  const manifest = JSON.parse(await fsp.readFile(path.join(tmp, 'home', 'skill-market', 'installed.json'), 'utf8'));
  assert.equal(Object.keys(manifest.entries).length, 1);
  assert.equal(manifest.entries.brainstorming.marketSource, 'qiaomu');
  await store.uninstall('brainstorming');
  const r = await store.install('aas:brainstorming', { source: 'aas' });
  assert.equal(r.entry.marketSource, 'aas');
  assert.equal(r.entry.name, 'Brainstorming (AAS)');
  // re-installing the same source is an update, not a conflict
  const again = await store.install('aas:brainstorming', { source: 'aas' });
  assert.equal(again.updated, true);
  assert.equal(again.entry.marketSource, 'aas');
});
