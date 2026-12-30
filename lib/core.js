/**
 * dsh-skill-market — pure helpers (no I/O): errors, frontmatter checks, catalog normalization.
 */
import { getQiaomuZh, getAasZh, matchedZh } from './zh-overlay.js';
import { permissionFor } from './permission-audit.js';

function permissionFields(id, packable) {
  const entry = packable ? permissionFor(id) : null;
  if (!entry) return { permissionLevel: null, permissionScope: '', permissionLevelColor: '' };
  return { permissionLevel: entry.level, permissionScope: entry.scope, permissionLevelColor: entry.color };
}

/** A user-facing failure: what happened (message), why (detail), what to do next (next). */
export class MarketError extends Error {
  constructor(code, message, options = {}) {
    super(message);
    this.name = 'MarketError';
    this.code = code;
    this.status = Number.isInteger(options.status) ? options.status : 400;
    this.next = typeof options.next === 'string' ? options.next : '';
    this.detail = typeof options.detail === 'string' ? options.detail : '';
  }
}

/** DSH skill-name grammar (kebab-case). Mirrors @deepseek-ai/dsh-skill `SKILL_NAME`. */
export const SKILL_NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Market data sources: A = 乔木 Skill 推荐网 (default), B = Agentic Awesome Skills, C = Anthropic Skills. */
export const MARKET_SOURCES = ['qiaomu', 'aas', 'anthropic'];
export const DEFAULT_MARKET_SOURCE = 'qiaomu';

/** Normalize a request's `source` value: absent/empty means the legacy Qiaomu source; anything else must be known. */
export function parseMarketSource(value) {
  if (value === undefined || value === null || value === '') return DEFAULT_MARKET_SOURCE;
  if (typeof value === 'string' && MARKET_SOURCES.includes(value)) return value;
  throw new MarketError('bad-source', '未知的市场来源', {
    status: 400,
    next: '刷新页面后重选来源再试。',
  });
}

/**
 * Entries whose upstream "original document" is a README, yet a same-named skill
 * directory with a real SKILL.md exists in the repository (verified via the
 * GitHub trees API). They are installed through directory-name resolution.
 */
export const RESOLVABLE_BY_DIR = new Set(['tailwind-design-system', 'typescript-advanced-types', 'ai-sdk']);

const str = (value) => (typeof value === 'string' ? value : '');
const num = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const strList = (value) => (Array.isArray(value) ? value.filter((item) => typeof item === 'string' && item.trim() !== '') : []);

function isoFrom(value) {
  if (typeof value === 'string' && value.trim() !== '') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) {
    const ms = value > 1e12 ? value : value * 1000;
    const date = new Date(ms);
    if (!Number.isNaN(date.getTime())) return date.toISOString();
  }
  return null;
}

/**
 * Check that a SKILL.md is something DSH's filesystem skill provider will accept.
 * DSH parses the YAML strictly at load time; this is a lightweight pre-flight
 * check so an install never reports success for a file DSH will ignore.
 * @returns {{ok: true, name: string, description: string, text: string} | {ok: false, reason: string, field?: string}}
 */
export function parseSkillFrontmatter(rawText) {
  if (typeof rawText !== 'string' || rawText.trim() === '') return { ok: false, reason: 'empty' };
  let text = rawText;
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const firstEnd = text.indexOf('\n');
  if (firstEnd < 0) return { ok: false, reason: 'no-frontmatter' };
  const firstLine = text.slice(0, firstEnd).replace(/\r$/, '');
  if (firstLine !== '---') return { ok: false, reason: 'no-frontmatter' };
  let lineStart = firstEnd + 1;
  let closingStart = -1;
  while (lineStart <= text.length) {
    const nl = text.indexOf('\n', lineStart);
    const lineEnd = nl < 0 ? text.length : nl;
    const line = text.slice(lineStart, lineEnd).replace(/\r$/, '');
    if (line === '---') {
      closingStart = lineStart;
      break;
    }
    if (nl < 0) break;
    lineStart = nl + 1;
  }
  if (closingStart < 0) return { ok: false, reason: 'unclosed-frontmatter' };
  const yaml = text.slice(firstEnd + 1, closingStart);

  const legacy = /^(disableModelInvocation|modelInvocable|userInvocable)[ \t]*:/m.exec(yaml);
  if (legacy) return { ok: false, reason: 'legacy-invocation-key', field: legacy[1] };

  const readField = (key) => {
    const match = new RegExp('^' + key + ':[ \\t]*(.*)$', 'm').exec(yaml);
    if (!match) return null;
    let value = match[1].trim();
    if (/^[|>][+-]?$/.test(value)) {
      // Block scalar: valid when at least one following line is indented and non-empty.
      const rest = yaml.slice(match.index + match[0].length).split(/\r?\n/);
      for (const line of rest) {
        if (/^[ \t]+\S/.test(line)) return '(block)';
        if (line.trim() !== '') break;
      }
      return '';
    }
    if (value.length >= 2) {
      const first = value[0];
      const last = value[value.length - 1];
      if ((first === '"' && last === '"') || (first === "'" && last === "'")) value = value.slice(1, -1).trim();
    }
    return value;
  };

  const name = readField('name');
  const description = readField('description');
  if (!name || !description) return { ok: false, reason: 'missing-name-or-description' };
  if (!SKILL_NAME_RE.test(name)) return { ok: false, reason: 'invalid-name', field: name };
  return { ok: true, name, description, text };
}

/** Plain-language explanation for a failed frontmatter check (shown as `detail`). */
export function describeFrontmatterProblem(result) {
  switch (result && result.reason) {
    case 'empty': return 'SKILL.md 是空的。';
    case 'no-frontmatter': return 'SKILL.md 第一行不是 ---，没有 YAML 头信息。';
    case 'unclosed-frontmatter': return 'SKILL.md 的 YAML 头信息没有以 --- 结束。';
    case 'missing-name-or-description': return 'SKILL.md 的 YAML 头信息里缺少 name 或 description。';
    case 'invalid-name': return `SKILL.md 的 name「${result.field || ''}」不是小写字母、数字和连字符组成的名称。`;
    case 'legacy-invocation-key': return `SKILL.md 使用了 DSH 不支持的旧字段 ${result.field || ''}（DSH 只认 kebab-case 写法，如 disable-model-invocation）。`;
    default: return 'SKILL.md 不符合 DSH 的技能格式。';
  }
}

/* ------------------------------------------------------------------ skill sections ("functions") */

const SECTION_HEADING_RE = /^(#{2,6})[ \t]+(.+?)[ \t]*#*[ \t]*$/;
const FENCE_RE = /^ {0,3}(`{3,}|~{3,})(.*)$/;

function cleanHeadingText(title) {
  return String(title)
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[`*_~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function countVisibleChars(markdown) {
  return String(markdown).replace(/\s+/g, '').length;
}

/**
 * Split a SKILL.md into its top-level content sections so a person can pick which
 * "small functions" to keep when packing it as a plugin.
 *
 * - Headings inside fenced code blocks are ignored.
 * - The shallowest heading level (## preferred, else ### …) is the split level.
 * - The preamble before the first section (usually the H1 and an overview) is kept as `intro`.
 * - A file without any usable heading becomes one part titled "完整说明".
 *
 * @returns {{frontmatter: string, intro: string, parts: Array<{id: string, title: string, level: number, markdown: string, chars: number}>, whole: boolean, original: string}}
 */
export function splitSkillFunctions(rawText) {
  const original = typeof rawText === 'string' ? rawText : '';
  const text = original.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const lines = text.split('\n');
  let frontmatter = '';
  let bodyLines = lines;
  if (lines[0] === '---') {
    let close = -1;
    for (let i = 1; i < lines.length; i += 1) {
      if (lines[i] === '---') { close = i; break; }
    }
    if (close >= 0) {
      frontmatter = lines.slice(0, close + 1).join('\n');
      bodyLines = lines.slice(close + 1);
    }
  }

  const headings = [];
  let fence = null;
  for (let i = 0; i < bodyLines.length; i += 1) {
    const line = bodyLines[i];
    const fenceMatch = FENCE_RE.exec(line);
    if (fence) {
      if (fenceMatch && fenceMatch[1][0] === fence[0] && fenceMatch[1].length >= fence.length && fenceMatch[2].trim() === '') fence = null;
      continue;
    }
    if (fenceMatch) { fence = fenceMatch[1]; continue; }
    const m = SECTION_HEADING_RE.exec(line);
    if (m) headings.push({ line: i, level: m[1].length, title: cleanHeadingText(m[2]) });
  }

  const parts = [];
  let intro = '';
  if (headings.length > 0) {
    const minLevel = Math.min(...headings.map((h) => h.level));
    const cuts = headings.filter((h) => h.level === minLevel);
    intro = bodyLines.slice(0, cuts[0].line).join('\n').trim();
    for (let k = 0; k < cuts.length; k += 1) {
      const start = cuts[k].line;
      const end = k + 1 < cuts.length ? cuts[k + 1].line : bodyLines.length;
      const markdown = bodyLines.slice(start, end).join('\n').trim();
      if (!markdown) continue;
      const title = (cuts[k].title || `第 ${k + 1} 段`).slice(0, 80);
      parts.push({ id: 'f' + parts.length, title, level: minLevel, markdown, chars: countVisibleChars(markdown) });
    }
  }
  if (parts.length === 0) {
    const body = bodyLines.join('\n').trim();
    if (body === '') {
      // Frontmatter-only file: nothing to pick, packing keeps the original bytes.
      return { frontmatter, intro: '', parts: [{ id: 'f1', title: '完整说明', level: 0, markdown: '', chars: 0 }], whole: true, original: text };
    }
    return {
      frontmatter, intro: '', whole: false, original: text,
      parts: [{ id: 'f1', title: '完整说明', level: 0, markdown: body, chars: countVisibleChars(body) }],
    };
  }
  return { frontmatter, intro, parts, whole: false, original: text };
}

/**
 * Rebuild a SKILL.md that keeps the frontmatter, the preamble and only the chosen sections.
 * Throws MarketError('bad-parts') when the selection is empty or references unknown section ids.
 */
export function buildSelectedSkillText(split, selectedIds) {
  if (!split || !Array.isArray(split.parts) || split.parts.length === 0) {
    throw new MarketError('bad-parts', '这个 SKILL.md 里找不到可以打包的内容', { status: 422, next: '换一个 Skill 试试。' });
  }
  const wanted = Array.isArray(selectedIds) ? selectedIds.filter((id) => typeof id === 'string') : [];
  if (wanted.length === 0) {
    throw new MarketError('bad-parts', '至少选择一个要打包的功能', { status: 400, next: '在功能列表里勾选至少一项，或点“全选”。' });
  }
  const known = new Set(split.parts.map((p) => p.id));
  const unknown = wanted.filter((id) => !known.has(id));
  if (unknown.length > 0) {
    throw new MarketError('bad-parts', '原文内容变了，你勾选的功能对不上号了', { status: 409, next: '关闭后重新打开功能列表，重新勾选一次。' });
  }
  const selected = new Set(wanted);
  if (split.whole === true) return split.original;
  if (split.parts.every((p) => selected.has(p.id))) return split.original;
  const chunks = [split.frontmatter];
  if (split.intro && split.intro.trim() !== '') chunks.push(split.intro.trim());
  for (const part of split.parts) {
    if (selected.has(part.id)) chunks.push(part.markdown);
  }
  return chunks.join('\n\n') + '\n';
}

/**
 * Validate and trim the upstream /data/skills.json payload into the shape the UI consumes.
 * Unknown fields are dropped; nothing from the upstream payload is trusted as HTML.
 */
export function normalizeCatalog(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.skills) || raw.skills.length === 0) {
    throw new MarketError('bad-catalog', 'Skill 目录的数据格式不对', {
      status: 502,
      next: '稍后再试；如果一直这样，说明原站改了数据格式。',
    });
  }
  const m = raw.meta && typeof raw.meta === 'object' ? raw.meta : {};
  const zh = getQiaomuZh();
  const categories = (Array.isArray(raw.categories) ? raw.categories : [])
    .filter((c) => c && typeof c === 'object' && typeof c.slug === 'string' && c.slug !== '')
    .map((c) => {
      const name = str(c.name) || c.slug;
      return {
        slug: c.slug,
        name,
        nameZh: matchedZh(zh.categories[c.slug], 'name', name, 'nameZh') || str(c.nameZh),
        collection: str(c.collection),
        description: str(c.description),
        metricLabel: str(c.metricLabel),
        availableCount: num(c.availableCount),
        shownCount: num(c.shownCount),
      };
    });

  const skills = [];
  for (const s of raw.skills) {
    if (!s || typeof s !== 'object' || typeof s.id !== 'string' || s.id === '' || typeof s.name !== 'string' || s.name === '') continue;
    const rawDocOk = /\/SKILL\.md$/i.test(str(s.githubRawUrl).split('?')[0]) || /(^|\/)SKILL\.md$/i.test(str(s.sourceSkillPath));
    const installMode = rawDocOk ? 'direct' : RESOLVABLE_BY_DIR.has(s.name) ? 'resolve' : 'doc-only';
    const ov = zh.skills[s.id];
    const description = str(s.description);
    skills.push({
      id: s.id,
      collection: str(s.collection),
      sourceLabel: str(s.sourceLabel),
      name: s.name,
      source: str(s.source),
      skillId: str(s.skillId),
      categorySlug: str(s.categorySlug),
      categoryName: str(s.categoryName),
      rank: num(s.rank),
      metricLabel: str(s.metricLabel),
      metricValue: num(s.metricValue),
      metricNote: str(s.metricNote),
      isOfficial: s.isOfficial === true,
      installCommand: str(s.installCommand),
      description,
      titleZh: matchedZh(ov, 'name', s.name, 'titleZh') || str(s.titleZh),
      descriptionZh: matchedZh(ov, 'description', description, 'descriptionZh') || str(s.descriptionZh),
      summaryZh: str(s.summaryZh),
      recommendationZh: str(s.recommendationZh),
      bestFor: strList(s.bestFor),
      highlightsZh: strList(s.highlightsZh),
      githubUrl: str(s.githubUrl),
      githubRawUrl: str(s.githubRawUrl),
      githubRepo: str(s.githubRepo),
      githubBranch: str(s.githubBranch) || 'main',
      sourceSkillPath: str(s.sourceSkillPath),
      sourceExcerpt: str(s.sourceExcerpt),
      originDocStatus: str(s.originDocStatus),
      cardValueZh: str(s.cardValueZh),
      cardFitZh: str(s.cardFitZh),
      forks: num(s.forks),
      updatedAt: isoFrom(s.updatedAt),
      installMode,
      marketSource: 'qiaomu',
      installName: '',
      ...permissionFields(s.id, installMode !== 'doc-only'),
    });
  }
  if (skills.length === 0) {
    throw new MarketError('bad-catalog', 'Skill 目录里没有可用的条目', { status: 502, next: '稍后再试。' });
  }

  const trending = (Array.isArray(raw.trending) ? raw.trending : [])
    .filter((t) => t && typeof t === 'object' && typeof t.skillId === 'string')
    .map((t) => ({
      skillId: t.skillId,
      name: str(t.name),
      categoryName: str(t.categoryName),
      rank: num(t.rank),
      metricLabel: str(t.metricLabel),
      metricValue: num(t.metricValue),
      href: str(t.href),
      reason: str(t.reason),
    }));

  const collections = (Array.isArray(raw.collections) ? raw.collections : [])
    .filter((c) => c && typeof c === 'object' && typeof c.slug === 'string' && c.slug !== '')
    .map((c) => {
      const name = str(c.name) || c.slug;
      const description = str(c.description);
      const ov = zh.collections[c.slug];
      return {
        slug: c.slug,
        name,
        nameZh: matchedZh(ov, 'name', name, 'nameZh') || str(c.nameZh),
        description,
        descriptionZh: matchedZh(ov, 'description', description, 'descriptionZh') || str(c.descriptionZh),
        badge: str(c.badge),
        skillIds: strList(c.skillIds),
      };
    });

  return {
    meta: {
      title: str(m.title) || 'Skill 推荐网',
      domain: str(m.domain) || 'skills.qiaomu.ai',
      fetchedAt: str(m.fetchedAt) || new Date().toISOString(),
      generatedAt: str(m.generatedAt),
      totalSkills: num(m.totalSkills) ?? skills.length,
      totalCategories: num(m.totalCategories) ?? categories.length,
      originalGithubDocs: num(m.originalGithubDocs),
      qiaomuGithubFetchedAt: str(m.qiaomuGithubFetchedAt),
      collectionsUpdatedAt: str(m.collectionsUpdatedAt),
    },
    categories,
    skills,
    trending,
    collections,
  };
}

const AAS_REPO = 'sickn33/agentic-awesome-skills';
const AAS_BRANCH = 'main';
const AAS_TITLE = 'Agentic Awesome Skills';
const AAS_LABEL = 'Agentic Awesome Skills';

function badAasCatalog(message) {
  return new MarketError('bad-catalog', message || 'Agentic Awesome Skills 目录的数据格式不对', {
    status: 502,
    next: '稍后重试；如果一直这样，说明目录文件被改坏了。',
  });
}

/**
 * Validate the enriched Agentic Awesome Skills catalog (built by tools/build-aas-catalog.mjs)
 * into the same canonical shape the UI consumes. Idempotent: also accepts its own output.
 *
 * Trust boundary: `installable` alone never decides installability here. A row is `direct`
 * only when it was marked installable, carries no blocked reason, has a safe `skills/...`
 * path and a kebab-case DSH install name; everything else becomes `unavailable`.
 */
export function normalizeAasCatalog(raw) {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
  if (!r) throw badAasCatalog();
  const isRaw = r.schemaVersion === 1;
  const isCanon = r.schemaVersion === undefined && r.meta && typeof r.meta === 'object' && r.meta.title === AAS_TITLE;
  if (!isRaw && !isCanon) throw badAasCatalog();
  if (!Array.isArray(r.skills) || r.skills.length === 0) throw badAasCatalog();
  const zh = getAasZh();

  const categories = [];
  const catNames = new Map();
  const catNamesZh = new Map();
  for (const c of Array.isArray(r.categories) ? r.categories : []) {
    if (!c || typeof c !== 'object' || typeof c.slug !== 'string' || c.slug === '') continue;
    const name = str(c.name) || c.slug;
    const nameZh = matchedZh(zh.categories[c.slug], 'name', name, 'nameZh') || str(c.nameZh);
    const count = num(c.skillCount) ?? num(c.availableCount);
    categories.push({
      slug: c.slug,
      name,
      nameZh,
      collection: 'aas',
      description: str(c.description),
      metricLabel: '',
      availableCount: count,
      shownCount: count,
    });
    catNames.set(c.slug, name);
    catNamesZh.set(c.slug, nameZh);
  }

  const skills = [];
  for (const s of r.skills) {
    if (!s || typeof s !== 'object') continue;
    const id = str(s.id);
    if (id === '' || !id.startsWith('aas:')) continue;
    const rawId = str(s.rawId) || str(s.skillId) || id.slice(4);
    const title = isRaw
      ? (str(s.title) || str(s.installName) || str(s.rawId) || rawId)
      : (str(s.name) || str(s.installName) || str(s.skillId) || rawId);
    if (title === '') continue;
    const p = isRaw ? str(s.path) : str(s.sourceSkillPath).replace(/\/SKILL\.md$/, '');
    const pathOk = /^skills\/[A-Za-z0-9._\/-]+$/.test(p) && p.split('/').every((seg) => seg !== '' && seg !== '.' && seg !== '..');
    const installName = str(s.installName);
    const nameOk = SKILL_NAME_RE.test(installName);
    const claimsInstallable = s.installable === true || s.installMode === 'direct';
    const ok = claimsInstallable && str(s.blockedReason) === '' && pathOk && nameOk;
    const blockedReason = ok ? '' : (str(s.blockedReason) || (!pathOk ? 'bad-path' : (!nameOk ? 'invalid-install-name' : 'blocked')));
    const blockedDetail = ok ? '' : (str(s.blockedDetail) || '这个条目没有通过市场校验。');
    const category = isRaw ? str(s.category) : str(s.categorySlug);
    const dateAdded = isRaw ? s.dateAdded : s.updatedAt;
    const sourceSkillPath = p + '/SKILL.md';
    const description = str(s.description);
    const ov = zh.skills[rawId];
    const titleZh = matchedZh(ov, 'title', title, 'titleZh') || str(s.titleZh);
    const descriptionZh = matchedZh(ov, 'description', description, 'descriptionZh') || str(s.descriptionZh) || str(s.summaryZh);
    skills.push({
      id,
      collection: 'aas',
      sourceLabel: AAS_LABEL,
      name: title,
      marketSource: 'aas',
      installName,
      source: str(s.source),
      skillId: rawId,
      categorySlug: category,
      categoryName: catNames.get(category) || category,
      categoryNameZh: catNamesZh.get(category) || str(s.categoryNameZh),
      rank: null,
      metricLabel: '',
      metricValue: null,
      metricNote: '',
      isOfficial: false,
      installCommand: '',
      description,
      titleZh,
      descriptionZh,
      summaryZh: descriptionZh,
      recommendationZh: '',
      bestFor: [],
      highlightsZh: [],
      githubUrl: `https://github.com/${AAS_REPO}/blob/${AAS_BRANCH}/${sourceSkillPath}`,
      githubRawUrl: `https://raw.githubusercontent.com/${AAS_REPO}/${AAS_BRANCH}/${sourceSkillPath}`,
      githubRepo: AAS_REPO,
      githubBranch: AAS_BRANCH,
      sourceSkillPath,
      sourceExcerpt: '',
      originDocStatus: '',
      cardValueZh: '',
      cardFitZh: '',
      forks: null,
      updatedAt: isoFrom(dateAdded),
      installMode: ok ? 'direct' : 'unavailable',
      blockedReason,
      blockedDetail,
      license: str(s.license),
      licenseSource: str(s.licenseSource),
      licenseAttribution: str(s.licenseAttribution),
      risk: str(s.risk) || 'unknown',
      tags: strList(s.tags),
      bundles: strList(s.bundles),
      ...permissionFields(s.id, ok),
    });
  }
  if (skills.length === 0) throw badAasCatalog('Agentic Awesome Skills 目录里没有可用的条目');

  const ids = new Set(skills.map((s) => s.id));
  const rawBundles = Array.isArray(r.bundles)
    ? r.bundles
    : (Array.isArray(r.collections)
      ? r.collections.map((c) => ({ id: c && c.slug, name: c && c.name, description: c && c.description, skillIds: c && c.skillIds }))
      : []);
  const collections = [];
  for (const b of rawBundles) {
    if (!b || typeof b !== 'object' || typeof b.id !== 'string' || !SKILL_NAME_RE.test(b.id)) continue;
    const name = str(b.name) || b.id;
    const description = str(b.description);
    const ov = zh.bundles[b.id];
    collections.push({
      slug: b.id,
      name,
      nameZh: matchedZh(ov, 'name', name, 'nameZh') || str(b.nameZh),
      description,
      descriptionZh: matchedZh(ov, 'description', description, 'descriptionZh') || str(b.descriptionZh),
      badge: '',
      skillIds: strList(b.skillIds).filter((skillId) => ids.has(skillId)),
    });
  }

  return {
    meta: {
      title: AAS_TITLE,
      domain: 'github.com/' + AAS_REPO,
      fetchedAt: new Date().toISOString(),
      generatedAt: str(r.generatedAt),
      totalSkills: skills.length,
      totalCategories: categories.length,
      originalGithubDocs: null,
      qiaomuGithubFetchedAt: '',
      collectionsUpdatedAt: '',
    },
    categories,
    skills,
    trending: [],
    collections,
  };
}

const ANTHROPIC_TITLE = 'Anthropic Skills';
const ANTHROPIC_LABEL = 'Anthropic Skills';
const ANTHROPIC_REPO = 'anthropics/skills';
const ANTHROPIC_BRANCH = 'main';
const ANTHROPIC_COMPAT = new Set(['ready', 'needs-dependencies', 'license-restricted']);
const ANTHROPIC_RISK = new Set(['low', 'medium', 'high']);

function badAnthropicCatalog(message) {
  return new MarketError('bad-catalog', message || 'Anthropic Skills 目录的数据格式不对', {
    status: 502,
    next: '稍后重试；如果一直这样，请重新生成 data/anthropic-catalog.json。',
  });
}

/**
 * Validate the curated Anthropic Skills catalog (built by tools/build-anthropic-catalog.mjs).
 * The catalog carries a complete local snapshot of each skill; nothing is fetched from GitHub
 * when installing or packing. Idempotent: also accepts the canonical output of this function.
 *
 * Trust boundary: installability is recomputed from the allow-listed compatibility/blocked
 * fields and the DSH skill-name grammar, never trusted from a single boolean alone.
 */
export function normalizeAnthropicCatalog(raw) {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
  if (!r || !Array.isArray(r.skills) || r.skills.length === 0) throw badAnthropicCatalog();
  const upstreamRaw = (r.upstream && typeof r.upstream === 'object') ? r.upstream : {};
  const commit = /^[0-9a-f]{40}$/i.test(str(upstreamRaw.commit)) ? str(upstreamRaw.commit) : 'main';
  const upstream = {
    repo: ANTHROPIC_REPO,
    branch: ANTHROPIC_BRANCH,
    commit,
    archiveSha256: str(upstreamRaw.archiveSha256),
    archiveBytes: num(upstreamRaw.archiveBytes),
    archiveFetchedAt: isoFrom(upstreamRaw.archiveFetchedAt),
    commitDate: isoFrom(upstreamRaw.commitDate),
    title: str(upstreamRaw.title) || 'https://github.com/anthropics/skills',
  };

  const categories = [];
  const catNames = new Map();
  const catNamesZh = new Map();
  for (const c of Array.isArray(r.categories) ? r.categories : []) {
    if (!c || typeof c !== 'object' || typeof c.slug !== 'string' || c.slug === '') continue;
    const name = str(c.name) || c.slug;
    const nameZh = str(c.nameZh) || name;
    const count = num(c.skillCount) ?? num(c.availableCount);
    categories.push({
      slug: c.slug,
      name,
      nameZh,
      collection: 'anthropic',
      description: str(c.description),
      descriptionZh: str(c.descriptionZh),
      metricLabel: '',
      availableCount: count,
      shownCount: count,
    });
    catNames.set(c.slug, name);
    catNamesZh.set(c.slug, nameZh);
  }

  const skills = [];
  for (const s of r.skills) {
    if (!s || typeof s !== 'object') continue;
    const id = str(s.id);
    if (!id.startsWith('anthropic:')) continue;
    const slug = id.slice('anthropic:'.length);
    if (!SKILL_NAME_RE.test(slug)) continue;
    const installName = str(s.installName) || slug;
    if (installName !== slug || !SKILL_NAME_RE.test(installName)) continue;
    const title = str(s.name) || str(s.title) || slug;
    const description = str(s.description);
    const titleZh = str(s.titleZh) || title;
    const descriptionZh = str(s.descriptionZh) || str(s.summaryZh) || description;
    const category = str(s.categorySlug) || str(s.category);
    const sourceSkillPath = `skills/${slug}/SKILL.md`;
    const compatibility = ANTHROPIC_COMPAT.has(s.compatibility) ? s.compatibility : 'license-restricted';
    const license = str(s.license);
    const snapshotRaw = s.snapshotDir === undefined ? slug : str(s.snapshotDir);
    const badSnapshot = snapshotRaw !== slug || !SKILL_NAME_RE.test(snapshotRaw);
    const blockedReasonRaw = str(s.blockedReason);
    const hasClearLicense = license !== '' && license !== 'Unspecified';
    const unavailable = badSnapshot || compatibility === 'license-restricted' || !hasClearLicense || s.installable === false || completedBlocked(blockedReasonRaw);
    const blockedReason = unavailable
      ? (badSnapshot ? 'bad-path' : (blockedReasonRaw || (compatibility === 'license-restricted' || !hasClearLicense ? 'license-restricted' : 'blocked')))
      : '';
    const blockedDetail = unavailable
      ? (str(s.blockedDetail) || (compatibility === 'license-restricted'
        ? '上游没有为该技能提供明确的许可证文件，因此这里只展示原文与来源，不提供安装或打包。'
        : '这个条目没有通过市场校验，暂时不能安装。'))
      : '';
    const risk = ANTHROPIC_RISK.has(s.risk) ? s.risk : 'unknown';
    const requirements = strList(s.requirements);
    const compatibilityLabel = compatibility === 'ready'
      ? 'Ready'
      : (compatibility === 'needs-dependencies' ? 'Needs dependencies' : 'License restricted');
    const compatibilityLabelZh = compatibility === 'ready'
      ? '可直接使用'
      : (compatibility === 'needs-dependencies' ? '需安装外部依赖' : '许可证待明确');
    skills.push({
      id,
      collection: 'anthropic',
      sourceLabel: ANTHROPIC_LABEL,
      name: title,
      title,
      titleZh,
      marketSource: 'anthropic',
      installName,
      slug,
      source: 'github.com/anthropics/skills',
      skillId: slug,
      categorySlug: category,
      categoryName: catNames.get(category) || str(s.categoryName) || category,
      categoryNameZh: catNamesZh.get(category) || str(s.categoryNameZh) || str(s.categoryName) || category,
      rank: null,
      metricLabel: '',
      metricValue: null,
      metricNote: '',
      isOfficial: true,
      installCommand: '',
      description,
      descriptionZh,
      summaryZh: descriptionZh,
      recommendationZh: str(s.recommendationZh),
      bestFor: strList(s.bestFor),
      highlightsZh: strList(s.highlightsZh),
      githubUrl: `https://github.com/${ANTHROPIC_REPO}/blob/${commit}/${sourceSkillPath}`,
      githubRawUrl: `https://raw.githubusercontent.com/${ANTHROPIC_REPO}/${commit}/${sourceSkillPath}`,
      githubRepo: ANTHROPIC_REPO,
      githubBranch: ANTHROPIC_BRANCH,
      githubCommit: commit,
      sourceSkillPath,
      sourceExcerpt: '',
      originDocStatus: '',
      cardValueZh: descriptionZh,
      cardFitZh: requirements.slice(0, 2).join(' · '),
      forks: null,
      updatedAt: isoFrom(s.updatedAt) || upstream.commitDate,
      installMode: unavailable ? 'unavailable' : 'direct',
      blockedReason,
      blockedDetail,
      license,
      licenseSource: str(s.licenseSource),
      licenseAttribution: str(s.licenseAttribution),
      compatibility,
      compatibilityLabel,
      compatibilityLabelZh,
      compatibilityNote: str(s.compatibilityNote),
      requirements,
      risk,
      tags: strList(s.tags),
      bundles: strList(s.bundles),
      snapshotDir: badSnapshot ? '' : slug,
      fileCount: num(s.fileCount),
      totalBytes: num(s.totalBytes),
      ...permissionFields(s.id, !unavailable),
    });
  }
  if (skills.length === 0) throw badAnthropicCatalog('Anthropic Skills 目录里没有可用的条目');

  const ids = new Set(skills.map((s) => s.id));
  const collections = [];
  for (const c of Array.isArray(r.collections) ? r.collections : []) {
    if (!c || typeof c !== 'object') continue;
    const slug = str(c.slug) || str(c.id);
    if (!SKILL_NAME_RE.test(slug)) continue;
    const name = str(c.name) || slug;
    const description = str(c.description);
    collections.push({
      slug,
      name,
      nameZh: str(c.nameZh) || name,
      description,
      descriptionZh: str(c.descriptionZh) || description,
      badge: '',
      skillIds: strList(c.skillIds).filter((skillId) => ids.has(skillId)),
    });
  }

  return {
    meta: {
      title: ANTHROPIC_TITLE,
      source: 'anthropic',
      domain: 'github.com/' + ANTHROPIC_REPO,
      fetchedAt: str(r.meta && r.meta.fetchedAt) || new Date().toISOString(),
      generatedAt: str(r.meta && r.meta.generatedAt) || new Date().toISOString(),
      totalSkills: skills.length,
      totalCategories: categories.length,
      totalCollections: collections.length,
      originalGithubDocs: null,
      qiaomuGithubFetchedAt: '',
      collectionsUpdatedAt: '',
      upstream,
    },
    upstream,
    categories,
    skills,
    trending: [],
    collections,
  };
}

function completedBlocked(reason) {
  return typeof reason === 'string' && reason.trim() !== '';
}
