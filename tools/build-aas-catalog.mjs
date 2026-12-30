#!/usr/bin/env node
/**
 * dsh-skill-market — build the enriched Agentic Awesome Skills (AAS) catalog.
 *
 * Reads a local checkout of sickn33/agentic-awesome-skills (skills_index.json +
 * data/editorial-bundles.json + each skills/<...>/SKILL.md) and writes one JSON
 * file that the plugin ships as data/aas-catalog.json. Every entry is validated
 * against what DSH can actually load; entries that fail stay visible but are
 * marked blocked with a human-readable reason.
 *
 * Usage:
 *   node tools/build-aas-catalog.mjs --repo <AAS checkout> [--out data/aas-catalog.json]
 */
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SKILL_NAME_RE, parseSkillFrontmatter, describeFrontmatterProblem } from '../lib/core.js';

const str = (value) => (typeof value === 'string' ? value : '');

/**
 * @param {{ repoDir: string, now?: () => number }} options
 * @returns {Promise<object>} enriched raw catalog (schemaVersion 1)
 */
export async function buildAasCatalog({ repoDir, now = () => Date.now() }) {
  const repoRoot = path.resolve(repoDir);
  const skillsRoot = path.join(repoRoot, 'skills');
  const index = JSON.parse(await fsp.readFile(path.join(repoRoot, 'skills_index.json'), 'utf8'));
  if (!Array.isArray(index) || index.length === 0) throw new Error('skills_index.json 不是非空数组');

  let version = '';
  try {
    const pkg = JSON.parse(await fsp.readFile(path.join(repoRoot, 'package.json'), 'utf8'));
    version = str(pkg.version);
  } catch { /* optional */ }

  let bundlesRaw = [];
  try {
    const doc = JSON.parse(await fsp.readFile(path.join(repoRoot, 'data', 'editorial-bundles.json'), 'utf8'));
    if (doc && Array.isArray(doc.bundles)) bundlesRaw = doc.bundles;
  } catch { /* optional: catalog without editorial bundles */ }

  const seenNames = new Set();
  const skills = [];
  const byId = new Map();

  for (const e of index) {
    if (!e || typeof e !== 'object') continue;
    if (typeof e.id !== 'string' || e.id.trim() === '' || typeof e.path !== 'string' || e.path.trim() === '') continue;
    const rawId = e.id;
    const p = e.path;
    const title = str(e.name) || rawId;
    let blockedReason = '';
    let blockedDetail = '';
    let installName = '';
    let description = str(e.description);

    const pathOk = /^skills\/[A-Za-z0-9._\/-]+$/.test(p) && p.split('/').every((seg) => seg !== '' && seg !== '.' && seg !== '..');
    let fm = null;
    if (!pathOk) {
      blockedReason = 'bad-path';
      blockedDetail = '条目路径不是 skills/ 下的合法子目录。';
    } else {
      const skillDir = path.resolve(repoRoot, p);
      const inside = skillDir === skillsRoot || skillDir.startsWith(skillsRoot + path.sep);
      if (!inside) {
        blockedReason = 'bad-path';
        blockedDetail = '条目路径不是 skills/ 下的合法子目录。';
      } else {
        const skillFile = path.join(skillDir, 'SKILL.md');
        let text = null;
        try {
          text = await fsp.readFile(skillFile, 'utf8');
        } catch (error) {
          blockedReason = 'missing-skill-file';
          blockedDetail = '条目目录下没有 SKILL.md。' + (error && error.code ? `（${error.code}）` : '');
        }
        if (text !== null) {
          fm = parseSkillFrontmatter(text);
          if (!fm.ok) {
            blockedReason = 'invalid-skill';
            blockedDetail = describeFrontmatterProblem(fm);
            fm = null;
          } else if (seenNames.has(fm.name)) {
            blockedReason = 'duplicate-name';
            blockedDetail = `与前面的条目重名（${fm.name}）。`;
            fm = null;
          }
        }
      }
    }

    if (fm) {
      seenNames.add(fm.name);
      installName = fm.name;
      if (!description) description = fm.description;
    }

    const skill = {
      id: 'aas:' + rawId,
      rawId,
      title,
      description,
      path: p,
      category: str(e.category) || 'uncategorized',
      risk: str(e.risk) || 'unknown',
      source: str(e.source),
      dateAdded: typeof e.date_added === 'string' ? e.date_added : null,
      license: (typeof e.license === 'string' && e.license && e.license !== 'NOASSERTION') ? e.license : '',
      licenseSource: str(e.license_source),
      licenseAttribution: str(e.license_attribution),
      tags: Array.isArray(e.tags) ? e.tags.filter((t) => typeof t === 'string' && t.trim() !== '') : [],
      installName,
      installable: blockedReason === '',
      blockedReason,
      blockedDetail,
      bundles: [],
    };
    skills.push(skill);
    byId.set(skill.id, skill);
  }

  const bundles = [];
  for (const b of bundlesRaw) {
    if (!b || typeof b !== 'object' || typeof b.id !== 'string' || !SKILL_NAME_RE.test(b.id)) continue;
    const memberIds = [];
    for (const x of Array.isArray(b.skills) ? b.skills : []) {
      const id = x && typeof x.id === 'string' ? 'aas:' + x.id : '';
      if (id && byId.has(id) && !memberIds.includes(id)) memberIds.push(id);
    }
    for (const id of memberIds) {
      const skill = byId.get(id);
      if (!skill.bundles.includes(b.id)) skill.bundles.push(b.id);
    }
    bundles.push({ id: b.id, name: str(b.name) || b.id, description: str(b.description), skillIds: memberIds });
  }

  const catCounts = new Map();
  for (const s of skills) catCounts.set(s.category, (catCounts.get(s.category) || 0) + 1);
  const categories = Array.from(catCounts.entries()).map(([slug, skillCount]) => ({ slug, name: slug, description: '', skillCount }));

  return {
    schemaVersion: 1,
    generatedAt: new Date(now()).toISOString(),
    upstream: { repo: 'sickn33/agentic-awesome-skills', branch: 'main', version },
    meta: { title: 'Agentic Awesome Skills', totalSkills: skills.length, installableCount: skills.filter((s) => s.installable).length },
    categories,
    bundles,
    skills,
  };
}

function parseArgs(argv) {
  const out = { repo: '', out: 'data/aas-catalog.json' };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--repo' && i + 1 < argv.length) { out.repo = argv[i + 1]; i += 1; }
    else if (arg === '--out' && i + 1 < argv.length) { out.out = argv[i + 1]; i += 1; }
    else if (arg === '--help' || arg === '-h') { out.help = true; }
    else throw new Error(`unknown argument: ${arg}`);
  }
  return out;
}

async function main(argv) {
  const args = parseArgs(argv);
  if (args.help) {
    console.log('Usage: node tools/build-aas-catalog.mjs --repo <AAS checkout> [--out data/aas-catalog.json]');
    return;
  }
  if (!args.repo) throw new Error('missing --repo <AAS checkout>');
  const raw = await buildAasCatalog({ repoDir: args.repo });
  const outAbs = path.resolve(args.out);
  await fsp.mkdir(path.dirname(outAbs), { recursive: true });
  await fsp.writeFile(outAbs, JSON.stringify(raw, null, 2) + '\n', 'utf8');
  console.log(`wrote ${raw.skills.length} skills (${raw.meta.installableCount} installable), ${raw.bundles.length} bundles -> ${outAbs}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error && error.message ? error.message : error);
    process.exitCode = 1;
  });
}
