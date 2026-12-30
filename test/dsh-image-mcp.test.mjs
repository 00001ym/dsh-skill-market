import test from 'node:test';
import assert from 'node:assert/strict';
import {
  annotateCatalogWithDshImageMcp,
  dshImageMcpBundledError,
  dshImageMcpBundledInfo,
  dshImageMcpCollectionSkipNote,
  dshImageMcpMigrationForInstalled,
} from '../lib/dsh-image-mcp.js';

test('dsh-image-MCP sync: only the Mondo skill is marked as included with the plugin', () => {
  assert.deepEqual(dshImageMcpBundledInfo('qiaomu-mondo-poster-design'), {
    pluginName: 'dsh-image-MCP',
    packageName: '@local/dsh-image-mcp',
    sinceVersion: '1.3.0',
    tool: 'generate_mondo_poster',
  });
  assert.equal(dshImageMcpBundledInfo('alpha'), null);
  assert.equal(dshImageMcpBundledInfo({ name: 'qiaomu-mondo-poster-design-extra' }), null);
  assert.equal(dshImageMcpBundledInfo(null), null);
});

test('dsh-image-MCP sync: catalog annotation touches only the Mondo entry and hides no other skill', () => {
  const catalog = {
    skills: [
      { id: 'install:c:qiaomu-mondo-poster-design', name: 'qiaomu-mondo-poster-design', installMode: 'install' },
      { id: 'install:c:alpha', name: 'alpha', installMode: 'install' },
    ],
    collections: [{ slug: 'starter', skillIds: ['install:c:qiaomu-mondo-poster-design', 'install:c:alpha'] }],
  };
  const annotated = annotateCatalogWithDshImageMcp(catalog);
  assert.equal(annotated.skills.length, 2);
  assert.equal(annotated.skills[0].bundledWith.pluginName, 'dsh-image-MCP');
  assert.equal(annotated.skills[0].bundledWith.sinceVersion, '1.3.0');
  assert.equal(annotated.skills[0].bundledWith.tool, 'generate_mondo_poster');
  assert.equal(annotated.skills[1].bundledWith, undefined);
  assert.deepEqual(annotated.collections, catalog.collections);
  // The input catalog is not mutated.
  assert.equal(catalog.skills[0].bundledWith, undefined);
});

test('dsh-image-MCP sync: the bundled guard explains what happened and what to do next', () => {
  const error = dshImageMcpBundledError();
  assert.equal(error.code, 'bundled-in-dsh-image-mcp');
  assert.equal(error.status, 409);
  assert.match(error.message, /qiaomu-mondo-poster-design/);
  assert.match(error.message, /dsh-image-MCP 1\.3\.0/);
  assert.match(error.next, /generate_mondo_poster/);
  assert.match(error.next, /插件/);
});

test('dsh-image-MCP sync: migration hints cover old standalone installs and plugins, nothing else', () => {
  const legacyPlugin = dshImageMcpMigrationForInstalled({
    kind: 'plugin',
    slug: 'plugin:dsh-skill-pack-qiaomu-mondo-poster-design',
    packageName: 'dsh-skill-pack-qiaomu-mondo-poster-design',
    skills: [{ name: 'qiaomu-mondo-poster-design' }],
  });
  assert.equal(legacyPlugin.pluginName, 'dsh-image-MCP');
  assert.equal(legacyPlugin.sinceVersion, '1.3.0');
  assert.equal(legacyPlugin.legacyPackageName, undefined);
  // A collection packed before 1.3.0 that happened to include Mondo is also migrated.
  assert.ok(dshImageMcpMigrationForInstalled({
    kind: 'plugin',
    slug: 'plugin:dsh-skill-pack-set-starter',
    packageName: 'dsh-skill-pack-set-starter',
    skills: [{ name: 'alpha' }, { name: 'qiaomu-mondo-poster-design' }],
  }));
  // A separately installed Mondo skill is superseded as well.
  assert.ok(dshImageMcpMigrationForInstalled({
    kind: 'skill',
    slug: 'qiaomu-mondo-poster-design',
    skillName: 'qiaomu-mondo-poster-design',
  }));
  // Unrelated skills and plugins stay untouched.
  assert.equal(dshImageMcpMigrationForInstalled({
    kind: 'plugin',
    slug: 'plugin:dsh-skill-pack-alpha',
    packageName: 'dsh-skill-pack-alpha',
    skills: [{ name: 'alpha' }],
  }), null);
  assert.equal(dshImageMcpMigrationForInstalled({ kind: 'skill', slug: 'alpha', skillName: 'alpha' }), null);
  assert.equal(dshImageMcpMigrationForInstalled(null), null);
});

test('dsh-image-MCP sync: collection skip note names the included skill and the plugin version', () => {
  const note = dshImageMcpCollectionSkipNote({ name: 'qiaomu-mondo-poster-design' });
  assert.match(note, /qiaomu-mondo-poster-design/);
  assert.match(note, /dsh-image-MCP 1\.3\.0/);
  assert.match(note, /已跳过/);
});
