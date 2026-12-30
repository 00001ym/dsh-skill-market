import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { apply, pickAasCatalogUrl, resolveAasCatalogPath, pickAnthropicCatalogUrl, resolveAnthropicCatalogPath } from '../index.js';

function makeCtx() {
  let registered = null;
  const ctx = {
    webServer: { register(route) { registered = route; return () => {}; } },
    effect(fn) { fn(); },
    inject(deps, cb) { cb(ctx); },
    get() { return undefined; },
    logger() { return { warn() {} }; },
  };
  return { ctx, handler: () => registered.handler };
}

function call(handler, { method = 'GET', url, body, headers = {} } = {}) {
  return new Promise((resolve) => {
    const baseHeaders = { host: '127.0.0.1:13452', origin: 'http://127.0.0.1:13452', ...headers };
    let req;
    if (method === 'GET') {
      req = { method, url, headers: baseHeaders, socket: { remoteAddress: '127.0.0.1' } };
    } else {
      req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
      Object.assign(req, { method, url, headers: baseHeaders, socket: { remoteAddress: '127.0.0.1' } });
    }
    const res = {
      status: 0, body: null, writableEnded: false, destroyed: false,
      writeHead(status) { this.status = status; },
      end(text) { this.body = text ? JSON.parse(text) : null; this.writableEnded = true; resolve({ status: this.status, body: this.body }); },
    };
    handler(req, res);
  });
}

const AAS_FILE_RAW = {
  schemaVersion: 1, generatedAt: '2026-12-28T00:00:00.000Z', upstream: { repo: 'sickn33/agentic-awesome-skills', branch: 'main', version: '23.5.0' },
  meta: { title: 'Agentic Awesome Skills', totalSkills: 1, installableCount: 1 },
  categories: [{ slug: 'design', name: 'design', description: '', skillCount: 1 }], bundles: [],
  skills: [{ id: 'aas:brainstorming', rawId: 'brainstorming', title: 'Brainstorming', description: 'Design helper', path: 'skills/brainstorming', category: 'design', risk: 'critical', source: 'community', dateAdded: null, license: 'MIT', licenseSource: '', licenseAttribution: '', tags: [], installName: 'brainstorming', installable: true, blockedReason: '', blockedDetail: '', bundles: [] }],
};

test('pickAasCatalogUrl/resolveAasCatalogPath: https only, env wins, default path is data/aas-catalog.json', () => {
  assert.equal(pickAasCatalogUrl({}, {}), '');
  assert.equal(pickAasCatalogUrl({ aasCatalogUrl: 'http://insecure.test/a.json' }, {}), '');
  assert.equal(pickAasCatalogUrl({ aasCatalogUrl: 'https://ok.test/a.json' }, {}), 'https://ok.test/a.json');
  assert.equal(pickAasCatalogUrl({ aasCatalogUrl: 'https://config.test/a.json' }, { DSH_SKILL_MARKET_AAS_CATALOG_URL: 'https://env.test/a.json' }), 'https://env.test/a.json');
  assert.equal(resolveAasCatalogPath({}, 'C:\\plugin'), path.join('C:\\plugin', 'data', 'aas-catalog.json'));
  assert.equal(resolveAasCatalogPath({ aasCatalogPath: 'relative\\x.json' }, 'C:\\plugin'), path.resolve('relative\\x.json'));
});

test('pickAnthropicCatalogUrl/resolveAnthropicCatalogPath: https only, env wins, default is the bundled catalog', () => {
  assert.equal(pickAnthropicCatalogUrl({}, {}), '');
  assert.equal(pickAnthropicCatalogUrl({ anthropicCatalogUrl: 'http://insecure.test/a.json' }, {}), '');
  assert.equal(pickAnthropicCatalogUrl({ anthropicCatalogUrl: 'https://ok.test/a.json' }, {}), 'https://ok.test/a.json');
  assert.equal(pickAnthropicCatalogUrl({ anthropicCatalogUrl: 'https://config.test/a.json' }, { DSH_SKILL_MARKET_ANTHROPIC_CATALOG_URL: 'https://env.test/a.json' }), 'https://env.test/a.json');
  assert.equal(resolveAnthropicCatalogPath({}, 'C:\\plugin'), path.join('C:\\plugin', 'data', 'anthropic-catalog.json'));
  assert.equal(resolveAnthropicCatalogPath({ anthropicCatalogPath: 'relative\\x.json' }, 'C:\\plugin'), path.resolve('relative\\x.json'));
});

test('api: catalog?source=anthropic serves the bundled C source with marketSource anthropic', async (t) => {
  const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), 'skill-market-api-c-'));
  t.after(() => fsp.rm(tmp, { recursive: true, force: true }));
  const { ctx, handler } = makeCtx();
  apply(ctx, { anthropicCatalogUrl: '', pluginsDir: path.join(tmp, 'plugins') });
  const h = handler();
  const ok = await call(h, { url: '/skill-market/api/catalog?source=anthropic' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.ok, true);
  assert.equal(ok.body.marketSource, 'anthropic');
  assert.equal(ok.body.source, 'bundled');
  assert.equal(ok.body.catalog.skills.length, 19);
  assert.equal(ok.body.catalog.skills.every((s) => s.marketSource === 'anthropic' && s.id.startsWith('anthropic:')), true);
  assert.equal(ok.body.catalog.skills.find((s) => s.slug === 'doc-coauthoring').installMode, 'unavailable');
});

test('api: catalog?source=aas serves the bundled enriched catalog and tags marketSource; bad source is 400', async (t) => {
  const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), 'skill-market-api-'));
  t.after(() => fsp.rm(tmp, { recursive: true, force: true }));
  const file = path.join(tmp, 'aas-catalog.json');
  await fsp.writeFile(file, JSON.stringify(AAS_FILE_RAW), 'utf8');
  const { ctx, handler } = makeCtx();
  apply(ctx, { aasCatalogPath: file, aasCatalogUrl: '', pluginsDir: path.join(tmp, 'plugins') });
  const h = handler();
  const ok = await call(h, { url: '/skill-market/api/catalog?source=aas' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.ok, true);
  assert.equal(ok.body.marketSource, 'aas');
  assert.equal(ok.body.source, 'bundled');
  assert.equal(ok.body.catalog.skills[0].id, 'aas:brainstorming');
  assert.equal(ok.body.catalog.skills[0].marketSource, 'aas');
  assert.equal(ok.body.catalog.skills[0].risk, 'critical');
  const bad = await call(h, { url: '/skill-market/api/catalog?source=github' });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error.code, 'bad-source');
  const badParts = await call(h, { url: '/skill-market/api/skill-parts?source=nope&id=aas:brainstorming' });
  assert.equal(badParts.status, 400);
  assert.equal(badParts.body.error.code, 'bad-source');
  const badInstall = await call(h, { method: 'POST', url: '/skill-market/api/install', body: { id: 'aas:brainstorming', source: 'nope' }, headers: { 'x-skill-market': '1' } });
  assert.equal(badInstall.status, 400);
  assert.equal(badInstall.body.error.code, 'bad-source');
});
