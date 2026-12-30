#!/usr/bin/env node
/**
 * dsh-skill-market — translate catalog *display* fields into Simplified Chinese.
 *
 * The marketplace shows two catalogs: qiaomu (A, already mostly Chinese) and
 * Agentic Awesome Skills (B, English). This tool pre-translates the B catalog
 * (titles, descriptions, category labels, bundle names/descriptions) and fills
 * the gaps in A (English display titles, raw descriptions, stray English
 * category labels). The original English fields are never overwritten: results
 * go to overlay files (data/aas-zh.json, data/qiaomu-zh.json) that store the
 * source text next to its translation, so a stale translation is ignored the
 * moment the upstream text changes.
 *
 * SKILL.md bodies are NOT translated and are never modified.
 *
 * Usage:
 *   node tools/translate-catalog-zh.mjs [--aas data/aas-catalog.json]
 *     [--qiaomu <catalog-cache-qiaomu.json>] [--aas-out data/aas-zh.json]
 *     [--qiaomu-out data/qiaomu-zh.json] [--cache data/zh-cache.json]
 *     [--dry-run]
 *
 * The DeepSeek API key is read from DEEPSEEK_API_KEY, or from the local DSH
 * credential file (~/.dsh/.credentials.yaml → refs.DEEPSEEK_API_KEY). It is
 * never printed or written anywhere.
 */
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CJK_RE = /[\u3400-\u9fff]/;
const API_URL = 'https://api.deepseek.com/chat/completions';
const MODEL = 'deepseek-chat';

const ROLE_RULES = {
  title: {
    maxItems: 48,
    maxChars: 2200,
    maxTokens: 1800,
    system: '你是 AI 技能市场的中文本地化编辑。输入是一个 JSON 数组 [{"id":"t0","text":"..."}]，每项是一个 AI Agent Skill 的英文显示标题（可能是 slug 风格，如 vercel-react-best-practices）。把每个标题翻译成简洁、自然、易读的简体中文显示标题（通常 4–16 个汉字）。产品名、品牌名、技术专名、版本号、纯数字、文件格式名可以保留英文或与中文自然组合；slug 按词义翻译而不是逐词硬译。如果标题本身已经是中文或只是纯专有名词/数字，可以原样返回。只输出一个 JSON 对象，key 必须与输入 id 完全一致（如 {"t0":"...","t1":"..."}），value 为译文字符串；不要 markdown 代码块，不要解释，不要遗漏任何 id。',
  },
  desc: {
    maxItems: 12,
    maxChars: 3600,
    maxTokens: 3200,
    system: '你是技术文档编辑。输入是一个 JSON 数组 [{"id":"d0","text":"..."}]，每项是一段 AI Agent Skill 的简介（可能是英文或其他语言）。把每条翻译成自然、准确、符合中文技术阅读习惯的简体中文：保留产品名、库名、命令、代码标识符、URL、版本号；不增删信息，不写解释，不扩写，尽量贴近原文长度；已经是中文的原样返回。只输出一个 JSON 对象，key 必须与输入 id 完全一致（如 {"d0":"...","d1":"..."}），value 为译文字符串；不要 markdown 代码块，不要解释，不要遗漏任何 id。',
  },
};

function roleKey(role, text) {
  return role + ':' + crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function hasCjk(text) {
  return CJK_RE.test(String(text || ''));
}

/** Collect the translation units a catalog needs. */
export function collectAasJobs(aas) {
  const jobs = [];
  for (const s of aas.skills || []) {
    if (typeof s.title === 'string' && s.title && !hasCjk(s.title)) jobs.push({ role: 'title', text: s.title });
    if (typeof s.description === 'string' && s.description && !hasCjk(s.description)) jobs.push({ role: 'desc', text: s.description });
  }
  for (const c of aas.categories || []) {
    const label = typeof c.name === 'string' && c.name ? c.name : c.slug;
    if (typeof label === 'string' && label && !hasCjk(label)) jobs.push({ role: 'title', text: label });
  }
  for (const b of aas.bundles || []) {
    if (typeof b.name === 'string' && b.name && !hasCjk(b.name)) jobs.push({ role: 'title', text: b.name });
    if (typeof b.description === 'string' && b.description && !hasCjk(b.description)) jobs.push({ role: 'desc', text: b.description });
  }
  return dedupeJobs(jobs);
}

export function collectQiaomuJobs(qiaomu) {
  const cat = qiaomu && qiaomu.catalog ? qiaomu.catalog : qiaomu;
  const jobs = [];
  for (const s of (cat && cat.skills) || []) {
    if (typeof s.name === 'string' && s.name && !hasCjk(s.name)) jobs.push({ role: 'title', text: s.name });
    if (typeof s.description === 'string' && s.description && !hasCjk(s.description)) jobs.push({ role: 'desc', text: s.description });
  }
  for (const c of (cat && cat.categories) || []) {
    if (typeof c.name === 'string' && c.name && !hasCjk(c.name)) jobs.push({ role: 'title', text: c.name });
  }
  for (const c of (cat && cat.collections) || []) {
    if (typeof c.name === 'string' && c.name && !hasCjk(c.name)) jobs.push({ role: 'title', text: c.name });
    if (typeof c.description === 'string' && c.description && !hasCjk(c.description)) jobs.push({ role: 'desc', text: c.description });
  }
  return dedupeJobs(jobs);
}

function dedupeJobs(jobs) {
  const seen = new Set();
  const out = [];
  for (const job of jobs) {
    const key = roleKey(job.role, job.text);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ kind: job.role, key, text: job.text });
  }
  return out;
}

/** Build the two overlay documents from a {roleKey: translation} cache. */
export function buildOverlays({ aas, qiaomu, cache }) {
  const get = (role, text) => {
    if (typeof text !== 'string' || !text) return '';
    if (hasCjk(text)) return '';
    const hit = cache[roleKey(role, text)];
    return typeof hit === 'string' && hit.trim() ? hit.trim() : '';
  };

  const aasSkills = {};
  for (const s of (aas && aas.skills) || []) {
    const titleZh = get('title', s.title);
    const descriptionZh = get('desc', s.description);
    if (titleZh === '' && descriptionZh === '') continue;
    const entry = { title: s.title || '' };
    if (titleZh) entry.titleZh = titleZh;
    if (descriptionZh) { entry.description = s.description || ''; entry.descriptionZh = descriptionZh; }
    aasSkills[s.rawId || s.id] = entry;
  }
  const aasCategories = {};
  for (const c of (aas && aas.categories) || []) {
    const label = c.name || c.slug;
    const nameZh = get('title', label);
    if (nameZh && nameZh !== label) aasCategories[c.slug] = { name: label, nameZh };
  }
  const aasBundles = {};
  for (const b of (aas && aas.bundles) || []) {
    const nameZh = get('title', b.name);
    const descriptionZh = get('desc', b.description);
    if (!nameZh && !descriptionZh) continue;
    const entry = { name: b.name || '' };
    if (nameZh) entry.nameZh = nameZh;
    if (descriptionZh) { entry.description = b.description || ''; entry.descriptionZh = descriptionZh; }
    aasBundles[b.id] = entry;
  }
  const aasOverlay = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    model: MODEL,
    source: 'Agentic Awesome Skills (data/aas-catalog.json)',
    note: '机器翻译，仅供参考，原文为准。 Machine-translated; the original is authoritative.',
    skills: aasSkills,
    categories: aasCategories,
    bundles: aasBundles,
  };

  const cat = qiaomu && qiaomu.catalog ? qiaomu.catalog : qiaomu;
  const qiaomuSkills = {};
  for (const s of (cat && cat.skills) || []) {
    const titleZh = get('title', s.name);
    const descriptionZh = get('desc', s.description);
    if (!titleZh && !descriptionZh) continue;
    const entry = { name: s.name || '' };
    if (titleZh) entry.titleZh = titleZh;
    if (descriptionZh) { entry.description = s.description || ''; entry.descriptionZh = descriptionZh; }
    qiaomuSkills[s.id] = entry;
  }
  const qiaomuCategories = {};
  for (const c of (cat && cat.categories) || []) {
    const nameZh = get('title', c.name);
    if (nameZh && nameZh !== c.name) qiaomuCategories[c.slug] = { name: c.name || '', nameZh };
  }
  const qiaomuCollections = {};
  for (const c of (cat && cat.collections) || []) {
    const nameZh = get('title', c.name);
    const descriptionZh = get('desc', c.description);
    if (!nameZh && !descriptionZh) continue;
    const entry = { name: c.name || '' };
    if (nameZh) entry.nameZh = nameZh;
    if (descriptionZh) { entry.description = c.description || ''; entry.descriptionZh = descriptionZh; }
    qiaomuCollections[c.slug] = entry;
  }
  const qiaomuOverlay = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    model: MODEL,
    source: 'skills.qiaomu.ai public catalog (display supplements only; existing Chinese copy is never overridden)',
    note: '机器翻译，仅供参考，原文为准。 Machine-translated; the original is authoritative.',
    skills: qiaomuSkills,
    categories: qiaomuCategories,
    collections: qiaomuCollections,
  };
  return { aasOverlay, qiaomuOverlay };
}

async function readCredential() {
  if (process.env.DEEPSEEK_API_KEY) return process.env.DEEPSEEK_API_KEY.trim();
  let text = '';
  try {
    text = await fsp.readFile(path.join(os.homedir(), '.dsh', '.credentials.yaml'), 'utf8');
  } catch { /* fallthrough */ }
  const m = text.match(/^\s{2}DEEPSEEK_API_KEY:\s*(\S+)\s*$/m);
  if (!m) return '';
  return m[1].replace(/^['"]|['"]$/g, '');
}

function parseJsonObject(text) {
  let s = String(text || '').trim();
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  try { return JSON.parse(s); } catch { /* try harder */ }
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start >= 0 && end > start) return JSON.parse(s.slice(start, end + 1));
  throw new Error('model did not return a JSON object');
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function callModel(apiKey, role, items) {
  const rules = ROLE_RULES[role];
  const body = {
    model: MODEL,
    temperature: 0.1,
    max_tokens: rules.maxTokens,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: rules.system },
      { role: 'user', content: JSON.stringify(items) },
    ],
  };
  let lastError = null;
  for (let attempt = 1; attempt <= 6; attempt += 1) {
    try {
      const res = await fetch(API_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + apiKey },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(180000),
      });
      if (!res.ok) {
        const text = (await res.text().catch(() => '')).slice(0, 200);
        const retryable = res.status === 429 || res.status >= 500;
        const err = new Error(`HTTP ${res.status}: ${text}`);
        if (!retryable) throw err;
        throw Object.assign(err, { retryable: true });
      }
      const data = await res.json();
      const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      const obj = parseJsonObject(content);
      const out = {};
      for (const item of items) {
        const value = obj[item.id];
        if (typeof value !== 'string' || value.trim() === '') {
          throw Object.assign(new Error(`missing translation for ${item.id}`), { retryable: true });
        }
        out[item.id] = value.trim();
      }
      return out;
    } catch (error) {
      lastError = error;
      if (error && error.name === 'TimeoutError') error.retryable = true;
      if (!error.retryable && attempt >= 2) break;
      if (attempt < 6) await sleep(Math.min(15000, 800 * 2 ** (attempt - 1)) + Math.floor(Math.random() * 400));
    }
  }
  throw lastError;
}

async function translateJob(apiKey, job, flags) {
  const rules = ROLE_RULES[job.role];
  // Split one oversized unit into smaller chunks by characters is not meaningful for
  // a single title/description, so it is sent alone.
  const items = [{ id: 'x0', text: job.text }];
  const out = await callModel(apiKey, job.role, items);
  void rules;
  void flags;
  return out.x0;
}

async function runBatch(apiKey, role, batch) {
  const items = batch.map((job, index) => ({ id: 'u' + index, text: job.text }));
  let out;
  try {
    out = await callModel(apiKey, role, items);
  } catch (error) {
    if (batch.length === 1) throw error;
    // A batch that keeps failing (e.g. one poisoned item, truncated response) is
    // split in half so the healthy part still makes progress.
    const mid = Math.ceil(batch.length / 2);
    const left = await runBatch(apiKey, role, batch.slice(0, mid));
    const right = await runBatch(apiKey, role, batch.slice(mid));
    return Object.assign({}, left, right);
  }
  const result = {};
  for (let i = 0; i < batch.length; i += 1) result[batch[i].key] = out['u' + i];
  return result;
}

async function main(argv) {
  const args = { aas: 'data/aas-catalog.json', qiaomu: '', aasOut: 'data/aas-zh.json', qiaomuOut: 'data/qiaomu-zh.json', cache: 'data/zh-cache.json', dryRun: false, concurrency: 6 };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--aas') args.aas = argv[++i];
    else if (a === '--qiaomu') args.qiaomu = argv[++i];
    else if (a === '--aas-out') args.aasOut = argv[++i];
    else if (a === '--qiaomu-out') args.qiaomuOut = argv[++i];
    else if (a === '--cache') args.cache = argv[++i];
    else if (a === '--concurrency') args.concurrency = Math.max(1, Number(argv[++i]) || 6);
    else if (a === '--dry-run') args.dryRun = true;
    else if (a === '--help' || a === '-h') { console.log('Usage: node tools/translate-catalog-zh.mjs [--dry-run] [--concurrency N]'); return; }
    else throw new Error('unknown argument: ' + a);
  }
  const abs = (p) => path.resolve(ROOT, p);
  const aas = JSON.parse(await fsp.readFile(abs(args.aas), 'utf8'));
  let qiaomu = null;
  let qiaomuPath = args.qiaomu;
  if (!qiaomuPath) {
    const fallback = path.join(os.homedir(), '.dsh', 'skill-market', 'catalog-cache-qiaomu.json');
    try { await fsp.access(fallback); qiaomuPath = fallback; } catch { qiaomuPath = ''; }
  }
  if (qiaomuPath) qiaomu = JSON.parse(await fsp.readFile(qiaomuPath, 'utf8'));
  else console.warn('[zh] qiaomu catalog not found; only B source will be translated (use --qiaomu <path>)');

  let cache = {};
  try { cache = (JSON.parse(await fsp.readFile(abs(args.cache), 'utf8')) || {}).entries || {}; } catch { cache = {}; }
  for (const k of Object.keys(cache)) if (typeof cache[k] !== 'string') delete cache[k];

  const aasJobs = collectAasJobs(aas);
  const qiaomuJobs = qiaomu ? collectQiaomuJobs(qiaomu) : [];
  const all = dedupeJobs([...aasJobs.map((j) => ({ role: j.kind, text: j.text })), ...qiaomuJobs.map((j) => ({ role: j.kind, text: j.text }))]);
  const pending = all.filter((j) => !cache[j.key]);
  const counts = { title: all.filter((j) => j.kind === 'title').length, desc: all.filter((j) => j.kind === 'desc').length };
  const pendingCounts = { title: pending.filter((j) => j.kind === 'title').length, desc: pending.filter((j) => j.kind === 'desc').length };
  console.log(`[zh] units: ${all.length} (title ${counts.title}, desc ${counts.desc}); cached ${all.length - pending.length}; pending ${pending.length} (title ${pendingCounts.title}, desc ${pendingCounts.desc})`);
  if (args.dryRun) return;

  let writtenOverlays = false;
  const writeOutputs = async () => {
    const { aasOverlay, qiaomuOverlay } = buildOverlays({ aas, qiaomu, cache });
    await fsp.mkdir(path.dirname(abs(args.aasOut)), { recursive: true });
    await fsp.writeFile(abs(args.aasOut), JSON.stringify(aasOverlay, null, 1) + '\n', 'utf8');
    if (qiaomu) await fsp.writeFile(abs(args.qiaomuOut), JSON.stringify(qiaomuOverlay, null, 1) + '\n', 'utf8');
    writtenOverlays = true;
  };
  let saveChain = Promise.resolve();
  const saveCache = () => {
    saveChain = saveChain.then(async () => {
      await fsp.mkdir(path.dirname(abs(args.cache)), { recursive: true });
      await fsp.writeFile(abs(args.cache), JSON.stringify({ schemaVersion: 1, entries: cache }), 'utf8');
    }).catch((error) => { console.error('[zh] cache save failed:', error.message); });
    return saveChain;
  };

  if (pending.length > 0) {
    const apiKey = await readCredential();
    if (!apiKey) throw new Error('no DeepSeek API key: set DEEPSEEK_API_KEY or refs.DEEPSEEK_API_KEY in ~/.dsh/.credentials.yaml');
    for (const role of ['title', 'desc']) {
      const rules = ROLE_RULES[role];
      const rolePending = pending.filter((j) => j.kind === role);
      const batches = [];
      let cur = [];
      let chars = 0;
      for (const job of rolePending) {
        if (cur.length > 0 && (cur.length >= rules.maxItems || chars + job.text.length > rules.maxChars)) {
          batches.push(cur);
          cur = [];
          chars = 0;
        }
        cur.push(job);
        chars += job.text.length;
      }
      if (cur.length > 0) batches.push(cur);
      console.log(`[zh] ${role}: ${rolePending.length} units in ${batches.length} batches`);
      let nextBatch = 0;
      let doneUnits = 0;
      const started = Date.now();
      const worker = async () => {
        while (true) {
          const index = nextBatch;
          nextBatch += 1;
          if (index >= batches.length) return;
          const batch = batches[index];
          let result;
          try {
            result = await runBatch(apiKey, role, batch);
          } catch (error) {
            // fall back to one-by-one for this batch so one bad unit cannot sink the run
            result = {};
            for (const job of batch) {
              try { result[job.key] = await translateJob(apiKey, job, args); }
              catch (unitError) { console.error(`[zh] ${role} unit failed (${job.key.slice(0, 18)}…): ${unitError.message}`); }
            }
          }
          for (const [key, value] of Object.entries(result)) cache[key] = value;
          doneUnits += Object.keys(result).length;
          const cachedTotal = rolePending.filter((j) => cache[j.key]).length;
          console.log(`[zh] ${role}: batch ${index + 1}/${batches.length} ok (+${Object.keys(result).length}), ${cachedTotal}/${rolePending.length} done, ${Math.round((Date.now() - started) / 1000)}s`);
          if (doneUnits % 30 < batch.length) await saveCache(); else saveCache();
        }
      };
      const workers = Array.from({ length: Math.min(args.concurrency, batches.length) }, () => worker());
      await Promise.all(workers);
      await saveCache();
      const missing = rolePending.filter((j) => !cache[j.key]).length;
      console.log(`[zh] ${role}: finished, ${rolePending.length - missing}/${rolePending.length} translated, missing ${missing}`);
    }
    await saveCache();
  }
  if (!writtenOverlays) await writeOutputs();
  else await writeOutputs();
  const { aasOverlay, qiaomuOverlay } = buildOverlays({ aas, qiaomu, cache });
  console.log(`[zh] wrote ${args.aasOut}: ${Object.keys(aasOverlay.skills).length} skills, ${Object.keys(aasOverlay.categories).length} categories, ${Object.keys(aasOverlay.bundles).length} bundles`);
  if (qiaomu) console.log(`[zh] wrote ${args.qiaomuOut}: ${Object.keys(qiaomuOverlay.skills).length} skills, ${Object.keys(qiaomuOverlay.categories).length} categories, ${Object.keys(qiaomuOverlay.collections).length} collections`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => {
    console.error('[zh] failed:', error && error.message ? error.message : error);
    process.exitCode = 1;
  });
}
