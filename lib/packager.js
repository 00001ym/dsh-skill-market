/**
 * dsh-skill-market — "pack as a DSH plugin" for single skills and whole collections.
 *
 * A packed plugin is a skill-only bundle (see lib/pack-templates.js) stored under
 * the plugins root — <DSH_HOME>/skill-market/plugins/<packageName>/ by default
 * (override with DSH_SKILL_MARKET_PLUGINS_DIR or plugin config pluginsDir) — and
 * linked into the running profile through DSH's own
 * pluginManager.installBundle(). Nothing is installed into <DSH_HOME>/skills/;
 * the plugin contributes its skills from inside its own package via a dedicated
 * @deepseek-ai/dsh-skill-filesystem provider. Staging and backups live in
 * <plugins root>/.tmp so every rename stays on the same drive.
 *
 * Packed plugins and ordinary skill installs share the same manifest
 * (installed.json) and the same lock inside SkillStore.
 */
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { MarketError, SKILL_NAME_RE, parseMarketSource, splitSkillFunctions, buildSelectedSkillText } from './core.js';
import { dshImageMcpBundledError, dshImageMcpBundledInfo, dshImageMcpCollectionSkipNote } from './dsh-image-mcp.js';
import {
  PACK_VERSION, PACK_ICON_SVG, skillPackageName, collectionPackageName, isValidPackName,
  buildPackCordisPatch, buildPackPackageJson, buildPackIndexJs, buildPackLocale, buildPackReadme,
} from './pack-templates.js';

export const PLUGIN_KEY_PREFIX = 'plugin:';
const SOURCE_TTL_MS = 5 * 60 * 1000;
const UNAVAILABLE_NEXT = '稍等几秒再试一次；如果一直不行，重启 DSH 后再试。';
const PACKAGE_JSON = 'package.json';

function describeChange(result, thrown) {
  if (thrown) return String((thrown && thrown.message) || thrown).slice(0, 400);
  if (!result) return '';
  const head = [result.stage, result.application].filter(Boolean).join('/');
  let err = '';
  if (result.error) {
    const e = result.error;
    err = [e.code, e.diagnostic || e.message || ''].filter(Boolean).join(': ');
  }
  return [head, err].filter(Boolean).join(' — ').slice(0, 400);
}

function pluginKey(packageName) {
  return PLUGIN_KEY_PREFIX + packageName;
}

export class SkillPackager {
  /**
   * @param {{store: import('./installer.js').SkillStore, getPluginManager?: () => any, now?: () => number, sleep?: (ms: number) => Promise<void>}} options
   */
  constructor(options = {}) {
    this.store = options.store;
    this.getPluginManager = options.getPluginManager || (() => undefined);
    this.now = options.now || (() => Date.now());
    this.sleep = options.sleep || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.sourceCache = new Map();
    this.packing = new Set();
  }

  /* ------------------------------------------------------------------ helpers */

  requireManager() {
    let pm;
    try { pm = this.getPluginManager(); } catch { pm = undefined; }
    if (!pm || typeof pm.installBundle !== 'function' || typeof pm.removeBundle !== 'function') {
      throw new MarketError('plugin-manager-unavailable', 'DSH 的插件管理服务暂时不可用，没法打包成插件', {
        status: 503,
        next: UNAVAILABLE_NEXT,
      });
    }
    return pm;
  }

  /** BundleInfo[] or null when the manager/list is unavailable. */
  async listBundles() {
    let pm;
    try { pm = this.getPluginManager(); } catch { pm = undefined; }
    if (!pm || typeof pm.listBundles !== 'function') return null;
    try {
      const list = await pm.listBundles();
      return Array.isArray(list) ? list : null;
    } catch { return null; }
  }

  async findEntry(id, source = 'qiaomu') {
    if (typeof id !== 'string' || id.trim() === '') {
      throw new MarketError('bad-request', '缺少 Skill 标识', { status: 400, next: '回到列表重新点一次。' });
    }
    const { catalog } = await this.store.getCatalog({ source });
    const entry = catalog.skills.find((skill) => skill.id === id);
    if (!entry) {
      throw new MarketError('not-found', '目录里没有这个 Skill', { status: 404, next: '刷新目录后再试一次。' });
    }
    return entry;
  }

  notPackable(entry) {
    return new MarketError('not-packable', `「${entry.name}」的原文是 README 或参考文档，仓库里找不到同名的 SKILL.md，没法打包成插件`, {
      status: 409,
      next: entry.installCommand
        ? '可以复制原站安装命令，用 skills.sh 安装；或者换一个 Skill。'
        : '打开原文查看作者的安装说明；或者换一个 Skill。',
    });
  }

  /* ------------------------------------------------------------------ parts preview */

  bundleStableKey(entry) {
    if (entry && entry.marketSource === 'anthropic') {
      return `anthropic:${entry.githubCommit || ''}:${entry.installName || entry.slug || entry.name}`;
    }
    return `${entry.githubRepo}@${entry.githubBranch}:${entry.name}`;
  }

  /**
   * Download (or reuse the cached copy of) a SKILL.md and split it into selectable
   * "small functions" (top-level markdown sections) with their full text.
   */
  async getParts(skillId, options = {}) {
    const source = parseMarketSource(options.source);
    const entry = await this.findEntry(skillId, source);
    if (entry.blockedReason || entry.installMode === 'unavailable') {
      throw new MarketError('entry-blocked', '这个条目没有通过上架校验，不能打包', {
        status: 422,
        next: '换一个可用的 Skill，或打开原文查看作者的说明。',
        detail: entry.blockedDetail || entry.blockedReason || '',
      });
    }
    if (entry.installMode === 'doc-only') throw this.notPackable(entry);
    const cacheKey = `${source}:${entry.id}`;
    const cached = this.sourceCache.get(cacheKey);
    if (cached && this.now() - cached.at < SOURCE_TTL_MS && cached.stableKey === this.bundleStableKey(entry)) {
      return this.partsPayload(entry, cached.rawText, cached.docPath, cached.skillName);
    }
    let bundle;
    try {
      bundle = await this.store.prepareSkillBundle(entry, { companions: false });
    } catch (error) {
      if (error instanceof MarketError && error.code === 'not-installable') throw this.notPackable(entry);
      throw error;
    }
    const rawText = bundle.doc.text;
    const skillName = bundle.fm.name;
    this.sourceCache.set(cacheKey, { at: this.now(), rawText, docPath: bundle.docPath, skillName, stableKey: this.bundleStableKey(entry) });
    return this.partsPayload(entry, rawText, bundle.docPath, skillName);
  }

  partsPayload(entry, rawText, docPath, skillName) {
    const split = splitSkillFunctions(rawText);
    return {
      ok: true,
      skillId: entry.id,
      skillName,
      docPath,
      whole: split.whole === true,
      introChars: split.intro ? split.intro.trim().length : 0,
      parts: split.parts.map((part) => ({ id: part.id, title: part.title, chars: part.chars, markdown: part.markdown })),
    };
  }

  /* ------------------------------------------------------------------ staging */

  /**
   * Scratch folder for staging and backups. It sits inside the plugins root so every rename
   * (staging -> final folder, final folder -> backup) stays on the same drive; a rename from
   * DSH_HOME (often on C:) to a plugins root on another drive would fail with EXDEV.
   */
  scratchRoot() {
    return path.join(this.store.pluginRoot, '.tmp');
  }

  /** Write a map of { relativePath: text|Buffer } into a fresh staging folder on the plugins drive. */
  async writeStaging(filesMap) {
    const nonce = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const stagingDir = path.join(this.scratchRoot(), `pack-${nonce}`);
    const rootResolved = path.resolve(stagingDir);
    const written = [];
    let bytes = 0;
    try {
      await fsp.mkdir(rootResolved, { recursive: true });
      for (const [rel, value] of Object.entries(filesMap)) {
        const out = path.resolve(rootResolved, rel);
        if (!out.startsWith(rootResolved + path.sep)) {
          throw new MarketError('unsafe-path', '打包内容里有不安全的文件路径', { status: 422, next: '换一个 Skill 再试。' });
        }
        await fsp.mkdir(path.dirname(out), { recursive: true });
        const binary = Buffer.isBuffer(value);
        await fsp.writeFile(out, value, binary ? undefined : 'utf8');
        written.push(rel);
        bytes += binary ? value.length : Buffer.byteLength(value, 'utf8');
      }
    } catch (error) {
      try { await fsp.rm(stagingDir, { recursive: true, force: true }); } catch { /* ignore */ }
      if (error instanceof MarketError) throw error;
      throw new MarketError('write-failed', '把插件文件写到临时目录时失败了', {
        status: 500,
        next: '检查磁盘空间和文件夹权限后再试一次。',
        detail: String((error && error.message) || error),
      });
    }
    return { stagingDir, files: written, bytes };
  }

  /** Move staging into place, install it through DSH's plugin manager and record it in the manifest. */
  async deployPlugin({ pm, packageName, stagingDir, files, bytes, record, manifest, key, notes }) {
    const finalDir = path.join(this.store.pluginRoot, packageName);
    const previous = manifest.entries[key];
    const bundles = await this.listBundles();
    const listed = bundles ? bundles.find((b) => b && b.name === packageName) : null;
    const wasInstalled = listed ? (listed.installed === true || listed.enabled === true) : null;
    const nonce = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    let backupDir = null;
    try {
      if (wasInstalled === true) {
        let removed = null;
        let thrown = null;
        try { removed = await pm.removeBundle(packageName); } catch (error) { thrown = error; }
        const ok = !thrown && removed && (removed.application === 'applied' || removed.application === 'restart-required');
        if (!ok) {
          throw new MarketError('plugin-remove-failed', `重新打包前，没能先卸载旧的插件「${packageName}」`, {
            status: 500,
            next: '到 DSH 的“插件”页手动卸载它，再回来重新打包。',
            detail: describeChange(removed, thrown),
          });
        }
      }
      await fsp.mkdir(this.store.pluginRoot, { recursive: true });
      let dirExists = false;
      try { dirExists = (await fsp.lstat(finalDir)) !== null; } catch { dirExists = false; }
      if (dirExists) {
        await fsp.mkdir(this.scratchRoot(), { recursive: true });
        backupDir = path.join(this.scratchRoot(), `backup-${nonce}`);
        await fsp.rename(finalDir, backupDir);
      }
      try {
        await fsp.rename(stagingDir, finalDir);
      } catch (error) {
        if (backupDir) { try { await fsp.rename(backupDir, finalDir); backupDir = null; } catch { /* keep backup */ } }
        throw new MarketError('write-failed', '把插件文件放到磁盘上时失败了', {
          status: 500,
          next: '检查磁盘空间和文件夹权限后再试；如果文件被其他程序占用，先关掉它。',
          detail: describeChange(null, error),
        });
      }
    } catch (error) {
      try { await fsp.rm(stagingDir, { recursive: true, force: true }); } catch { /* ignore */ }
      if (error instanceof MarketError) throw error;
      throw new MarketError('write-failed', '把插件文件放到磁盘上时失败了', {
        status: 500,
        next: '检查磁盘空间和文件夹权限后再试。',
        detail: describeChange(null, error),
      });
    }

    let result = null;
    let thrown = null;
    try { result = await pm.installBundle(finalDir); } catch (error) { thrown = error; }
    const installedOk = !thrown && result && (result.application === 'applied' || result.application === 'restart-required');
    if (!installedOk) {
      // DSH may leave the dependency / bundle row in the profile when activation fails
      // (for example when the entry cannot be resolved). Ask the plugin manager to take
      // that leftover out again so a retry does not trip over "already-installed".
      // An "already-installed" refusal is different: something else already owns that
      // name, so we leave it alone and let the user decide.
      const code = result && result.error && result.error.code;
      if (wasInstalled !== true && code !== 'already-installed') {
        try { await pm.removeBundle(packageName); } catch { /* best effort: the failure below is what the user needs to see */ }
      }
      // Put our files back the way they were.
      try { await fsp.rm(finalDir, { recursive: true, force: true }); } catch { /* ignore */ }
      if (backupDir) { try { await fsp.rename(backupDir, finalDir); backupDir = null; } catch { /* keep backup */ } }
      const already = code === 'already-installed';
      throw new MarketError('plugin-install-failed', already
        ? `DSH 里已经有一个叫「${packageName}」的插件，所以这次没能装进去`
        : '把插件装进 DSH 时失败了', {
        status: 502,
        next: already
          ? '到 DSH 的“插件”页看看这个插件是不是之前留下的；卸载它之后再回来打包。'
          : '稍后再试一次；如果还不行，打开 DSH 的“插件”页看看有没有同名插件或残留。',
        detail: describeChange(result, thrown),
      });
    }
    if (backupDir) {
      try { await fsp.rm(backupDir, { recursive: true, force: true }); backupDir = null; } catch { /* leftover backup in the scratch folder is harmless */ }
    }

    const nowIso = new Date(this.now()).toISOString();
    record.installedAt = previous && typeof previous.installedAt === 'string' ? previous.installedAt : nowIso;
    record.updatedAt = nowIso;
    manifest.entries[key] = record;
    try {
      await this.store.writeManifest(manifest);
    } catch (error) {
      let removedBack = false;
      try {
        const back = await pm.removeBundle(packageName);
        removedBack = Boolean(back && back.application !== 'failed' && back.application !== 'cancelled');
      } catch { /* best effort */ }
      try { await fsp.rm(finalDir, { recursive: true, force: true }); } catch { /* ignore */ }
      if (backupDir) { try { await fsp.rename(backupDir, finalDir); backupDir = null; } catch { /* keep backup */ } }
      throw new MarketError('write-failed', removedBack || previous === undefined
        ? '安装记录写入失败，已撤销这次打包'
        : '安装记录写入失败，新插件已撤销，但旧版本需要重新打包一次', {
        status: 500,
        next: '检查磁盘空间后再试一次。',
        detail: describeChange(null, error),
      });
    }
    return { updated: Boolean(previous), application: result.application, notes };
  }

  async pollVisible(names) {
    if (typeof this.store.probeSkills !== 'function' || names.length === 0) return null;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const known = await this.store.probeOnce();
      if (known) {
        const all = names.every((n) => known.has(n));
        if (all) return true;
      }
      await this.sleep(350);
    }
    return null;
  }

  async listedEntry(key) {
    try {
      const listed = await this.store.listInstalled();
      return listed.entries.find((entry) => entry.slug === key) || null;
    } catch { return null; }
  }

  /* ------------------------------------------------------------------ single skill */

  async packSkill(body) {
    const input = body && typeof body === 'object' ? body : {};
    const id = typeof input.id === 'string' ? input.id.trim() : '';
    const source = parseMarketSource(input.source);
    if (id === '') throw new MarketError('bad-request', '缺少要打包的 Skill', { status: 400, next: '回到详情页重新点一次“打包”。' });
    let wantedParts = null;
    if (input.parts !== undefined && input.parts !== null) {
      if (!Array.isArray(input.parts) || input.parts.some((part) => typeof part !== 'string')) {
        throw new MarketError('bad-parts', '功能选择的格式不对', { status: 400, next: '重新勾选要打包的功能后再试。' });
      }
      if (input.parts.length === 0) {
        throw new MarketError('bad-parts', '至少选择一个要打包的功能', { status: 400, next: '在功能列表里勾选至少一项，或点“全选”。' });
      }
      wantedParts = Array.from(new Set(input.parts));
    }
    const { catalog } = await this.store.getCatalog({ source });
    const entry = catalog.skills.find((skill) => skill.id === id);
    if (!entry) throw new MarketError('not-found', '目录里没有这个 Skill', { status: 404, next: '重新加载目录后再试一次。' });
    if (dshImageMcpBundledInfo(entry)) throw dshImageMcpBundledError();
    if (entry.blockedReason || entry.installMode === 'unavailable') {
      throw new MarketError('entry-blocked', '这个条目没有通过上架校验，不能打包', {
        status: 422,
        next: '换一个可用的 Skill，或打开原文查看作者的说明。',
        detail: entry.blockedDetail || entry.blockedReason || '',
      });
    }
    if (entry.installMode === 'doc-only') throw this.notPackable(entry);
    const installName = entry.installName || entry.name;
    const packageName = skillPackageName(installName, source);
    if (!SKILL_NAME_RE.test(installName) || !isValidPackName(packageName, 'skill')) {
      throw new MarketError('bad-entry', '这个 Skill 的名字不适合做插件包名', { status: 422, next: '换一个 Skill 试试。' });
    }
    if (this.packing.has(packageName)) {
      throw new MarketError('busy', '这个 Skill 正在打包中', { status: 409, next: '稍等几秒，不要重复点击。' });
    }
    this.packing.add(packageName);
    try {
      return await this.store.withLock(() => this.doPackSkill({ entry, packageName, wantedParts, source }));
    } finally {
      this.packing.delete(packageName);
    }
  }

  /** Refuse when the same skill name is already provided by another install record. */
  assertNoSkillProviderClash(manifest, key, skillName, entryName, options = {}) {
    const collection = options.collection === true;
    const directNote = collection ? '再回来打包合集。' : '再回来打包为插件。';
    for (const [otherKey, record] of Object.entries(manifest.entries)) {
      if (!record || typeof record !== 'object') continue;
      if (otherKey === key) continue;
      if (record.kind !== 'plugin') {
        if (record.slug === skillName || record.slug === entryName || record.skillName === skillName || record.skillName === entryName) {
          throw new MarketError('skill-installed', `「${skillName}」已经作为普通 Skill 安装，不能再同时打包进插件`, {
            status: 409,
            next: `先到“已安装”里卸载这个普通 Skill，${directNote}`,
          });
        }
        continue;
      }
      const provided = Array.isArray(record.skills) ? record.skills.some((item) => item && item.name === skillName) : false;
      if (provided) {
        throw new MarketError('name-conflict', `「${skillName}」已经包含在插件「${record.title || record.packageName}」里`, {
          status: 409,
          next: `先在“已安装”里卸载那个插件，${directNote}`,
        });
      }
    }
  }

  async assertBundleSlotFree(packageName, manifest, key) {
    const bundles = await this.listBundles();
    if (!bundles) return;
    const listed = bundles.find((b) => b && b.name === packageName);
    const inDsh = listed && (listed.installed === true || listed.enabled === true);
    if (inDsh && !manifest.entries[key]) {
      throw new MarketError('plugin-conflict', `DSH 里已经有一个叫「${packageName}」的插件，但不是由 skill市场 打包的`, {
        status: 409,
        next: '先到 DSH 的“插件”页卸载它，再回来打包；或者换一个 Skill。',
      });
    }
  }

  async doPackSkill({ entry, packageName, wantedParts, source = 'qiaomu' }) {
    const pm = this.requireManager();
    const manifest = await this.store.readManifest();
    const key = pluginKey(packageName);
    const installName = entry.installName || entry.name;
    this.assertNoSkillProviderClash(manifest, key, installName, installName);
    await this.assertBundleSlotFree(packageName, manifest, key);

    const bundle = await this.store.prepareSkillBundle(entry);
    const fm = bundle.fm;
    const skillName = fm.name;
    if (!SKILL_NAME_RE.test(skillName)) {
      throw new MarketError('bad-entry', '这个 Skill 的内部名称不是 DSH 支持的 kebab-case 名称', { status: 422, next: '换一个 Skill 试试。' });
    }
    this.assertNoSkillProviderClash(manifest, key, skillName, installName);

    const rawText = bundle.doc.text;
    const split = splitSkillFunctions(rawText);
    let skillText = rawText;
    let selectedParts = null;
    if (wantedParts !== null) {
      const known = new Set(split.parts.map((part) => part.id));
      if (wantedParts.some((id) => !known.has(id))) {
        throw new MarketError('bad-parts', '原文内容变了，你勾选的功能对不上号了', { status: 409, next: '关闭后重新打开功能列表，重新勾选一次。' });
      }
      skillText = buildSelectedSkillText(split, wantedParts);
      if (split.whole !== true) {
        const chosen = split.parts.filter((part) => wantedParts.includes(part.id));
        if (chosen.length < split.parts.length) selectedParts = chosen.map((part) => ({ id: part.id, title: part.title }));
      }
    }
    const totalParts = split.parts.length;

    const title = entry.titleZh || entry.name;
    const description = (entry.cardValueZh || entry.descriptionZh || fm.description || '').slice(0, 200);
    const locale = buildPackLocale(title, description);
    const readme = buildPackReadme({
      title, description, packageName,
      entries: [{ name: skillName, displayName: entry.name, skillId: entry.id, githubUrl: entry.githubUrl || '', sourceLabel: entry.sourceLabel || '', parts: selectedParts, totalParts }],
    });
    const filesMap = {
      [PACKAGE_JSON]: buildPackPackageJson({ packageName, title, description, source }),
      'cordis.patch.yml': buildPackCordisPatch(packageName, path.join(this.store.pluginRoot, packageName, 'skills'), source),
      'lib/index.js': buildPackIndexJs(packageName),
      'locale/zh.json': locale.zh,
      'locale/en.json': locale.en,
      'icon.svg': PACK_ICON_SVG,
      'README.md': readme,
    };
    for (const file of bundle.files) {
      const rel = file.rel === 'SKILL.md' ? 'SKILL.md' : file.rel;
      filesMap[`skills/${skillName}/${rel}`] = file.path === bundle.docPath ? skillText : (file.data ?? file.text);
    }
    const staged = await this.writeStaging(filesMap);

    const record = {
      kind: 'plugin',
      slug: packageName,
      packageName,
      scope: 'skill',
      title,
      description,
      skillId: entry.id,
      skillName,
      skills: [{ name: skillName, skillId: entry.id, title: entry.name }],
      githubUrl: entry.githubUrl || '',
      installCommand: entry.installCommand || '',
      sourceLabel: entry.sourceLabel || '',
      repo: bundle.repo,
      branch: bundle.branch,
      docPath: bundle.docPath,
      selectedParts,
      totalParts,
      files: staged.files,
      skipped: bundle.skipped.length,
      bytes: staged.bytes,
      version: PACK_VERSION,
      marketSource: source,
    };
    const deployed = await this.deployPlugin({
      pm, packageName, stagingDir: staged.stagingDir, files: staged.files, bytes: staged.bytes,
      record, manifest, key, notes: bundle.notes.slice(),
    });
    await this.pollVisible([skillName]);
    const listed = await this.listedEntry(key);
    return {
      ok: true,
      entry: listed,
      updated: deployed.updated,
      skipped: bundle.skipped.length,
      notes: Array.from(new Set(deployed.notes)),
      selectedParts,
      totalParts,
    };
  }

  /* ------------------------------------------------------------------ collection */

  async packCollection(body) {
    const input = body && typeof body === 'object' ? body : {};
    const slug = typeof input.slug === 'string' ? input.slug.trim() : '';
    const source = parseMarketSource(input.source);
    if (slug === '') throw new MarketError('bad-request', '缺少要打包的合集', { status: 400, next: '回到合集页重新点一次“打包”。' });
    const { catalog } = await this.store.getCatalog({ source });
    const collection = catalog.collections.find((item) => item.slug === slug);
    if (!collection) throw new MarketError('not-found', '目录里没有这个合集', { status: 404, next: '重新加载目录后再试一次。' });
    const members = collection.skillIds.map((id) => catalog.skills.find((skill) => skill.id === id)).filter(Boolean);
    const bundled = members.filter((skill) => dshImageMcpBundledInfo(skill));
    const remaining = members.filter((skill) => !dshImageMcpBundledInfo(skill));
    const blockedMembers = remaining.filter((skill) => skill.blockedReason || skill.installMode === 'unavailable');
    const packable = remaining.filter((skill) => !skill.blockedReason && skill.installMode !== 'unavailable' && skill.installMode !== 'doc-only');
    const docOnly = remaining.filter((skill) => !skill.blockedReason && skill.installMode === 'doc-only');
    if (packable.length === 0 && bundled.length > 0) {
      throw new MarketError('bundled-in-dsh-image-mcp', '合集里可打包的条目已经随 dsh-image-MCP 1.3.0 内置，不需要再打包。', {
        status: 409,
        next: '直接在新会话里使用内置的 qiaomu-mondo-poster-design 和 generate_mondo_poster 即可；要启用或更新 dsh-image-MCP，请到 DSH 的「插件」页操作。',
      });
    }
    if (packable.length === 0) {
      const message = source === 'aas'
        ? `合集「${collection.name}」里没有可以直接打包的 Skill`
        : `合集「${collection.name}」里的条目都只有 README 或参考文档，没法打包成插件`;
      throw new MarketError('not-packable', message, {
        status: 409,
        next: '可以在合集里逐个打开，复制原站安装命令，用 skills.sh 安装。',
      });
    }
    if (!SKILL_NAME_RE.test(collection.slug)) {
      throw new MarketError('bad-entry', '这个合集的名字不适合做插件包名', { status: 422, next: '换一个合集试试。' });
    }
    const packageName = collectionPackageName(collection.slug, source);
    if (!isValidPackName(packageName, 'collection')) {
      throw new MarketError('bad-entry', '这个合集的名字不适合做插件包名', { status: 422, next: '换一个合集试试。' });
    }
    if (this.packing.has(packageName)) {
      throw new MarketError('busy', '这个合集正在打包中', { status: 409, next: '稍等几秒，不要重复点击。' });
    }
    this.packing.add(packageName);
    try {
      return await this.store.withLock(() => this.doPackCollection({ collection, packable, docOnly, bundled, packageName, blockedMembers, source }));
    } finally {
      this.packing.delete(packageName);
    }
  }

  async doPackCollection({ collection, packable, docOnly, bundled = [], packageName, blockedMembers = [], source = 'qiaomu' }) {
    const pm = this.requireManager();
    const manifest = await this.store.readManifest();
    const key = pluginKey(packageName);
    for (const skill of packable) this.assertNoSkillProviderClash(manifest, key, skill.name, skill.name, { collection: true });
    await this.assertBundleSlotFree(packageName, manifest, key);

    const notes = [];
    for (const skill of bundled) notes.push(dshImageMcpCollectionSkipNote(skill));
    for (const skill of docOnly) notes.push(`合集里的「${skill.name}」只有 README 或参考文档，没法打包，已跳过。`);
    for (const skill of blockedMembers) notes.push(`合集里的「${skill.name}」没有通过上架校验，已跳过（${skill.blockedDetail || skill.blockedReason}）。`);
    const chosen = [];
    const seenNames = new Set();
    let skipped = 0;
    for (const skill of packable) {
      let bundle;
      try {
        bundle = await this.store.prepareSkillBundle(skill);
      } catch (error) {
        if (error instanceof MarketError && (error.code === 'not-installable' || error.code === 'invalid-skill' || error.code === 'too-big' || error.code === 'bad-entry')) {
          notes.push(`合集里的「${skill.name}」没能通过检查，已跳过（${error.message}）。`);
          continue;
        }
        throw error;
      }
      const fm = bundle.fm;
      if (!SKILL_NAME_RE.test(fm.name)) {
        notes.push(`合集里的「${skill.name}」内部名称不合法，已跳过。`);
        continue;
      }
      if (seenNames.has(fm.name)) {
        notes.push(`合集里的「${skill.name}」和前面的条目内部同名（${fm.name}），已跳过后一个。`);
        continue;
      }
      this.assertNoSkillProviderClash(manifest, key, fm.name, skill.name, { collection: true });
      seenNames.add(fm.name);
      skipped += bundle.skipped.length;
      chosen.push({ skill, bundle, fm });
    }
    if (chosen.length === 0) {
      throw new MarketError('not-packable', `合集「${collection.name}」里没有能通过检查的 Skill，没法打包成插件`, {
        status: 409,
        next: '可以在合集里逐个打开，复制原站安装命令，用 skills.sh 安装；或者换一个合集。',
      });
    }

    const title = collection.nameZh || collection.name;
    const description = (collection.descriptionZh || collection.description || `合集「${collection.name}」`).slice(0, 200);
    const locale = buildPackLocale(title, description);
    const entriesInfo = chosen.map(({ skill, fm }) => ({
      name: fm.name, displayName: skill.name, skillId: skill.id,
      githubUrl: skill.githubUrl || '', sourceLabel: skill.sourceLabel || '', parts: null, totalParts: 0,
    }));
    const readme = buildPackReadme({ title, description, packageName, entries: entriesInfo });
    const filesMap = {
      [PACKAGE_JSON]: buildPackPackageJson({ packageName, title, description, source }),
      'cordis.patch.yml': buildPackCordisPatch(packageName, path.join(this.store.pluginRoot, packageName, 'skills'), source),
      'lib/index.js': buildPackIndexJs(packageName),
      'locale/zh.json': locale.zh,
      'locale/en.json': locale.en,
      'icon.svg': PACK_ICON_SVG,
      'README.md': readme,
    };
    for (const { bundle, fm } of chosen) {
      for (const file of bundle.files) {
        filesMap[`skills/${fm.name}/${file.rel}`] = file.data ?? file.text;
      }
    }
    const staged = await this.writeStaging(filesMap);

    const record = {
      kind: 'plugin',
      slug: packageName,
      packageName,
      scope: 'collection',
      title,
      description,
      skillId: '',
      skillName: '',
      skills: chosen.map(({ skill, fm }) => ({ name: fm.name, skillId: skill.id, title: skill.name })),
      collectionSlug: collection.slug,
      githubUrl: '',
      installCommand: '',
      sourceLabel: '',
      selectedParts: null,
      totalParts: 0,
      files: staged.files,
      skipped,
      bytes: staged.bytes,
      version: PACK_VERSION,
      marketSource: source,
    };
    const deployed = await this.deployPlugin({
      pm, packageName, stagingDir: staged.stagingDir, files: staged.files, bytes: staged.bytes,
      record, manifest, key, notes,
    });
    await this.pollVisible(record.skills.map((item) => item.name));
    const listed = await this.listedEntry(key);
    return {
      ok: true,
      entry: listed,
      updated: deployed.updated,
      skipped,
      notes: Array.from(new Set(deployed.notes)),
      collection: { slug: collection.slug, name: collection.name, count: record.skills.length },
    };
  }

  /* ------------------------------------------------------------------ uninstall */

  async uninstall(key) {
    if (typeof key !== 'string' || !key.startsWith(PLUGIN_KEY_PREFIX)) {
      throw new MarketError('bad-request', '插件记录标识不对', { status: 400, next: '刷新“已安装”列表后再试。' });
    }
    const packageName = key.slice(PLUGIN_KEY_PREFIX.length);
    if (!isValidPackName(packageName)) {
      throw new MarketError('bad-request', '插件名不合法', { status: 400, next: '刷新“已安装”列表后再试。' });
    }
    const pm = this.requireManager();
    return this.store.withLock(async () => {
      const manifest = await this.store.readManifest();
      const record = manifest.entries[key];
      if (!record || record.kind !== 'plugin') {
        throw new MarketError('not-installed', '“已安装”里没有这个插件', { status: 404, next: '点“刷新”更新“已安装”列表。' });
      }
      const finalDir = path.join(this.store.pluginRoot, packageName);
      const bundles = await this.listBundles();
      const listed = bundles ? bundles.find((b) => b && b.name === packageName) : null;
      const installed = listed ? (listed.installed === true || listed.enabled === true) : null;
      if (installed === true || (installed === null && bundles === null)) {
        let removed = null;
        let thrown = null;
        try { removed = await pm.removeBundle(packageName); } catch (error) { thrown = error; }
        const ok = !thrown && removed && removed.application !== 'failed' && removed.application !== 'cancelled';
        const notThere = removed && removed.error && removed.error.code === 'not-removable';
        if (!ok && !notThere) {
          throw new MarketError('plugin-remove-failed', `没能从 DSH 卸载插件「${packageName}」`, {
            status: 500,
            next: '到 DSH 的“插件”页手动卸载它；如果还是不行，重启 DSH 后再试。',
            detail: describeChange(removed, thrown),
          });
        }
      }
      try {
        await fsp.rm(finalDir, { recursive: true, force: true });
      } catch (error) {
        throw new MarketError('uninstall-failed', '删除插件文件夹失败', {
          status: 500,
          next: '关掉可能占用这些文件的程序后再试；也可以手动删掉这个文件夹，然后回来点“清理记录”。',
          detail: String((error && error.message) || error),
        });
      }
      delete manifest.entries[key];
      try {
        await this.store.writeManifest(manifest);
      } catch (error) {
        throw new MarketError('uninstall-failed', '文件已删除，但安装记录没写进去', {
          status: 500,
          next: '再点一次“卸载”或“清理记录”即可。',
          detail: String((error && error.message) || error),
        });
      }
      return { ok: true, slug: key, removedPath: finalDir };
    });
  }
}
