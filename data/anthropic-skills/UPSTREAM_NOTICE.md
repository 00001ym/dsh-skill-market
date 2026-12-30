# Anthropic Skills 上游快照说明

- 上游仓库：https://github.com/anthropics/skills
- 快照提交：`719bc4d770751e89b8937629f83a2f87bcdef070`（2026-12-22T19:49:57Z，marketplace 版本 1.0.0）
- 归档地址：https://codeload.github.com/anthropics/skills/zip/refs/heads/main
- 归档 SHA-256：`E060443418B3BC570C08006C82D36843149CBB46EA6A0CED7AA8A6E41CB549A8`（4744453 字节）
- 抓取时间：2026-12-29T11:05:19.317Z

本目录是经 DSH 适配的 `anthropic` 市场源快照。19 个上游技能中，18 个随包提供完整目录（含二进制资源与各自的 `LICENSE.txt`，均为 Apache-2.0）；`doc-coauthoring` 在上游没有独立许可证文件，因此只保留目录条目与原文链接，不随包附带文件，也不开放安装或打包。

适配内容：参考 DSH 约定重写 19 个技能描述（≤500 字符）；在 18 个随包技能中加入 DSH 运行时说明；修正 Claude 专属工具名、沙箱路径和“预装依赖”表述；把 `web-artifacts-builder` 的 bash/claude.ai 流程改写为跨平台 Node 脚本（`init-artifact.mjs`、`bundle-artifact.mjs`，Vite + html-inline）。

上游根目录的 `THIRD_PARTY_NOTICES.md` 与 `README.md` 一并保留在本目录。每个随包技能内仍保留其原始 `LICENSE.txt`。更详细的上游权利要求见 `THIRD_PARTY_NOTICES.md`。

生成命令：`node tools/build-anthropic-catalog.mjs --upstream <解压后的 skills-main 目录>`。生成脚本位于 `tools/build-anthropic-catalog.mjs`，适配补丁位于 `tools/anthropic-adapt/`。
