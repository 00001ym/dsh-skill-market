/**
 * dsh-skill-market — host entry.
 *
 * Serves the skill市场 API on the DSH web server and installs skills from
 * the 乔木 Skill 推荐网 catalog into <DSH_HOME>/skills/<name>/.
 *
 * Routes (all loopback + same-origin only):
 *   GET  /skill-market/api/ping
 *   GET  /skill-market/api/catalog[?refresh=1]   → { ok, catalog, source, savedAt, stale, warning? }
 *   GET  /skill-market/api/installed            → { ok, entries, skillsRoot, pluginsRoot, probed }
 *   GET  /skill-market/api/skill-parts?id=<skillId> → { ok, parts:[{id,title,chars,markdown}], whole, totalParts? }
 *   POST /skill-market/api/install   { id }     → { ok, entry, updated, skipped, notes }   (x-skill-market: 1)
 *   POST /skill-market/api/uninstall { slug }   → { ok, slug, removedPath }                (x-skill-market: 1)
 *        slug 'plugin:<packageName>' removes a packed plugin through DSH's pluginManager.
 *   POST /skill-market/api/pack      { id, parts? } → { ok, entry, updated, notes, selectedParts, totalParts }
 *   POST /skill-market/api/pack-collection { slug } → { ok, entry, updated, notes, collection }
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MarketError, normalizeCatalog, normalizeAasCatalog, normalizeAnthropicCatalog, parseMarketSource } from './lib/core.js';
import { GitHubClient } from './lib/github.js';
import { SkillStore, resolveDshHome, resolvePluginsDir, DEFAULT_CATALOG_URL } from './lib/installer.js';
import { SkillPackager } from './lib/packager.js';
import { annotateCatalogWithDshImageMcp } from './lib/dsh-image-mcp.js';

export const name = 'skill-market';

export const inject = ['webServer'];

const ROUTE = '/skill-market/api';
const CSRF_HEADER = 'x-skill-market';
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1', 'localhost']);
const MAX_BODY = 16 * 1024;
const PLUGIN_DIR = path.dirname(fileURLToPath(import.meta.url));

class ApiError extends Error {
  constructor(status, code, message, next) {
    super(message || code);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.next = next || '';
  }
}

function send(res, status, body) {
  if (res.writableEnded || res.destroyed) return;
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(text),
  });
  res.end(text);
}

function sendError(res, status, error) {
  return send(res, status, {
    ok: false,
    error: {
      code: error.code || 'internal',
      message: error.message || '操作失败了',
      next: error.next || '',
      detail: error.detail ? String(error.detail) : '',
    },
  });
}

/** Only same-origin loopback callers may read or change installed skills. */
function untrusted(req) {
  const headers = req?.headers || {};
  if (!LOOPBACK.has(String(req?.socket?.remoteAddress || ''))) return 'remote address is not loopback';
  if (headers.forwarded || headers['x-forwarded-for'] || headers['x-forwarded-host'] || headers['x-real-ip']) {
    return 'request arrived through a proxy';
  }
  const origin = String(headers.origin || '');
  if (!origin || origin === 'null' || /^dsh-app:\/\//iu.test(origin)) return '';
  try {
    const parsed = new URL(origin);
    if (parsed.host !== String(headers.host || '')) return 'origin does not match host';
    if (!LOOPBACK.has(parsed.hostname)) return 'origin is not loopback';
  } catch {
    return 'origin header is not a valid URL';
  }
  return '';
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let tooLarge = false;
    const chunks = [];
    req.on('data', (chunk) => {
      if (tooLarge) return;
      size += chunk.length;
      if (size > MAX_BODY) {
        tooLarge = true;
        reject(new ApiError(413, 'bad-request', '请求内容太大了', '刷新页面后再试。'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) return;
      if (size === 0) { resolve({}); return; }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          reject(new ApiError(400, 'bad-request', '请求内容格式不对', '刷新页面后再试。'));
          return;
        }
        resolve(parsed);
      } catch {
        reject(new ApiError(400, 'bad-request', '请求内容格式不对', '刷新页面后再试。'));
      }
    });
    req.on('error', () => reject(new ApiError(400, 'bad-request', '请求中断了', '再试一次。')));
    req.on('aborted', () => reject(new ApiError(400, 'bad-request', '请求中断了', '再试一次。')));
  });
}

function registerOptional(ctx, deps, callback) {
  if (typeof ctx.inject === 'function') {
    ctx.inject(deps, callback);
    return;
  }
  try {
    const available = deps.every((dep) => (typeof ctx.get === 'function' ? ctx.get(dep) : ctx[dep]) !== undefined);
    if (available) callback(ctx);
  } catch { /* optional service unavailable */ }
}

function logWarn(ctx, message) {
  try {
    const logger = ctx && typeof ctx.logger === 'function' ? ctx.logger() : ctx && ctx.logger;
    if (logger && typeof logger.warn === 'function') logger.warn('[skill-market] ' + message);
  } catch { /* logging must never break the route */ }
}

function pickCatalogUrl(config) {
  const envValue = process.env.DSH_SKILL_MARKET_CATALOG_URL;
  const configured = typeof envValue === 'string' && envValue.trim() !== ''
    ? envValue.trim()
    : (config && typeof config.catalogUrl === 'string' && config.catalogUrl.trim() !== '' ? config.catalogUrl.trim() : '');
  if (configured !== '') {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'https:') return parsed.toString();
    } catch { /* fall through to default */ }
  }
  return DEFAULT_CATALOG_URL;
}

export function pickAasCatalogUrl(config, env = process.env) {
  const envValue = env && env.DSH_SKILL_MARKET_AAS_CATALOG_URL;
  const configured = typeof envValue === 'string' && envValue.trim() !== ''
    ? envValue.trim()
    : (config && typeof config.aasCatalogUrl === 'string' && config.aasCatalogUrl.trim() !== '' ? config.aasCatalogUrl.trim() : '');
  if (configured !== '') {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'https:') return parsed.toString();
    } catch { /* invalid or insecure URL: fall back to the bundled catalog */ }
  }
  return '';
}

export function resolveAasCatalogPath(config, pluginDir = PLUGIN_DIR) {
  const configured = config && typeof config.aasCatalogPath === 'string' ? config.aasCatalogPath.trim() : '';
  if (configured !== '') return path.resolve(configured);
  return path.join(pluginDir, 'data', 'aas-catalog.json');
}

export function pickAnthropicCatalogUrl(config, env = process.env) {
  const envValue = env && env.DSH_SKILL_MARKET_ANTHROPIC_CATALOG_URL;
  const configured = typeof envValue === 'string' && envValue.trim() !== ''
    ? envValue.trim()
    : (config && typeof config.anthropicCatalogUrl === 'string' && config.anthropicCatalogUrl.trim() !== '' ? config.anthropicCatalogUrl.trim() : '');
  if (configured !== '') {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'https:') return parsed.toString();
    } catch { /* invalid or insecure URL: fall back to the bundled catalog */ }
  }
  return '';
}

export function resolveAnthropicCatalogPath(config, pluginDir = PLUGIN_DIR) {
  const configured = config && typeof config.anthropicCatalogPath === 'string' ? config.anthropicCatalogPath.trim() : '';
  if (configured !== '') return path.resolve(configured);
  return path.join(pluginDir, 'data', 'anthropic-catalog.json');
}

export function apply(ctx, config = {}) {
  const dshHome = resolveDshHome(process.env);
  const store = new SkillStore({
    dshHome,
    // Packed plugins go to <DSH_HOME>/skill-market/plugins by default (see resolvePluginsDir).
    pluginsDir: resolvePluginsDir({ env: process.env, config, dshHome }),
    catalogUrl: pickCatalogUrl(config),
    aasCatalogUrl: pickAasCatalogUrl(config),
    aasCatalogPath: resolveAasCatalogPath(config),
    anthropicCatalogUrl: pickAnthropicCatalogUrl(config),
    anthropicCatalogPath: resolveAnthropicCatalogPath(config),
    anthropicSkillsRoot: config && typeof config.anthropicSkillsRoot === 'string' && config.anthropicSkillsRoot.trim() !== ''
      ? path.resolve(config.anthropicSkillsRoot)
      : path.join(PLUGIN_DIR, 'data', 'anthropic-skills'),
    github: new GitHubClient({}),
  });

  registerOptional(ctx, ['skills'], (scoped) => {
    const skills = scoped.skills || (typeof ctx.get === 'function' ? ctx.get('skills') : undefined);
    if (!skills || typeof skills.list !== 'function') return;
    store.probeSkills = async () => {
      const list = await skills.list({});
      const names = new Set();
      for (const item of Array.isArray(list) ? list : []) {
        if (item && typeof item.name === 'string') names.add(item.name);
      }
      return names;
    };
  });

  // DSH's own plugin manager: used to link packed skill-only bundles into the running profile.
  let pluginManagerRef;
  const getPluginManager = () => pluginManagerRef || (typeof ctx.get === 'function' ? ctx.get('pluginManager') : undefined);
  registerOptional(ctx, ['pluginManager'], (scoped) => {
    pluginManagerRef = scoped.pluginManager || (typeof ctx.get === 'function' ? ctx.get('pluginManager') : undefined);
  });
  const packager = new SkillPackager({ store, getPluginManager });

  const handle = async (req, res) => {
    try {
      const route = String(req.url || '').split('?')[0];
      if (route !== ROUTE && !route.startsWith(ROUTE + '/')) {
        return sendError(res, 404, new MarketError('not-found', '没有这个接口', { status: 404 }));
      }
      const action = route.slice(ROUTE.length).replace(/^\/+/, '');
      const problem = untrusted(req);
      if (problem) return sendError(res, 403, new MarketError('forbidden', '拒绝访问', { status: 403, next: '请从 DSH 页面里重试。' }));

      if (action === 'ping') {
        if (req.method !== 'GET') return sendError(res, 405, new MarketError('method-not-allowed', '请求方法不对', { status: 405 }));
        return send(res, 200, { ok: true, name: 'skill-market', skillsRoot: store.skillsRoot, pluginsRoot: store.pluginRoot, probed: typeof store.probeSkills === 'function' });
      }

      if (action === 'catalog') {
        if (req.method !== 'GET') return sendError(res, 405, new MarketError('method-not-allowed', '请求方法不对', { status: 405 }));
        const query = new URL(String(req.url || '/'), 'http://localhost').searchParams;
        const force = query.get('refresh') === '1';
        const marketSource = parseMarketSource(query.get('source'));
        const result = await store.getCatalog({ force, source: marketSource });
        // Re-run the normalizer so a cache file edited by hand can never reach the page unvalidated.
        const normalized = marketSource === 'aas'
          ? normalizeAasCatalog(result.catalog)
          : (marketSource === 'anthropic' ? normalizeAnthropicCatalog(result.catalog) : normalizeCatalog(result.catalog));
        const catalog = marketSource === 'qiaomu' ? annotateCatalogWithDshImageMcp(normalized) : normalized;
        const payload = { ok: true, marketSource, catalog, source: result.source, savedAt: result.savedAt, stale: result.stale === true };
        if (result.warning) payload.warning = String(result.warning);
        return send(res, 200, payload);
      }

      if (action === 'installed') {
        if (req.method !== 'GET') return sendError(res, 405, new MarketError('method-not-allowed', '请求方法不对', { status: 405 }));
        const installed = await store.listInstalled();
        return send(res, 200, { ok: true, ...installed });
      }

      if (action === 'skill-parts') {
        if (req.method !== 'GET') return sendError(res, 405, new MarketError('method-not-allowed', '请求方法不对', { status: 405 }));
        const query = new URL(String(req.url || '/'), 'http://localhost').searchParams;
        const marketSource = parseMarketSource(query.get('source'));
        const result = await packager.getParts(query.get('id') || '', { source: marketSource });
        return send(res, 200, result);
      }

      if (action === 'install' || action === 'uninstall' || action === 'pack' || action === 'pack-collection') {
        if (req.method !== 'POST') return sendError(res, 405, new MarketError('method-not-allowed', '请求方法不对', { status: 405 }));
        if (String(req.headers[CSRF_HEADER] || '') !== '1') {
          return sendError(res, 403, new MarketError('forbidden', '缺少请求标识，操作被拒绝', { status: 403, next: '刷新页面后再试。' }));
        }
        const body = await readJson(req);
        if (action === 'install') {
          const source = parseMarketSource(body.source);
          const result = await store.install(body.id, { source });
          return send(res, 200, { ok: true, ...result });
        }
        if (action === 'pack') {
          const result = await packager.packSkill(body);
          return send(res, 200, result);
        }
        if (action === 'pack-collection') {
          const result = await packager.packCollection(body);
          return send(res, 200, result);
        }
        const slug = typeof body.slug === 'string' ? body.slug : '';
        const result = slug.startsWith('plugin:') ? await packager.uninstall(slug) : await store.uninstall(slug);
        return send(res, 200, result);
      }

      return sendError(res, 404, new MarketError('not-found', '没有这个接口', { status: 404 }));
    } catch (error) {
      if (error instanceof ApiError) return sendError(res, error.status, error);
      if (error instanceof MarketError) {
        if (error.status >= 500) logWarn(ctx, error.code + ': ' + error.message + (error.detail ? ' — ' + error.detail : ''));
        return sendError(res, error.status || 400, error);
      }
      logWarn(ctx, String((error && error.stack) || error));
      return sendError(res, 500, new MarketError('internal', '服务器内部出错了', { status: 500, next: '再试一次；如果还不行，重启 DSH 后再试。', detail: String((error && error.message) || error) }));
    }
  };

  ctx.effect(
    () => ctx.webServer.register({ kind: 'prefix', path: ROUTE, handler: handle }),
    'skill-market: api',
  );
}
