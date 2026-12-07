'use strict';
(() => {
  const $ = id => document.getElementById(id);
  let editor = $('editor');
  const preview = $('preview');
  const previewScroll = $('preview-scroll');
  const filename = $('filename');
  const helpers = window.MarkpadMarkdown;
  const i18n = window.MarkpadI18n;
  const t = i18n.t;
  const safeName = (value, extension) => helpers.safeFilename(value, extension, t('未命名'));
  filename.value = 'README.md';
  const MAX_BYTES = 8 * 1024 * 1024;
  // BEGIN GENERATED README
  const DEFAULT_DOCUMENT = "# 墨派 · MARKPAD\n\n一个用于编辑 AI agent、harness 指令文件和日常文档的纯静态 Markdown 编辑器。\n\n作者：[**RaoYi**](https://github.com/raoyi/markpad) · 当前版本：**1.6.9** · [MIT 许可证](LICENSE)\n\n## 快速开始\n\n1. 下载项目并解压，保留 `index.html`、`assets/` 和 `vendor/`。\n2. 用现代浏览器打开 `index.html`，或将静态文件部署到服务器；首次打开显示本 README，已有草稿会优先恢复。\n3. 一次打开或拖入多个 `AGENTS.md`、`CLAUDE.md`、`SKILL.md` 等文件，通过标签切换编辑；拖动分屏中间的分隔条调整宽度，顶部 ☰ 可收起侧边栏。\n4. 在当前标签点击「保存文件」或按 Ctrl / ⌘ S，已关联的文件直接保存回原位置；新文档首次选择位置。不支持直接写回的浏览器会下载文件。自动草稿不能替代文件保存。\n\n运行应用无需安装依赖、构建或启动后端。PHP、Python、Go、Node.js 等服务端运行时均不需要。推荐 Chrome / Edge；其他现代浏览器可使用下载保存方式。\n\n## 修改 README 后同步\n\n每次修改 `README.md` 后，请在项目根目录运行：\n\n```sh\nnpm run sync:readme\n```\n\n该命令会把 README 更新到编辑器的离线默认文档中。同步后，将 `README.md` 与 `assets/app.js` 一并提交或发布。\n\n此维护命令需要 Node.js 20 或以上版本，无需先安装 npm 依赖。正常使用编辑器不需要 Node.js。测试和 CI 会检查是否已同步。\n\n## 主要功能\n\n- 多文档标签页、批量打开与拖放，每个文档独立保存、撤销／重做及格式保留。\n- 编辑、分屏、预览三种模式，可拖动分栏宽度，侧边栏可收起／展开；标题目录、查找替换、格式工具和 HTML 导出。\n- 单独预览 YAML 元数据；可原样显示 `<instructions>` 等提示词标签。\n- 保留 UTF-8 BOM、常见换行格式和末尾换行，减少编辑指令文件时的无关 diff。\n- 原生选择器及支持的拖放方式保留原文件，保存按钮和 Ctrl / ⌘ S 直接写回；首次保存选择一次位置，Ctrl / ⌘ Shift S 另存为。保留外部修改检查和下载确认。\n- 浏览器草稿默认自动保存全部打开的标签，可关闭、恢复和清除，兼容旧版单文档草稿。\n- 紧凑文件／标签栏，语言、主题、帮助和 HTML 导出并入格式工具栏，为编辑／预览保留更多高度。\n- 简体中文默认界面、English 切换、淡蓝色与深色主题、移动端布局。\n- 远程 Markdown 图片与 HTML 图片默认加载，无 CDN 运行依赖。\n\n## 文档\n\n| 你想了解 | 文档 |\n| --- | --- |\n| 编辑 agent / harness、保存、草稿、快捷键与常见问题 | [使用指南](docs/usage.md) |\n| 本地运行、GitHub Pages、Nginx / Apache / IIS | [部署指南](docs/deployment.md) |\n| 安装开发依赖、运行测试、贡献与发布文件范围 | [开发与贡献](CONTRIBUTING.md) |\n| 最近版本的变化 | [更新记录](CHANGELOG.md) |\n| 依赖版本与许可证 | [第三方声明](THIRD_PARTY_NOTICES.md) |\n\n## 文件与隐私\n\n编辑器不上传或在服务器上保存文档，没有账号、数据库、统计或遥测。自动草稿和偏好仅保存在当前浏览器。远程图片会直接请求图片网站；图片 URL 及访问 IP 可被图片提供者看到，页面来源不发送。\n\n仅支持 UTF-8 的 `.md`、`.markdown`、`.txt` 文件，打开上限为 8 MiB。相对图片以编辑器网页地址为基准，浏览器不能自动读取 Markdown 文件旁的图片。更完整的兼容性与限制见[使用指南](docs/usage.md)。\n\n## 项目结构\n\n```text\nindex.html                 应用入口\nassets/                    应用脚本、样式与图标\nvendor/                    固定版本的运行依赖与许可证\ndocs/                      使用与部署说明\nscripts/sync-readme.cjs     同步 README 离线默认文档（仅开发使用）\ntests/                     核心测试与浏览器测试\n.github/workflows/ci.yml    GitHub Actions 验证\npackage.json               仅用于开发测试\nCONTRIBUTING.md             开发与贡献说明\nCHANGELOG.md                更新记录\nLICENSE                    MIT 许可证\nTHIRD_PARTY_NOTICES.md      第三方声明\n```\n";
  // END GENERATED README
  let savedText = DEFAULT_DOCUMENT;
  let savedFilename = safeName(filename.value);
  let fileHandle = null;
  let diskRaw = null;
  let formatRaw = null;
  let fileFormat = {bom:false, eol:'\n'};
  let diskConflict = false;
  let mixedEndings = false;
  let downloadPending = false;
  let documentKind = '项目说明';
  const documents = [];
  let activeDocument = null;
  let nextDocumentId = 1;
  let restoredWorkspace = null;
  let busy = false;
  let renderTimer;
  let previewErrorKey = null;
  let renderedSource = null;
  let renderedLiteralHTML = false;
  let toastTimer;
  let toastMessage = null;
  let draftMessage = {key:'草稿自动保存到此浏览器',state:'ready',detailKey:'草稿自动保存到此浏览器',parameters:{}};
  const programmaticScroll = new WeakMap();
  let syncEnabled = true;
  let composing = false;
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)');
  let manualTheme = false;
  const hasChanges = () => diskConflict || editor.value !== savedText || safeName(filename.value) !== savedFilename;
  const isDirty = () => hasChanges() || downloadPending;
  const nativeOpenFiles = () => window.isSecureContext && typeof window.showOpenFilePicker === 'function';
  const nativeSaveFiles = () => window.isSecureContext && typeof window.showSaveFilePicker === 'function';


  // Keep legacy storage keys so existing drafts and preferences remain readable.
  // One browser-local working draft per page path. Never writes a user's disk file.
  const DRAFT_KEY = 'inkpad:draft:v1:' + window.location.pathname;
  const AUTOSAVE_PREF_KEY = 'inkpad:autosave:v1:' + window.location.pathname;
  let autoSaveEnabled = true;
  let draftTimer;
  let draftPending = false;
  let draftConflict = false;
  let draftRaw = null;
  let draftUsable = false;
  let draftClearVersion = 0;
  let draftWarningShown = false;
  function renderDraftMessage() {
    $('editor-hint').textContent = t(draftMessage.key, draftMessage.parameters);
    $('editor-hint').dataset.state = draftMessage.state;
    $('editor-hint').title = t(draftMessage.detailKey, draftMessage.parameters);
  }
  function draftStatus(key, state = 'ready', detailKey = key, parameters = {}) {
    draftMessage = {key,state,detailKey,parameters};
    renderDraftMessage();
  }

  function syncAutosaveSwitch() {
    $('autosave-toggle').checked = autoSaveEnabled;
    $('autosave-control').title = t(autoSaveEnabled ? '自动保存草稿已开启' : '自动保存草稿已关闭；已有草稿保留');
  }
  function loadAutosavePreference() {
    try { autoSaveEnabled = window.localStorage.getItem(AUTOSAVE_PREF_KEY) !== 'false'; }
    catch { autoSaveEnabled = true; }
    syncAutosaveSwitch();
  }
  function setAutosaveEnabled(enabled, remember = true) {
    autoSaveEnabled = enabled;
    clearTimeout(draftTimer);
    draftPending = false;
    syncAutosaveSwitch();
    if (remember) {
      try { window.localStorage.setItem(AUTOSAVE_PREF_KEY, String(enabled)); }
      catch { toast('当前开关已生效，但浏览器无法记住此设置'); }
    }
    if (enabled) {
      if (draftConflict) draftStatus('其他标签页已更新草稿，请保存文件', 'error');
      else queueDraft();
    } else {
      draftStatus('自动保存已关闭', 'off', '已有草稿保留；当前修改不会自动备份，请手动保存文件。');
    }
  }

  function historySelection(input = editor) {
    return {start:input.selectionStart,end:input.selectionEnd,direction:input.selectionDirection};
  }
  function recordEdit(event, record = activeDocument, input = editor) {
    if (!record || record.composing) return;
    const before = record.historyText, after = input.value;
    if (before === after) {
      if (record.historyBoundary || event?.inputType) record.historySeparated = true;
      record.pendingSelection = null; return;
    }
    let start = 0, suffix = 0;
    while (start < Math.min(before.length,after.length) && before[start] === after[start]) start++;
    while (suffix < Math.min(before.length,after.length)-start &&
      before[before.length-1-suffix] === after[after.length-1-suffix]) suffix++;
    const removed = before.slice(start,before.length-suffix);
    const inserted = after.slice(start,after.length-suffix);
    const selection = record.pendingSelection || record.historySelection;
    const type = record.historyBoundary ? 'command' : event?.inputType || 'command';
    const now = Date.now(), previous = record.undo.at(-1);
    record.historySize -= record.redo.reduce((size,entry) => size+entry.removed.length+entry.inserted.length,0);
    record.redo = [];
    if (!record.historySeparated && type === 'insertText' && previous?.type === type && !removed && !previous.removed &&
        start === previous.start+previous.inserted.length && selection.start === selection.end &&
        selection.start === previous.afterSelection.start && selection.end === previous.afterSelection.end &&
        now-previous.time < 750 && !inserted.includes('\n')) {
      previous.inserted += inserted; previous.afterSelection = historySelection(input); previous.time = now;
      record.historySize += inserted.length;
    } else {
      record.undo.push({start,removed,inserted,beforeSelection:selection,afterSelection:historySelection(input),type,time:now});
      record.historySize += removed.length+inserted.length;
    }
    while (record.undo.length > 1 && (record.undo.length > 1000 || record.historySize > 16*1024*1024)) {
      const oldest = record.undo.shift(); record.historySize -= oldest.removed.length+oldest.inserted.length;
    }
    record.historyText = after; record.historySelection = historySelection(input); record.pendingSelection = null; record.historySeparated = false;
  }
  function changeHistory(redo = false) {
    if (composing || !activeDocument) return;
    const record = activeDocument;
    const source = redo ? record.redo : record.undo, target = redo ? record.undo : record.redo;
    const entry = source.pop();
    if (!entry) return;
    const removed = redo ? entry.removed : entry.inserted;
    const inserted = redo ? entry.inserted : entry.removed;
    editor.value = record.historyText.slice(0,entry.start)+inserted+record.historyText.slice(entry.start+removed.length);
    record.historyText = editor.value;
    const selection = redo ? entry.afterSelection : entry.beforeSelection;
    editor.focus(); editor.setSelectionRange(selection.start,selection.end,selection.direction);
    record.historySelection = historySelection(); record.pendingSelection = null;
    target.push(entry); record.historySeparated = true; changed();
  }
  function recordDirty(record) {
    return record.diskConflict || record.text !== record.savedText ||
      safeName(record.filename) !== record.savedFilename || record.downloadPending;
  }
  function captureDocument() {
    if (!activeDocument) return;
    Object.assign(activeDocument, {
      editor, text:editor.value, filename:filename.value, savedText, savedFilename,
      fileHandle, diskRaw, formatRaw, fileFormat, diskConflict, mixedEndings, downloadPending, documentKind,
      literalHTML:$('literal-html').checked, selectionStart:editor.selectionStart,
      selectionEnd:editor.selectionEnd, selectionDirection:editor.selectionDirection,
      // Hidden panels report zero geometry; retain their last visible position.
      scrollTop:editor.getClientRects().length ? editor.scrollTop : activeDocument.scrollTop,
      scrollLeft:editor.getClientRects().length ? editor.scrollLeft : activeDocument.scrollLeft,
      previewTop:previewScroll.getClientRects().length ? previewScroll.scrollTop : activeDocument.previewTop,
      previewState:renderedSource === editor.value ? {
        source:renderedSource, literalHTML:renderedLiteralHTML,
        details:[...preview.querySelectorAll('details')].map(element => element.open)
      } : null
    });
  }
  function anyDirty() {
    captureDocument();
    return documents.some(recordDirty);
  }
  function makeDocument(text, name, handle = null, kind = '新文档', raw = null, snapshot = null, node = null) {
    const input = node || editor.cloneNode(false);
    input.value = text;
    if (!node) bindEditor(input);
    const format = snapshot
      ? (helpers.validFormat(snapshot.format) ? snapshot.format : {bom:false,eol:'\n'})
      : raw === null ? {bom:false,eol:'\n'} : helpers.textFormat(raw);
    return {
      id:'document-' + nextDocumentId++, editor:input, text:input.value, filename:name,
      composing:false,undo:[],redo:[],historyText:input.value,historySize:0,historySelection:{start:0,end:0,direction:'none'},pendingSelection:null,historyBoundary:false,
      savedText:snapshot && !snapshot.fileSaved ? null : input.value, savedFilename:safeName(name),
      fileHandle:handle, diskRaw:handle ? raw : null, formatRaw:raw, fileFormat:format,
      diskConflict:false, mixedEndings:new Set(raw?.match(/\r\n|\r|\n/g) || []).size > 1,
      downloadPending:false, documentKind:kind, literalHTML:!!snapshot?.literalHTML,
      selectionStart:0, selectionEnd:0, selectionDirection:'none',
      scrollTop:0, scrollLeft:0, previewTop:0, previewState:null
    };
  }
  function snapshotDocument(record) {
    return {
      text:record.text, filename:safeName(record.filename), fileSaved:!recordDirty(record),
      format:record.fileFormat, sourceRaw:record.mixedEndings ? record.formatRaw : null,
      literalHTML:record.literalHTML
    };
  }
  function initializeDocuments() {
    const initial = makeDocument(editor.value, filename.value, null, documentKind, formatRaw, null, editor);
    Object.assign(initial, {savedText,savedFilename,fileFormat,formatRaw,mixedEndings,
      literalHTML:$('literal-html').checked});
    if (restoredWorkspace) {
      restoredWorkspace.documents.forEach((snapshot, index) => {
        const raw = typeof snapshot.sourceRaw === 'string' && snapshot.sourceRaw.length <= MAX_BYTES ? snapshot.sourceRaw : null;
        documents.push(index === restoredWorkspace.activeIndex ? initial :
          makeDocument(snapshot.text, safeName(snapshot.filename), null, '已恢复草稿', raw, snapshot));
      });
      activeDocument = documents[restoredWorkspace.activeIndex];
    } else {
      documents.push(initial);
      activeDocument = initial;
    }
    renderTabs();
  }
  let tabSignature = '';
  function renderTabs() {
    const signature = JSON.stringify([i18n.language,busy,activeDocument?.id,
      ...documents.map(record => [record.id,safeName(record.filename),recordDirty(record)])]);
    if (signature === tabSignature) return;
    tabSignature = signature;
    $('document-tabs').replaceChildren();
    documents.forEach(record => {
      const wrapper = document.createElement('div');
      wrapper.className = 'document-tab' + (record === activeDocument ? ' active' : '');
      wrapper.dataset.documentId = record.id;
      const tab = document.createElement('button');
      tab.type = 'button'; tab.id = 'tab-' + record.id; tab.dataset.documentId = record.id;
      tab.setAttribute('role','tab'); tab.setAttribute('aria-controls','panels');
      tab.setAttribute('aria-selected',String(record === activeDocument));
      tab.tabIndex = record === activeDocument ? 0 : -1; tab.disabled = busy;
      const name = safeName(record.filename);
      tab.title = name + (recordDirty(record) ? ' · ' + t('有未保存的修改') : '');
      const label = document.createElement('span');
      label.className = 'tab-name'; label.textContent = name; tab.append(label);
      if (recordDirty(record)) {
        const dot = document.createElement('span');
        dot.className = 'tab-dirty'; dot.textContent = '●'; dot.setAttribute('aria-hidden','true');
        tab.append(dot);
      }
      tab.addEventListener('click', () => activateDocument(record));
      const close = document.createElement('button');
      close.type = 'button'; close.className = 'tab-close'; close.textContent = '×'; close.disabled = busy;
      close.title = close.ariaLabel = t('关闭 {name}',{name});
      close.tabIndex = record === activeDocument ? 0 : -1;
      close.addEventListener('click', () => fileTask(() => closeDocument(record)));
      wrapper.append(tab, close); $('document-tabs').append(wrapper);
    });
    if (activeDocument) {
      $('panels').setAttribute('aria-labelledby','tab-' + activeDocument.id);
      // Reveal only the active tab horizontally; do not scroll the page or editor.
      const strip = $('document-tabs');
      const bounds = strip.getBoundingClientRect();
      const active = document.getElementById('tab-' + activeDocument.id).parentElement.getBoundingClientRect();
      if (active.left < bounds.left) strip.scrollLeft -= bounds.left-active.left;
      else if (active.right > bounds.right) strip.scrollLeft += active.right-bounds.right;
    }
  }
  function settleComposition() {
    if (!composing) return;
    editor.blur();
    // Some browsers deliver compositionend after focus has already moved.
    // Capture the text currently shown in this document before switching.
    if (composing) {
      composing = false;
      if (activeDocument) activeDocument.composing = false;
      changed();
    }
  }
  function activateDocument(record, internal = false) {
    if ((busy && !internal) || !documents.includes(record)) return false;
    if (record === activeDocument) return true;
    settleComposition();
    captureDocument();
    const next = {...record};
    record.historySeparated = true;
    clearTimeout(renderTimer); renderTimer = undefined; composing = false;
    editor.replaceWith(next.editor); editor = next.editor; activeDocument = record;
    ({savedText,savedFilename,fileHandle,diskRaw,formatRaw,fileFormat,diskConflict,
      mixedEndings,downloadPending,documentKind} = next);
    filename.value = next.filename; $('literal-html').checked = next.literalHTML;
    editor.placeholder = t('从一个 # 标题开始，写下你的想法…');
    renderedSource = null;
    editor.focus({preventScroll:true});
    editor.setSelectionRange(next.selectionStart,next.selectionEnd,next.selectionDirection);
    render(); updateStats(); updateSearch();
    if (next.previewState?.source === editor.value &&
        next.previewState.literalHTML === $('literal-html').checked) {
      preview.querySelectorAll('details').forEach((element,index) => {
        if (index < next.previewState.details.length) element.open = next.previewState.details[index];
      });
    }
    setScrollTop(editor,next.scrollTop); editor.scrollLeft = next.scrollLeft;
    setScrollTop(previewScroll,next.previewTop);
    refreshState(); queueViewDraft();
    return true;
  }
  function addDocument(record) {
    captureDocument();
    documents.push(record);
    activateDocument(record, true);
    queueDraft();
  }
  async function closeDocument(record) {
    if (!documents.includes(record)) return;
    settleComposition();
    const previous = activeDocument;
    try {
      activateDocument(record, true);
      if (!(await mayReplace())) return;
      const index = documents.indexOf(record);
      captureDocument();
      let target = previous !== record && documents.includes(previous) ? previous : documents[index+1] || documents[index-1];
      if (!target) { target = makeDocument('',t('未命名.md')); documents.push(target); }
      // Keep the active document registered until its editor has been replaced.
      activateDocument(target, true);
      documents.splice(documents.indexOf(record),1);
      record.editor.remove();
      refreshState(); queueDraft(); persistDraft();
    } finally {
      if (documents.includes(record)) {
        activateDocument(previous, true);
        // Cancel, a failed write, or new edits all return to a usable control.
        ($('panels').dataset.view === 'preview' ? $('find-toggle') : editor).focus({preventScroll:true});
      }
    }
  }
  async function sameHandle(left, right) {
    if (!left || !right) return false;
    if (left === right) return true;
    if (typeof left.isSameEntry === 'function') return await left.isSameEntry(right);
    if (typeof right.isSameEntry === 'function') return await right.isSameEntry(left);
    return false;
  }
  async function openDocuments(entries) {
    hideMobileSidebar(true);
    const errors = [];
    for (const entry of entries) {
      try {
        let handle = entry.handle || null;
        if (entry.pendingHandle) {
          const candidate = await entry.pendingHandle;
          handle = candidate?.kind === 'file' && typeof candidate.createWritable === 'function' ? candidate : null;
        }
        await loadFile(handle ? await handle.getFile() : entry.file, handle);
      } catch (error) {
        if (entries.length === 1) throw error;
        if (error.name !== 'AbortError') errors.push((entry.file?.name || entry.handle?.name || t('文件')) + ': ' + t(error.message || '请检查文件权限后重试'));
      }
    }
    persistDraft();
    if (errors.length) toast('部分文件无法打开：{files}',{files:errors.join('; ')});
  }

  const compactSidebar = window.matchMedia('(max-width:780px)');
  const LAYOUT_KEY = 'markpad:layout:v1:' + window.location.pathname;
  let desiredEditorShare = 50;
  let sidebarCollapsed = false;
  let mobileSidebarOpen = false;
  let resizingPanels = false;
  function saveLayout() {
    try { localStorage.setItem(LAYOUT_KEY,JSON.stringify({editorShare:desiredEditorShare,sidebarCollapsed})); } catch {}
  }
  function applyPanelShare() {
    const width = $('panels').getBoundingClientRect().width;
    const minimum = Math.max(20,Math.min(45,width ? 180/width*100 : 20));
    const share = Math.max(minimum,Math.min(100-minimum,desiredEditorShare));
    $('panels').style.setProperty('--editor-share',share+'%');
    $('panel-resizer').setAttribute('aria-valuenow',String(Math.round(share)));
  }
  function refreshSidebar() {
    const expanded = compactSidebar.matches ? mobileSidebarOpen : !sidebarCollapsed;
    document.querySelector('.app').classList.toggle('sidebar-collapsed',sidebarCollapsed);
    document.querySelector('.app').classList.toggle('mobile-sidebar-open',compactSidebar.matches && mobileSidebarOpen);
    $('sidebar-toggle').setAttribute('aria-expanded',String(expanded));
    $('sidebar-toggle').title = $('sidebar-toggle').ariaLabel = t(expanded ? '收起侧边栏' : '展开侧边栏');
    $('sidebar-backdrop').hidden = !(compactSidebar.matches && mobileSidebarOpen);
    document.querySelector('.workspace').inert = compactSidebar.matches && mobileSidebarOpen;
    applyPanelShare();
  }
  function hideMobileSidebar(focus = false) {
    if (!compactSidebar.matches || !mobileSidebarOpen) return;
    mobileSidebarOpen = false; refreshSidebar();
    if (focus) $('sidebar-toggle').focus();
  }
  function loadLayout() {
    desiredEditorShare = 50; sidebarCollapsed = false;
    try {
      const value = JSON.parse(localStorage.getItem(LAYOUT_KEY));
      if (Number.isFinite(value?.editorShare)) desiredEditorShare = Math.max(20,Math.min(80,value.editorShare));
      if (typeof value?.sidebarCollapsed === 'boolean') sidebarCollapsed = value.sidebarCollapsed;
    } catch {}
    refreshSidebar();
  }
  function movePanelDivider(clientX) {
    const rect = $('panels').getBoundingClientRect();
    desiredEditorShare = Math.max(20,Math.min(80,(clientX-rect.left)/rect.width*100));
    applyPanelShare();
  }
  function finishPanelResize() {
    if (!resizingPanels) return;
    resizingPanels = false; document.body.classList.remove('resizing-panels'); saveLayout();
  }
  function draftTime(timestamp) {
    return new Date(timestamp).toLocaleTimeString(i18n.language, {hour:'2-digit', minute:'2-digit', hour12:false});
  }
  function restoreDraft() {
    draftUsable = false;
    try {
      draftRaw = window.localStorage.getItem(DRAFT_KEY);
      $('clear-draft').disabled = draftRaw === null;
      if (draftRaw === null) return;
      const draft = JSON.parse(draftRaw);
      const validSnapshot = value => value && typeof value.text === 'string' &&
        typeof value.filename === 'string' && typeof value.fileSaved === 'boolean';
      if (!draft || ![1,2].includes(draft.version) || !Number.isFinite(draft.updatedAt) ||
          draft.updatedAt < 0 || draft.updatedAt > 8640000000000000) throw new Error('invalid draft');
      let current = draft;
      if (draft.version === 2) {
        if (!Array.isArray(draft.documents) || !draft.documents.length || !draft.documents.every(validSnapshot) ||
            !Number.isInteger(draft.activeIndex) || draft.activeIndex < 0 || draft.activeIndex >= draft.documents.length) throw new Error('invalid workspace');
        restoredWorkspace = {documents:draft.documents,activeIndex:draft.activeIndex};
        current = draft.documents[draft.activeIndex];
      } else if (!validSnapshot(draft)) throw new Error('invalid draft');
      fileFormat = helpers.validFormat(current.format) ? current.format : {bom:false, eol:'\n'};
      formatRaw = typeof current.sourceRaw === 'string' && current.sourceRaw.length <= MAX_BYTES ? current.sourceRaw : null;
      mixedEndings = new Set(formatRaw?.match(/\r\n|\r|\n/g) || []).size > 1;
      editor.value = current.text;
      filename.value = safeName(current.filename);
      $('literal-html').checked = !!current.literalHTML;
      // File handles are deliberately not persisted; recovered content is saved via a picker.
      savedText = current.fileSaved ? editor.value : null;
      savedFilename = safeName(current.filename);
      documentKind = '已恢复草稿';
      draftUsable = true;
      draftStatus('已恢复草稿 {time}', 'ready', '已恢复草稿 {time}', {time:() => draftTime(draft.updatedAt)});
      toast('已恢复上次草稿，原文件仍需点击“保存文件”保存');
    } catch (error) {
      draftStatus(draftRaw === null ? '草稿存储不可用，请保存文件' : '草稿无法恢复，请保存文件', 'error',
        '浏览器存储被禁用或草稿已损坏。编辑与文件保存仍可使用。');
    }
  }
  function persistDraft() {
    clearTimeout(draftTimer);
    if (!autoSaveEnabled || !draftPending || composing || draftConflict) return;
    try {
      // Do not silently replace a draft written or cleared by another tab.
      if (window.localStorage.getItem(DRAFT_KEY) !== draftRaw) {
        draftConflict = true;
        $('clear-draft').disabled = false;
        draftStatus('其他标签页已更新草稿，请保存文件', 'error');
        return;
      }
      const updatedAt = Date.now();
      captureDocument();
      const snapshots = documents.map(snapshotDocument);
      const activeIndex = documents.indexOf(activeDocument);
      const serialized = JSON.stringify({
        version:2, ...snapshots[activeIndex], updatedAt, documents:snapshots, activeIndex
      });
      window.localStorage.setItem(DRAFT_KEY, serialized);
      draftRaw = serialized;
      draftUsable = true;
      draftPending = false;
      draftWarningShown = false;
      $('clear-draft').disabled = false;
      draftStatus('草稿已保存 {time}', 'saved', '仅保存到当前浏览器，原文件请点击“保存文件”保存。', {time:() => draftTime(updatedAt)});
    } catch (error) {
      draftStatus('草稿保存失败，请保存文件', 'error', '浏览器存储已满或不可用，当前修改尚未自动备份。');
      if (!draftWarningShown) {
        toast('无法自动保存草稿：浏览器存储已满或不可用，请手动保存文件');
        draftWarningShown = true;
      }
    }
  }
  function queueViewDraft() {
    // A view change may update an existing backup, but must not undo a clear.
    if (draftUsable || draftPending) queueDraft();
  }
  function queueDraft() {
    clearTimeout(draftTimer);
    if (!autoSaveEnabled) {
      draftPending = false;
      draftStatus('自动保存已关闭', 'off', '已有草稿保留；当前修改不会自动备份，请手动保存文件。');
      return;
    }
    draftPending = true;
    if (draftConflict) return;
    draftStatus('草稿待保存…', 'pending');
    if (!composing) draftTimer = setTimeout(persistDraft, 700);
  }
  function handleDraftStorageChange(cleared = false) {
    try {
      // Read the current value: a queued storage event may already be out of date.
      const current = window.localStorage.getItem(DRAFT_KEY);
      if (current === draftRaw && !draftConflict && !(cleared && current === null)) return;
      clearTimeout(draftTimer);
      draftPending = false;
      if (current === null) {
        draftClearVersion++;
        draftRaw = null;
        draftUsable = false;
        draftConflict = false;
        $('clear-draft').disabled = true;
        draftStatus('草稿已被其他标签页清除，当前内容未备份。', 'error', '当前内容仍保留在此页，编辑后将按自动保存开关重新备份。');
      } else {
        draftConflict = true;
        $('clear-draft').disabled = false;
        draftStatus('其他标签页已更新草稿，请保存文件', 'error');
      }
    } catch {
      draftStatus('草稿存储不可用，请保存文件', 'error', '浏览器存储被禁用或草稿已损坏。编辑与文件保存仍可使用。');
    }
  }
  function clearDraft() {
    const detail = autoSaveEnabled ? '下一次编辑、打开、新建、保存或关闭文档后会重新自动保存。' : '自动保存已关闭，草稿不会自动重新生成。';
    if (!window.confirm(t('清除当前页面在浏览器中保存的草稿？当前编辑内容不会清空，{detail}', {detail:t(detail)}))) return;
    try {
      window.localStorage.removeItem(DRAFT_KEY);
      draftClearVersion++;
      clearTimeout(draftTimer);
      draftRaw = null;
      draftUsable = false;
      draftPending = false;
      draftConflict = false;
      draftWarningShown = false;
      $('clear-draft').disabled = true;
      draftStatus(autoSaveEnabled ? '草稿已清除，修改或文件操作后自动保存' : '草稿已清除，自动保存已关闭');
      toast('已清除浏览器草稿，当前编辑内容保留');
    } catch (error) {
      draftStatus('草稿清除失败，请检查浏览器权限', 'error');
    }
  }

  function toast(key, parameters = {}) {
    clearTimeout(toastTimer);
    toastMessage = {key,parameters};
    $('toast').textContent = t(key, parameters);
    $('toast').hidden = false;
    toastTimer = setTimeout(() => { $('toast').hidden = true; }, 4500);
  }
  function refreshState() {
    captureDocument(); renderTabs();
    $('undo-edit').disabled = composing || !activeDocument?.undo.length;
    $('redo-edit').disabled = composing || !activeDocument?.redo.length;
    $('file-format').textContent = (fileFormat.bom ? 'UTF-8 BOM' : 'UTF-8') + ' · ' +
      (mixedEndings ? t('混合换行') : {'\n':'LF','\r\n':'CRLF','\r':'CR'}[fileFormat.eol]);
    const original = fileHandle && safeName(filename.value) === fileHandle.name;
    $('save-document').title = original ? t('直接保存到原文件：{name} · Ctrl S', {name:fileHandle.name}) :
      t(nativeSaveFiles() ? '首次保存请选择位置 · Ctrl S；Ctrl Shift S 另存为' : '下载 Markdown 文件 · Ctrl S');
    $('dirty-dot').hidden = !isDirty();
    $('file-state').textContent = t(hasChanges() ? '尚未保存' : documentKind);
    $('file-state').title = $('file-state').textContent;
    $('dirty-dot').title = t(downloadPending && !hasChanges() ? '文件下载尚未确认，请确认文件已保存到本地' : '有未保存的修改');
    document.title = (isDirty() ? '• ' : '') + safeName(filename.value) + ' · ' + t('墨派');
  }
  function updateStats() {
    const info = helpers.stats(editor.value);
    $('word-count').textContent = t('{count} 字 / 词', {count:info.words.toLocaleString(i18n.language)});
    $('line-count').textContent = info.lines === 1 ? t('1 行') : t('{count} 行', {count:info.lines.toLocaleString(i18n.language)});
    $('read-time').textContent = t('约 {minutes} 分钟', {minutes:info.minutes.toLocaleString(i18n.language)});
    $('line-numbers').textContent = Array.from({length: info.lines}, (_, i) => i + 1).join('\n');
    $('line-numbers').scrollTop = editor.scrollTop;
    refreshState();
    updateCursor();
  }
  function updateCursor() {
    const before = editor.value.slice(0, editor.selectionStart);
    const lines = before.split('\n');
    $('cursor-position').textContent = t('行 {line}，列 {column}', {line:lines.length,column:lines[lines.length - 1].length + 1});
  }
  function hardenPreview() {
    // Raw HTML classes must not invoke the editor's own fixed-position UI styles.
    preview.querySelectorAll('[class]').forEach(element => {
      const language = element.tagName === 'CODE' && [...element.classList].find(name => /^language-[a-z0-9_-]+$/i.test(name));
      if (language) element.className = language;
      else element.removeAttribute('class');
    });
    preview.querySelectorAll('a').forEach(link => {
      let href = (link.getAttribute('href') || '').trim();
      if (!href) return;
      if (/^\/\/[^/]/.test(href)) {
        href = (window.location.protocol === 'http:' ? 'http:' : 'https:') + href;
        link.setAttribute('href', href);
      }
      if (!/^(https?:|mailto:|#)/i.test(href)) { link.removeAttribute('href'); return; }
      if (!href.startsWith('#')) {
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.referrerPolicy = 'no-referrer';
      }
    });
    preview.querySelectorAll('img').forEach(img => {
      const src = (img.getAttribute('src') || '').trim();
      // Remote images are enabled by default. Relative paths resolve against this page.
      if (/^(?:javascript|vbscript):/i.test(src) || (/^data:/i.test(src) && !/^data:image\/(png|jpeg|gif|webp|avif);base64,/i.test(src))) {
        img.removeAttribute('src');
      }
      img.referrerPolicy = 'no-referrer';
      img.decoding = 'async';
      img.loading = 'lazy';
      if (window.location.protocol === 'file:' && /^\/\/[^/]/.test(src)) img.setAttribute('src', 'https:' + src);
    });
    preview.querySelectorAll('input').forEach(input => {
      if (input.type !== 'checkbox') input.remove();
      else input.disabled = true;
    });
  }
  function showPreviewFailure(key) {
    renderedSource = null;
    previewErrorKey = key;
    preview.textContent = t(key);
    $('outline').replaceChildren();
    const note = document.createElement('p');
    note.className = 'outline-empty';
    note.textContent = t('预览不可用，目录已暂停。');
    $('outline').append(note);
    $('heading-count').textContent = '00';
    programmaticScroll.set(previewScroll, previewScroll.scrollTop);
  }
  function render() {
    clearTimeout(renderTimer);
    renderTimer = undefined;
    if (!window.marked || !window.DOMPurify || !window.DOMPurify.isSupported) {
      showPreviewFailure('预览组件未能加载。请确认 vendor 文件夹完整，并使用现代浏览器。源码编辑与保存仍可使用。');
      return false;
    }
    const top = previewScroll.scrollTop;
    const source = editor.value;
    const literalHTML = $('literal-html').checked;
    // Printing/exporting rerender the same source. Keep the reader's disclosure choices.
    const detailsState = source === renderedSource && literalHTML === renderedLiteralHTML
      ? [...preview.querySelectorAll('details')].map(element => element.open) : null;
    let html;
    try {
      const parts = helpers.splitFrontMatter(source);
      html = helpers.renderMarkdown(parts.body, window.marked, window.DOMPurify, literalHTML);
    } catch {
      showPreviewFailure('预览失败：文档结构过于复杂或格式异常。正文仍可编辑和保存。');
      return false;
    }
    previewErrorKey = null;
    preview.innerHTML = html;
    hardenPreview();
    if (detailsState) preview.querySelectorAll('details').forEach((element, index) => {
      if (index < detailsState.length) element.open = detailsState[index];
    });
    const metadata = helpers.splitFrontMatter(editor.value).metadata;
    if (metadata !== null) {
      const section = document.createElement('section');
      section.className = 'front-matter';
      const label = document.createElement('strong');
      label.className = 'front-matter-label';
      label.textContent = t('文档元数据 · YAML');
      const block = document.createElement('pre');
      const code = document.createElement('code');
      code.textContent = metadata;
      block.append(code); section.append(label, block); preview.prepend(section);
    }
    const headings = [...preview.querySelectorAll('h1,h2,h3,h4,h5,h6')];
    $('outline').replaceChildren();
    headings.forEach((heading, i) => {
      heading.id = 'heading-' + i;
      const a = document.createElement('a');
      a.href = '#heading-' + i;
      a.dataset.depth = heading.tagName.slice(1);
      a.textContent = heading.textContent || t('无标题');
      a.title = a.textContent;
      a.addEventListener('click', event => {
        event.preventDefault();
        navigateToHeading(heading.id);
      });
      $('outline').append(a);
    });
    // Resolve common Markdown #heading links without accepting arbitrary raw HTML IDs.
    const headingSlugs = new Map();
    headings.forEach(heading => {
      const slug = heading.textContent.toLowerCase().trim().replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, '').replace(/\s+/g, '-');
      let unique = slug;
      let suffix = 1;
      while (headingSlugs.has(unique)) unique = slug + '-' + suffix++;
      headingSlugs.set(unique, heading.id);
    });
    preview.querySelectorAll('a[href^="#"]').forEach(a => {
      let hash;
      try { hash = decodeURIComponent(a.getAttribute('href').slice(1)); } catch { return; }
      if (headingSlugs.has(hash)) a.setAttribute('href', '#' + headingSlugs.get(hash));
    });
    if (!headings.length) {
      const p = document.createElement('p');
      p.className = 'outline-empty'; p.textContent = t('用 # 标题，组织你的想法。');
      $('outline').append(p);
    }
    $('heading-count').textContent = String(headings.length).padStart(2, '0');
    if (!editor.value.trim()) {
      const p = document.createElement('p');
      p.className = 'empty-preview'; p.textContent = t('你的下一页，从这里开始。');
      preview.append(p);
    }
    setScrollTop(previewScroll, top);
    renderedSource = source;
    renderedLiteralHTML = literalHTML;
    return true;
  }

  function setScrollTop(element, top) {
    const before = element.scrollTop;
    element.scrollTop = top;
    if (Math.abs(element.scrollTop - before) > 0.5) programmaticScroll.set(element, element.scrollTop);
    if (element === editor) $('line-numbers').scrollTop = element.scrollTop;
  }
  function navigateToHeading(id) {
    hideMobileSidebar();
    let target = document.getElementById(id);
    if (!target || !preview.contains(target)) return;
    if (renderTimer !== undefined) {
      // An input debounce may still refer to the previous preview DOM.
      const label = target.textContent;
      const matches = [...preview.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(h => h.textContent === label);
      const occurrence = matches.indexOf(target);
      render();
      const updated = [...preview.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(h => h.textContent === label);
      target = updated[occurrence];
      if (!target || !preview.contains(target)) return;
    }
    if ($('panels').dataset.view === 'edit') setView('split', false);
    // Reveal headings in collapsed HTML sections before measuring their position.
    for (let ancestor = target.parentElement; ancestor && ancestor !== preview; ancestor = ancestor.parentElement) {
      if (ancestor.tagName === 'DETAILS') ancestor.open = true;
    }
    // Scroll only the preview viewport; scrollIntoView can also move its ancestors.
    const top = target.getBoundingClientRect().top - previewScroll.getBoundingClientRect().top + previewScroll.scrollTop - 18;
    setScrollTop(previewScroll, Math.max(0, top));
    if (syncEnabled && $('panels').dataset.view === 'split') {
      const max = previewScroll.scrollHeight - previewScroll.clientHeight;
      setScrollTop(editor, max > 0 ? previewScroll.scrollTop / max * (editor.scrollHeight - editor.clientHeight) : 0);
    }
  }
  function openSearch() {
    if ($('panels').dataset.view === 'preview') setView('split', false);
    const selected = editor.value.slice(editor.selectionStart, editor.selectionEnd);
    if (selected && !selected.includes('\n') && selected.length <= 1000) $('find-query').value = selected;
    $('search-bar').hidden = false;
    $('find-toggle').setAttribute('aria-expanded', 'true');
    updateSearch(); $('find-query').focus(); $('find-query').select();
  }
  function closeSearch() {
    $('search-bar').hidden = true;
    $('find-toggle').setAttribute('aria-expanded', 'false');
    if ($('panels').dataset.view === 'preview') $('find-toggle').focus();
    else editor.focus();
  }
  function searchResult() {
    return helpers.literalMatches(editor.value, $('find-query').value, $('find-case').checked);
  }
  function updateSearch() {
    if ($('search-bar').hidden) return;
    const result = searchResult();
    const index = result.matches.findIndex(match => match.start === editor.selectionStart && match.end === editor.selectionEnd);
    $('find-count').textContent = result.tooLong ? t('查找文本过长，请缩短到 4,096 个字符以内') : result.truncated ? t('超过 10,000 处，请缩小查找范围') :
      t('{current} / {count}', {current:index + 1, count:result.matches.length});
    for (const id of ['find-prev','find-next','replace-one']) $(id).disabled = !result.matches.length || composing;
    $('replace-all').disabled = !result.matches.length || result.truncated || composing;
  }
  function selectMatch(match) {
    if (!match) return;
    if ($('panels').dataset.view === 'preview') setView('split', false);
    // Keep focus in the find bar so repeated Enter searches do not edit the document.
    if (!$('search-bar').contains(document.activeElement)) editor.focus();
    editor.setSelectionRange(match.start, match.end);
    const line = editor.value.slice(0, match.start).split('\n').length - 1;
    setScrollTop(editor, Math.max(0, line * parseFloat(getComputedStyle(editor).lineHeight) - editor.clientHeight / 3));
    editor.scrollLeft = 0;
    // Reveal long instruction lines horizontally as well as vertically.
    const context = document.createElement('canvas').getContext('2d');
    if (context) {
      const style = getComputedStyle(editor);
      context.font = style.font;
      const lineStart = editor.value.lastIndexOf('\n', match.start - 1) + 1;
      const parts = editor.value.slice(lineStart, match.start).split('\t');
      const tabWidth = context.measureText(' ').width * (parseFloat(style.tabSize) || 2);
      let width = 0;
      parts.forEach((part, index) => {
        width += context.measureText(part).width;
        if (index < parts.length - 1) width = (Math.floor(width / tabWidth) + 1) * tabWidth;
      });
      editor.scrollLeft = Math.max(0, width - editor.clientWidth / 3);
    }
    updateCursor(); updateSearch();
  }
  function findMatch(backward = false, inclusive = false) {
    if (composing) return;
    const {matches} = searchResult();
    if (!matches.length) { updateSearch(); return; }
    let match;
    if (backward) match = [...matches].reverse().find(item => item.start < editor.selectionStart) || matches[matches.length - 1];
    else match = matches.find(item => item.start >= (inclusive ? editor.selectionStart : editor.selectionEnd)) || matches[0];
    selectMatch(match);
  }
  function replaceMatch(all = false) {
    if (composing) return;
    const {matches, truncated} = searchResult();
    if (!matches.length || (all && truncated)) return;
    const searchFocus = document.activeElement;
    const replacement = $('replace-query').value;
    if (all) {
      const beforeSelection = historySelection();
      let end = 0;
      const pieces = [];
      for (const match of matches) {
        pieces.push(editor.value.slice(end, match.start), replacement);
        end = match.end;
      }
      pieces.push(editor.value.slice(end));
      editor.setSelectionRange(0, editor.value.length);
      insertText(pieces.join(''), 0, 0, beforeSelection);
      updateSearch();
      toast('已替换 {count} 处', {count:matches.length});
    } else {
      const current = matches.find(match => match.start === editor.selectionStart && match.end === editor.selectionEnd);
      if (!current) { findMatch(false, true); return; }
      editor.focus(); editor.setSelectionRange(current.start, current.end);
      insertText(replacement, current.start + replacement.length, current.start + replacement.length);
      findMatch(false, true);
    }
    if ($('search-bar').contains(searchFocus)) searchFocus.focus();
  }
  function changed(event) {
    const textChanged = !activeDocument || editor.value !== activeDocument.text;
    recordEdit(event);
    updateStats();
    updateSearch();
    if (textChanged || draftPending) queueDraft();
    clearTimeout(renderTimer);
    if (!composing) renderTimer = setTimeout(render, 140);
  }
  function setView(view, focusEditor = true) {
    const previousView = $('panels').dataset.view;
    captureDocument();
    $('panels').dataset.view = view;
    document.querySelectorAll('[data-view][aria-pressed]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.view === view)));
    if (focusEditor && view !== 'preview') editor.focus({preventScroll:true});
    if (activeDocument && previousView === 'preview' && view !== 'preview') {
      setScrollTop(editor,activeDocument.scrollTop); editor.scrollLeft = activeDocument.scrollLeft;
    }
    if (activeDocument && previousView === 'edit' && view !== 'edit') setScrollTop(previewScroll,activeDocument.previewTop);
  }
  function applyTheme(dark) {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    $('theme-toggle').title = t(dark ? '切换浅色主题' : '切换深色主题');
    $('theme-toggle').setAttribute('aria-label', $('theme-toggle').title);
  }
  async function fileTask(action) {
    if (busy) return;
    busy = true;
    const controls = ['new-document','add-document','open-document','mobile-new','mobile-open','save-document','export-html','filename'];
    controls.forEach(id => { $(id).disabled = true; });
    renderTabs();
    try { await action(); }
    catch (error) {
      if (error.name !== 'AbortError') {
        console.error(error);
        toast('操作未完成：{error}', {error:() => t(error.message || '请检查文件权限后重试')});
      }
    } finally {
      busy = false;
      controls.forEach(id => { $(id).disabled = false; });
      refreshState();
    }
  }
  function download(content, name, type) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  async function readFileBytes(file) {
    try { return await file.arrayBuffer(); }
    catch { throw new Error('无法读取文件，请检查权限或重新选择文件'); }
  }
  async function requireWritePermission(handle) {
    if (typeof handle.queryPermission !== 'function') return;
    const options = {mode:'readwrite'};
    let permission = await handle.queryPermission(options);
    if (permission !== 'granted' && typeof handle.requestPermission === 'function') {
      permission = await handle.requestPermission(options);
    }
    if (permission !== 'granted') throw new Error('未获得原文件的写入权限，请允许写入或使用另存为');
  }
  async function save(asNew = false) {
    // Typing after this snapshot must remain undoable back to the saved content.
    if (activeDocument) activeDocument.historySeparated = true;
    const clearVersion = draftClearVersion;
    const snapshot = editor.value;
    const name = safeName(filename.value);
    const output = helpers.serializeText(snapshot, fileFormat, formatRaw);
    let handle = asNew ? null : fileHandle;
    // A renamed document chooses a new target rather than overwriting another name.
    if (handle && handle.name !== name) handle = null;
    if (handle || nativeSaveFiles()) {
      if (!handle) handle = await window.showSaveFilePicker({
        suggestedName: name,
        types: [{ description: t('Markdown 文档'), accept: {'text/markdown': ['.md','.markdown','.txt']} }]
      });
      await requireWritePermission(handle);
      captureDocument();
      for (const record of documents) {
        if (record !== activeDocument && await sameHandle(handle,record.fileHandle)) {
          throw new Error('目标文件已在其他标签页打开，请先关闭该标签页或选择其他位置');
        }
      }
      const sameFile = await sameHandle(handle,fileHandle);
      if (sameFile && diskRaw !== null) {
        const current = await handle.getFile();
        let currentRaw = null;
        // A document can grow past the opening limit while being edited.
        // Compare with our last successful write, not the import-size limit.
        if (current.size === new Blob([diskRaw]).size) {
          const buffer = await readFileBytes(current);
          try { currentRaw = new TextDecoder('utf-8', {fatal:true, ignoreBOM:true}).decode(buffer); }
          catch {} // A binary/invalid replacement is also a conflict, never a silent overwrite.
        }
        if (currentRaw !== diskRaw) {
          diskConflict = true;
          refreshState();
          if (clearVersion === draftClearVersion) { queueDraft(); persistDraft(); }
          if (!window.confirm(t('磁盘文件已被其他程序修改。覆盖将丢失外部修改。是否仍要覆盖？可取消后另存为，或关闭该标签后重新打开文件。'))) return false;
        }
      }
      let writable;
      try {
        writable = await handle.createWritable();
        await writable.write(output);
        await writable.close();
      } catch (error) {
        if (writable) { try { await writable.abort(); } catch {} }
        throw error;
      }
      fileHandle = handle;
      diskRaw = output;
      diskConflict = false;
      downloadPending = false;
      filename.value = handle.name;
      documentKind = '已保存到本地';
      toast('已保存到 {name}', {name:handle.name});
    } else {
      download(output, name, 'text/markdown;charset=utf-8');
      // Save As via download cannot attach the new file to the previous handle.
      fileHandle = null;
      diskRaw = null;
      diskConflict = false;
      downloadPending = true;
      filename.value = name;
      documentKind = '已发起下载';
      toast('已发起下载，请确认浏览器已将文件保存到本地');
    }
    formatRaw = output;
    mixedEndings = new Set(output.match(/\r\n|\r|\n/g) || []).size > 1;
    savedText = snapshot;
    savedFilename = safeName(filename.value);
    refreshState();
    // A later clear command takes priority over this asynchronous save callback.
    if (clearVersion === draftClearVersion) {
      queueDraft();
      persistDraft();
    }
    // The download API cannot confirm whether the user completed or canceled a download.
    return true;
  }
  function askUnsaved() {
    return new Promise(resolve => {
      const dialog = $('unsaved-dialog');
      $('unsaved-title').textContent = t('关闭前保存 {name}？',{name:safeName(filename.value)});
      function finish(choice) {
        dialog.removeEventListener('click', onClick);
        dialog.removeEventListener('cancel', onCancel);
        dialog.close(); resolve(choice);
      }
      function onClick(event) {
        const button = event.target.closest('[data-choice]');
        if (button) finish(button.dataset.choice);
      }
      function onCancel(event) { event.preventDefault(); finish('cancel'); }
      dialog.addEventListener('click', onClick);
      dialog.addEventListener('cancel', onCancel);
      dialog.showModal();
    });
  }
  async function mayReplace() {
    if (!isDirty()) return true;
    const choice = await askUnsaved();
    if (choice === 'cancel') return false;
    if (choice === 'discard') return true;
    const ok = await save();
    // A composition started during the write may commit only when focus leaves.
    // Check that committed text before approving the tab close.
    settleComposition();
    if (!ok || hasChanges()) {
      toast('文档仍有新修改，请先保存后再继续');
      return false;
    }
    // In download-only environments keep the editor until the user confirms the file arrived.
    if (downloadPending) {
      const confirmed = window.confirm(t('已发起文件下载。请确认文件已保存到本地，再继续替换当前文档。'));
      if (confirmed) {
        downloadPending = false;
        refreshState(); queueDraft(); persistDraft();
      }
      return confirmed;
    }
    return true;
  }
  function replaceDocument(text, name, handle, kind, raw = null) {
    addDocument(makeDocument(text,name,handle,kind,raw));
  }
  async function readLocalFile(file) {
    if (!/\.(md|markdown|txt)$/i.test(file.name)) throw new Error('请选择 .md、.markdown 或 .txt 文件');
    if (file.size > MAX_BYTES) throw new Error('文件超过 8 MiB，请使用较小的 Markdown 文件');
    const buffer = await readFileBytes(file);
    let raw;
    try {
      raw = new TextDecoder('utf-8', {fatal:true, ignoreBOM:true}).decode(buffer);
    } catch {
      throw new Error('文件包含二进制内容或不是 UTF-8 文本');
    }
    if (raw.includes('\u0000')) throw new Error('文件包含二进制内容或不是 UTF-8 文本');
    return raw;
  }
  async function loadFile(file, handle = null) {
    captureDocument();
    if (handle) {
      for (const record of documents) {
        if (await sameHandle(handle,record.fileHandle)) {
          activateDocument(record, true);
          toast('文件已在标签页中打开');
          return;
        }
      }
    }
    const raw = await readLocalFile(file);
    replaceDocument(helpers.normalizeText(raw),file.name,handle,'本地文件',raw);
    toast('已打开 {name}',{name:file.name});
  }
  async function openFile() {
    hideMobileSidebar(true);
    if (nativeOpenFiles()) {
      const handles = await window.showOpenFilePicker({
        multiple:true, types:[{description:t('Markdown / 文本'),accept:{'text/plain':['.md','.markdown','.txt']}}]
      });
      await openDocuments(handles.map(handle => ({handle})));
    } else { $('file-input').value = ''; $('file-input').click(); }
  }
  async function newDocument() {
    hideMobileSidebar(true);
    let name = t('未命名.md');
    let number = 2;
    while (documents.some(record => safeName(record.filename) === name)) name = t('未命名') + ' ' + number++ + '.md';
    replaceDocument('',name,null,'新文档');
    persistDraft();
  }
  function insertText(text, selectionStart, selectionEnd, beforeSelection = null) {
    if ($('panels').dataset.view === 'preview') setView('split', false);
    editor.focus();
    // Keep formatting as one undo operation in this document's own history.
    const previousHistoryEntry = activeDocument?.undo.at(-1);
    if (activeDocument) {
      activeDocument.pendingSelection = beforeSelection || historySelection();
      activeDocument.historyBoundary = true;
      activeDocument.historySeparated = true;
    }
    let inserted = false;
    try { inserted = document.activeElement === editor && document.execCommand('insertText', false, text); } catch {}
    if (!inserted) { editor.setRangeText(text, editor.selectionStart, editor.selectionEnd, 'end'); changed(); }
    if (selectionStart !== undefined) editor.setSelectionRange(selectionStart, selectionEnd);
    if (activeDocument) {
      activeDocument.historyBoundary = false;
      activeDocument.historySelection = historySelection();
      const entry = activeDocument.undo.at(-1);
      if (entry && entry !== previousHistoryEntry) entry.afterSelection = historySelection();
    }
    updateCursor();
  }
  function format(kind) {
    // Toolbar mousedown keeps the selection, so explicitly commit any IME text.
    // Its undo entry must precede the separate formatting command.
    settleComposition();
    const beforeSelection = historySelection();
    let start = editor.selectionStart;
    let end = editor.selectionEnd;
    const selected = editor.value.slice(start, end);
    const wrap = (left, right, placeholder, inline = false) => {
      const content = inline ? selected.trim() : selected;
      // Markdown emphasis delimiters must touch non-whitespace content.
      const leading = inline ? selected.slice(0, selected.length - selected.trimStart().length) : '';
      const trailing = inline && content ? selected.slice(selected.trimEnd().length) : '';
      const text = content || placeholder;
      const selectionStart = start + leading.length + left.length;
      insertText(leading + left + text + right + trailing, selectionStart, selectionStart + text.length);
    };
    if (kind === 'bold') return wrap('**', '**', t('重点文字'), true);
    if (kind === 'italic') return wrap('*', '*', t('斜体文字'), true);
    if (kind === 'strike') return wrap('~~', '~~', t('删除文字'), true);
    if (kind === 'link') {
      const label = selected || t('链接文字');
      const text = '[' + label + '](https://example.com)';
      return insertText(text, start + label.length + 3, start + text.length - 1);
    }
    if (kind === 'image') {
      const alt = selected || t('图片描述');
      const text = '![' + alt + '](https://example.com/image.png)';
      return insertText(text, start + alt.length + 4, start + text.length - 1);
    }
    if (kind === 'code') {
      let length = 3;
      for (const match of selected.matchAll(/`+/g)) length = Math.max(length, match[0].length + 1);
      const fence = '`'.repeat(length);
      return wrap('\n' + fence + 'text\n', '\n' + fence + '\n', t('在这里输入代码'));
    }
    if (kind === 'table') return insertText(t('\n| 列一 | 列二 |\n| --- | --- |\n| 内容 | 内容 |\n'));
    if (kind === 'rule') return insertText('\n\n---\n\n');
    const prefixes = { heading: '# ', quote: '> ', list: '- ', task: '- [ ] ' };
    const prefix = prefixes[kind];
    if (!prefix) return;
    // With a caret only, format the current line rather than an empty selection.
    if (start === end) {
      const lineEnd = editor.value.indexOf('\n', end);
      end = lineEnd < 0 ? editor.value.length : lineEnd;
    }
    start = start === 0 ? 0 : editor.value.lastIndexOf('\n', start - 1) + 1;
    if (end > start && editor.value[end - 1] === '\n') end--;
    editor.setSelectionRange(start, end);
    const text = editor.value.slice(start, end) || t('写下你的想法');
    const result = text.split('\n').map(line => prefix + line).join('\n');
    insertText(result, start + prefix.length, start + result.length, beforeSelection);
  }
  function indent(unindent) {
    const beforeSelection = historySelection();
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    if (!unindent && start === end) { insertText('  '); return; }
    const value = editor.value;
    const lineStart = start === 0 ? 0 : value.lastIndexOf('\n', start - 1) + 1;
    const lastPosition = end > start && value[end - 1] === '\n' ? end - 1 : end;
    const nextBreak = value.indexOf('\n', lastPosition);
    const blockEnd = nextBreak < 0 ? value.length : nextBreak;
    const block = value.slice(lineStart, blockEnd);
    const lines = block.split('\n');
    const updated = lines.map(line => unindent ? line.replace(/^( {1,2}|\t)/, '') : '  ' + line);
    const result = updated.join('\n');
    if (result === block) return;
    const delta = result.length - block.length;
    function mapPosition(position) {
      if (position > blockEnd) return position + delta;
      let offset = position - lineStart;
      let mappedStart = lineStart;
      for (let i = 0; i < lines.length; i++) {
        if (offset <= lines[i].length) return mappedStart + Math.max(0, offset + updated[i].length - lines[i].length);
        offset -= lines[i].length + 1;
        mappedStart += updated[i].length + 1;
      }
      return position + delta;
    }
    const nextStart = mapPosition(start);
    const nextEnd = mapPosition(end);
    editor.setSelectionRange(lineStart, blockEnd);
    insertText(result, nextStart, nextEnd, beforeSelection);
  }
  function syncScroll(from, to) {
    const expected = programmaticScroll.get(from);
    if (expected !== undefined) {
      programmaticScroll.delete(from);
      if (Math.abs(from.scrollTop - expected) < 1) return;
    }
    if (!syncEnabled || $('panels').dataset.view !== 'split') return;
    const max = from.scrollHeight - from.clientHeight;
    setScrollTop(to, max > 0 ? from.scrollTop / max * (to.scrollHeight - to.clientHeight) : 0);
  }
  function exportHTML() {
    if (!render()) {
      toast(!window.DOMPurify || !window.DOMPurify.isSupported || !window.marked ? '预览组件未加载，无法导出 HTML' : '预览失败，无法导出 HTML，请先修正文档。');
      return;
    }
    const styles = 'body{font:16px/1.85 system-ui,sans-serif;color:#203449;max-width:860px;margin:48px auto;padding:0 24px;overflow-wrap:anywhere}h1,h2,h3{line-height:1.4}h1{border-bottom:1px solid #ddd;padding-bottom:18px}h2{margin-top:32px}a{color:#0078d4}blockquote{border-left:3px solid #75afe0;background:#eef6ff;margin:20px 0;padding:10px 20px}pre{overflow:auto;background:#f0f6fc;padding:20px;border-radius:6px}code{font:14px/1.7 monospace;background:#f0f6fc}table{border-collapse:collapse;display:block;overflow:auto}td,th{border:1px solid #ddd;padding:8px 14px}img{max-width:100%;height:auto}hr{border:0;border-top:1px solid #ddd;margin:30px 0}@media print{body{margin:0;max-width:none}pre,blockquote{break-inside:avoid}}';
    const title = helpers.escapeHTML(safeName(filename.value).replace(/\.(md|markdown|txt)$/i, ''));
    const exportedPreview = preview.cloneNode(true);
    exportedPreview.querySelectorAll('.empty-preview').forEach(element => element.remove());
    // Resolve against the editor URL before moving this HTML into a downloaded file.
    exportedPreview.querySelectorAll('img[src]').forEach(img => {
      img.setAttribute('src', img.src);
      // A standalone document may be printed before the reader scrolls.
      img.loading = 'eager';
    });
    const html = '<!doctype html>\n<html lang="' + i18n.language + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src https: http: data: file:; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>' + title + '</title><style>' + styles + '</style></head><body><article>' + exportedPreview.innerHTML + '</article></body></html>';
    download(html, safeName(filename.value, '.html'), 'text/html;charset=utf-8');
    toast('已导出 HTML（远程图片仍引用原地址）');
  }

  function refreshLanguage() {
    refreshSidebar();
    // Each document owns a textarea; refresh the active placeholder for the UI language.
    editor.placeholder = t('从一个 # 标题开始，写下你的想法…');
    updateStats();
    syncAutosaveSwitch();
    applyTheme(document.documentElement.dataset.theme === 'dark');
    renderDraftMessage();
    if (toastMessage && !$('toast').hidden) $('toast').textContent = t(toastMessage.key, toastMessage.parameters);
    updateSearch();
    const metadataLabel = preview.querySelector('.front-matter-label');
    if (metadataLabel) metadataLabel.textContent = t('文档元数据 · YAML');
    const emptyOutline = $('outline').querySelector('.outline-empty');
    if (emptyOutline) emptyOutline.textContent = t(previewErrorKey ? '预览不可用，目录已暂停。' : '用 # 标题，组织你的想法。');
    if (previewErrorKey) preview.textContent = t(previewErrorKey);
    const emptyPreview = preview.querySelector('.empty-preview');
    if (emptyPreview) emptyPreview.textContent = t('你的下一页，从这里开始。');
    $('outline').querySelectorAll('a').forEach(a => {
      const target = document.getElementById(a.getAttribute('href').slice(1));
      if (target && !target.textContent) { a.textContent = t('无标题'); a.title = a.textContent; }
    });
  }

  editor.value = DEFAULT_DOCUMENT;
  loadAutosavePreference();
  restoreDraft();
  if (!autoSaveEnabled && $('editor-hint').dataset.state !== 'error') draftStatus('自动保存已关闭', 'off', '已有草稿保留；当前修改不会自动备份，请手动保存文件。');
  editor.setSelectionRange(0, 0);
  function syncInactiveDocument(target, event) {
    const record = documents.find(item => item.editor === target);
    if (!record) return;
    const textChanged = record.text !== target.value;
    recordEdit(event,record,target);
    Object.assign(record, {
      text:target.value,selectionStart:target.selectionStart,
      selectionEnd:target.selectionEnd,selectionDirection:target.selectionDirection
    });
    renderTabs();
    if (textChanged) queueDraft();
  }
  function bindEditor(target = editor) {
    target.addEventListener('beforeinput', event => {
      if (['historyUndo','historyRedo'].includes(event.inputType)) {
        event.preventDefault();
        if (target === editor) changeHistory(event.inputType === 'historyRedo');
      } else if (!composing && target === editor && activeDocument && !activeDocument.historyBoundary) activeDocument.pendingSelection = historySelection();
    });
    target.addEventListener('input', event => {
      if (target === editor) changed(event);
      else syncInactiveDocument(target,event);
    });
    target.addEventListener('compositionstart', () => {
      const record = documents.find(item => item.editor === target);
      if (record) { record.composing = true; record.historySeparated = true; record.pendingSelection = historySelection(target); }
      if (target !== editor) return;
      composing = true; clearTimeout(renderTimer); clearTimeout(draftTimer); refreshState();
    });
    target.addEventListener('compositionend', () => {
      const record = documents.find(item => item.editor === target);
      if (record) record.composing = false;
      if (target !== editor) { syncInactiveDocument(target); return; }
      composing = false; changed();
    });
    target.addEventListener('click', () => {
      if (target !== editor) return;
      if (activeDocument) activeDocument.historySeparated = true;
      updateCursor();
    });
    target.addEventListener('keyup', event => {
      if (target !== editor) return;
      if (activeDocument && ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','PageUp','PageDown'].includes(event.key)) activeDocument.historySeparated = true;
      updateCursor();
    });
    target.addEventListener('select', () => {
      if (target !== editor) return;
      const current = historySelection(), previous = activeDocument?.historySelection;
      if (previous && (current.start !== previous.start || current.end !== previous.end)) activeDocument.historySeparated = true;
      updateCursor(); updateSearch();
    });
    target.addEventListener('scroll', () => {
      if (target !== editor) return;
      $('line-numbers').scrollTop = editor.scrollTop; syncScroll(editor,previewScroll);
    }, {passive:true});
  }
  bindEditor();
  initializeDocuments();
  loadLayout();
  $('sidebar-toggle').addEventListener('click', () => {
    if (compactSidebar.matches) {
      mobileSidebarOpen = !mobileSidebarOpen; refreshSidebar();
      if (mobileSidebarOpen) $('sidebar-close').focus();
    } else {
      sidebarCollapsed = !sidebarCollapsed; refreshSidebar(); saveLayout();
    }
  });
  $('sidebar-close').addEventListener('click',()=>hideMobileSidebar(true));
  $('sidebar-backdrop').addEventListener('click',()=>hideMobileSidebar(true));
  compactSidebar.addEventListener('change',()=>{mobileSidebarOpen=false;refreshSidebar();});
  window.addEventListener('resize',applyPanelShare);
  const divider = $('panel-resizer');
  divider.addEventListener('pointerdown', event => {
    if (event.button !== 0 || window.innerWidth <= 520 || $('panels').dataset.view !== 'split') return;
    event.preventDefault(); resizingPanels = true;
    divider.setPointerCapture(event.pointerId); document.body.classList.add('resizing-panels');
    movePanelDivider(event.clientX);
  });
  divider.addEventListener('pointermove', event => { if (resizingPanels) movePanelDivider(event.clientX); });
  for (const event of ['pointerup','pointercancel','lostpointercapture']) divider.addEventListener(event,finishPanelResize);
  window.addEventListener('blur',finishPanelResize);
  divider.addEventListener('dblclick',()=>{desiredEditorShare=50;applyPanelShare();saveLayout();});
  divider.addEventListener('keydown',event=>{
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || !['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
    event.preventDefault();
    const current = Number(divider.getAttribute('aria-valuenow'));
    desiredEditorShare = event.key === 'Home' ? 20 : event.key === 'End' ? 80 :
      Math.max(20,Math.min(80,current+(event.key === 'ArrowLeft' ? -2 : 2)));
    applyPanelShare(); saveLayout();
  });

  previewScroll.addEventListener('scroll', () => syncScroll(previewScroll, editor), {passive:true});
  preview.addEventListener('click', event => {
    const a = event.target.closest('a[href^="#"]');
    if (!a) return;
    event.preventDefault();
    navigateToHeading(a.getAttribute('href').slice(1));
  });
  document.querySelectorAll('[data-format]').forEach(button => {
    button.addEventListener('mousedown', event => event.preventDefault());
    button.addEventListener('click', () => format(button.dataset.format));
  });
  document.querySelectorAll('[data-view][aria-pressed]').forEach(button => button.addEventListener('click', () => setView(button.dataset.view)));
  $('sync-scroll').addEventListener('click', () => {
    syncEnabled = !syncEnabled; $('sync-scroll').setAttribute('aria-pressed', String(syncEnabled));
  });
  $('new-document').addEventListener('click', () => fileTask(newDocument));
  $('add-document').addEventListener('click', () => fileTask(newDocument));
  $('document-tabs').addEventListener('keydown', event => {
    if (busy || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || !event.target.closest('[role="tab"]')) return;
    const index = documents.indexOf(activeDocument);
    let next;
    if (event.key === 'ArrowRight') next = (index + 1) % documents.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + documents.length) % documents.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = documents.length - 1;
    else return;
    event.preventDefault();
    const record = documents[next];
    activateDocument(record);
    document.getElementById('tab-' + record.id)?.focus();
  });

  $('open-document').addEventListener('click', () => fileTask(openFile));
  $('mobile-new').addEventListener('click', () => fileTask(newDocument));
  $('mobile-open').addEventListener('click', () => fileTask(openFile));
  $('save-document').addEventListener('click', () => fileTask(() => save()));
  $('export-html').addEventListener('click', () => fileTask(exportHTML));
  $('file-input').addEventListener('change', () => {
    const files = Array.from($('file-input').files);
    if (files.length) fileTask(() => openDocuments(files.map(file => ({file}))));
  });
  filename.addEventListener('input', () => { refreshState(); queueDraft(); });
  filename.addEventListener('change', () => { filename.value = safeName(filename.value); refreshState(); queueDraft(); });
  $('literal-html').addEventListener('change', () => { render(); captureDocument(); queueViewDraft(); });
  for (const [id,redo] of [['undo-edit',false],['redo-edit',true]]) {
    $(id).addEventListener('mousedown',event=>event.preventDefault());
    $(id).addEventListener('click',()=>changeHistory(redo));
  }
  $('find-toggle').addEventListener('click', () => $('search-bar').hidden ? openSearch() : closeSearch());
  $('find-close').addEventListener('click', closeSearch);
  $('find-query').addEventListener('input', updateSearch);
  $('find-case').addEventListener('change', updateSearch);
  $('find-prev').addEventListener('click', () => findMatch(true));
  $('find-next').addEventListener('click', () => findMatch());
  $('replace-one').addEventListener('click', () => replaceMatch());
  $('replace-all').addEventListener('click', () => replaceMatch(true));
  $('search-bar').addEventListener('keydown', event => {
    if (event.isComposing || composing) return;
    if (event.key === 'Escape') { event.preventDefault(); closeSearch(); }
    else if (event.key === 'Enter' && ['find-query','replace-query'].includes(event.target.id)) {
      event.preventDefault();
      if (event.target === $('replace-query')) replaceMatch();
      else findMatch(event.shiftKey);
    }
  });
  $('theme-toggle').addEventListener('click', () => {
    manualTheme = true; applyTheme(document.documentElement.dataset.theme !== 'dark');
  });
  prefersDark.addEventListener('change', event => { if (!manualTheme) applyTheme(event.matches); });
  $('help-button').addEventListener('click', () => $('help-dialog').showModal());
  $('close-help').addEventListener('click', () => $('help-dialog').close());
  document.addEventListener('keydown', event => {
    const key = event.key.toLowerCase();
    const command = (event.ctrlKey || event.metaKey) && !event.altKey;
    const saveKey = command && key === 's';
    const openKey = command && !event.shiftKey && key === 'o';
    // Reserve file commands even when a modal or IME prevents running them.
    if (saveKey || openKey) event.preventDefault();
    if (event.isComposing || composing) return;
    if ($('unsaved-dialog').open || $('help-dialog').open) return;
    if (key === 'escape' && mobileSidebarOpen) { event.preventDefault(); hideMobileSidebar(true); return; }
    if (command && event.target === editor && (key === 'z' || (!event.shiftKey && key === 'y'))) {
      event.preventDefault(); changeHistory(key === 'y' || event.shiftKey); return;
    }
    if (command && !event.shiftKey && ['f','h'].includes(key)) {
      event.preventDefault(); openSearch();
      if (key === 'h') $('replace-query').focus();
      return;
    }
    if (key === 'escape' && !$('search-bar').hidden && event.target === editor) {
      event.preventDefault(); closeSearch(); return;
    }
    if (key === 'tab' && event.target === editor && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault(); indent(event.shiftKey); return;
    }
    if (event.altKey && !event.ctrlKey && !event.metaKey && key === 'n') {
      event.preventDefault(); fileTask(newDocument); return;
    }
    if (saveKey) fileTask(() => save(event.shiftKey));
    else if (openKey) fileTask(openFile);
    else if (command && !event.shiftKey && event.target === editor && ['b','i','k'].includes(key)) {
      event.preventDefault(); format({b:'bold',i:'italic',k:'link'}[key]);
    }
  });
  $('language-select').addEventListener('change', event => {
    if (!i18n.setLanguage(event.target.value)) toast('语言已切换，但浏览器无法记住此设置');
  });
  window.addEventListener('markpad:languagechange', refreshLanguage);
  $('autosave-toggle').addEventListener('change', event => setAutosaveEnabled(event.target.checked));
  window.addEventListener('storage', event => {
    if (event.key === null) {
      // Reset preferences without scheduling a draft that would undo the clear.
      loadAutosavePreference();
      loadLayout();
      handleDraftStorageChange(true);
    } else if (event.key === LAYOUT_KEY) loadLayout();
    else if (event.key === AUTOSAVE_PREF_KEY) setAutosaveEnabled(event.newValue !== 'false', false);
    else if (event.key === DRAFT_KEY) handleDraftStorageChange(event.newValue === null);
  });
  $('clear-draft').addEventListener('click', clearDraft);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') persistDraft(); });
  window.addEventListener('pagehide', persistDraft);
  window.addEventListener('beforeprint', () => {
    if (!render()) return;
    // Offscreen lazy images otherwise may never load for the printout.
    preview.querySelectorAll('img[src]').forEach(img => { img.loading = 'eager'; });
  });
  window.addEventListener('beforeunload', event => {
    persistDraft();
    if (anyDirty() || busy) { event.preventDefault(); event.returnValue = ''; }
  });
  let dragDepth = 0;
  const hasFiles = event => Array.from(event.dataTransfer ? event.dataTransfer.types : []).includes('Files');
  document.addEventListener('dragenter', event => {
    if (!hasFiles(event)) return;
    event.preventDefault(); dragDepth++; $('drop-overlay').hidden = false;
  });
  document.addEventListener('dragover', event => { if (hasFiles(event)) { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; } });
  document.addEventListener('dragleave', event => {
    if (!hasFiles(event)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) $('drop-overlay').hidden = true;
  });
  document.addEventListener('drop', event => {
    if (!hasFiles(event)) return;
    event.preventDefault(); dragDepth = 0; $('drop-overlay').hidden = true;
    const dropped = Array.from(event.dataTransfer.files);
    if (!dropped.length || busy) return;
    const items = Array.from(event.dataTransfer.items || []).filter(item => item.kind === 'file');
    // Capture every handle in this event tick; the browser clears drag data later.
    const entries = dropped.map((file,index) => {
      const item = items[index];
      let pendingHandle = Promise.resolve(null);
      if (window.isSecureContext && typeof item?.getAsFileSystemHandle === 'function') {
        try { pendingHandle = Promise.resolve(item.getAsFileSystemHandle()).catch(() => null); }
        catch {} // Unsupported drag sources still open as ordinary File objects.
      }
      return {file,pendingHandle};
    });
    fileTask(() => openDocuments(entries));
  });
  window.addEventListener('blur', () => { dragDepth = 0; $('drop-overlay').hidden = true; });
  i18n.apply(); applyTheme(prefersDark.matches); updateStats(); render(); renderDraftMessage();
})();
