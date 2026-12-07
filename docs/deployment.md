# 部署指南

[返回 README](../README.md) · [使用指南](usage.md)

## 本地使用

解压项目后用浏览器打开 `index.html`。所有运行依赖位于本地，不需要安装 npm 包，也不需要启动服务。离线时可编辑、预览和保存；远程图片与外链需要网络。

也可以通过任意静态文件服务器访问。应用成品只包含 HTML、CSS、JavaScript 与本地资源，没有 PHP、Python、Go 或 Node.js 后端。

## 部署文件

运行时需要保留：

```text
index.html
assets/
vendor/
LICENSE
THIRD_PARTY_NOTICES.md
```

GitHub Pages 部署时另保留根目录的 `.nojekyll`。保留 `vendor/` 中的原始许可证及校验清单。可以同时提供 README 和 docs，但无需把 `node_modules/`、`test-results/`、临时脚本或旧版 ZIP 放到站点目录。

推荐 HTTPS，以便使用完整的浏览器文件 API。站点不需要上传接口、代理、数据库或用户文档目录。支持子路径部署，例如 `https://example.com/markpad/`；资源链接均为相对路径。

## GitHub Pages

1. 将项目推送到 [raoyi/markpad](https://github.com/raoyi/markpad) 或你自己的 GitHub 仓库。
2. 打开仓库的 **Settings → Pages → Build and deployment**。
3. Source 选择 **Deploy from a branch**，Branch 选择实际发布分支（例如 main），目录为 **/ (root)**。
4. 保存后访问 GitHub 提供的网址。

仓库根目录包含 `.nojekyll`，无需 Jekyll 或构建步骤。仓库的 GitHub Actions 工作流用于测试，不代替 Pages 的发布设置。不要把开发依赖和测试输出提交到发布分支。

## Nginx

将运行文件复制到站点目录，例如 `/var/www/markpad`：

```nginx
server {
    listen 80;
    server_name markdown.example.com;
    root /var/www/markpad;
    index index.html;

    location / {
        try_files $uri $uri/ =404;
    }

    add_header X-Content-Type-Options nosniff always;
    add_header Referrer-Policy no-referrer always;
}
```

加载 Nginx 默认的 `mime.types`，确保 HTML、CSS、JavaScript、SVG 使用正确类型。上述为基础静态配置；HTTPS 证书与 443 监听由站点维护者配置。

## Apache / IIS / 其他静态主机

- **Apache**：将运行文件置于 DocumentRoot，默认文档设为 index.html；不需要 PHP 模块或重写到服务端程序。
- **IIS**：启用静态内容，将 index.html 加入默认文档，确认 .js、.css、.svg 的 MIME 类型。
- **其他平台**：GitLab Pages、Cloudflare Pages 等可直接发布静态目录，构建步骤留空。

页面已设置 CSP 和 no-referrer。主机追加的安全策略若更严格，需要允许站点自身脚本、样式和所需图片来源。禁止远程图片的服务器 CSP 会使默认远程预览不可用。

## 更新与验证

先保存各标签页的重要修改，再更新运行文件；保持 assets、vendor 和 index.html 来自同一版本。验证：

1. 页面可以加载，切换中英文、编辑并预览 Markdown。
2. 打开一个副本文件，修改后保存；确认原生写回或下载流程符合浏览器能力。
3. 检查远程图片和浏览器控制台是否有 MIME、CSP 或缓存错误。

应用没有 Service Worker。浏览器可能缓存静态文件；更新后必要时强制刷新。浏览器草稿按站点来源和页面路径区分，改变域名、协议或路径会进入另一份存储；原地址中的草稿不会自动迁移。

服务器只提供静态应用。服务器访问日志可能记录网页和图片资源请求，应用不向服务器发送文档正文。
