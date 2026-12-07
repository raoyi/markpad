# 墨派 · MARKPAD

一个用于编辑 AI agent、harness 指令文件和日常文档的纯静态 Markdown 编辑器。

作者：[**RaoYi**](https://github.com/raoyi/markpad) · 当前版本：**1.6.9** · [MIT 许可证](LICENSE)

## 快速开始

1. 下载项目并解压，保留 `index.html`、`assets/` 和 `vendor/`。
2. 用现代浏览器打开 `index.html`，或将静态文件部署到服务器；首次打开显示本 README，已有草稿会优先恢复。
3. 一次打开或拖入多个 `AGENTS.md`、`CLAUDE.md`、`SKILL.md` 等文件，通过标签切换编辑；拖动分屏中间的分隔条调整宽度，顶部 ☰ 可收起侧边栏。
4. 在当前标签点击「保存文件」或按 Ctrl / ⌘ S，已关联的文件直接保存回原位置；新文档首次选择位置。不支持直接写回的浏览器会下载文件。自动草稿不能替代文件保存。

运行应用无需安装依赖、构建或启动后端。PHP、Python、Go、Node.js 等服务端运行时均不需要。推荐 Chrome / Edge；其他现代浏览器可使用下载保存方式。

## 修改 README 后同步

每次修改 `README.md` 后，请在项目根目录运行：

```sh
npm run sync:readme
```

该命令会把 README 更新到编辑器的离线默认文档中。同步后，将 `README.md` 与 `assets/app.js` 一并提交或发布。

此维护命令需要 Node.js 20 或以上版本，无需先安装 npm 依赖。正常使用编辑器不需要 Node.js。测试和 CI 会检查是否已同步。

## 主要功能

- 多文档标签页、批量打开与拖放，每个文档独立保存、撤销／重做及格式保留。
- 编辑、分屏、预览三种模式，可拖动分栏宽度，侧边栏可收起／展开；标题目录、查找替换、格式工具和 HTML 导出。
- 单独预览 YAML 元数据；可原样显示 `<instructions>` 等提示词标签。
- 保留 UTF-8 BOM、常见换行格式和末尾换行，减少编辑指令文件时的无关 diff。
- 原生选择器及支持的拖放方式保留原文件，保存按钮和 Ctrl / ⌘ S 直接写回；首次保存选择一次位置，Ctrl / ⌘ Shift S 另存为。保留外部修改检查和下载确认。
- 浏览器草稿默认自动保存全部打开的标签，可关闭、恢复和清除，兼容旧版单文档草稿。
- 紧凑文件／标签栏，语言、主题、帮助和 HTML 导出并入格式工具栏，为编辑／预览保留更多高度。
- 简体中文默认界面、English 切换、淡蓝色与深色主题、移动端布局。
- 远程 Markdown 图片与 HTML 图片默认加载，无 CDN 运行依赖。

## 文档

| 你想了解 | 文档 |
| --- | --- |
| 编辑 agent / harness、保存、草稿、快捷键与常见问题 | [使用指南](docs/usage.md) |
| 本地运行、GitHub Pages、Nginx / Apache / IIS | [部署指南](docs/deployment.md) |
| 安装开发依赖、运行测试、贡献与发布文件范围 | [开发与贡献](CONTRIBUTING.md) |
| 最近版本的变化 | [更新记录](CHANGELOG.md) |
| 依赖版本与许可证 | [第三方声明](THIRD_PARTY_NOTICES.md) |

## 文件与隐私

编辑器不上传或在服务器上保存文档，没有账号、数据库、统计或遥测。自动草稿和偏好仅保存在当前浏览器。远程图片会直接请求图片网站；图片 URL 及访问 IP 可被图片提供者看到，页面来源不发送。

仅支持 UTF-8 的 `.md`、`.markdown`、`.txt` 文件，打开上限为 8 MiB。相对图片以编辑器网页地址为基准，浏览器不能自动读取 Markdown 文件旁的图片。更完整的兼容性与限制见[使用指南](docs/usage.md)。

## 项目结构

```text
index.html                 应用入口
assets/                    应用脚本、样式与图标
vendor/                    固定版本的运行依赖与许可证
docs/                      使用与部署说明
scripts/sync-readme.cjs     同步 README 离线默认文档（仅开发使用）
tests/                     核心测试与浏览器测试
.github/workflows/ci.yml    GitHub Actions 验证
package.json               仅用于开发测试
CONTRIBUTING.md             开发与贡献说明
CHANGELOG.md                更新记录
LICENSE                    MIT 许可证
THIRD_PARTY_NOTICES.md      第三方声明
```
