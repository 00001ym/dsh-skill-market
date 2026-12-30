#!/usr/bin/env node
/**
 * Build the Anthropic Skills (C source) catalog and its complete local snapshot.
 *
 * Usage:
 *   node tools/build-anthropic-catalog.mjs [--upstream <expanded skills-main dir>]
 *
 * The default upstream dir is _upstream/skills-main (not shipped in the package).
 * The generated data/anthropic-skills/** files ARE shipped:
 *   data/anthropic-catalog.json
 *   data/anthropic-skills/<slug>/...
 *
 * Adaptation outline:
 *  - keep full original skill directories (including font/PDF/tar.gz assets);
 *  - trim skill descriptions to fit DSH's 500-char catalog limit;
 *  - add a DSH runtime note and patch host-tool instructions (WebFetch, AskUserQuestion...);
 *  - replace web-artifacts-builder's bash/claude.ai workflow with tested Node scripts;
 *  - exclude doc-coauthoring (no explicit license) from the snapshot and mark it view-only.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const args = process.argv.slice(2);
const upstreamArg = args.includes('--upstream') ? args[args.indexOf('--upstream') + 1] : '';
const upstreamRoot = path.resolve(upstreamArg || path.join(root, '_upstream', 'skills-main'));
const upstreamSkills = path.join(upstreamRoot, 'skills');
const dataRoot = path.join(root, 'data');
const snapshotRoot = path.join(dataRoot, 'anthropic-skills');
const outCatalog = path.join(dataRoot, 'anthropic-catalog.json');
const adaptDir = path.join(here, 'anthropic-adapt');
if (!fs.existsSync(upstreamSkills)) {
  console.error(`Upstream skills dir not found: ${upstreamSkills}\nPass --upstream <dir> (expanded codeload zip).`);
  process.exit(1);
}

const ARCHIVE_SHA256 = 'E060443418B3BC570C08006C82D36843149CBB46EA6A0CED7AA8A6E41CB549A8';
const ARCHIVE_BYTES = 4744453;
const UPSTREAM_COMMIT = '719bc4d770751e89b8937629f83a2f87bcdef070';
const UPSTREAM_COMMIT_DATE = '2026-12-22T19:49:57Z';
const UPSTREAM_REPO = 'anthropics/skills';
const UPSTREAM_VERSION = '1.0.0';

const DSH_NOTE = [
  '> **DSH runtime note.** This skill comes from Anthropic\'s public skills repository and is redistributed with DSH-specific edits.',
  '> DSH tool names are lowercase: `read`, `write`, `edit`, `glob`, `grep`, `pwsh`, `web_fetch`, `web_search`, `subagent`.',
  '> Map Claude tool names in this document to the matching DSH tools. For a fresh-context delegation use `subagent`, not `subagent_fork`.',
  '> Ask the user in plain text instead of `AskUserQuestion`. Paths such as `/mnt/skills/<skill>` mean this skill\'s folder;',
  '> map `/mnt/user-data/...`, `/mnt/session/...` and other sandbox examples to the active workspace.',
  '> Check that optional Python/Node packages are available before using a script; install only what the task needs.',
  '> Never claim a script or test ran if it was not actually run.',
].join('\n');

const CATEGORIES = [
  { slug: 'documents', name: 'Documents & Office', nameZh: '文档与办公', description: 'Word, Excel, PowerPoint and PDF workflows.', descriptionZh: 'Word、Excel、PowerPoint 与 PDF 的读取、生成和编辑。' },
  { slug: 'design', name: 'Design & Frontend', nameZh: '设计与前端', description: 'Visual design, frontend interfaces, themes and generative art.', descriptionZh: '视觉设计、前端界面、主题配色与生成艺术。' },
  { slug: 'writing', name: 'Writing & Communication', nameZh: '写作与沟通', description: 'Internal communications and collaborative document writing.', descriptionZh: '内部沟通与文档协作写作。' },
  { slug: 'engineering', name: 'Engineering & Automation', nameZh: '开发与自动化', description: 'API reference, MCP servers, skill authoring and web testing.', descriptionZh: 'API 参考、MCP 服务器、Skill 制作与 Web 测试。' },
  { slug: 'guidance', name: 'Learning & Reasoning', nameZh: '学习与思辨', description: 'Learning paths and optional follow-up review prompts.', descriptionZh: '学习路径与可选的思辨回看提示。' },
];

const COLLECTIONS = [
  {
    slug: 'document-skills', name: 'Document Skills', nameZh: '文档处理套件',
    description: 'Collection of document processing suite including Excel, Word, PowerPoint, and PDF capabilities.',
    descriptionZh: '处理 Excel、Word、PowerPoint 与 PDF 的文档技能合集。',
    slugs: ['xlsx', 'docx', 'pptx', 'pdf'],
  },
  {
    slug: 'example-skills', name: 'Example Skills', nameZh: '示例技能合集',
    description: 'Anthropic example skills demonstrating skill creation, MCP building, visual design, algorithmic art, internal communications, web testing and more.',
    descriptionZh: 'Anthropic 的示例技能：Skill 制作、MCP 构建、视觉设计、生成艺术、内部沟通、Web 测试等。',
    slugs: ['algorithmic-art', 'brand-guidelines', 'canvas-design', 'doc-coauthoring', 'frontend-design', 'internal-comms', 'mcp-builder', 'skill-creator', 'slack-gif-creator', 'theme-factory', 'web-artifacts-builder', 'webapp-testing'],
  },
  {
    slug: 'claude-api', name: 'Claude API', nameZh: 'Claude API 开发',
    description: 'Claude API and SDK documentation skill for building LLM-powered applications.',
    descriptionZh: '面向 LLM 应用开发的 Claude API 与 SDK 文档技能。',
    slugs: ['claude-api'],
  },
  {
    slug: 'academy-guide', name: 'Claude Academy Guide', nameZh: 'Claude Academy 指南',
    description: 'Recommends relevant Claude Academy courses, tutorials, and use cases when users ask how to use Claude.',
    descriptionZh: '为想学习 Claude 的用户推荐 Claude Academy 课程、教程与使用场景。',
    slugs: ['academy-guide'],
  },
  {
    slug: 'discernment-nudge', name: 'Discernment Nudge', nameZh: '思辨回看',
    description: 'Appends two or three short follow-up questions after a substantive answer to help users check key facts, probe the reasoning, and notice missing context.',
    descriptionZh: '在重要回答后追加 2–3 个简短追问，帮助用户核对事实、检验推理并发现缺失背景。',
    slugs: ['discernment-nudge'],
  },
];

/** Per-skill presentation and compatibility metadata. Descriptions are kept under DSH's 500-char cap. */
const SKILLS = {
  'academy-guide': {
    title: 'Claude Academy learning guide', titleZh: 'Claude Academy 学习指南', category: 'guidance', compat: 'ready', risk: 'low',
    description: 'Use when the user is learning how to use Claude or a Claude product (not for mid-task help) and asks for courses, tutorials, onboarding, training material or a learning path. Strongly matches Claude Academy (academy.claude.com) resources; never invent Academy content.',
    descriptionZh: '当用户想系统学习 Claude 或 Claude 产品时，匹配 Claude Academy 的课程、教程与学习路径。', tags: ['learning', 'claude', 'academy'],
    requirements: [], note: '说明文档已完整适配；无需额外运行时依赖。回答课程信息时仍应遵守技能要求：没有可靠来源就不要编造 Academy 内容。',
  },
  'algorithmic-art': {
    title: 'Algorithmic art with p5.js', titleZh: '算法艺术（p5.js）', category: 'design', compat: 'ready', risk: 'low',
    description: 'Creating algorithmic art using p5.js with seeded randomness and interactive parameter exploration. Use when users request art created with code, generative art, flow fields, or particle systems. Create original algorithmic art rather than copying existing artists\' work to avoid copyright violations.',
    descriptionZh: '用 p5.js 和可复现的随机种子创作生成艺术，并生成可交互的参数探索页面。适合流场、粒子系统等算法艺术创作。', tags: ['art', 'p5.js', 'generative'],
    requirements: ['浏览器（模板从 CDN 加载 p5.js）'], note: '说明与模板已适配；在浏览器中打开生成的 HTML。离线使用请先下载 p5.js 并改为本地引用。',
    extra: '> **DSH compatibility extra.** The generated viewer loads p5.js from a CDN in the browser. If the user needs offline use, vendor `p5.min.js` into the output folder and update the script source; do not assume the CDN is reachable.',
  },
  'brand-guidelines': {
    title: 'Anthropic brand guidelines', titleZh: 'Anthropic 品牌规范', category: 'design', compat: 'ready', risk: 'low',
    description: 'Provides Anthropic\'s official brand colors and typography for projects that need to reflect Anthropic\'s visual identity. Use when the user asks for Anthropic\'s brand guidelines, brand colors, typography, or wants brand styling applied to a design or artifact.',
    descriptionZh: '为需要体现 Anthropic 品牌气质的页面、演示或方案提供配色、字体与版式规范。', tags: ['brand', 'design', 'anthropic'],
    requirements: [], note: '纯说明型技能，已完整适配；无需额外运行时依赖。',
  },
  'canvas-design': {
    title: 'Canvas & poster design', titleZh: '画布与海报设计', category: 'design', compat: 'ready', risk: 'low',
    description: 'Create original visual designs such as posters, art, and canvas pieces in .png and .pdf formats using a design philosophy. Use when the user asks for a visual design, poster, graphic, or canvas-based artwork. Includes bundled open-source fonts.',
    descriptionZh: '制作海报、封面、画布等视觉设计，随附开源字体并生成可交付的设计与 PDF。', tags: ['design', 'poster', 'fonts'],
    requirements: [], note: '说明与字体资源已完整本地化；无必须额外安装的依赖。生成 PDF/PNG 时若用到脚本依赖，请先检查当前运行时。',
  },
  'claude-api': {
    title: 'Claude API guide', titleZh: 'Claude API 开发指南', category: 'engineering', compat: 'needs-dependencies', risk: 'medium',
    description: 'Reference for the Claude API / Anthropic SDK: models, pricing, streaming, tool use, MCP, agents, prompt caching, token counting and migration. Trigger whenever the prompt names Claude or Anthropic, asks about LLM pricing, model choice, limits or caching, or is LLM-shaped without a named provider. Skip when another provider is explicitly being used.',
    descriptionZh: 'Claude API / Anthropic SDK 参考：模型、价格、流式输出、工具调用、MCP、智能体、缓存与迁移。', tags: ['api', 'anthropic', 'sdk'],
    requirements: ['Python / TypeScript 示例需要安装 anthropic SDK', '部分脚本需 Node.js 18+'], note: '参考文档开箱可用；运行示例需安装 anthropic SDK，并可能需要额外脚本依赖。这里的 Claude / Anthropic 是 API 主题本身。',
    extra: '> **DSH compatibility extra.** This is API reference documentation for Claude/Anthropic; mentions of Claude are product subject matter, not instructions to use Claude-only host tools. In DSH use `web_fetch` to load URLs and ask language questions in plain text.',
  },
  'discernment-nudge': {
    title: 'Discernment nudge', titleZh: '答案思辨回看', category: 'guidance', compat: 'ready', risk: 'low',
    description: 'Optional post-answer review. After a substantive answer, offer two or three short, specific follow-up questions that help the user check key facts, probe assumptions and spot missing context. Use at most once per conversation; skip trivial lookups, pure education, provided-content formatting, code the user says they will run, casual chat, or when review or citations were already requested.',
    descriptionZh: '在重要回答后最多一次地提供 2–3 个有针对性的追问，帮助用户核对事实、假设和遗漏的背景。', tags: ['review', 'reasoning', 'questions'],
    requirements: [], note: '纯指令型技能；已适配，无需额外依赖。',
  },
  'doc-coauthoring': {
    title: 'Document co-authoring', titleZh: '文档协同写作', category: 'writing', compat: 'license-restricted', risk: 'low',
    description: 'Guide users through a structured workflow for co-authoring documentation. Use when the user wants to write documentation, proposals, technical specs, decision docs or similar structured content. The workflow helps transfer context efficiently, refine content through iteration, and verify the document works for readers. Trigger on requests to write docs, proposals, drafts or specs.',
    descriptionZh: '用分阶段协作流程把想法打磨成文档：先对齐背景，再逐节协作、审阅和验证。', tags: ['writing', 'documentation', 'collaboration'],
    requirements: [], note: '上游未提供独立许可证文件，因此仅提供原文查看与跳转，不开放安装或打包。',
  },
  'docx': {
    title: 'Word documents (.docx)', titleZh: 'Word 文档（DOCX）', category: 'documents', compat: 'needs-dependencies', risk: 'medium',
    description: 'Use for creating, reading or editing Word documents (.docx/.dotx), including formatting, tracked changes, comments, headings, tables, TOC, letters and templates. Trigger when a .docx is an input or output, or when the user asks for a Word document. Not for PDFs, spreadsheets, Google Docs or unrelated coding.',
    descriptionZh: '创建、读取和编辑 Word（.docx/.dotx）文档：排版、目录、批注、修订、模板与报告。', tags: ['word', 'docx', 'office'],
    requirements: ['Python: python-docx、lxml、defusedxml', '可选: LibreOffice / pandoc / pdftoppm', 'Node 路径: docx npm 包'], note: '需要 Python 文档库与可选 LibreOffice；Node 路径需要 npm 包 docx。先用现有运行时，缺失时再安装。',
  },
  'frontend-design': {
    title: 'Frontend design', titleZh: '前端界面设计', category: 'design', compat: 'ready', risk: 'low',
    description: 'Create distinctive, production-grade frontend interfaces with high design quality. Use when the user asks to build web components, pages, or applications. Generates creative, polished code that avoids generic AI aesthetics.',
    descriptionZh: '面向网页、组件和界面的前端设计指导，帮助产出有辨识度、可交付的界面实现。', tags: ['frontend', 'design', 'ui'],
    requirements: [], note: '纯设计指导；已适配，无需额外依赖。',
  },
  'internal-comms': {
    title: 'Internal communications', titleZh: '内部沟通写作', category: 'writing', compat: 'ready', risk: 'low',
    description: 'Use whenever asked to write internal communications — status reports, leadership updates, 3P updates, company newsletters, FAQs, incident reports, project updates, or anything else written for an internal audience. Apply Anthropic\'s internal-comms formats and examples.',
    descriptionZh: '撰写内部沟通内容：状态汇报、管理层更新、3P 更新、公司通讯、FAQ、事件复盘与项目进展。', tags: ['writing', 'communications', 'internal'],
    requirements: [], note: '纯写作指导与示例；已适配，无需额外依赖。',
  },
  'mcp-builder': {
    title: 'MCP server builder', titleZh: 'MCP 服务器构建', category: 'engineering', compat: 'needs-dependencies', risk: 'medium',
    description: 'Guide for creating high-quality MCP (Model Context Protocol) servers that enable LLMs to interact with external services through well-designed tools. Use when building MCP servers to integrate external APIs or services, whether in Python (FastMCP) or Node/TypeScript (MCP SDK).',
    descriptionZh: '从零设计和构建高质量的 MCP 服务器，覆盖 Python FastMCP 与 TypeScript SDK、工具设计和评测。', tags: ['mcp', 'api', 'server'],
    requirements: ['Python 3.10+（fastmcp / mcp）或 Node.js 18+（@modelcontextprotocol/sdk）', '网络用于读取 SDK 文档与测试'], note: '构建与测试 MCP 服务器需要相应的 Python 或 Node.js 工具链以及 MCP SDK；文档读取已改为 DSH 的 web_fetch / web_search。',
  },
  'pdf': {
    title: 'PDF processing', titleZh: 'PDF 文档处理', category: 'documents', compat: 'needs-dependencies', risk: 'medium',
    description: 'Comprehensive PDF processing skill. Use for extracting text and tables from PDFs, creating or merging and splitting PDFs, rotating pages, adding watermarks, filling forms, encrypting/decrypting, and converting PDFs to images. Trigger when a PDF file is involved as input or output.',
    descriptionZh: '读取、创建、编辑和处理 PDF 文档，包括表单、表格抽取、合并拆分、批注与转换。', tags: ['pdf', 'forms', 'documents'],
    requirements: ['Python: pypdf、pdfplumber、pdf2image、Pillow', '可选: LibreOffice / Poppler（pdf2image、转换）'], note: '部分脚本需要额外 Python 包；图像转换与 Office 互转依赖 Poppler 或 LibreOffice。先检查当前运行时再执行。',
  },
  'pptx': {
    title: 'PowerPoint presentations (.pptx)', titleZh: 'PowerPoint 演示文稿（PPTX）', category: 'documents', compat: 'needs-dependencies', risk: 'medium',
    description: 'Use whenever a .pptx or .potx file is involved as input or output: create decks, extract or reorganize slides, edit templates and layouts, add speaker notes or comments, or combine and split presentations. Triggers include deck, slides, presentation and slide-content work.',
    descriptionZh: '创建、读取和编辑 PowerPoint 演示文稿，支持版式、模板、备注、批注与内容提取。', tags: ['powerpoint', 'pptx', 'slides', 'office'],
    requirements: ['Node.js: pptxgenjs、react-icons、sharp', 'Python: python-pptx、Pillow、lxml、defusedxml', '可选: LibreOffice / pdftoppm（渲染与缩略图）'], note: '需要 JavaScript 或 Python 的演示文稿依赖；渲染、缩略图与校验需要可选工具 LibreOffice、pdftoppm。',
  },
  'skill-creator': {
    title: 'Skill creator', titleZh: 'Skill 创建与评测', category: 'engineering', compat: 'needs-dependencies', risk: 'medium',
    description: 'Create new skills, modify and improve existing skills, and measure skill performance. Use when users want to create a skill from scratch, edit or optimize an existing skill, run evals to test a skill, benchmark performance with variance analysis, or optimize a skill\'s description for better triggering accuracy.',
    descriptionZh: '创建新技能、改进已有技能，并设计评测、基准测试和触发描述优化流程。', tags: ['skills', 'evaluation', 'meta'],
    requirements: ['Python 3.10+ 与 PyYAML（DSH 运行时常见）', '可选: 浏览器查看 eval-viewer', '描述优化需要外部 claude CLI（默认不可用）'], note: '核心工作流（写 Skill、做评测、用 subagent 跑测试、打包）可用；自动描述优化依赖外部 claude CLI，DSH 默认不提供。',
    extra: '> **DSH compatibility extra.** The core workflow applies in DSH, with these adjustments: (1) run test prompts in fresh-context `subagent` calls; (2) the description-optimization scripts (`run_eval.py`, `run_loop.py`, `improve_description.py`) invoke an external `claude -p` CLI and write into `.claude/commands` — DSH does not ship that CLI, so do not run those scripts unless the user already has a compatible CLI; (3) `total_tokens` and `duration_ms` timing fields may not be reported by DSH subagents — record them only when actually available and never invent values; (4) do not attempt claude.ai/Cowork-specific `/skill-test` commands or placeholders; (5) generate the eval viewer with `--static` and open it locally; (6) deliver packaged `.skill` files with DSH\'s `present` tool. This skill does not install any `.claude` commands by itself.',
  },
  'slack-gif-creator': {
    title: 'Slack GIF creator', titleZh: 'Slack GIF 制作', category: 'design', compat: 'needs-dependencies', risk: 'medium',
    description: 'Toolkit for creating animated GIFs optimized for Slack, with validators for size constraints and modular animation components. Use when users request Slack-specific GIFs, custom emoji, animated messages, or GIF creation with constraints on file size and dimensions.',
    descriptionZh: '用 Python 生成定制 Slack GIF，包含动画构建器、校验工具和使用示例。', tags: ['gif', 'slack', 'animation'],
    requirements: ['Python: Pillow、numpy、imageio'], note: '需要额外安装 Python 的 Pillow、numpy、imageio 等包（DSH 运行时已包含 Pillow 与 numpy，imageio 通常需另装）。',
  },
  'theme-factory': {
    title: 'Theme factory', titleZh: '主题与配色工坊', category: 'design', compat: 'ready', risk: 'low',
    description: 'Toolkit for styling artifacts with a theme. These artifacts can be slides, documents, reports, and HTML landing pages. Helps apply a chosen color and font theme consistently, with ten preset themes and custom theme support.',
    descriptionZh: '从十套预设主题中为幻灯片、文档或网页选择配色与字体体系。', tags: ['theme', 'colors', 'design'],
    requirements: [], note: '主题说明与展示 PDF 已完整本地化；无必须安装的依赖。',
  },
  'web-artifacts-builder': {
    title: 'Web artifacts builder', titleZh: 'Web Artifacts 构建', category: 'design', compat: 'needs-dependencies', risk: 'medium',
    description: 'Build elaborate, multi-component local HTML web apps with React, TypeScript, Vite, Tailwind CSS and shadcn/ui. Use for interactive apps needing state, routing or rich components — not simple single-file HTML/JSX snippets. Includes cross-platform Node scripts to scaffold a project and bundle it into one self-contained HTML file for delivery in DSH.',
    descriptionZh: '用 React、TypeScript、Tailwind 和 shadcn/ui 构建复杂交互式 Web 应用，并打包为单文件 HTML。', tags: ['frontend', 'react', 'shadcn', 'html'],
    requirements: ['Node.js 18+', 'pnpm 10/11（脚本会配置 esbuild 构建许可）', '网络用于下载 npm 依赖'], note: '需要 Node.js 18+、pnpm 与网络连接；已用跨平台 Node 脚本替代上游 bash 脚本，并改用 Vite + html-inline 打包单文件 HTML。',
  },
  'webapp-testing': {
    title: 'Web app testing', titleZh: 'Web 应用测试', category: 'engineering', compat: 'needs-dependencies', risk: 'medium',
    description: 'Toolkit for interacting with and testing local web applications using Playwright. Use when asked to verify frontend functionality, debug UI behavior, capture browser screenshots, inspect browser console logs, or test a local web application before delivery.',
    descriptionZh: '用 Playwright 对本地 Web 应用做端到端测试、截图、调试并检查浏览器日志。', tags: ['testing', 'playwright', 'browser'],
    requirements: ['Python Playwright', 'Chromium 等浏览器（playwright install）'], note: '需要安装 Python Playwright 及浏览器驱动；先在当前运行时检查是否可用。',
  },
  'xlsx': {
    title: 'Excel workbooks (.xlsx)', titleZh: 'Excel 表格（XLSX）', category: 'documents', compat: 'needs-dependencies', risk: 'medium',
    description: 'Use when a spreadsheet is the primary input or output: read, edit or fix .xlsx/.xlsm/.xltx/.csv/.tsv files, add formulas, charts or formatting, create new workbooks, clean tabular data or convert tabular data. Not for Word documents, standalone scripts, databases, or Google Sheets work without a spreadsheet deliverable.',
    descriptionZh: '读取、创建与编辑 Excel 工作簿和 CSV/TSV 表格，支持公式、格式、图表与数据清洗。', tags: ['excel', 'xlsx', 'spreadsheet', 'office'],
    requirements: ['Python: openpyxl、pandas、lxml', '可选: markitdown、LibreOffice（重算与验证）'], note: '需要 openpyxl、pandas 等 Python 包；markitdown、LibreOffice 等可选工具按任务安装。',
  },
};

const ORDER = ['academy-guide', 'algorithmic-art', 'brand-guidelines', 'canvas-design', 'claude-api', 'discernment-nudge', 'doc-coauthoring', 'docx', 'frontend-design', 'internal-comms', 'mcp-builder', 'pdf', 'pptx', 'skill-creator', 'slack-gif-creator', 'theme-factory', 'web-artifacts-builder', 'webapp-testing', 'xlsx'];
const BLOCKED = new Set(['doc-coauthoring']);
for (const slug of Object.keys(SKILLS)) {
  if (!fs.existsSync(path.join(upstreamSkills, slug, 'SKILL.md'))) throw new Error(`Missing upstream skill: ${slug}`);
}

function sha256(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function walk(dir, base = dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, entry.name);
    const rel = path.relative(base, full).split(path.sep).join('/');
    if (entry.isDirectory()) walk(full, base, out);
    else if (entry.isFile()) {
      const buf = fs.readFileSync(full);
      out.push({ rel, bytes: buf.length, sha256: sha256(buf) });
    }
  }
  return out;
}

function splitFrontmatter(text) {
  const normalized = text.replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '');
  if (!normalized.startsWith('---\n')) throw new Error('SKILL.md has no frontmatter');
  const end = normalized.indexOf('\n---\n', 4);
  if (end < 0) throw new Error('SKILL.md has unclosed frontmatter');
  return { fm: normalized.slice(4, end), body: normalized.slice(end + 5) };
}

function originalDescription(fm) {
  const lines = fm.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const m = /^description:\s*(.*)$/.exec(lines[i]);
    if (!m) continue;
    const value = m[1].trim();
    if (value === '|-' || value === '|' || value === '>' || value === '>-') {
      const parts = [];
      for (let j = i + 1; j < lines.length && (/^\s+/.test(lines[j]) || lines[j].trim() === ''); j += 1) {
        if (lines[j].trim() !== '') parts.push(lines[j].trim());
      }
      return parts.join(' ');
    }
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) return value.slice(1, -1);
    return value;
  }
  throw new Error('No description in frontmatter');
}

function mustReplace(text, from, to, label) {
  if (!text.includes(from)) throw new Error(`Patch target not found (${label}): ${from.slice(0, 90)}`);
  return text.split(from).join(to);
}

function insertAfterH1(body, note) {
  const match = /^# .+\n/m.exec(body);
  if (!match) return note + '\n\n' + body;
  const at = match.index + match[0].length;
  return body.slice(0, at) + '\n' + note + '\n' + body.slice(at);
}

function adapt(slug, raw, meta) {
  if (slug === 'web-artifacts-builder') {
    let overlay = fs.readFileSync(path.join(adaptDir, 'web-artifacts-builder.SKILL.md'), 'utf8').replace(/\r\n?/g, '\n');
    // Keep the published description synchronized with catalog metadata.
    overlay = overlay.replace(/^description:.*$/m, `description: ${JSON.stringify(meta.description)}`);
    return overlay;
  }
  const { fm, body } = splitFrontmatter(raw);
  const licenseLine = fm.split('\n').find((line) => /^license:/.test(line)) || '';
  const description = meta.description || originalDescription(fm);
  const frontmatter = `---\nname: ${slug}\ndescription: ${JSON.stringify(description)}\n${licenseLine ? licenseLine + '\n' : ''}---\n`;
  let next = body;
  if (slug === 'claude-api') {
    next = mustReplace(next, 'If you cannot call WebFetch yet and ToolSearch is among your tools, call ToolSearch with `select:WebFetch` first; of the tools it loads, call only the one named exactly `WebFetch`.', 'In DSH, use the `web_fetch` tool to load URLs. There is no ToolSearch step.', 'claude-api web_fetch');
    next = mustReplace(next, ' - Use AskUserQuestion with four options (its limit): Python, TypeScript, Java, Go. In the question, say they can type Ruby, C#, PHP, Rust or cURL/raw HTTP\n - If AskUserQuestion is unavailable, default to Python examples and note: "Showing Python examples. Let me know if you need a different language."', ' - Ask the user in plain text which language they want: Python, TypeScript, Java, Go, Ruby, C#, PHP, Rust or cURL/raw HTTP. If they do not choose, default to Python examples and note: "Showing Python examples. Let me know if you need a different language."', 'claude-api ask language');
  } else if (slug === 'mcp-builder') {
    next = mustReplace(next, 'Use WebFetch to load', 'Use `web_fetch` to load', 'mcp WebFetch 1/2');
    next = mustReplace(next, 'Use web search and WebFetch as needed.', 'Use DSH\'s `web_search` and `web_fetch` as needed.', 'mcp WebFetch 3');
  } else if (slug === 'algorithmic-art') {
    next = mustReplace(next, 'using the Read tool', 'with the `read` tool', 'algorithmic-art read tool');
  } else if (slug === 'skill-creator') {
    next = mustReplace(next, 'Create a few test prompts and run claude-with-access-to-the-skill on them', 'Create a few test prompts and run them in fresh-context DSH subagents with access to the skill', 'skill-creator subagent');
  } else if (slug === 'docx') {
    next = mustReplace(next, '`docx` is preinstalled — do not run `npm install` first; write the script and `require(\'docx\')` directly. Only if that require fails: `npm install docx`. The model knows the API; these are the footguns:', '`docx` may already be available in your runtime. Try writing the script and `require(\'docx\')` first; if that require fails, run `npm install docx`. The model knows the API; these are the footguns:', 'docx npm note');
    next = mustReplace(next, '`docx` (npm, preinstalled — install only if `require(\'docx\')` fails) · `pandoc` · LibreOffice (`soffice`) · `pdftoppm` (Poppler)', '`docx` (npm, try `require(\'docx\')` first; install only if it fails) · `pandoc` · LibreOffice (`soffice`) · `pdftoppm` (Poppler)', 'docx deps table');
  } else if (slug === 'xlsx') {
    next = mustReplace(next, '> `openpyxl`, `pandas`, and `markitdown` are preinstalled — do not run `pip install` first; write the script and import directly. Only if an import fails (or the `markitdown` command is missing): `pip install` the missing package.', '> `openpyxl`, `pandas`, and `markitdown` may already be available — try importing them first; install only the missing package if an import fails (or the `markitdown` command is missing).', 'xlsx preinstalled note');
    next = mustReplace(next, '`openpyxl`, `pandas`, `markitdown` (pip, preinstalled — install only if an import fails or the command is missing) · LibreOffice (`soffice`, auto-configured for sandboxed environments via `scripts/office/soffice.py`)', '`openpyxl`, `pandas`, `markitdown` (pip, try importing first; install only if an import fails or the command is missing) · LibreOffice (`soffice`, auto-configured for sandboxed environments via `scripts/office/soffice.py`)', 'xlsx deps table');
  } else if (slug === 'pptx') {
    next = mustReplace(next, '`pptxgenjs` is preinstalled — do not run `npm install` first; write the script and `require(\'pptxgenjs\')` directly. Only if that require fails: `npm install pptxgenjs`. The model knows the API; these are the footguns:', '`pptxgenjs` may already be available — try writing the script and `require(\'pptxgenjs\')` first; if that require fails, run `npm install pptxgenjs`. The model knows the API; these are the footguns:', 'pptx npm note');
    next = mustReplace(next, '`react-icons`, `react`, `react-dom`, and `sharp` are preinstalled — `npm install react-icons react react-dom sharp` only if a require fails', '`react-icons`, `react`, `react-dom`, and `sharp` may already be available — run `npm install react-icons react react-dom sharp` only if a require fails', 'pptx icons note');
    next = mustReplace(next, '`pptxgenjs` (npm, preinstalled — install only if `require(\'pptxgenjs\')` fails) · `python-pptx`, `Pillow`, `defusedxml`, `lxml` (pip — slide_text, thumbnail, clean, validate) · LibreOffice (`soffice`, auto-configured for sandboxed environments via `scripts/office/soffice.py`) · `pdftoppm` (Poppler)', '`pptxgenjs` (npm, try `require(\'pptxgenjs\')` first; install only if it fails) · `python-pptx`, `Pillow`, `defusedxml`, `lxml` (pip — slide_text, thumbnail, clean, validate) · LibreOffice (`soffice`, auto-configured for sandboxed environments via `scripts/office/soffice.py`) · `pdftoppm` (Poppler)', 'pptx deps table');
  }
  const note = DSH_NOTE + (meta.extra ? '\n' + meta.extra : '');
  next = insertAfterH1(next, note);
  return frontmatter + next;
}

// ------------------------------------------------------------------ build snapshot
fs.rmSync(snapshotRoot, { recursive: true, force: true });
fs.mkdirSync(snapshotRoot, { recursive: true });
fs.copyFileSync(path.join(upstreamRoot, 'THIRD_PARTY_NOTICES.md'), path.join(snapshotRoot, 'THIRD_PARTY_NOTICES.md'));
fs.copyFileSync(path.join(upstreamRoot, 'README.md'), path.join(snapshotRoot, 'UPSTREAM_README.md'));
const fetchedAt = new Date().toISOString();
const upstreamDirEntries = fs.readdirSync(upstreamSkills, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
if (upstreamDirEntries.length !== 19) throw new Error(`Expected 19 upstream skills, found ${upstreamDirEntries.length}`);
for (const slug of upstreamDirEntries) {
  if (BLOCKED.has(slug)) continue;
  if (!SKILLS[slug]) throw new Error(`No metadata for upstream skill: ${slug}`);
  const src = path.join(upstreamSkills, slug);
  const dst = path.join(snapshotRoot, slug);
  fs.cpSync(src, dst, { recursive: true });
  for (const file of ['init-artifact.mjs', 'bundle-artifact.mjs']) {
    if (slug === 'web-artifacts-builder') {
      fs.copyFileSync(path.join(adaptDir, file), path.join(dst, 'scripts', file));
      try { fs.chmodSync(path.join(dst, 'scripts', file), 0o755); } catch { /* Windows */ }
    }
  }
  const skillFile = path.join(dst, 'SKILL.md');
  const raw = fs.readFileSync(skillFile, 'utf8');
  const adapted = adapt(slug, raw, SKILLS[slug]);
  fs.writeFileSync(skillFile, adapted, 'utf8');
}

const skills = [];
const categoryCounts = new Map();
const descriptionReport = [];
for (const slug of ORDER) {
  const meta = SKILLS[slug];
  const blocked = BLOCKED.has(slug);
  const dir = path.join(snapshotRoot, slug);
  let files = [];
  let description = meta.description;
  if (!blocked) {
    files = walk(dir);
    const doc = fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8');
    const fm = splitFrontmatter(doc).fm;
    description = JSON.parse(/^description:\s*(.+)$/m.exec(fm)[1]);
    if (!description || description.length > 500) throw new Error(`${slug}: description length ${description && description.length} exceeds 500`);
    const hasApache = fs.existsSync(path.join(dir, 'LICENSE.txt')) && fs.readFileSync(path.join(dir, 'LICENSE.txt'), 'utf8').slice(0, 400).includes('Apache License');
    if (!hasApache) throw new Error(`${slug}: expected Apache LICENSE.txt`);
  } else if (fs.existsSync(dir)) {
    throw new Error(`Blocked skill ${slug} must not be included in the local snapshot`);
  }
  // Re-run checks on the non-blocked doc-coauthoring description length even though it is not shipped.
  for (const c of [meta.description]) {
    if (typeof c !== 'string' || c.length === 0 || c.length > 500) throw new Error(`${slug}: metadata description length ${c && c.length} exceeds 500`);
  }
  descriptionReport.push({ slug, chars: description.length });
  categoryCounts.set(meta.category, (categoryCounts.get(meta.category) || 0) + 1);
  skills.push({
    id: `anthropic:${slug}`,
    slug,
    installName: slug,
    name: meta.title,
    title: meta.title,
    titleZh: meta.titleZh,
    description,
    descriptionZh: meta.descriptionZh,
    category: meta.category,
    categorySlug: meta.category,
    categoryName: (CATEGORIES.find((c) => c.slug === meta.category) || {}).name || meta.category,
    categoryNameZh: (CATEGORIES.find((c) => c.slug === meta.category) || {}).nameZh || meta.category,
    tags: meta.tags,
    installable: !blocked,
    installMode: blocked ? 'unavailable' : 'direct',
    blockedReason: blocked ? 'license-unclear' : '',
    blockedDetail: blocked ? '上游没有为该技能提供独立的许可证文件；这里只提供原文链接，不附带文件、不开放安装或打包。' : '',
    license: blocked ? 'Unspecified' : 'Apache-2.0',
    licenseSource: blocked ? 'none' : 'LICENSE.txt',
    licenseAttribution: blocked ? 'Anthropic · upstream has no LICENSE file' : 'Anthropic · LICENSE.txt (Apache-2.0)',
    risk: meta.risk,
    compatibility: blocked ? 'license-restricted' : meta.compat,
    compatibilityNote: blocked ? '上游未提供独立许可证文件，因此不开放安装或打包。' : meta.note,
    requirements: meta.requirements || [],
    updatedAt: UPSTREAM_COMMIT_DATE,
    sourceSkillPath: `skills/${slug}/SKILL.md`,
    snapshotDir: slug,
    fileCount: files.length,
    totalBytes: files.reduce((sum, f) => sum + f.bytes, 0),
    files,
  });
}

const categories = CATEGORIES.map((c) => ({ ...c, skillCount: categoryCounts.get(c.slug) || 0 }));
const collections = COLLECTIONS.map((c) => ({
  slug: c.slug, name: c.name, nameZh: c.nameZh, description: c.description, descriptionZh: c.descriptionZh,
  skillIds: c.slugs.map((slug) => `anthropic:${slug}`),
}));

const upstream = {
  repo: UPSTREAM_REPO,
  branch: 'main',
  commit: UPSTREAM_COMMIT,
  commitDate: UPSTREAM_COMMIT_DATE,
  version: UPSTREAM_VERSION,
  archiveSha256: ARCHIVE_SHA256,
  archiveBytes: ARCHIVE_BYTES,
  archiveUrl: 'https://codeload.github.com/anthropics/skills/zip/refs/heads/main',
  archiveFetchedAt: fetchedAt,
  license: 'Per-skill licenses; 18 Apache-2.0, doc-coauthoring unspecified; no root LICENSE',
  excludedSkills: ['doc-coauthoring'],
};
const catalog = {
  schemaVersion: 1,
  meta: {
    title: 'Anthropic Skills',
    fetchedAt,
    generatedAt: fetchedAt,
    totalSkills: skills.length,
    totalCategories: categories.length,
    totalCollections: collections.length,
    upstream,
  },
  upstream,
  categories,
  skills,
  collections,
};
fs.writeFileSync(outCatalog, JSON.stringify(catalog, null, 2) + '\n', 'utf8');

const notice = `# Anthropic Skills 上游快照说明

- 上游仓库：https://github.com/anthropics/skills
- 快照提交：\`${UPSTREAM_COMMIT}\`（${UPSTREAM_COMMIT_DATE}，marketplace 版本 ${UPSTREAM_VERSION}）
- 归档地址：https://codeload.github.com/anthropics/skills/zip/refs/heads/main
- 归档 SHA-256：\`${ARCHIVE_SHA256}\`（${ARCHIVE_BYTES} 字节）
- 抓取时间：${fetchedAt}

本目录是经 DSH 适配的 \`anthropic\` 市场源快照。19 个上游技能中，18 个随包提供完整目录（含二进制资源与各自的 \`LICENSE.txt\`，均为 Apache-2.0）；\`doc-coauthoring\` 在上游没有独立许可证文件，因此只保留目录条目与原文链接，不随包附带文件，也不开放安装或打包。

适配内容：参考 DSH 约定重写 19 个技能描述（≤500 字符）；在 18 个随包技能中加入 DSH 运行时说明；修正 Claude 专属工具名、沙箱路径和“预装依赖”表述；把 \`web-artifacts-builder\` 的 bash/claude.ai 流程改写为跨平台 Node 脚本（\`init-artifact.mjs\`、\`bundle-artifact.mjs\`，Vite + html-inline）。

上游根目录的 \`THIRD_PARTY_NOTICES.md\` 与 \`README.md\` 一并保留在本目录。每个随包技能内仍保留其原始 \`LICENSE.txt\`。更详细的上游权利要求见 \`THIRD_PARTY_NOTICES.md\`。

生成命令：\`node tools/build-anthropic-catalog.mjs --upstream <解压后的 skills-main 目录>\`。生成脚本位于 \`tools/build-anthropic-catalog.mjs\`，适配补丁位于 \`tools/anthropic-adapt/\`。
`;
fs.writeFileSync(path.join(snapshotRoot, 'UPSTREAM_NOTICE.md'), notice, 'utf8');

const totalFiles = skills.reduce((sum, s) => sum + (s.fileCount || 0), 0);
const totalBytes = skills.reduce((sum, s) => sum + (s.totalBytes || 0), 0);
const longest = Math.max(...descriptionReport.map((d) => d.chars));
console.log(`Built Anthropic catalog: ${skills.length} entries (${skills.filter((s) => s.installable).length} installable, ${skills.filter((s) => !s.installable).length} view-only), ${categories.length} categories, ${collections.length} collections`);
console.log(`Snapshot: ${totalFiles} files, ${(totalBytes / 1024 / 1024).toFixed(2)} MiB, longest description ${longest} chars`);
console.log(`Catalog: ${outCatalog}`);
console.log(`Snapshot: ${snapshotRoot}`);
