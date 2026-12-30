import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { MarketError, parseSkillFrontmatter, splitSkillFunctions, buildSelectedSkillText } from '../lib/core.js';
import { SkillStore, resolvePluginsDir } from '../lib/installer.js';
import { SkillPackager, PLUGIN_KEY_PREFIX } from '../lib/packager.js';
import { buildPackCordisPatch, buildPackPackageJson, skillPackageName, collectionPackageName, isValidPackName, PACK_VERSION } from '../lib/pack-templates.js';

/* ------------------------------------------------------------------ fixtures */

const alphaMd = [
  '---',
  'name: alpha',
  'description: Alpha helps with planning, building and testing things.',
  '---',
  '',
  '# alpha',
  '',
  'Intro paragraph that stays in every package.',
  '',
  '## Plan',
  '',
  'Plan the work.',
  '',
  '### Checklist',
  '',
  '- one',
  '- two',
  '',
  '## Build',
  '',
  'Build the work and deploy it.',
  '',
  '```md',
  '## Not a real heading',
  '```',
  '',
  '## Test',
  '',
  'Test the work.',
  '',
].join('\n');

const betaMd = [
  '---',
  'name: beta',
  'description: Beta handles release notes.',
  '---',
  '',
  '# beta',
  '',
  '## Usage',
  '',
  'Run beta.',
  '',
].join('\n');

const docOnlyMd = '# readme-only\n\nNot a skill file.\n';

function alphaFiles() {
  return {
    'skills/alpha/SKILL.md': alphaMd,
    'skills/alpha/reference.md': '# Alpha reference\n',
    'skills/alpha/logo.png': 'binary',
    'skills/alpha/.env': 'SECRET=1',
    'README.md': '# o/r\n',
    'skills/beta/SKILL.md': betaMd,
    'skills/beta/scripts/tool.py': 'print(2)\n',
  };
}

function rawCatalog(skills, collections = []) {
  return { meta: { title: 'Skill 推荐网' }, categories: [{ slug: 'c', name: 'C', collection: 'install' }], skills, trending: [], collections };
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

function docOnlyEntry() {
  return entry('readme-only', {
    id: 'install:c:readme-only',
    sourceSkillPath: '',
    githubRawUrl: 'https://raw.githubusercontent.com/o/r/main/README.md',
    githubUrl: 'https://github.com/o/r/blob/main/README.md',
    installCommand: 'npx skills add https://github.com/o/r --skill readme-only',
  });
}

function tempHome(t) {
  return fsp.mkdtemp(path.join(os.tmpdir(), 'skill-market-pack-')).then((dir) => { t.after(() => fsp.rm(dir, { recursive: true, force: true })); return dir; });
}

/** Fake DSH pluginManager: installs/removes bundles from an in-memory registry and exposes their skills to the probe. */
function makePm() {
  const state = { bundles: [], visible: new Map(), calls: [], failInstall: null, failRemove: null, listAvailable: true, gate: null };
  const pm = {
    async listBundles() {
      if (!state.listAvailable) throw new Error('listBundles unavailable');
      return state.bundles.map((b) => ({ ...b }));
    },
    async installBundle(dir) {
      state.calls.push({ op: 'install', dir });
      if (state.gate) { state.gate.entered = true; await state.gate.promise; }
      if (state.failInstall) {
        const f = state.failInstall;
        state.failInstall = null;
        if (f && f.leftover) {
          // Like real DSH: activation fails, yet the dependency and bundle row stay in the profile.
          const idx = state.bundles.findIndex((b) => b.name === f.leftover);
          const row = { name: f.leftover, installed: true, enabled: false, removable: true };
          if (idx >= 0) state.bundles[idx] = row; else state.bundles.push(row);
          return f.result;
        }
        return f;
      }
      let pkg;
      try { pkg = JSON.parse(await fsp.readFile(path.join(dir, 'package.json'), 'utf8')); } catch (e) { return { application: 'failed', stage: 'install', error: { code: 'invalid-spec', diagnostic: String(e.message) } }; }
      if (!pkg.name || typeof pkg.name !== 'string' || !(await fsp.stat(dir)).isDirectory()) return { application: 'failed', stage: 'install', error: { code: 'not-bundle' } };
      // Real DSH only installs a package that declares its bundle patch; mirror that gate here.
      if (!pkg.dsh || !pkg.dsh.bundle || typeof pkg.dsh.bundle.patch !== 'string') return { application: 'failed', stage: 'install', target: pkg.name, error: { code: 'not-bundle' } };
      try { if (!(await fsp.stat(path.join(dir, pkg.dsh.bundle.patch))).isFile()) return { application: 'failed', stage: 'install', target: pkg.name, error: { code: 'not-bundle' } }; } catch { return { application: 'failed', stage: 'install', target: pkg.name, error: { code: 'not-bundle' } }; }
      // Real DSH activates the inserted provider at enable time; it can only read a bundle that points at its own skills folder.
      const patchText = await fsp.readFile(path.join(dir, pkg.dsh.bundle.patch), 'utf8');
      const dirLine = /^\s*bundledSkillDir:\s*'((?:[^']|'')*)'\s*$/m.exec(patchText);
      const skillDir = dirLine ? dirLine[1].replace(/''/g, "'") : null;
      if (skillDir !== path.join(dir, 'skills')) {
        return { application: 'failed', stage: 'enable', target: pkg.name, error: { code: 'operation-error', diagnostic: `dsh: warning: 1 entry did not activate ${pkg.name}: bundledSkillDir must be a literal path inside the installed bundle` } };
      }
      if (state.bundles.some((b) => b.name === pkg.name && b.installed)) return { application: 'failed', stage: 'install', target: pkg.name, error: { code: 'already-installed' } };
      const names = [];
      let dirs = [];
      try { dirs = await fsp.readdir(skillDir, { withFileTypes: true }); } catch { dirs = []; }
      for (const d of dirs) {
        if (!d.isDirectory()) continue;
        try {
          const fm = parseSkillFrontmatter(await fsp.readFile(path.join(skillDir, d.name, 'SKILL.md'), 'utf8'));
          if (fm.ok) names.push(fm.name);
        } catch { /* not a skill */ }
      }
      state.visible.set(pkg.name, names);
      const idx = state.bundles.findIndex((b) => b.name === pkg.name);
      const bundle = { name: pkg.name, version: pkg.version, installed: true, enabled: true, removable: true };
      if (idx >= 0) state.bundles[idx] = bundle; else state.bundles.push(bundle);
      return { changed: true, application: 'applied', stage: 'install', target: pkg.name, bundle };
    },
    async removeBundle(name) {
      state.calls.push({ op: 'remove', name });
      if (state.failRemove) { const f = state.failRemove; state.failRemove = null; return f; }
      const bundle = state.bundles.find((b) => b.name === name);
      if (!bundle || !bundle.installed) return { changed: false, application: 'failed', stage: 'remove', target: name, error: { code: 'not-removable' } };
      state.visible.delete(name);
      bundle.installed = false;
      bundle.enabled = false;
      return { changed: true, application: 'applied', stage: 'remove', target: name };
    },
  };
  return { pm, state, namesVisible: () => { const set = new Set(); for (const list of state.visible.values()) for (const n of list) set.add(n); return set; } };
}

async function makeEnv(t, opts = {}) {
  const tmp = await tempHome(t);
  const dshHome = path.join(tmp, 'dsh-home');
  let clock = Date.parse('2026-12-27T00:00:00.000Z');
  const files = opts.files || { 'o/r': { main: alphaFiles() } };
  let githubCalls = 0;
  const github = {
    getTextFile: async (repo, p, branch) => {
      githubCalls += 1;
      const text = files?.[repo]?.[branch]?.[p];
      if (text === undefined) throw new MarketError('not-found', 'GitHub 上找不到对应的文件', { status: 404 });
      return { text, sha: 'sha-' + p, size: Buffer.byteLength(text, 'utf8') };
    },
    getTree: async (repo, branch) => ({
      truncated: false,
      blobs: Object.entries(files?.[repo]?.[branch] || {}).map(([p, text]) => ({ path: p, size: Buffer.byteLength(text, 'utf8'), sha: 'sha-' + p })),
    }),
  };
  const store = new SkillStore({
    dshHome,
    pluginsDir: opts.pluginsDir || path.join(tmp, 'packed-plugins'),
    aasCatalogUrl: opts.aasRaw ? 'https://aas.test/catalog.json' : undefined,
    github,
    now: () => clock,
    sleep: async () => {},
    fetchImpl: async (url) => ({ ok: true, status: 200, json: async () => String(url) === 'https://aas.test/catalog.json' && opts.aasRaw ? opts.aasRaw : rawCatalog(opts.skills || [], opts.collections || []) }),
  });
  const { pm, state, namesVisible } = makePm();
  store.probeSkills = async () => {
    const names = namesVisible();
    // ordinary installs live in <dshHome>/skills/<name>/SKILL.md
    let dirs = [];
    try { dirs = await fsp.readdir(store.skillsRoot, { withFileTypes: true }); } catch { dirs = []; }
    for (const d of dirs) {
      if (!d.isDirectory()) continue;
      try {
        const fm = parseSkillFrontmatter(await fsp.readFile(path.join(store.skillsRoot, d.name, 'SKILL.md'), 'utf8'));
        if (fm.ok) names.add(fm.name);
      } catch { /* not a skill */ }
    }
    return names;
  };
  let pmRef = pm;
  const packager = new SkillPackager({ store, getPluginManager: () => pmRef, now: () => clock, sleep: async () => {} });
  return {
    tmp, dshHome, store, pm, state, packager, namesVisible,
    tick: (ms = 1000) => { clock += ms; },
    githubCalls: () => githubCalls,
    setManager: (v) => { pmRef = v; },
    pluginDir: (pkg) => path.join(store.pluginRoot, pkg),
  };
}

async function readTree(dir) {
  const out = {};
  async function walk(rel) {
    const abs = path.join(dir, rel);
    const entries = await fsp.readdir(abs, { withFileTypes: true });
    for (const item of entries) {
      const child = rel ? `${rel}/${item.name}` : item.name;
      if (item.isDirectory()) await walk(child);
      else out[child.split(path.sep).join('/')] = await fsp.readFile(path.join(dir, child), 'utf8');
    }
  }
  await walk('');
  return out;
}

async function listTmp(store) {
  try { return await fsp.readdir(store.tmpRoot); } catch { return []; }
}

async function listScratch(store) {
  try { return await fsp.readdir(path.join(store.pluginRoot, '.tmp')); } catch { return []; }
}

/* ------------------------------------------------------------------ pure splitting */

test('split: top-level sections become parts, sub-headings and code fences stay intact', () => {
  const split = splitSkillFunctions(alphaMd);
  assert.equal(split.whole, false);
  assert.deepEqual(split.parts.map((p) => p.title), ['Plan', 'Build', 'Test']);
  assert.deepEqual(split.parts.map((p) => p.id), ['f0', 'f1', 'f2']);
  assert.match(split.intro, /Intro paragraph/);
  assert.match(split.parts[0].markdown, /### Checklist/);
  assert.match(split.parts[1].markdown, /## Not a real heading/);
  assert.ok(split.parts[0].chars > 0);

  const onlyFirstAndLast = buildSelectedSkillText(split, ['f0', 'f2']);
  assert.match(onlyFirstAndLast, /^---\nname: alpha/);
  assert.match(onlyFirstAndLast, /Intro paragraph/);
  assert.match(onlyFirstAndLast, /## Plan/);
  assert.match(onlyFirstAndLast, /### Checklist/);
  assert.match(onlyFirstAndLast, /## Test/);
  assert.doesNotMatch(onlyFirstAndLast, /## Build/);
  assert.doesNotMatch(onlyFirstAndLast, /deploy it/);
  assert.ok(onlyFirstAndLast.endsWith('\n'));

  assert.equal(buildSelectedSkillText(split, ['f0', 'f1', 'f2']), alphaMd, 'selecting every part keeps the original bytes');
  assert.equal(buildSelectedSkillText(split, ['f1']).includes('Intro paragraph'), true);

  // No headings at all: one part with the whole body; a frontmatter-only file is "whole".
  const flat = splitSkillFunctions('---\nname: flat\ndescription: d\n---\n\nJust a body.\n');
  assert.equal(flat.parts.length, 1);
  assert.equal(flat.parts[0].title, '完整说明');
  assert.equal(flat.whole, false);
  const bare = splitSkillFunctions('---\nname: bare\ndescription: d\n---\n');
  assert.equal(bare.whole, true);
  assert.equal(buildSelectedSkillText(bare, ['f1']), bare.original);

  assert.throws(() => buildSelectedSkillText(split, []), (e) => e instanceof MarketError && e.code === 'bad-parts' && e.status === 400);
  assert.throws(() => buildSelectedSkillText(split, ['f9']), (e) => e.code === 'bad-parts' && e.status === 409);
});

/* ------------------------------------------------------------------ templates */

test('templates: cordis.patch.yml inserts one dedicated filesystem provider; invalid names are refused', () => {
  const skillsDir = path.join(os.tmpdir(), 'skill-packs', 'dsh-skill-pack-alpha', 'skills');
  const yaml = buildPackCordisPatch('dsh-skill-pack-alpha', skillsDir);
  assert.match(yaml, /^- insert:\n    - id: qiaomu-dsh-skill-pack-alpha\n      name: '@deepseek-ai\/dsh-skill-filesystem'\n/);
  assert.match(yaml, /providerName: qiaomu-dsh-skill-pack-alpha/);
  assert.match(yaml, /includeDefaultRoots: false/);
  // The provider gets a literal absolute path recorded at pack time: no require.resolve() at activation time.
  const line = yaml.split('\n').find((l) => l.trim().startsWith('bundledSkillDir:'));
  assert.equal(line, `        bundledSkillDir: '${path.resolve(skillsDir)}'`);
  assert.ok(!/!!js|createRequire|baseUrl/.test(yaml), 'no runtime expression is needed to locate the bundle');
  // YAML single-quoted scalars: a single quote inside the path is doubled, backslashes stay literal.
  const quoted = buildPackCordisPatch('dsh-skill-pack-alpha', "E:\\it's here\\skills");
  assert.match(quoted, /bundledSkillDir: 'E:\\it''s here\\skills'\n$/);
  assert.equal(PACK_VERSION, '1.0.0');
  assert.equal(isValidPackName('dsh-skill-pack-alpha', 'skill'), true);
  assert.equal(isValidPackName('dsh-skill-pack-set-starter', 'collection'), true);
  assert.equal(isValidPackName('dsh-skill-pack-set-starter', 'skill'), false);
  assert.equal(isValidPackName('other-pack', 'skill'), false);
  assert.throws(() => buildPackCordisPatch('Bad Name', skillsDir), (e) => e.code === 'bad-entry');
  assert.throws(() => buildPackCordisPatch('dsh-skill-pack-alpha', ''), (e) => e.code === 'bad-entry');
});

/* ------------------------------------------------------------------ parts preview */

test('getParts: downloads once, returns every selectable function and refuses doc-only entries', async (t) => {
  const env = await makeEnv(t, { skills: [entry('alpha'), docOnlyEntry()] });
  const parts = await env.packager.getParts('install:c:alpha');
  assert.equal(parts.ok, true);
  assert.equal(parts.skillName, 'alpha');
  assert.equal(parts.docPath, 'skills/alpha/SKILL.md');
  assert.equal(parts.whole, false);
  assert.deepEqual(parts.parts.map((p) => p.title), ['Plan', 'Build', 'Test']);
  assert.match(parts.parts[0].markdown, /### Checklist/);
  assert.ok(parts.introChars > 0);
  const callsAfterFirst = env.githubCalls();
  assert.equal(callsAfterFirst, 1, 'companions are not downloaded for the preview');
  await env.packager.getParts('install:c:alpha');
  assert.equal(env.githubCalls(), callsAfterFirst, 'second preview is served from the short cache');

  await assert.rejects(() => env.packager.getParts('install:c:readme-only'), (e) => e.code === 'not-packable' && e.status === 409);
  await assert.rejects(() => env.packager.getParts('nope'), (e) => e.code === 'not-found' && e.status === 404);
});

/* ------------------------------------------------------------------ packing a single skill */

test('packSkill: builds a skill-only bundle, installs it through pluginManager and records it; nothing goes into ~/.dsh/skills', async (t) => {
  const env = await makeEnv(t, { skills: [entry('alpha')] });
  const pkg = 'dsh-skill-pack-alpha';
  const res = await env.packager.packSkill({ id: 'install:c:alpha' });
  assert.equal(res.ok, true);
  assert.equal(res.updated, false);
  assert.equal(res.selectedParts, null);
  assert.equal(res.totalParts, 3);
  assert.equal(res.entry.kind, 'plugin');
  assert.equal(res.entry.slug, PLUGIN_KEY_PREFIX + pkg);
  assert.equal(res.entry.packageName, pkg);
  assert.equal(res.entry.scope, 'skill');
  assert.equal(res.entry.name, 'alpha');
  assert.equal(res.entry.visible, true);
  assert.equal(res.entry.exists, true);
  assert.equal(res.entry.fileCount, res.entry.files.length);
  assert.deepEqual(res.entry.skills, [{ name: 'alpha', skillId: 'install:c:alpha', title: 'alpha' }]);

  // pluginManager got the final directory, and the bundle is listed as installed
  assert.deepEqual(env.state.calls.map((c) => c.op), ['install']);
  assert.equal(env.state.calls[0].dir, env.pluginDir(pkg));
  assert.equal(env.state.bundles.find((b) => b.name === pkg).installed, true);
  assert.deepEqual([...env.namesVisible()], ['alpha']);

  const tree = await readTree(env.pluginDir(pkg));
  const manifest = JSON.parse(tree['package.json']);
  assert.equal(manifest.name, pkg);
  assert.equal(manifest.version, PACK_VERSION);
  assert.equal(manifest.type, 'module');
  assert.deepEqual(manifest.exports, { '.': './lib/index.js', './package.json': './package.json' });
  assert.ok(manifest.files.includes('skills'));
  assert.deepEqual(manifest.dsh, { bundle: { patch: './cordis.patch.yml' } }, 'DSH only accepts a package that declares its bundle patch');
  assert.match(tree['cordis.patch.yml'], /^- insert:/m);
  assert.match(tree['cordis.patch.yml'], /providerName: qiaomu-dsh-skill-pack-alpha/);
  assert.ok(tree['cordis.patch.yml'].includes(`bundledSkillDir: '${path.join(env.pluginDir(pkg), 'skills')}'`), 'skills folder is recorded as a literal absolute path');
  assert.ok(!tree['cordis.patch.yml'].includes('!!js'), 'activation must not depend on resolving the package by name');
  assert.match(tree['lib/index.js'], /export const name = "dsh-skill-pack-alpha"/);
  assert.equal(JSON.parse(tree['locale/zh.json']).meta.title, 'alpha · Skill 插件');
  assert.equal(JSON.parse(tree['locale/en.json']).meta.title, 'alpha · Skill plugin');
  assert.match(tree['icon.svg'], /^<svg /);
  assert.match(tree['README.md'], /选取的功能：全部内容/);
  assert.match(tree['README.md'], /https:\/\/github\.com\/o\/r\/blob\/main\/skills\/alpha\/SKILL\.md/);
  assert.equal(tree['skills/alpha/SKILL.md'], alphaMd);
  assert.equal(tree['skills/alpha/reference.md'], '# Alpha reference\n');
  assert.equal(tree['skills/alpha/logo.png'], undefined);
  assert.equal(tree['skills/alpha/.env'], undefined);
  assert.equal(tree['skills/beta/SKILL.md'], undefined);

  // manifest record
  const onDisk = JSON.parse(await fsp.readFile(path.join(env.dshHome, 'skill-market', 'installed.json'), 'utf8'));
  const rec = onDisk.entries[`plugin:${pkg}`];
  assert.equal(rec.kind, 'plugin');
  assert.equal(rec.scope, 'skill');
  assert.equal(rec.selectedParts, null);
  assert.equal(rec.totalParts, 3);
  assert.equal(rec.version, PACK_VERSION);
  assert.ok(rec.files.includes('skills/alpha/SKILL.md'));
  assert.ok(rec.files.includes('package.json'));
  assert.ok(rec.files.length >= 9);
  assert.deepEqual(await listTmp(env.store), [], 'staging folder is gone after install');
  assert.deepEqual(await listScratch(env.store), [], 'staging lives on the plugins drive and is gone after install');
  assert.equal(path.dirname(env.pluginDir(pkg)), env.store.pluginRoot, 'the plugin folder sits directly under the plugins root');
  assert.equal(env.packager.scratchRoot(), path.join(env.store.pluginRoot, '.tmp'), 'staging and backups share the plugins drive, so rename never crosses volumes');
  let skillsRootDirs = [];
  try { skillsRootDirs = await fsp.readdir(env.store.skillsRoot); } catch { skillsRootDirs = []; }
  assert.deepEqual(skillsRootDirs, [], 'packing never writes into the ordinary skills folder');

  // listInstalled persists across a fresh store instance pointed at the same plugins folder
  const fresh = new SkillStore({ dshHome: env.dshHome, pluginsDir: env.store.pluginRoot, fetchImpl: async () => { throw new Error('offline'); } });
  const listed = await fresh.listInstalled();
  assert.equal(listed.entries.length, 1);
  assert.equal(listed.entries[0].slug, `plugin:${pkg}`);
  assert.equal(listed.entries[0].path, env.pluginDir(pkg), 'manifest records resolve against the configured plugins root');
  assert.equal(listed.entries[0].visible, null, 'without a skill probe visibility is unknown');
  assert.equal(listed.pluginsRoot, env.store.pluginRoot);
});

test('resolvePluginsDir: default lives under DSH_HOME on every platform, with env and config overrides', () => {
  const dshHome = path.join(os.tmpdir(), 'some-dsh-home');
  const fallback = path.join(dshHome, 'skill-market', 'plugins');
  // The default must not depend on the platform or on a particular workspace.
  for (const platform of ['win32', 'linux', 'darwin']) {
    assert.equal(resolvePluginsDir({ env: {}, config: {}, platform, dshHome }), fallback);
  }
  // Plugin config pluginsDir, then the env variable (env wins over config)
  const fromConfig = path.join(os.tmpdir(), 'custom-plugins-config');
  const fromEnv = path.join(os.tmpdir(), 'custom-plugins-env');
  assert.equal(resolvePluginsDir({ env: {}, config: { pluginsDir: fromConfig }, platform: 'win32', dshHome }), path.resolve(fromConfig));
  assert.equal(resolvePluginsDir({ env: { DSH_SKILL_MARKET_PLUGINS_DIR: fromEnv }, config: { pluginsDir: fromConfig }, platform: 'win32', dshHome }), path.resolve(fromEnv));
  // A drive or filesystem root is never accepted as the plugins folder (uninstall deletes a child of it)
  const root = path.parse(os.tmpdir()).root;
  assert.equal(resolvePluginsDir({ env: { DSH_SKILL_MARKET_PLUGINS_DIR: root }, config: {}, platform: process.platform, dshHome }), fallback);
  // SkillStore honours the explicit option, the env override and the portable default
  const fetchOffline = async () => { throw new Error('offline'); };
  assert.equal(new SkillStore({ dshHome, pluginsDir: fromConfig, fetchImpl: fetchOffline }).pluginRoot, path.resolve(fromConfig));
  assert.equal(new SkillStore({ dshHome, env: { DSH_SKILL_MARKET_PLUGINS_DIR: fromEnv }, platform: 'win32', fetchImpl: fetchOffline }).pluginRoot, path.resolve(fromEnv));
  assert.equal(new SkillStore({ dshHome, env: {}, platform: 'win32', fetchImpl: fetchOffline }).pluginRoot, fallback);
});

test('packSkill: saves under a custom plugins directory and keeps the scratch folder empty after a repack', async (t) => {
  const files = { 'o/r': { main: alphaFiles() } };
  const env = await makeEnv(t, { skills: [entry('alpha')], files });
  const pkg = 'dsh-skill-pack-alpha';
  const first = await env.packager.packSkill({ id: 'install:c:alpha' });
  assert.equal(first.ok, true);
  assert.equal(first.entry.path, env.pluginDir(pkg));
  assert.equal((await fsp.stat(path.join(env.pluginDir(pkg), 'package.json'))).isFile(), true);
  assert.deepEqual(await listScratch(env.store), []);

  // Change the source and repack: the old folder becomes a backup inside the scratch folder, then disappears.
  env.tick(5000);
  files['o/r'].main['skills/alpha/SKILL.md'] = files['o/r'].main['skills/alpha/SKILL.md'].replace('Intro paragraph that stays in every package.', 'Intro paragraph v2.');
  const again = await env.packager.packSkill({ id: 'install:c:alpha' });
  assert.equal(again.ok, true);
  assert.equal(again.updated, true);
  assert.deepEqual(await listScratch(env.store), [], 'backup and staging are cleaned up after a successful repack');
  assert.match(await fsp.readFile(path.join(env.pluginDir(pkg), 'skills', 'alpha', 'SKILL.md'), 'utf8'), /Intro paragraph v2\./);
});

test('packSkill: a partial selection rewrites SKILL.md with only the chosen functions', async (t) => {
  const env = await makeEnv(t, { skills: [entry('alpha')] });
  const res = await env.packager.packSkill({ id: 'install:c:alpha', parts: ['f0', 'f2'] });
  assert.equal(res.ok, true);
  assert.deepEqual(res.selectedParts, [{ id: 'f0', title: 'Plan' }, { id: 'f2', title: 'Test' }]);
  assert.equal(res.totalParts, 3);
  const dir = env.pluginDir('dsh-skill-pack-alpha');
  const packed = await fsp.readFile(path.join(dir, 'skills', 'alpha', 'SKILL.md'), 'utf8');
  assert.match(packed, /^---\nname: alpha\ndescription: Alpha helps/);
  assert.match(packed, /Intro paragraph/);
  assert.match(packed, /## Plan/);
  assert.match(packed, /### Checklist/);
  assert.match(packed, /## Test/);
  assert.doesNotMatch(packed, /## Build/);
  assert.doesNotMatch(packed, /deploy it/);
  const readme = await fsp.readFile(path.join(dir, 'README.md'), 'utf8');
  assert.match(readme, /选取的功能：Plan、Test（原文共 3 个，只打包了所选 2 个）/);
  const fm = parseSkillFrontmatter(packed);
  assert.equal(fm.ok, true);
  assert.equal(fm.name, 'alpha');
  // sibling text files still travel with the (partially) packed skill
  assert.equal(await fsp.readFile(path.join(dir, 'skills', 'alpha', 'reference.md'), 'utf8'), '# Alpha reference\n');
  const rec = (await env.store.readManifest()).entries['plugin:dsh-skill-pack-alpha'];
  assert.deepEqual(rec.selectedParts, [{ id: 'f0', title: 'Plan' }, { id: 'f2', title: 'Test' }]);
  assert.equal(rec.totalParts, 3);

  // Selecting everything is the same as no selection: the original bytes are kept.
  const full = await env.packager.packSkill({ id: 'install:c:alpha', parts: ['f2', 'f0', 'f1', 'f0'] });
  assert.equal(full.updated, true);
  assert.equal(full.selectedParts, null);
  assert.equal(await fsp.readFile(path.join(dir, 'skills', 'alpha', 'SKILL.md'), 'utf8'), alphaMd);

  await assert.rejects(() => env.packager.packSkill({ id: 'install:c:alpha', parts: [] }), (e) => e.code === 'bad-parts' && e.status === 400);
  await assert.rejects(() => env.packager.packSkill({ id: 'install:c:alpha', parts: ['f9'] }), (e) => e.code === 'bad-parts' && e.status === 409);
  await assert.rejects(() => env.packager.packSkill({ id: 'install:c:alpha', parts: 'f0' }), (e) => e.code === 'bad-parts' && e.status === 400);
  await assert.rejects(() => env.packager.packSkill({}), (e) => e.code === 'bad-request' && e.status === 400);
});

test('packSkill: refuses doc-only entries, missing ids, clashes with ordinary installs, and other bundles that own the name', async (t) => {
  const env = await makeEnv(t, { skills: [entry('alpha'), docOnlyEntry()] });
  await assert.rejects(() => env.packager.packSkill({ id: 'install:c:readme-only' }), (e) => e.code === 'not-packable' && e.status === 409);
  await assert.rejects(() => env.packager.packSkill({ id: 'install:c:missing' }), (e) => e.code === 'not-found' && e.status === 404);
  assert.deepEqual(env.state.calls, [], 'refusals happen before anything is installed');

  // A foreign bundle that happens to use the same package name
  env.state.bundles.push({ name: 'dsh-skill-pack-alpha', installed: true, enabled: true, removable: true });
  await assert.rejects(() => env.packager.packSkill({ id: 'install:c:alpha' }), (e) => e.code === 'plugin-conflict' && e.status === 409 && /dsh-skill-pack-alpha/.test(e.message));
  assert.deepEqual(env.state.calls, []);
  env.state.bundles.length = 0;

  // No plugin manager at all
  env.setManager(undefined);
  await assert.rejects(() => env.packager.packSkill({ id: 'install:c:alpha' }), (e) => e.code === 'plugin-manager-unavailable' && e.status === 503 && typeof e.next === 'string');
  env.setManager(env.pm);

  // The same skill installed as an ordinary skill blocks packing
  await env.store.install('install:c:alpha');
  assert.deepEqual([...(await env.store.probeOnce())], ['alpha']);
  await assert.rejects(() => env.packager.packSkill({ id: 'install:c:alpha' }), (e) => e.code === 'skill-installed' && e.status === 409 && /已经作为普通 Skill 安装/.test(e.message));
  assert.equal((await env.store.readManifest()).entries['plugin:dsh-skill-pack-alpha'], undefined);
});

test('packSkill: an install failure from DSH rolls the files back and leaves no manifest entry', async (t) => {
  const env = await makeEnv(t, { skills: [entry('alpha')] });
  const pkg = 'dsh-skill-pack-alpha';
  env.state.failInstall = { changed: false, application: 'failed', stage: 'install', target: pkg, error: { code: 'incompatible-version', diagnostic: 'engines.dsh not satisfied' } };
  await assert.rejects(() => env.packager.packSkill({ id: 'install:c:alpha' }), (e) => e.code === 'plugin-install-failed' && e.status === 502 && /incompatible-version/.test(e.detail) && typeof e.next === 'string');
  assert.deepEqual(await listTmp(env.store), []);
  assert.equal((await env.store.readManifest()).entries[`plugin:${pkg}`], undefined);
  await assert.rejects(() => fsp.stat(env.pluginDir(pkg)), 'new files are removed again');
  assert.deepEqual([...env.namesVisible()], []);
  assert.equal(env.state.bundles.length, 0);

  // DSH refuses because the same bundle is already installed there (and listing bundles is not available to pre-check)
  env.state.bundles.push({ name: pkg, installed: true, enabled: true, removable: true });
  env.state.listAvailable = false;
  env.state.failInstall = { changed: false, application: 'failed', stage: 'install', target: pkg, error: { code: 'already-installed' } };
  await assert.rejects(() => env.packager.packSkill({ id: 'install:c:alpha' }), (e) => e.code === 'plugin-install-failed' && /already-installed/.test(e.detail) && /插件/.test(e.message));
  env.state.listAvailable = true;
  await assert.rejects(() => fsp.stat(env.pluginDir(pkg)), 'files rolled back after the refused install');
});

test('packSkill: a failed activation removes the leftover bundle row DSH kept, so packing again succeeds', async (t) => {
  const env = await makeEnv(t, { skills: [entry('alpha')] });
  const pkg = 'dsh-skill-pack-alpha';
  env.state.failInstall = {
    leftover: pkg,
    result: {
      changed: false, application: 'failed', stage: 'enable', target: pkg,
      error: { code: 'operation-error', diagnostic: 'dsh: warning: 1 entry did not activate qiaomu-dsh-skill-pack-alpha' },
    },
  };
  await assert.rejects(() => env.packager.packSkill({ id: 'install:c:alpha' }), (e) => e.code === 'plugin-install-failed' && e.status === 502 && /enable\/failed/.test(e.detail) && /operation-error/.test(e.detail));
  // install -> the leftover is taken out again -> the plugin is listed nowhere and no file stays behind
  assert.deepEqual(env.state.calls.map((c) => c.op), ['install', 'remove']);
  assert.equal(env.state.bundles.filter((b) => b.installed).length, 0, 'no leftover row remains in the profile listing');
  assert.deepEqual([...env.namesVisible()], []);
  await assert.rejects(() => fsp.stat(env.pluginDir(pkg)));
  assert.deepEqual(await listTmp(env.store), []);
  assert.equal((await env.store.readManifest()).entries[`plugin:${pkg}`], undefined);
  assert.equal((await env.store.listInstalled()).entries.filter((e) => e.kind === 'plugin').length, 0);

  // A second attempt is not blocked by an "already-installed" leftover and succeeds normally.
  const res = await env.packager.packSkill({ id: 'install:c:alpha' });
  assert.equal(res.ok, true);
  assert.equal(res.entry.visible, true);
  assert.equal(res.entry.scope, 'skill');
  assert.deepEqual(env.state.calls.map((c) => c.op), ['install', 'remove', 'install']);
});

test('packSkill: repacking replaces files, keeps installedAt, advances updatedAt and only keeps one bundle list entry', async (t) => {
  const env = await makeEnv(t, { skills: [entry('alpha')] });
  const pkg = 'dsh-skill-pack-alpha';
  const first = await env.packager.packSkill({ id: 'install:c:alpha' });
  assert.equal(first.updated, false);
  env.tick(5000);
  const env2Files = env.store.github ? null : null;
  void env2Files;
  // Change the upstream copy (same store, new fetch text for the same path).
  const originalGetText = env.store.github.getTextFile;
  env.store.github.getTextFile = async (repo, p, branch) => {
    if (p === 'skills/alpha/SKILL.md') return { text: alphaMd.replace('Plan the work.', 'Plan v2.'), sha: 'sha2', size: alphaMd.length };
    return originalGetText(repo, p, branch);
  };
  const second = await env.packager.packSkill({ id: 'install:c:alpha', parts: ['f0'] });
  assert.equal(second.ok, true);
  assert.equal(second.updated, true);
  assert.deepEqual(env.state.calls.map((c) => c.op), ['install', 'remove', 'install']);
  assert.equal(env.state.bundles.length, 1);
  assert.equal(env.state.bundles[0].installed, true);
  const packed = await fsp.readFile(path.join(env.pluginDir(pkg), 'skills', 'alpha', 'SKILL.md'), 'utf8');
  assert.match(packed, /Plan v2\./);
  assert.doesNotMatch(packed, /## Test/);
  const rec = (await env.store.readManifest()).entries[`plugin:${pkg}`];
  assert.equal(rec.installedAt, '2026-12-27T00:00:00.000Z');
  assert.equal(rec.updatedAt, '2026-12-27T00:00:05.000Z');
  assert.deepEqual(rec.selectedParts, [{ id: 'f0', title: 'Plan' }]);
  assert.deepEqual(await listTmp(env.store), []);
  assert.deepEqual([...env.namesVisible()], ['alpha']);
});

test('packSkill: while a pack is in flight a duplicate request is refused with busy and nothing is installed twice', async (t) => {
  const env = await makeEnv(t, { skills: [entry('alpha')] });
  let release;
  env.state.gate = { promise: new Promise((resolve) => { release = resolve; }), entered: false };
  const first = env.packager.packSkill({ id: 'install:c:alpha' });
  for (let i = 0; i < 400 && !env.state.gate.entered; i += 1) await new Promise((r) => setTimeout(r, 5));
  assert.equal(env.state.gate.entered, true, 'first pack reached installBundle');
  await assert.rejects(() => env.packager.packSkill({ id: 'install:c:alpha' }), (e) => e.code === 'busy' && e.status === 409);
  release();
  const done = await first;
  assert.equal(done.ok, true);
  assert.deepEqual(env.state.calls.map((c) => c.op), ['install']);
  assert.equal((await env.store.readManifest()).entries['plugin:dsh-skill-pack-alpha'].scope, 'skill');
});

/* ------------------------------------------------------------------ collections */

test('packCollection: packs every packable skill of a collection into one bundle, notes skipped doc-only entries', async (t) => {
  const skills = [entry('alpha'), entry('beta'), docOnlyEntry()];
  const collections = [{ slug: 'starter', name: 'Starter Pack', description: 'Three useful skills together.', badge: '专题', skillIds: ['install:c:alpha', 'install:c:beta', 'install:c:readme-only'] }];
  const env = await makeEnv(t, { skills, collections });
  const pkg = 'dsh-skill-pack-set-starter';
  const res = await env.packager.packCollection({ slug: 'starter' });
  assert.equal(res.ok, true);
  assert.equal(res.updated, false);
  assert.equal(res.collection.slug, 'starter');
  assert.equal(res.collection.count, 2);
  assert.equal(res.entry.kind, 'plugin');
  assert.equal(res.entry.scope, 'collection');
  assert.equal(res.entry.collectionSlug, 'starter');
  assert.equal(res.entry.slug, `plugin:${pkg}`);
  assert.equal(res.entry.name, 'Starter Pack');
  assert.equal(res.entry.visible, true);
  assert.equal(res.entry.visibleCount, 2);
  assert.deepEqual(res.entry.skills.map((s) => s.name), ['alpha', 'beta']);
  assert.deepEqual(res.entry.skills.map((s) => s.skillId), ['install:c:alpha', 'install:c:beta']);
  assert.ok(res.notes.some((n) => /readme-only/.test(n) && /跳过/.test(n)));
  assert.deepEqual([...env.namesVisible()].sort(), ['alpha', 'beta']);
  assert.deepEqual(env.state.calls.map((c) => c.op), ['install']);
  assert.equal(env.state.calls[0].dir, env.pluginDir(pkg));

  const tree = await readTree(env.pluginDir(pkg));
  assert.equal(JSON.parse(tree['package.json']).name, pkg);
  assert.match(tree['cordis.patch.yml'], /providerName: qiaomu-dsh-skill-pack-set-starter/);
  assert.equal(tree['skills/alpha/SKILL.md'], alphaMd);
  assert.equal(tree['skills/alpha/reference.md'], '# Alpha reference\n');
  assert.equal(tree['skills/beta/SKILL.md'], betaMd);
  assert.equal(tree['skills/beta/scripts/tool.py'], 'print(2)\n');
  assert.match(tree['README.md'], /# Starter Pack · Skill 插件/);
  assert.match(tree['README.md'], /1\. `alpha`/);
  assert.match(tree['README.md'], /2\. `beta`/);
  assert.match(tree['README.md'], /选取的功能：全部内容/);
  assert.equal(tree['skills/readme-only/SKILL.md'], undefined);
  assert.equal(JSON.parse(tree['locale/zh.json']).meta.title, 'Starter Pack · Skill 插件');

  const rec = (await env.store.readManifest()).entries[`plugin:${pkg}`];
  assert.equal(rec.scope, 'collection');
  assert.equal(rec.collectionSlug, 'starter');
  assert.deepEqual(rec.skills.map((s) => s.name), ['alpha', 'beta']);
  assert.deepEqual(await listTmp(env.store), []);

  // A skill owned by a packed plugin cannot also be packed alone.
  await assert.rejects(() => env.packager.packSkill({ id: 'install:c:alpha' }), (e) => e.code === 'name-conflict' && e.status === 409 && /Starter Pack/.test(e.message));
  // And a second collection that contains the same skill is refused too.
  env.state.calls.length = 0;
});

test('packCollection: refuses unknown, doc-only-only and clashing collections', async (t) => {
  const skills = [entry('alpha'), docOnlyEntry()];
  const collections = [
    { slug: 'empty', name: 'Empty', skillIds: ['install:c:alpha'] },
    { slug: 'docs', name: 'Docs Only', skillIds: ['install:c:readme-only'] },
  ];
  const env = await makeEnv(t, { skills, collections });
  await assert.rejects(() => env.packager.packCollection({ slug: 'nope' }), (e) => e.code === 'not-found' && e.status === 404);
  await assert.rejects(() => env.packager.packCollection({ slug: 'docs' }), (e) => e.code === 'not-packable' && e.status === 409);
  await assert.rejects(() => env.packager.packCollection({}), (e) => e.code === 'bad-request' && e.status === 400);
  assert.deepEqual(env.state.calls, []);

  // Ordinary install of one member blocks the whole collection bundle.
  await env.store.install('install:c:alpha');
  await assert.rejects(() => env.packager.packCollection({ slug: 'empty' }), (e) => e.code === 'skill-installed' && e.status === 409 && /alpha/.test(e.message));
  assert.equal((await env.store.readManifest()).entries['plugin:dsh-skill-pack-set-empty'], undefined);
});

/* ------------------------------------------------------------------ uninstall */

test('uninstall: removes the bundle from DSH first, then the files and the manifest entry', async (t) => {
  const env = await makeEnv(t, { skills: [entry('alpha')] });
  const pkg = 'dsh-skill-pack-alpha';
  await env.packager.packSkill({ id: 'install:c:alpha' });
  env.state.calls.length = 0;
  const res = await env.packager.uninstall(`plugin:${pkg}`);
  assert.deepEqual(res, { ok: true, slug: `plugin:${pkg}`, removedPath: env.pluginDir(pkg) });
  assert.deepEqual(env.state.calls.map((c) => c.op), ['remove']);
  assert.equal(env.state.bundles[0].installed, false);
  assert.deepEqual([...env.namesVisible()], []);
  await assert.rejects(() => fsp.stat(env.pluginDir(pkg)));
  assert.deepEqual((await env.store.readManifest()).entries, {});
  assert.deepEqual(await listTmp(env.store), []);

  await assert.rejects(() => env.packager.uninstall(`plugin:${pkg}`), (e) => e.code === 'not-installed' && e.status === 404);
  await assert.rejects(() => env.packager.uninstall('plugin:Bad Name'), (e) => e.code === 'bad-request' && e.status === 400);
  await assert.rejects(() => env.packager.uninstall('alpha'), (e) => e.code === 'bad-request' && e.status === 400);
});

test('uninstall: when DSH refuses to remove the bundle nothing is deleted', async (t) => {
  const env = await makeEnv(t, { skills: [entry('alpha')] });
  const pkg = 'dsh-skill-pack-alpha';
  await env.packager.packSkill({ id: 'install:c:alpha' });
  env.state.failRemove = { changed: false, application: 'failed', stage: 'remove', target: pkg, error: { code: 'bundle-in-use', diagnostic: 'in use' } };
  await assert.rejects(() => env.packager.uninstall(`plugin:${pkg}`), (e) => e.code === 'plugin-remove-failed' && e.status === 500 && /bundle-in-use/.test(e.detail));
  assert.equal((await fsp.stat(env.pluginDir(pkg))).isDirectory(), true);
  assert.ok((await env.store.readManifest()).entries[`plugin:${pkg}`]);
  assert.deepEqual([...env.namesVisible()], ['alpha']);
});

test('uninstall: a bundle that is already gone from DSH (files left behind) is still cleaned up', async (t) => {
  const env = await makeEnv(t, { skills: [entry('alpha')] });
  const pkg = 'dsh-skill-pack-alpha';
  await env.packager.packSkill({ id: 'install:c:alpha' });
  // Simulate the user removing the plugin in DSH's Plugins page behind our back.
  env.state.visible.delete(pkg);
  env.state.bundles[0].installed = false;
  env.state.bundles[0].enabled = false;
  env.state.calls.length = 0;
  const res = await env.packager.uninstall(`plugin:${pkg}`);
  assert.equal(res.ok, true);
  assert.deepEqual(env.state.calls, [], 'removeBundle is skipped when DSH no longer lists the bundle');
  await assert.rejects(() => fsp.stat(env.pluginDir(pkg)));
  assert.deepEqual((await env.store.readManifest()).entries, {});
});

test('packSkill: refuses the Mondo skill now included with dsh-image-MCP', async (t) => {
  const env = await makeEnv(t, { skills: [entry('qiaomu-mondo-poster-design')] });
  await assert.rejects(() => env.packager.packSkill({ id: 'install:c:qiaomu-mondo-poster-design', name: 'qiaomu-mondo-poster-design' }), (e) => {
    assert.equal(e.code, 'bundled-in-dsh-image-mcp');
    assert.equal(e.status, 409);
    assert.match(e.message, /dsh-image-MCP 1\.3\.0/);
    assert.match(e.next, /generate_mondo_poster/);
    return true;
  });
  assert.deepEqual(env.state.calls, []);
  assert.deepEqual((await env.store.readManifest()).entries, {});
  await assert.rejects(() => fsp.stat(env.store.pluginRoot), { code: 'ENOENT' });
});

test('packCollection: skips Mondo because it now ships with dsh-image-MCP, and refuses a Mondo-only collection', async (t) => {
  const mondo = entry('qiaomu-mondo-poster-design');
  const skills = [mondo, entry('alpha')];
  const collections = [
    { slug: 'starter', name: 'Starter Pack', description: 'Mixed collection.', badge: '专题', skillIds: [mondo.id, 'install:c:alpha'] },
    { slug: 'mondo-only', name: 'Mondo Only', description: 'Only the bundled skill.', badge: '专题', skillIds: [mondo.id] },
  ];
  const env = await makeEnv(t, { skills, collections });
  const res = await env.packager.packCollection({ slug: 'starter' });
  assert.equal(res.ok, true);
  assert.equal(res.collection.slug, 'starter');
  assert.deepEqual(res.entry.skills.map((s) => s.name), ['alpha']);
  assert.ok(res.notes.some((n) => /qiaomu-mondo-poster-design/.test(n) && /dsh-image-MCP 1\.3\.0/.test(n) && /已跳过/.test(n)));
  assert.deepEqual([...env.namesVisible()], ['alpha']);
  const tree = await readTree(env.pluginDir('dsh-skill-pack-set-starter'));
  assert.equal(tree['skills/qiaomu-mondo-poster-design/SKILL.md'], undefined);
  assert.ok(tree['skills/alpha/SKILL.md']);

  const before = env.state.calls.length;
  await assert.rejects(() => env.packager.packCollection({ slug: 'mondo-only' }), (e) => {
    assert.equal(e.code, 'bundled-in-dsh-image-mcp');
    assert.equal(e.status, 409);
    assert.match(e.message, /dsh-image-MCP 1\.3\.0/);
    assert.match(e.next, /generate_mondo_poster/);
    return true;
  });
  assert.equal(env.state.calls.length, before, 'a Mondo-only collection must not install anything');
});

/* ------------------------------------------------------ Task 6: AAS packing */

test('templates: AAS packages use aas prefixes/row ids while Qiaomu defaults stay unchanged', () => {
  assert.equal(skillPackageName('writing-plans'), 'dsh-skill-pack-writing-plans');
  assert.equal(collectionPackageName('c1'), 'dsh-skill-pack-set-c1');
  assert.equal(skillPackageName('brainstorming', 'aas'), 'dsh-skill-pack-aas-brainstorming');
  assert.equal(collectionPackageName('essentials', 'aas'), 'dsh-skill-pack-aas-set-essentials');
  assert.equal(isValidPackName('dsh-skill-pack-aas-brainstorming', 'skill'), true);
  assert.equal(isValidPackName('dsh-skill-pack-aas-set-essentials', 'collection'), true);
  assert.equal(isValidPackName('dsh-skill-pack-aas-set-essentials', 'skill'), false);
  assert.equal(isValidPackName('dsh-skill-pack-set-x', 'skill'), false);
  const skillsDir = path.join(os.tmpdir(), 'skill-packs', 'skills');
  const patch = buildPackCordisPatch('dsh-skill-pack-aas-brainstorming', skillsDir, 'aas');
  assert.match(patch, /id: aas-dsh-skill-pack-aas-brainstorming/);
  assert.match(patch, /providerName: aas-dsh-skill-pack-aas-brainstorming/);
  const qiaomuPatch = buildPackCordisPatch('dsh-skill-pack-writing-plans', skillsDir);
  assert.match(qiaomuPatch, /id: qiaomu-dsh-skill-pack-writing-plans/);
  const pkg = JSON.parse(buildPackPackageJson({ packageName: 'dsh-skill-pack-aas-brainstorming', title: 'Brainstorming', description: 'd', source: 'aas' }));
  assert.deepEqual(pkg.keywords, ['dsh', 'deepseek-harness', 'skill', 'skill-pack', 'agentic-awesome-skills']);
  const qpkg = JSON.parse(buildPackPackageJson({ packageName: 'dsh-skill-pack-writing-plans', title: 'W', description: 'd' }));
  assert.deepEqual(qpkg.keywords, ['dsh', 'deepseek-harness', 'skill', 'skill-pack', 'skills.qiaomu.ai']);
});

test('packSkill/packCollection: AAS source packs aas bundles, skips blocked members and never reads qiaomu entries', async (t) => {
  const aasSkills = [
    { id: 'aas:alpha', rawId: 'alpha', title: 'Alpha Tool', description: 'Alpha from AAS', path: 'skills/alpha', category: 'general', risk: 'low', source: 'community', dateAdded: null, license: 'MIT', licenseSource: '', licenseAttribution: '', tags: [], installName: 'alpha', installable: true, blockedReason: '', blockedDetail: '', bundles: ['starter'] },
    { id: 'aas:bad', rawId: 'bad', title: 'Bad Skill', description: 'Blocked one', path: 'skills/bad', category: 'general', risk: 'high', source: 'community', dateAdded: null, license: '', licenseSource: '', licenseAttribution: '', tags: [], installName: '', installable: false, blockedReason: 'invalid-skill', blockedDetail: '坏的 SKILL.md', bundles: ['starter'] },
  ];
  const aasRaw = { schemaVersion: 1, generatedAt: '2026-12-28T00:00:00.000Z', upstream: { repo: 'sickn33/agentic-awesome-skills', branch: 'main', version: '23.5.0' }, meta: { title: 'Agentic Awesome Skills', totalSkills: 2, installableCount: 1 }, categories: [{ slug: 'general', name: 'general', description: '', skillCount: 2 }], bundles: [{ id: 'starter', name: 'Starter', description: 'Starter pack', skillIds: ['aas:alpha', 'aas:bad'] }], skills: aasSkills };
  const env = await makeEnv(t, {
    files: { 'sickn33/agentic-awesome-skills': { main: { 'skills/alpha/SKILL.md': alphaMd, 'skills/alpha/reference.md': '# ref\n' } } },
    aasRaw,
    skills: [entry('other')],
  });
  // without source the aas id is not visible in qiaomu
  await assert.rejects(() => env.packager.packSkill({ id: 'aas:alpha' }), (e) => e.code === 'not-found' && e.status === 404);
  await assert.rejects(() => env.packager.packSkill({ id: 'aas:bad', source: 'aas' }), (e) => e.code === 'entry-blocked' && e.status === 422 && /坏的 SKILL\.md/.test(e.detail));
  const parts = await env.packager.getParts('aas:alpha', { source: 'aas' });
  assert.equal(parts.ok, true);
  assert.equal(parts.skillName, 'alpha');
  await assert.rejects(() => env.packager.getParts('aas:alpha'), (e) => e.code === 'not-found');
  const packed = await env.packager.packSkill({ id: 'aas:alpha', source: 'aas' });
  assert.equal(packed.entry.packageName, 'dsh-skill-pack-aas-alpha');
  const dir = env.pluginDir('dsh-skill-pack-aas-alpha');
  const tree = await readTree(dir);
  assert.ok(tree['skills/alpha/SKILL.md']);
  assert.ok(tree['skills/alpha/reference.md']);
  const patch = tree['cordis.patch.yml'];
  assert.match(patch, /id: aas-dsh-skill-pack-aas-alpha/);
  const manifest = JSON.parse(await fsp.readFile(env.store.manifestFile, 'utf8'));
  const rec = manifest.entries['plugin:dsh-skill-pack-aas-alpha'];
  assert.equal(rec.marketSource, 'aas');
  assert.equal(rec.title, 'Alpha Tool');
  assert.equal(rec.packageName, 'dsh-skill-pack-aas-alpha');
  const listed = await env.store.listInstalled();
  assert.equal(listed.entries.find((e) => e.packageName === 'dsh-skill-pack-aas-alpha').marketSource, 'aas');
  // alpha already lives inside a packed plugin, so the collection must refuse until that plugin is removed
  await assert.rejects(() => env.packager.packCollection({ slug: 'starter', source: 'aas' }), (e) => e.code === 'name-conflict' && e.status === 409);
  await env.packager.uninstall('plugin:dsh-skill-pack-aas-alpha');
  const col = await env.packager.packCollection({ slug: 'starter', source: 'aas' });
  assert.equal(col.entry.packageName, 'dsh-skill-pack-aas-set-starter');
  assert.ok(col.notes.some((n) => n.includes('Bad Skill') && n.includes('坏的 SKILL.md')));
  const colTree = await readTree(env.pluginDir('dsh-skill-pack-aas-set-starter'));
  assert.match(colTree['cordis.patch.yml'], /id: aas-dsh-skill-pack-aas-set-starter/);
  assert.ok(colTree['skills/alpha/SKILL.md']);
  assert.ok(!Object.keys(colTree).some((k) => k.includes('bad')));
  await assert.rejects(() => env.packager.packCollection({ slug: 'starter' }), (e) => e.code === 'not-found');
});
