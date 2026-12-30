<p align="center">
  <img src="icon.svg" width="72" height="72" alt="skill市场图标">
</p>

<h1 align="center">skill市场</h1>

<p align="center">在 DeepSeek Harness 中，发现、安装并把 Skill 打包成插件。</p>

<p align="center">
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/version-1.3.5-2f6f4e?style=flat-square" alt="版本 1.3.5"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-c2703d?style=flat-square" alt="MIT License"></a>
  <img src="https://img.shields.io/badge/DSH-%3E%3D0.3.0--rc.2-24443a?style=flat-square" alt="DSH >=0.3.0-rc.2">
</p>

**skill市场**（`dsh-skill-market`）是一个 DeepSeek Harness 插件。它把 [乔木 Skill 推荐网](https://skills.qiaomu.ai/)、[Agentic Awesome Skills](https://github.com/sickn33/agentic-awesome-skills) 和 [Anthropic Skills](https://github.com/anthropics/skills) 三个 Skill 来源放进同一个界面，让你可以直接浏览、搜索、安装，也可以把选中的 Skill 或合集打包成可启停的 DSH 插件。

> [!IMPORTANT]
> 本插件为每个可打包 Skill 展示 **0–5 级权限影响**和对应的**权限范围**。分级来自随包目录、技能文档与说明的静态归纳，是预览用的**静态参考**，**不代表安全判定**、安全认证或运行时沙箱。

## 功能亮点

- **三个来源，一处浏览**：在乔木 Skill 推荐网、Agentic Awesome Skills 和 Anthropic Skills 之间切换，按分类、榜单、合集或收藏查找 Skill。
- **中文与原文**：每个可打包 Skill 都有中文标题和中文简介，并可一键切回原文；搜索会同时匹配中文译文与英文原文。
- **安装与管理**：在详情页安装 Skill，在「已安装」中查看状态、更新、重装或卸载。
- **打包为插件**：单个 Skill 可以只保留需要的小节；整个合集可以打包成一个插件，直接交给 DSH 插件管理器安装。
- **两个入口**：左侧侧边栏的 **skill市场** 快捷入口，以及插件页里的 **skill市场** 标签页，共享同一套数据与状态。
- **与 DSH 协同**：支持中文输入法组合输入；已随 dsh-image-MCP 提供的 Mondo 海报 Skill 不再重复安装或打包。

## 安装

在 DSH 的插件管理页安装以下 Git 地址：

```text
github:00001ym/dsh-skill-market
```

安装并启用后，点击左侧边栏的 **skill市场**，或在 **插件 → skill市场** 打开界面。当前版本要求 DSH `>=0.3.0-rc.2`。

重新安装同一个 Git 地址可以获取默认分支上的最新版本；也可以在地址后加上 `#<commit>` 固定到某个提交。

## 使用

1. **选择来源**：在顶栏切换 A 乔木、B Awesome、C Anthropic 三个市场，也可以只看收藏。
2. **浏览与搜索**：按分类、榜单或合集浏览；搜索框支持中文、英文和中文输入法组合输入，按 `/` 可快速聚焦搜索框。
3. **安装 Skill**：打开详情页后点击安装。Skill 会装到 `<DSH_HOME>/skills/<名字>/`；未设置 `DSH_HOME` 时默认为 `~/.dsh/skills/`。
4. **切换显示语言**：用「中文｜原文」切换目录展示语言。中文模式下，机器翻译的文案会标注「仅供参考，原文为准」；Skill 正文本身不翻译。
5. **打包成插件**：在详情页选择需要的功能小节后打包单个 Skill，或在合集页打包整个合集。打包完成后，可在 **插件** 页或市场的「已安装」中启用、停用、重新打包或卸载。

## 打包的插件保存在哪里

默认保存在 `<DSH_HOME>/skill-market/plugins/<包名>/`；未设置 `DSH_HOME` 时，使用 `~/.dsh/skill-market/plugins/`。

可以用环境变量 `DSH_SKILL_MARKET_PLUGINS_DIR` 或插件配置 `pluginsDir` 指定其他目录，环境变量优先。打包目录不能是文件系统根目录。修改目录后，已经打包的插件不会自动迁移；继续使用原目录请把配置指回原位置，或在新目录重新打包。

## 权限影响分级与范围

市场为 **4316 个可打包 Skill**逐条展示 0–5 级权限影响，并说明该 Skill 可能涉及的权限范围。等级只描述“可能动到什么”，不判断代码是否恶意、是否有漏洞，也不代替宿主授权。

| 等级 | 颜色 | 权限影响 | 典型范围 |
| --- | --- | --- | --- |
| 0 | 白色 | 无或可忽略 | 纯对话、知识整理或通用参考输出，不接触本地环境或外部服务 |
| 1 | 绿色 | 几乎无影响 | 仅使用用户提供的内容、通用知识或无需工具的建议 |
| 2 | 黄色 | 中等影响 | 只读访问工作区文件、网页或只读工具 |
| 3 | 黄色 | 中等影响 | 在工作区写文件、生成或转换本地文件、运行本地脚本或构建测试 |
| 4 | 黄色 | 中等影响 | 外部服务写入、发送或发布、浏览器交互、使用凭据、全局安装或访问个人数据/硬件 |
| 5 | 红色 | 影响较大 | 修改系统配置或权限、不可逆删除、生产/资金等关键操作，或主动利用/攻击性安全操作 |

详情页会在等级旁给出中文的**权限范围**，例如读写哪些类型的文件、运行哪些命令、连接哪些外部服务或使用哪些凭据。范围会尽量写清涉及的类别，但它是从随包目录、`SKILL.md`、配套指南和脚本规则中归纳的摘要，不是完整审计结论：

- 分级与范围是随包快照的**静态参考**，不代表安全判定或运行时沙箱，也不保证穷尽所有访问。
- 实际权限由 DSH 的宿主授权、工具权限设置、运行时限制和你的确认决定。安装或打包前，仍建议阅读原文。
- 缺少许可证或许可条件不明确的条目只作展示，不提供权限影响分级；缺少完整文档的可打包条目会保守地至少按 2 级展示，并注明依据有限。
- 从 1.3.3 起，界面不再展示旧版上游徽标，统一使用本分级与中文范围说明。

## 配置

| 设置 | 默认值 | 作用 |
| --- | --- | --- |
| `DSH_HOME` | `~/.dsh` | DSH 主目录；Skill、记录和默认打包目录都位于其下。 |
| `DSH_SKILL_MARKET_PLUGINS_DIR` / `pluginsDir` | `<DSH_HOME>/skill-market/plugins` | 打包插件保存位置；环境变量优先于插件配置。 |
| `DSH_SKILL_MARKET_CATALOG_URL` | 乔木 Skill 推荐网的公开目录 | 替换 A 源目录地址，仅接受 HTTPS。 |
| `DSH_SKILL_MARKET_AAS_CATALOG_URL` / `aasCatalogUrl` | 内置的 Agentic Awesome Skills 目录快照 | 可选的 HTTPS 远程目录；不可用时回退到内置目录。 |
| `DSH_SKILL_MARKET_ANTHROPIC_CATALOG_URL` / `anthropicCatalogUrl` | 内置的 Anthropic Skills 目录快照 | 可选的 HTTPS 远程目录；安装与打包仍只读取内置快照。 |
| `GITHUB_TOKEN` / `GH_TOKEN` | 未设置 | 向 GitHub 读取 Skill 文件时可选的访问令牌，用于提高请求额度。 |

目录缓存和安装记录保存在 `<DSH_HOME>/skill-market/`。收藏保存在浏览器的本地存储中，不上传。

**A 源暂时无法访问时**，市场会继续显示上次缓存的目录，说明缓存时间，并在提示条内提供「刷新」重试；不会把旧缓存显示成实时数据。

## 数据来源与许可

- **A · 乔木 Skill 推荐网**：目录和详情来自 [skills.qiaomu.ai](https://skills.qiaomu.ai/)，安装时从原文对应的 GitHub 仓库读取技能文件。
- **B · Agentic Awesome Skills**：目录来自 [sickn33/agentic-awesome-skills](https://github.com/sickn33/agentic-awesome-skills)。上游仓库代码为 MIT，原始文档为 CC BY 4.0；每个技能的实际许可与署名以详情页中的上游字段为准。不满足安装条件的条目会保留展示，但不可安装或打包。
- **C · Anthropic Skills**：收录 [anthropics/skills](https://github.com/anthropics/skills) 的一个固定快照，包含完整的技能目录和资源。19 个条目中有 18 个可安装或打包，均带 Apache-2.0 许可证；`doc-coauthoring` 因上游未明确许可证，仅作展示。为适配 DSH，该快照附有上游归属与修改说明，详见 `data/anthropic-skills/UPSTREAM_NOTICE.md` 与 `THIRD_PARTY_NOTICES.md`。
- **翻译说明**：目录中的中文标题和简介由随包翻译补全，仅用于辅助浏览；许可证、署名和技能正文均以原文为准。

本项目采用 [MIT 许可证](LICENSE)。第三方 Skill 与其资源保留各自的许可和署名，不因本项目的许可证而改变。

## 更新日志

### 1.3.5

- 修正 A 源的缓存提示：上游暂时无法访问时，不再笼统提示「网络不通」，而是说明 A 源上游暂不可用，并在提示条内提供「刷新」重试。

### 1.3.4

- 在 skill市场页面顶部新增醒目的权限提醒：市场整合了多元化技能包，部分项目对权限影响可能较大，现已进行标注分级，请注意甄别。

### 1.3.3

- 用 0–5 级权限影响和中文权限范围说明替代旧版徽标，并按白、绿、黄、红展示。
- 为所有可打包 Skill 提供逐条权限范围说明，同时注明静态参考、实际权限以运行时授权为准。
- 补齐所有可打包 Skill 的中文简介，并修正中文模式下的简介展示。
- 同步更新插件页简介、详情文档和版本信息。

### 1.3.2

- 重写项目首页与插件详情，聚焦安装、使用、配置、数据来源和许可。
- 默认打包目录在所有平台统一为 `<DSH_HOME>/skill-market/plugins`，仍可通过环境变量或插件配置覆盖。
- 新增 MIT 许可证文件与完整的版本更新日志。

完整历史与每次变化见 [CHANGELOG.md](CHANGELOG.md)。

## 反馈

遇到问题或有功能建议，请前往 [Issues](https://github.com/00001ym/dsh-skill-market/issues)。提交前可以先搜索是否已有相同问题；请勿在公开 Issue 中粘贴访问令牌、凭据或其他敏感信息。

## 许可证

[MIT](LICENSE) © 00001ym
