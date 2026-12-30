/**
 * dsh-skill-market — minimal GitHub REST client (api.github.com only).
 *
 * raw.githubusercontent.com is not reachable from some networks (including the
 * machine this plugin was built on), while api.github.com is. So SKILL.md and
 * its sibling files are fetched as base64 through the Contents API.
 */
import { MarketError } from './core.js';

const API_BASE = 'https://api.github.com';
const REQUEST_TIMEOUT_MS = 20000;
const USER_AGENT = 'dsh-skill-market/1.0';

export class GitHubClient {
  constructor(options = {}) {
    this.fetchImpl = options.fetchImpl || fetch;
    this.apiBase = options.apiBase || API_BASE;
    this.token = options.token || process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';
  }

  async request(urlPath) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    let res;
    try {
      const headers = { 'User-Agent': USER_AGENT, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
      if (this.token) headers.Authorization = `Bearer ${this.token}`;
      res = await this.fetchImpl(this.apiBase + urlPath, { headers, signal: controller.signal });
    } catch (error) {
      const aborted = error && (error.name === 'AbortError' || error.name === 'TimeoutError');
      throw new MarketError('github-network', aborted ? '连接 GitHub 超时了' : '连不上 GitHub', {
        status: 502,
        next: '检查网络后再试一次。',
        detail: String((error && error.message) || error),
      });
    } finally {
      clearTimeout(timer);
    }
    const remaining = res.headers && typeof res.headers.get === 'function' ? res.headers.get('x-ratelimit-remaining') : null;
    let text = '';
    try { text = await res.text(); } catch { /* body read failure is handled below */ }
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = null; }
    if (res.ok) return json;

    const apiMessage = json && typeof json.message === 'string' ? json.message : '';
    if ((res.status === 403 || res.status === 429) && (remaining === '0' || /rate limit/i.test(apiMessage))) {
      throw new MarketError('rate-limited', 'GitHub 的匿名下载次数用完了（每小时 60 次）', {
        status: 429,
        next: '等一会儿再试；或者设置 GITHUB_TOKEN 环境变量后重启 DSH，额度会更高。',
        detail: apiMessage.slice(0, 200),
      });
    }
    if (res.status === 404 || res.status === 409) {
      throw new MarketError('not-found', 'GitHub 上找不到对应的文件', {
        status: 404,
        next: '源仓库可能改了名、换了分支或删了文件。打开原文确认，或复制原站安装命令用 skills.sh 安装。',
        detail: apiMessage.slice(0, 200),
      });
    }
    throw new MarketError('github-error', `GitHub 返回了 ${res.status}`, {
      status: 502,
      next: '稍后再试一次。',
      detail: apiMessage.slice(0, 200),
    });
  }

  /** Fetch one UTF-8 text file via the Contents API. */
  async getTextFile(repo, filePath, branch, maxBytes) {
    const encodedPath = String(filePath).split('/').map(encodeURIComponent).join('/');
    const json = await this.request(`/repos/${repo}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`);
    if (!json || typeof json !== 'object' || Array.isArray(json)) {
      throw new MarketError('not-found', 'GitHub 返回的内容不是一个文件', { status: 404, next: '打开原文确认这个条目的来源。' });
    }
    if (json.type && json.type !== 'file') {
      throw new MarketError('not-found', '这个路径在 GitHub 上不是文件', { status: 404, next: '打开原文确认这个条目的来源。' });
    }
    if (typeof json.size === 'number' && maxBytes && json.size > maxBytes) {
      throw new MarketError('too-big', `文件太大了（${Math.round(json.size / 1024)} KB）`, { status: 422, next: '打开原文查看。' });
    }
    if (typeof json.content !== 'string' || json.content === '') {
      throw new MarketError('too-big', 'GitHub 没有返回文件内容（文件可能超过 1 MB）', { status: 422, next: '打开原文查看。' });
    }
    const text = Buffer.from(json.content.replace(/\s+/g, ''), 'base64').toString('utf8');
    return { text, sha: typeof json.sha === 'string' ? json.sha : '', size: typeof json.size === 'number' ? json.size : Buffer.byteLength(text, 'utf8') };
  }

  /** Full recursive tree (blobs only) for a branch; falls back to resolving the branch ref. */
  async getTree(repo, branch) {
    const parseTree = (json) => {
      if (!json || !Array.isArray(json.tree)) {
        throw new MarketError('github-error', 'GitHub 返回的目录列表格式不对', { status: 502, next: '稍后再试一次。' });
      }
      const blobs = json.tree
        .filter((item) => item && item.type === 'blob' && typeof item.path === 'string')
        .map((item) => ({ path: item.path, size: typeof item.size === 'number' ? item.size : null, sha: typeof item.sha === 'string' ? item.sha : '' }));
      return { truncated: json.truncated === true, blobs };
    };
    try {
      const json = await this.request(`/repos/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`);
      return parseTree(json);
    } catch (error) {
      if (!(error instanceof MarketError) || error.code !== 'not-found') throw error;
    }
    // Branch names that contain slashes (e.g. codex/qiaomu-english-learn) need ref resolution first.
    const refPath = String(branch).split('/').map(encodeURIComponent).join('/');
    const ref = await this.request(`/repos/${repo}/git/ref/heads/${refPath}`);
    const commitSha = ref && ref.object && typeof ref.object.sha === 'string' ? ref.object.sha : '';
    if (!commitSha) {
      throw new MarketError('not-found', '找不到这个仓库分支', { status: 404, next: '打开原文确认；或复制原站安装命令用 skills.sh 安装。' });
    }
    const json = await this.request(`/repos/${repo}/git/trees/${commitSha}?recursive=1`);
    return parseTree(json);
  }
}
