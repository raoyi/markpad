'use strict';
(() => {
  // Chinese is the source language and the explicit default, regardless of browser locale.
  const messages = {
  "撤销 · Ctrl Z": "Undo · Ctrl Z",
  "撤销": "Undo",
  "重做 · Ctrl Shift Z / Ctrl Y": "Redo · Ctrl Shift Z / Ctrl Y",
  "重做": "Redo",
  "收起侧边栏": "Collapse sidebar",
  "展开侧边栏": "Expand sidebar",
  "调整编辑与预览宽度": "Resize editor and preview",
  "拖动调整宽度，双击恢复均分": "Drag to resize; double-click to restore equal widths",
  "已打开的文档": "Open documents",
  "关闭 {name}": "Close {name}",
  "关闭前保存 {name}？": "Save {name} before closing?",
  "部分文件无法打开：{files}": "Some files could not be opened: {files}",
  "文件": "File",
  "文件已在标签页中打开": "The file is already open in a tab",
  "目标文件已在其他标签页打开，请先关闭该标签页或选择其他位置": "The target file is open in another tab. Close that tab first or choose another location",
  "可同时打开多个文件，点击标签切换；关闭未保存的标签前会询问是否保存。": "Open several files and switch between their tabs. Closing an unsaved tab asks whether to save.",
  "无法读取文件，请检查权限或重新选择文件": "Could not read the file. Check permissions or choose the file again",
  "直接保存到原文件：{name} · Ctrl S": "Save directly to the original file: {name} \u00b7 Ctrl S",
  "首次保存请选择位置 · Ctrl S；Ctrl Shift S 另存为": "Choose a location on first save \u00b7 Ctrl S; Ctrl Shift S to Save As",
  "下载 Markdown 文件 · Ctrl S": "Download Markdown file \u00b7 Ctrl S",
  "未获得原文件的写入权限，请允许写入或使用另存为": "Write access to the original file was not granted. Allow writing or use Save As",

  "查找文本过长，请缩短到 4,096 个字符以内": "Search text is too long. Shorten it to 4,096 characters or fewer",
  "查找": "Find",
  "查找与替换": "Find and replace",
  "查找与替换 · Ctrl F / H": "Find and replace · Ctrl F / H",
  "查找文本": "Find text",
  "替换文本": "Replacement text",
  "区分大小写": "Match case",
  "上一个匹配": "Previous match",
  "下一个匹配": "Next match",
  "关闭查找": "Close search",
  "替换当前": "Replace current",
  "全部替换": "Replace all",
  "原样显示 HTML 标签": "Show literal HTML tags",
  "文档元数据 · YAML": "Document metadata · YAML",
  "混合换行": "Mixed EOL",
  "超过 10,000 处，请缩小查找范围": "More than 10,000 matches; narrow your search",
  "{current} / {count}": "{current} / {count}",
  "已替换 {count} 处": "Replaced {count} matches",
  "磁盘文件已被其他程序修改。覆盖将丢失外部修改。是否仍要覆盖？可取消后另存为，或关闭该标签后重新打开文件。": "The file on disk was changed by another program. Overwriting will discard those changes. Overwrite anyway? Cancel to Save As, or close this tab and reopen the file.",

  "墨派": "MARKPAD",
  "文档导航": "Document navigation",
  "墨派首页": "MARKPAD home",
  "新建文档": "New document",
  "打开本地文件": "Open local file",
  "文档目录": "Outline",
  "Markdown 标题目录": "Markdown outline",
  "只在你的设备上编辑": "Edit on your device",
  "无需账号 · 无文档上传 · 无云端存储": "No account · No uploads · No cloud storage",
  "文件名": "File name",
  "有未保存的修改": "Unsaved changes",
  "项目说明": "Project README",
  "快捷键与使用帮助": "Shortcuts and help",
  "导出 HTML": "Export HTML",
  "保存文件": "Save file",
  "Markdown 格式工具": "Markdown formatting",
  "标题": "Heading",
  "插入标题": "Insert heading",
  "粗体 · Ctrl B": "Bold · Ctrl B",
  "粗体": "Bold",
  "斜体 · Ctrl I": "Italic · Ctrl I",
  "斜体": "Italic",
  "删除线": "Strikethrough",
  "引用": "Quote",
  "插入引用": "Insert quote",
  "无序列表": "Bulleted list",
  "插入列表": "Insert list",
  "任务列表": "Task list",
  "插入任务列表": "Insert task list",
  "链接 · Ctrl K": "Link · Ctrl K",
  "插入链接": "Insert link",
  "图片（支持远程地址）": "Image (remote URLs supported)",
  "插入图片": "Insert image",
  "代码块": "Code block",
  "插入代码块": "Insert code block",
  "表格": "Table",
  "插入表格": "Insert table",
  "分隔线": "Horizontal rule",
  "插入分隔线": "Insert horizontal rule",
  "＋ 新建": "＋ New",
  "↗ 打开": "↗ Open",
  "显示模式": "View mode",
  "编辑": "Edit",
  "分屏": "Split",
  "预览": "Preview",
  "Markdown 源码": "Markdown source",
  "Markdown 编辑区域": "Markdown editor",
  "从一个 # 标题开始，写下你的想法…": "Start with a # heading and write down your ideas…",
  "渲染预览": "Rendered preview",
  "实时预览": "Live preview",
  "按滚动比例同步编辑与预览": "Synchronize editor and preview by scroll position",
  "同步滚动": "Sync scroll",
  "自动保存草稿": "Auto-save drafts",
  "自动保存": "Auto-save",
  "草稿自动保存到此浏览器": "Drafts are saved in this browser",
  "仅删除浏览器草稿，不清空当前编辑内容": "Delete the browser draft without clearing the editor",
  "清除草稿": "Clear draft",
  "0 字": "0 words / chars",
  "1 行": "1 line",
  "约 1 分钟": "About 1 min",
  "在这里，打开你的文字": "Drop your words here",
  "松开以打开 .md / .markdown / .txt 文件": "Drop to open a .md / .markdown / .txt file",
  "保存你的想法": "SAVE YOUR WORK",
  "当前文档还有未保存的修改": "This document has unsaved changes",
  "继续前，可以先保存到本地文件。": "Save your document to a local file before continuing.",
  "返回编辑": "Keep editing",
  "放弃修改": "Discard changes",
  "保存并继续": "Save and continue",
  "关闭帮助": "Close help",
  "使用帮助": "A LITTLE HELP",
  "专注写作，其余从简。": "Focus on your words.",
  "直接打开网页即可使用。打开、拖入或粘贴 Markdown，预览会实时更新。点击顶部文件名可以重命名。": "Open this page to get started. Open, drop, or paste Markdown to preview it as you type. Click the file name at the top to rename it.",
  "打开文件": "Open file",
  "保存 / 另存为": "Save / Save as",
  "Ctrl / ⌘ S · 加 Shift 另存": "Ctrl / ⌘ S · add Shift for Save as",
  "粗体 / 斜体 / 链接": "Bold / Italic / Link",
  "缩进 / 取消缩进": "Indent / Unindent",
  "默认开启自动草稿，底部“自动保存”开关可关闭，并记住此选择。关闭后保留已有草稿；状态栏可清除草稿。重新打开同一地址时可恢复已有草稿。草稿不替代本地文件保存。支持文件系统 API 的浏览器可直接写回原文件，其他环境会下载文件。远程图片默认加载，并可能向图片网站发送请求。": "Auto-save is on by default. Use the switch at the bottom to turn it off; your choice is remembered. Existing drafts are kept until you clear them, and can be restored when you reopen this address. Drafts do not replace saving a file. Browsers with the File System Access API can write to the original file; other browsers download a copy. Remote images load by default and send requests to their image hosts.",
  "界面语言": "Interface language",
  "语言已切换，但浏览器无法记住此设置": "Language changed, but this browser could not remember your choice",
  "未命名.md": "Untitled.md",
  "未命名": "Untitled",
  "自动保存草稿已开启": "Draft auto-save is on",
  "自动保存草稿已关闭；已有草稿保留": "Draft auto-save is off; existing drafts are kept",
  "当前开关已生效，但浏览器无法记住此设置": "The switch has changed, but this browser could not remember it",
  "其他标签页已更新草稿，请保存文件": "Another tab updated the draft. Please save your file",
  "自动保存已关闭": "Auto-save is off",
  "已有草稿保留；当前修改不会自动备份，请手动保存文件。": "Existing drafts are kept. Current changes will not be backed up automatically; save your file manually.",
  "已恢复草稿": "Draft restored",
  "已恢复草稿 {time}": "Draft restored at {time}",
  "已恢复上次草稿，原文件仍需点击“保存文件”保存": "Your last draft was restored. Use Save file to save it to disk",
  "草稿存储不可用，请保存文件": "Draft storage is unavailable. Please save your file",
  "草稿无法恢复，请保存文件": "Could not restore the draft. Please save your file",
  "浏览器存储被禁用或草稿已损坏。编辑与文件保存仍可使用。": "Browser storage is blocked or the draft is damaged. You can still edit and save files.",
  "草稿已保存 {time}": "Draft saved at {time}",
  "仅保存到当前浏览器，原文件请点击“保存文件”保存。": "Saved only in this browser. Use Save file to save to disk.",
  "草稿保存失败，请保存文件": "Draft save failed. Please save your file",
  "浏览器存储已满或不可用，当前修改尚未自动备份。": "Browser storage is full or unavailable. Your current changes have not been backed up.",
  "无法自动保存草稿：浏览器存储已满或不可用，请手动保存文件": "Could not auto-save: browser storage is full or unavailable. Please save your file manually",
  "草稿待保存…": "Draft save pending…",
  "下一次编辑、打开、新建、保存或关闭文档后会重新自动保存。": "Editing, opening, creating, saving or closing a document will create a new draft.",
  "自动保存已关闭，草稿不会自动重新生成。": "Auto-save is off, so a draft will not be recreated automatically.",
  "清除当前页面在浏览器中保存的草稿？当前编辑内容不会清空，{detail}": "Clear the browser draft for this page? The editor content will be kept. {detail}",
  "草稿已清除，修改或文件操作后自动保存": "Draft cleared. Edits or file operations will save a draft again",
  "草稿已清除，自动保存已关闭": "Draft cleared. Auto-save is off",
  "已清除浏览器草稿，当前编辑内容保留": "Browser draft cleared. Editor content has been kept",
  "草稿清除失败，请检查浏览器权限": "Could not clear the draft. Check browser permissions",
  "尚未保存": "Unsaved",
  "文件下载尚未确认，请确认文件已保存到本地": "Download is unconfirmed. Please check that the file is saved on your device",
  "{count} 字 / 词": "{count} words / chars",
  "{count} 行": "{count} lines",
  "约 {minutes} 分钟": "About {minutes} min",
  "行 {line}，列 {column}": "Ln {line}, Col {column}",
  "预览组件未能加载。请确认 vendor 文件夹完整，并使用现代浏览器。源码编辑与保存仍可使用。": "Preview components could not load. Check the vendor folder and use a modern browser. You can still edit and save the source.",
  "无标题": "Untitled heading",
  "用 # 标题，组织你的想法。": "Use # headings to organize your ideas.",
  "你的下一页，从这里开始。": "Your next page starts here.",
  "切换浅色主题": "Switch to light theme",
  "切换深色主题": "Switch to dark theme",
  "操作未完成：{error}": "Operation failed: {error}",
  "请检查文件权限后重试": "Check file permissions and try again",
  "Markdown 文档": "Markdown document",
  "已保存到本地": "Saved to your device",
  "已保存到 {name}": "Saved to {name}",
  "已发起下载": "Download started",
  "已发起下载，请确认浏览器已将文件保存到本地": "Download started. Please check that your browser saved the file",
  "文档仍有新修改，请先保存后再继续": "There are newer changes. Save them before continuing",
  "已发起文件下载。请确认文件已保存到本地，再继续替换当前文档。": "The download has started. Confirm that the file is saved on your device before replacing this document.",
  "请选择 .md、.markdown 或 .txt 文件": "Choose a .md, .markdown, or .txt file",
  "文件超过 8 MiB，请使用较小的 Markdown 文件": "The file is larger than 8 MiB. Choose a smaller Markdown file",
  "文件包含二进制内容或不是 UTF-8 文本": "The file contains binary data or is not UTF-8 text",
  "本地文件": "Local file",
  "已打开 {name}": "Opened {name}",
  "Markdown / 文本": "Markdown / Text",
  "新文档": "New document",
  "重点文字": "bold text",
  "斜体文字": "italic text",
  "删除文字": "deleted text",
  "链接文字": "link text",
  "图片描述": "image description",
  "在这里输入代码": "Enter code here",
  "写下你的想法": "Write your idea",
  "\n| 列一 | 列二 |\n| --- | --- |\n| 内容 | 内容 |\n": "\n| Column 1 | Column 2 |\n| --- | --- |\n| Content | Content |\n",
  "预览组件未加载，无法导出 HTML": "Preview components are unavailable. Could not export HTML",
  "已导出 HTML（远程图片仍引用原地址）": "HTML exported (remote images still use their original URLs)",
  "每次请只打开一个 Markdown 文件": "Open one Markdown file at a time",
  "预览不可用，目录已暂停。": "The outline is paused until preview is available.",
  "预览失败：文档结构过于复杂或格式异常。正文仍可编辑和保存。": "Could not preview this document. Its structure may be too complex or invalid. You can still edit and save the source.",
  "预览失败，无法导出 HTML，请先修正文档。": "Could not export HTML. Fix the document preview first.",
  "草稿已被其他标签页清除，当前内容未备份。": "The draft was cleared in another tab. This content is not backed up.",
  "当前内容仍保留在此页，编辑后将按自动保存开关重新备份。": "Your content is still in this tab. Further edits will follow your auto-save setting.",
  "作者：": "Author: "
};
  // Keep legacy storage keys so renaming the app preserves user data.
  const preferenceKey = 'inkpad:language:v1:' + location.pathname;
  let language = 'zh-CN';
  try { if (localStorage.getItem(preferenceKey) === 'en') language = 'en'; } catch {}
  function t(key, parameters = {}) {
    const template = language === 'en' && Object.prototype.hasOwnProperty.call(messages, key) ? messages[key] : key;
    return template.replace(/\{(\w+)\}/g, (match, name) => {
      const value = parameters[name];
      return value === undefined ? match : String(typeof value === 'function' ? value() : value);
    });
  }
  // Register static text once. Never collect document source, rendered content, filenames,
  // heading text, or dynamic status messages. Replacing text nodes preserves icons/shortcuts.
  const textRecords = [];
  const attributeRecords = [];
  const excluded = 'script,style,textarea,option,#preview,#outline,#toast,#editor-hint,#file-state,#word-count,#line-count,#read-time,#cursor-position';
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node.parentElement.closest(excluded)) continue;
    const match = node.nodeValue.match(/^(\s*)([\s\S]*?)(\s*)$/);
    if (Object.prototype.hasOwnProperty.call(messages, match[2])) textRecords.push({node, key:match[2], before:match[1], after:match[3]});
  }
  document.querySelectorAll('[title],[aria-label],[placeholder]').forEach(element => {
    if (element.closest('#preview,#outline')) return;
    for (const attribute of ['title','aria-label','placeholder']) {
      const key = element.getAttribute(attribute);
      if (Object.prototype.hasOwnProperty.call(messages, key)) attributeRecords.push({element,attribute,key});
    }
  });
  function apply() {
    document.documentElement.lang = language;
    for (const record of textRecords) record.node.nodeValue = record.before + t(record.key) + record.after;
    for (const record of attributeRecords) record.element.setAttribute(record.attribute,t(record.key));
    const select = document.getElementById('language-select');
    if (select) select.value = language;
  }
  function setLanguage(value, remember = true) {
    language = value === 'en' ? 'en' : 'zh-CN';
    let persisted = true;
    if (remember) {
      try { localStorage.setItem(preferenceKey,language); } catch { persisted = false; }
    }
    apply();
    window.dispatchEvent(new Event('markpad:languagechange'));
    return persisted;
  }
  window.addEventListener('storage', event => {
    if (event.key === preferenceKey || event.key === null) setLanguage(event.newValue,false);
  });
  window.MarkpadI18n = {t,apply,setLanguage,get language(){return language;}};
})();
