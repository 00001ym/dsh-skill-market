/**
 * dsh-skill-market — catalog cache, installed manifest and the installer.
 *
 * Files are written to <DSH_HOME>/skills/<slug>/ (DSH_HOME defaults to ~/.dsh),
 * which is the user-level root DSH's filesystem skill provider discovers.
 * The manifest lives in <DSH_HOME>/skill-market/installed.json and records
 * exactly which directories this market owns, so uninstall never touches a
 * skill the user made or installed some other way.
 */
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { MARKET_SOURCES, MarketError, SKILL_NAME_RE, describeFrontmatterProblem, normalizeAasCatalog, normalizeAnthropicCatalog, normalizeCatalog, parseMarketSource, parseSkillFrontmatter } from './core.js';
import { dshImageMcpBundledError, dshImageMcpBundledInfo, dshImageMcpMigrationForInstalled } from './dsh-image-mcp.js';

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const BUNDLED_ANTHROPIC_CATALOG = path.resolve(MODULE_DIR, '..', 'data', 'anthropic-catalog.json');
const BUNDLED_ANTHROPIC_SKILLS = path.resolve(MODULE_DIR, '..', 'data', 'anthropic-skills');

export const DEFAULT_CATALOG_URL = 'https://skills.qiaomu.ai/data/skills.json';
export const CATALOG_TTL_MS = 10 * 60 * 1000;
export const MAX_FILE_BYTES = 200 * 1024;
export const MAX_TOTAL_BYTES = 2560 * 1024;
export const MAX_EXTRA_FILES = 12;
const MAX_ANTHROPIC_FILES = 4096;
const MAX_ANTHROPIC_TOTAL_BYTES = 256 * 1024 * 1024;
const MAX_ANTHROPIC_FILE_BYTES = 64 * 1024 * 1024;
const CATALOG_TIMEOUT_MS = 15000;
const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

/** Text-like sibling files that make up a skill directory (relative to the SKILL.md folder). */
const TEXT_EXTENSIONS = new Set([
  '.md', '.mdx', '.markdown', '.txt', '.rst', '.json', '.jsonc', '.json5', '.yaml', '.yml', '.toml', '.ini', '.cfg', '.conf',
  '.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.mts', '.cts', '.py', '.rb', '.go', '.rs', '.java', '.kt', '.kts', '.swift', '.c', '.h', '.cc', '.cpp', '.hpp', '.cs', '.php', '.lua', '.r', '.pl', '.sql', '.graphql', '.gql', '.proto', '.svg', '.html', '.htm', '.css', '.scss', '.less', '.xml', '.csv', '.tsv', '.sh', '.bash', '.ps1', '.bat', '.cmd', '.zsh', '.fish',
]);

const SKIPPED_SEGMENTS = new Set(['node_modules', '__pycache__', '.git', '.svn', '.hg', 'dist', 'build', 'target', '.venv', 'venv']);

/** Extension-less legal files that deserve to travel with a skill's SKILL.md. */
const LICENSE_FILE_NAMES = new Set(['LICENSE', 'LICENCE', 'COPYING', 'NOTICE']);

function isNeverDownloaded(relativePath) {
  const segments = relativePath.split('/');
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) return true;
  if (segments.some((segment) => segment.startsWith('.'))) return true;
  if (segments.some((segment) => SKIPPED_SEGMENTS.has(segment))) return true;
  const base = path.posix.basename(relativePath).toUpperCase();
  const ext = path.posix.extname(base).toLowerCase();
  if (ext === '' && LICENSE_FILE_NAMES.has(base)) return false;
  const extension = path.posix.extname(relativePath).toLowerCase();
  return !TEXT_EXTENSIONS.has(extension);
}

function recordSource(record) {
  return record && MARKET_SOURCES.includes(record.marketSource) ? record.marketSource : 'qiaomu';
}

function sourceDisplayName(source) {
  if (source === 'aas') return 'Agentic Awesome Skills';
  if (source === 'anthropic') return 'Anthropic Skills';
  return '乔木 Skill 推荐网';
}

function entryBlockedError(entry) {
  return new MarketError('entry-blocked', '这个条目没有通过上架校验，不能安装', {
    status: 422,
    next: '换一个可用的 Skill，或打开原文查看作者的说明。',
    detail: entry.blockedDetail || entry.blockedReason || '',
  });
}

function stripBom(text) {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

async function writeFileAtomic(file, text) {
  const dir = path.dirname(file);
  await fsp.mkdir(dir, { recursive: true });
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  await fsp.writeFile(tmp, text, 'utf8');
  try {
    await fsp.rename(tmp, file);
  } catch (error) {
    try { await fsp.rm(tmp, { force: true }); } catch { /* ignore */ }
    throw error;
  }
}

export function resolveDshHome(env = process.env) {
  if (typeof env.DSH_HOME === 'string' && env.DSH_HOME.trim() !== '') return path.resolve(env.DSH_HOME);
  return path.join(os.homedir(), '.dsh');
}

/**
 * Where packed skill plugins are saved. Priority: DSH_SKILL_MARKET_PLUGINS_DIR env, plugin config
 * `pluginsDir`, then <dshHome>/skill-market/plugins on every platform. A drive or filesystem root
 * is refused (uninstall deletes a child).
 */
export function resolvePluginsDir(options = {}) {
  const env = options.env || process.env;
  const config = options.config || {};
  const dshHome = options.dshHome || resolveDshHome(env);
  const fallback = path.join(dshHome, 'skill-market', 'plugins');
  const pick = (value) => (typeof value === 'string' && value.trim() !== '' ? value.trim() : '');
  const configured = pick(env.DSH_SKILL_MARKET_PLUGINS_DIR) || pick(config.pluginsDir);
  const chosen = configured || fallback;
  const resolved = path.resolve(chosen);
  if (path.dirname(resolved) === resolved) return fallback;
  return resolved;
}

export class SkillStore {
  constructor(options = {}) {
    this.dshHome = options.dshHome || resolveDshHome();
    this.catalogUrl = options.catalogUrl || DEFAULT_CATALOG_URL;
    this.fetchImpl = options.fetchImpl || ((url, init) => fetch(url, init));
    this.github = options.github;
    this.now = options.now || (() => Date.now());
    this.sleep = options.sleep || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.probeSkills = options.probeSkills || null;
    this.dataDir = path.join(this.dshHome, 'skill-market');
    this.cacheFile = path.join(this.dataDir, 'catalog-cache.json');
    this.manifestFile = path.join(this.dataDir, 'installed.json');
    this.skillsRoot = path.join(this.dshHome, 'skills');
    this.tmpRoot = path.join(this.dataDir, 'tmp');
    /** Skill-only plugins packed by this market (each one is a local DSH bundle folder). */
    this.pluginRoot = options.pluginsDir
      ? path.resolve(options.pluginsDir)
      : resolvePluginsDir({ env: options.env || process.env, dshHome: this.dshHome, platform: options.platform });
    this.cachedCatalog = null;
    this.inflightCatalog = null;
    this.aasCatalogUrl = typeof options.aasCatalogUrl === 'string' ? options.aasCatalogUrl.trim() : '';
    this.aasCatalogPath = typeof options.aasCatalogPath === 'string' ? options.aasCatalogPath : '';
    this.anthropicCatalogUrl = typeof options.anthropicCatalogUrl === 'string' ? options.anthropicCatalogUrl.trim() : '';
    this.anthropicCatalogPath = typeof options.anthropicCatalogPath === 'string' && options.anthropicCatalogPath.trim() !== ''
      ? path.resolve(options.anthropicCatalogPath)
      : BUNDLED_ANTHROPIC_CATALOG;
    this.anthropicSkillsRoot = typeof options.anthropicSkillsRoot === 'string' && options.anthropicSkillsRoot.trim() !== ''
      ? path.resolve(options.anthropicSkillsRoot)
      : BUNDLED_ANTHROPIC_SKILLS;
    this.catalogSlots = {
      qiaomu: {
        source: 'qiaomu',
        url: this.catalogUrl,
        localPath: '',
        normalize: normalizeCatalog,
        cacheFile: path.join(this.dataDir, 'catalog-cache-qiaomu.json'),
        legacyCacheFile: this.cacheFile,
        cached: null,
        inflight: null,
      },
      aas: {
        source: 'aas',
        url: this.aasCatalogUrl,
        localPath: this.aasCatalogPath,
        normalize: normalizeAasCatalog,
        cacheFile: path.join(this.dataDir, 'catalog-cache-aas.json'),
        legacyCacheFile: null,
        cached: null,
        inflight: null,
      },
      anthropic: {
        source: 'anthropic',
        url: this.anthropicCatalogUrl,
        localPath: this.anthropicCatalogPath,
        normalize: normalizeAnthropicCatalog,
        cacheFile: path.join(this.dataDir, 'catalog-cache-anthropic.json'),
        legacyCacheFile: null,
        cached: null,
        inflight: null,
      },
    };
    this.queue = Promise.resolve();
    this.installing = new Set();
  }

  /* ------------------------------------------------------------------ locking */

  withLock(task) {
    const run = this.queue.then(task, task);
    this.queue = run.then(() => undefined, () => undefined);
    return run;
  }

  /* ------------------------------------------------------------------ catalog */

  async readDiskCache(slot) {
    const files = [slot.cacheFile, slot.legacyCacheFile].filter(Boolean);
    for (const file of files) {
      try {
        const parsed = JSON.parse(await fsp.readFile(file, 'utf8'));
        if (parsed && parsed.catalog && Array.isArray(parsed.catalog.skills) && parsed.catalog.skills.length > 0) {
          return { at: Date.parse(parsed.savedAt) || 0, catalog: parsed.catalog };
        }
      } catch { /* try the next cache file */ }
    }
    return null;
  }

  async getCatalog(options = {}) {
    const source = parseMarketSource(options.source);
    const slot = this.catalogSlots[source];
    const force = options.force === true;
    const now = this.now();
    if (!force && slot.cached && now - slot.cached.at < CATALOG_TTL_MS) {
      return {
        catalog: slot.cached.catalog,
        source: slot.cached.source,
        savedAt: new Date(slot.cached.at).toISOString(),
        stale: false,
      };
    }
    if (slot.inflight) return slot.inflight;
    slot.inflight = this.loadCatalog(slot).finally(() => { slot.inflight = null; });
    return slot.inflight;
  }

  async loadCatalog(slot) {
    const disk = slot.cached ? null : await this.readDiskCache(slot);
    try {
      const isAas = slot.source === 'aas';
      let catalog;
      let at;
      if (!slot.url) {
        /* Bundled catalog: AAS and Anthropic Skills arrive here without a URL. */
        const bundled = slot.source === 'anthropic'
          ? {
            label: 'Anthropic Skills 目录',
            missingMessage: '本地还没有 Anthropic Skills 目录文件',
            missingNext: '运行 tools/build-anthropic-catalog.mjs 生成 data/anthropic-catalog.json 后点“重试”。',
          }
          : {
            label: 'Agentic Awesome Skills 目录',
            missingMessage: '本地还没有 Agentic Awesome Skills 目录文件',
            missingNext: '运行 tools/build-aas-catalog.mjs 生成 data/aas-catalog.json，或配置 DSH_SKILL_MARKET_AAS_CATALOG_URL 后点“重试”。',
          };
        const missingMessage = bundled.missingMessage;
        const missingNext = bundled.missingNext;
        if (!slot.localPath) {
          throw new MarketError('catalog-missing', missingMessage, { status: 502, next: missingNext });
        }
        let text;
        try {
          text = await fsp.readFile(slot.localPath, 'utf8');
        } catch (error) {
          throw new MarketError('catalog-missing', missingMessage, {
            status: 502,
            next: missingNext,
            detail: String((error && error.message) || error),
          });
        }
        let raw;
        try { raw = JSON.parse(text); } catch {
          throw new MarketError('bad-catalog', `${bundled.label}的数据不是有效的 JSON`, { status: 502, next: slot.source === 'anthropic' ? '重新生成 data/anthropic-catalog.json 后再试。' : '重新生成 data/aas-catalog.json 后再试。' });
        }
        catalog = slot.normalize(raw);
        at = this.now();
        slot.cached = { at, catalog, source: 'bundled' };
        try {
          await writeFileAtomic(slot.cacheFile, JSON.stringify({ savedAt: new Date(at).toISOString(), catalog }));
        } catch { /* a disk-cache write failure must not break browsing */ }
        return { catalog, source: 'bundled', savedAt: new Date(at).toISOString(), stale: false };
      }
      const site = isAas ? 'Agentic Awesome Skills 目录' : (slot.source === 'anthropic' ? 'Anthropic Skills 目录' : 'Skill 推荐网');
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), CATALOG_TIMEOUT_MS);
      let res;
      try {
        res = await this.fetchImpl(slot.url, {
          signal: controller.signal,
          headers: { 'User-Agent': 'dsh-skill-market/1.0', Accept: 'application/json' },
        });
      } catch (error) {
        const aborted = error && (error.name === 'AbortError' || error.name === 'TimeoutError');
        const message = (isAas || slot.source === 'anthropic')
          ? (aborted ? `连接 ${site} 超时了` : `连不上 ${site}`)
          : (aborted ? '连接 Skill 推荐网超时了' : '连不上 Skill 推荐网');
        throw new MarketError('catalog-network', message, {
          status: 502,
          next: '检查网络后点“重试”。',
          detail: String((error && error.message) || error),
        });
      } finally {
        clearTimeout(timer);
      }
      if (!res.ok) {
        throw new MarketError('catalog-http', (isAas || slot.source === 'anthropic') ? `${site} 返回了 ${res.status}` : `Skill 推荐网返回了 ${res.status}`, { status: 502, next: '稍后点“重试”。' });
      }
      let raw;
      try { raw = await res.json(); } catch {
        throw new MarketError('bad-catalog', (isAas || slot.source === 'anthropic') ? `${site} 返回的不是有效的 JSON` : 'Skill 目录的数据不是有效的 JSON', { status: 502, next: '稍后点“重试”。' });
      }
      catalog = slot.normalize(raw);
      at = this.now();
      slot.cached = { at, catalog, source: 'network' };
      try {
        await writeFileAtomic(slot.cacheFile, JSON.stringify({ savedAt: new Date(at).toISOString(), catalog }));
      } catch { /* a disk-cache write failure must not break browsing */ }
      return { catalog, source: 'network', savedAt: new Date(at).toISOString(), stale: false };
    } catch (error) {
      const fallback = slot.cached || (disk ? { ...disk, source: 'cache' } : null);
      if (fallback) {
        slot.cached = { at: fallback.at, catalog: fallback.catalog, source: 'cache' };
        const reason = error instanceof MarketError ? error.message : '获取目录失败';
        return {
          catalog: fallback.catalog,
          source: 'cache',
          savedAt: new Date(fallback.at || 0).toISOString(),
          stale: true,
          warning: reason,
        };
      }
      if (error instanceof MarketError) throw error;
      throw new MarketError('catalog-unavailable', '暂时拿不到 Skill 目录', { status: 502, next: '检查网络后点“重试”。', detail: String((error && error.message) || error) });
    }
  }

  /* ------------------------------------------------------------------ manifest */

  async readManifest() {
    try {
      const parsed = JSON.parse(await fsp.readFile(this.manifestFile, 'utf8'));
      if (parsed && typeof parsed === 'object' && parsed.entries && typeof parsed.entries === 'object' && !Array.isArray(parsed.entries)) {
        return { version: 1, entries: parsed.entries };
      }
    } catch { /* missing or unreadable manifest: treat as empty */ }
    return { version: 1, entries: {} };
  }

  async writeManifest(manifest) {
    await writeFileAtomic(this.manifestFile, JSON.stringify({ version: 1, updatedAt: new Date(this.now()).toISOString(), entries: manifest.entries }, null, 2));
  }

  /* ------------------------------------------------------------------ skill probe */

  async probeOnce() {
    if (typeof this.probeSkills !== 'function') return null;
    try {
      const value = await this.probeSkills();
      return value instanceof Set ? value : null;
    } catch { return null; }
  }

  async listInstalled() {
    const manifest = await this.readManifest();
    const knownNames = await this.probeOnce();
    const entries = [];
    for (const [key, record] of Object.entries(manifest.entries)) {
      if (!record || typeof record !== 'object' || typeof record.slug !== 'string' || !SKILL_NAME_RE.test(record.slug)) continue;
      if (record.kind === 'plugin') {
        if (typeof record.packageName !== 'string' || !SKILL_NAME_RE.test(record.packageName)) continue;
        const pluginDir = path.join(this.pluginRoot, record.packageName);
        let pluginExists = false;
        try { pluginExists = (await fsp.stat(pluginDir)).isDirectory(); } catch { pluginExists = false; }
        const skills = (Array.isArray(record.skills) ? record.skills : [])
          .filter((item) => item && typeof item.name === 'string' && SKILL_NAME_RE.test(item.name))
          .map((item) => ({ name: item.name, skillId: typeof item.skillId === 'string' ? item.skillId : '', title: typeof item.title === 'string' ? item.title : item.name }));
        const names = skills.map((item) => item.name);
        let visible = null;
        let visibleCount = 0;
        if (knownNames) {
          visibleCount = names.filter((n) => knownNames.has(n)).length;
          visible = visibleCount === names.length;
        }
        const title = typeof record.title === 'string' && record.title ? record.title : record.slug;
        entries.push({
          kind: 'plugin',
          slug: key,
          packageName: record.packageName,
          scope: record.scope === 'collection' ? 'collection' : 'skill',
          skillId: typeof record.skillId === 'string' ? record.skillId : '',
          skillName: typeof record.skillName === 'string' ? record.skillName : (names[0] || record.slug),
          name: title,
          title,
          description: typeof record.description === 'string' ? record.description : '',
          repo: '',
          branch: '',
          docPath: '',
          githubUrl: typeof record.githubUrl === 'string' ? record.githubUrl : '',
          installCommand: typeof record.installCommand === 'string' ? record.installCommand : '',
          files: Array.isArray(record.files) ? record.files.filter((f) => typeof f === 'string') : [],
          fileCount: Array.isArray(record.files) ? record.files.length : 0,
          bytes: typeof record.bytes === 'number' ? record.bytes : 0,
          skipped: typeof record.skipped === 'number' ? record.skipped : 0,
          installedAt: typeof record.installedAt === 'string' ? record.installedAt : '',
          updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : '',
          marketSource: recordSource(record),
          path: pluginDir,
          exists: pluginExists,
          visible,
          visibleCount,
          skills,
          collectionSlug: typeof record.collectionSlug === 'string' ? record.collectionSlug : '',
          selectedParts: Array.isArray(record.selectedParts)
            ? record.selectedParts.filter((p) => p && typeof p === 'object' && typeof p.title === 'string').map((p) => ({ title: p.title }))
            : null,
          totalParts: typeof record.totalParts === 'number' ? record.totalParts : 0,
        });
        continue;
      }
      const dir = path.join(this.skillsRoot, record.slug);
      let exists = false;
      try { exists = (await fsp.stat(dir)).isDirectory(); } catch { exists = false; }
      const skillName = typeof record.skillName === 'string' && record.skillName ? record.skillName : record.slug;
      entries.push({
        slug: record.slug,
        skillId: typeof record.skillId === 'string' ? record.skillId : '',
        name: typeof record.name === 'string' ? record.name : record.slug,
        skillName,
        description: typeof record.description === 'string' ? record.description : '',
        repo: typeof record.repo === 'string' ? record.repo : '',
        branch: typeof record.branch === 'string' ? record.branch : '',
        docPath: typeof record.docPath === 'string' ? record.docPath : 'SKILL.md',
        githubUrl: typeof record.githubUrl === 'string' ? record.githubUrl : '',
        installCommand: typeof record.installCommand === 'string' ? record.installCommand : '',
        files: Array.isArray(record.files) ? record.files.filter((f) => typeof f === 'string') : [],
        fileCount: Array.isArray(record.files) ? record.files.length : 0,
        bytes: typeof record.bytes === 'number' ? record.bytes : 0,
        skipped: typeof record.skipped === 'number' ? record.skipped : 0,
        installedAt: typeof record.installedAt === 'string' ? record.installedAt : '',
        updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : '',
        marketSource: recordSource(record),
        path: dir,
        exists,
        visible: knownNames ? knownNames.has(skillName) : null,
      });
    }
    entries.sort((a, b) => String(b.installedAt).localeCompare(String(a.installedAt)));
    for (const entry of entries) {
      const migratedTo = dshImageMcpMigrationForInstalled(entry);
      if (migratedTo) entry.migratedTo = migratedTo;
    }
    return { entries, skillsRoot: this.skillsRoot, pluginsRoot: this.pluginRoot, probed: knownNames !== null };
  }

  /* ------------------------------------------------------------------ install */

  async install(id, options = {}) {
    if (typeof id !== 'string' || id.trim() === '') {
      throw new MarketError('bad-request', '缺少要安装的 Skill', { status: 400, next: '回到列表重新点一次“安装”。' });
    }
    const source = parseMarketSource(options.source);
    const { catalog } = await this.getCatalog({ source });
    const entry = catalog.skills.find((skill) => skill.id === id);
    if (!entry) {
      throw new MarketError('not-found', '目录里没有这个 Skill', { status: 404, next: '刷新目录后再试一次。' });
    }
    if (dshImageMcpBundledInfo(entry)) throw dshImageMcpBundledError();
    if (entry.blockedReason || entry.installMode === 'unavailable') throw entryBlockedError(entry);
    const busyKey = `${source}:${id}`;
    if (this.installing.has(busyKey)) {
      throw new MarketError('busy', '这个 Skill 正在安装中', { status: 409, next: '稍等几秒，不要重复点击。' });
    }
    // Mark as in-flight before queueing, so a duplicate request arriving while this one waits for the lock is refused at once.
    this.installing.add(busyKey);
    try {
      return await this.withLock(async () => {
        return await this.installEntry(entry, source);
      });
    } finally {
      this.installing.delete(busyKey);
    }
  }

  deriveDocPath(entry) {
    const raw = String(entry.githubRawUrl || '');
    if (entry.sourceSkillPath) return entry.sourceSkillPath.replace(/^\/+/, '');
    const marker = 'raw.githubusercontent.com/';
    const at = raw.indexOf(marker);
    if (at >= 0) {
      const rest = raw.slice(at + marker.length).split('?')[0].split('/');
      const repoParts = String(entry.githubRepo || '').split('/');
      // owner / repo / branch... / path...
      let remaining = rest.slice(2).join('/');
      const branch = String(entry.githubBranch || '');
      if (branch && remaining.startsWith(branch + '/')) remaining = remaining.slice(branch.length + 1);
      if (remaining) return remaining;
      void repoParts;
    }
    return '';
  }

  /**
   * Read one skill from the bundled Anthropic snapshot. Unlike the GitHub sources this keeps every
   * companion file — fonts, PDFs, archives and other binaries are part of several Anthropic skills.
   */
  async prepareAnthropicBundle(entry, options = {}) {
    const companions = options.companions !== false;
    const slug = entry.installName || entry.slug || entry.name;
    if (typeof slug !== 'string' || !SKILL_NAME_RE.test(slug)) {
      throw new MarketError('bad-entry', '这个 Anthropic Skill 的名字不是 DSH 支持的 kebab-case 名称', { status: 422, next: '刷新目录后再试。' });
    }
    const root = path.resolve(this.anthropicSkillsRoot);
    const skillDir = path.resolve(root, slug);
    if (path.dirname(skillDir) !== root) {
      throw new MarketError('bad-entry', 'Anthropic Skill 的目录不在本地快照内', { status: 422, next: '刷新目录后再试。' });
    }
    const files = [];
    const skipped = [];
    let totalBytes = 0;
    const decoder = new TextDecoder('utf-8', { fatal: true });

    const walk = async (dir, relDir) => {
      let entries;
      try {
        entries = await fsp.readdir(dir, { withFileTypes: true });
      } catch (error) {
        if (relDir === '') {
          throw new MarketError('catalog-missing', '本地 Anthropic Skills 快照里找不到这个 Skill', {
            status: 502,
            next: '运行 node tools/build-anthropic-catalog.mjs 重新生成 data/anthropic-skills 后再试。',
            detail: String((error && error.message) || error),
          });
        }
        skipped.push(relDir);
        return;
      }
      entries.sort((a, b) => a.name.localeCompare(b.name));
      for (const item of entries) {
        const rel = relDir === '' ? item.name : `${relDir}/${item.name}`;
        if (!companions && rel !== 'SKILL.md') continue;
        const full = path.join(dir, item.name);
        if (path.resolve(full) !== full || !full.startsWith(skillDir + path.sep)) {
          skipped.push(rel);
          continue;
        }
        if (item.isDirectory()) {
          await walk(full, rel);
          continue;
        }
        if (!item.isFile()) { skipped.push(rel); continue; }
        let data;
        let stat;
        try {
          stat = await fsp.stat(full);
          if (stat.size > MAX_ANTHROPIC_FILE_BYTES || totalBytes + stat.size > MAX_ANTHROPIC_TOTAL_BYTES || files.length >= MAX_ANTHROPIC_FILES) {
            skipped.push(rel);
            continue;
          }
          data = await fsp.readFile(full);
        } catch {
          skipped.push(rel);
          continue;
        }
        totalBytes += data.length;
        const file = {
          path: rel,
          rel,
          data,
          sha: crypto.createHash('sha256').update(data).digest('hex'),
        };
        let text;
        try {
          text = decoder.decode(data);
          if (text.includes('\u0000')) text = undefined;
        } catch {
          text = undefined;
        }
        if (text !== undefined) {
          text = stripBom(text);
          file.text = text;
        }
        files.push(file);
      }
    };

    await walk(skillDir, '');
    const doc = files.find((file) => file.rel === 'SKILL.md');
    if (!doc || doc.text === undefined) {
      throw new MarketError('invalid-skill', '这个 Anthropic Skill 缺少可读的 SKILL.md', {
        status: 422,
        next: '运行 node tools/build-anthropic-catalog.mjs 重新生成 data/anthropic-skills 后再试。',
      });
    }
    const fm = parseSkillFrontmatter(doc.text);
    if (!fm.ok) {
      throw new MarketError('invalid-skill', '这个 SKILL.md 不符合 DSH 的技能格式，装上也不会被识别', {
        status: 422,
        next: '打开原文查看，或换一个 Skill。',
        detail: describeFrontmatterProblem(fm),
      });
    }
    const notes = [];
    if (skipped.length > 0) notes.push(`快照里有 ${skipped.length} 个文件被跳过（非普通文件或超出大小限制）。`);
    return {
      repo: String(entry.githubRepo || 'anthropics/skills'),
      branch: String(entry.githubBranch || 'main'),
      docPath: 'SKILL.md',
      dirPrefix: '',
      notes,
      files,
      skipped,
      totalBytes,
      fm,
      doc,
      version: entry.version || String(entry.githubBranch || 'main'),
    };
  }

  /**
   * Download and validate one catalog entry WITHOUT writing anything into the user's skill folder.
   * installEntry() writes the result; the packager builds a plugin from it instead.
   * @returns {Promise<{repo: string, branch: string, docPath: string, dirPrefix: string, notes: string[], files: Array<{path: string, rel: string, text: string, sha: string}>, skipped: string[], totalBytes: number, fm: object, doc: object}>}
   */
  async prepareSkillBundle(entry, options = {}) {
    const companions = options.companions !== false;
    if (entry && entry.marketSource === 'anthropic') return this.prepareAnthropicBundle(entry, { companions });
    const github = this.github;
    if (!github) throw new MarketError('internal', '安装器没有准备好', { status: 500, next: '重启 DSH 后再试。' });
    const repo = String(entry.githubRepo || '');
    const branch = String(entry.githubBranch || 'main');
    if (!REPO_RE.test(repo) || branch === '') {
      throw new MarketError('bad-entry', '这个条目缺少可用的源仓库信息', {
        status: 422,
        next: '打开原文确认，或复制原站安装命令用 skills.sh 安装。',
      });
    }
    const notes = [];
    let tree = null;
    const loadTree = async () => {
      if (tree) return tree;
      tree = await github.getTree(repo, branch);
      if (tree.truncated) notes.push('仓库文件太多，GitHub 只返回了部分目录列表；只安装了能找到的文件。');
      return tree;
    };

    let docPath = this.deriveDocPath(entry);
    const isSkillDoc = (p) => p === 'SKILL.md' || p.endsWith('/SKILL.md');
    if (!isSkillDoc(docPath)) {
      // Upstream links a README or a reference doc. Find the real SKILL.md whose folder matches the skill name.
      let foundTree;
      try {
        foundTree = await loadTree();
      } catch (error) {
        if (error instanceof MarketError && (error.code === 'not-found' || error.code === 'rate-limited' || error.code === 'github-network')) throw error;
        throw error;
      }
      const candidates = foundTree.blobs
        .filter((blob) => isSkillDoc(blob.path))
        .filter((blob) => {
          const dir = blob.path.split('/').slice(-2, -1)[0] || '';
          return dir.toLowerCase() === entry.name.toLowerCase();
        })
        .sort((a, b) => a.path.split('/').length - b.path.split('/').length || a.path.localeCompare(b.path));
      if (candidates.length === 0) {
        throw new MarketError('not-installable', '原站这个条目的原文是 README 或参考文档，仓库里找不到同名的 SKILL.md，DSH 没法直接安装', {
          status: 409,
          next: entry.installCommand
            ? '可以复制原站安装命令，用 skills.sh 安装；或者打开原文查看作者的安装说明。'
            : '打开原文查看作者的安装说明。',
        });
      }
      docPath = candidates[0].path;
    }

    const dirPrefix = docPath.includes('/') ? docPath.slice(0, docPath.lastIndexOf('/')) : '';
    const plan = [{ path: docPath, size: null }];
    if (companions && dirPrefix !== '') {
      try {
        const listing = await loadTree();
        const prefix = dirPrefix + '/';
        const extras = listing.blobs
          .filter((blob) => blob.path.startsWith(prefix) && blob.path !== docPath)
          .filter((blob) => !isNeverDownloaded(blob.path.slice(prefix.length)))
          .filter((blob) => blob.size === null || blob.size <= MAX_FILE_BYTES)
          .sort((a, b) => a.path.localeCompare(b.path));
        for (const blob of extras.slice(0, MAX_EXTRA_FILES)) plan.push({ path: blob.path, size: blob.size });
        if (extras.length > MAX_EXTRA_FILES) notes.push(`同目录还有 ${extras.length - MAX_EXTRA_FILES} 个文件没有下载（上限 ${MAX_EXTRA_FILES} 个）。`);
      } catch (error) {
        if (error instanceof MarketError && error.code === 'rate-limited') {
          notes.push('GitHub 的匿名下载次数用完了，这次只安装了 SKILL.md（没有下载同目录的辅助文件）。');
        } else {
          notes.push('目录列表暂时拿不到，这次只安装了 SKILL.md。');
        }
      }
    }

    const files = [];
    const skipped = [];
    let totalBytes = 0;
    for (const item of plan) {
      if (item.size !== null && item.size > MAX_FILE_BYTES) { skipped.push(item.path); continue; }
      if (item.path !== docPath && totalBytes + (item.size || 0) > MAX_TOTAL_BYTES) { skipped.push(item.path); continue; }
      let got;
      try {
        got = await github.getTextFile(repo, item.path, branch, MAX_FILE_BYTES);
      } catch (error) {
        if (item.path === docPath) {
          if (error instanceof MarketError && error.code === 'too-big') {
            throw new MarketError('too-big', '这个 Skill 的 SKILL.md 太大了（超过 200 KB）', { status: 422, next: '打开原文查看，或复制原站安装命令用 skills.sh 安装。' });
          }
          throw error;
        }
        skipped.push(item.path);
        notes.push('同目录有辅助文件没下载成功，已跳过（不影响 SKILL.md 本身）。');
        continue;
      }
      const text = stripBom(got.text);
      if (text.includes('\u0000')) {
        // Looks binary: never write it into the skills folder.
        if (item.path === docPath) {
          throw new MarketError('invalid-skill', '下载到的 SKILL.md 不是文本文件', { status: 422, next: '打开原文查看，或换一个 Skill。' });
        }
        skipped.push(item.path);
        continue;
      }
      if (Buffer.byteLength(text, 'utf8') > MAX_FILE_BYTES) {
        if (item.path === docPath) {
          throw new MarketError('too-big', '这个 Skill 的 SKILL.md 太大了（超过 200 KB）', { status: 422, next: '打开原文查看，或复制原站安装命令用 skills.sh 安装。' });
        }
        skipped.push(item.path);
        continue;
      }
      totalBytes += Buffer.byteLength(text, 'utf8');
      const rel = dirPrefix !== '' ? item.path.slice(dirPrefix.length + 1) : item.path;
      files.push({ path: item.path, rel, text, sha: got.sha });
    }

    const doc = files.find((file) => file.path === docPath);
    if (!doc) {
      throw new MarketError('download-failed', '没有下载到 SKILL.md', { status: 502, next: '稍后重试一次。' });
    }
    const fm = parseSkillFrontmatter(doc.text);
    if (!fm.ok) {
      throw new MarketError('invalid-skill', '这个 SKILL.md 不符合 DSH 的技能格式，装上也不会被识别', {
        status: 422,
        next: '打开原文查看，或换一个 Skill。',
        detail: describeFrontmatterProblem(fm),
      });
    }

    return { repo, branch, docPath, dirPrefix, notes, files, skipped, totalBytes, fm, doc };
  }

  async installEntry(entry, source = 'qiaomu') {
    if (dshImageMcpBundledInfo(entry)) throw dshImageMcpBundledError();
    if (entry.blockedReason || entry.installMode === 'unavailable') throw entryBlockedError(entry);
    const bundle = await this.prepareSkillBundle(entry);
    const { repo, branch, docPath, files, skipped, totalBytes, fm, notes } = bundle;

    const slug = entry.installName || entry.name;
    if (!SKILL_NAME_RE.test(slug)) {
      throw new MarketError('bad-entry', '这个 Skill 的名字不是 DSH 支持的 kebab-case 名称', { status: 422, next: '换一个 Skill，或打开原文查看。' });
    }
    const manifest = await this.readManifest();
    const previous = manifest.entries[slug];
    if (previous && recordSource(previous) !== source) {
      throw new MarketError('name-conflict', `已经装过同名 Skill「${slug}」：它来自${sourceDisplayName(recordSource(previous))}`, {
        status: 409,
        next: `先在“已安装”里卸载原来的「${slug}」，再从${sourceDisplayName(source)}安装。`,
      });
    }
    const clash = Object.values(manifest.entries).find((record) => record && record.slug !== slug && record.skillName === fm.name);
    if (clash) {
      throw new MarketError('name-conflict', `已经装过内部同名的 Skill「${fm.name}」（${clash.slug}）`, {
        status: 409,
        next: '先在“已安装”里卸载那个 Skill，再安装这个。',
      });
    }
    const rootResolved = path.resolve(this.skillsRoot);
    const target = path.resolve(rootResolved, slug);
    if (path.dirname(target) !== rootResolved) {
      throw new MarketError('bad-entry', 'Skill 名字不合法', { status: 422, next: '换一个 Skill。' });
    }
    let targetExists = false;
    try { targetExists = (await fsp.lstat(target)) !== null; } catch { targetExists = false; }
    if (targetExists && !previous) {
      throw new MarketError('exists-external', `技能目录里已经有一个不是本市场安装的「${slug}」文件夹`, {
        status: 409,
        next: '为了不覆盖你的文件，这次没有动它。请先手动备份并移走那个文件夹，或者换一个 Skill。',
      });
    }

    const nonce = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const tmpDir = path.join(this.tmpRoot, `install-${nonce}`);
    let backupDir = null;
    try {
      await fsp.mkdir(tmpDir, { recursive: true });
      for (const file of files) {
        const outPath = path.resolve(tmpDir, file.rel);
        if (outPath !== path.resolve(tmpDir, 'SKILL.md') && !outPath.startsWith(path.resolve(tmpDir) + path.sep)) {
          throw new MarketError('unsafe-path', '下载内容里有不安全的文件路径', { status: 422, next: '换一个 Skill。' });
        }
        await fsp.mkdir(path.dirname(outPath), { recursive: true });
        await fsp.writeFile(outPath, Buffer.isBuffer(file.data) ? file.data : file.text);
      }
      await fsp.mkdir(rootResolved, { recursive: true });
      if (targetExists) {
        backupDir = path.join(this.tmpRoot, `backup-${nonce}`);
        await fsp.rename(target, backupDir);
      }
      try {
        await fsp.rename(tmpDir, target);
      } catch (error) {
        if (backupDir) { try { await fsp.rename(backupDir, target); backupDir = null; } catch { /* keep backup */ } }
        throw error;
      }
    } catch (error) {
      try { await fsp.rm(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
      // If the new folder could not be placed and restoring the old one also failed, keep the backup on disk for manual recovery.
      if (error instanceof MarketError) throw error;
      throw new MarketError('write-failed', '把 Skill 写入磁盘时失败了', {
        status: 500,
        next: '检查磁盘空间和文件夹权限后再试；如果文件被其他程序占用，先关掉它。',
        detail: String((error && error.message) || error),
      });
    }

    const nowIso = new Date(this.now()).toISOString();
    const record = {
      slug,
      skillId: entry.id,
      name: entry.name,
      skillName: fm.name,
      description: (entry.cardValueZh || entry.descriptionZh || entry.summaryZh || fm.description || '').slice(0, 300),
      repo,
      branch,
      docPath,
      githubUrl: entry.githubUrl || '',
      installCommand: entry.installCommand || '',
      sourceLabel: entry.sourceLabel || '',
      files: files.map((file) => file.rel),
      skipped: skipped.length,
      bytes: totalBytes,
      installedAt: previous && typeof previous.installedAt === 'string' ? previous.installedAt : nowIso,
      updatedAt: nowIso,
      marketSource: source,
    };
    manifest.entries[slug] = record;
    try {
      await this.writeManifest(manifest);
    } catch (error) {
      // Roll back to the previous state: drop the new files and put the old version back when there was one.
      try { await fsp.rm(target, { recursive: true, force: true }); } catch { /* ignore */ }
      let restored = true;
      if (backupDir) {
        try { await fsp.rename(backupDir, target); backupDir = null; } catch { restored = false; }
      }
      throw new MarketError('write-failed', previous && restored ? '安装记录写入失败，已恢复之前的版本' : '安装记录写入失败，已撤销这次安装', {
        status: 500,
        next: '检查磁盘空间后再试。',
        detail: String((error && error.message) || error),
      });
    }
    if (backupDir) { try { await fsp.rm(backupDir, { recursive: true, force: true }); } catch { /* leftover backup in tmp is harmless */ } }

    let visible = null;
    if (typeof this.probeSkills === 'function') {
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const names = await this.probeOnce();
        if (names) {
          visible = names.has(fm.name);
          if (visible) break;
        }
        await this.sleep(350);
      }
    }

    return {
      entry: {
        slug,
        skillId: entry.id,
        name: entry.name,
        skillName: fm.name,
        description: record.description,
        repo,
        branch,
        docPath,
        githubUrl: record.githubUrl,
        installCommand: record.installCommand,
        files: record.files,
        fileCount: record.files.length,
        bytes: totalBytes,
        skipped: skipped.length,
        installedAt: record.installedAt,
        updatedAt: record.updatedAt,
        marketSource: source,
        path: target,
        exists: true,
        visible,
      },
      updated: Boolean(previous),
      skipped: skipped.length,
      notes: Array.from(new Set(notes)),
    };
  }

  /* ------------------------------------------------------------------ uninstall */

  async uninstall(slug) {
    if (typeof slug !== 'string' || !SKILL_NAME_RE.test(slug)) {
      throw new MarketError('bad-request', 'Skill 名字不合法', { status: 400, next: '刷新“已安装”列表后再试。' });
    }
    return this.withLock(async () => {
      const manifest = await this.readManifest();
      const record = manifest.entries[slug];
      if (!record) {
        throw new MarketError('not-installed', '“已安装”里没有这个 Skill', { status: 404, next: '点“刷新”更新“已安装”列表。' });
      }
      const rootResolved = path.resolve(this.skillsRoot);
      const target = path.resolve(rootResolved, slug);
      if (path.dirname(target) !== rootResolved) {
        throw new MarketError('bad-request', 'Skill 名字不合法', { status: 400, next: '刷新“已安装”列表后再试。' });
      }
      try {
        await fsp.rm(target, { recursive: true, force: true });
      } catch (error) {
        throw new MarketError('uninstall-failed', '删除 Skill 文件夹失败', {
          status: 500,
          next: '关掉可能占用这些文件的程序后再试；也可以手动删掉这个文件夹，然后回来点“清理记录”。',
          detail: String((error && error.message) || error),
        });
      }
      delete manifest.entries[slug];
      try {
        await this.writeManifest(manifest);
      } catch (error) {
        throw new MarketError('uninstall-failed', '文件已删除，但安装记录没写进去', {
          status: 500,
          next: '再点一次“卸载”或“清理记录”即可。',
          detail: String((error && error.message) || error),
        });
      }
      return { ok: true, slug, removedPath: target };
    });
  }
}
