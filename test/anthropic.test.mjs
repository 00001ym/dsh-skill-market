import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SkillStore } from '../lib/installer.js';
import { SkillPackager } from '../lib/packager.js';
import { isValidPackName, skillPackageName, collectionPackageName, packRowId } from '../lib/pack-templates.js';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const snapshot = path.join(repo, 'data', 'anthropic-skills');
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

/** Minimal DSH plugin manager double: records what installBundle receives and reflects bundled skills. */
function makePluginManager() {
  const bundles = new Map();
  const calls = [];
  const pm = {
    async listBundles() { return Array.from(bundles.values(), (b) => ({ ...b })); },
    async installBundle(dir) {
      calls.push(['install', dir]);
      const pkg = JSON.parse(await fsp.readFile(path.join(dir, 'package.json'), 'utf8'));
      bundles.set(pkg.name, { name: pkg.name, version: pkg.version, installed: true, enabled: true, removable: true });
      return { application: 'applied', stage: 'enable', target: pkg.name, bundle: { name: pkg.name } };
    },
    async removeBundle(name) {
      calls.push(['remove', name]);
      if (!bundles.has(name)) return { changed: false, application: 'failed', stage: 'remove', target: name };
      bundles.delete(name);
      return { changed: true, application: 'applied', stage: 'remove', target: name };
    },
  };
  return { pm, bundles, calls };
}

async function makeEnv(t) {
  const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), 'skill-market-anthropic-'));
  t.after(() => fsp.rm(tmp, { recursive: true, force: true }));
  const store = new SkillStore({
    dshHome: path.join(tmp, 'dsh-home'),
    pluginsDir: path.join(tmp, 'plugins'),
    fetchImpl: async () => { throw new Error('unit tests must stay offline'); },
    sleep: async () => {},
    github: {
      getTree: async () => { throw new Error('anthropic source must not call GitHub getTree'); },
      getTextFile: async () => { throw new Error('anthropic source must not call GitHub getTextFile'); },
    },
  });
  const { pm, bundles, calls } = makePluginManager();
  const packager = new SkillPackager({ store, getPluginManager: () => pm, sleep: async () => {} });
  return { tmp, store, packager, pm, bundles, calls };
}

test('anthropic: bundled snapshot has 19 entries, 18 installable and one licence-blocked view-only entry', async (t) => {
  const { store } = await makeEnv(t);
  const result = await store.getCatalog({ source: 'anthropic' });
  assert.equal(result.source, 'bundled');
  assert.equal(result.catalog.meta.title, 'Anthropic Skills');
  assert.equal(result.catalog.meta.upstream.commit, '719bc4d770751e89b8937629f83a2f87bcdef070');
  assert.equal(result.catalog.skills.length, 19);
  assert.equal(result.catalog.collections.length, 5);
  assert.equal(result.catalog.categories.length, 5);
  assert.equal(result.catalog.skills.filter((s) => s.installMode === 'direct').length, 18);
  const blocked = result.catalog.skills.find((s) => s.slug === 'doc-coauthoring');
  assert.equal(blocked.installMode, 'unavailable');
  assert.equal(blocked.blockedReason, 'license-unclear');
  assert.equal(blocked.license, 'Unspecified');
  assert.equal(blocked.compatibility, 'license-restricted');
  assert.equal(result.catalog.skills.every((s) => s.id.startsWith('anthropic:') && s.marketSource === 'anthropic'), true);
  assert.deepEqual(result.catalog.collections.map((c) => c.slug), ['document-skills', 'example-skills', 'claude-api', 'academy-guide', 'discernment-nudge']);
  const canvas = result.catalog.skills.find((s) => s.slug === 'canvas-design');
  assert.ok(canvas.fileCount > 50, 'canvas-design must report its full companion tree');
  assert.ok(canvas.totalBytes > 3 * 1024 * 1024, 'canvas-design must keep its font payload');
  await assert.rejects(store.install('anthropic:doc-coauthoring', { source: 'anthropic' }), (e) => e.code === 'entry-blocked');
});

test('anthropic: normalizer is idempotent and rejects unsafe ids/paths', async () => {
  const { normalizeAnthropicCatalog } = await import('../lib/core.js');
  const raw = JSON.parse(await fsp.readFile(path.join(repo, 'data', 'anthropic-catalog.json'), 'utf8'));
  const once = normalizeAnthropicCatalog(raw);
  const twice = normalizeAnthropicCatalog(once);
  assert.deepEqual(twice.skills, once.skills);
  assert.deepEqual(twice.categories, once.categories);
  assert.deepEqual(twice.collections, once.collections);
  const forged = { ...raw, skills: [{ ...raw.skills[0], snapshotDir: '../escape', installable: true }] };
  const bad = normalizeAnthropicCatalog(forged).skills[0];
  assert.equal(bad.installMode, 'unavailable');
  assert.equal(bad.blockedReason, 'bad-path');
});

test('anthropic: install copies the complete binary snapshot and records source ownership', async (t) => {
  const { store } = await makeEnv(t);
  const { catalog } = await store.getCatalog({ source: 'anthropic' });
  const entry = catalog.skills.find((s) => s.slug === 'canvas-design');
  const installed = await store.install(entry.id, { source: 'anthropic' });
  assert.equal(installed.entry.marketSource, 'anthropic');
  const dir = path.join(store.skillsRoot, 'canvas-design');
  const font = 'canvas-fonts';
  const listed = await fsp.readdir(path.join(dir, font));
  assert.ok(listed.includes('LICENSE.txt') || listed.some((f) => f.endsWith('.ttf')), 'font resources must be present');
  const sourceFiles = [];
  async function walk(base, rel = '') {
    for (const item of await fsp.readdir(path.join(base, rel), { withFileTypes: true })) {
      const next = rel ? `${rel}/${item.name}` : item.name;
      if (item.isDirectory()) await walk(base, next); else sourceFiles.push(next);
    }
  }
  await walk(path.join(snapshot, 'canvas-design'));
  assert.equal(sourceFiles.length, entry.fileCount);
  for (const rel of sourceFiles) {
    const a = await fsp.readFile(path.join(dir, rel));
    const b = await fsp.readFile(path.join(snapshot, 'canvas-design', rel));
    assert.equal(sha256(a), sha256(b), `installed file differs: ${rel}`);
  }
  const manifest = await store.listInstalled();
  const rec = manifest.entries.find((e) => e.slug === 'canvas-design');
  assert.equal(rec.marketSource, 'anthropic');
  assert.equal(rec.fileCount, entry.fileCount);
  const dumped = JSON.stringify(rec);
  assert.ok(!dumped.includes('"type":"Buffer"'), 'manifest must not inline binary buffers');
});

test('anthropic: packSkill packs a binary-bearing skill into a valid C-prefixed plugin folder', async (t) => {
  const { store, packager, calls } = await makeEnv(t);
  const { catalog } = await store.getCatalog({ source: 'anthropic' });
  const entry = catalog.skills.find((s) => s.slug === 'canvas-design');
  const pkgName = skillPackageName('canvas-design', 'anthropic');
  assert.equal(pkgName, 'dsh-skill-pack-anthropic-canvas-design');
  assert.ok(isValidPackName(pkgName, 'skill'));
  assert.ok(!isValidPackName('dsh-skill-pack-anthropic-set-document-skills', 'skill'));
  assert.ok(isValidPackName(collectionPackageName('document-skills', 'anthropic'), 'collection'));
  assert.equal(packRowId(pkgName, 'anthropic'), `anthropic-${pkgName}`);
  const result = await packager.packSkill({ id: entry.id, source: 'anthropic', parts: null });
  assert.equal(result.ok, true);
  assert.equal(result.entry.marketSource, 'anthropic');
  assert.equal(calls[0][0], 'install');
  const dir = path.join(store.pluginRoot, pkgName);
  const pkg = JSON.parse(await fsp.readFile(path.join(dir, 'package.json'), 'utf8'));
  assert.equal(pkg.name, pkgName);
  assert.ok(pkg.files.includes('skills'));
  const fonts = await fsp.readdir(path.join(dir, 'skills', 'canvas-design', 'canvas-fonts'));
  assert.ok(fonts.length > 1, 'packed plugin must retain the binary font directory');
  const skillMd = await fsp.readFile(path.join(dir, 'skills', 'canvas-design', 'SKILL.md'), 'utf8');
  assert.match(skillMd, /^---\nname: canvas-design/);
  const patch = await fsp.readFile(path.join(dir, pkg.dsh.bundle.patch), 'utf8');
  assert.match(patch, /anthropic-dsh-skill-pack-anthropic-canvas-design/);
  assert.match(patch, /bundledSkillDir:/);
});

test('anthropic: packCollection builds the full document-skills set', async (t) => {
  const { store, packager } = await makeEnv(t);
  const pkgName = collectionPackageName('document-skills', 'anthropic');
  assert.equal(pkgName, 'dsh-skill-pack-anthropic-set-document-skills');
  const result = await packager.packCollection({ slug: 'document-skills', source: 'anthropic' });
  assert.equal(result.ok, true);
  const dir = path.join(store.pluginRoot, pkgName);
  const skillsDir = path.join(dir, 'skills');
  const names = (await fsp.readdir(skillsDir, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  assert.deepEqual(names, ['docx', 'pdf', 'pptx', 'xlsx']);
  for (const name of names) {
    assert.ok((await fsp.readFile(path.join(skillsDir, name, 'LICENSE.txt'), 'utf8')).trimStart().startsWith('Apache License'), `missing licence for ${name}`);
  }
  const manifest = await store.listInstalled();
  const rec = manifest.entries.find((e) => e.packageName === pkgName);
  assert.equal(rec.marketSource, 'anthropic');
  assert.equal(rec.scope, 'collection');
});
