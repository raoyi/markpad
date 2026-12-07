# 开发与贡献

[返回 README](README.md) · [使用指南](docs/usage.md) · [更新记录](CHANGELOG.md)

## 本地开发

运行应用不需要开发依赖。源码直接运行，无打包、转译或构建步骤。

修改 HTML、CSS 和 JavaScript 后，直接刷新 index.html 或通过静态服务器查看。核心代码位于 assets；固定的解析和清理库位于 vendor。不要使用实际用户的指令文件或浏览器草稿作为测试夹具。

## 默认文档与 README 同步

README.md 是默认文档的唯一维护来源。为保持 file:// 离线使用、无需额外文件授权，也不添加网络读取，assets/app.js 内保留生成的 README 副本。首次打开显示 README.md；已有草稿优先恢复，默认文档没有原文件写入句柄。

修改 README 后运行：

~~~sh
npm run sync:readme
~~~

同步脚本只更新 assets/app.js 中明确标记的生成区域，保留区域外的 BOM 和换行格式，不改写浏览器草稿或用户文件。将 README 与生成结果一并提交；npm test 和 npm run test:browser 会检查是否同步，CI 不会悄悄修改源码。

运行应用仍不需要 Node.js 或构建步骤。scripts/sync-readme.cjs 仅用于维护项目默认文档，不属于最小站点文件。

## 测试环境

需要 Node.js 20 及以上版本。依赖只用于开发测试，版本由 package-lock.json 固定。

```sh
npm ci --ignore-scripts
npm test
npx playwright install chromium
npm run test:browser
```

Linux CI 安装浏览器及系统依赖：

```sh
npx playwright install --with-deps chromium
```

使用已经安装的 Chrome，可跳过下载 Chromium。PowerShell：

```powershell
$env:MARKPAD_BROWSER_CHANNEL = 'chrome'
npm run test:browser
```

macOS / Linux：

```sh
MARKPAD_BROWSER_CHANNEL=chrome npm run test:browser
```

测试环境变量使用 MARKPAD_BROWSER_CHANNEL，测试静态站点使用 /markpad/ 子路径。历史浏览器存储键仅为兼容已有草稿和偏好而保留，不作为项目名称。

核心测试使用 Node 内置测试运行器，不需要 Playwright。浏览器测试使用本机 HTTP 静态测试服务，同时验证 file://；该服务仅属于测试环境，应用部署不包含 Node 后端。

## 验证范围与限制

- 核心：文件名、统计、BOM / 换行保存、YAML 划分、字面查找、依赖哈希和脚本语法。
- 浏览器：多文档批量选择／拖放、每标签保存与撤销、工作区草稿恢复、标签关闭确认、分栏拖动与侧边栏折叠、离线与 HTTP 子路径、原生文件 API 模拟、下载、HTML 导出、XSS 清理、远程图片、中英文、响应式、目录定位、草稿及跨标签页竞态、撤销与输入法事件。
- 新问题应使用最小的合成文档复现，先补必要回归，再修复；测试应验证用户可观察的结果。
- 原生选择器和磁盘故障主要通过模拟覆盖；测试不代表所有浏览器或操作系统上的原生文件对话框均经过人工验证。发布前按目标环境手动打开、保存副本，并验证打印。

tests/browser.test.cjs 将截图和下载文件放入 test-results；它们是可删除的测试产物，不再写入 docs。

GitHub Actions 在 push / pull_request 时执行核心与 Chromium 浏览器测试，配置见 [.github/workflows/ci.yml](.github/workflows/ci.yml)。

## 修改约定

- 保持纯静态部署，应用不上传或在服务器存储用户文档；自动草稿仅写入浏览器。
- 远程 Markdown 和 HTML 图片默认加载。不要用预览清理放开脚本、事件属性或样式注入。
- 新界面文字在 assets/i18n.js 中提供简体中文和英文，默认简体中文。文档正文、文件名、用户标题不随界面语言翻译。
- 保持旧的 inkpad:draft:v1、inkpad:autosave:v1、inkpad:language:v1 存储命名空间，避免升级后丢失草稿或偏好。修改草稿结构时兼容既有字段。
- 拖放文件的 getAsFileSystemHandle 必须在 drop 事件当次执行时调用；保留句柄后再异步读取。写回权限仅在用户保存时请求，拒绝授权须保留修改。
- 不擅自格式化用户 Markdown。文件编码、BOM、换行和末尾换行的改变应可预期。
- 升级 vendor 依赖时同步版本、许可证、THIRD_PARTY_NOTICES.md、checksums.json，并运行安全与渲染回归。

提问或提交问题时，请提供浏览器／系统版本、部署方式、复现步骤、预期与实际结果，以及已脱敏的最小 Markdown 示例。不要提交真实用户内容、临时证书或开发依赖。

## 发布与目录清理

1. 更新 package.json、package-lock.json、index.html 及 README 中的版本，补充 CHANGELOG。
2. 运行 npm run sync:readme，再运行核心与浏览器测试，检查中英文界面及本地 / 静态部署。
3. 使用明确的文件清单打包。源码发布包包含根目录文档与元数据、assets、vendor、docs、scripts、tests、.github；内部根目录为 markpad/。
4. 校验 ZIP 能正常解压，清单与源文件一致，且不包含用户内容或开发输出。
5. 仅保留需要分发的最新版压缩包；dist 不提交 Git。旧包、一次性脚本、测试输出和 node_modules 可在验证完成后删除。

必须保留源码、测试、package-lock.json、固定运行依赖及许可证。node_modules 可通过 npm ci 恢复；test-results 由浏览器测试自动创建。最小站点的文件范围见[部署指南](docs/deployment.md)。

```text
应提交：assets/ vendor/ tests/ docs/ scripts/ .github/ 及根目录项目文件
不提交：node_modules/ test-results/ playwright-report/ dist/ .local/ *.log
```
