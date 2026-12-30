/* dsh-skill-market — browser client.
 * Registers the "skill市场" tab in the Plugins page (plugins.tab slot).
 * Talks only to the plugin's own loopback API at /skill-market/api.
 * No JSX, no build step: React comes from the browser module table (require('react')).
 */
window.__ModuleLoader__.load({
  id: 'dsh-skill-market',
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;

    var React = require('react');
    var h = React.createElement;
    var useState = React.useState;
    var useEffect = React.useEffect;
    var useMemo = React.useMemo;
    var useRef = React.useRef;
    var useCallback = React.useCallback;

    var NS = 'skill-market';
    var API = '/skill-market/api';
    var PAGE_SIZE = 48;
    var FAV_KEY = 'skill-market:favorites';
    var SITE = 'https://skills.qiaomu.ai/';
    var MARKET_KEY = 'skill-market:market';
    var MARKETS = ['qiaomu', 'aas', 'anthropic'];
    var FAV_KEYS = { qiaomu: FAV_KEY, aas: 'skill-market:favorites:aas', anthropic: 'skill-market:favorites:anthropic' };

    /* ------------------------------------------------------------------ copy */

    var zh = {
      'nav': 'skill市场',
      'aria.market': '切换市场来源',
      'market.qiaomu': 'A · 乔木',
      'market.aas': 'B · Awesome',
      'market.anthropic': 'C · Anthropic',
      'aria.lang': '切换显示语言',
      'lang.zh': '中文',
      'lang.original': '原文',
      'translated.note': '机器翻译，仅供参考，原文为准。',
      'translated.heroNote': 'B 源的标题与简介为机器翻译，仅供参考，原文为准。',
      'hero.note.anthropic': 'C 源是固定于上游提交 719bc4d 的适配快照：18 个技能可安装或打包，doc-coauthoring 因上游未附许可文件仅提供原文链接。',
      'source.note.anthropic': '中文简介由本市场根据上游内容整理，原文为准。',
      'notice.market': '此市场整合了多元化技能包，部分项目对权限影响可能较大，现已经进行标注分级，请注意甄别',
      'permission.badge': '权限 {level} 级',
      'permission.impact.0': '无或可忽略',
      'permission.impact.1': '几乎无影响',
      'permission.impact.2': '中等影响',
      'permission.impact.3': '中等影响',
      'permission.impact.4': '中等影响',
      'permission.impact.5': '影响较大',
      'permission.note': '权限影响等级是随包快照的静态参考，不代表安全判定或运行时沙箱。',
      'permission.scopeTitle': '权限范围说明',
      'permission.disclaimer': '以下范围根据随包目录和公开说明静态归纳，仅供预览。实际权限以宿主授权、工具权限设置与运行时限制为准。',
      'brand.sub.qiaomu': '乔木 Skill 推荐网 · 装进 DSH',
      'brand.sub.aas': 'Agentic Awesome Skills · 装进 DSH',
      'brand.sub.anthropic': 'Anthropic Skills · 官方精选快照 · 装进 DSH',
      'hero.lead.aas': '来自开源社区 Agentic Awesome Skills 技能库：目录全部展示，通过校验的条目可直接安装或打包成插件。',
      'hero.lead.anthropic': '来自 Anthropic 官方 Agent Skills 仓库的精选快照：文本、字体与脚本资源已按 DSH 适配，可在这里浏览、安装、卸载或打包成插件。',
      'card.unavailable': '不可用',
      'card.unavailableHint': '这个条目没有通过上架校验，不能安装或打包。',
      'detail.blockedTitle': '这个条目没有通过上架校验',
      'detail.blockedBody': '原因：{reason}。你仍然可以打开原文查看作者的说明。',
      'detail.licenseBlockedTitle': '上游未明确授权，暂不提供安装',
      'fact.license': '许可',
      'fact.permission': '权限影响',
      'fact.compatibility': '兼容性',
      'fact.requirements': '运行依赖',
      'fact.bundle': '所属合集',
      'brand.name': 'skill市场',
      'brand.sub': '乔木 Skill 推荐网 · 装进 DSH',
      'hero.eyebrow': 'AGENT SKILLS DIRECTORY',
      'hero.title': '{count} 个 Skill，总有一个顺手',
      'hero.lead': '从公开榜单和 GitHub 原文里挑出来的 Agent 技能：先看用途，再看热度，装上就用。',
      'stats.categories': '分类',
      'stats.skills': 'Skill',
      'stats.collections': '专题',
      'stats.installed': '已安装',
      'view.directory': '逛 Skill',
      'view.installed': '已安装',
      'action.refresh': '刷新',
      'action.refreshing': '刷新中…',
      'action.retry': '重试',
      'action.openSite': '打开原站',
      'action.close': '关闭',
      'aria.tabs': '视图切换',
      'aria.source': '榜单来源',
      'aria.categories': '分类',
      'dock.label': '搜索与筛选',
      'source.all': '全部',
      'source.install': '安装榜',
      'source.community': '社区榜',
      'source.qiaomu': '乔木库',
      'source.favorites': '收藏',
      'sort.rank': '按热度',
      'sort.name': '按名称',
      'sort.label': '排序方式',
      'cat.all': '全部',
      'category.jump': '只看这个分类',
      'search.placeholder': '搜索 skill、作者或使用场景…',
      'search.clear': '清空搜索',
      'search.hint': '按 / 搜索',
      'section.trending.title': '近期值得关注',
      'section.trending.sub': '按近期安装变化与社区热度滚动生成。',
      'section.collections.title': '专题合集',
      'section.collections.sub': '把同一类任务会连续用到的 Skill 放在一起。',
      'section.results.all': '全部精选 Skill',
      'note.results': '{count} 个结果 · 更新 {time}',
      'note.cached': '所选来源暂时无法访问，正在显示上次缓存的目录（{time}）。',
      'note.cached.qiaomu': 'A 源上游暂时无法访问，正在显示上次缓存的目录（{time}）。稍后点击刷新重试。',
      'note.categorySmall': '该分类目前只有 {count} 个公开条目。',
      'card.fit': '适合',
      'card.install': '安装到 DSH',
      'card.installing': '安装中…',
      'card.installed': '已安装',
      'card.update': '重新安装',
      'card.copyCmd': '复制原站命令',
      'card.detail': '详情',
      'card.original': '原文',
      'card.favAdd': '收藏',
      'card.favRemove': '取消收藏',
      'card.docOnlyHint': '原文是 README 或参考文档，复制原站安装命令，用 skills.sh 安装。',
      'card.installedHint': '已装到 DSH，点开可以重装或卸载。',
      'card.bundled': '随 dsh-image-MCP 提供',
      'card.bundledHint': '已随 dsh-image-MCP 1.3.0 内置，不用单独安装。',
      'empty.title': '没有匹配结果',
      'empty.hint': '换个关键词或分类试试。',
      'empty.clear': '清空筛选',
      'empty.favTitle': '还没有收藏',
      'empty.favHint': '在卡片上点星标，把想装的 Skill 留在这里。',
      'loadMore': '再显示 {count} 个',
      'list.shown': '{shown} / {total}',
      'detail.back': '返回列表',
      'detail.installTitle': '安装到 DSH',
      'detail.installHint': '装到本机的 DSH 技能目录，下一轮对话就能用上。',
      'detail.bundledTitle': '已随 dsh-image-MCP 内置',
      'detail.bundledHint': '从 dsh-image-MCP 1.3.0 起，这个 Skill 随插件一起提供，还能直接使用 generate_mondo_poster 工具。不用再单独安装或打包；到「插件」页启用或更新 dsh-image-MCP 即可。',
      'detail.installPath': '保存位置：{path}',
      'detail.updateHint': '重新下载最新版本，并替换本地这个 Skill 的文件。',
      'detail.docOnlyTitle': '这个条目没有可直接安装的 SKILL.md',
      'detail.docOnlyBody': '原站这个条目的原文是 README 或参考文档，仓库里找不到同名文件夹下的 SKILL.md，所以不能一键装进 DSH。你可以复制原站安装命令，用 skills.sh 安装；或者打开原文看作者的安装说明。',
      'detail.noCommand': '原文暂未提供标准安装命令。',
      'detail.viewSkillMd': '查看 SKILL.md',
      'detail.why': '为什么值得装',
      'detail.highlights': '原文里最有价值的点',
      'detail.fitFor': '适合用在',
      'detail.statusVerified': '原文已核对',
      'detail.statusPublic': '公开资料',
      'detail.updatedAt': '最近更新 {time}',
      'fact.title': '事实卡',
      'fact.category': '分类',
      'fact.source': '来源',
      'fact.heat': '热度',
      'fact.status': '状态',
      'fact.installedAt': '安装时间',
      'fact.path': '保存位置',
      'fact.doc': '原文',
      'related.title': '相关推荐',
      'status.visible': 'DSH 已识别',
      'status.notVisible': 'DSH 还没识别到',
      'status.unknown': '暂时无法确认',
      'status.missing': '文件夹已不存在',
      'installed.title': '已安装的 Skill 与插件',
      'installed.sub': '由 skill市场 装到本机的 Skill 和打包好的插件；卸载只删除这里记录过的文件。',
      'installed.skillsPath': 'Skill 装到',
      'installed.pluginsPath': '打包的插件保存在',
      'installed.emptyTitle': '还没有安装任何 Skill',
      'installed.emptyHint': '去“逛 Skill”挑一个：点“安装到 DSH”，或者在详情里把它打包成插件。',
      'installed.goBrowse': '去逛 Skill',
      'installed.refreshState': '刷新状态',
      'installed.reinstall': '重新安装',
      'installed.uninstall': '卸载',
      'installed.uninstalling': '卸载中…',
      'installed.viewDetail': '看详情',
      'installed.installedAt': '装于 {time}',
      'installed.files': '{count} 个文件',
      'installed.forget': '清理记录',
      'installed.notVisibleHint': '文件已经写好了，但 DSH 暂时还没扫描到它。稍等几秒点“刷新状态”；还没出现的话，重启 DSH 再看看。',
      'installed.notProbed': '这次没能读取 DSH 的技能列表，所以暂时无法确认“是否已识别”；文件本身已经装好。',
      'installed.existsMissingHint': '文件夹被手动删掉或移走了；点“清理记录”把这个条目从列表里去掉。',
      'installed.migratedPluginHint': '这个旧版独立 Mondo 插件已经不需要了：从 dsh-image-MCP 1.3.0 起，Mondo Skill 随 dsh-image-MCP 一起提供。建议卸载旧插件，再到「插件」页启用或更新 dsh-image-MCP。',
      'installed.migratedSkillHint': '这个单独安装的 Mondo Skill 已被 dsh-image-MCP 1.3.0 的内置版本取代。建议卸载它，再到「插件」页启用或更新 dsh-image-MCP。',
      'toast.installed': '「{name}」已装好，新对话里就能用。',
      'toast.installedNotVisible': '「{name}」已装好，但 DSH 还没扫描到它（稍等几秒或重启 DSH）。',
      'toast.updated': '「{name}」已重新安装。',
      'toast.uninstalled': '已卸载「{name}」。',
      'toast.copied': '已复制到剪贴板。',
      'toast.copyFailed': '复制失败，请手动选中命令复制。',
      'toast.refreshed': '目录已更新。',
      'toast.installFailed': '安装失败了',
      'toast.uninstallFailed': '卸载失败了',
      'toast.busyOther': '正在安装或打包另一个 Skill，请等它完成后再试。',
      'confirm.uninstallTitle': '卸载「{name}」？',
      'confirm.uninstallBody': '会删掉本机的这个 Skill 文件夹，之后的新对话不能再使用它。',
      'confirm.uninstallPluginBody': '会从 DSH 卸载并删除这个 Skill 插件，之后的新对话不能再使用它。',
      'confirm.uninstallOk': '卸载',
      'confirm.cancel': '先留着',
      'notice.close': '知道了',
      'notice.detail': '技术细节',
      'notice.partialTitle': '安装完成，但有几点说明：',
      'error.loadTitle': '目录没加载出来',
      'error.installedTitle': '已安装列表没加载出来',
      'error.local': '连不上本机的 skill市场 服务',
      'error.localNext': '确认 DSH 正在运行，然后点“重试”。',
      'col.eyebrow': '专题合集',
      'col.count': '{count} 个 Skill',
      'missing.title': '这个条目不在当前目录里',
      'missing.hint': '可能原站下架了，或者目录更新了。返回列表再看看。',
      'crash.title': '页面出了点问题',
      'crash.hint': '别担心，已经装好的 Skill 不受影响。点“重试”重新加载这个页面。',
      'loading': '正在加载…',
      'pack.title': '打包成 DSH 插件',
      'pack.hint': '把说明和资源封成本机插件，在「插件」页里启用或停用；不会再装一份 Skill。',
      'pack.open': '选择功能并打包…',
      'pack.repack': '重新选择功能打包',
      'pack.closeChooser': '收起选择',
      'pack.loading': '正在读取这个 Skill 的功能…',
      'pack.loadError': '没能读取这个 Skill 的说明',
      'pack.retry': '重新读取',
      'pack.selectAll': '全选',
      'pack.selectNone': '全不选',
      'pack.selected': '已选 {selected} / {total} 个功能',
      'pack.expand': '展开查看',
      'pack.collapse': '收起',
      'pack.partChars': '约 {count} 字',
      'pack.whole': '这份说明没有分节，只能整体打包。',
      'pack.confirm': '打包为 DSH 插件',
      'pack.busy': '正在打包…',
      'pack.confirmSelected': '打包所选 {count} 个功能',
      'pack.confirmHint': '只把勾选的功能写进插件里的 SKILL.md；之后随时可以重新选择。',
      'pack.noneSelected': '至少勾选一个功能，才能打包。',
      'pack.cancel': '取消',
      'pack.installedTitle': '已打包为 Skill 插件',
      'pack.installedLine': '「{name}」已成功打包为 Skill 插件',
      'pack.installedAt': '打包于 {time}',
      'pack.partsAll': '全部内容（共 {count} 个功能）',
      'pack.partsSome': '{picked} / {total} 个功能：{names}',
      'pack.uninstall': '卸载插件',
      'pack.toast.skillDone': '「{name}」已成功打包为 Skill 插件。',
      'pack.toast.collectionDone': '「{name}」已成功打包为 Skill 插件。',
      'pack.toast.doneNext': '去「已安装」就能看到它，也可以继续查看详情。',
      'pack.toast.partialTitle': '打包完成，但这几项要说明：',
      'pack.toast.failed': '打包失败了',
      'fact.parts': '打包内容',
      'installed.pluginKind': 'Skill 插件',
      'installed.pluginMeta': '由 skill市场 打包 · {count} 个 Skill · {files} 个文件',
      'installed.pluginSkills': '包含：{names}',
      'installed.pluginNotVisibleHint': '插件已经装进 DSH，但它里面的 Skill 暂时还没被识别。稍等几秒点“刷新状态”；还没出现的话，到「插件」页看看它是否已启用。',
      'installed.pluginMissingHint': '插件文件夹已经不存在了；如果 DSH 的插件列表里也没有它，点“清理记录”把这个条目去掉。',
      'installed.viewCollection': '查看合集',
      'installed.repackAll': '整体重新打包',
      'col.pack': '把合集打包成插件',
      'col.packHint': '合集里能装的 Skill 会一起放进一个插件；只有原文命令的条目会跳过并说明。',
      'col.packing': '正在打包…',
      'col.packAgain': '重新打包合集',
      'col.bundledSkipped': '合集里的「{names}」已随 dsh-image-MCP 1.3.0 内置，无需重复打包。',
      'col.bundledOnlyHint': '这个合集里的可用条目已随 dsh-image-MCP 1.3.0 内置，不需要再打包成插件。',
    };

    var en = {
      'nav': 'skill市场',
      'aria.market': 'Switch market source',
      'market.qiaomu': 'A · Qiaomu',
      'market.aas': 'B · Awesome',
      'market.anthropic': 'C · Anthropic',
      'aria.lang': 'Switch display language',
      'lang.zh': '中文',
      'lang.original': 'Original',
      'translated.note': 'Machine translation for reference only; the original is authoritative.',
      'translated.heroNote': 'Titles and summaries in source B are machine-translated for reference only; the original is authoritative.',
      'hero.note.anthropic': 'Source C is an adapted snapshot pinned to upstream commit 719bc4d: 18 skills can be installed or packed, while doc-coauthoring only links upstream because no license file was supplied.',
      'source.note.anthropic': 'Chinese summaries are curated by this marketplace from the upstream content; the original is authoritative.',
      'notice.market': 'This marketplace brings together diverse skill packs. Some items may have a significant permission impact; they are already graded and labeled, so please check each one carefully.',
      'permission.badge': 'Permissions: level {level}',
      'permission.impact.0': 'none or negligible',
      'permission.impact.1': 'minimal impact',
      'permission.impact.2': 'moderate impact',
      'permission.impact.3': 'moderate impact',
      'permission.impact.4': 'moderate impact',
      'permission.impact.5': 'higher impact',
      'permission.note': 'Permission-impact levels are a static reference in the bundled snapshot, not a security verdict or runtime sandbox.',
      'permission.scopeTitle': 'Permission scope',
      'permission.disclaimer': 'This scope is statically summarized from the bundled catalog and public documentation for preview only. Actual access depends on host authorization, tool permissions and runtime limits.',
      'brand.sub.qiaomu': 'Qiaomu Skill Directory · into DSH',
      'brand.sub.aas': 'Agentic Awesome Skills · into DSH',
      'brand.sub.anthropic': 'Anthropic Skills · curated official snapshot · into DSH',
      'hero.lead.aas': 'From the open-source Agentic Awesome Skills library: every entry is listed, and validated ones can be installed or packed as plugins.',
      'hero.lead.anthropic': 'A curated snapshot of the official Anthropic Agent Skills repository: text, fonts and scripts are adapted for DSH, ready to browse, install, uninstall or pack as plugins.',
      'card.unavailable': 'Unavailable',
      'card.unavailableHint': 'This entry did not pass the catalog validation and cannot be installed or packed.',
      'detail.blockedTitle': 'This entry did not pass the catalog validation',
      'detail.blockedBody': "Reason: {reason}. You can still open the original page for the author's instructions.",
      'detail.licenseBlockedTitle': 'No clear upstream license; installation unavailable',
      'fact.license': 'License',
      'fact.permission': 'Permission impact',
      'fact.compatibility': 'Compatibility',
      'fact.requirements': 'Requirements',
      'fact.bundle': 'Bundles',
      'brand.name': 'skill市场',
      'brand.sub': 'Qiaomu Skill Directory · built into DSH',
      'hero.eyebrow': 'AGENT SKILLS DIRECTORY',
      'hero.title': '{count} skills. One of them fits.',
      'hero.lead': 'Agent skills hand-picked from public rankings and original GitHub docs: see what it does, how hot it is, then install and go.',
      'stats.categories': 'Categories',
      'stats.skills': 'Skills',
      'stats.collections': 'Collections',
      'stats.installed': 'Installed',
      'view.directory': 'Browse',
      'view.installed': 'Installed',
      'action.refresh': 'Refresh',
      'action.refreshing': 'Refreshing…',
      'action.retry': 'Retry',
      'action.openSite': 'Open site',
      'action.close': 'Close',
      'aria.tabs': 'Switch view',
      'aria.source': 'Ranking source',
      'aria.categories': 'Categories',
      'dock.label': 'Search and filters',
      'source.all': 'All',
      'source.install': 'Install rank',
      'source.community': 'Community',
      'source.qiaomu': 'Qiaomu',
      'source.favorites': 'Favorites',
      'sort.rank': 'By popularity',
      'sort.name': 'By name',
      'sort.label': 'Sort',
      'cat.all': 'All',
      'category.jump': 'Only this category',
      'search.placeholder': 'Search skills, authors or use cases…',
      'search.clear': 'Clear search',
      'search.hint': 'Press / to search',
      'section.trending.title': 'Worth a look now',
      'section.trending.sub': 'Picked from recent install momentum and community buzz.',
      'section.collections.title': 'Collections',
      'section.collections.sub': 'Skills that tend to be used together for the same job.',
      'section.results.all': 'All featured skills',
      'note.results': '{count} results · updated {time}',
      'note.cached': 'The selected source is temporarily unreachable; showing the last cached catalog ({time}).',
      'note.cached.qiaomu': 'The upstream service for Source A is temporarily unreachable; showing the last cached catalog ({time}). Try Refresh again later.',
      'note.categorySmall': 'This category currently has only {count} public entries.',
      'card.fit': 'Fits',
      'card.install': 'Install to DSH',
      'card.installing': 'Installing…',
      'card.installed': 'Installed',
      'card.update': 'Reinstall',
      'card.copyCmd': 'Copy install command',
      'card.detail': 'Details',
      'card.original': 'Source',
      'card.favAdd': 'Add to favorites',
      'card.favRemove': 'Remove from favorites',
      'card.docOnlyHint': 'The source is a README or reference doc. Copy the install command and install with skills.sh.',
      'card.installedHint': 'Installed in DSH. Open to reinstall or uninstall.',
      'card.bundled': 'Included with dsh-image-MCP',
      'card.bundledHint': 'Included in dsh-image-MCP 1.3.0; no separate install is needed.',
      'empty.title': 'No matches',
      'empty.hint': 'Try another keyword or category.',
      'empty.clear': 'Clear filters',
      'empty.favTitle': 'No favorites yet',
      'empty.favHint': 'Tap the star on a card to keep skills you want to try here.',
      'loadMore': 'Show {count} more',
      'list.shown': '{shown} / {total}',
      'detail.back': 'Back to list',
      'detail.installTitle': 'Install to DSH',
      'detail.installHint': "Goes into this machine's DSH skills folder and is ready in your next conversation.",
      'detail.bundledTitle': 'Included with dsh-image-MCP',
      'detail.bundledHint': 'Since dsh-image-MCP 1.3.0 this skill ships with the plugin, together with the generate_mondo_poster tool. There is no separate install or pack step; enable or update dsh-image-MCP on the Plugins page.',
      'detail.installPath': 'Saved to: {path}',
      'detail.updateHint': 'Download the latest version again and replace the local files of this skill.',
      'detail.docOnlyTitle': 'This entry has no directly installable SKILL.md',
      'detail.docOnlyBody': "The source document for this entry is a README or reference doc, and no same-named folder with a SKILL.md was found in the repository, so it cannot be installed to DSH with one click. Copy the original install command and use skills.sh, or open the source for the author's instructions.",
      'detail.noCommand': 'The source does not provide a standard install command.',
      'detail.viewSkillMd': 'View SKILL.md',
      'detail.why': 'Why install it',
      'detail.highlights': 'Most valuable points from the source',
      'detail.fitFor': 'Good for',
      'detail.statusVerified': 'Source verified',
      'detail.statusPublic': 'Public info',
      'detail.updatedAt': 'updated {time}',
      'fact.title': 'Fact card',
      'fact.category': 'Category',
      'fact.source': 'Source',
      'fact.heat': 'Heat',
      'fact.status': 'Status',
      'fact.installedAt': 'Installed',
      'fact.path': 'Location',
      'fact.doc': 'Source',
      'related.title': 'Related',
      'status.visible': 'Seen by DSH',
      'status.notVisible': 'Not seen by DSH yet',
      'status.unknown': 'Cannot confirm yet',
      'status.missing': 'Folder is gone',
      'installed.title': 'Installed skills & plugins',
      'installed.sub': 'Skills installed and skill plugins packed by skill市场 on this machine. Uninstall only removes files recorded here.',
      'installed.skillsPath': 'Skills are installed in',
      'installed.pluginsPath': 'Packed plugins are saved in',
      'installed.emptyTitle': 'No skills installed yet',
      'installed.emptyHint': 'Browse the catalog and click "Install to DSH", or pack a skill into a plugin from its details.',
      'installed.goBrowse': 'Browse skills',
      'installed.refreshState': 'Refresh status',
      'installed.reinstall': 'Reinstall',
      'installed.uninstall': 'Uninstall',
      'installed.uninstalling': 'Removing…',
      'installed.viewDetail': 'Details',
      'installed.installedAt': 'Installed {time}',
      'installed.files': '{count} files',
      'installed.forget': 'Clear record',
      'installed.notVisibleHint': 'The files are written, but DSH has not picked it up yet. Wait a few seconds and press "Refresh status"; if it still does not appear, restart DSH and check again.',
      'installed.notProbed': "Could not read DSH's skill list this time, so \"Seen by DSH\" cannot be confirmed. The files themselves are installed.",
      'installed.existsMissingHint': 'The folder was deleted or moved by hand. Click "Clear record" to drop this entry from the list.',
      'installed.migratedPluginHint': 'This old standalone Mondo plugin is no longer needed: since dsh-image-MCP 1.3.0 the Mondo skill ships with dsh-image-MCP. Uninstall the old plugin, then enable or update dsh-image-MCP on the Plugins page.',
      'installed.migratedSkillHint': 'This separately installed Mondo skill has been replaced by the copy included with dsh-image-MCP 1.3.0. Uninstall it, then enable or update dsh-image-MCP on the Plugins page.',
      'toast.installed': "'{name}' is installed and ready for your next conversation.",
      'toast.installedNotVisible': "'{name}' is installed, but DSH has not picked it up yet (wait a few seconds or restart DSH).",
      'toast.updated': "'{name}' was reinstalled.",
      'toast.uninstalled': "Uninstalled '{name}'.",
      'toast.copied': 'Copied to clipboard.',
      'toast.copyFailed': 'Copy failed. Select the command and copy it manually.',
      'toast.refreshed': 'Catalog updated.',
      'toast.installFailed': 'Install failed',
      'toast.uninstallFailed': 'Uninstall failed',
      'toast.busyOther': 'Another skill is being installed or packed. Wait for it to finish, then try again.',
      'confirm.uninstallTitle': "Uninstall '{name}'?",
      'confirm.uninstallBody': 'This deletes the local skill folder. New conversations will not be able to use it.',
      'confirm.uninstallPluginBody': 'This uninstalls the skill plugin from DSH and deletes it. New conversations will not be able to use it.',
      'confirm.uninstallOk': 'Uninstall',
      'confirm.cancel': 'Keep it',
      'notice.close': 'Got it',
      'notice.detail': 'Technical details',
      'notice.partialTitle': 'Installed, with a few notes:',
      'error.loadTitle': 'Could not load the catalog',
      'error.installedTitle': 'Could not load installed skills',
      'error.local': 'Cannot reach the local skill市场 service',
      'error.localNext': 'Make sure DSH is running, then press Retry.',
      'col.eyebrow': 'Collection',
      'col.count': '{count} skills',
      'missing.title': 'This entry is not in the current catalog',
      'missing.hint': 'It may have been taken down or the catalog has changed. Go back and pick another one.',
      'crash.title': 'Something went wrong on this page',
      'crash.hint': 'No worries: installed skills are not affected. Press Retry to reload this page.',
      'loading': 'Loading…',
      'pack.title': 'Pack as a DSH plugin',
      'pack.hint': 'Bundles the instructions and resources into a local plugin you can enable or disable on the Plugins page. No extra skill copy is installed.',
      'pack.open': 'Choose functions & pack…',
      'pack.repack': 'Choose functions & repack',
      'pack.closeChooser': 'Close',
      'pack.loading': 'Reading the functions of this skill…',
      'pack.loadError': 'Could not read the instructions of this skill',
      'pack.retry': 'Try again',
      'pack.selectAll': 'Select all',
      'pack.selectNone': 'Select none',
      'pack.selected': '{selected} / {total} functions selected',
      'pack.expand': 'Show',
      'pack.collapse': 'Hide',
      'pack.partChars': '~{count} chars',
      'pack.whole': 'These instructions have no sections, so the whole file is packed.',
      'pack.confirm': 'Pack as DSH plugin',
      'pack.busy': 'Packing…',
      'pack.confirmSelected': 'Pack {count} selected',
      'pack.confirmHint': 'Only the ticked functions go into the SKILL.md inside the plugin. You can choose again at any time.',
      'pack.noneSelected': 'Tick at least one function to pack.',
      'pack.cancel': 'Cancel',
      'pack.installedTitle': 'Packed as a skill plugin',
      'pack.installedLine': "'{name}' was packed into a skill plugin.",
      'pack.installedAt': 'Packed {time}',
      'pack.partsAll': 'Everything ({count} functions)',
      'pack.partsSome': '{picked} / {total} functions: {names}',
      'pack.uninstall': 'Uninstall plugin',
      'pack.toast.skillDone': "'{name}' was packed into a skill plugin.",
      'pack.toast.collectionDone': "'{name}' was packed into a skill plugin.",
      'pack.toast.doneNext': 'Find it under Installed; you can still open its details.',
      'pack.toast.partialTitle': 'Packed, with a few notes:',
      'pack.toast.failed': 'Packing failed',
      'fact.parts': 'Packed',
      'installed.pluginKind': 'Skill plugin',
      'installed.pluginMeta': 'Packed by skill市场 · {count} skills · {files} files',
      'installed.pluginSkills': 'Includes: {names}',
      'installed.pluginNotVisibleHint': 'The plugin is installed in DSH, but its skills are not recognised yet. Wait a few seconds and press "Refresh status"; if they still do not appear, check whether the plugin is enabled on the Plugins page.',
      'installed.pluginMissingHint': 'The plugin folder is gone. If the DSH plugin list does not show it either, click "Clear record" to drop this entry.',
      'installed.viewCollection': 'View collection',
      'installed.repackAll': 'Repack everything',
      'col.pack': 'Pack collection as a plugin',
      'col.packHint': 'Every installable skill in this collection goes into one plugin; doc-only entries are skipped with a note.',
      'col.packing': 'Packing…',
      'col.packAgain': 'Repack collection',
      'col.bundledSkipped': '{names} in this collection is now included with dsh-image-MCP 1.3.0, so it is not packed again.',
      'col.bundledOnlyHint': 'The usable entries in this collection are included with dsh-image-MCP 1.3.0 and no longer need a separate plugin.',
    };

    function tFallback(key) {
      var value = zh[key];
      return value === undefined ? key : value;
    }

    function tr(t, key, vars) {
      var text;
      try { text = t(key); } catch (error) { text = undefined; }
      if (text === undefined || text === null || text === key) {
        text = zh[key] !== undefined ? zh[key] : (en[key] !== undefined ? en[key] : key);
      }
      text = String(text);
      if (vars) {
        text = text.replace(/\{(\w+)\}/g, function (match, name) {
          return vars[name] === undefined ? match : String(vars[name]);
        });
      }
      return text;
    }

    /* ------------------------------------------------------------------ helpers */

    function detectLang() {
      try {
        var lang = String((document.documentElement && document.documentElement.lang) || navigator.language || 'zh').toLowerCase();
        return lang.indexOf('zh') === 0 ? 'zh' : 'en';
      } catch (error) { return 'zh'; }
    }

    function pad2(n) { return n < 10 ? '0' + n : String(n); }

    function fmtDateTime(iso, lang, withTime) {
      if (!iso) return '—';
      var d = new Date(iso);
      if (isNaN(d.getTime())) return '—';
      if (lang === 'zh') {
        var base = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
        return withTime ? base + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) : base;
      }
      try {
        return d.toLocaleString('en-US', withTime ? { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' } : { year: 'numeric', month: 'short', day: 'numeric' });
      } catch (error) {
        return d.toISOString().slice(0, withTime ? 16 : 10).replace('T', ' ');
      }
    }

    function fmtTime(iso, lang) {
      if (!iso) return '—';
      var d = new Date(iso);
      if (isNaN(d.getTime())) return '—';
      var hm = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
      // A catalog only a few hours old is shown as time-of-day; older ones get the date too.
      if (Date.now() - d.getTime() < 20 * 3600 * 1000 && d.getDate() === new Date().getDate()) return hm;
      return (lang === 'zh' ? pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + hm : d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }));
    }

    function fmtNum(value, lang) {
      if (typeof value !== 'number' || !isFinite(value)) return '';
      try { return new Intl.NumberFormat(lang === 'zh' ? 'zh-CN' : 'en-US').format(value); } catch (error) { return String(value); }
    }

    function cleanInline(value, lang) {
      var text = String(value || '');
      text = text.replace(/\*\*/g, '').replace(/`/g, '');
      text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, function (m, label, url) { return label + ' ' + url; });
      text = text.replace(/https?:\/\/\S+/g, lang === 'zh' ? '原文链接' : 'source link');
      return text.replace(/\s+/g, ' ').trim();
    }

    function truncate(text, max) {
      var s = String(text || '');
      return s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s;
    }

    function hasCjk(value) {
      return /[\u3400-\u9fff]/.test(String(value || ''));
    }

    // showOriginal=true renders the upstream copy verbatim; the default (false)
    // renders the Chinese display fields (human-written for A, machine-translated
    // titles/summaries for the rest).
    function displayTitle(skill, showOriginal) {
      if (!skill) return '';
      return showOriginal ? skill.name : (skill.titleZh || skill.name);
    }

    function cardValue(skill, lang, showOriginal) {
      if (!skill) return '';
      var text = showOriginal
        ? (skill.description || skill.cardValueZh || '')
        : (skill.cardValueZh || (skill.highlightsZh && skill.highlightsZh[0]) || skill.summaryZh || skill.descriptionZh || skill.description || '');
      return truncate(cleanInline(text, lang), 160);
    }

    function cardFit(skill, lang, showOriginal) {
      if (!skill || showOriginal) return '';
      var text = skill.cardFitZh || (skill.bestFor && skill.bestFor[0]) || '';
      return truncate(cleanInline(text, lang).replace(/^(做|处理|建立|提升)\s*/, ''), 60);
    }

    function metricText(skill, lang) {
      if (!skill) return '';
      var parts = [];
      if (skill.metricLabel) parts.push(skill.metricLabel);
      // 0 / missing means the public page did not expose a number（例如“安装量未公开”）；
      // 这时只显示标签，不追加一个会让人误会的 0。
      if (typeof skill.metricValue === 'number' && isFinite(skill.metricValue) && skill.metricValue > 0) parts.push(fmtNum(skill.metricValue, lang));
      return parts.join(' ');
    }

    function uniqueStrings(list) {
      var seen = Object.create(null);
      var out = [];
      for (var i = 0; i < (list || []).length; i += 1) {
        var item = list[i];
        if (typeof item !== 'string') continue;
        var v = item.trim();
        if (!v || seen[v]) continue;
        seen[v] = true;
        out.push(v);
      }
      return out;
    }

    function readMarket() {
      try {
        var raw = window.localStorage.getItem(MARKET_KEY);
        return MARKETS.indexOf(raw) >= 0 ? raw : 'qiaomu';
      } catch (error) { return 'qiaomu'; }
    }

    function saveMarket(value) {
      try { window.localStorage.setItem(MARKET_KEY, MARKETS.indexOf(value) >= 0 ? value : 'qiaomu'); } catch (error) { /* storage unavailable */ }
    }

    function readFavorites(market) {
      var key = FAV_KEYS[market] || FAV_KEYS.qiaomu;
      try {
        var raw = window.localStorage.getItem(key);
        var arr = raw ? JSON.parse(raw) : [];
        return Array.isArray(arr) ? arr.filter(function (x) { return typeof x === 'string'; }) : [];
      } catch (error) { return []; }
    }

    function saveFavorites(market, list) {
      var key = FAV_KEYS[market] || FAV_KEYS.qiaomu;
      try { window.localStorage.setItem(key, JSON.stringify(list)); } catch (error) { /* storage unavailable: favorites stay in memory */ }
    }

    // The host answers in Chinese; the English page maps each stable error code to its own wording.
    // [message, what to do next]
    var ERR_EN = {
      'bad-request': ['The request was not valid.', 'Go back, refresh the list and try again.'],
      'bad-entry': ['This catalog entry does not have usable source information.', 'Open the original page, or copy the original install command and install it with skills.sh.'],
      'not-found': ['The file or entry was not found.', 'Refresh the catalog and try again; open the original page to check the source.'],
      'busy': ['This skill is already being installed or packed.', 'Wait a few seconds; there is no need to click again.'],
      'internal': ['The skill market service hit an internal error.', 'Try again; if it keeps happening, restart DSH.'],
      'not-installable': ['The catalog links a README or reference doc, and no folder with the same name contains a SKILL.md, so DSH cannot install it in one click.', "Copy the original install command and install it with skills.sh, or open the original page for the author's instructions."],
      'too-big': ['The SKILL.md file is too large to install here.', 'Open the original page, or copy the original install command and install it with skills.sh.'],
      'invalid-skill': ['The downloaded SKILL.md does not match the format DSH needs, so it would not be recognized.', 'Open the original page to check it, or pick another skill.'],
      'download-failed': ['SKILL.md could not be downloaded.', 'Try again in a moment.'],
      'name-conflict': ['A skill with the same internal name is already installed or packed.', 'Remove the existing one in "Installed" first, then try again.'],
      'exists-external': ['A folder with the same name already exists in the skills folder, and it was not installed from this market.', 'Nothing was touched. Back up and move that folder away first, or pick another skill.'],
      'unsafe-path': ['The download contained an unsafe file path.', 'Pick another skill.'],
      'write-failed': ['Could not write the skill to disk; this install was rolled back.', 'Check free disk space and folder permissions, then try again; close any program that is locking the files.'],
      'uninstall-failed': ['Could not delete the skill files.', 'Check whether another program is using the folder, then try again.'],
      'not-installed': ['This skill is not in the installed list.', 'Press "Refresh status" to update the list.'],
      'github-network': ['Could not reach GitHub.', 'Check your network and try again in a moment.'],
      'github-error': ['GitHub returned an error.', 'Try again in a moment.'],
      'rate-limited': ["GitHub's anonymous download limit is used up (60 per hour).", 'Wait a while and try again; setting GITHUB_TOKEN for the DSH process raises the limit.'],
      'catalog-network': ['Could not reach the Skill directory (skills.qiaomu.ai).', 'Check your network and try again.'],
      'catalog-http': ['The Skill directory returned an error.', 'Try again later.'],
      'bad-catalog': ['The Skill directory data is not in the expected format.', 'Try again later.'],
      'catalog-unavailable': ['The Skill directory is not available right now.', 'Check your network and try again.'],
      'forbidden': ['This request was refused.', 'Please retry from the DSH page.'],
      'method-not-allowed': ['This request method is not supported.', 'Please retry from the DSH page.'],
      'bad-parts': ['The selected functions cannot be used for packing.', 'Reopen the function list and choose again.'],
      'not-packable': ['This entry links to a README or reference doc and has no SKILL.md, so it cannot be packed into a plugin.', 'Copy the original install command and install it with skills.sh, or open the original page for instructions.'],
      'skill-installed': ['This skill is already installed as an ordinary skill, so it cannot be packed into a plugin at the same time.', 'Uninstall the ordinary skill in "Installed" first, then pack it.'],
      'plugin-conflict': ['DSH already has a plugin with the same package name, and it was not created here.', 'Nothing was touched. Remove or rename that plugin in DSH first, or pick another skill.'],
      'plugin-install-failed': ['DSH did not accept the packed plugin.', 'Open the Plugins page in DSH to check whether the same plugin is already installed or incompatible, then try again.'],
      'plugin-remove-failed': ['DSH could not remove the plugin, so nothing was deleted.', 'Close anything that is using it, or remove it in DSH Plugins, then try again.'],
      'plugin-manager-unavailable': ['The plugin manager is not available in this DSH version, so packing is not possible right now.', 'Update DSH, or keep installing skills directly.'],
      'bundled-in-dsh-image-mcp': ['qiaomu-mondo-poster-design is included with dsh-image-MCP 1.3.0, so it does not need to be installed or packed separately.', 'Use it and generate_mondo_poster in a new conversation; to enable or update dsh-image-MCP, open the Plugins page in DSH.'],
      'entry-blocked': ['This entry did not pass the catalog validation, so it cannot be installed or packed.', "Pick another available skill, or open the original page for the author's instructions."],
      'bad-source': ['Unknown market source.', 'Refresh the page and choose the source again.'],
      'catalog-missing': ['The Agentic Awesome Skills catalog file is not available yet.', 'Run tools/build-aas-catalog.mjs to create data/aas-catalog.json, or configure DSH_SKILL_MARKET_AAS_CATALOG_URL, then retry.'],
    };

    function bundledInfo(skill) {
      var info = skill && skill.bundledWith;
      return info && typeof info === 'object' ? info : null;
    }

    function migrationInfo(entry) {
      var info = entry && entry.migratedTo;
      return info && typeof info === 'object' ? info : null;
    }

    function apiError(body, status, lang) {
      if (body && body.error && typeof body.error === 'object') {
        var code = String(body.error.code || '');
        var message = String(body.error.message || '操作失败了');
        var next = String(body.error.next || '');
        if (lang === 'en') {
          var row = ERR_EN[code];
          if (row) { message = row[0]; next = row[1]; }
          else { message = 'The local skill market service reported an error (' + (code || String(status)) + ').'; next = 'Try again. If it keeps happening, restart DSH.'; }
        }
        return {
          code: code,
          message: message,
          next: next,
          detail: String(body.error.detail || ''),
          status: status,
        };
      }
      if (lang === 'en') {
        return { code: '', message: 'The local skill market service reported an error (' + status + ').', next: 'Try again later; if it keeps happening, restart DSH.', detail: '', status: status };
      }
      return { code: '', message: '本机的 skill市场 服务返回了错误（' + status + '）', next: '稍后再试；如果一直这样，重启 DSH 后再试。', detail: '', status: status };
    }

    /* ------------------------------------------------------------------ icons */

    var ICON_PATHS = {
      search: [['circle', { cx: 11, cy: 11, r: 7 }], ['path', { d: 'M16.4 16.4L21 21' }]],
      x: [['path', { d: 'M6 6l12 12M18 6L6 18' }]],
      star: [['path', { d: 'M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.6 9.7l5.8-.8z', 'data-shape': 'star' }]],
      refresh: [['path', { d: 'M20 5v5h-5' }], ['path', { d: 'M19.4 10A8 8 0 1 0 20 14' }]],
      external: [['path', { d: 'M14 4h6v6M20 4l-8.5 8.5M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4' }]],
      check: [['path', { d: 'M5 12.5l4.5 4.5L19 7' }]],
      copy: [['rect', { x: 9, y: 9, width: 11, height: 11, rx: 2 }], ['path', { d: 'M5 15V6a2 2 0 0 1 2-2h9' }]],
      arrowLeft: [['path', { d: 'M19 12H5M11 6l-6 6 6 6' }]],
      chevronRight: [['path', { d: 'M9 5l7 7-7 7' }]],
      download: [['path', { d: 'M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14' }]],
      trash: [['path', { d: 'M4 7h16M9 7V4.5h6V7M6.5 7l1 12.5h9l1-12.5M10 11v5M14 11v5' }]],
      alert: [['path', { d: 'M12 4.5l9 15.5H3zM12 10v4.5M12 17.2v.3' }]],
      spark: [['path', { d: 'M12 3l1.8 5.4L19 10l-5.2 1.6L12 17l-1.8-5.4L5 10l5.2-1.6z' }]],
    };

    function Icon(props) {
      var name = props && props.name;
      var size = (props && props.size) || 16;
      var shapes = ICON_PATHS[name] || [];
      var children = shapes.map(function (entry, index) {
        var tag = entry[0];
        var raw = entry[1];
        var attrs = { key: index };
        for (var k in raw) {
          if (!Object.prototype.hasOwnProperty.call(raw, k)) continue;
          if (k === 'data-shape') continue;
          attrs[k] = raw[k];
        }
        if (raw['data-shape'] === 'star') {
          attrs.fill = props && props.fill ? 'currentColor' : 'none';
        }
        return h(tag, attrs);
      });
      return h('svg', {
        'aria-hidden': 'true',
        focusable: 'false',
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.8,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        className: 'sm-icon',
      }, children);
    }

    function Spinner() {
      return h('span', { className: 'sm-spin', 'aria-hidden': 'true' });
    }

    function BrandMark() {
      return h('svg', { 'aria-hidden': 'true', focusable: 'false', width: 32, height: 32, viewBox: '0 0 36 36', fill: 'none', className: 'sm-brand-mark' },
        h('path', { d: 'M5.5 9.2 Q5.5 7 7.8 7 H28.2 Q30.5 7 30.5 9.2 V14 a3.125 3.125 0 0 1 -6.25 0 a3.125 3.125 0 0 1 -6.25 0 a3.125 3.125 0 0 1 -6.25 0 a3.125 3.125 0 0 1 -6.25 0 Z', fill: '#c2703d' }),
        h('rect', { x: 9, y: 19.5, width: 18, height: 11.5, rx: 2.4, fill: '#24443a' }),
        h('path', { d: 'M18 21.6 l1.25 2.75 2.75 1.25 -2.75 1.25 -1.25 2.75 -1.25 -2.75 -2.75 -1.25 2.75 -1.25 Z', fill: '#fff7ee' })
      );
    }

    /* ------------------------------------------------------------------ styles */

    var CSS = `
.sm-root,.sm-root *{box-sizing:border-box}
.sm-root{--sm-accent:color-mix(in srgb,#b8622c 68%,var(--dsw-alias-label-primary,#1c1a16));--sm-ink:var(--dsw-alias-label-primary,#1c1a16);--sm-ink-2:var(--dsw-alias-label-secondary,#4a453c);--sm-ink-3:color-mix(in srgb,var(--dsw-alias-label-tertiary,#675f51) 40%,var(--dsw-alias-label-secondary,#4a453c));--sm-line:var(--dsw-alias-border-l2,rgba(60,45,30,.12));--sm-line-strong:var(--dsw-alias-border-l3,rgba(60,45,30,.22));--sm-card:color-mix(in srgb,#c2703d 3%,var(--dsw-alias-bg-layer-1,#ffffff));--sm-card-hover:color-mix(in srgb,#c2703d 7%,var(--dsw-alias-bg-layer-1,#ffffff));--sm-sunken:color-mix(in srgb,#c2703d 6%,var(--dsw-alias-bg-base,#fbfaf7));--sm-accent-soft:color-mix(in srgb,#c2703d 13%,transparent);--sm-accent-line:color-mix(in srgb,#c2703d 36%,transparent);--sm-hover:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.045));--sm-green:var(--dsw-alias-state-success-primary,#3f7a56);--sm-green-soft:color-mix(in srgb,var(--dsw-alias-state-success-primary,#3f7a56) 14%,transparent);--sm-amber:var(--dsw-alias-state-warn-primary,#8a5a12);--sm-amber-soft:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#8a5a12) 14%,transparent);--sm-red:var(--dsw-alias-state-error-primary,#b3261e);--sm-red-soft:color-mix(in srgb,var(--dsw-alias-state-error-primary,#b3261e) 11%,transparent);--sm-solid:#a3562a;--sm-solid-hover:#8a4620;--sm-solid-ink:#fff8ef;--sm-shadow:var(--dsw-shadow-lv1,0 8px 24px rgba(60,40,20,.10));--sm-serif:"Iowan Old Style","Palatino Linotype","Songti SC","Noto Serif SC","Source Han Serif SC","STSong",Georgia,serif;--sm-mono:ui-monospace,"SFMono-Regular",Consolas,"Cascadia Mono",Menlo,monospace;container-type:inline-size;container-name:sm;display:flex;flex-direction:column;gap:20px;padding:2px 0 44px;min-width:0;color:var(--sm-ink);font-family:inherit;font-size:14px;line-height:1.5;text-align:left}
.sm-mainpage{display:flex;width:100%;height:100%;min-width:0;min-height:0;overflow:hidden;color:var(--dsw-alias-label-primary,#1c1a16);background:var(--dsw-alias-bg-base,#fbfaf7)}
.sm-mainpage-scroll{flex:1 1 auto;min-width:0;min-height:0;overflow:auto;scrollbar-gutter:stable}
.sm-mainpage-inner{box-sizing:border-box;width:100%;max-width:calc(960px + 2 * clamp(24px,4vw,48px));min-height:100%;margin:0 auto;padding:26px clamp(24px,4vw,48px) 40px}
.sm-nav-icon{display:block;flex:none}
@media (max-width:767px){.sm-mainpage-inner{padding:20px 20px 32px}}
.sm-root button{font:inherit;color:inherit;cursor:pointer;margin:0}
.sm-root button:disabled{cursor:default}
.sm-root a{color:inherit;text-decoration:none}
.sm-root :focus-visible{outline:2px solid var(--sm-accent);outline-offset:2px;border-radius:6px}
.sm-root input::placeholder{color:var(--sm-ink-3);opacity:1}
.sm-icon{flex:none;display:block}
.sm-flex-spacer{flex:1 1 auto}
@keyframes sm-spin-kf{to{transform:rotate(360deg)}}
.sm-spin{display:inline-block;width:13px;height:13px;flex:none;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:sm-spin-kf .8s linear infinite}
@keyframes sm-pulse-kf{0%,100%{opacity:.55}50%{opacity:.9}}
@keyframes sm-shimmer-kf{0%{background-position:200% 0}100%{background-position:-200% 0}}

/* top bar */
.sm-market-notice{display:flex;align-items:flex-start;gap:9px;margin:0;padding:11px 14px;border:1px solid color-mix(in srgb,var(--sm-amber) 38%,transparent);border-left:4px solid var(--sm-amber);border-radius:12px;background:var(--sm-amber-soft);color:var(--sm-ink);font-size:13.5px;font-weight:700;line-height:1.6;letter-spacing:.01em}
.sm-market-notice::before{content:"!";display:inline-flex;align-items:center;justify-content:center;flex:none;width:18px;height:18px;margin-top:1px;border-radius:50%;background:var(--sm-ink);color:var(--dsw-alias-bg-layer-1,#fff);font-family:var(--sm-mono);font-size:12px;font-weight:800;line-height:1}
.sm-topbar{display:flex;align-items:center;justify-content:space-between;gap:10px 14px;flex-wrap:wrap}
.sm-brand{display:flex;align-items:center;gap:10px;min-width:0}
.sm-brand-mark{flex:none;display:block;border-radius:10px;background:var(--sm-accent-soft)}
.sm-brand-text{display:flex;flex-direction:column;min-width:0;line-height:1.25}
.sm-brand-text strong{font-size:16px;font-weight:700;letter-spacing:.01em;color:var(--sm-ink)}
.sm-brand-text span{font-size:12px;color:var(--sm-ink-2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sm-topbar-right{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.sm-tabs{display:inline-flex;align-items:center;gap:2px;padding:3px;border-radius:11px;background:var(--sm-sunken);border:1px solid var(--sm-line)}
.sm-tab-btn{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 12px;border:0;border-radius:8px;background:transparent;color:var(--sm-ink-2);font-size:13px;font-weight:600;white-space:nowrap;transition:background .15s ease,color .15s ease}
.sm-tab-btn:hover{color:var(--sm-ink)}
.sm-tab-btn[data-active="true"]{background:var(--dsw-alias-bg-layer-1,#fff);color:var(--sm-ink);box-shadow:0 1px 2px rgba(40,25,10,.14)}
.sm-tab-count{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:var(--sm-accent-soft);color:var(--sm-accent);font-size:11px;font-weight:700;font-variant-numeric:tabular-nums}

/* buttons */
.sm-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:34px;padding:0 13px;border-radius:10px;border:1px solid transparent;background:transparent;color:var(--sm-ink);font-size:13px;font-weight:600;line-height:1;white-space:nowrap;transition:background .15s ease,border-color .15s ease,color .15s ease,transform .12s ease}
.sm-btn:active{transform:translateY(1px)}
.sm-btn[disabled]{opacity:.6}
.sm-btn-sm{height:30px;padding:0 10px;border-radius:9px;font-size:12.5px;gap:5px}
.sm-btn-primary{background:var(--sm-solid);color:var(--sm-solid-ink);border-color:rgba(60,25,5,.25);box-shadow:0 1px 2px rgba(60,30,10,.18)}
.sm-btn-primary:hover:not([disabled]){background:var(--sm-solid-hover);color:var(--sm-solid-ink)}
.sm-btn-primary:focus-visible{outline-color:var(--sm-solid)}
.sm-btn-ghost{background:transparent;color:var(--sm-ink-2);border-color:var(--sm-line)}
.sm-btn-ghost:hover:not([disabled]){background:var(--sm-hover);color:var(--sm-ink);border-color:var(--sm-line-strong)}
.sm-btn-soft{background:var(--sm-card);color:var(--sm-ink);border-color:var(--sm-line)}
.sm-btn-soft:hover:not([disabled]){background:var(--sm-card-hover);border-color:var(--sm-line-strong)}
.sm-btn-ok{background:var(--sm-green-soft);color:var(--sm-green);border-color:color-mix(in srgb,var(--sm-green) 30%,transparent)}
.sm-btn-ok:hover:not([disabled]){background:var(--sm-green-soft);color:var(--sm-green);filter:brightness(.97)}
.sm-btn-danger-soft{background:transparent;color:var(--sm-red);border-color:color-mix(in srgb,var(--sm-red) 28%,transparent)}
.sm-btn-danger-soft:hover:not([disabled]){background:var(--sm-red-soft)}
.sm-btn-danger{background:var(--sm-red,#b3261e);color:#fff;border-color:transparent}
.sm-btn-danger:hover:not([disabled]){filter:brightness(.93)}
.sm-btn-danger:focus-visible{outline-color:var(--sm-red,#b3261e)}
.sm-link-btn{display:inline-flex;align-items:center;gap:4px;height:28px;padding:0 6px;border:0;border-radius:7px;background:transparent;color:var(--sm-ink-2);font-size:12.5px;font-weight:600;white-space:nowrap}
.sm-link-btn:hover{color:var(--sm-accent);background:var(--sm-hover)}
a.sm-link-btn{display:inline-flex;align-items:center}

/* hero */
.sm-hero{position:relative;overflow:hidden;display:flex;flex-direction:column;gap:16px;padding:22px 22px 20px;border-radius:18px;border:1px solid var(--sm-accent-line);background:linear-gradient(135deg,color-mix(in srgb,#c2703d 17%,var(--dsw-alias-bg-layer-1,#fff)) 0%,color-mix(in srgb,#c2703d 6%,var(--dsw-alias-bg-layer-1,#fff)) 46%,color-mix(in srgb,#6f7a3c 12%,var(--dsw-alias-bg-layer-1,#fff)) 100%)}
.sm-hero::after{content:"";position:absolute;inset:0;pointer-events:none;background-image:radial-gradient(color-mix(in srgb,#7a4a22 26%,transparent) 1px,transparent 1.3px);background-size:13px 13px;opacity:.28;mask-image:linear-gradient(100deg,transparent 35%,rgba(0,0,0,.9) 100%);-webkit-mask-image:linear-gradient(100deg,transparent 35%,rgba(0,0,0,.9) 100%)}
.sm-hero>*{position:relative;z-index:1}
.sm-eyebrow{display:inline-block;font-size:11px;font-weight:700;letter-spacing:.14em;color:var(--sm-accent)}
.sm-hero-title{margin:8px 0 0;font-family:var(--sm-serif);font-size:clamp(23px,3vw,33px);font-weight:700;line-height:1.22;letter-spacing:.005em;color:var(--sm-ink);text-wrap:balance}
.sm-hero-lead{margin:8px 0 0;max-width:56ch;font-size:13.5px;line-height:1.65;color:var(--sm-ink-2)}
.sm-stats{display:flex;flex-wrap:wrap;gap:8px;margin:0;padding:0}
.sm-stat{display:flex;align-items:baseline;gap:6px;margin:0;padding:5px 11px;border-radius:10px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1,#fff) 72%,transparent);border:1px solid var(--sm-accent-line)}
.sm-stat-num{font-family:var(--sm-serif);font-size:17px;font-weight:700;color:var(--sm-ink);font-variant-numeric:tabular-nums}
.sm-stat-label{font-size:12px;color:var(--sm-ink-2)}

/* dock */
.sm-dock{display:flex;flex-direction:column;gap:11px;padding:13px;border-radius:16px;background:var(--sm-sunken);border:1px solid var(--sm-line)}
.sm-search{position:relative;display:flex;align-items:center;gap:8px;height:42px;padding:0 10px 0 12px;border-radius:11px;background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--sm-line);transition:border-color .15s ease,box-shadow .15s ease}
.sm-search:focus-within{border-color:var(--sm-accent);box-shadow:0 0 0 3px var(--sm-accent-soft)}
.sm-search-icon{display:inline-flex;color:var(--sm-ink-3)}
.sm-search-input{flex:1 1 auto;min-width:0;height:100%;border:0;outline:0;background:transparent;color:var(--sm-ink);font:inherit;font-size:14px}
.sm-search-input::-webkit-search-cancel-button,.sm-search-input::-webkit-search-decoration{-webkit-appearance:none;appearance:none;display:none}
.sm-kbd{flex:none;display:inline-flex;align-items:center;justify-content:center;min-width:22px;height:22px;padding:0 6px;border-radius:6px;border:1px solid var(--sm-line);background:var(--sm-sunken);color:var(--sm-ink-2);font-family:var(--sm-mono);font-size:12px;line-height:1}
.sm-search-clear{flex:none;display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border:0;border-radius:7px;background:transparent;color:var(--sm-ink-2)}
.sm-search-clear:hover{background:var(--sm-hover);color:var(--sm-ink)}
.sm-dock-row{display:flex;align-items:center;justify-content:space-between;gap:8px 12px;flex-wrap:wrap}
.sm-seg{display:inline-flex;flex-wrap:wrap;align-items:center;gap:2px;padding:3px;border-radius:11px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1,#fff) 62%,transparent);border:1px solid var(--sm-line)}
.sm-seg-btn{height:27px;padding:0 10px;border:0;border-radius:8px;background:transparent;color:var(--sm-ink-2);font-size:12.5px;font-weight:600;white-space:nowrap;transition:background .15s ease,color .15s ease}
.sm-seg-btn:hover{color:var(--sm-ink)}
.sm-seg-btn[data-active="true"]{background:var(--sm-solid);color:var(--sm-solid-ink)}
.sm-sort{display:inline-flex;align-items:center;gap:6px;min-width:0}
.sm-sort-label{font-size:12px;color:var(--sm-ink-2);white-space:nowrap}
.sm-select{height:30px;padding:0 8px;border-radius:9px;border:1px solid var(--sm-line);background:var(--dsw-alias-bg-layer-1,#fff);color:var(--sm-ink);font:inherit;font-size:12.5px;font-weight:600}
.sm-chips{display:flex;flex-wrap:wrap;gap:6px}
.sm-chip{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 10px;border-radius:9px;border:1px solid var(--sm-line);background:transparent;color:var(--sm-ink-2);font-size:12.5px;font-weight:600;white-space:nowrap;transition:background .15s ease,border-color .15s ease,color .15s ease}
.sm-chip:hover{background:var(--sm-hover);color:var(--sm-ink)}
.sm-chip[data-active="true"]{background:var(--sm-accent-soft);border-color:var(--sm-accent-line);color:var(--sm-ink)}
.sm-chip-count{font-size:11px;font-weight:600;color:var(--sm-ink-3);font-variant-numeric:tabular-nums}
.sm-chip[data-active="true"] .sm-chip-count{color:var(--sm-accent)}

/* sections */
.sm-view{display:flex;flex-direction:column;gap:20px;min-width:0}
.sm-section{display:flex;flex-direction:column;gap:10px;min-width:0}
.sm-section-head{display:flex;flex-direction:column;gap:2px}
.sm-section-title{margin:0;font-size:15.5px;font-weight:700;letter-spacing:.01em;color:var(--sm-ink)}
.sm-section-sub{margin:0;font-size:12.5px;color:var(--sm-ink-2)}
.sm-strip{display:flex;gap:10px;overflow-x:auto;padding:2px 2px 8px;margin:0 -2px;scroll-snap-type:x proximity;scrollbar-width:thin;scrollbar-color:var(--sm-line-strong) transparent}
.sm-strip::-webkit-scrollbar{height:6px}
.sm-strip::-webkit-scrollbar-thumb{background:var(--sm-line-strong);border-radius:3px}
.sm-strip::-webkit-scrollbar-track{background:transparent}
.sm-trend-card{flex:0 0 214px;scroll-snap-align:start;display:flex;flex-direction:column;align-items:flex-start;gap:5px;padding:13px 14px;border-radius:13px;border:1px solid var(--sm-line);background:var(--sm-card);text-align:left;transition:background .15s ease,border-color .15s ease,transform .15s ease}
.sm-trend-card:hover{background:var(--sm-card-hover);border-color:var(--sm-accent-line);transform:translateY(-1px)}
.sm-trend-rank{font-family:var(--sm-mono);font-size:11.5px;font-weight:700;color:var(--sm-accent);letter-spacing:.02em}
.sm-trend-name{font-size:13.5px;font-weight:700;color:var(--sm-ink);max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sm-trend-copy{font-size:12.5px;line-height:1.5;color:var(--sm-ink-2);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.sm-trend-metric{margin-top:auto;padding-top:3px;font-size:11.5px;font-weight:600;color:var(--sm-ink-2);white-space:nowrap}
.sm-col-card{flex:0 0 258px;scroll-snap-align:start;display:flex;flex-direction:column;align-items:flex-start;gap:6px;padding:14px 15px;border-radius:14px;border:1px solid var(--sm-line);background:var(--sm-card);text-align:left;transition:background .15s ease,border-color .15s ease,transform .15s ease}
.sm-col-card:hover{background:var(--sm-card-hover);border-color:var(--sm-accent-line);transform:translateY(-1px)}
.sm-col-badge{display:inline-flex;align-items:center;height:20px;padding:0 8px;border-radius:6px;background:var(--sm-accent-soft);color:var(--sm-accent);font-size:11px;font-weight:700;letter-spacing:.04em}
.sm-col-name{font-size:14.5px;font-weight:700;color:var(--sm-ink);line-height:1.35}
.sm-col-desc{font-size:12.5px;line-height:1.55;color:var(--sm-ink-2);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.sm-col-foot{margin-top:auto;padding-top:4px;font-size:11.5px;color:var(--sm-ink-2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}

/* results */
.sm-results{display:flex;flex-direction:column;gap:12px;min-width:0}
.sm-results-head{display:flex;align-items:flex-end;justify-content:space-between;gap:6px 16px;flex-wrap:wrap}
.sm-results-title{margin:0;font-family:var(--sm-serif);font-size:19px;font-weight:700;color:var(--sm-ink);line-height:1.3}
.sm-note{margin:0;font-size:12.5px;line-height:1.55;color:var(--sm-ink-2)}
.sm-note-warn{margin:0;padding:8px 11px;border-radius:10px;background:var(--sm-amber-soft);color:var(--sm-ink);font-size:12.5px;line-height:1.55}
.sm-cache-notice{display:flex;align-items:center;justify-content:space-between;gap:8px 12px;flex-wrap:wrap}
.sm-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(248px,1fr));gap:12px;align-items:stretch}
.sm-card{position:relative;display:flex;flex-direction:column;gap:8px;min-width:0;padding:14px 15px 12px;border-radius:14px;border:1px solid var(--sm-line);background:var(--sm-card);cursor:pointer;transition:background .15s ease,border-color .15s ease,transform .15s ease,box-shadow .15s ease}
.sm-card:hover{background:var(--sm-card-hover);border-color:var(--sm-accent-line);transform:translateY(-1px);box-shadow:var(--sm-shadow)}
.sm-card[data-installed="true"]{border-color:color-mix(in srgb,var(--sm-green) 26%,var(--sm-line))}
.sm-card .sm-card-cat,.sm-card .sm-fav,.sm-card .sm-card-actions{position:relative;z-index:2}
.sm-card-kicker{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0;font-size:12px;line-height:1.35}
.sm-card-cat{border:0;background:transparent;padding:0;color:var(--sm-accent);font-size:12px;font-weight:700;letter-spacing:.01em;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.sm-card-cat:hover{text-decoration:underline;text-underline-offset:2px}
.sm-card-metric{flex:none;color:var(--sm-ink-2);font-weight:600;white-space:nowrap;font-variant-numeric:tabular-nums}
.sm-card-head{display:flex;align-items:flex-start;justify-content:space-between;gap:6px;min-width:0}
.sm-card-title{margin:0;font-size:15.5px;font-weight:700;line-height:1.4;min-width:0;word-break:break-word}
.sm-card-title-btn{border:0;background:transparent;padding:0;text-align:left;color:var(--sm-ink);font-weight:700;line-height:1.4;word-break:break-word}
.sm-card-title-btn::after{content:"";position:absolute;inset:0;z-index:1;border-radius:14px}
.sm-card-title-btn:focus-visible{outline:none}
.sm-card-title-btn:focus-visible::after{outline:2px solid var(--sm-accent);outline-offset:2px}
.sm-card-title-btn:hover{color:var(--sm-accent)}
.sm-fav{flex:none;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;margin:-3px -5px 0 0;border:0;border-radius:8px;background:transparent;color:var(--sm-ink-3);transition:background .15s ease,color .15s ease}
.sm-fav:hover{background:var(--sm-hover);color:var(--sm-accent)}
.sm-fav[data-on="true"]{color:var(--sm-accent)}
.sm-card-value{margin:0;font-size:13px;line-height:1.6;color:var(--sm-ink-2);display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word}
.sm-card-fit{display:flex;align-items:flex-start;gap:6px;font-size:12px;line-height:1.5;color:var(--sm-ink-2);min-width:0}
.sm-fit-tag{flex:none;display:inline-flex;align-items:center;height:18px;padding:0 6px;border-radius:5px;background:var(--sm-accent-soft);color:var(--sm-accent);font-size:11px;font-weight:700;letter-spacing:.03em;margin-top:1px}
.sm-card-fit-text{min-width:0;display:-webkit-box;-webkit-line-clamp:1;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word}
.sm-card-actions{display:flex;align-items:center;gap:4px;margin-top:auto;padding-top:8px;flex-wrap:wrap}
.sm-card-actions .sm-btn{margin-right:2px}
.sm-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:36px 22px;border-radius:16px;border:1px dashed var(--sm-line-strong);background:var(--sm-sunken);text-align:center}
.sm-empty-icon{display:inline-flex;align-items:center;justify-content:center;width:42px;height:42px;border-radius:12px;background:var(--sm-accent-soft);color:var(--sm-accent);margin-bottom:2px}
.sm-empty-title{margin:0;font-size:15px;font-weight:700;color:var(--sm-ink)}
.sm-empty-hint{margin:0;max-width:46ch;font-size:13px;line-height:1.65;color:var(--sm-ink-2)}
.sm-empty .sm-btn{margin-top:6px}
.sm-loadmore{display:flex;align-items:center;justify-content:center;gap:12px;padding-top:2px}
.sm-loadmore-count{font-size:12px;color:var(--sm-ink-2);font-variant-numeric:tabular-nums}

/* skeleton */
.sm-skel{border-radius:14px;border:1px solid var(--sm-line);background:linear-gradient(100deg,var(--sm-sunken) 30%,color-mix(in srgb,#c2703d 10%,var(--dsw-alias-bg-layer-1,#fff)) 50%,var(--sm-sunken) 70%);background-size:200% 100%;animation:sm-shimmer-kf 1.5s linear infinite}
.sm-skel-hero{height:150px;border-radius:18px}
.sm-skel-dock{height:110px;border-radius:16px}
.sm-skel-card{height:196px}
.sm-skel-row{height:92px}
.sm-sr-only{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}

/* detail */
.sm-crumb-row{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.sm-back{display:inline-flex;align-items:center;gap:5px;height:30px;padding:0 10px 0 7px;border:0;border-radius:9px;background:transparent;color:var(--sm-ink-2);font-size:13px;font-weight:600}
.sm-back:hover{background:var(--sm-hover);color:var(--sm-ink)}
.sm-detail-hero{display:flex;flex-direction:column;gap:10px;padding:20px 22px;border-radius:18px;border:1px solid var(--sm-accent-line);background:linear-gradient(135deg,color-mix(in srgb,#c2703d 15%,var(--dsw-alias-bg-layer-1,#fff)) 0%,color-mix(in srgb,#c2703d 5%,var(--dsw-alias-bg-layer-1,#fff)) 55%,color-mix(in srgb,#6f7a3c 10%,var(--dsw-alias-bg-layer-1,#fff)) 100%)}
.sm-detail-pills{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.sm-pill{display:inline-flex;align-items:center;gap:4px;height:22px;padding:0 8px;border-radius:7px;border:1px solid var(--sm-line);background:color-mix(in srgb,var(--dsw-alias-bg-layer-1,#fff) 66%,transparent);color:var(--sm-ink-2);font-size:11.5px;font-weight:600;white-space:nowrap;line-height:1;max-width:100%}
button.sm-pill:hover{color:var(--sm-ink);border-color:var(--sm-accent-line)}
.sm-pill-accent{background:var(--sm-accent-soft);border-color:var(--sm-accent-line);color:var(--sm-accent)}
.sm-pill-green{background:var(--sm-green-soft);border-color:color-mix(in srgb,var(--sm-green) 28%,transparent);color:var(--sm-green)}
.sm-pill-amber{background:var(--sm-amber-soft);border-color:color-mix(in srgb,var(--sm-amber) 30%,transparent);color:var(--sm-amber)}
.sm-pill-yellow{background:var(--sm-amber-soft);border-color:color-mix(in srgb,var(--sm-amber) 30%,transparent);color:var(--sm-amber)}
.sm-pill-white{background:#fff;border-color:rgba(45,43,39,.22);color:#2d2b27}
.sm-pill-red{background:var(--sm-red-soft);border-color:color-mix(in srgb,var(--sm-red) 28%,transparent);color:var(--sm-red)}
.sm-detail-title{margin:4px 0 0;font-family:var(--sm-serif);font-size:clamp(24px,3.2vw,34px);font-weight:700;line-height:1.2;color:var(--sm-ink);word-break:break-word}
.sm-detail-name-original{margin:2px 0 0;font-size:12.5px;line-height:1.4;color:var(--sm-ink-3,var(--sm-ink-2));word-break:break-word}
.sm-translated-note{font-size:12px;color:var(--sm-ink-2);opacity:.9}
.sm-detail-value{margin:0;font-size:15px;line-height:1.65;color:var(--sm-ink);max-width:70ch}
.sm-detail-fit{display:flex;align-items:flex-start;gap:6px;margin:0;font-size:13px;line-height:1.55;color:var(--sm-ink-2);max-width:66ch}
.sm-permission-section{gap:8px}
.sm-permission-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.sm-permission-scope{margin:0;font-size:14px;line-height:1.65;color:var(--sm-ink);max-width:72ch}
.sm-permission-note{margin:0}

/* install panel */
.sm-panel{display:flex;flex-direction:column;gap:12px;padding:16px 18px;border-radius:16px;border:1px solid var(--sm-line);background:var(--sm-card)}
.sm-panel-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px 18px;flex-wrap:wrap}
.sm-panel-heading{flex:1 1 280px;min-width:0}
.sm-panel-title{margin:0;font-size:15px;font-weight:700;color:var(--sm-ink)}
.sm-panel-hint{margin:4px 0 0;max-width:62ch;font-size:13px;line-height:1.65;color:var(--sm-ink-2)}
.sm-panel-actions{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.sm-panel-links{display:flex;flex-wrap:wrap;align-items:center;gap:2px 4px;margin:-4px 0 0}
.sm-panel-links .sm-link-btn{padding:0 6px}
.sm-status-box{display:flex;flex-direction:column;gap:6px;padding:10px 12px;border-radius:11px;background:var(--sm-sunken);border:1px solid var(--sm-line)}
.sm-status-line{display:flex;align-items:center;flex-wrap:wrap;gap:5px 7px;font-size:12.5px;line-height:1.5;color:var(--sm-ink-2);min-width:0}
.sm-status-label{flex:none;color:var(--sm-ink-2);font-weight:600}
.sm-status-note{margin:0;font-size:12.5px;line-height:1.6;color:var(--sm-ink-2);max-width:72ch}
.sm-monopath{font-family:var(--sm-mono);font-size:11.5px;line-height:1.5;padding:1px 5px;border-radius:5px;background:var(--sm-accent-soft);color:var(--sm-ink);word-break:break-all}
.sm-confirm{display:flex;align-items:center;flex-wrap:wrap;gap:8px 10px;padding:10px 12px;border-radius:11px;background:var(--sm-red-soft);border:1px solid color-mix(in srgb,var(--sm-red) 26%,transparent)}
.sm-confirm-text{flex:1 1 240px;display:flex;flex-direction:column;gap:2px;min-width:0;font-size:12.5px;line-height:1.55;color:var(--sm-ink)}
.sm-confirm-text strong{font-weight:700}
.sm-confirm-text span{color:var(--sm-ink-2)}

/* detail two-column */
.sm-cols{display:grid;grid-template-columns:minmax(0,1fr) 292px;gap:18px;align-items:start}
.sm-main-col{display:flex;flex-direction:column;gap:18px;min-width:0}
.sm-side-col{display:flex;flex-direction:column;gap:12px;min-width:0}
.sm-prose{padding:16px 18px;border-radius:14px;border:1px solid var(--sm-line);background:var(--sm-card)}
.sm-prose-title{margin:0 0 8px;font-family:var(--sm-serif);font-size:16.5px;font-weight:700;color:var(--sm-ink);line-height:1.35}
.sm-prose p{margin:0;font-size:13.5px;line-height:1.75;color:var(--sm-ink-2);word-break:break-word}
.sm-points{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.sm-point{display:flex;gap:8px;font-size:13.5px;line-height:1.7;color:var(--sm-ink-2);word-break:break-word}
.sm-point::before{content:"";flex:none;width:5px;height:5px;margin-top:9px;border-radius:50%;background:var(--sm-accent)}
.sm-fit-list{display:flex;flex-wrap:wrap;gap:6px}
.sm-fit-item{display:inline-flex;align-items:center;padding:4px 10px;border-radius:8px;background:var(--sm-accent-soft);color:var(--sm-ink);font-size:12.5px;line-height:1.5}
.sm-facts{padding:14px 16px;border-radius:14px;border:1px solid var(--sm-line);background:var(--sm-card)}
.sm-facts-title{margin:0 0 8px;font-size:13px;font-weight:700;letter-spacing:.03em;color:var(--sm-ink)}
.sm-facts-list{margin:0;padding:0}
.sm-fact-row{display:grid;grid-template-columns:62px minmax(0,1fr);gap:8px;padding:7px 0;margin:0;border-top:1px solid var(--sm-line);font-size:12.5px;line-height:1.55}
.sm-fact-row:first-child{border-top:0;padding-top:2px}
.sm-fact-row:last-child{padding-bottom:2px}
.sm-fact-row dt{margin:0;color:var(--sm-ink-2);font-weight:600;white-space:nowrap}
.sm-fact-row dd{margin:0;color:var(--sm-ink);min-width:0;word-break:break-word}
.sm-fact-links{display:flex;flex-wrap:wrap;gap:2px 10px;align-items:center}
.sm-fact-link{display:inline-flex;align-items:center;gap:3px;color:var(--sm-accent);font-weight:600;font-size:12.5px}
.sm-fact-link:hover{text-decoration:underline;text-underline-offset:2px}
.sm-related-item{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;padding:8px 0;border:0;border-top:1px solid var(--sm-line);background:transparent;text-align:left}
.sm-facts-title + .sm-related-item{border-top:0;padding-top:2px}
.sm-related-item:hover .sm-related-name{color:var(--sm-accent)}
.sm-related-text{display:flex;flex-direction:column;gap:1px;min-width:0;flex:1 1 auto}
.sm-related-name{font-size:13px;font-weight:700;color:var(--sm-ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sm-related-copy{font-size:12px;line-height:1.5;color:var(--sm-ink-2);display:-webkit-box;-webkit-line-clamp:1;-webkit-box-orient:vertical;overflow:hidden}
.sm-related-arrow{flex:none;color:var(--sm-ink-3);display:inline-flex}

/* collection */
.sm-col-hero{display:flex;flex-direction:column;gap:8px;padding:20px 22px;border-radius:18px;border:1px solid var(--sm-accent-line);background:linear-gradient(135deg,color-mix(in srgb,#6f7a3c 15%,var(--dsw-alias-bg-layer-1,#fff)) 0%,color-mix(in srgb,#c2703d 8%,var(--dsw-alias-bg-layer-1,#fff)) 100%)}
.sm-col-title{margin:2px 0 0;font-family:var(--sm-serif);font-size:clamp(23px,3vw,32px);font-weight:700;line-height:1.22;color:var(--sm-ink);word-break:break-word}
.sm-col-lead{margin:0;max-width:66ch;font-size:13.5px;line-height:1.7;color:var(--sm-ink-2)}
.sm-collection-list{display:flex;flex-direction:column;border-radius:16px;border:1px solid var(--sm-line);background:var(--sm-card);overflow:hidden}
.sm-col-row{display:flex;align-items:flex-start;gap:12px;padding:14px 16px;border-top:1px solid var(--sm-line);cursor:pointer;transition:background .15s ease}
.sm-col-row:first-child{border-top:0}
.sm-col-row:hover{background:var(--sm-card-hover)}
.sm-col-index{flex:none;width:26px;padding-top:2px;font-family:var(--sm-mono);font-size:12.5px;font-weight:700;color:var(--sm-accent)}
.sm-col-body{flex:1 1 auto;display:flex;flex-direction:column;gap:3px;min-width:0}
.sm-col-meta{font-size:12px;line-height:1.4;color:var(--sm-ink-2);font-weight:600}
.sm-col-meta b{color:var(--sm-accent);font-weight:700}
.sm-col-row-name{margin:0;font-size:15px;font-weight:700;line-height:1.4;color:var(--sm-ink);word-break:break-word}
.sm-col-row-copy{margin:0;font-size:13px;line-height:1.6;color:var(--sm-ink-2);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.sm-col-action{flex:none;display:flex;align-items:center;gap:6px;padding-top:2px}

/* installed */
.sm-inst-head-row{display:flex;align-items:flex-start;justify-content:space-between;gap:10px 16px;flex-wrap:wrap}
.sm-inst-heading{display:flex;flex-direction:column;gap:3px;min-width:0}
.sm-inst-title{margin:0;font-family:var(--sm-serif);font-size:20px;font-weight:700;line-height:1.3;color:var(--sm-ink)}
.sm-inst-sub{margin:0;max-width:70ch;font-size:12.5px;line-height:1.6;color:var(--sm-ink-2)}
.sm-inst-path{display:flex;flex-wrap:wrap;align-items:center;gap:4px 6px;max-width:none}
.sm-inst-path-label{color:var(--sm-ink-3)}
.sm-inst-path .sm-monopath{overflow-wrap:anywhere;word-break:break-all}
.sm-inst-list{display:flex;flex-direction:column;gap:10px}
.sm-inst-item{display:flex;flex-direction:column;gap:8px;padding:14px 16px;border-radius:14px;border:1px solid var(--sm-line);background:var(--sm-card)}
.sm-inst-top{display:flex;align-items:flex-start;justify-content:space-between;gap:8px 12px;flex-wrap:wrap}
.sm-inst-titles{flex:1 1 240px;min-width:0;display:flex;flex-direction:column;gap:3px}
.sm-inst-name{margin:0;font-size:15px;font-weight:700;line-height:1.4;color:var(--sm-ink);word-break:break-word;display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 8px}
.sm-inst-slug{font-family:var(--sm-mono);font-size:11.5px;font-weight:500;color:var(--sm-ink-2);background:var(--sm-sunken);padding:1px 5px;border-radius:5px;border:1px solid var(--sm-line)}
.sm-inst-desc{margin:0;font-size:13px;line-height:1.6;color:var(--sm-ink-2);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word}
.sm-inst-meta{display:flex;align-items:center;flex-wrap:wrap;gap:4px 7px;font-size:12.5px;line-height:1.55;color:var(--sm-ink-2);min-width:0}
.sm-inst-note{margin:0;font-size:12.5px;line-height:1.6;color:var(--sm-ink-2);max-width:76ch}
.sm-inst-actions{display:flex;align-items:center;flex-wrap:wrap;gap:6px;padding-top:2px}
.sm-dot{color:var(--sm-ink-3)}

/* toast (rendered as a sibling of .sm-root, so fixed positioning is viewport-relative) */
.sm-toast-wrap{position:fixed;left:50%;bottom:26px;transform:translateX(-50%);z-index:90;display:flex;flex-direction:column;align-items:center;gap:8px;width:min(92vw,540px);pointer-events:none}
.sm-toast{pointer-events:auto;display:flex;align-items:flex-start;gap:9px;width:100%;padding:11px 12px 11px 13px;border-radius:13px;border:1px solid var(--sm-line-strong);background:var(--dsw-alias-bg-layer-3,#ffffff);color:var(--dsw-alias-label-primary,#1c1a16);box-shadow:var(--dsw-shadow-lv1,0 10px 30px rgba(30,20,10,.2));font-size:13.5px;line-height:1.55;text-align:left}
.sm-toast[data-kind="err"]{border-left:3px solid var(--dsw-alias-state-error-primary,#b3261e)}
.sm-toast[data-kind="info"]{border-left:3px solid var(--dsw-alias-state-warn-primary,#8a5a12)}
.sm-toast[data-kind="ok"]{border-left:3px solid var(--dsw-alias-state-success-primary,#3f7a56)}
.sm-toast-icon{flex:none;display:inline-flex;margin-top:2px;color:var(--dsw-alias-state-success-primary,#3f7a56)}
.sm-toast[data-kind="err"] .sm-toast-icon{color:var(--dsw-alias-state-error-primary,#b3261e)}
.sm-toast[data-kind="info"] .sm-toast-icon{color:var(--dsw-alias-state-warn-primary,#8a5a12)}
.sm-toast-msg{flex:1 1 auto;min-width:0;word-break:break-word;color:var(--dsw-alias-label-primary,#1c1a16)}
.sm-toast-next{display:block;margin-top:2px;font-size:12.5px;color:var(--dsw-alias-label-secondary,#4a453c)}
.sm-toast-list{margin:4px 0 0;padding-left:18px;font-size:12.5px;color:var(--dsw-alias-label-secondary,#4a453c)}
.sm-toast-list li{margin:2px 0}
.sm-toast-details{margin-top:5px;font-size:12px;color:var(--dsw-alias-label-secondary,#4a453c)}
.sm-toast-details summary{cursor:pointer;font-weight:600}
.sm-toast-details span{display:block;margin-top:3px;font-family:ui-monospace,Consolas,monospace;font-size:11.5px;word-break:break-all;opacity:.9}
.sm-toast-close{flex:none;display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;margin:-2px -3px 0 0;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary,#4a453c)}
.sm-toast-close:hover{background:rgba(120,100,80,.14);color:var(--dsw-alias-label-primary,#1c1a16)}

/* pack as plugin */
.sm-pack-chooser{display:flex;flex-direction:column;gap:10px;margin-top:12px;padding-top:12px;border-top:1px dashed var(--sm-line)}
.sm-pack-loading{display:flex;align-items:center;gap:8px;padding:6px 2px;font-size:13px;color:var(--sm-ink-2)}
.sm-pack-error{display:flex;flex-direction:column;gap:4px;padding:10px 12px;border-radius:11px;background:var(--sm-red-soft);border:1px solid color-mix(in srgb,var(--sm-red) 26%,transparent);font-size:13px;color:var(--sm-ink)}
.sm-pack-error p{margin:0}
.sm-pack-bar{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px 12px}
.sm-pack-count{font-size:12.5px;font-weight:600;color:var(--sm-ink-2)}
.sm-part-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.sm-part{border:1px solid var(--sm-line);border-radius:11px;background:var(--sm-sunken);overflow:hidden}
.sm-part[data-checked="true"]{border-color:var(--sm-accent-line);background:var(--sm-card)}
.sm-part-head{display:flex;align-items:center;flex-wrap:wrap;gap:4px 10px;padding:8px 10px}
.sm-part-check{flex:1 1 200px;display:flex;align-items:center;gap:8px;min-width:0;cursor:pointer}
.sm-part-check input{flex:none;width:15px;height:15px;margin:0;accent-color:var(--sm-solid);cursor:pointer}
.sm-part-title{font-size:13.5px;font-weight:600;line-height:1.45;color:var(--sm-ink);word-break:break-word}
.sm-part-meta{flex:none;font-size:12px;color:var(--sm-ink-2);white-space:nowrap}
.sm-part-toggle{flex:none;white-space:nowrap}
.sm-part-body{margin:0;padding:10px 12px 12px;max-height:260px;overflow:auto;border-top:1px solid var(--sm-line);background:var(--sm-card);font-family:var(--sm-mono);font-size:12px;line-height:1.6;color:var(--sm-ink);white-space:pre-wrap;word-break:break-word}
.sm-pack-foot{display:flex;flex-direction:column;gap:8px;padding-top:2px}
.sm-pack-foot .sm-panel-hint{margin:0}
.sm-pack-done-line{margin:0;font-size:13px;font-weight:600;line-height:1.6;color:var(--sm-green)}
.sm-inst-done{display:flex;align-items:center;gap:6px;margin:0;font-size:13px;font-weight:600;line-height:1.55;color:var(--sm-green)}
.sm-inst-plugin{border-color:var(--sm-accent-line)}
.sm-col-pack{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px 14px;margin-top:4px;padding-top:12px;border-top:1px dashed var(--sm-line)}
.sm-col-pack-text{flex:1 1 260px;min-width:0}
.sm-col-pack-text .sm-panel-hint{margin:0}

@media (prefers-reduced-motion:reduce){
  .sm-root *{animation:none!important;transition:none!important;scroll-behavior:auto!important}
}
@container sm (max-width:880px){
  .sm-cols{grid-template-columns:minmax(0,1fr)}
  .sm-side-col{flex-direction:row;flex-wrap:wrap;align-items:flex-start}
  .sm-side-col>*{flex:1 1 260px}
}
@container sm (max-width:600px){
  .sm-hero,.sm-detail-hero,.sm-col-hero{padding:16px 15px;border-radius:15px}
  .sm-grid{grid-template-columns:minmax(0,1fr)}
  .sm-trend-card{flex-basis:190px}
  .sm-col-card{flex-basis:232px}
  .sm-panel{padding:14px}
  .sm-side-col>*{flex-basis:100%}
  .sm-col-row{flex-wrap:wrap}
  .sm-col-action{padding-left:38px}
  .sm-prose{padding:14px 14px}
}
`;

    /* ------------------------------------------------------------------ main component */

    function SkillMarket(props) {
      var t = typeof props.t === 'function' ? props.t : tFallback;
      function T(key, vars) { return tr(t, key, vars); }
      function permissionLevel(value) {
        if (value === null || value === undefined || value === '') return null;
        var level = Number(value);
        return Number.isInteger(level) && level >= 0 && level <= 5 ? level : null;
      }
      function permissionColorClass(level) {
        if (level === 0) return 'sm-pill-white';
        if (level === 1) return 'sm-pill-green';
        if (level === 5) return 'sm-pill-red';
        return 'sm-pill-yellow';
      }
      function permissionLabel(level) {
        return T('permission.badge', { level: level });
      }
      function permissionImpactLabel(level) {
        return T('permission.impact.' + level);
      }
      function renderPermissionPill(skill) {
        var level = permissionLevel(skill && skill.permissionLevel);
        if (level === null) return null;
        return h('span', { key: 'permission', className: 'sm-pill ' + permissionColorClass(level), title: T('permission.note') }, permissionLabel(level));
      }
      function renderPermissionSection(skill) {
        var level = permissionLevel(skill && skill.permissionLevel);
        var scope = skill && typeof skill.permissionScope === 'string' ? skill.permissionScope.trim() : '';
        if (level === null || scope === '') return null;
        return h('section', { key: 'permission-info', className: 'sm-prose sm-permission-section' },
          h('h2', { className: 'sm-prose-title' }, T('permission.scopeTitle')),
          h('div', { className: 'sm-permission-head' },
            h('span', { className: 'sm-pill ' + permissionColorClass(level) }, permissionLabel(level) + ' · ' + permissionImpactLabel(level)),
            h('span', { className: 'sm-note' }, T('permission.note'))
          ),
          h('p', { className: 'sm-permission-scope' }, scope),
          h('p', { className: 'sm-note sm-permission-note' }, T('permission.disclaimer'))
        );
      }
      var lang = detectLang();

      var rootRef = useRef(null);
      var searchRef = useRef(null);
      var mounted = useRef(true);
      var toastTimer = useRef(null);
      var composingRef = useRef(false);

      var routeState = useState({ view: 'directory' });
      var route = routeState[0], setRoute = routeState[1];
      var marketState = useState(readMarket);
      var market = marketState[0], setMarket = marketState[1];
      // false = Chinese display fields (default), true = upstream English copy.
      var originState = useState(false);
      var showOriginal = originState[0], setShowOriginal = originState[1];
      var catalogSeq = useRef(0);
      var catalogState = useState(null);
      var catalog = catalogState[0], setCatalog = catalogState[1];
      var infoState = useState(null);
      var catalogInfo = infoState[0], setCatalogInfo = infoState[1];
      var loadingState = useState(true);
      var catalogLoading = loadingState[0], setCatalogLoading = loadingState[1];
      var refreshState = useState(false);
      var refreshing = refreshState[0], setRefreshing = refreshState[1];
      var errorState = useState(null);
      var catalogError = errorState[0], setCatalogError = errorState[1];
      var instState = useState(null);
      var installed = instState[0], setInstalled = instState[1];
      var instErrState = useState(null);
      var installedError = instErrState[0], setInstalledError = instErrState[1];
      var instBusyState = useState(false);
      var installedBusy = instBusyState[0], setInstalledBusy = instBusyState[1];
      var probingState = useState(false);
      var probing = probingState[0], setProbing = probingState[1];

      var queryState = useState('');
      var query = queryState[0], setQuery = queryState[1];
      var sourceState = useState('all');
      var sourceFilter = sourceState[0], setSourceFilter = sourceState[1];
      var catState = useState('all');
      var categorySlug = catState[0], setCategorySlug = catState[1];
      var sortState = useState('rank');
      var sortBy = sortState[0], setSortBy = sortState[1];
      var limitState = useState(PAGE_SIZE);
      var visibleLimit = limitState[0], setVisibleLimit = limitState[1];
      var favState = useState(function () { return readFavorites(market); });
      var favorites = favState[0], setFavorites = favState[1];

      var busyInstallState = useState(null);
      var busyInstall = busyInstallState[0], setBusyInstall = busyInstallState[1];
      var busyUninstallState = useState(null);
      var busyUninstall = busyUninstallState[0], setBusyUninstall = busyUninstallState[1];
      var confirmState = useState(null);
      var uninstallConfirm = confirmState[0], setUninstallConfirm = confirmState[1];
      var toastState = useState(null);
      var toast = toastState[0], setToast = toastState[1];
      var busyPackState = useState(null);
      var busyPack = busyPackState[0], setBusyPack = busyPackState[1];
      var chooserState = useState(null);
      var chooser = chooserState[0], setChooser = chooserState[1];

      /* ---------------------------- data access */

      async function apiGet(path) {
        var res;
        try {
          res = await fetch(API + path, { headers: { Accept: 'application/json' }, cache: 'no-store' });
        } catch (error) {
          throw { code: 'local', message: T('error.local'), next: T('error.localNext'), detail: String((error && error.message) || error) };
        }
        var body = null;
        try { body = await res.json(); } catch (error) { body = null; }
        if (!res.ok || !body || body.ok !== true) throw apiError(body, res.status, lang);
        return body;
      }

      async function apiPost(path, payload) {
        var res;
        try {
          res = await fetch(API + path, {
            method: 'POST',
            headers: { 'content-type': 'application/json', Accept: 'application/json', 'x-skill-market': '1' },
            body: JSON.stringify(payload || {}),
          });
        } catch (error) {
          throw { code: 'local', message: T('error.local'), next: T('error.localNext'), detail: String((error && error.message) || error) };
        }
        var body = null;
        try { body = await res.json(); } catch (error) { body = null; }
        if (!res.ok || !body || body.ok !== true) throw apiError(body, res.status, lang);
        return body;
      }

      var showToast = useCallback(function (next) {
        if (toastTimer.current) { clearTimeout(toastTimer.current); toastTimer.current = null; }
        var value = Object.assign({ kind: 'ok' }, next, { id: Date.now() + Math.random() });
        setToast(value);
        if (value.kind === 'ok') {
          toastTimer.current = setTimeout(function () { if (mounted.current) setToast(null); }, 3600);
        }
      }, []);

      async function loadCatalog(force, forMarket) {
        var targetMarket = forMarket || market;
        var seq = catalogSeq.current + 1; catalogSeq.current = seq;
        if (force) setRefreshing(true); else setCatalogLoading(true);
        if (!force) setCatalogError(null);
        try {
          var body = await apiGet('/catalog?source=' + encodeURIComponent(targetMarket) + (force ? '&refresh=1' : ''));
          if (!mounted.current || seq !== catalogSeq.current) return null;
          setCatalog(body.catalog);
          setCatalogInfo({ source: body.source, savedAt: body.savedAt, stale: body.stale === true, warning: body.warning || '' });
          setCatalogError(null);
          if (force) showToast({ kind: 'ok', message: T('toast.refreshed') });
          return body;
        } catch (error) {
          if (!mounted.current || seq !== catalogSeq.current) return null;
          setCatalogError(error);
          if (force) showToast({ kind: 'err', message: error.message, next: error.next, detail: error.detail });
          return null;
        } finally {
          if (mounted.current && seq === catalogSeq.current) { if (force) setRefreshing(false); else setCatalogLoading(false); }
        }
      }

      async function loadInstalled() {
        if (mounted.current) setInstalledBusy(true);
        try {
          var body = await apiGet('/installed');
          if (!mounted.current) return;
          setInstalled({ entries: body.entries || [], skillsRoot: body.skillsRoot || '', pluginsRoot: body.pluginsRoot || '', probed: body.probed === true });
          setInstalledError(null);
        } catch (error) {
          if (!mounted.current) return;
          setInstalledError(error);
        } finally {
          if (mounted.current) setInstalledBusy(false);
        }
      }

      useEffect(function () {
        mounted.current = true;
        loadCatalog(false);
        loadInstalled();
        return function () {
          mounted.current = false;
          if (toastTimer.current) clearTimeout(toastTimer.current);
        };
      }, []);

      /* ---------------------------- actions */

      async function handleRefresh() {
        if (refreshing) return;
        await loadCatalog(true);
        await loadInstalled();
      }

      function renderCatalogNotice() {
        if (!(catalogInfo && catalogInfo.stale)) return null;
        var time = fmtTime(catalogInfo.savedAt, lang);
        var messageKey = market === 'qiaomu' ? 'note.cached.qiaomu' : 'note.cached';
        return h('div', { className: 'sm-note-warn sm-cache-notice', role: 'status' },
          h('span', null, T(messageKey, { time: time })),
          h('button', { type: 'button', className: 'sm-btn sm-btn-soft sm-btn-sm', onClick: handleRefresh, disabled: refreshing },
            refreshing ? h(Spinner) : h(Icon, { name: 'refresh', size: 13 }),
            h('span', null, T(refreshing ? 'action.refreshing' : 'action.refresh'))
          )
        );
      }

      async function handleProbe() {
        if (probing) return;
        setProbing(true);
        await loadInstalled();
        if (mounted.current) setProbing(false);
      }

      async function copyText(text) {
        try {
          if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            await navigator.clipboard.writeText(text);
            return true;
          }
        } catch (error) { /* fall through to execCommand */ }
        try {
          var ta = document.createElement('textarea');
          ta.value = text;
          ta.setAttribute('readonly', '');
          ta.style.position = 'fixed';
          ta.style.top = '-1000px';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          var ok = document.execCommand('copy');
          document.body.removeChild(ta);
          return ok === true;
        } catch (error) { return false; }
      }

      async function handleCopy(text, okKey) {
        var ok = await copyText(text);
        if (ok) showToast({ kind: 'ok', message: T(okKey || 'toast.copied') });
        else showToast({ kind: 'err', message: T('toast.copyFailed') });
      }

      async function handleDocOnly(skill) {
        if (skill.installCommand) { await handleCopy(skill.installCommand); return; }
        go({ view: 'skill', id: skill.id });
      }

      async function runInstall(id, sourceOverride) {
        if (busyInstall) return;
        if (!id) return;
        var source = sourceOverride || market;
        setBusyInstall(id);
        try {
          var body = await apiPost('/install', { id: id, source: source });
          if (!mounted.current) return;
          var entry = body.entry;
          var notes = Array.isArray(body.notes) ? body.notes : [];
          var installedMsg = body.updated ? T('toast.updated', { name: entry.name }) : T('toast.installed', { name: entry.name });
          var nextToast;
          if (entry.visible === false) {
            nextToast = { kind: 'info', message: T('toast.installedNotVisible', { name: entry.name }), next: T('installed.notVisibleHint'), list: notes };
          } else if (entry.visible === null) {
            nextToast = { kind: 'info', message: installedMsg, next: T('installed.notProbed'), list: notes };
          } else if (notes.length > 0) {
            nextToast = { kind: 'info', message: installedMsg, next: T('notice.partialTitle'), list: notes };
          } else {
            nextToast = { kind: 'ok', message: installedMsg };
          }
          await loadInstalled();
          showToast(nextToast);
        } catch (error) {
          showToast({ kind: 'err', message: error.message || T('toast.installFailed'), next: error.next, detail: error.detail });
        } finally {
          if (mounted.current) setBusyInstall(null);
        }
      }

      async function handleUninstall(entry) {
        if (busyUninstall) { showToast({ kind: 'info', message: T('toast.busyOther') }); return; }
        setBusyUninstall(entry.slug);
        try {
          await apiPost('/uninstall', { slug: entry.slug });
          if (!mounted.current) return;
          setUninstallConfirm(null);
          await loadInstalled();
          showToast({ kind: 'ok', message: T('toast.uninstalled', { name: entry.name || entry.slug }) });
        } catch (error) {
          showToast({ kind: 'err', message: error.message || T('toast.uninstallFailed'), next: error.next, detail: error.detail });
        } finally {
          if (mounted.current) setBusyUninstall(null);
        }
      }

      function packKeyForSkill(skill) { return 'pack:skill:' + (skill && skill.id ? skill.id : ''); }
      function packKeyForCollection(slug) { return 'pack:collection:' + (slug || ''); }

      function chooserAllSelected(data, selected) {
        var parts = (data && data.parts) || [];
        if (parts.length === 0) return false;
        for (var i = 0; i < parts.length; i += 1) { if (!selected || !selected[parts[i].id]) return false; }
        return true;
      }

      async function openChooser(skill) {
        if (!skill || !skill.id) return;
        setChooser({ skillId: skill.id, market: market, loading: true, error: null, data: null, selected: {}, open: {} });
        try {
          var body = await apiGet('/skill-parts?source=' + encodeURIComponent(market) + '&id=' + encodeURIComponent(skill.id));
          if (!mounted.current) return;
          setChooser(function (prev) {
            if (!prev || prev.skillId !== skill.id || prev.market !== market) return prev;
            var selected = {};
            var parts = body && Array.isArray(body.parts) ? body.parts : [];
            for (var i = 0; i < parts.length; i += 1) selected[parts[i].id] = true;
            return { skillId: skill.id, market: market, loading: false, error: null, data: body, selected: selected, open: {} };
          });
        } catch (error) {
          if (!mounted.current) return;
          setChooser(function (prev) {
            if (!prev || prev.skillId !== skill.id || prev.market !== market) return prev;
            return { skillId: skill.id, market: market, loading: false, error: { message: error.message, next: error.next, detail: error.detail }, data: null, selected: {}, open: {} };
          });
        }
      }

      function chooserToggleAll() {
        setChooser(function (prev) {
          if (!prev || !prev.data) return prev;
          var parts = prev.data.parts || [];
          var next = {};
          if (!chooserAllSelected(prev.data, prev.selected)) {
            for (var i = 0; i < parts.length; i += 1) next[parts[i].id] = true;
          }
          return Object.assign({}, prev, { selected: next });
        });
      }

      function chooserTogglePart(id) {
        setChooser(function (prev) {
          if (!prev || !prev.data) return prev;
          var next = Object.assign({}, prev.selected);
          if (next[id]) delete next[id]; else next[id] = true;
          return Object.assign({}, prev, { selected: next });
        });
      }

      function chooserToggleOpen(id) {
        setChooser(function (prev) {
          if (!prev || !prev.data) return prev;
          var open = Object.assign({}, prev.open);
          open[id] = !open[id];
          return Object.assign({}, prev, { open: open });
        });
      }

      async function runPack(skill, mode) {
        if (!skill || !skill.id) return;
        if (busyPack || busyInstall || busyUninstall) { showToast({ kind: 'info', message: T('toast.busyOther') }); return; }
        var payload = { id: skill.id, source: market };
        if (mode !== 'all' && chooser && chooser.skillId === skill.id && chooser.data) {
          var all = chooser.data.parts || [];
          var picked = [];
          for (var i = 0; i < all.length; i += 1) { if (chooser.selected && chooser.selected[all[i].id]) picked.push(all[i].id); }
          if (picked.length === 0) { showToast({ kind: 'info', message: T('pack.noneSelected') }); return; }
          if (picked.length < all.length) payload.parts = picked;
        }
        setBusyPack(packKeyForSkill(skill));
        try {
          var body = await apiPost('/pack', payload);
          if (!mounted.current) return;
          var notes = Array.isArray(body.notes) ? body.notes : [];
          setChooser(null);
          await loadInstalled();
          showToast({ kind: 'ok', message: T('pack.toast.skillDone', { name: (body.entry && body.entry.name) || skill.name || '' }), next: T('pack.toast.doneNext'), list: notes });
        } catch (error) {
          showToast({ kind: 'err', message: error.message || T('pack.toast.failed'), next: error.next, detail: error.detail });
        } finally {
          if (mounted.current) setBusyPack(null);
        }
      }

      async function runPackCollection(col) {
        if (!col || !col.slug) return;
        if (busyPack || busyInstall || busyUninstall) { showToast({ kind: 'info', message: T('toast.busyOther') }); return; }
        setBusyPack(packKeyForCollection(col.slug));
        try {
          var body = await apiPost('/pack-collection', { slug: col.slug, source: market });
          if (!mounted.current) return;
          var notes = Array.isArray(body.notes) ? body.notes : [];
          await loadInstalled();
          showToast({ kind: notes.length > 0 ? 'info' : 'ok', message: T('pack.toast.collectionDone', { name: (body.entry && body.entry.name) || col.name || '' }), next: notes.length > 0 ? T('pack.toast.partialTitle') : T('pack.toast.doneNext'), list: notes });
        } catch (error) {
          showToast({ kind: 'err', message: error.message || T('pack.toast.failed'), next: error.next, detail: error.detail });
        } finally {
          if (mounted.current) setBusyPack(null);
        }
      }

      function go(next) {
        setUninstallConfirm(null);
        setChooser(null);
        setRoute(next);
      }

      function openSkill(skill) { if (skill) go({ view: 'skill', id: skill.id }); }
      function openCollection(slug) { go({ view: 'collection', slug: slug }); }

      function pickSource(value) {
        setSourceFilter(value);
        setVisibleLimit(PAGE_SIZE);
        if (value !== 'all' && value !== 'favorites' && catalog) {
          var found = null;
          for (var i = 0; i < catalog.categories.length; i += 1) {
            if (catalog.categories[i].slug === categorySlug) { found = catalog.categories[i]; break; }
          }
          if (categorySlug !== 'all' && (!found || found.collection !== value)) setCategorySlug('all');
        }
      }

      function pickCategory(slug) {
        setCategorySlug(slug);
        setVisibleLimit(PAGE_SIZE);
      }

      function clearFilters() {
        setQuery('');
        setSourceFilter('all');
        setCategorySlug('all');
        setSortBy('rank');
        setVisibleLimit(PAGE_SIZE);
      }

      function toggleFavorite(id, event) {
        if (event) { event.stopPropagation(); event.preventDefault(); }
        setFavorites(function (prev) {
          var has = prev.indexOf(id) >= 0;
          var next = has ? prev.filter(function (x) { return x !== id; }) : prev.concat([id]);
          saveFavorites(market, next);
          return next;
        });
      }

      function switchTab(view) {
        if (view === 'installed') { go({ view: 'installed' }); loadInstalled(); }
        else go({ view: 'directory' });
      }

      function switchMarket(next) {
        if (next === market || MARKETS.indexOf(next) < 0) return;
        saveMarket(next);
        catalogSeq.current += 1;
        setMarket(next);
        setRoute({ view: 'directory' });
        setQuery('');
        setSourceFilter('all');
        setCategorySlug('all');
        setSortBy('rank');
        setVisibleLimit(PAGE_SIZE);
        setChooser(null);
        setUninstallConfirm(null);
        setToast(null);
        setCatalog(null);
        setCatalogInfo(null);
        setCatalogError(null);
        setCatalogLoading(true);
        setRefreshing(false);
        setBusyInstall(null);
        setBusyUninstall(null);
        setBusyPack(null);
        setFavorites(readFavorites(next));
        loadInstalled();
        loadCatalog(false, next);
      }

      function marketHref() {
        if (market === 'aas') return 'https://github.com/sickn33/agentic-awesome-skills';
        if (market === 'anthropic') return 'https://github.com/anthropics/skills';
        return SITE;
      }

      /* ---------------------------- derived data */

      var skills = catalog ? catalog.skills : [];
      var categories = catalog ? catalog.categories : [];
      var collections = catalog ? catalog.collections : [];
      var trending = catalog ? catalog.trending : [];

      var skillById = useMemo(function () {
        var map = new Map();
        for (var i = 0; i < skills.length; i += 1) map.set(skills[i].id, skills[i]);
        return map;
      }, [catalog]);

      var haystacks = useMemo(function () {
        var map = new Map();
        for (var i = 0; i < skills.length; i += 1) {
          var s = skills[i];
          var parts = [s.name, s.titleZh, s.installName, s.source, s.categoryName, s.categoryNameZh, s.cardValue, s.cardFit, s.description, s.descriptionZh, s.cardValueZh, s.cardFitZh, s.summaryZh, s.recommendationZh, s.sourceLabel, (s.highlightsZh || []).join(' '), (s.bestFor || []).join(' ')];
          map.set(s.id, parts.join(' ').toLowerCase());
        }
        return map;
      }, [catalog]);

      var installedCount = installed && installed.entries ? installed.entries.length : 0;

      var installedBySkillId = useMemo(function () {
        var map = new Map();
        if (installed && installed.entries) {
          for (var i = 0; i < installed.entries.length; i += 1) {
            var e = installed.entries[i];
            if (e.kind === 'plugin') continue;
            if (e.skillId) map.set(e.skillId, e);
            map.set('slug:' + e.slug, e);
          }
        }
        return map;
      }, [installed]);

      var pluginBySkillId = useMemo(function () {
        var map = new Map();
        if (installed && installed.entries) {
          for (var i = 0; i < installed.entries.length; i += 1) {
            var e = installed.entries[i];
            if (e.kind !== 'plugin') continue;
            if (e.skillId) map.set(e.skillId, e);
          }
        }
        return map;
      }, [installed]);

      var pluginByCollection = useMemo(function () {
        var map = new Map();
        if (installed && installed.entries) {
          for (var i = 0; i < installed.entries.length; i += 1) {
            var e = installed.entries[i];
            if (e.kind !== 'plugin') continue;
            if (e.collectionSlug) map.set((e.marketSource || 'qiaomu') + ':' + e.collectionSlug, e);
          }
        }
        return map;
      }, [installed]);

      function installedFor(skill) {
        if (!skill) return null;
        var hit = installedBySkillId.get(skill.id) || installedBySkillId.get('slug:' + (skill.installName || skill.name)) || null;
        if (!hit) return null;
        return (hit.marketSource || 'qiaomu') === (skill.marketSource || 'qiaomu') ? hit : null;
      }

      function pluginForSkill(skill) {
        if (!skill) return null;
        return pluginBySkillId.get(skill.id) || null;
      }

      function pluginForCollection(slug) {
        return slug ? (pluginByCollection.get(market + ':' + slug) || null) : null;
      }

      function findCollection(slug) {
        if (!slug) return null;
        for (var i = 0; i < collections.length; i += 1) { if (collections[i].slug === slug) return collections[i]; }
        return null;
      }

      var chipCategories = useMemo(function () {
        if (sourceFilter === 'install' || sourceFilter === 'community' || sourceFilter === 'qiaomu') {
          return categories.filter(function (c) { return c.collection === sourceFilter; });
        }
        return categories;
      }, [catalog, sourceFilter]);

      var sourceCounts = useMemo(function () {
        var counts = Object.create(null);
        var total = 0;
        for (var i = 0; i < skills.length; i += 1) {
          var s = skills[i];
          var ok;
          if (sourceFilter === 'favorites') ok = favorites.indexOf(s.id) >= 0;
          else if (sourceFilter === 'all') ok = true;
          else ok = s.collection === sourceFilter;
          if (!ok) continue;
          total += 1;
          counts[s.categorySlug] = (counts[s.categorySlug] || 0) + 1;
        }
        return { total: total, counts: counts };
      }, [catalog, sourceFilter, favorites]);

      var visible = useMemo(function () {
        var q = query.trim().toLowerCase();
        var list = skills.filter(function (s) {
          if (sourceFilter === 'favorites') { if (favorites.indexOf(s.id) < 0) return false; }
          else if (sourceFilter !== 'all' && s.collection !== sourceFilter) return false;
          if (categorySlug !== 'all' && s.categorySlug !== categorySlug) return false;
          if (q && (haystacks.get(s.id) || '').indexOf(q) < 0) return false;
          return true;
        });
        list.sort(function (a, b) {
          if (sortBy === 'name') return String(a.name).localeCompare(String(b.name), 'en');
          var ra = typeof a.rank === 'number' ? a.rank : 9999;
          var rb = typeof b.rank === 'number' ? b.rank : 9999;
          return (ra - rb) || String(a.name).localeCompare(String(b.name), 'en');
        });
        return list;
      }, [catalog, query, sourceFilter, categorySlug, sortBy, favorites, haystacks]);

      var activeCategory = null;
      for (var ci = 0; ci < categories.length; ci += 1) { if (categories[ci].slug === categorySlug) { activeCategory = categories[ci]; break; } }

      /* ---------------------------- effects */

      useEffect(function () {
        var el = rootRef.current;
        if (!el) return;
        var p = el.parentElement;
        while (p) {
          var cs;
          try { cs = getComputedStyle(p); } catch (error) { cs = null; }
          if (cs && /(auto|scroll)/.test(cs.overflowY) && p.scrollHeight > p.clientHeight + 4) { p.scrollTop = 0; return; }
          p = p.parentElement;
        }
        try { window.scrollTo(0, 0); } catch (error) { /* ignore */ }
      }, [route.view, route.id, route.slug]);

      useEffect(function () {
        function onKeyDown(event) {
          if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
          if (event.isComposing) return;
          var target = event.target;
          var tag = target && target.tagName ? String(target.tagName).toUpperCase() : '';
          if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (target && target.isContentEditable)) return;
          if (!searchRef.current) return;
          event.preventDefault();
          searchRef.current.focus();
        }
        document.addEventListener('keydown', onKeyDown);
        return function () { document.removeEventListener('keydown', onKeyDown); };
      }, [route.view, catalogLoading, catalog]);

      /* ---------------------------- render helpers */

      function renderMarketNotice() {
        return h('p', { className: 'sm-market-notice', role: 'note' }, T('notice.market'));
      }

      function renderTopbar() {
        var inDirectorySide = route.view !== 'installed';
        return h('header', { className: 'sm-topbar' },
          h('div', { className: 'sm-brand' },
            h(BrandMark),
            h('div', { className: 'sm-brand-text' },
              h('strong', null, T('brand.name')),
              h('span', null, T('brand.sub.' + market))
            )
          ),
          h('div', { className: 'sm-topbar-right' },
            h('div', { className: 'sm-seg sm-lang-seg', role: 'group', 'aria-label': T('aria.lang') },
              h('button', { type: 'button', className: 'sm-seg-btn', 'data-lang-mode': 'zh', 'data-active': showOriginal ? 'false' : 'true', 'aria-pressed': !showOriginal, onClick: function () { setShowOriginal(false); } }, T('lang.zh')),
              h('button', { type: 'button', className: 'sm-seg-btn', 'data-lang-mode': 'original', 'data-active': showOriginal ? 'true' : 'false', 'aria-pressed': showOriginal, onClick: function () { setShowOriginal(true); } }, T('lang.original'))
            ),
            h('div', { className: 'sm-seg sm-market-seg', role: 'group', 'aria-label': T('aria.market') }, MARKETS.map(function (value) {
              var active = market === value;
              return h('button', { key: value, type: 'button', className: 'sm-seg-btn', 'data-market': value, 'data-active': active ? 'true' : 'false', 'aria-pressed': active, onClick: function () { switchMarket(value); } }, T('market.' + value));
            })),
            h('div', { className: 'sm-tabs', role: 'group', 'aria-label': T('aria.tabs') },
              h('button', { type: 'button', className: 'sm-tab-btn', 'data-active': inDirectorySide ? 'true' : 'false', 'aria-pressed': inDirectorySide, onClick: function () { switchTab('directory'); } }, T('view.directory')),
              h('button', { type: 'button', className: 'sm-tab-btn', 'data-active': route.view === 'installed' ? 'true' : 'false', 'aria-pressed': route.view === 'installed', onClick: function () { switchTab('installed'); } }, T('view.installed'), h('span', { className: 'sm-tab-count' }, String(installedCount)))
            ),
            h('button', { type: 'button', className: 'sm-btn sm-btn-soft sm-btn-sm', onClick: handleRefresh, disabled: refreshing, title: T('action.refresh') },
              refreshing ? h(Spinner) : h(Icon, { name: 'refresh', size: 14 }),
              h('span', null, refreshing ? T('action.refreshing') : T('action.refresh'))
            ),
            h('a', { className: 'sm-btn sm-btn-ghost sm-btn-sm', href: marketHref(), target: '_blank', rel: 'noopener noreferrer', title: T('action.openSite') },
              h(Icon, { name: 'external', size: 14 }),
              h('span', null, T('action.openSite'))
            )
          )
        );
      }

      function renderHero() {
        var stats = [
          [categories.length, T('stats.categories')],
          [skills.length, T('stats.skills')],
          [collections.length, T('stats.collections')],
          [installedCount, T('stats.installed')],
        ];
        return h('section', { className: 'sm-hero' },
          h('div', null,
            h('span', { className: 'sm-eyebrow' }, T('hero.eyebrow')),
            h('h1', { className: 'sm-hero-title' }, T('hero.title', { count: skills.length })),
            h('p', { className: 'sm-hero-lead' }, T('hero.lead.' + market)),
            market === 'aas' && !showOriginal ? h('p', { className: 'sm-note sm-translated-note' }, T('translated.heroNote')) : null,
            market === 'anthropic' ? h('p', { className: 'sm-note sm-translated-note' }, T('hero.note.anthropic')) : null
          ),
          h('dl', { className: 'sm-stats' }, stats.map(function (item, index) {
            return h('div', { key: index, className: 'sm-stat' },
              h('dd', { className: 'sm-stat-num' }, String(item[0])),
              h('dt', { className: 'sm-stat-label' }, item[1])
            );
          }))
        );
      }

      function renderDock() {
        var sources = market === 'aas' || market === 'anthropic' ? ['all', 'favorites'] : ['all', 'install', 'community', 'qiaomu', 'favorites'];
        return h('section', { className: 'sm-dock', 'aria-label': T('dock.label') },
          h('div', { className: 'sm-search' },
            h('span', { className: 'sm-search-icon' }, h(Icon, { name: 'search', size: 16 })),
            h('input', {
              ref: searchRef,
              className: 'sm-search-input',
              type: 'search',
              value: query,
              placeholder: T('search.placeholder'),
              'aria-label': T('search.placeholder'),
              onCompositionStart: function () { composingRef.current = true; },
              onCompositionEnd: function (event) { composingRef.current = false; setQuery(event.target.value); setVisibleLimit(PAGE_SIZE); },
              onChange: function (event) { setQuery(event.target.value); setVisibleLimit(PAGE_SIZE); },
              onKeyDown: function (event) {
                if (event.key === 'Escape' && query && !composingRef.current && !(event.nativeEvent && event.nativeEvent.isComposing)) { event.stopPropagation(); setQuery(''); }
              },
            }),
            query
              ? h('button', { type: 'button', className: 'sm-search-clear', 'aria-label': T('search.clear'), title: T('search.clear'), onClick: function () { setQuery(''); if (searchRef.current) searchRef.current.focus(); } }, h(Icon, { name: 'x', size: 14 }))
              : h('kbd', { className: 'sm-kbd', title: T('search.hint'), 'aria-hidden': 'true' }, '/')
          ),
          h('div', { className: 'sm-dock-row' },
            h('div', { className: 'sm-seg', role: 'group', 'aria-label': T('aria.source') }, sources.map(function (value) {
              var active = sourceFilter === value;
              var label = T('source.' + value);
              if (value === 'favorites' && favorites.length > 0) label = label + ' ' + favorites.length;
              return h('button', { key: value, type: 'button', className: 'sm-seg-btn', 'data-active': active ? 'true' : 'false', 'aria-pressed': active, onClick: function () { pickSource(value); } }, label);
            })),
            market === 'qiaomu' ? h('label', { className: 'sm-sort' },
              h('span', { className: 'sm-sort-label' }, T('sort.label')),
              h('select', { className: 'sm-select', value: sortBy, 'aria-label': T('sort.label'), onChange: function (event) { setSortBy(event.target.value === 'name' ? 'name' : 'rank'); } },
                h('option', { value: 'rank' }, T('sort.rank')),
                h('option', { value: 'name' }, T('sort.name'))
              )
            ) : null
          ),
          h('div', { className: 'sm-chips', role: 'group', 'aria-label': T('aria.categories') },
            h('button', { type: 'button', className: 'sm-chip', 'data-active': categorySlug === 'all' ? 'true' : 'false', 'aria-pressed': categorySlug === 'all', onClick: function () { pickCategory('all'); } },
              h('span', null, T('cat.all')),
              h('span', { className: 'sm-chip-count' }, String(sourceCounts.total))
            ),
            chipCategories.map(function (c) {
              var active = categorySlug === c.slug;
              return h('button', { key: c.slug, type: 'button', className: 'sm-chip', 'data-active': active ? 'true' : 'false', 'aria-pressed': active, title: c.description || c.name, onClick: function () { pickCategory(c.slug); } },
                h('span', null, showOriginal ? c.name : (c.nameZh || c.name)),
                h('span', { className: 'sm-chip-count' }, String(sourceCounts.counts[c.slug] || 0))
              );
            })
          )
        );
      }

      function renderTrending() {
        if (trending.length === 0) return null;
        return h('section', { className: 'sm-section' },
          h('div', { className: 'sm-section-head' },
            h('h2', { className: 'sm-section-title' }, T('section.trending.title')),
            h('p', { className: 'sm-section-sub' }, T('section.trending.sub'))
          ),
          h('div', { className: 'sm-strip' }, trending.map(function (item, index) {
            var skill = skillById.get(item.skillId) || null;
            var metric = typeof item.metricValue === 'number' && item.metricLabel ? item.metricLabel + ' ' + fmtNum(item.metricValue, lang) : '';
            return h('button', {
              key: item.skillId + '-' + index,
              type: 'button',
              className: 'sm-trend-card',
              disabled: !skill,
              title: skill ? T('card.detail') : '',
              onClick: function () { if (skill) openSkill(skill); },
            },
              h('span', { className: 'sm-trend-rank' }, '#' + pad2(index + 1)),
              h('span', { className: 'sm-trend-name' }, skill ? displayTitle(skill, showOriginal) : (item.name || '')),
              h('span', { className: 'sm-trend-copy' }, skill ? cardValue(skill, lang, showOriginal) : cleanInline(item.reason || '', lang)),
              h('span', { className: 'sm-trend-metric' }, metric || (skill && (showOriginal ? skill.categoryName : (skill.categoryNameZh || skill.categoryName))) || '')
            );
          }))
        );
      }

      function renderCollections() {
        if (collections.length === 0) return null;
        return h('section', { className: 'sm-section' },
          h('div', { className: 'sm-section-head' },
            h('h2', { className: 'sm-section-title' }, T('section.collections.title')),
            h('p', { className: 'sm-section-sub' }, T('section.collections.sub'))
          ),
          h('div', { className: 'sm-strip' }, collections.map(function (col) {
            var items = (col.skillIds || []).map(function (id) { return skillById.get(id); }).filter(Boolean);
            var names = items.slice(0, 3).map(function (s) { return displayTitle(s, showOriginal); }).join(' / ');
            var foot = T('col.count', { count: items.length });
            if (names) foot += ' · ' + names;
            return h('button', { key: col.slug, type: 'button', className: 'sm-col-card', onClick: function () { openCollection(col.slug); } },
              h('span', { className: 'sm-col-badge' }, col.badge || T('col.eyebrow')),
              h('span', { className: 'sm-col-name' }, showOriginal ? col.name : (col.nameZh || col.name)),
              col.description ? h('span', { className: 'sm-col-desc' }, cleanInline(showOriginal ? col.description : (col.descriptionZh || col.description), lang)) : null,
              h('span', { className: 'sm-col-foot' }, foot)
            );
          }))
        );
      }

      function renderCardAction(skill, inst) {
        if (bundledInfo(skill)) {
          return h('span', { className: 'sm-pill sm-pill-green', title: T('card.bundledHint'), 'data-bundled': 'true' }, h(Icon, { name: 'check', size: 12 }), T('card.bundled'));
        }
        var installedOk = !!(inst && inst.exists !== false);
        var busy = busyInstall === skill.id;
        if (busy) {
          return h('button', { type: 'button', className: 'sm-btn sm-btn-primary sm-btn-sm', disabled: true }, h(Spinner), T('card.installing'));
        }
        if (installedOk) {
          return h('button', { type: 'button', className: 'sm-btn sm-btn-ok sm-btn-sm', title: T('card.installedHint'), onClick: function (event) { event.stopPropagation(); openSkill(skill); } }, h(Icon, { name: 'check', size: 13 }), T('card.installed'));
        }
        if (skill.blockedReason || skill.installMode === 'unavailable') {
          return h('button', { key: 'blocked', type: 'button', className: 'sm-btn sm-btn-primary sm-btn-sm', disabled: true, title: T('card.unavailableHint') }, T('card.unavailable'));
        }
        if (skill.installMode === 'doc-only') {
          return h('button', { type: 'button', className: 'sm-btn sm-btn-primary sm-btn-sm', title: T('card.docOnlyHint'), onClick: function (event) { event.stopPropagation(); handleDocOnly(skill); } }, h(Icon, { name: 'copy', size: 13 }), T('card.copyCmd'));
        }
        return h('button', { type: 'button', className: 'sm-btn sm-btn-primary sm-btn-sm', disabled: !!busyInstall, title: busyInstall ? T('toast.busyOther') : undefined, onClick: function (event) { event.stopPropagation(); runInstall(skill.id); } }, h(Icon, { name: 'download', size: 13 }), T('card.install'));
      }

      function renderSkillCard(skill) {
        var inst = installedFor(skill);
        var installedOk = !!(inst && inst.exists !== false);
        var fav = favorites.indexOf(skill.id) >= 0;
        var fit = cardFit(skill, lang, showOriginal);
        var shownCategory = showOriginal ? skill.categoryName : (skill.categoryNameZh || skill.categoryName);
        var kickerMetric = [typeof skill.rank === 'number' ? '#' + skill.rank : '', metricText(skill, lang)].filter(Boolean).join(' · ');
        return h('article', {
          key: skill.id,
          className: 'sm-card',
          'data-installed': installedOk ? 'true' : undefined,
          'data-bundled': bundledInfo(skill) ? 'true' : undefined,
          onClick: function (event) {
            var target = event.target;
            if (target && target.closest && target.closest('button,a,select,input')) return;
            openSkill(skill);
          },
          },
          h('div', { className: 'sm-card-kicker' },
            h('button', { type: 'button', className: 'sm-card-cat', title: (shownCategory || '') + ' · ' + T('category.jump'), onClick: function (event) { event.stopPropagation(); setSourceFilter('all'); setQuery(''); go({ view: 'directory' }); pickCategory(skill.categorySlug); } }, shownCategory || T('source.' + (skill.collection || 'install'))),
            h('span', { className: 'sm-card-metric' }, kickerMetric),
            renderPermissionPill(skill)
          ),
          h('div', { className: 'sm-card-head' },
            h('h3', { className: 'sm-card-title' }, h('button', { type: 'button', className: 'sm-card-title-btn', title: showOriginal ? undefined : skill.name, onClick: function (event) { event.stopPropagation(); openSkill(skill); } }, displayTitle(skill, showOriginal))),
            h('button', { type: 'button', className: 'sm-fav', 'data-on': fav ? 'true' : 'false', 'aria-pressed': fav, 'aria-label': fav ? T('card.favRemove') : T('card.favAdd'), title: fav ? T('card.favRemove') : T('card.favAdd'), onClick: function (event) { toggleFavorite(skill.id, event); } }, h(Icon, { name: 'star', size: 15, fill: fav }))
          ),
          h('p', { className: 'sm-card-value' }, cardValue(skill, lang, showOriginal)),
          fit ? h('div', { className: 'sm-card-fit' }, h('span', { className: 'sm-fit-tag' }, T('card.fit')), h('span', { className: 'sm-card-fit-text' }, fit)) : null,
          h('div', { className: 'sm-card-actions' },
            renderCardAction(skill, inst),
            h('button', { type: 'button', className: 'sm-link-btn', onClick: function (event) { event.stopPropagation(); openSkill(skill); } }, T('card.detail')),
            h('span', { className: 'sm-flex-spacer' }),
            skill.githubUrl ? h('a', { className: 'sm-link-btn', href: skill.githubUrl, target: '_blank', rel: 'noopener noreferrer', onClick: function (event) { event.stopPropagation(); } }, T('card.original'), h(Icon, { name: 'external', size: 12 })) : null
          )
        );
      }

      function renderResults() {
        var total = visible.length;
        var shown = visible.slice(0, visibleLimit);
        var remaining = total - shown.length;
        var time = fmtTime(catalogInfo && catalogInfo.savedAt, lang);
        var note = T('note.results', { count: total, time: time });
        if (activeCategory && typeof activeCategory.availableCount === 'number' && activeCategory.availableCount < 10) {
          note += ' ' + T('note.categorySmall', { count: activeCategory.availableCount });
        }
        var emptyBlock;
        if (sourceFilter === 'favorites' && favorites.length === 0) {
          emptyBlock = h('div', { className: 'sm-empty' },
            h('span', { className: 'sm-empty-icon' }, h(Icon, { name: 'star', size: 20 })),
            h('p', { className: 'sm-empty-title' }, T('empty.favTitle')),
            h('p', { className: 'sm-empty-hint' }, T('empty.favHint'))
          );
        } else {
          emptyBlock = h('div', { className: 'sm-empty' },
            h('span', { className: 'sm-empty-icon' }, h(Icon, { name: 'search', size: 20 })),
            h('p', { className: 'sm-empty-title' }, T('empty.title')),
            h('p', { className: 'sm-empty-hint' }, T('empty.hint')),
            h('button', { type: 'button', className: 'sm-btn sm-btn-soft sm-btn-sm', onClick: clearFilters }, T('empty.clear'))
          );
        }
        return h('section', { className: 'sm-results' },
          h('div', { className: 'sm-results-head' },
            h('h2', { className: 'sm-results-title' }, activeCategory ? (showOriginal ? activeCategory.name : (activeCategory.nameZh || activeCategory.name)) : T('section.results.all')),
            h('p', { className: 'sm-note' }, note)
          ),
          renderCatalogNotice(),
          total === 0 ? emptyBlock : h('div', { className: 'sm-grid' }, shown.map(renderSkillCard)),
          remaining > 0 ? h('div', { className: 'sm-loadmore' },
            h('button', { type: 'button', className: 'sm-btn sm-btn-soft', onClick: function () { setVisibleLimit(visibleLimit + PAGE_SIZE); } }, T('loadMore', { count: Math.min(PAGE_SIZE, remaining) })),
            h('span', { className: 'sm-loadmore-count' }, T('list.shown', { shown: shown.length, total: total }))
          ) : null
        );
      }

      function renderDirectory() {
        return h(React.Fragment, null,
          renderHero(),
          renderDock(),
          renderTrending(),
          renderCollections(),
          renderResults()
        );
      }

      function renderLoading() {
        return h('div', { className: 'sm-view', 'aria-busy': 'true' },
          h('span', { className: 'sm-sr-only' }, T('loading')),
          h('div', { className: 'sm-skel sm-skel-hero' }),
          h('div', { className: 'sm-skel sm-skel-dock' }),
          h('div', { className: 'sm-grid' },
            [0, 1, 2, 3, 4, 5].map(function (i) { return h('div', { key: i, className: 'sm-skel sm-skel-card' }); })
          )
        );
      }

      function renderErrorCard(titleKey, error, onRetry, busy) {
        var message = (error && error.message) || T('error.local');
        var next = (error && error.next) || T('error.localNext');
        return h('div', { className: 'sm-empty', role: 'alert' },
          h('span', { className: 'sm-empty-icon' }, h(Icon, { name: 'alert', size: 20 })),
          h('p', { className: 'sm-empty-title' }, T(titleKey)),
          h('p', { className: 'sm-empty-hint' }, message),
          h('p', { className: 'sm-empty-hint' }, next),
          error && error.detail ? h('details', { className: 'sm-toast-details' }, h('summary', null, T('notice.detail')), h('span', null, error.detail)) : null,
          h('div', { className: 'sm-panel-actions', style: { justifyContent: 'center' } },
            h('button', { type: 'button', className: 'sm-btn sm-btn-primary sm-btn-sm', disabled: !!busy, 'aria-busy': busy ? 'true' : undefined, onClick: function () { if (!busy) onRetry(); } }, busy ? h(Spinner) : null, T('action.retry')),
            h('a', { className: 'sm-btn sm-btn-ghost sm-btn-sm', href: marketHref(), target: '_blank', rel: 'noopener noreferrer' }, h(Icon, { name: 'external', size: 13 }), T('action.openSite'))
          )
        );
      }

      function renderDocOnlyPanel(skill) {
        var actions = [];
        if (skill.installCommand) {
          actions.push(h('button', { key: 'copy', type: 'button', className: 'sm-btn sm-btn-primary sm-btn-sm', onClick: function () { handleCopy(skill.installCommand); } }, h(Icon, { name: 'copy', size: 13 }), T('card.copyCmd')));
        }
        if (skill.githubUrl) {
          actions.push(h('a', { key: 'open', className: 'sm-btn sm-btn-ghost sm-btn-sm', href: skill.githubUrl, target: '_blank', rel: 'noopener noreferrer' }, h(Icon, { name: 'external', size: 13 }), T('card.original')));
        }
        if (skill.githubRawUrl) {
          actions.push(h('a', { key: 'raw', className: 'sm-link-btn', href: skill.githubRawUrl, target: '_blank', rel: 'noopener noreferrer' }, T('detail.viewSkillMd'), h(Icon, { name: 'external', size: 12 })));
        }
        if (skill.installCommand) {
          actions.push(h('button', { key: 'copy2', type: 'button', className: 'sm-btn sm-btn-soft sm-btn-sm', onClick: function () { handleCopy(skill.installCommand); } }, h(Icon, { name: 'copy', size: 13 }), T('card.copyCmd')));
        }
        return actions;
      }

      function visibleBadge(entry) {
        if (!entry || entry.exists === false) return h('span', { className: 'sm-pill sm-pill-red' }, h(Icon, { name: 'alert', size: 12 }), T('status.missing'));
        if (entry.visible === true) return h('span', { className: 'sm-pill sm-pill-green' }, h(Icon, { name: 'check', size: 12 }), T('status.visible'));
        if (entry.visible === false) return h('span', { className: 'sm-pill sm-pill-amber' }, h(Icon, { name: 'alert', size: 12 }), T('status.notVisible'));
        return h('span', { className: 'sm-pill' }, T('status.unknown'));
      }

      function renderConfirm(entry) {
        var busy = busyUninstall === entry.slug;
        var blocked = !!busyUninstall;
        return h('div', { className: 'sm-confirm', role: 'group', 'aria-label': T('confirm.uninstallTitle', { name: entry.name || entry.slug }) },
          h('div', { className: 'sm-confirm-text' },
            h('strong', null, T('confirm.uninstallTitle', { name: entry.name || entry.slug })),
            h('span', null, entry.kind === 'plugin' ? T('confirm.uninstallPluginBody') : T('confirm.uninstallBody'))
          ),
          h('button', { type: 'button', className: 'sm-btn sm-btn-danger sm-btn-sm', disabled: blocked, onClick: function () { handleUninstall(entry); } }, busy ? h(Spinner) : null, busy ? T('installed.uninstalling') : T('confirm.uninstallOk')),
          h('button', { type: 'button', className: 'sm-btn sm-btn-ghost sm-btn-sm', disabled: blocked, onClick: function () { setUninstallConfirm(null); } }, T('confirm.cancel'))
        );
      }

      function renderPackPanel(skill) {
        if (!skill || skill.installMode === 'doc-only' || skill.installMode === 'unavailable' || skill.blockedReason || bundledInfo(skill)) return null;
        var existing = pluginForSkill(skill);
        var pluginOk = !!(existing && existing.exists !== false);
        var chosen = chooser && chooser.market === market && chooser.skillId === skill.id ? chooser : null;
        var busyKey = packKeyForSkill(skill);
        var packing = busyPack === busyKey;
        var globallyBusy = !!busyPack || !!busyInstall || !!busyUninstall;
        var actions = [];
        if (pluginOk) {
          actions.push(h('button', { key: 'again', type: 'button', className: 'sm-btn sm-btn-soft sm-btn-sm', disabled: globallyBusy, title: globallyBusy ? T('toast.busyOther') : undefined, onClick: function () { openChooser(skill); } }, h(Icon, { name: 'refresh', size: 13 }), T('pack.repack')));
        } else {
          actions.push(h('button', { key: 'open', type: 'button', className: 'sm-btn sm-btn-ghost sm-btn-sm', disabled: globallyBusy, title: globallyBusy ? T('toast.busyOther') : undefined, onClick: function () { openChooser(skill); } }, h(Icon, { name: 'download', size: 13 }), T('pack.open')));
        }
        var status = null;
        if (pluginOk) {
          var partsInfo;
          if (existing.selectedParts && existing.selectedParts.length > 0) {
            partsInfo = T('pack.partsSome', { picked: existing.selectedParts.length, total: existing.totalParts || existing.selectedParts.length, names: existing.selectedParts.map(function (p) { return p.title; }).join(lang === 'en' ? ', ' : '、') });
          } else {
            partsInfo = T('pack.partsAll', { count: existing.totalParts || 1 });
          }
          status = h('div', { className: 'sm-status-box' },
            h('div', { className: 'sm-status-line' },
              h('span', { className: 'sm-pill sm-pill-green' }, h(Icon, { name: 'spark', size: 12 }), T('pack.installedTitle')),
              h('span', { className: 'sm-dot' }, '·'),
              h('span', null, T('pack.installedAt', { time: fmtDateTime(existing.installedAt, lang, true) }))
            ),
            !chosen ? h('p', { className: 'sm-pack-done-line' }, T('pack.installedLine', { name: existing.name || skill.name })) : null,
            h('div', { className: 'sm-status-line' },
              h('span', { className: 'sm-status-label' }, T('fact.parts')),
              h('span', null, partsInfo)
            ),
            h('div', { className: 'sm-status-line' },
              h('span', { className: 'sm-status-label' }, T('fact.path')),
              h('code', { className: 'sm-monopath' }, existing.path)
            ),
            existing.visible === false ? h('p', { className: 'sm-status-note' }, T('installed.pluginNotVisibleHint')) : null,
            existing.visible === null ? h('p', { className: 'sm-status-note' }, T('installed.notProbed')) : null
          );
        }
        var chooserNode = null;
        if (chosen) {
          if (chosen.loading) {
            chooserNode = h('div', { className: 'sm-pack-chooser', 'aria-busy': 'true' },
              h('div', { className: 'sm-pack-loading' }, h(Spinner), T('pack.loading')));
          } else if (chosen.error) {
            chooserNode = h('div', { className: 'sm-pack-chooser' },
              h('div', { className: 'sm-pack-error', role: 'alert' },
                h('strong', null, T('pack.loadError')),
                chosen.error.message ? h('p', null, chosen.error.message) : null,
                chosen.error.next ? h('p', null, chosen.error.next) : null,
                h('div', { className: 'sm-panel-actions', style: { marginTop: '4px' } },
                  h('button', { type: 'button', className: 'sm-btn sm-btn-soft sm-btn-sm', onClick: function () { openChooser(skill); } }, h(Icon, { name: 'refresh', size: 13 }), T('pack.retry')),
                  h('button', { type: 'button', className: 'sm-btn sm-btn-ghost sm-btn-sm', onClick: function () { setChooser(null); } }, T('pack.cancel'))
                )
              ));
          } else if (chosen.data) {
            var data = chosen.data;
            var parts = data.parts || [];
            var selectedCount = 0;
            for (var pi = 0; pi < parts.length; pi += 1) { if (chosen.selected[parts[pi].id]) selectedCount += 1; }
            var allSelected = parts.length > 0 && selectedCount === parts.length;
            var noneSelected = selectedCount === 0;
            var blockedAll = packing || !!busyInstall || !!busyUninstall || (!!busyPack && !packing);
            var hintText = data.whole ? T('pack.whole') : T('pack.confirmHint');
            chooserNode = h('div', { className: 'sm-pack-chooser' },
              data.whole && parts.length <= 1 ? null : h('div', { className: 'sm-pack-bar' },
                h('button', { type: 'button', className: 'sm-btn sm-btn-ghost sm-btn-sm', onClick: chooserToggleAll }, allSelected ? T('pack.selectNone') : T('pack.selectAll')),
                h('span', { className: 'sm-pack-count' }, T('pack.selected', { selected: selectedCount, total: parts.length }))
              ),
              h('ul', { className: 'sm-part-list' }, parts.map(function (part) {
                var checked = !!chosen.selected[part.id];
                var open = !!chosen.open[part.id];
                return h('li', { key: part.id, className: 'sm-part', 'data-checked': checked ? 'true' : 'false', 'data-open': open ? 'true' : 'false' },
                  h('div', { className: 'sm-part-head' },
                    h('label', { className: 'sm-part-check' },
                      h('input', { type: 'checkbox', checked: checked, disabled: packing, onChange: function () { chooserTogglePart(part.id); } }),
                      h('span', { className: 'sm-part-title' }, part.title)
                    ),
                    h('span', { className: 'sm-part-meta' }, T('pack.partChars', { count: fmtNum(part.chars) })),
                    h('button', { type: 'button', className: 'sm-btn sm-btn-ghost sm-btn-sm sm-part-toggle', 'aria-expanded': open ? 'true' : 'false', onClick: function () { chooserToggleOpen(part.id); } }, open ? T('pack.collapse') : T('pack.expand'))
                  ),
                  open ? h('pre', { className: 'sm-part-body' }, part.markdown || '') : null
                );
              })),
              h('div', { className: 'sm-pack-foot' },
                h('p', { className: 'sm-panel-hint' }, hintText),
                h('div', { className: 'sm-panel-actions' },
                  h('button', { type: 'button', className: 'sm-btn sm-btn-ghost sm-btn-sm', disabled: packing, onClick: function () { setChooser(null); } }, T('pack.cancel')),
                  h('button', { type: 'button', className: 'sm-btn sm-btn-primary sm-btn-sm', disabled: blockedAll || noneSelected, title: noneSelected ? T('pack.noneSelected') : (blockedAll ? T('toast.busyOther') : undefined), onClick: function () { runPack(skill, 'selected'); } }, packing ? h(Spinner) : h(Icon, { name: 'spark', size: 13 }), packing ? T('pack.busy') : (allSelected ? T('pack.confirm') : T('pack.confirmSelected', { count: selectedCount })))
                )
              )
            );
          }
        }
        return h('section', { className: 'sm-panel sm-pack-panel' },
          h('div', { className: 'sm-panel-head' },
            h('div', { className: 'sm-panel-heading' },
              h('h2', { className: 'sm-panel-title' }, T('pack.title')),
              h('p', { className: 'sm-panel-hint' }, T('pack.hint'))
            ),
            !chosen ? h('div', { className: 'sm-panel-actions' }, actions) : null
          ),
          status,
          chooserNode
        );
      }

      function renderPluginEntry(entry) {
        var migrated = migrationInfo(entry);
        var displayName = entry.name || entry.title || entry.packageName || entry.slug;
        var single = entry.skillId ? (skillById.get(entry.skillId) || null) : null;
        var sameMarket = (entry.marketSource || 'qiaomu') === market;
        var col = entry.collectionSlug && sameMarket ? findCollection(entry.collectionSlug) : null;
        var removing = busyUninstall === entry.slug;
        var key = single ? packKeyForSkill(single) : packKeyForCollection(entry.collectionSlug);
        var repacking = busyPack === key;
        var otherBusy = (!!busyPack && !repacking) || !!busyInstall || (!!busyUninstall && !removing);
        var names = (entry.skills || []).map(function (s) { return s.title || s.name; }).filter(Boolean);
        var actions = [];
        if (single) actions.push(h('button', { key: 'detail', type: 'button', className: 'sm-btn sm-btn-ghost sm-btn-sm', onClick: function () { openSkill(single); } }, T('installed.viewDetail')));
        if (col) actions.push(h('button', { key: 'col', type: 'button', className: 'sm-btn sm-btn-ghost sm-btn-sm', onClick: function () { openCollection(col.slug); } }, T('installed.viewCollection')));
        if ((single || col) && !migrated) {
          actions.push(h('button', { key: 'repack', type: 'button', className: 'sm-btn sm-btn-soft sm-btn-sm', disabled: repacking || otherBusy || removing, title: (otherBusy && !repacking) ? T('toast.busyOther') : undefined, onClick: function () {
            if (single) runPack({ id: single.id, name: single.name }, 'all');
            else if (col) runPackCollection({ slug: col.slug, name: entry.name || col.name });
          } }, repacking ? h(Spinner) : h(Icon, { name: 'refresh', size: 13 }), repacking ? T('pack.busy') : T('installed.repackAll')));
        }
        actions.push(h('button', { key: 'remove', type: 'button', className: 'sm-btn sm-btn-danger-soft sm-btn-sm', disabled: (!!busyUninstall && !removing) || repacking, onClick: function () { setUninstallConfirm(uninstallConfirm === entry.slug ? null : entry.slug); } }, h(Icon, { name: 'trash', size: 13 }), entry.exists === false ? T('installed.forget') : T('pack.uninstall')));
        return h('article', { key: entry.slug, className: 'sm-inst-item sm-inst-plugin', 'data-kind': 'plugin' },
          h('div', { className: 'sm-inst-top' },
            h('div', { className: 'sm-inst-titles' },
              h('h3', { className: 'sm-inst-name' }, displayName, ' ', h('code', { className: 'sm-inst-slug' }, T('installed.pluginKind'))),
              h('p', { className: 'sm-inst-done' }, h(Icon, { name: 'spark', size: 13 }), T('pack.installedLine', { name: displayName })),
              entry.description ? h('p', { className: 'sm-inst-desc' }, entry.description) : null
            ),
            visibleBadge(entry)
          ),
          h('div', { className: 'sm-inst-meta' },
            h('span', { className: 'sm-pill' }, T('market.' + (entry.marketSource || 'qiaomu'))),
            h('span', { className: 'sm-dot' }, '·'),
            h('span', null, T('installed.pluginMeta', { count: (entry.skills || []).length, files: entry.fileCount })),
            h('span', { className: 'sm-dot' }, '·'),
            h('span', null, T('installed.installedAt', { time: fmtDateTime(entry.installedAt, lang, false) })),
            h('span', { className: 'sm-dot' }, '·'),
            h('code', { className: 'sm-monopath' }, entry.path)
          ),
          names.length > 0 ? h('p', { className: 'sm-inst-note' }, T('installed.pluginSkills', { names: names.join(lang === 'en' ? ', ' : '、') })) : null,
          migrated ? h('p', { className: 'sm-note-warn' }, T('installed.migratedPluginHint')) : null,
          entry.exists === false ? h('p', { className: 'sm-inst-note' }, T('installed.pluginMissingHint')) : (entry.visible === false ? h('p', { className: 'sm-inst-note' }, T('installed.pluginNotVisibleHint')) : null),
          h('div', { className: 'sm-inst-actions' }, actions),
          uninstallConfirm === entry.slug ? renderConfirm(entry) : null
        );
      }

      function renderInstallPanel(skill, inst, installedOk, busy) {
        var docOnly = skill.installMode === 'doc-only';
        var bundled = bundledInfo(skill);
        var blockedEntry = !!(skill.blockedReason || skill.installMode === 'unavailable');
        var actions = [];
        if (bundled) {
          actions.push(h('span', { key: 'bundled', className: 'sm-pill sm-pill-green', style: { height: '30px', padding: '0 10px', fontSize: '12.5px' } }, h(Icon, { name: 'check', size: 13 }), T('card.bundled')));
          if (installedOk && inst) actions.push(h('button', { key: 'remove', type: 'button', className: 'sm-btn sm-btn-danger-soft sm-btn-sm', disabled: !!busyUninstall, onClick: function () { setUninstallConfirm(uninstallConfirm === inst.slug ? null : inst.slug); } }, h(Icon, { name: 'trash', size: 13 }), T('installed.uninstall')));
        } else if (blockedEntry) {
          if (skill.githubUrl) actions.push(h('a', { key: 'open', className: 'sm-btn sm-btn-ghost sm-btn-sm', href: skill.githubUrl, target: '_blank', rel: 'noopener noreferrer' }, h(Icon, { name: 'external', size: 13 }), T('card.original')));
          if (skill.githubRawUrl) actions.push(h('a', { key: 'raw', className: 'sm-link-btn', href: skill.githubRawUrl, target: '_blank', rel: 'noopener noreferrer' }, T('detail.viewSkillMd'), h(Icon, { name: 'external', size: 12 })));
        } else if (docOnly) {
          if (skill.installCommand) actions.push(h('button', { key: 'copy', type: 'button', className: 'sm-btn sm-btn-primary sm-btn-sm', onClick: function () { handleCopy(skill.installCommand); } }, h(Icon, { name: 'copy', size: 13 }), T('card.copyCmd')));
          if (skill.githubUrl) actions.push(h('a', { key: 'open', className: 'sm-btn sm-btn-ghost sm-btn-sm', href: skill.githubUrl, target: '_blank', rel: 'noopener noreferrer' }, h(Icon, { name: 'external', size: 13 }), T('card.original')));
        } else if (busy) {
          actions.push(h('button', { key: 'busy', type: 'button', className: 'sm-btn sm-btn-primary sm-btn-sm', disabled: true }, h(Spinner), T('card.installing')));
        } else if (installedOk) {
          actions.push(h('span', { key: 'ok', className: 'sm-pill sm-pill-green', style: { height: '30px', padding: '0 10px', fontSize: '12.5px' } }, h(Icon, { name: 'check', size: 13 }), T('card.installed')));
          actions.push(h('button', { key: 'update', type: 'button', className: 'sm-btn sm-btn-soft sm-btn-sm', title: T('detail.updateHint'), disabled: !!busyInstall, onClick: function () { runInstall(skill.id); } }, h(Icon, { name: 'refresh', size: 13 }), T('card.update')));
          actions.push(h('button', { key: 'remove', type: 'button', className: 'sm-btn sm-btn-danger-soft sm-btn-sm', disabled: !!busyUninstall, onClick: function () { setUninstallConfirm(uninstallConfirm === inst.slug ? null : inst.slug); } }, h(Icon, { name: 'trash', size: 13 }), T('installed.uninstall')));
        } else {
          actions.push(h('button', { key: 'install', type: 'button', className: 'sm-btn sm-btn-primary sm-btn-sm', disabled: !!busyInstall, title: busyInstall ? T('toast.busyOther') : undefined, onClick: function () { runInstall(skill.id); } }, h(Icon, { name: 'download', size: 13 }), T('card.install')));
        }
        var links = [];
        if (!docOnly && !bundled && !blockedEntry) {
          if (skill.githubUrl) links.push(h('a', { key: 'open', className: 'sm-link-btn', href: skill.githubUrl, target: '_blank', rel: 'noopener noreferrer' }, T('card.original'), h(Icon, { name: 'external', size: 12 })));
          if (skill.githubRawUrl) links.push(h('a', { key: 'raw', className: 'sm-link-btn', href: skill.githubRawUrl, target: '_blank', rel: 'noopener noreferrer' }, T('detail.viewSkillMd'), h(Icon, { name: 'external', size: 12 })));
          if (!skill.githubUrl && !skill.githubRawUrl && !skill.installCommand) links.push(h('span', { key: 'none', className: 'sm-panel-hint' }, T('detail.noCommand')));
        }
        var hint = bundled ? T('detail.bundledHint') : (blockedEntry ? T('detail.blockedBody', { reason: skill.blockedDetail || skill.blockedReason || '' }) : (docOnly ? T('detail.docOnlyBody') : T('detail.installHint')));
        return h('section', { className: 'sm-panel' },
          h('div', { className: 'sm-panel-head' },
            h('div', { className: 'sm-panel-heading' },
              h('h2', { className: 'sm-panel-title' }, T(bundled ? 'detail.bundledTitle' : (blockedEntry ? (skill.blockedReason === 'license-unclear' ? 'detail.licenseBlockedTitle' : 'detail.blockedTitle') : 'detail.installTitle'))),
              h('p', { className: 'sm-panel-hint' }, hint)
            ),
            h('div', { className: 'sm-panel-actions' }, actions)
          ),
          links.length > 0 ? h('div', { className: 'sm-panel-links' }, links) : null,
          (bundled && installedOk) ? h('p', { className: 'sm-note-warn' }, T('installed.migratedSkillHint')) : (!bundled && installedOk ? h('div', { className: 'sm-status-box' },
            h('div', { className: 'sm-status-line' },
              visibleBadge(inst),
              h('span', { className: 'sm-dot' }, '·'),
              h('span', null, T('installed.files', { count: inst.fileCount })),
              h('span', { className: 'sm-dot' }, '·'),
              h('span', null, T('installed.installedAt', { time: fmtDateTime(inst.installedAt, lang, true) }))
            ),
            h('div', { className: 'sm-status-line' },
              h('span', { className: 'sm-status-label' }, T('fact.path')),
              h('code', { className: 'sm-monopath' }, inst.path)
            ),
            inst.visible === false ? h('p', { className: 'sm-status-note' }, T('installed.notVisibleHint')) : null,
            inst.visible === null ? h('p', { className: 'sm-status-note' }, T('installed.notProbed')) : null
          ) : null),
          installedOk && uninstallConfirm === inst.slug ? renderConfirm(inst) : null
        );
      }

      function renderDetailMain(skill) {
        var why = showOriginal
          ? (skill.description || '')
          : (skill.recommendationZh || skill.summaryZh || (skill.highlightsZh && skill.highlightsZh.join(' ')) || skill.descriptionZh || skill.description || '');
        var rawPoints = uniqueStrings(skill.highlightsZh || []);
        // A few qiaomu highlights are untranslated English fragments; hide them in
        // the Chinese view (they remain visible in "原文" mode).
        if (!showOriginal) rawPoints = rawPoints.filter(hasCjk);
        var points = rawPoints.slice(0, 6);
        if (points.length === 0 && skill.sourceExcerpt && !showOriginal) points = [truncate(cleanInline(skill.sourceExcerpt, lang), 260)];
        // 与原站详情页同一口径：通用的三条套话不作为“适合用在”的证据展示。
        var genericFits = [
          '做界面实现、组件重构、视觉验收或设计系统一致性检查',
          '处理 Web 应用路由、部署、缓存、服务端渲染和生产问题',
          '设计数据模型、编写查询、做迁移和排查数据库性能问题'
        ];
        var fits = showOriginal ? [] : uniqueStrings((skill.bestFor || []).filter(function (item) {
          return genericFits.indexOf(String(item || '').trim()) < 0;
        })).slice(0, 8);
        var heroFit = cardFit(skill, lang);
        if (fits.length > 0 && heroFit && cleanInline(fits[0], lang) === heroFit) fits = fits.slice(1);
        var sections = [];
        if (why) {
          sections.push(h('section', { key: 'why', className: 'sm-prose' },
            h('h2', { className: 'sm-prose-title' }, T('detail.why')),
            h('p', null, cleanInline(why, lang)),
            !showOriginal && skill.marketSource === 'aas' ? h('p', { className: 'sm-note sm-translated-note' }, T('translated.note')) : null,
            !showOriginal && skill.marketSource === 'anthropic' ? h('p', { className: 'sm-note sm-translated-note' }, T('source.note.anthropic')) : null
          ));
        }
        if (points.length > 0) {
          sections.push(h('section', { key: 'points', className: 'sm-prose' },
            h('h2', { className: 'sm-prose-title' }, T('detail.highlights')),
            h('ul', { className: 'sm-points' }, points.map(function (point, index) {
              return h('li', { key: index, className: 'sm-point' }, cleanInline(point, lang));
            }))
          ));
        }
        if (fits.length > 0) {
          sections.push(h('section', { key: 'fit', className: 'sm-prose' },
            h('h2', { className: 'sm-prose-title' }, T('detail.fitFor')),
            h('div', { className: 'sm-fit-list' }, fits.map(function (item, index) {
              return h('span', { key: index, className: 'sm-fit-item' }, cleanInline(item, lang));
            }))
          ));
        }
        return sections;
      }

      function renderFacts(skill, inst, installedOk) {
        function row(label, value) {
          return h('div', { key: label, className: 'sm-fact-row' }, h('dt', null, label), h('dd', null, value));
        }
        var permission = permissionLevel(skill.permissionLevel);
        var links = [];
        if (skill.githubUrl) links.push(h('a', { key: 'open', className: 'sm-fact-link', href: skill.githubUrl, target: '_blank', rel: 'noopener noreferrer' }, T('card.original'), h(Icon, { name: 'external', size: 11 })));
        if (skill.githubRawUrl) links.push(h('a', { key: 'raw', className: 'sm-fact-link', href: skill.githubRawUrl, target: '_blank', rel: 'noopener noreferrer' }, 'SKILL.md', h(Icon, { name: 'external', size: 11 })));
        var shownCategory = showOriginal ? skill.categoryName : (skill.categoryNameZh || skill.categoryName);
        return h('section', { className: 'sm-facts' },
          h('h2', { className: 'sm-facts-title' }, T('fact.title')),
          h('dl', { className: 'sm-facts-list' },
            row(T('fact.category'), shownCategory || '—'),
            row(T('fact.source'), skill.source || '—'),
            row(T('fact.heat'), metricText(skill, lang) || '—'),
            row(T('fact.status'), skill.originDocStatus === 'github-original' ? T('detail.statusVerified') : T('detail.statusPublic')),
            skill.marketSource === 'aas' || skill.marketSource === 'anthropic' ? row(T('fact.license'), skill.license ? (skill.licenseAttribution ? skill.license + ' · ' + skill.licenseAttribution : skill.license) : '—') : null,
            permission !== null ? row(T('fact.permission'), permissionLabel(permission) + ' · ' + permissionImpactLabel(permission)) : null,
            skill.marketSource === 'anthropic' ? row(T('fact.compatibility'), ((showOriginal ? skill.compatibilityLabel : skill.compatibilityLabelZh || skill.compatibilityLabel) || '—') + (skill.compatibilityNote ? ' — ' + skill.compatibilityNote : '')) : null,
            skill.marketSource === 'anthropic' && skill.requirements && skill.requirements.length > 0 ? row(T('fact.requirements'), skill.requirements.join(' · ')) : null,
            installedOk ? row(T('fact.installedAt'), fmtDateTime(inst.installedAt, lang, true) + (inst.updatedAt && inst.updatedAt !== inst.installedAt ? ' · ' + T('detail.updatedAt', { time: fmtDateTime(inst.updatedAt, lang, true) }) : '')) : null,
            links.length > 0 ? row(T('fact.doc'), h('span', { className: 'sm-fact-links' }, links)) : null,
            skill.bundles && skill.bundles.length > 0 ? h('div', { key: 'bundles', className: 'sm-fact-row' }, h('dt', null, T('fact.bundle')), h('dd', null, skill.bundles.map(function (id) { var found = null; for (var bi = 0; bi < collections.length; bi += 1) { if (collections[bi].slug === id) { found = collections[bi]; break; } } return found ? (showOriginal ? found.name : (found.nameZh || found.name)) : id; }).join(lang === 'en' ? ', ' : '、'))) : null
          )
        );
      }

      function relatedSkills(skill) {
        var out = [];
        var seen = Object.create(null);
        seen[skill.id] = true;
        var same = skills.filter(function (s) { return s.categorySlug === skill.categorySlug && !seen[s.id]; });
        same.sort(function (a, b) { return ((a.rank == null ? 9999 : a.rank) - (b.rank == null ? 9999 : b.rank)); });
        for (var i = 0; i < same.length && out.length < 5; i += 1) { out.push(same[i]); seen[same[i].id] = true; }
        var hot = trending.map(function (item) { return skillById.get(item.skillId); }).filter(function (s) { return s && !seen[s.id]; });
        for (var j = 0; j < hot.length && out.length < 5; j += 1) { out.push(hot[j]); seen[hot[j].id] = true; }
        return out;
      }

      function renderRelated(skill) {
        var items = relatedSkills(skill);
        if (items.length === 0) return null;
        return h('section', { className: 'sm-facts' },
          h('h2', { className: 'sm-facts-title' }, T('related.title')),
          items.map(function (item) {
            return h('button', { key: item.id, type: 'button', className: 'sm-related-item', onClick: function () { openSkill(item); } },
              h('span', { className: 'sm-related-text' },
                h('span', { className: 'sm-related-name' }, displayTitle(item, showOriginal)),
                h('span', { className: 'sm-related-copy' }, cardValue(item, lang, showOriginal))
              ),
              h('span', { className: 'sm-related-arrow' }, h(Icon, { name: 'chevronRight', size: 14 }))
            );
          })
        );
      }

      function renderMissing() {
        return h('div', { className: 'sm-view' },
          h('div', { className: 'sm-crumb-row' },
            h('button', { type: 'button', className: 'sm-back', onClick: function () { go({ view: 'directory' }); } }, h(Icon, { name: 'arrowLeft', size: 15 }), T('detail.back'))
          ),
          h('div', { className: 'sm-empty' },
            h('span', { className: 'sm-empty-icon' }, h(Icon, { name: 'search', size: 20 })),
            h('p', { className: 'sm-empty-title' }, T('missing.title')),
            h('p', { className: 'sm-empty-hint' }, T('missing.hint')),
            h('button', { type: 'button', className: 'sm-btn sm-btn-primary sm-btn-sm', onClick: function () { go({ view: 'directory' }); } }, T('detail.back'))
          )
        );
      }

      function renderSkillView() {
        var skill = skillById.get(route.id);
        if (!skill) return renderMissing();
        var inst = installedFor(skill);
        var installedOk = !!(inst && inst.exists !== false);
        var busy = busyInstall === skill.id;
        var bundled = bundledInfo(skill);
        var value = showOriginal ? (skill.description || '') : (skill.cardValueZh || skill.summaryZh || skill.descriptionZh || skill.description || '');
        var fit = cardFit(skill, lang, showOriginal);
        var pills = [];
        pills.push(h('button', { key: 'cat', type: 'button', className: 'sm-pill sm-pill-accent', title: T('category.jump'), onClick: function () { setSourceFilter('all'); setQuery(''); go({ view: 'directory' }); pickCategory(skill.categorySlug); } }, (showOriginal ? skill.categoryName : (skill.categoryNameZh || skill.categoryName)) || T('source.' + (skill.collection || 'install'))));
        if (typeof skill.rank === 'number') pills.push(h('span', { key: 'rank', className: 'sm-pill' }, '#' + skill.rank));
        var metric = metricText(skill, lang);
        if (metric) pills.push(h('span', { key: 'metric', className: 'sm-pill' }, metric));
        var permissionPill = renderPermissionPill(skill);
        if (permissionPill) pills.push(permissionPill);
        pills.push(h('span', { key: 'status', className: 'sm-pill' }, skill.originDocStatus === 'github-original' ? T('detail.statusVerified') : T('detail.statusPublic')));
        if (skill.blockedReason || skill.installMode === 'unavailable') pills.push(h('span', { key: 'blocked', className: 'sm-pill sm-pill-red' }, T('card.unavailable')));
        if (bundled) pills.push(h('span', { key: 'bundled', className: 'sm-pill sm-pill-green', title: T('card.bundledHint') }, h(Icon, { name: 'check', size: 12 }), T('card.bundled')));
        else if (installedOk) pills.push(h('span', { key: 'inst', className: 'sm-pill sm-pill-green' }, h(Icon, { name: 'check', size: 12 }), T('card.installed')));
        return h('div', { className: 'sm-view' },
          h('div', { className: 'sm-crumb-row' },
            h('button', { type: 'button', className: 'sm-back', onClick: function () { go({ view: 'directory' }); } }, h(Icon, { name: 'arrowLeft', size: 15 }), T('detail.back'))
          ),
          h('section', { className: 'sm-detail-hero' },
            h('div', { className: 'sm-detail-pills' }, pills),
            h('h1', { className: 'sm-detail-title' }, displayTitle(skill, showOriginal)),
            !showOriginal ? h('p', { className: 'sm-detail-name-original', lang: 'en' }, skill.name) : null,
            value ? h('p', { className: 'sm-detail-value' }, value) : null,
            fit ? h('p', { className: 'sm-detail-fit' }, h('span', { className: 'sm-fit-tag' }, T('card.fit')), fit) : null,
            !showOriginal && skill.marketSource === 'anthropic' ? h('p', { className: 'sm-note sm-translated-note' }, T('source.note.anthropic')) : null,
            !showOriginal && skill.marketSource !== 'anthropic' && (skill.marketSource === 'aas' || (skill.titleZh && skill.titleZh !== skill.name)) ? h('p', { className: 'sm-note sm-translated-note' }, T('translated.note')) : null
          ),
          renderInstallPanel(skill, inst, installedOk, busy),
          renderPackPanel(skill),
          h('div', { className: 'sm-cols' },
            h('div', { className: 'sm-main-col' }, renderPermissionSection(skill), renderDetailMain(skill)),
            h('aside', { className: 'sm-side-col' }, renderFacts(skill, inst, installedOk), renderRelated(skill))
          )
        );
      }

      function renderCollectionView() {
        var col = null;
        for (var i = 0; i < collections.length; i += 1) { if (collections[i].slug === route.slug) { col = collections[i]; break; } }
        if (!col) return renderMissing();
        var items = (col.skillIds || []).map(function (id) { return skillById.get(id); }).filter(Boolean);
        var colPlugin = pluginForCollection(col.slug);
        var colPluginOk = !!(colPlugin && colPlugin.exists !== false);
        var colPacking = busyPack === packKeyForCollection(col.slug);
        var bundledItems = items.filter(function (s) { return !!bundledInfo(s); });
        var bundledNames = bundledItems.map(function (s) { return displayTitle(s, showOriginal); }).join(lang === 'en' ? ', ' : '、');
        var colMigrated = !!migrationInfo(colPlugin);
        var packable = items.filter(function (s) { return s.installMode !== 'doc-only' && s.installMode !== 'unavailable' && !s.blockedReason && !bundledInfo(s); });
        var packRow = null;
        if (packable.length > 0 || colPluginOk) {
          var packTexts = [];
          if (colPluginOk) {
            packTexts.push(h('p', { key: 'done', className: 'sm-pack-done-line' }, T('pack.installedLine', { name: colPlugin.name || col.name }), ' ', h('span', { className: 'sm-panel-hint' }, '· ' + T('pack.installedAt', { time: fmtDateTime(colPlugin.installedAt, lang, true) }))));
          }
          if (bundledItems.length > 0) {
            packTexts.push(h('p', { key: 'bundled', className: 'sm-note-warn' }, packable.length > 0 ? T('col.bundledSkipped', { names: bundledNames }) : T('col.bundledOnlyHint')));
          }
          if (colPluginOk && colMigrated) {
            packTexts.push(h('p', { key: 'migrate', className: 'sm-note-warn' }, T('installed.migratedPluginHint')));
          }
          if (packable.length > 0) packTexts.push(h('p', { key: 'hint', className: 'sm-panel-hint' }, T('col.packHint')));
          var packActions = [];
          var colBlocked = colPacking || !!busyPack || !!busyInstall || !!busyUninstall;
          if (colPluginOk) {
            packActions.push(h('button', { key: 'rm', type: 'button', className: 'sm-btn sm-btn-danger-soft sm-btn-sm', disabled: colBlocked, title: colBlocked && !colPacking ? T('toast.busyOther') : undefined, onClick: function () { setUninstallConfirm(uninstallConfirm === colPlugin.slug ? null : colPlugin.slug); } }, h(Icon, { name: 'trash', size: 13 }), T('pack.uninstall')));
          }
          if (packable.length > 0) {
            packActions.push(h('button', { key: 'pack', type: 'button', className: 'sm-btn ' + (colPluginOk ? 'sm-btn-soft' : 'sm-btn-primary') + ' sm-btn-sm', disabled: colBlocked || (colPluginOk && colMigrated), title: (colPluginOk && colMigrated) ? T('installed.migratedPluginHint') : (colBlocked && !colPacking ? T('toast.busyOther') : undefined), onClick: function () { runPackCollection(col); } }, colPacking ? h(Spinner) : h(Icon, { name: 'spark', size: 13 }), colPacking ? T('col.packing') : (colPluginOk ? T('col.packAgain') : T('col.pack'))));
          }
          packRow = h(React.Fragment, null,
            h('div', { className: 'sm-col-pack' },
              h('div', { className: 'sm-col-pack-text' }, packTexts),
              h('div', { className: 'sm-panel-actions' }, packActions)
            ),
            colPluginOk && uninstallConfirm === colPlugin.slug ? renderConfirm(colPlugin) : null
          );
        }
        return h('div', { className: 'sm-view' },
          h('div', { className: 'sm-crumb-row' },
            h('button', { type: 'button', className: 'sm-back', onClick: function () { go({ view: 'directory' }); } }, h(Icon, { name: 'arrowLeft', size: 15 }), T('detail.back'))
          ),
          h('section', { className: 'sm-col-hero' },
            h('span', { className: 'sm-eyebrow' }, col.badge || T('col.eyebrow')),
            h('h1', { className: 'sm-col-title' }, showOriginal ? col.name : (col.nameZh || col.name)),
            (showOriginal ? col.description : (col.descriptionZh || col.description)) ? h('p', { className: 'sm-col-lead' }, cleanInline(showOriginal ? col.description : (col.descriptionZh || col.description), lang)) : null,
            !showOriginal && col.descriptionZh ? h('p', { className: 'sm-note sm-translated-note' }, T('translated.note')) : null,
            h('div', { className: 'sm-detail-pills' }, h('span', { className: 'sm-pill' }, T('col.count', { count: items.length }))),
            packRow
          ),
          items.length === 0 ? h('div', { className: 'sm-empty' }, h('p', { className: 'sm-empty-title' }, T('empty.title')), h('p', { className: 'sm-empty-hint' }, T('empty.hint')))
            : h('div', { className: 'sm-collection-list' }, items.map(function (skill, index) {
              var inst = installedFor(skill);
              var metric = metricText(skill, lang);
              return h('div', {
                key: skill.id,
                className: 'sm-col-row',
                role: 'button',
                tabIndex: 0,
                onClick: function (event) {
                  var target = event.target;
                  if (target && target.closest && target.closest('button,a,select,input')) return;
                  openSkill(skill);
                },
                onKeyDown: function (event) { if (event.key === 'Enter' || event.key === ' ') { if (event.target !== event.currentTarget) return; event.preventDefault(); openSkill(skill); } },
              },
                h('span', { className: 'sm-col-index' }, pad2(index + 1)),
                h('div', { className: 'sm-col-body' },
                  h('span', { className: 'sm-col-meta' }, h('b', null, (showOriginal ? skill.categoryName : (skill.categoryNameZh || skill.categoryName)) || T('source.' + (skill.collection || 'install'))), metric ? ' · ' + metric : ''),
                  h('h2', { className: 'sm-col-row-name', title: showOriginal ? undefined : skill.name }, displayTitle(skill, showOriginal)),
                  h('p', { className: 'sm-col-row-copy' }, cardValue(skill, lang, showOriginal))
                ),
                h('div', { className: 'sm-col-action' }, renderCardAction(skill, inst))
              );
            }))
        );
      }

      function renderInstalledView() {
        if (installedError && !installed) {
          return h('div', { className: 'sm-view' },
            renderErrorCard('error.installedTitle', installedError, function () { loadInstalled(); }, installedBusy)
          );
        }
        if (!installed) {
          return h('div', { className: 'sm-view', 'aria-busy': 'true' },
            h('div', { className: 'sm-skel sm-skel-row' }),
            h('div', { className: 'sm-skel sm-skel-row' }),
            h('div', { className: 'sm-skel sm-skel-row' })
          );
        }
        var entries = installed.entries || [];
        return h('div', { className: 'sm-view' },
          h('div', { className: 'sm-inst-head-row' },
            h('div', { className: 'sm-inst-heading' },
              h('h1', { className: 'sm-inst-title' }, T('installed.title')),
              h('p', { className: 'sm-inst-sub' }, T('installed.sub')),
              h('p', { className: 'sm-inst-sub sm-inst-path' }, h('span', { className: 'sm-inst-path-label' }, T('installed.skillsPath')), ' ', h('code', { className: 'sm-monopath' }, installed.skillsRoot)),
              installed.pluginsRoot ? h('p', { className: 'sm-inst-sub sm-inst-path' }, h('span', { className: 'sm-inst-path-label' }, T('installed.pluginsPath')), ' ', h('code', { className: 'sm-monopath' }, installed.pluginsRoot)) : null
            ),
            h('div', { className: 'sm-panel-actions' },
              h('button', { type: 'button', className: 'sm-btn sm-btn-soft sm-btn-sm', disabled: probing || installedBusy, onClick: handleProbe }, (probing || installedBusy) ? h(Spinner) : h(Icon, { name: 'refresh', size: 13 }), T('installed.refreshState'))
            )
          ),
          installedError ? h('p', { className: 'sm-note-warn', role: 'alert' }, (installedError.message || T('error.installedTitle')) + ' ' + (installedError.next || '')) : null,
          installed.probed === false ? h('p', { className: 'sm-note-warn' }, T('installed.notProbed')) : null,
          entries.length === 0
            ? h('div', { className: 'sm-empty' },
              h('span', { className: 'sm-empty-icon' }, h(Icon, { name: 'spark', size: 20 })),
              h('p', { className: 'sm-empty-title' }, T('installed.emptyTitle')),
              h('p', { className: 'sm-empty-hint' }, T('installed.emptyHint')),
              h('button', { type: 'button', className: 'sm-btn sm-btn-primary sm-btn-sm', onClick: function () { switchTab('directory'); } }, T('installed.goBrowse'))
            )
            : h('div', { className: 'sm-inst-list' }, entries.map(function (entry) {
              if (entry.kind === 'plugin') return renderPluginEntry(entry);
              var inCatalog = skillById.get(entry.skillId) || null;
              var migrated = migrationInfo(entry);
              var reinstalling = busyInstall === entry.skillId;
              var removing = busyUninstall === entry.slug;
              return h('article', { key: entry.slug, className: 'sm-inst-item' },
                h('div', { className: 'sm-inst-top' },
                  h('div', { className: 'sm-inst-titles' },
                    h('h3', { className: 'sm-inst-name' }, inCatalog ? (showOriginal ? entry.name : (inCatalog.titleZh || entry.name)) : (entry.name || entry.slug), entry.skillName && entry.skillName !== entry.name ? h('code', { className: 'sm-inst-slug' }, entry.skillName) : null),
                    (inCatalog && !showOriginal ? (inCatalog.cardValueZh || inCatalog.descriptionZh || inCatalog.summaryZh || entry.description) : entry.description) ? h('p', { className: 'sm-inst-desc' }, inCatalog && !showOriginal ? (inCatalog.cardValueZh || inCatalog.descriptionZh || inCatalog.summaryZh || entry.description) : entry.description) : null
                  ),
                  visibleBadge(entry)
                ),
                h('div', { className: 'sm-inst-meta' },
                  h('span', { className: 'sm-pill' }, T('market.' + (entry.marketSource || 'qiaomu'))),
                  h('span', { className: 'sm-dot' }, '·'),
                  h('span', null, T('installed.installedAt', { time: fmtDateTime(entry.installedAt, lang, false) })),
                  h('span', { className: 'sm-dot' }, '·'),
                  h('span', null, T('installed.files', { count: entry.fileCount })),
                  h('span', { className: 'sm-dot' }, '·'),
                  h('code', { className: 'sm-monopath' }, entry.path)
                ),
                entry.exists === false ? h('p', { className: 'sm-inst-note' }, T('installed.existsMissingHint')) : (entry.visible === false ? h('p', { className: 'sm-inst-note' }, T('installed.notVisibleHint')) : null),
                migrated ? h('p', { className: 'sm-note-warn' }, T('installed.migratedSkillHint')) : null,
                h('div', { className: 'sm-inst-actions' },
                  inCatalog ? h('button', { type: 'button', className: 'sm-btn sm-btn-ghost sm-btn-sm', onClick: function () { openSkill(inCatalog); } }, T('installed.viewDetail')) : null,
        entry.skillId && !migrated ? h('button', { type: 'button', className: 'sm-btn sm-btn-soft sm-btn-sm', disabled: !!busyInstall || removing, onClick: function () { runInstall(entry.skillId, entry.marketSource || 'qiaomu'); } }, reinstalling ? h(Spinner) : h(Icon, { name: 'refresh', size: 13 }), reinstalling ? T('card.installing') : T('installed.reinstall')) : null,
                  h('button', { type: 'button', className: 'sm-btn sm-btn-danger-soft sm-btn-sm', disabled: !!busyUninstall || reinstalling, onClick: function () { setUninstallConfirm(uninstallConfirm === entry.slug ? null : entry.slug); } }, h(Icon, { name: 'trash', size: 13 }), entry.exists === false ? T('installed.forget') : T('installed.uninstall'))
                ),
                uninstallConfirm === entry.slug ? renderConfirm(entry) : null
              );
            }))
        );
      }

      function renderToast() {
        if (!toast) return null;
        var iconName = toast.kind === 'err' ? 'alert' : (toast.kind === 'info' ? 'spark' : 'check');
        return h('div', { className: 'sm-toast-wrap', 'aria-live': 'polite' },
          h('div', { className: 'sm-toast', 'data-kind': toast.kind, role: toast.kind === 'err' ? 'alert' : 'status' },
            h('span', { className: 'sm-toast-icon' }, h(Icon, { name: iconName, size: 16 })),
            h('div', { className: 'sm-toast-msg' },
              h('span', null, toast.message || ''),
              toast.next ? h('span', { className: 'sm-toast-next' }, toast.next) : null,
              Array.isArray(toast.list) && toast.list.length > 0 ? h('ul', { className: 'sm-toast-list' }, toast.list.map(function (note, index) { return h('li', { key: index }, note); })) : null,
              toast.detail ? h('details', { className: 'sm-toast-details' }, h('summary', null, T('notice.detail')), h('span', null, toast.detail)) : null
            ),
            h('button', { type: 'button', className: 'sm-toast-close', 'aria-label': T('action.close'), title: T('action.close'), onClick: function () { if (toastTimer.current) { clearTimeout(toastTimer.current); toastTimer.current = null; } setToast(null); } }, h(Icon, { name: 'x', size: 14 }))
          )
        );
      }

      var body;
      if (route.view === 'skill') body = catalog ? renderSkillView() : (catalogLoading ? renderLoading() : renderErrorCard('error.loadTitle', catalogError, function () { loadCatalog(false); }));
      else if (route.view === 'collection') body = catalog ? renderCollectionView() : (catalogLoading ? renderLoading() : renderErrorCard('error.loadTitle', catalogError, function () { loadCatalog(false); }));
      else if (route.view === 'installed') body = renderInstalledView();
      else if (catalogLoading && !catalog) body = renderLoading();
      else if (!catalog) body = renderErrorCard('error.loadTitle', catalogError, function () { loadCatalog(false); });
      else body = renderDirectory();

      return h(React.Fragment, null,
        h('style', null, CSS),
        h('div', { className: 'sm-root', ref: rootRef, 'data-sm-view': route.view }, renderMarketNotice(), renderTopbar(), body),
        renderToast()
      );
    }

    class ErrorBoundary extends React.Component {
      constructor(props) {
        super(props);
        this.state = { error: null };
        this.retry = this.retry.bind(this);
      }
      static getDerivedStateFromError(error) {
        return { error: error };
      }
      componentDidCatch(error, info) {
        try { console.error('[skill-market] page error', error, info); } catch (ignore) { /* ignore */ }
      }
      retry() {
        this.setState({ error: null });
      }
      render() {
        if (this.state.error) {
          var t = this.props.t || tFallback;
          return h('div', { className: 'sm-root' },
            h('style', null, CSS),
            h('div', { className: 'sm-empty', role: 'alert' },
              h('span', { className: 'sm-empty-icon' }, h(Icon, { name: 'alert', size: 20 })),
              h('p', { className: 'sm-empty-title' }, tr(t, 'crash.title')),
              h('p', { className: 'sm-empty-hint' }, tr(t, 'crash.hint')),
              h('button', { type: 'button', className: 'sm-btn sm-btn-primary sm-btn-sm', onClick: this.retry }, tr(t, 'action.retry'))
            )
          );
        }
        return this.props.children;
      }
    }

    /* ------------------------------------------------------------------ apply */

    function apply(ctx) {
      var boundT = null;
      function safe(label, fn) {
        try { return fn(); } catch (error) {
          try { console.error('[skill-market] ' + label, error); } catch (ignore) { /* ignore */ }
          return null;
        }
      }
      safe('locale.register', function () {
        ctx.effect(function () { return ctx.locale.register(NS, { zh: zh, en: en }); }, 'skill-market: locale');
      });
      if (ctx.locale && typeof ctx.locale.bind === 'function') {
        boundT = safe('locale.bind', function () { return ctx.locale.bind(NS); }) || null;
      }
      var activeT = function (key) { return (boundT || tFallback)(key); };

      /* Sidebar entry + full main panel: same market page, opened from the left navigation. */
      function MarketPanelIcon(props) {
        var size = (props && props.size) || 18;
        return h('svg', {
          width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7,
          strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false', className: 'sm-nav-icon',
        },
          h('path', { d: 'M5 8h14l-1.2 11.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8L5 8z' }),
          h('path', { d: 'M9 8V6.5a3 3 0 0 1 6 0V8' }),
          h('path', { d: 'M12 11.4l1 2.1 2.3.3-1.7 1.6.4 2.3-2-1.1-2 1.1.4-2.3-1.7-1.6 2.3-.3z' })
        );
      }
      function SkillMarketPanel(props) {
        var tt = props && typeof props.t === 'function' ? props.t : activeT;
        return h('div', { className: 'sm-mainpage', 'data-testid': 'skill-market-page' },
          h('div', { className: 'sm-mainpage-scroll' },
            h('div', { className: 'sm-mainpage-inner' },
              h(ErrorBoundary, { t: tt }, h(SkillMarket, { t: tt }))
            )
          )
        );
      }
      safe('slots:main', function () {
        ctx.slots.inject('main', function () {
          return ctx.slots.register({
            name: 'main',
            key: 'skill-market',
            locale: NS,
            inject: function () { return { t: activeT }; },
          }, SkillMarketPanel);
        });
      });
      safe('slots:sidebar.panellist', function () {
        ctx.slots.inject('sidebar.panellist', function () {
          return ctx.slots.register({
            name: 'sidebar.panellist',
            id: 'skill-market',
            order: 5,
            locale: NS,
            label: function () { return activeT('nav'); },
          }, MarketPanelIcon);
        });
      });
      safe('slots:plugins.tab', function () {
        ctx.slots.inject('plugins.tab', function () {
          return ctx.slots.register({
            name: 'plugins.tab',
            id: 'skill-market',
            order: -0.5,
            label: function () { return activeT('nav'); },
            locale: NS,
            inject: function () { return { t: activeT }; },
          }, function SkillMarketTab(props) {
            var tt = props && typeof props.t === 'function' ? props.t : activeT;
            return h(ErrorBoundary, { t: tt }, h(SkillMarket, { t: tt }));
          });
        });
      });
    }

    exports.name = 'skill-market';
    exports.apply = apply;
    exports.inject = ['locale', 'slots'];
    return module.exports;
  },
});
