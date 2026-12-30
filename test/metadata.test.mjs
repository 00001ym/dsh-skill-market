import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(path.join(root, file), 'utf8');

const zh = JSON.parse(read('locale/zh.json'));
const en = JSON.parse(read('locale/en.json'));
const pkg = JSON.parse(read('package.json'));

test('plugin-page intro is concise and explains the 0–5 permission-impact levels', () => {
  assert.equal(zh.meta.title, 'skill市场');
  assert.ok(zh.meta.description.length <= 100, `zh intro is concise (got ${zh.meta.description.length} chars)`);
  assert.match(zh.meta.description, /0–5 级权限影响/);
  assert.match(zh.meta.description, /不代表安全判定/);
  assert.doesNotMatch(zh.meta.description, /风险等级/);
  assert.equal(pkg.description, `skill市场：${zh.meta.description}`);

  assert.ok(en.meta.description.length <= 300, `en intro is concise (got ${en.meta.description.length} chars)`);
  assert.match(en.meta.description, /0–5/);
  assert.match(en.meta.description, /permission-impact/i);
  assert.match(en.meta.description, /not a security verdict/i);

  assert.equal(zh.meta.detail, 'docs/DETAIL.md');
  assert.equal(en.meta.detail, zh.meta.detail);
  assert.doesNotMatch(zh.meta.description, /乔木 Skill 推荐网|Anthropic Skills|详细用法见插件详情/);
  assert.doesNotMatch(en.meta.description, /Qiaomu|Anthropic Skills|See the plugin details/);
});

test('plugin detail and README explain permission impact and scope with the same static-reference caveat', () => {
  for (const file of ['docs/DETAIL.md', 'README.md']) {
    const text = read(file);
    assert.match(text, /0–5 级权限影响/);
    assert.match(text, /静态参考/);
    assert.match(text, /不代表安全判定/);
    assert.match(text, /权限范围/);
    assert.doesNotMatch(text, /对所打包成插件前的skill所提示的|‘风险等级’代表|风险等级只作?徽标提示|风险徽标仅供参考/, `${file} has no stale risk-level wording`);
  }
});

test('public documents are product-facing and contain no local filesystem paths', () => {
  assert.deepEqual(readdirSync(path.join(root, 'docs')), ['DETAIL.md'], 'the public docs folder contains only the plugin guide');

  for (const file of ['README.md', 'docs/DETAIL.md', 'CHANGELOG.md', 'LICENSE']) {
    assert.equal(existsSync(path.join(root, file)), true, `${file} exists`);
    const text = read(file);
    assert.doesNotMatch(text, /(?:^|[\s(`])[A-Za-z]:\\/, `${file} does not expose a Windows filesystem path`);
    assert.doesNotMatch(text, /(?:^|[\s(`])\/(?:Users|home)\/[^/\s]+\//, `${file} does not expose a user filesystem path`);
  }

  const readme = read('README.md');
  assert.match(readme, /github:00001ym\/dsh-skill-market/, 'README gives the public Git install spec');
  assert.match(readme, /\[[^\]]+\]\(CHANGELOG\.md\)/, 'README links the changelog');
  assert.match(readme, /\[[^\]]+\]\(LICENSE\)/, 'README links the licence');
  assert.match(readme, /## 更新日志/);
  assert.match(readme, /1\.3\.5/);
  assert.match(read('docs/DETAIL.md'), /当前版本 \*\*1\.3\.5\*\*/);
  assert.match(readme, /A 源暂时无法访问/);
  assert.match(read('docs/DETAIL.md'), /A 源暂时无法访问/);
});

test('release metadata points at the public repository and includes the changelog and licence', () => {
  assert.equal(pkg.version, '1.3.5');
  assert.equal(pkg.license, 'MIT');
  assert.equal(pkg.repository?.url, 'git+https://github.com/00001ym/dsh-skill-market.git');
  assert.equal(pkg.homepage, 'https://github.com/00001ym/dsh-skill-market#readme');
  assert.equal(pkg.bugs?.url, 'https://github.com/00001ym/dsh-skill-market/issues');
  assert.ok(pkg.files.includes('CHANGELOG.md'));
  assert.ok(pkg.files.includes('LICENSE'));
  const changelog = read('CHANGELOG.md');
  assert.match(changelog, /^# 更新日志/m);
  assert.match(changelog, /^## 1\.3\.5\s*$/m);
  assert.match(changelog, /^## 1\.3\.4\s*$/m);
  assert.match(changelog, /^## 1\.3\.3\s*$/m);
  assert.match(changelog, /权限提醒/);
  assert.match(changelog, /权限影响/);
  assert.match(changelog, /中文简介/);
  assert.match(changelog, /默认打包目录/);
  assert.match(changelog, /缓存提示/);
  assert.match(changelog, /刷新重试/);
  assert.match(read('LICENSE'), /^MIT License\n/);
});
