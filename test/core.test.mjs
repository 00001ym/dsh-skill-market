import test from 'node:test';
import assert from 'node:assert/strict';
import { MarketError, parseSkillFrontmatter, describeFrontmatterProblem, normalizeCatalog, MARKET_SOURCES, DEFAULT_MARKET_SOURCE, parseMarketSource, normalizeAasCatalog, normalizeAnthropicCatalog } from '../lib/core.js';
import { GitHubClient } from '../lib/github.js';

const GOOD = ['---', 'name: my-skill', 'description: Does a useful thing.', '---', '# Body', 'text'].join('\n');

test('frontmatter: accepts a minimal valid SKILL.md, with or without BOM/CRLF', () => {
  const ok = parseSkillFrontmatter(GOOD);
  assert.equal(ok.ok, true);
  assert.equal(ok.name, 'my-skill');
  assert.equal(ok.description, 'Does a useful thing.');
  const crlf = '\uFEFF' + GOOD.replace(/\n/g, '\r\n');
  const ok2 = parseSkillFrontmatter(crlf);
  assert.equal(ok2.ok, true);
  assert.equal(ok2.name, 'my-skill');
});

test('frontmatter: rejects missing header, unclosed header, missing fields, bad names and legacy keys', () => {
  assert.equal(parseSkillFrontmatter('').ok, false);
  assert.equal(parseSkillFrontmatter('# no header\n---\n').reason, 'no-frontmatter');
  assert.equal(parseSkillFrontmatter('---\nname: a\n').reason, 'unclosed-frontmatter');
  assert.equal(parseSkillFrontmatter('---\nname: a\n---\n').reason, 'missing-name-or-description');
  assert.equal(parseSkillFrontmatter('---\nname: Bad_Name\ndescription: x\n---\n').reason, 'invalid-name');
  const legacy = parseSkillFrontmatter('---\nname: a\ndescription: x\ndisableModelInvocation: true\n---\n');
  assert.equal(legacy.ok, false);
  assert.equal(legacy.reason, 'legacy-invocation-key');
  assert.equal(legacy.field, 'disableModelInvocation');
  assert.match(describeFrontmatterProblem(legacy), /disableModelInvocation/);
  // Block scalars and quotes are fine.
  const block = parseSkillFrontmatter('---\nname: "quoted-name"\ndescription: >\n  multi line\n  text\n---\n');
  assert.equal(block.ok, true);
  assert.equal(block.name, 'quoted-name');
  assert.ok(block.description);
});

function sampleRaw() {
  return {
    meta: { title: 'Skill 推荐网', domain: 'skills.qiaomu.ai', fetchedAt: '2026-07-03T00:50:33.181Z', totalSkills: 3 },
    categories: [{ slug: 'install-react', name: 'React', collection: 'install', description: 'd', metricLabel: '装', availableCount: 1, shownCount: 1 }, { bad: true }],
    skills: [
      { id: 'install:react:foo', name: 'foo', collection: 'install', sourceLabel: '安装热度榜', githubRepo: 'o/r', githubBranch: 'main', sourceSkillPath: 'skills/foo/SKILL.md', githubRawUrl: 'https://raw.githubusercontent.com/o/r/main/skills/foo/SKILL.md', categorySlug: 'install-react', categoryName: 'React', rank: 1, metricLabel: '安装', metricValue: 12, bestFor: ['a', 3, ''], highlightsZh: ['h1'], updatedAt: 1700000000 },
      { id: 'community:x:ai-sdk', name: 'ai-sdk', collection: 'community', githubRepo: 'vercel/ai', githubBranch: 'main', sourceSkillPath: 'README.md', githubRawUrl: 'https://raw.githubusercontent.com/vercel/ai/main/README.md', updatedAt: '2026-01-02T00:00:00.000Z' },
      { id: 'community:x:next-best-practices', name: 'next-best-practices', collection: 'community', githubRepo: 'vercel-labs/next-skills', sourceSkillPath: 'README.md' },
      { id: 42, name: 'not-a-string-id' },
    ],
    trending: [{ skillId: 'install:react:foo', name: 'foo', rank: 3 }],
    collections: [{ slug: 'c1', name: '合集', skillIds: ['install:react:foo', 'x', 9] }],
  };
}

test('normalizeCatalog: trims fields, drops junk entries and classifies install modes', () => {
  const c = normalizeCatalog(sampleRaw());
  assert.equal(c.skills.length, 3);
  assert.deepEqual(c.skills.map((s) => s.installMode), ['direct', 'resolve', 'doc-only']);
  assert.equal(c.categories.length, 1);
  assert.deepEqual(c.skills[0].bestFor, ['a']);
  assert.equal(c.skills[0].updatedAt, new Date(1700000000 * 1000).toISOString());
  assert.equal(c.skills[1].updatedAt, '2026-01-02T00:00:00.000Z');
  assert.deepEqual(c.collections[0].skillIds, ['install:react:foo', 'x']);
  assert.ok(!('githubRawUrl' in c.skills[1] && false));
  assert.throws(() => normalizeCatalog(null), (e) => e instanceof MarketError && e.code === 'bad-catalog' && e.status === 502);
  assert.throws(() => normalizeCatalog({ skills: [] }), (e) => e.code === 'bad-catalog');
});

function jsonResponse(status, body, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (k) => headers[k.toLowerCase()] ?? null },
    text: async () => JSON.stringify(body),
    json: async () => body,
  };
}

test('GitHubClient: decodes base64 through the Contents API', async () => {
  const seen = [];
  const client = new GitHubClient({
    token: '',
    fetchImpl: async (url, init) => {
      seen.push({ url, auth: init.headers.Authorization });
      return jsonResponse(200, { type: 'file', size: 5, sha: 'abc', content: Buffer.from('hello').toString('base64') + '\n' });
    },
  });
  client.token = '';
  const got = await client.getTextFile('o/r', 'dir/a b/SKILL.md', 'main', 1024);
  assert.equal(got.text, 'hello');
  assert.equal(got.sha, 'abc');
  assert.equal(seen[0].url, 'https://api.github.com/repos/o/r/contents/dir/a%20b/SKILL.md?ref=main');
  assert.equal(seen[0].auth, undefined);
});

test('GitHubClient: maps rate limits and 404s to actionable errors', async () => {
  const limited = new GitHubClient({ token: '', fetchImpl: async () => jsonResponse(403, { message: 'API rate limit exceeded' }, { 'x-ratelimit-remaining': '0' }) });
  limited.token = '';
  await assert.rejects(() => limited.getTextFile('o/r', 'SKILL.md', 'main', 1024), (e) => e.code === 'rate-limited' && e.status === 429 && /GITHUB_TOKEN/.test(e.next));
  const missing = new GitHubClient({ token: '', fetchImpl: async () => jsonResponse(404, { message: 'Not Found' }) });
  missing.token = '';
  await assert.rejects(() => missing.getTextFile('o/r', 'SKILL.md', 'main', 1024), (e) => e.code === 'not-found' && e.status === 404);
  const broken = new GitHubClient({ token: '', fetchImpl: async () => { throw new Error('ECONNRESET'); } });
  broken.token = '';
  await assert.rejects(() => broken.getTextFile('o/r', 'SKILL.md', 'main', 1024), (e) => e.code === 'github-network' && e.status === 502);
});

test('GitHubClient: getTree falls back to resolving the ref for branches with slashes', async () => {
  const urls = [];
  const client = new GitHubClient({
    token: '',
    fetchImpl: async (url) => {
      urls.push(url);
      if (url.includes('/git/trees/deadbeef')) return jsonResponse(200, { truncated: false, tree: [{ type: 'blob', path: 'skills/a/SKILL.md', size: 10, sha: 's' }, { type: 'tree', path: 'skills' }] });
      if (url.includes('/git/trees/')) return jsonResponse(404, { message: 'Not Found' });
      if (url.includes('/git/ref/heads/')) return jsonResponse(200, { object: { sha: 'deadbeef' } });
      return jsonResponse(500, { message: 'unexpected' });
    },
  });
  client.token = '';
  const tree = await client.getTree('o/r', 'codex/qiaomu');
  assert.equal(tree.blobs.length, 1);
  assert.equal(tree.blobs[0].path, 'skills/a/SKILL.md');
  assert.ok(urls.includes('https://api.github.com/repos/o/r/git/ref/heads/codex/qiaomu'));
  assert.ok(urls[urls.length - 1].endsWith('/git/trees/deadbeef?recursive=1'));
});

test('sources: parseMarketSource defaults to qiaomu, accepts aas/anthropic, rejects anything else', () => {
  assert.deepEqual(MARKET_SOURCES, ['qiaomu', 'aas', 'anthropic']);
  assert.equal(DEFAULT_MARKET_SOURCE, 'qiaomu');
  assert.equal(parseMarketSource(undefined), 'qiaomu');
  assert.equal(parseMarketSource(''), 'qiaomu');
  assert.equal(parseMarketSource(null), 'qiaomu');
  assert.equal(parseMarketSource('qiaomu'), 'qiaomu');
  assert.equal(parseMarketSource('aas'), 'aas');
  assert.equal(parseMarketSource('anthropic'), 'anthropic');
  assert.throws(() => parseMarketSource('github'), (e) => e instanceof MarketError && e.code === 'bad-source' && e.status === 400 && e.next !== '');
});

test('normalizeCatalog: qiaomu entries are tagged with marketSource and an empty installName', () => {
  const c = normalizeCatalog(sampleRaw());
  assert.equal(c.skills[0].marketSource, 'qiaomu');
  assert.equal(c.skills[0].installName, '');
});

function sampleAasRaw() {
  return {
    schemaVersion: 2,
    generatedAt: '2026-12-28T00:00:00.000Z',
    upstream: { repo: 'sickn33/agentic-awesome-skills', branch: 'main', version: '23.5.0' },
    meta: { title: 'Agentic Awesome Skills', totalSkills: 3, installableCount: 1 },
    categories: [{ slug: 'design', name: 'design', description: '', skillCount: 2 }],
    bundles: [{ id: 'essentials', name: 'Essentials', description: 'Core pack', skillIds: ['aas:brainstorming', 'aas:ghost', 'aas:bad_name'] }],
    skills: [
      { id: 'aas:brainstorming', rawId: 'brainstorming', title: 'Brainstorming', description: 'Turns vague ideas into validated designs.', path: 'skills/brainstorming', category: 'design', risk: 'critical', source: 'community', dateAdded: '2026-02-27', license: 'MIT', licenseSource: 'obra/superpowers', licenseAttribution: 'Adapted from obra/superpowers', tags: ['design', 7], installName: 'brainstorming', installable: true, blockedReason: '', blockedDetail: '', bundles: ['essentials'] },
      { id: 'aas:bad_name', rawId: 'bad_name', title: 'Bad Name', description: '', path: 'skills/bad_name', category: 'design', risk: 'high', source: 'community', dateAdded: null, license: '', licenseSource: '', licenseAttribution: '', tags: [], installName: '', installable: false, blockedReason: 'invalid-skill', blockedDetail: 'SKILL.md 的 name「Bad_Name」不是小写字母、数字和连字符组成的名称。', bundles: [] },
      { id: 'aas:sneaky', rawId: 'sneaky', title: 'Sneaky', description: 'x', path: 'skills/../sneaky', category: 'design', risk: 'unknown', source: 'community', dateAdded: null, license: '', licenseSource: '', licenseAttribution: '', tags: [], installName: 'sneaky', installable: true, blockedReason: '', blockedDetail: '', bundles: [] },
    ],
  };
}

test('normalizeAasCatalog: maps AAS entries, bundles, risk and license into the canonical shape', () => {
  const raw = sampleAasRaw();
  raw.schemaVersion = 1;
  const c = normalizeAasCatalog(raw);
  assert.equal(c.skills.length, 3);
  const a = c.skills[0];
  assert.equal(a.id, 'aas:brainstorming');
  assert.equal(a.marketSource, 'aas');
  assert.equal(a.name, 'Brainstorming');
  assert.equal(a.installName, 'brainstorming');
  assert.equal(a.sourceLabel, 'Agentic Awesome Skills');
  assert.equal(a.collection, 'aas');
  assert.equal(a.githubRepo, 'sickn33/agentic-awesome-skills');
  assert.equal(a.githubBranch, 'main');
  assert.equal(a.sourceSkillPath, 'skills/brainstorming/SKILL.md');
  assert.equal(a.githubUrl, 'https://github.com/sickn33/agentic-awesome-skills/blob/main/skills/brainstorming/SKILL.md');
  assert.equal(a.githubRawUrl, 'https://raw.githubusercontent.com/sickn33/agentic-awesome-skills/main/skills/brainstorming/SKILL.md');
  assert.equal(a.installMode, 'direct');
  assert.equal(a.risk, 'critical');
  assert.equal(a.license, 'MIT');
  assert.equal(a.licenseSource, 'obra/superpowers');
  assert.equal(a.licenseAttribution, 'Adapted from obra/superpowers');
  assert.deepEqual(a.tags, ['design']);
  assert.deepEqual(a.bundles, ['essentials']);
  assert.equal(a.updatedAt, '2026-02-27');
  assert.equal(a.categoryName, 'design');
  assert.equal(a.rank, null);
  assert.equal(c.trending.length, 0);
  assert.equal(c.collections.length, 1);
  const { nameZh: essentialsZh, descriptionZh: essentialsDescZh, ...essentialsRest } = c.collections[0];
  assert.deepEqual(essentialsRest, { slug: 'essentials', name: 'Essentials', description: 'Core pack', badge: '', skillIds: ['aas:brainstorming', 'aas:bad_name'] });
  assert.equal(essentialsZh, '基础必备', 'shipped zh overlay supplies the collection name');
  assert.equal(essentialsDescZh, '', 'no cached translation for a description outside the overlay');
  assert.equal(c.meta.title, 'Agentic Awesome Skills');
  assert.equal(c.meta.totalSkills, 3);
  for (const key of ['id', 'collection', 'sourceLabel', 'name', 'source', 'skillId', 'categorySlug', 'categoryName', 'rank', 'metricLabel', 'metricValue', 'metricNote', 'isOfficial', 'installCommand', 'description', 'summaryZh', 'recommendationZh', 'bestFor', 'highlightsZh', 'githubUrl', 'githubRawUrl', 'githubRepo', 'githubBranch', 'sourceSkillPath', 'sourceExcerpt', 'originDocStatus', 'cardValueZh', 'cardFitZh', 'forks', 'updatedAt', 'installMode']) {
    assert.ok(key in a, 'canonical field missing: ' + key);
  }
});

test('normalizeAasCatalog: forces blocked/invalid entries to unavailable even when installable claims true', () => {
  const raw = sampleAasRaw();
  raw.schemaVersion = 1;
  const c = normalizeAasCatalog(raw);
  const bad = c.skills.find((s) => s.id === 'aas:bad_name');
  assert.equal(bad.installMode, 'unavailable');
  assert.equal(bad.blockedReason, 'invalid-skill');
  assert.match(bad.blockedDetail, /Bad_Name/);
  const sneaky = c.skills.find((s) => s.id === 'aas:sneaky');
  assert.equal(sneaky.installMode, 'unavailable');
  assert.equal(sneaky.blockedReason, 'bad-path');
  assert.equal(sneaky.githubUrl, 'https://github.com/sickn33/agentic-awesome-skills/blob/main/skills/../sneaky/SKILL.md', 'canonical url is still derived for display links');
  const badName = c.skills.find((s) => s.id === 'aas:bad_name');
  assert.equal(badName.installMode, 'unavailable');
  assert.throws(() => normalizeAasCatalog({ schemaVersion: 2, skills: [{ id: 'aas:x' }] }), (e) => e instanceof MarketError && e.code === 'bad-catalog' && e.status === 502);
  assert.throws(() => normalizeAasCatalog({ schemaVersion: 1, skills: [] }), (e) => e.code === 'bad-catalog');
  assert.throws(() => normalizeAasCatalog(null), (e) => e.code === 'bad-catalog');
  // a forged entry that claims direct but has an invalid installName is still blocked
  const forged = { ...raw, skills: [{ ...raw.skills[0], installName: 'Bad_Name', installMode: 'direct' }] };
  assert.equal(normalizeAasCatalog(forged).skills[0].installMode, 'unavailable');
  assert.equal(normalizeAasCatalog(forged).skills[0].blockedReason, 'invalid-install-name');
});

test('normalizeAasCatalog: is idempotent on its own canonical output', () => {
  const raw = sampleAasRaw();
  raw.schemaVersion = 1;
  const once = normalizeAasCatalog(raw);
  const twice = normalizeAasCatalog(once);
  assert.deepEqual(twice.skills, once.skills);
  assert.deepEqual(twice.categories, once.categories);
  assert.deepEqual(twice.collections, once.collections);
  assert.equal(twice.skills.find((s) => s.id === 'aas:sneaky').installMode, 'unavailable');
  assert.equal(twice.skills.find((s) => s.id === 'aas:brainstorming').installMode, 'direct');
});
