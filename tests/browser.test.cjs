const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const http = require('node:http');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
let browser, server, base;
const requests = [];
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=', 'base64');
before(async () => {
  browser = await chromium.launch({ headless: true, ...(process.env.MARKPAD_BROWSER_CHANNEL ? {channel:process.env.MARKPAD_BROWSER_CHANNEL} : {}) });
  server = http.createServer(async (req, res) => {
    requests.push({method:req.method,url:req.url});
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      if (!pathname.startsWith('/markpad/')) { res.writeHead(404).end(); return; }
      const rel = pathname.slice('/markpad/'.length) || 'index.html';
      const file = path.resolve(root, rel);
      if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
      const types = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml'};
      const content = await fs.readFile(file);
      res.writeHead(200, {'Content-Type': types[path.extname(file)] || 'application/octet-stream'});
      res.end(content);
    } catch {
      if (!res.headersSent) res.writeHead(404);
      res.end();
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = 'http://127.0.0.1:' + server.address().port + '/markpad/';
  await fs.mkdir(path.join(root,'test-results'),{recursive:true});
});
after(async () => {
  if (browser) await browser.close();
  if (server) await new Promise(resolve => server.close(resolve));
});
async function makePage(t, {local = false, fallback = false, nativeMock = false, offline = false, viewport, locale} = {}) {
  const context = await browser.newContext({viewport: viewport || {width:1440,height:980},acceptDownloads:true,offline,...(locale ? {locale} : {})});
  t.after(() => context.close());
  if (fallback) await context.addInitScript(() => {
    window.showOpenFilePicker = undefined;
    window.showSaveFilePicker = undefined;
  });
  if (nativeMock) await context.addInitScript(() => {
    window.__writes = [];
    window.__savePickers = 0;
    window.__mockText = '# 本地文件\r\n\r\n已读入';
    window.__mockName = 'local.md';
    const handle = name => ({
      name,
      isSameEntry: async other => other.name === name,
      getFile: async () => new File([window.__mockText], window.__mockName,{type:'text/markdown'}),
      createWritable: async () => {
        let pending;
        return {
          write: async text => { pending = text; window.__writes.push({name,text}); if (window.__holdWrite) await new Promise(resolve => {window.__releaseWrite = resolve;}); },
          close: async () => { window.__mockText = pending; },
          abort: async () => {}
        };
      }
    });
    window.showOpenFilePicker = async () => [handle(window.__mockName)];
    window.showSaveFilePicker = async options => { window.__savePickers++; return handle(options.suggestedName); };
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, [], 'unexpected JavaScript errors'));
  await page.goto(local ? pathToFileURL(path.join(root,'index.html')).href : base);
  await page.waitForFunction(() => document.querySelectorAll('#preview h1').length === 1);
  return page;
}
async function edit(page, text) {
  await page.locator('#editor').fill(text);
  await page.waitForTimeout(240);
}
async function downloadText(page, selector) {
  const waiting = page.waitForEvent('download');
  await page.locator(selector).click();
  const download = await waiting;
  const file = path.join(root,'test-results',download.suggestedFilename());
  await download.saveAs(file);
  return {name:download.suggestedFilename(),text:await fs.readFile(file,'utf8'),file};
}

test('file:// works offline with bundled scripts and CSS', async t => {
  const page = await makePage(t,{local:true,offline:true,fallback:true});
  assert.match(await page.locator('#preview h1').textContent(), /墨派 · MARKPAD/);
  assert.equal(await page.locator('#preview table').count(),1);
  assert.equal(await page.locator('#editor').inputValue(),(await fs.readFile(path.join(root,'README.md'),'utf8')).replace(/\r\n?/g,'\n'));
  assert.equal(await page.locator('#filename').inputValue(),'README.md');
  await edit(page,'# 离线写作\n\n**没有 CDN**');
  assert.equal(await page.locator('#preview strong').textContent(),'没有 CDN');
});

test('HTTP deployment in a subdirectory renders without persisting untouched sample content', async t => {
  const page = await makePage(t);
  assert.equal(await page.locator('#editor').inputValue(),(await fs.readFile(path.join(root,'README.md'),'utf8')).replace(/\r\n?/g,'\n'));
  assert.equal(await page.evaluate(() => localStorage.length),0);
  assert.equal(await page.evaluate(() => document.cookie),'');
  assert.deepEqual(await page.evaluate(async () => (await indexedDB.databases()).map(x=>x.name)),[]);
  assert.ok(requests.every(req => req.method === 'GET'));
  const missing = await page.request.get(base + 'missing-regression-file.md');
  assert.equal(missing.status(),404);
});

test('remote Markdown and raw HTML images load by default without referrer', async t => {
  const page = await makePage(t);
  const seen = [];
  await page.route('https://images.example.test/**', async route => {
    seen.push(route.request().headers());
    await route.fulfill({status:200,contentType:'image/png',body:png});
  });
  await edit(page,'# 图片\n\n![远程 Markdown](https://images.example.test/a.png)\n\n<img src="https://images.example.test/b.png" alt="远程 HTML">');
  await page.locator('#preview img').last().scrollIntoViewIfNeeded();
  await page.waitForFunction(() => [...document.querySelectorAll('#preview img')].every(img=>img.complete && img.naturalWidth > 0));
  assert.equal(seen.length,2);
  assert.ok(seen.every(headers => !headers.referer));
  assert.equal(await page.locator('#preview img[referrerpolicy="no-referrer"]').count(),2);
});

test('untrusted HTML cannot run scripts, handlers, frames, styles or unsafe links', async t => {
  const page = await makePage(t);
  await edit(page, '# Safe\n\n<script>window.__xss=1</script>\n<img src="data:image/png;base64,broken" onerror="window.__xss=2">\n<iframe src="https://evil.example"></iframe>\n<style>body{display:none}</style>\n<form><input autofocus onfocus="window.__xss=3"></form>\n[bad](javascript:alert(1))\n\n<a href="https://example.com" onclick="window.__xss=4">good</a>\n\n<svg onload="window.__xss=5"></svg>\n<div class="drop-overlay">No UI overlay</div>');
  assert.equal(await page.locator('#preview script,#preview iframe,#preview style,#preview svg,#preview form').count(),0);
  assert.equal(await page.locator('#preview [onerror],#preview [onclick],#preview [onfocus],#preview [onload]').count(),0);
  assert.equal(await page.locator('#preview a[href^="javascript:"]').count(),0);
  assert.equal(await page.locator('#preview input:not([type=checkbox])').count(),0);
  assert.equal(await page.evaluate(() => window.__xss),undefined);
  assert.equal(await page.locator('#preview .drop-overlay').count(),0);
  assert.equal(await page.locator('#preview a[href="https://example.com"]').getAttribute('rel'),'noopener noreferrer');
});

test('formatting, undo, indentation and composition preserve source editing', async t => {
  const page = await makePage(t);
  await edit(page,'hello');
  await page.locator('#editor').selectText();
  await page.locator('[data-format=bold]').click();
  assert.equal(await page.locator('#editor').inputValue(),'**hello**');
  await page.locator('#editor').press('Control+z');
  assert.equal(await page.locator('#editor').inputValue(),'hello');
  await page.locator('#editor').press('Control+Shift+z');
  assert.equal(await page.locator('#editor').inputValue(),'**hello**');
  await edit(page,'one\ntwo');
  await page.locator('#editor').selectText();
  await page.locator('#editor').press('Tab');
  assert.equal(await page.locator('#editor').inputValue(),'  one\n  two');
  await page.locator('#editor').press('Shift+Tab');
  assert.equal(await page.locator('#editor').inputValue(),'one\ntwo');
  await page.evaluate(() => {
    const editor=document.querySelector('#editor');
    editor.dispatchEvent(new CompositionEvent('compositionstart'));
    editor.value='中文输入完成';
    editor.dispatchEvent(new InputEvent('input',{isComposing:true}));
    editor.dispatchEvent(new CompositionEvent('compositionend'));
  });
  await page.waitForTimeout(240);
  assert.equal(await page.locator('#preview p').textContent(),'中文输入完成');
});

test('fallback opens local UTF-8, downloads Markdown and self-contained HTML', async t => {
  const page = await makePage(t,{fallback:true});
  await page.locator('#file-input').setInputFiles({name:'note.md',mimeType:'text/markdown',buffer:Buffer.from('\uFEFF# 文件\r\n\r\n保存 **测试**')});
  await page.waitForFunction(() => document.querySelector('#filename').value === 'note.md');
  assert.equal(await page.locator('#editor').inputValue(),'# 文件\n\n保存 **测试**');
  await edit(page,'# 导出\n\nhello **world**');
  const saved = await downloadText(page,'#save-document');
  assert.equal(saved.name,'note.md');
  assert.equal(saved.text,'\uFEFF# 导出\r\n\r\nhello **world**');
  assert.equal(await page.locator('#dirty-dot').isVisible(),true);
  assert.match(await page.locator('#toast').textContent(),/发起下载/);
  assert.equal(await page.locator('.statusbar #file-state').textContent(),'已发起下载');
  const exported = await downloadText(page,'#export-html');
  assert.equal(exported.name,'note.html');
  assert.match(exported.text,/<strong>world<\/strong>/);
  assert.match(exported.text,/<style>/);
  assert.doesNotMatch(exported.text,/<script/);
  const exportedPage = await page.context().newPage();
  await exportedPage.goto(pathToFileURL(exported.file).href);
  assert.equal(await exportedPage.locator('h1').textContent(),'导出');
});

test('native file handles write back; renames and Save As choose a new target', async t => {
  const page = await makePage(t,{nativeMock:true});
  assert.equal(await page.locator('.topbar #file-state').count(),0);
  assert.equal(await page.locator('.statusbar #file-state').textContent(),'项目说明');
  await page.locator('#open-document').click();
  await page.waitForFunction(() => document.querySelector('#filename').value === 'local.md');
  assert.equal(await page.locator('#file-state').textContent(),'本地文件');
  await edit(page,'# 写回');
  assert.equal(await page.locator('#file-state').textContent(),'尚未保存');
  await page.locator('#save-document').click();
  await page.waitForFunction(() => window.__writes.length === 1);
  assert.deepEqual(await page.evaluate(() => window.__writes),[{name:'local.md',text:'# 写回'}]);
  assert.equal(await page.evaluate(() => window.__savePickers),0);
  await page.waitForFunction(()=>document.querySelector('#file-state').textContent==='已保存到本地');
  await page.locator('#filename').fill('renamed.md');
  await page.locator('#save-document').click();
  await page.waitForFunction(() => window.__savePickers === 1);
  assert.equal(await page.evaluate(() => window.__writes[1].name),'renamed.md');
  await page.locator('#editor').press('Control+Shift+s');
  await page.waitForFunction(() => window.__savePickers === 2);
});

test('edits made during an asynchronous write remain unsaved', async t => {
  const page = await makePage(t,{nativeMock:true});
  await edit(page,'# Snapshot');
  await page.evaluate(() => {window.__holdWrite=true;});
  await page.locator('#save-document').click();
  await page.waitForFunction(() => typeof window.__releaseWrite === 'function');
  await edit(page,'# New edits');
  await page.evaluate(() => {window.__holdWrite=false;window.__releaseWrite();});
  await page.waitForFunction(() => !document.querySelector('#save-document').disabled);
  assert.equal(await page.locator('#dirty-dot').isVisible(),true);
  assert.equal(await page.evaluate(() => window.__writes[0].text),'# Snapshot');
});

test('closing a dirty tab can cancel, discard or save', async t => {
  const page = await makePage(t,{nativeMock:true});
  await edit(page,'# Keep me');
  await page.locator('.document-tab.active .tab-close').click();
  await page.locator('[data-choice=cancel]').click();
  assert.equal(await page.locator('#editor').inputValue(),'# Keep me');
  await page.locator('.document-tab.active .tab-close').click();
  await page.locator('[data-choice=save]').click();
  await page.waitForFunction(() => document.querySelector('#editor').value === '');
  assert.equal(await page.evaluate(() => window.__writes[0].text),'# Keep me');
  await edit(page,'# Discard me');
  await page.locator('.document-tab.active .tab-close').click();
  await page.locator('[data-choice=discard]').click();
  await page.waitForFunction(() => document.querySelector('#editor').value === '');
});

test('invalid encodings and unsupported extensions preserve the current document', async t => {
  const page = await makePage(t,{fallback:true});
  const original = await page.locator('#editor').inputValue();
  await page.locator('#file-input').setInputFiles({name:'bad.md',mimeType:'text/plain',buffer:Buffer.from([0xff,0xfe,0x00])});
  await page.waitForFunction(() => !document.querySelector('#toast').hidden);
  assert.equal(await page.locator('#editor').inputValue(),original);
  await page.locator('#file-input').setInputFiles({name:'bad.pdf',mimeType:'application/pdf',buffer:Buffer.from('not markdown')});
  await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('.md'));
  assert.equal(await page.locator('#editor').inputValue(),original);
});

test('drop opens every supported file in a separate tab', async t => {
  const page=await makePage(t,{fallback:true});
  await page.evaluate(()=>{
    const data=new DataTransfer();
    data.items.add(new File(['# Dropped'],'drop.md',{type:'text/markdown'}));
    document.dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:data}));
  });
  await page.waitForFunction(()=>document.querySelector('#filename').value==='drop.md');
  assert.equal(await page.locator('#editor').inputValue(),'# Dropped');
  await page.evaluate(()=>{
    const data=new DataTransfer();
    data.items.add(new File(['a'],'a.md'));data.items.add(new File(['b'],'b.md'));
    document.dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:data}));
  });
  await page.waitForFunction(()=>document.querySelector('#filename').value==='b.md');
  assert.equal(await page.getByRole('tab').count(),4);
  assert.equal(await page.locator('#editor').inputValue(),'b');
  await page.getByRole('tab',{name:'a.md',exact:true}).click();
  assert.equal(await page.locator('#editor').inputValue(),'a');
});

test('layout, themes, outline, view modes and print work on desktop and mobile', async t => {
  const page = await makePage(t);
  await page.emulateMedia({colorScheme:'light'});
  await page.screenshot({path:path.join(root,'test-results/desktop.png')});
  await page.locator('#theme-toggle').click();
  assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
  await page.locator('[data-view=preview][aria-pressed]').click();
  assert.equal(await page.locator('#editor').isVisible(),false);
  await page.locator('[data-view=edit][aria-pressed]').click();
  assert.equal(await page.locator('#preview').isVisible(),false);
  await page.locator('#outline a').nth(2).click();
  assert.equal(await page.locator('#panels').getAttribute('data-view'),'split');
  await page.emulateMedia({media:'print'});
  assert.equal(await page.locator('.topbar').isVisible(),false);
  assert.equal(await page.locator('#preview').isVisible(),true);
  await page.emulateMedia({media:'screen'});
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.equal(await page.locator('.sidebar').isVisible(),false);
  assert.equal(await page.locator('#mobile-new').isVisible(),true);
  assert.equal(await page.locator('#mobile-open').isVisible(),true);
  const editorBox = await page.locator('.editor-panel').boundingBox();
  const previewBox = await page.locator('.preview-panel').boundingBox();
  assert.ok(previewBox.y >= editorBox.y + editorBox.height - 1);
  await page.screenshot({path:path.join(root,'test-results/mobile.png')});
});

test('mobile new/open actions work; canceled or failed native saves keep edits', async t => {
  const page = await makePage(t,{nativeMock:true,viewport:{width:390,height:844}});
  await page.locator('#mobile-new').click();
  await page.waitForFunction(() => document.querySelector('#editor').value === '');
  await page.locator('#mobile-open').click();
  await page.waitForFunction(() => document.querySelector('#filename').value === 'local.md');
  await edit(page,'# Keep after save error');
  // A user cancel is a normal AbortError and must not mark content as saved.
  await page.evaluate(() => {window.showSaveFilePicker = async () => {throw new DOMException('canceled','AbortError');};});
  await page.locator('#filename').fill('new.md');
  await page.locator('#save-document').click();
  await page.waitForFunction(() => !document.querySelector('#save-document').disabled);
  assert.equal(await page.locator('#dirty-dot').isVisible(),true);
  await page.evaluate(() => {
    window.showSaveFilePicker = async () => ({
      name:'new.md',
      createWritable:async()=>{throw new DOMException('Read-only destination','NotAllowedError');}
    });
  });
  await page.locator('#save-document').click();
  await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('Read-only'));
  assert.equal(await page.locator('#dirty-dot').isVisible(),true);
  assert.equal(await page.locator('#editor').inputValue(),'# Keep after save error');
});

const draftKey = page => page.evaluate(() => 'inkpad:draft:v1:' + location.pathname);
async function readDraft(page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('inkpad:draft:v1:' + location.pathname)));
}
async function waitForDraft(page, text) {
  await page.waitForFunction(expected => {
    const raw=localStorage.getItem('inkpad:draft:v1:' + location.pathname);
    return raw && JSON.parse(raw).text === expected;
  },text);
}
async function reloadWithUnsaved(page) {
  page.once('dialog', dialog => dialog.accept());
  await page.reload();
}

test('autosaved browser draft restores source, filename and unsaved-file status', async t => {
  const page = await makePage(t,{fallback:true});
  await edit(page,'# 自动草稿\n\n中文 **恢复内容**');
  await page.locator('#filename').fill('草稿名字.md');
  await waitForDraft(page,'# 自动草稿\n\n中文 **恢复内容**');
  const stored = await readDraft(page);
  assert.equal(stored.filename,'草稿名字.md');
  assert.equal(stored.fileSaved,false);
  assert.match(await page.locator('#editor-hint').textContent(),/草稿已保存/);
  await reloadWithUnsaved(page);
  assert.equal(await page.locator('#editor').inputValue(),stored.text);
  assert.equal(await page.locator('#filename').inputValue(),'草稿名字.md');
  assert.equal(await page.locator('#dirty-dot').isVisible(),true);
  assert.match(await page.locator('#editor-hint').textContent(),/已恢复草稿/);
  assert.equal(await page.locator('#preview strong').textContent(),'恢复内容');
  const saved=await downloadText(page,'#save-document');
  assert.equal(saved.text,stored.text);
  assert.equal((await readDraft(page)).fileSaved,false);
});

test('autosave flushes immediately before reload and preserves an empty dirty document', async t => {
  const page = await makePage(t);
  // No wait for the debounce: the beforeunload handler must capture this text.
  await page.locator('#editor').fill('# Immediate reload');
  await reloadWithUnsaved(page);
  assert.equal(await page.locator('#editor').inputValue(),'# Immediate reload');
  await page.locator('#editor').fill('');
  await reloadWithUnsaved(page);
  assert.equal(await page.locator('#editor').inputValue(),'');
  assert.equal(await page.locator('#dirty-dot').isVisible(),true);
  assert.equal((await readDraft(page)).text,'');
});

test('file:// drafts survive offline reload in a supported browser', async t => {
  const page = await makePage(t,{local:true,offline:true,fallback:true});
  await edit(page,'# 本地离线草稿');
  await waitForDraft(page,'# 本地离线草稿');
  await reloadWithUnsaved(page);
  assert.equal(await page.locator('#editor').inputValue(),'# 本地离线草稿');
  assert.match(await page.locator('#editor-hint').textContent(),/已恢复草稿/);
});

test('clear draft retains editor content and does not recreate it until another edit', async t => {
  const page = await makePage(t);
  await edit(page,'# Clear me');
  await waitForDraft(page,'# Clear me');
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('#clear-draft').click();
  assert.equal(await readDraft(page),null);
  assert.equal(await page.locator('#editor').inputValue(),'# Clear me');
  await page.waitForTimeout(850);
  assert.equal(await readDraft(page),null);
  await reloadWithUnsaved(page);
  assert.match(await page.locator('#editor').inputValue(),/墨派 · MARKPAD/);
  await edit(page,'# Save again');
  await waitForDraft(page,'# Save again');
});

test('quota errors are visible and do not break editing, file saves or retry', async t => {
  const page = await makePage(t,{fallback:true});
  await page.evaluate(() => {
    window.__setItem=Storage.prototype.setItem;
    Storage.prototype.setItem=function(){throw new DOMException('full','QuotaExceededError');};
  });
  await edit(page,'# Quota test');
  await page.waitForFunction(() => document.querySelector('#editor-hint').textContent.includes('保存失败'));
  assert.equal(await page.locator('#preview h1').textContent(),'Quota test');
  const saved=await downloadText(page,'#save-document');
  assert.equal(saved.text,'# Quota test');
  await page.evaluate(() => {Storage.prototype.setItem=window.__setItem;});
  await edit(page,'# Retry');
  await waitForDraft(page,'# Retry');
  assert.match(await page.locator('#editor-hint').textContent(),/草稿已保存/);
});

test('blocked storage and corrupted drafts do not prevent startup or file saving', async t => {
  const page=await makePage(t,{nativeMock:true});
  await page.context().addInitScript(() => {
    if (location.search.includes('blocked')) Object.defineProperty(window,'localStorage',{get(){throw new DOMException('blocked','SecurityError');}});
  });
  await page.goto(base+'?blocked');
  await page.waitForFunction(() => document.querySelector('#editor-hint').textContent.includes('不可用'));
  await edit(page,'# Storage blocked');
  await page.locator('#save-document').click();
  await page.waitForFunction(() => window.__writes.length===1);
  assert.equal(await page.evaluate(() => window.__writes[0].text),'# Storage blocked');
  await page.goto(base);
  await page.evaluate(() => localStorage.setItem('inkpad:draft:v1:' + location.pathname,'{broken-json'));
  await page.reload();
  assert.match(await page.locator('#editor-hint').textContent(),/无法恢复/);
  assert.match(await page.locator('#editor').inputValue(),/墨派 · MARKPAD/);
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('#clear-draft').click();
  assert.equal(await readDraft(page),null);
});

test('closing discards a draft tab and newly opened tabs recover without file handles', async t => {
  const page=await makePage(t,{nativeMock:true});
  await edit(page,'# Discard draft');
  await waitForDraft(page,'# Discard draft');
  await page.locator('.document-tab.active .tab-close').click();
  await page.locator('[data-choice=discard]').click();
  await waitForDraft(page,'');
  await page.reload();
  assert.equal(await page.locator('#editor').inputValue(),'');
  await page.locator('#open-document').click();
  await waitForDraft(page,'# 本地文件\n\n已读入');
  assert.equal((await readDraft(page)).fileSaved,true);
  await page.reload();
  assert.equal(await page.locator('#filename').inputValue(),'local.md');
  // Restored drafts must not retain a writable handle to a disk file.
  await page.locator('#save-document').click();
  await page.waitForFunction(() => window.__savePickers===1);
});

test('composition autosave waits for committed IME text', async t => {
  const page=await makePage(t);
  await edit(page,'# 原有草稿');
  await waitForDraft(page,'# 原有草稿');
  await page.evaluate(() => {
    const editor=document.querySelector('#editor');
    editor.dispatchEvent(new CompositionEvent('compositionstart'));
    editor.value='# 输入法组词中';
    editor.dispatchEvent(new InputEvent('input',{isComposing:true}));
  });
  await page.waitForTimeout(850);
  assert.equal((await readDraft(page)).text,'# 原有草稿');
  await page.evaluate(() => {
    const editor=document.querySelector('#editor');
    editor.value='# 中文输入完成';
    editor.dispatchEvent(new CompositionEvent('compositionend'));
  });
  await waitForDraft(page,'# 中文输入完成');
});

test('another tab cannot silently overwrite a newer draft', async t => {
  const page=await makePage(t);
  await edit(page,'# First tab');
  await waitForDraft(page,'# First tab');
  const other=await page.context().newPage();
  await other.goto(base);
  await other.waitForFunction(() => document.querySelector('#editor').value==='# First tab');
  await edit(other,'# Newer draft from second tab');
  await waitForDraft(other,'# Newer draft from second tab');
  await edit(page,'# First tab still editing');
  await page.waitForFunction(() => document.querySelector('#editor-hint').textContent.includes('其他标签页'));
  assert.equal((await readDraft(page)).text,'# Newer draft from second tab');
  assert.equal(await page.locator('#editor').inputValue(),'# First tab still editing');
});

test('autosave switch defaults on and disabling cancels pending and lifecycle writes', async t => {
  const page=await makePage(t,{nativeMock:true});
  const toggle=page.getByRole('switch',{name:'自动保存草稿'});
  assert.equal(await toggle.isChecked(),true);
  await edit(page,'# Do not save this draft');
  await toggle.uncheck();
  assert.match(await page.locator('#editor-hint').textContent(),/自动保存已关闭/);
  await page.waitForTimeout(850);
  assert.equal(await readDraft(page),null);
  await page.evaluate(() => {
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new PageTransitionEvent('pagehide'));
    window.dispatchEvent(new Event('beforeunload',{cancelable:true}));
  });
  assert.equal(await readDraft(page),null);
  await page.locator('#filename').fill('manual.md');
  await page.locator('#save-document').click();
  await page.waitForFunction(() => window.__writes.length===1);
  assert.equal(await readDraft(page),null);
  assert.equal(await page.evaluate(() => localStorage.getItem('inkpad:autosave:v1:' + location.pathname)),'false');
});

test('disabled preference survives reload and re-enabling saves current content', async t => {
  const page=await makePage(t);
  const toggle=page.getByRole('switch',{name:'自动保存草稿'});
  await toggle.uncheck();
  await edit(page,'# Not backed up');
  await reloadWithUnsaved(page);
  assert.equal(await toggle.isChecked(),false);
  assert.equal(await readDraft(page),null);
  assert.match(await page.locator('#editor').inputValue(),/墨派 · MARKPAD/);
  await edit(page,'# Save on enable');
  await toggle.check();
  await waitForDraft(page,'# Save on enable');
  await reloadWithUnsaved(page);
  assert.equal(await toggle.isChecked(),true);
  assert.equal(await page.locator('#editor').inputValue(),'# Save on enable');
});

test('disabling retains an existing draft and clearing while off stays cleared', async t => {
  const page=await makePage(t);
  await edit(page,'# Last enabled draft');
  await waitForDraft(page,'# Last enabled draft');
  const before=await readDraft(page);
  await page.getByRole('switch',{name:'自动保存草稿'}).uncheck();
  await edit(page,'# Changes made with autosave off');
  await page.waitForTimeout(850);
  assert.deepEqual(await readDraft(page),before);
  await reloadWithUnsaved(page);
  assert.equal(await page.locator('#editor').inputValue(),'# Last enabled draft');
  assert.equal(await page.getByRole('switch',{name:'自动保存草稿'}).isChecked(),false);
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('#clear-draft').click();
  await edit(page,'# Still off');
  await page.waitForTimeout(850);
  assert.equal(await readDraft(page),null);
  await page.getByRole('switch',{name:'自动保存草稿'}).check();
  await waitForDraft(page,'# Still off');
});

test('autosave preference synchronizes between tabs without storing document content while off', async t => {
  const page=await makePage(t);
  const other=await page.context().newPage();
  await other.goto(base);
  await other.waitForFunction(() => !!document.querySelector('#preview h1'));
  await page.getByRole('switch',{name:'自动保存草稿'}).uncheck();
  await other.waitForFunction(() => !document.querySelector('#autosave-toggle').checked);
  await edit(other,'# Disabled in both tabs');
  await page.waitForTimeout(850);
  assert.equal(await readDraft(page),null);
  assert.equal(await readDraft(other),null);
});

test('autosave switch is keyboard accessible on mobile and handles preference storage failure', async t => {
  const page=await makePage(t,{viewport:{width:390,height:844}});
  const toggle=page.getByRole('switch',{name:'自动保存草稿'});
  assert.equal(await toggle.isVisible(),true);
  await page.evaluate(() => {
    window.__originalSetItem=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){
      if (key.startsWith('inkpad:autosave:')) throw new DOMException('full','QuotaExceededError');
      return window.__originalSetItem.call(this,key,value);
    };
  });
  await toggle.focus();
  await toggle.press('Space');
  assert.equal(await toggle.isChecked(),false);
  assert.match(await page.locator('#toast').textContent(),/无法记住/);
  await edit(page,'# Off despite failed preference write');
  await page.waitForTimeout(850);
  assert.equal(await readDraft(page),null);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:path.join(root,'test-results/mobile-autosave-off.png')});
});

test('renaming a document is an unsaved change even when its text is unchanged', async t => {
  const page=await makePage(t,{nativeMock:true});
  await page.locator('#open-document').click();
  await page.waitForFunction(() => document.querySelector('#filename').value==='local.md');
  await page.getByRole('switch',{name:'自动保存草稿'}).uncheck();
  await page.locator('#filename').fill('renamed-only.md');
  assert.equal(await page.locator('#dirty-dot').isVisible(),true,'renaming must mark the new file name as unsaved');
  await page.locator('.document-tab.active .tab-close').click();
  await page.locator('#unsaved-dialog').waitFor({state:'visible',timeout:1500});
  await page.locator('[data-choice=cancel]').click();
  assert.equal(await page.locator('#filename').inputValue(),'renamed-only.md');
  await page.locator('#save-document').click();
  await page.waitForFunction(() => window.__writes.length===1);
  assert.equal(await page.locator('#dirty-dot').isVisible(),false);
});

test('printing flushes a pending preview immediately', async t => {
  const page=await makePage(t);
  await page.evaluate(() => {
    const editor=document.querySelector('#editor');
    editor.value='# New text to print';
    editor.dispatchEvent(new Event('input',{bubbles:true}));
    window.dispatchEvent(new Event('beforeprint'));
  });
  assert.equal(await page.locator('#preview h1').textContent(),'New text to print');
});

test('empty HTML exports contain no editor placeholder', async t => {
  const page=await makePage(t,{fallback:true});
  await page.locator('#new-document').click();
  const exported=await downloadText(page,'#export-html');
  assert.doesNotMatch(exported.text,/你的下一页|empty-preview/);
});

test('H1 format button inserts a level-one heading', async t => {
  const page=await makePage(t);
  await edit(page,'Heading');
  await page.locator('#editor').selectText();
  await page.locator('[data-format=heading]').click();
  assert.equal(await page.locator('#editor').inputValue(),'# Heading');
});

test('exported relative image sources keep their server URL after downloading HTML', async t => {
  const page=await makePage(t,{fallback:true});
  await page.route('**/markpad/assets/photo.png',route=>route.fulfill({status:200,contentType:'image/png',body:png}));
  await edit(page,'# Relative image\n\n![photo](assets/photo.png)');
  const exported=await downloadText(page,'#export-html');
  const docPage=await page.context().newPage();
  await docPage.route('**/markpad/assets/photo.png',route=>route.fulfill({status:200,contentType:'image/png',body:png}));
  await docPage.goto(pathToFileURL(exported.file).href);
  assert.equal(await docPage.locator('img').getAttribute('src'),new URL('assets/photo.png',base).href);
  await docPage.waitForFunction(()=>document.querySelector('img').complete && document.querySelector('img').naturalWidth>0);
});

test('brand navigation keeps the page address and restores its draft and preference', async t => {
  const page=await makePage(t);
  await edit(page,'# Brand navigation draft');
  await waitForDraft(page,'# Brand navigation draft');
  await page.getByRole('switch',{name:'自动保存草稿'}).uncheck();
  const oldURL=page.url();
  page.once('dialog',dialog=>dialog.accept());
  await Promise.all([page.waitForNavigation(),page.locator('.brand').click()]);
  assert.equal(page.url(),oldURL,'brand navigation must not move to a different local-storage path');
  assert.equal(await page.locator('#editor').inputValue(),'# Brand navigation draft');
  assert.equal(await page.getByRole('switch',{name:'自动保存草稿'}).isChecked(),false);
});

test('canceled fallback downloads retain unsaved protection and a recoverable draft', async t => {
  const page=await makePage(t,{fallback:true});
  await edit(page,'# Download was canceled');
  const waiting=page.waitForEvent('download');
  await page.locator('#save-document').click();
  const download=await waiting;
  await download.cancel();
  assert.equal(await page.locator('#dirty-dot').isVisible(),true,'a download request is not a confirmed disk save');
  assert.equal((await readDraft(page)).fileSaved,false);
  await page.locator('.document-tab.active .tab-close').click();
  await page.locator('#unsaved-dialog').waitFor({state:'visible',timeout:1500});
  await page.locator('[data-choice=cancel]').click();
  assert.equal(await page.locator('#editor').inputValue(),'# Download was canceled');
});

test('valid long filenames keep their extension and native writable handle', async t => {
  const page=await makePage(t,{nativeMock:true});
  const name='long-document-'.repeat(11)+'.markdown';
  await page.evaluate(name=>{window.__mockName=name;},name);
  await page.locator('#open-document').click();
  await page.waitForFunction(name=>document.querySelector('#filename').value===name,name);
  await edit(page,'# Long filename');
  await page.locator('#save-document').click();
  await page.waitForFunction(()=>window.__writes.length===1);
  assert.equal(await page.evaluate(()=>window.__savePickers),0);
  assert.equal(await page.evaluate(()=>window.__writes[0].name),name);
  assert.equal(await page.locator('#filename').inputValue(),name);
});

test('Tab indents a selected single line without replacing its contents', async t => {
  const page=await makePage(t);
  await edit(page,'hello world');
  await page.locator('#editor').selectText();
  await page.locator('#editor').press('Tab');
  assert.equal(await page.locator('#editor').inputValue(),'  hello world');
  await page.locator('#editor').press('Control+z');
  assert.equal(await page.locator('#editor').inputValue(),'hello world');
});

test('Shift Tab at column zero removes leading spaces and keeps caret at zero', async t => {
  const page=await makePage(t);
  await edit(page,'  text');
  await page.evaluate(()=>document.querySelector('#editor').setSelectionRange(0,0));
  await page.locator('#editor').press('Shift+Tab');
  assert.equal(await page.locator('#editor').inputValue(),'text');
  assert.equal(await page.evaluate(()=>document.querySelector('#editor').selectionStart),0);
});

test('formatting and indenting a selection includes its blank first line', async t => {
  const page=await makePage(t);
  await edit(page,'\nbody');
  await page.locator('#editor').selectText();
  await page.locator('[data-format=quote]').click();
  assert.equal(await page.locator('#editor').inputValue(),'> \n> body');
  await edit(page,'\nbody');
  await page.locator('#editor').selectText();
  await page.locator('#editor').press('Tab');
  assert.equal(await page.locator('#editor').inputValue(),'  \n  body');
});

test('fallback Save and Continue requires confirmation and preserves source when declined', async t => {
  const page=await makePage(t,{fallback:true});
  await edit(page,'# Confirm download before replacing');
  await page.locator('.document-tab.active .tab-close').click();
  page.once('dialog',dialog=>dialog.dismiss());
  const first=page.waitForEvent('download');
  await page.locator('[data-choice=save]').click();
  await first;
  await page.waitForFunction(()=>!document.querySelector('#new-document').disabled);
  assert.equal(await page.locator('#editor').inputValue(),'# Confirm download before replacing');
  assert.equal(await page.locator('#dirty-dot').isVisible(),true);
  assert.equal((await readDraft(page)).fileSaved,false);
  await page.locator('.document-tab.active .tab-close').click();
  page.once('dialog',dialog=>dialog.accept());
  const second=page.waitForEvent('download');
  await page.locator('[data-choice=save]').click();
  await second;
  await page.waitForFunction(()=>document.querySelector('#editor').value==='');
  assert.equal(await page.locator('#dirty-dot').isVisible(),false);
  assert.equal((await readDraft(page)).text,'');
});

test('indent mapping preserves selected text and excludes an unselected next line', async t => {
  const page=await makePage(t);
  await edit(page,'abc def');
  await page.evaluate(()=>document.querySelector('#editor').setSelectionRange(4,7));
  await page.locator('#editor').press('Tab');
  assert.equal(await page.locator('#editor').inputValue(),'  abc def');
  assert.equal(await page.evaluate(()=>{const e=document.querySelector('#editor');return e.value.slice(e.selectionStart,e.selectionEnd);}), 'def');
  await page.locator('#editor').press('Shift+Tab');
  assert.equal(await page.locator('#editor').inputValue(),'abc def');
  assert.equal(await page.evaluate(()=>{const e=document.querySelector('#editor');return e.value.slice(e.selectionStart,e.selectionEnd);}), 'def');
  await edit(page,'  first\n  second\nthird');
  await page.evaluate(()=>{const e=document.querySelector('#editor');e.setSelectionRange(0,e.value.indexOf('third'));});
  await page.locator('#editor').press('Shift+Tab');
  assert.equal(await page.locator('#editor').inputValue(),'first\nsecond\nthird');
  assert.equal(await page.evaluate(()=>{const e=document.querySelector('#editor');return e.selectionEnd===e.value.indexOf('third');}),true);
});

const outlineDocument = '# Beginning\n\n' + ('Before paragraph with **bold text**.\n\n').repeat(35) +
  '## Middle target\n\n' + ('After paragraph with a little content.\n\n').repeat(35) +
  '## Ending target\n\n' + ('Final paragraph.\n\n').repeat(25);
async function outlinePosition(page,label) {
  return page.evaluate(label=>{
    const target=[...document.querySelectorAll('#preview h1,#preview h2')].find(h=>h.textContent===label);
    const box=document.querySelector('#preview-scroll').getBoundingClientRect();
    return {
      target: target.getBoundingClientRect().top-box.top,
      topbar: document.querySelector('.topbar').getBoundingClientRect().top,
      previewPanel: document.querySelector('.preview-panel').scrollTop,
      panels: document.querySelector('#panels').scrollTop,
      app: document.querySelector('.app').scrollTop
    };
  },label);
}
test('outline navigation scrolls only the preview container and keeps its target aligned', async t=>{
  const page=await makePage(t);
  await edit(page,outlineDocument);
  await page.evaluate(()=>{document.querySelector('#editor').scrollTop=0;document.querySelector('#preview-scroll').scrollTop=0;});
  await page.waitForTimeout(100);
  await page.locator('#outline a').filter({hasText:'Middle target'}).click();
  await page.waitForTimeout(1000);
  const pos=await outlinePosition(page,'Middle target');
  assert.ok(Math.abs(pos.target-18)<3,JSON.stringify(pos));
  assert.equal(pos.topbar,0,JSON.stringify(pos));
  assert.equal(pos.previewPanel,0,JSON.stringify(pos));
  assert.equal(pos.panels,0,JSON.stringify(pos));
  assert.equal(pos.app,0,JSON.stringify(pos));
});
test('outline navigation from edit-only mode is not redirected by focusing the source caret', async t=>{
  const page=await makePage(t);
  await edit(page,outlineDocument);
  await page.locator('[data-view=edit][aria-pressed]').click();
  await page.evaluate(()=>{const e=document.querySelector('#editor');e.setSelectionRange(e.value.length,e.value.length);e.scrollTop=0;});
  await page.locator('#outline a').filter({hasText:'Middle target'}).click();
  await page.waitForTimeout(1000);
  assert.equal(await page.locator('#panels').getAttribute('data-view'),'split');
  const pos=await outlinePosition(page,'Middle target');
  assert.ok(Math.abs(pos.target-18)<3,JSON.stringify(pos));
  assert.equal(pos.topbar,0,JSON.stringify(pos));
});
test('outline navigation stays correct if rendering was still pending when clicked', async t=>{
  const page=await makePage(t);
  await edit(page,outlineDocument);
  await page.evaluate(()=>{
    const e=document.querySelector('#editor');
    e.value=e.value.replace('Before paragraph','Updated paragraph');
    e.dispatchEvent(new Event('input',{bubbles:true}));
    [...document.querySelectorAll('#outline a')].find(a=>a.textContent==='Middle target').click();
  });
  await page.waitForTimeout(1000);
  const pos=await outlinePosition(page,'Middle target');
  assert.ok(Math.abs(pos.target-18)<3,JSON.stringify(pos));
});

test('outline navigation with sync disabled leaves the source scroll position unchanged', async t=>{
  const page=await makePage(t);
  await edit(page,outlineDocument);
  await page.locator('#sync-scroll').click();
  await page.evaluate(()=>{document.querySelector('#editor').scrollTop=120;});
  await page.waitForTimeout(100);
  await page.locator('#outline a').filter({hasText:'Middle target'}).click();
  await page.waitForTimeout(200);
  const pos=await outlinePosition(page,'Middle target');
  assert.ok(Math.abs(pos.target-18)<3,JSON.stringify(pos));
  assert.equal(await page.locator('#editor').evaluate(e=>e.scrollTop),120);
  await page.screenshot({path:path.join(root,'test-results/outline-position.png')});
});
test('outline and in-document anchors stay accurate in preview mode after rapid navigation', async t=>{
  const page=await makePage(t);
  await edit(page,'[Jump to middle](#middle-target)\n\n'+outlineDocument);
  await page.locator('[data-view=preview][aria-pressed]').click();
  await page.evaluate(()=>{
    const items=[...document.querySelectorAll('#outline a')];
    items.find(a=>a.textContent==='Middle target').click();
    items.find(a=>a.textContent==='Ending target').click();
  });
  await page.waitForTimeout(200);
  let pos=await outlinePosition(page,'Ending target');
  assert.ok(Math.abs(pos.target-18)<3,JSON.stringify(pos));
  assert.equal(await page.locator('#panels').getAttribute('data-view'),'preview');
  await page.locator('#preview a').filter({hasText:'Jump to middle'}).click();
  await page.waitForTimeout(200);
  pos=await outlinePosition(page,'Middle target');
  assert.ok(Math.abs(pos.target-18)<3,JSON.stringify(pos));
  assert.equal(pos.topbar,0);
});
test('manual bidirectional scroll synchronization still works after outline navigation', async t=>{
  const page=await makePage(t);
  await edit(page,outlineDocument);
  await page.locator('#outline a').filter({hasText:'Middle target'}).click();
  await page.waitForTimeout(100);
  await page.evaluate(()=>{const e=document.querySelector('#editor');e.scrollTop=(e.scrollHeight-e.clientHeight)*0.3;});
  await page.waitForTimeout(200);
  let ratios=await page.evaluate(()=>{
    const e=document.querySelector('#editor'),p=document.querySelector('#preview-scroll');
    return [e.scrollTop/(e.scrollHeight-e.clientHeight),p.scrollTop/(p.scrollHeight-p.clientHeight)];
  });
  assert.ok(Math.abs(ratios[0]-ratios[1])<0.005,JSON.stringify(ratios));
  await page.evaluate(()=>{const p=document.querySelector('#preview-scroll');p.scrollTop=(p.scrollHeight-p.clientHeight)*0.72;});
  await page.waitForTimeout(200);
  ratios=await page.evaluate(()=>{
    const e=document.querySelector('#editor'),p=document.querySelector('#preview-scroll');
    return [e.scrollTop/(e.scrollHeight-e.clientHeight),p.scrollTop/(p.scrollHeight-p.clientHeight)];
  });
  assert.ok(Math.abs(ratios[0]-ratios[1])<0.005,JSON.stringify(ratios));
});

test('language defaults to Simplified Chinese even in an English browser', async t=>{
  const page=await makePage(t,{locale:'en-US'});
  assert.equal(await page.locator('html').getAttribute('lang'),'zh-CN');
  assert.equal(await page.locator('#language-select').inputValue(),'zh-CN');
  assert.match(await page.locator('#save-document').textContent(),/保存文件/);
  assert.equal(await page.evaluate(()=>localStorage.getItem('inkpad:language:v1:'+location.pathname)),null);
});
test('English UI switches immediately without changing document, selection or saved draft', async t=>{
  const page=await makePage(t);
  await edit(page,'# 文档目录\n\n文件名 保存文件 **用户正文**');
  await page.locator('#filename').fill('我的文件.md');
  await waitForDraft(page,'# 文档目录\n\n文件名 保存文件 **用户正文**');
  await page.evaluate(()=>document.querySelector('#editor').setSelectionRange(3,7));
  const draft=await readDraft(page);
  await page.locator('#language-select').selectOption('en');
  assert.equal(await page.locator('html').getAttribute('lang'),'en');
  assert.match(await page.locator('#new-document').textContent(),/New document/);
  assert.match(await page.locator('#save-document').textContent(),/Save file/);
  assert.equal(await page.locator('#editor').inputValue(),draft.text);
  assert.equal(await page.locator('#filename').inputValue(),'我的文件.md');
  assert.equal(await page.locator('#preview h1').textContent(),'文档目录');
  assert.equal(await page.locator('#outline a').textContent(),'文档目录');
  assert.deepEqual(await page.evaluate(()=>{const e=document.querySelector('#editor');return [e.selectionStart,e.selectionEnd];}),[3,7]);
  assert.deepEqual(await readDraft(page),draft);
  assert.match(await page.locator('#editor-hint').textContent(),/Draft saved/);
  assert.equal(await page.locator('#file-state').textContent(),'Unsaved');
  assert.equal(await page.locator('#dirty-dot').isVisible(),true);
  assert.equal(await page.locator('#autosave-toggle').getAttribute('aria-label'),'Auto-save drafts');
  await page.locator('#help-button').click();
  assert.equal(await page.locator('#help-title').textContent(),'Focus on your words.');
  await page.locator('#close-help').click();
  await page.locator('#language-select').selectOption('zh-CN');
  assert.match(await page.locator('#save-document').textContent(),/保存文件/);
  assert.equal(await page.locator('#filename').inputValue(),'我的文件.md');
  assert.deepEqual(await readDraft(page),draft);
});
test('English dialogs, error messages, placeholders and formatting tools are localized', async t=>{
  const page=await makePage(t,{fallback:true});
  await page.locator('#language-select').selectOption('en');
  const remaining=await page.evaluate(()=>{
    const copy=document.body.cloneNode(true);
    for(const selector of ['#preview','#editor','#outline','#line-numbers','#language-select','.brand-mark']) copy.querySelectorAll(selector).forEach(e=>e.remove());
    return copy.textContent.match(/[\u3400-\u9fff]+/g);
  });
  assert.equal(remaining,null,'Chinese UI copy remained outside the document');
  await page.locator('#new-document').click();
  assert.equal(await page.locator('#filename').inputValue(),'Untitled.md');
  assert.match(await page.locator('#preview .empty-preview').textContent(),/Your next page/);
  await page.locator('[data-format=bold]').click();
  assert.equal(await page.locator('#editor').inputValue(),'**bold text**');
  await page.locator('.document-tab.active .tab-close').click();
  assert.equal(await page.locator('#unsaved-title').textContent(),'Save Untitled.md before closing?');
  await page.locator('[data-choice=cancel]').click();
  await page.locator('#file-input').setInputFiles({name:'bad.pdf',mimeType:'application/pdf',buffer:Buffer.from('not a document')});
  await page.waitForFunction(()=>document.querySelector('#toast').textContent.startsWith('Operation failed:'));
  assert.match(await page.locator('#toast').textContent(),/Choose a \.md/);
  page.once('dialog',dialog=>{assert.match(dialog.message(),/Clear the browser draft/);dialog.dismiss();});
  await waitForDraft(page,'**bold text**');
  await page.locator('#clear-draft').click();
  await page.locator('.document-tab.active .tab-close').click();
  await page.locator('[data-choice=discard]').click();
  await page.locator('#new-document').click();
  await page.locator('[data-format=table]').click();
  assert.match(await page.locator('#editor').inputValue(),/\| Column 1 \| Column 2 \|/);
  assert.equal(await page.locator('#preview th').first().textContent(),'Column 1');
});
test('English language and a Chinese draft restore offline without changing the file name', async t=>{
  const page=await makePage(t,{local:true,offline:true,fallback:true});
  await page.locator('#language-select').selectOption('en');
  await edit(page,'# 离线正文不翻译');
  await page.locator('#filename').fill('离线.md');
  await waitForDraft(page,'# 离线正文不翻译');
  await reloadWithUnsaved(page);
  assert.equal(await page.locator('#language-select').inputValue(),'en');
  assert.match(await page.locator('#save-document').textContent(),/Save file/);
  assert.match(await page.locator('#editor-hint').textContent(),/Draft restored/);
  assert.equal(await page.locator('#editor').inputValue(),'# 离线正文不翻译');
  assert.equal(await page.locator('#filename').inputValue(),'离线.md');
  const exported=await downloadText(page,'#export-html');
  assert.match(exported.text,/<html lang="en">/);
  assert.match(exported.text,/离线正文不翻译/);
});
test('English UI works on desktop and mobile without horizontal overflow', async t=>{
  const page=await makePage(t);
  await page.emulateMedia({colorScheme:'light'});
  await page.locator('#language-select').selectOption('en');
  await page.screenshot({path:path.join(root,'test-results/desktop-en.png')});
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.locator('#language-select').isVisible(),true);
  assert.equal(await page.locator('#save-document').isVisible(),true);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.locator('#help-button').click();
  assert.ok(await page.evaluate(()=>{const r=document.querySelector('#help-dialog').getBoundingClientRect();return r.left>=0 && r.right<=innerWidth && r.height<=innerHeight;}));
  await page.locator('#close-help').click();
  await page.screenshot({path:path.join(root,'test-results/mobile-en.png')});
});
test('language preference synchronizes across tabs and storage failure still changes the current UI', async t=>{
  const page=await makePage(t);
  const other=await page.context().newPage();
  await other.goto(base);
  await other.waitForFunction(()=>!!document.querySelector('#preview h1'));
  await page.locator('#language-select').selectOption('en');
  await other.waitForFunction(()=>document.documentElement.lang==='en');
  assert.match(await other.locator('#save-document').textContent(),/Save file/);
  await page.evaluate(()=>{
    window.__realSetItem=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){
      if(key.startsWith('inkpad:language:')) throw new DOMException('blocked','SecurityError');
      return window.__realSetItem.call(this,key,value);
    };
  });
  await page.locator('#language-select').selectOption('zh-CN');
  assert.equal(await page.locator('html').getAttribute('lang'),'zh-CN');
  assert.match(await page.locator('#toast').textContent(),/无法记住/);
  assert.equal(await other.locator('html').getAttribute('lang'),'en');
  assert.match(await page.locator('#save-document').textContent(),/保存文件/);
});
test('invalid language preferences fall back to Simplified Chinese', async t=>{
  const page=await makePage(t,{locale:'en-US'});
  await page.evaluate(()=>localStorage.setItem('inkpad:language:v1:'+location.pathname,'unknown-locale'));
  await page.reload();
  assert.equal(await page.locator('#language-select').inputValue(),'zh-CN');
  assert.match(await page.locator('#save-document').textContent(),/保存文件/);
});

test('review: unavailable preview clears stale outline and follows language changes', async t=>{
  const page=await makePage(t,{fallback:true});
  await page.evaluate(()=>{window.__savedPurifier=window.DOMPurify;window.DOMPurify=undefined;});
  await edit(page,'# Cannot render yet');
  await page.locator('#language-select').selectOption('en');
  assert.match(await page.locator('#preview').textContent(),/Preview components could not load/);
  assert.equal(await page.locator('#outline a').count(),0);
  assert.equal(await page.locator('#heading-count').textContent(),'00');
  const saved=await downloadText(page,'#save-document');
  assert.equal(saved.text,'# Cannot render yet');
  await page.evaluate(()=>{window.DOMPurify=window.__savedPurifier;});
  await edit(page,'# Components recovered');
  assert.equal(await page.locator('#preview h1').textContent(),'Components recovered');
  assert.equal(await page.locator('#heading-count').textContent(),'01');
});
test('review: malformed UTF-8 has a localized error and never replaces editor content', async t=>{
  const page=await makePage(t,{fallback:true});
  const original=await page.locator('#editor').inputValue();
  await page.locator('#file-input').setInputFiles({name:'invalid.md',mimeType:'text/markdown',buffer:Buffer.from([0xff,0xfe,0xc3,0x28])});
  await page.waitForFunction(()=>!document.querySelector('#toast').hidden);
  assert.match(await page.locator('#toast').textContent(),/文件包含二进制内容或不是 UTF-8 文本/);
  assert.equal(await page.locator('#editor').inputValue(),original);
  await page.locator('#language-select').selectOption('en');
  assert.match(await page.locator('#toast').textContent(),/not UTF-8 text/);
});
test('review: protocol-relative remote images work when opening local HTML', async t=>{
  const page=await makePage(t,{local:true,fallback:true});
  await page.route('https://images.example.test/**',route=>route.fulfill({status:200,contentType:'image/png',body:png}));
  await edit(page,'# Images\n\n![remote](//images.example.test/a.png)\n\n<img src="//images.example.test/b.png" alt="raw HTML">\n\n[remote guide](//docs.example.test/guide)');
  assert.equal(await page.locator('#preview a').getAttribute('href'),'https://docs.example.test/guide');
  assert.equal(await page.locator('#preview a').getAttribute('rel'),'noopener noreferrer');
  assert.equal(await page.locator('#preview img').first().getAttribute('src'),'https://images.example.test/a.png');
  assert.equal(await page.locator('#preview img').last().getAttribute('src'),'https://images.example.test/b.png');
  await page.locator('#preview img').last().scrollIntoViewIfNeeded();
  await page.waitForFunction(()=>[...document.querySelectorAll('#preview img')].every(img=>img.complete&&img.naturalWidth>0));
});
test('review: deeply nested Markdown fails safely, cannot export an error page, and can be recovered', async t=>{
  const page=await makePage(t,{fallback:true});
  const source='> '.repeat(6000)+'nested text';
  let exports=0;
  page.on('download',()=>exports++);
  await edit(page,source);
  assert.match(await page.locator('#preview').textContent(),/预览失败/);
  assert.equal(await page.locator('#outline a').count(),0);
  assert.equal(await page.locator('#editor').inputValue(),source);
  await page.locator('#export-html').click();
  await page.waitForTimeout(250);
  assert.equal(exports,0,'a preview error must not be exported as document content');
  await page.locator('#language-select').selectOption('en');
  assert.match(await page.locator('#preview').textContent(),/Could not preview/);
  const saved=await downloadText(page,'#save-document');
  assert.equal(saved.text,source);
  await edit(page,'# Recovered');
  assert.equal(await page.locator('#preview h1').textContent(),'Recovered');
  assert.equal(await page.locator('#outline a').count(),1);
});

test('review: protocol-relative resources keep HTTP semantics on an HTTP deployment', async t=>{
  const page=await makePage(t);
  const authority=new URL(base).host;
  const imageURL='http://'+authority+'/pixel.png';
  await page.route(imageURL,route=>route.fulfill({status:200,contentType:'image/png',body:png}));
  await edit(page,'# HTTP resources\n\n![pixel](//'+authority+'/pixel.png)\n\n[guide](//'+authority+'/guide)');
  assert.equal(await page.locator('#preview img').evaluate(img=>img.src),imageURL);
  assert.equal(await page.locator('#preview a').getAttribute('href'),'http://'+authority+'/guide');
  await page.waitForFunction(()=>document.querySelector('#preview img').complete&&document.querySelector('#preview img').naturalWidth>0);
});

test('audit132: clearing a draft in another tab immediately invalidates the saved status', async t=>{
  const page=await makePage(t);
  await edit(page,'# Keep local content');
  await waitForDraft(page,'# Keep local content');
  const other=await page.context().newPage();
  await other.goto(base);
  await other.waitForFunction(()=>document.querySelector('#editor').value==='# Keep local content');
  other.once('dialog',dialog=>dialog.accept());
  await other.locator('#clear-draft').click();
  await page.waitForTimeout(150);
  assert.equal(await readDraft(page),null);
  assert.match(await page.locator('#editor-hint').textContent(),/其他标签页.*清除/);
  assert.equal(await page.locator('#clear-draft').isDisabled(),true);
  assert.equal(await page.locator('#editor').inputValue(),'# Keep local content');
  await page.waitForTimeout(850);
  assert.equal(await readDraft(page),null,'the clear operation must not be silently undone');
  await edit(page,'# Edited after clear');
  await waitForDraft(page,'# Edited after clear');
});
test('audit132: another tab updating a draft warns immediately before any further typing', async t=>{
  const page=await makePage(t);
  await edit(page,'# First local version');
  await waitForDraft(page,'# First local version');
  const other=await page.context().newPage();
  await other.goto(base);
  await other.waitForFunction(()=>document.querySelector('#editor').value==='# First local version');
  await edit(other,'# New version in second tab');
  await waitForDraft(other,'# New version in second tab');
  await page.waitForTimeout(150);
  assert.match(await page.locator('#editor-hint').textContent(),/其他标签页已更新/);
  assert.equal(await page.locator('#editor').inputValue(),'# First local version');
  assert.equal((await readDraft(page)).text,'# New version in second tab');
});
test('audit132: valid dotted filenames keep their native handle and draft identity', async t=>{
  const page=await makePage(t,{nativeMock:true});
  await page.evaluate(()=>{window.__mockName='release..md';});
  await page.locator('#open-document').click();
  await page.waitForFunction(()=>document.querySelector('#filename').value==='release..md');
  assert.equal((await readDraft(page)).filename,'release..md');
  await edit(page,'# Preserve native file identity');
  await page.locator('#save-document').click();
  await page.waitForFunction(()=>window.__writes.length===1);
  assert.equal(await page.evaluate(()=>window.__savePickers),0);
  assert.equal(await page.evaluate(()=>window.__writes[0].name),'release..md');
  await page.reload();
  assert.equal(await page.locator('#filename').inputValue(),'release..md');
});
test('audit132: a removed heading never navigates to the new heading reusing its id', async t=>{
  const page=await makePage(t);
  await edit(page,'# Start\n\n'+('before\n\n').repeat(30)+'## Removed\n\n'+('middle\n\n').repeat(30)+'## Remaining\n\n'+('after\n\n').repeat(30));
  await page.locator('#sync-scroll').click();
  await page.evaluate(()=>document.querySelector('#preview-scroll').scrollTop=0);
  await page.waitForTimeout(100);
  await page.evaluate(()=>{
    const e=document.querySelector('#editor');
    e.value=e.value.replace('## Removed','Removed paragraph');
    e.dispatchEvent(new Event('input',{bubbles:true}));
    [...document.querySelectorAll('#outline a')].find(a=>a.textContent==='Removed').click();
  });
  await page.waitForTimeout(200);
  assert.equal(await page.locator('#outline a').count(),2);
  assert.equal(await page.locator('#preview-scroll').evaluate(p=>p.scrollTop),0);
  assert.equal(await page.locator('#panels').getAttribute('data-view'),'split');
});

test('audit132: clearing all browser storage in another tab invalidates the draft without deleting editor text', async t=>{
  const page=await makePage(t);
  await edit(page,'# Content survives browser storage clear');
  await waitForDraft(page,'# Content survives browser storage clear');
  const other=await page.context().newPage();
  await other.goto(base);
  await other.waitForFunction(()=>document.querySelector('#editor').value==='# Content survives browser storage clear');
  await other.evaluate(()=>localStorage.clear());
  await page.waitForFunction(()=>document.querySelector('#editor-hint').textContent.includes('其他标签页清除'));
  assert.equal(await page.locator('#editor').inputValue(),'# Content survives browser storage clear');
  await page.locator('#language-select').selectOption('en');
  assert.match(await page.locator('#editor-hint').textContent(),/cleared in another tab/);
  await page.waitForTimeout(850);
  assert.equal(await readDraft(page),null);
  await edit(page,'# Recovered after storage clear');
  await waitForDraft(page,'# Recovered after storage clear');
});

test('audit133: clearing a draft during an in-flight save is not undone by save completion', async t=>{
  const page=await makePage(t,{nativeMock:true});
  await edit(page,'# Save snapshot');
  await waitForDraft(page,'# Save snapshot');
  await page.evaluate(()=>{window.__holdWrite=true;});
  await page.locator('#save-document').click();
  await page.waitForFunction(()=>typeof window.__releaseWrite==='function');
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('#clear-draft').click();
  assert.equal(await readDraft(page),null);
  await page.evaluate(()=>{window.__holdWrite=false;window.__releaseWrite();});
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  await page.waitForTimeout(850);
  assert.equal(await readDraft(page),null,'save completion must respect the later clear command');
  assert.equal(await page.locator('#editor').inputValue(),'# Save snapshot');
  await edit(page,'# A new edit can be backed up');
  await waitForDraft(page,'# A new edit can be backed up');
});
test('audit133: a foreign clear during an in-flight save is not undone by its callback', async t=>{
  const page=await makePage(t,{nativeMock:true});
  await edit(page,'# Pending native write');
  await waitForDraft(page,'# Pending native write');
  const other=await page.context().newPage();
  await other.goto(base);
  await other.waitForFunction(()=>document.querySelector('#editor').value==='# Pending native write');
  await page.evaluate(()=>{window.__holdWrite=true;});
  await page.locator('#save-document').click();
  await page.waitForFunction(()=>typeof window.__releaseWrite==='function');
  other.once('dialog',dialog=>dialog.accept());
  await other.locator('#clear-draft').click();
  await page.waitForFunction(()=>document.querySelector('#editor-hint').textContent.includes('其他标签页清除'));
  await page.evaluate(()=>{window.__holdWrite=false;window.__releaseWrite();});
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  await page.waitForTimeout(850);
  assert.equal(await readDraft(page),null);
  assert.equal(await page.evaluate(()=>window.__writes[0].text),'# Pending native write');
});
test('audit133: file shortcuts never leak browser save/open commands from dialogs or IME', async t=>{
  const page=await makePage(t,{nativeMock:true});
  await edit(page,'# Keep this document');
  async function fileKeys(){
    const values=await page.evaluate(()=>['s','o'].map(key=>{
      const e=new KeyboardEvent('keydown',{key,ctrlKey:true,bubbles:true,cancelable:true});
      document.dispatchEvent(e);
      return e.defaultPrevented;
    }));
    assert.deepEqual(values,[true,true]);
    assert.equal(await page.evaluate(()=>window.__writes.length),0);
  }
  await page.locator('#help-button').click();
  await fileKeys();
  await page.locator('#close-help').click();
  await page.locator('.document-tab.active .tab-close').click();
  await fileKeys();
  assert.equal(await page.locator('#unsaved-dialog').isVisible(),true);
  await page.locator('[data-choice=cancel]').click();
  await page.locator('#editor').dispatchEvent('compositionstart');
  await fileKeys();
  await page.locator('#editor').dispatchEvent('compositionend');
  assert.equal(await page.locator('#editor').inputValue(),'# Keep this document');
});
test('audit133: browser modifier shortcuts must not indent, format, open or save a document', async t=>{
  const page=await makePage(t,{nativeMock:true});
  await edit(page,'Keep the selection');
  await page.locator('#editor').selectText();
  for(const keys of [{key:'Tab',ctrlKey:true},{key:'b',ctrlKey:true,shiftKey:true},{key:'o',ctrlKey:true,shiftKey:true},{key:'s',ctrlKey:true,altKey:true}]){
    const prevented=await page.evaluate(keys=>{
      const e=new KeyboardEvent('keydown',{...keys,bubbles:true,cancelable:true});
      document.querySelector('#editor').dispatchEvent(e);
      return e.defaultPrevented;
    },keys);
    assert.equal(prevented,false,JSON.stringify(keys));
    assert.equal(await page.locator('#editor').inputValue(),'Keep the selection');
  }
  assert.equal(await page.evaluate(()=>window.__writes.length),0);
});
test('audit133: local images shown in preview also load from an exported local HTML file', async t=>{
  const page=await makePage(t,{local:true,fallback:true});
  await edit(page,'# Local image\n\n![logo](assets/favicon.svg)');
  await page.waitForFunction(()=>document.querySelector('#preview img').complete&&document.querySelector('#preview img').naturalWidth>0);
  const originalURL=await page.locator('#preview img').evaluate(img=>img.src);
  const exported=await downloadText(page,'#export-html');
  const reading=await page.context().newPage();
  await reading.goto(pathToFileURL(exported.file).href);
  assert.equal(await reading.locator('img').getAttribute('src'),originalURL);
  await reading.waitForFunction(()=>document.querySelector('img').complete&&document.querySelector('img').naturalWidth>0,null,{timeout:2000});
});

test('branding: 墨派 and RaoYi are visible in both UI languages and removed slogans stay absent', async t=>{
  const page=await makePage(t);
  assert.match(await page.locator('.brand').textContent(),/墨派/);
  assert.match(await page.locator('.sidebar-footer').textContent(),/作者：RaoYi/);
  assert.equal(await page.locator('.author-credit a').getAttribute('href'),'https://github.com/raoyi/markpad');
  assert.equal(await page.locator('.author-credit a').getAttribute('target'),'_blank');
  assert.equal(await page.locator('.author-credit a').getAttribute('rel'),'noopener noreferrer');
  assert.equal(await page.locator('meta[name=author]').getAttribute('content'),'RaoYi');
  assert.equal(await page.locator('.preview-end').count(),0);
  const content=await page.locator('body').textContent();
  assert.doesNotMatch(content,/— 让文字自然发生 —|把想法，写成一页。|墨页/);
  await page.locator('#help-button').click();
  assert.match(await page.locator('.app-credit').textContent(),/墨派.*RaoYi/);
  await page.locator('#close-help').click();
  await page.locator('#language-select').selectOption('en');
  assert.match(await page.locator('.brand').textContent(),/MARKPAD/);
  assert.match(await page.locator('.sidebar-footer').textContent(),/Author: RaoYi/);
  await page.setViewportSize({width:1000,height:900});
  assert.ok(await page.evaluate(()=>document.querySelector('.brand').getBoundingClientRect().right<=document.querySelector('.sidebar').getBoundingClientRect().right-8));
  await page.setViewportSize({width:390,height:844});
  await page.locator('#help-button').click();
  assert.match(await page.locator('.app-credit').textContent(),/MARKPAD.*Author: RaoYi/);
  assert.equal(await page.locator('.app-credit a').getAttribute('href'),'https://github.com/raoyi/markpad');
  assert.equal(await page.locator('.app-credit a').getAttribute('referrerpolicy'),'no-referrer');
});

test('branding: MARKPAD restores legacy drafts, language and auto-save preference', async t=>{
  const page=await makePage(t);
  const seeded=await page.evaluate(()=>{
    const draft={version:1,text:'# Existing user draft',filename:'existing.md',fileSaved:false,updatedAt:Date.now()};
    localStorage.setItem('inkpad:draft:v1:'+location.pathname,JSON.stringify(draft));
    localStorage.setItem('inkpad:language:v1:'+location.pathname,'en');
    localStorage.setItem('inkpad:autosave:v1:'+location.pathname,'false');
    return draft;
  });
  await page.reload();
  assert.match(await page.locator('.brand').textContent(),/MARKPAD/);
  assert.equal(await page.locator('#editor').inputValue(),seeded.text);
  assert.equal(await page.locator('#filename').inputValue(),'existing.md');
  assert.equal(await page.locator('#language-select').inputValue(),'en');
  assert.equal(await page.locator('#autosave-toggle').isChecked(),false);
  assert.deepEqual(await readDraft(page),seeded);
});

test('agent: BOM and all newline styles survive native opening, editing and repeated saves', async t => {
  const page=await makePage(t,{nativeMock:true});
  for(const eol of ['\r\n','\r','\n']) {
    const raw='\uFEFF---'+eol+'name: agent'+eol+'---'+eol+'# Rules'+eol+'Keep text'+eol;
    await page.evaluate(raw=>{window.__mockText=raw;window.__mockName='AGENTS.md';},raw);
    await page.locator('#open-document').click();
    await page.waitForFunction(()=>document.querySelector('#filename').value==='AGENTS.md');
    await page.waitForFunction(expected=>document.querySelector('#editor').value===expected,raw.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n'));
    let count=await page.evaluate(()=>window.__writes.length);
    await page.locator('#save-document').click();
    await page.waitForFunction(count=>window.__writes.length===count+1,count);
    assert.equal(await page.evaluate(()=>window.__writes.at(-1).text),raw);
    await edit(page,(await page.locator('#editor').inputValue()).replace('Keep text','Updated text'));
    await page.locator('#save-document').click();
    await page.waitForFunction(count=>window.__writes.length===count+2,count);
    assert.equal(await page.evaluate(()=>window.__writes.at(-1).text),raw.replace('Keep text','Updated text'));
    await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
    await page.locator('.document-tab.active .tab-close').click();
    await page.waitForFunction(()=>!document.querySelector('#new-document').disabled);
  }
});

test('agent: external disk changes require confirmation even without local edits', async t => {
  const page=await makePage(t,{nativeMock:true});
  await page.locator('#open-document').click();
  await page.waitForFunction(()=>document.querySelector('#filename').value==='local.md');
  const original=await page.locator('#editor').inputValue();
  await page.evaluate(()=>{window.__mockText='# Agent changed this externally';});
  let message;
  page.once('dialog',async dialog=>{message=dialog.message();await dialog.dismiss();});
  await page.locator('#save-document').click();
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  assert.match(message,/其他程序修改/);
  assert.equal(await page.evaluate(()=>window.__writes.length),0);
  assert.equal(await page.locator('#editor').inputValue(),original);
  assert.equal(await page.locator('#dirty-dot').isVisible(),true);
  assert.equal((await readDraft(page)).fileSaved,false);
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('#save-document').click();
  await page.waitForFunction(()=>window.__writes.length===1);
  assert.equal(await page.evaluate(()=>window.__mockText),'# 本地文件\r\n\r\n已读入');
  assert.equal(await page.locator('#dirty-dot').isVisible(),false);
  await page.locator('#save-document').click();
  await page.waitForFunction(()=>window.__writes.length===2);
});

test('agent: Save As checks external changes when the picker chooses the original file', async t => {
  const page=await makePage(t,{nativeMock:true});
  await page.locator('#open-document').click();
  await page.waitForFunction(()=>document.querySelector('#filename').value==='local.md');
  await edit(page,'# My changes');
  await page.evaluate(()=>{
    window.__mockText='# External changes';
    window.showSaveFilePicker=async()=>({
      name:'local.md',
      isSameEntry:async()=>true,
      getFile:async()=>new File([window.__mockText],'local.md'),
      createWritable:async()=>{throw new Error('must not reach writable');}
    });
  });
  page.once('dialog',dialog=>dialog.dismiss());
  await page.locator('#editor').press('Control+Shift+s');
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  assert.equal(await page.evaluate(()=>window.__writes.length),0);
  assert.equal(await page.locator('#editor').inputValue(),'# My changes');
});

test('agent: reselecting a saved file keeps its latest content', async t => {
  const page=await makePage(t,{nativeMock:true});
  await page.locator('#open-document').click();
  await page.waitForFunction(()=>document.querySelector('#filename').value==='local.md');
  await edit(page,'# Saved before reopening');
  await page.locator('#save-document').click();
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  await page.locator('#open-document').click();
  await page.waitForFunction(()=>!document.querySelector('#open-document').disabled);
  assert.equal(await page.locator('#editor').inputValue(),'# Saved before reopening');
  assert.equal(await page.locator('#dirty-dot').isVisible(),false);
});

test('agent: draft restores BOM/CRLF and fallback saves preserve the restored format', async t => {
  const page=await makePage(t,{fallback:true});
  await page.locator('#file-input').setInputFiles({name:'SKILL.md',mimeType:'text/markdown',buffer:Buffer.from('\uFEFF# Skill\r\n\r\nRules\r\n')});
  await page.waitForFunction(()=>document.querySelector('#filename').value==='SKILL.md');
  await edit(page,'# Skill\n\nUpdated\n');
  await waitForDraft(page,'# Skill\n\nUpdated\n');
  await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
  await page.reload();
  await page.waitForFunction(()=>document.querySelector('#filename').value==='SKILL.md');
  assert.equal(await page.locator('#file-format').textContent(),'UTF-8 BOM · CRLF');
  const download=await downloadText(page,'#save-document');
  assert.equal(download.text,'\uFEFF# Skill\r\n\r\nUpdated\r\n');
});

test('agent: mixed newline source remains exact through draft recovery', async t => {
  const page=await makePage(t,{fallback:true});
  const raw='\uFEFF# Rules\r\none\ntwo\rthree';
  await page.locator('#file-input').setInputFiles({name:'harness.md',mimeType:'text/markdown',buffer:Buffer.from(raw)});
  await page.waitForFunction(()=>document.querySelector('#filename').value==='harness.md');
  await page.reload();
  await page.waitForFunction(()=>document.querySelector('#filename').value==='harness.md');
  assert.match(await page.locator('#file-format').textContent(),/混合换行/);
  assert.equal((await downloadText(page,'#save-document')).text,raw);
});

test('agent: YAML front matter is visible, escaped, translated and excluded from the outline', async t => {
  const page=await makePage(t);
  const source='---\nname: code-review\n# Not a heading\nprompt: <img src=x onerror=alert(1)>\n---\n# Instructions\n\n## Harness';
  await edit(page,source);
  assert.equal(await page.locator('#preview .front-matter code').textContent(),'name: code-review\n# Not a heading\nprompt: <img src=x onerror=alert(1)>');
  assert.equal(await page.locator('#preview .front-matter img').count(),0);
  assert.deepEqual(await page.locator('#outline a').allTextContents(),['Instructions','Harness']);
  await page.locator('#language-select').selectOption('en');
  assert.equal(await page.locator('.front-matter-label').textContent(),'Document metadata · YAML');
  assert.equal(await page.locator('#editor').inputValue(),source);
  await edit(page,'---\nname: unclosed\n# Visible');
  assert.equal(await page.locator('#preview .front-matter').count(),0);
  assert.ok((await page.locator('#outline a').allTextContents()).includes('Visible'));
});

test('agent: literal HTML tag mode shows prompt markup safely and leaves Markdown images enabled', async t => {
  const page=await makePage(t);
  await page.route('https://agent-images.example/**',route=>route.fulfill({contentType:'image/png',body:png}));
  const source='# Agent\n\n<instructions>\nFollow **rules**\n</instructions>\n\nInline <tool>name</tool>\n\n![diagram](https://agent-images.example/a.png)\n\n<img src="https://agent-images.example/b.png">\n\n<script>window.__promptExecuted=true</script>';
  await edit(page,source);
  assert.equal(await page.locator('#literal-html').isChecked(),false);
  assert.equal(await page.locator('#preview img').count(),2);
  await page.locator('#literal-html').check();
  await page.waitForFunction(()=>document.querySelector('#preview').textContent.includes('<instructions>'));
  assert.match(await page.locator('#preview').textContent(),/<tool>name<\/tool>/);
  assert.equal(await page.locator('#preview img').count(),1);
  assert.equal(await page.locator('#preview script').count(),0);
  assert.equal(await page.evaluate(()=>window.__promptExecuted),undefined);
  assert.equal(await page.locator('#editor').inputValue(),source);
  await page.locator('#literal-html').uncheck();
  await page.waitForFunction(()=>document.querySelectorAll('#preview img').length===2);
});

test('agent: literal source find/replace uses correct Unicode positions, literal dollars and undo', async t => {
  const page=await makePage(t);
  await edit(page,'İ😀 [tool] [TOOL]\nUse $1 and [tool].');
  await page.locator('#editor').press('Control+Home');
  await page.locator('#editor').press('Control+f');
  await page.locator('#find-query').fill('[tool]');
  await page.locator('#find-query').press('Enter');
  assert.deepEqual(await page.locator('#editor').evaluate(e=>[e.selectionStart,e.selectionEnd]),[4,10]);
  assert.equal(await page.locator('#find-count').textContent(),'1 / 3');
  await page.locator('#find-next').click();
  assert.equal(await page.locator('#find-count').textContent(),'2 / 3');
  await page.locator('#find-prev').click();
  assert.equal(await page.locator('#find-count').textContent(),'1 / 3');
  await page.locator('#replace-query').fill('$1\\literal');
  await page.locator('#replace-one').click();
  assert.equal(await page.locator('#editor').inputValue(),'İ😀 $1\\literal [TOOL]\nUse $1 and [tool].');
  await page.locator('#editor').press('Control+z');
  assert.equal(await page.locator('#editor').inputValue(),'İ😀 [tool] [TOOL]\nUse $1 and [tool].');
  await page.locator('#find-case').check();
  await page.locator('#replace-all').click();
  assert.equal(await page.locator('#editor').inputValue(),'İ😀 $1\\literal [TOOL]\nUse $1 and $1\\literal.');
  await page.locator('#editor').press('Control+z');
  assert.equal(await page.locator('#editor').inputValue(),'İ😀 [tool] [TOOL]\nUse $1 and [tool].');
  await page.locator('#editor').press('Escape');
  assert.equal(await page.locator('#search-bar').isVisible(),false);
});

test('agent: search caps matches and prevents a partial Replace All', async t => {
  const page=await makePage(t);
  await edit(page,'# Agent\n'+'a'.repeat(10001));
  await page.locator('#find-toggle').click();
  await page.locator('#find-query').fill('a');
  assert.match(await page.locator('#find-count').textContent(),/10,000/);
  assert.equal(await page.locator('#replace-all').isDisabled(),true);
  await page.locator('#find-query').fill('');
  assert.equal(await page.locator('#find-next').isDisabled(),true);
  await page.locator('#find-query').fill('[');
  assert.equal(await page.locator('#find-count').textContent(),'0 / 0');
});

test('agent: English source search works from preview-only mode and on narrow screens', async t => {
  const page=await makePage(t,{viewport:{width:390,height:844}});
  await edit(page,'# Agent\n\ninstructions');
  await page.locator('#language-select').selectOption('en');
  await page.locator('[data-view=preview][aria-pressed]').click();
  await page.keyboard.press('Control+h');
  assert.equal(await page.locator('#panels').getAttribute('data-view'),'split');
  assert.equal(await page.locator('#replace-query').evaluate(e=>e===document.activeElement),true);
  assert.equal(await page.locator('#replace-all').textContent(),'Replace all');
  assert.equal(await page.locator('#find-query').getAttribute('placeholder'),'Find text');
  await page.locator('#find-query').fill('instructions');
  await page.locator('#find-next').focus();
  await page.keyboard.press('Enter');
  assert.deepEqual(await page.locator('#editor').evaluate(e=>[e.selectionStart,e.selectionEnd]),[9,21]);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.locator('#language-select').selectOption('zh-CN');
  assert.equal(await page.locator('#replace-all').textContent(),'全部替换');
});

test('agent: repeated search Enter preserves source and focus; empty replacements undo', async t => {
  const page=await makePage(t);
  await edit(page,'# Agent\nrule rule rule');
  await page.locator('#find-toggle').click();
  await page.locator('#find-query').fill('rule');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#find-count').textContent(),'2 / 3');
  assert.equal(await page.locator('#find-query').evaluate(e=>e===document.activeElement),true);
  assert.equal(await page.locator('#editor').inputValue(),'# Agent\nrule rule rule');
  await page.locator('#replace-query').fill('');
  await page.locator('#replace-query').press('Enter');
  assert.equal(await page.locator('#editor').inputValue(),'# Agent\nrule  rule');
  assert.equal(await page.locator('#replace-query').evaluate(e=>e===document.activeElement),true);
  await page.locator('#editor').press('Control+z');
  assert.equal(await page.locator('#editor').inputValue(),'# Agent\nrule rule rule');
});

test('agent: disk read failures cannot overwrite a file and retain unsaved edits', async t => {
  const page=await makePage(t,{nativeMock:true});
  await page.locator('#open-document').click();
  await page.waitForFunction(()=>document.querySelector('#filename').value==='local.md');
  await edit(page,'# Local edits');
  await page.evaluate(()=>{
    window.showSaveFilePicker=async()=>({
      name:'local.md',isSameEntry:async()=>true,
      getFile:async()=>{throw new DOMException('File permission denied','NotAllowedError');},
      createWritable:async()=>{throw new Error('must not create writable');}
    });
  });
  await page.locator('#editor').press('Control+Shift+s');
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  assert.equal(await page.evaluate(()=>window.__writes.length),0);
  assert.equal(await page.locator('#editor').inputValue(),'# Local edits');
  assert.equal(await page.locator('#dirty-dot').isVisible(),true);
  assert.match(await page.locator('#toast').textContent(),/File permission denied/);
});

test('audit141: edits made while reading another file remain in their original tab', async t => {
  const page=await makePage(t,{nativeMock:true});
  await page.evaluate(()=>{
    window.showOpenFilePicker=async()=>[{
      name:'AGENTS.md',
      getFile:async()=>{
        await new Promise(resolve=>{window.__releaseRead=resolve;});
        return new File(['# Incoming agent file'],'AGENTS.md');
      }
    }];
  });
  await page.locator('#open-document').click();
  await page.waitForFunction(()=>typeof window.__releaseRead==='function');
  await edit(page,'# Important instructions typed while reading');
  await page.evaluate(()=>window.__releaseRead());
  await page.waitForFunction(()=>!document.querySelector('#open-document').disabled);
  assert.equal(await page.locator('#filename').inputValue(),'AGENTS.md');
  assert.equal(await page.locator('#editor').inputValue(),'# Incoming agent file');
  await page.getByRole('tab',{name:'README.md',exact:true}).click();
  assert.equal(await page.locator('#editor').inputValue(),'# Important instructions typed while reading');
  assert.equal(await page.locator('#dirty-dot').isVisible(),true);
});

test('audit141: clearing storage in another tab resets language and auto-save without recreating draft', async t => {
  const page=await makePage(t);
  await page.locator('#language-select').selectOption('en');
  await edit(page,'# Protected instructions');
  await waitForDraft(page,'# Protected instructions');
  await page.locator('#autosave-toggle').uncheck();
  const other=await page.context().newPage();
  await other.goto(base);
  await other.evaluate(()=>localStorage.clear());
  await page.waitForFunction(()=>document.querySelector('#clear-draft').disabled);
  assert.equal(await page.locator('#language-select').inputValue(),'zh-CN');
  assert.equal(await page.locator('#autosave-toggle').isChecked(),true);
  assert.equal(await page.locator('#editor').inputValue(),'# Protected instructions');
  await page.waitForTimeout(900);
  assert.equal(await readDraft(page),null);
  await edit(page,'# Editing after storage clear');
  await waitForDraft(page,'# Editing after storage clear');
});

test('audit141: undo cannot restore text from a previously opened document', async t => {
  const page=await makePage(t,{fallback:true});
  await edit(page,'# Old agent');
  await page.locator('#editor').press('End');
  await page.locator('#editor').pressSequentially(' old private rules');
  await page.locator('#file-input').setInputFiles({name:'new.md',mimeType:'text/markdown',buffer:Buffer.from('# New agent')});
  await page.waitForFunction(()=>document.querySelector('#filename').value==='new.md');
  await page.locator('#editor').press('Control+z');
  assert.equal(await page.locator('#editor').inputValue(),'# New agent');
});

test('audit141: searching after tab indentation reveals the selected text horizontally', async t => {
  const page=await makePage(t,{viewport:{width:1050,height:900}});
  await edit(page,'# Agent\n'+'\t'.repeat(80)+'needle');
  await page.locator('#find-toggle').click();
  await page.locator('#find-query').fill('needle');
  await page.locator('#find-next').click();
  const layout=await page.locator('#editor').evaluate(e=>({
    scroll:e.scrollLeft,width:e.clientWidth,
    character:(()=>{
      const context=document.createElement('canvas').getContext('2d');
      context.font=getComputedStyle(e).font;
      return context.measureText(' ').width;
    })()
  }));
  const target=80*2*layout.character;
  assert.ok(target-layout.scroll>=0 && target-layout.scroll<layout.width,'matched text should be within the source viewport');
});

test('audit141: a failed file in a batch does not lose existing edits or other valid files', async t => {
  const page=await makePage(t,{fallback:true});
  await edit(page,'# Existing local changes');
  await page.locator('#file-input').setInputFiles([
    {name:'agent.md',mimeType:'text/markdown',buffer:Buffer.from('# Incoming agent')},
    {name:'bad.md',mimeType:'text/markdown',buffer:Buffer.from([0xff])},
    {name:'harness.md',mimeType:'text/markdown',buffer:Buffer.from('# Incoming harness')}
  ]);
  await page.waitForFunction(()=>!document.querySelector('#open-document').disabled);
  assert.equal(await page.getByRole('tab').count(),3);
  assert.equal(await page.locator('#filename').inputValue(),'harness.md');
  assert.match(await page.locator('#toast').textContent(),/bad.md/);
  await page.getByRole('tab',{name:'README.md',exact:true}).click();
  assert.equal(await page.locator('#editor').inputValue(),'# Existing local changes');
  await page.getByRole('tab',{name:'agent.md',exact:true}).click();
  assert.equal(await page.locator('#editor').inputValue(),'# Incoming agent');
});

test('audit142: formatting from preview mode edits the source instead of the focused find field', async t => {
  const page=await makePage(t);
  await edit(page,'rule');
  await page.locator('#editor').selectText();
  await page.locator('#find-toggle').click();
  await page.locator('[data-view=preview][aria-pressed]').click();
  await page.locator('#find-query').fill('rule');
  await page.locator('#find-query').selectText();
  await page.locator('[data-format=bold]').click();
  assert.equal(await page.locator('#editor').inputValue(),'**rule**');
  assert.equal(await page.locator('#find-query').inputValue(),'rule');
  assert.equal(await page.locator('#panels').getAttribute('data-view'),'split');
});

test('audit142: Replace All from preview mode reveals the edited source and preserves undo', async t => {
  const page=await makePage(t);
  await edit(page,'rule rule');
  await page.locator('#find-toggle').click();
  await page.locator('#find-query').fill('rule');
  await page.locator('#replace-query').fill('agent');
  await page.locator('[data-view=preview][aria-pressed]').click();
  await page.locator('#replace-all').click();
  assert.equal(await page.locator('#editor').inputValue(),'agent agent');
  assert.equal(await page.locator('#panels').getAttribute('data-view'),'split');
  await page.locator('#editor').press('Control+z');
  assert.equal(await page.locator('#editor').inputValue(),'rule rule');
});

test('audit142: a file grown beyond the opening limit does not conflict with its own saved content', async t => {
  const page=await makePage(t,{nativeMock:true});
  await page.locator('#open-document').click();
  await page.waitForFunction(()=>document.querySelector('#filename').value==='local.md');
  await page.locator('#autosave-toggle').uncheck();
  const dialogs=[];
  page.on('dialog',async d=>{dialogs.push(d.message());await d.dismiss();});
  await page.evaluate(()=>{
    const editor=document.querySelector('#editor');
    editor.value='# Large agent\n'+'a'.repeat(8*1024*1024);
    editor.dispatchEvent(new Event('input',{bubbles:true}));
  });
  await page.locator('#save-document').click();
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  assert.equal(await page.evaluate(()=>window.__writes.length),1);
  await page.locator('#save-document').click();
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  assert.deepEqual(dialogs,[]);
  assert.equal(await page.evaluate(()=>window.__writes.length),2);
  assert.equal(await page.locator('#dirty-dot').isVisible(),false);
});

test('audit142: foreign storage clear cancels a draft pending its very first write', async t => {
  const page=await makePage(t);
  const other=await page.context().newPage();
  await other.goto(base);
  await page.evaluate(()=>localStorage.setItem('clear-marker','1'));
  await page.locator('#editor').fill('# First unsaved agent instructions');
  await other.evaluate(()=>localStorage.clear());
  await page.waitForTimeout(1000);
  assert.equal(await readDraft(page),null);
  assert.equal(await page.locator('#editor').inputValue(),'# First unsaved agent instructions');
});

test('audit142: close failure aborts the stream and leaves the saved baseline untouched for retry', async t => {
  const page=await makePage(t,{nativeMock:true});
  await page.evaluate(()=>{
    const originalOpen=window.showOpenFilePicker;
    window.showOpenFilePicker=async()=>{
      const handles=await originalOpen();
      const originalWritable=handles[0].createWritable;
      handles[0].createWritable=async()=>{
        const stream=await originalWritable();
        const originalClose=stream.close;
        stream.close=async()=>{
          if(!window.__closeFailed) {window.__closeFailed=true;throw new Error('Disk is full');}
          await originalClose();
        };
        stream.abort=async()=>{window.__aborted=true;};
        return stream;
      };
      return handles;
    };
  });
  await page.locator('#open-document').click();
  await page.waitForFunction(()=>document.querySelector('#filename').value==='local.md');
  await edit(page,'# Keep these instructions');
  await page.locator('#save-document').click();
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  assert.equal(await page.evaluate(()=>window.__aborted),true);
  assert.equal(await page.evaluate(()=>window.__mockText),'# 本地文件\r\n\r\n已读入');
  assert.equal(await page.locator('#dirty-dot').isVisible(),true);
  assert.equal(await page.locator('#editor').inputValue(),'# Keep these instructions');
  await page.locator('#save-document').click();
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  assert.equal(await page.evaluate(()=>window.__mockText),'# Keep these instructions');
  assert.equal(await page.locator('#dirty-dot').isVisible(),false);
});

test('audit142: closing search in preview mode returns focus to a visible control', async t => {
  const page=await makePage(t);
  await page.locator('#find-toggle').click();
  await page.locator('[data-view=preview][aria-pressed]').click();
  await page.locator('#find-query').focus();
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#panels').getAttribute('data-view'),'preview');
  assert.equal(await page.locator('#find-toggle').evaluate(e=>e===document.activeElement),true);
  assert.equal(await page.locator('#search-bar').isVisible(),false);
});

test('audit143: oversized search is explicit, disables replacement and recovers in either language', async t => {
  const page=await makePage(t);
  const source='# Agent\nrule RULE';
  await edit(page,source);
  await page.locator('#find-toggle').click();
  await page.locator('#replace-query').fill('updated');
  await page.locator('#find-query').fill('a'.repeat(10000));
  assert.match(await page.locator('#find-count').textContent(),/4,096/);
  for (const id of ['find-prev','find-next','replace-one','replace-all']) {
    assert.equal(await page.locator('#'+id).isDisabled(),true,id);
  }
  assert.equal(await page.locator('#editor').inputValue(),source);
  await page.locator('#language-select').selectOption('en');
  assert.match(await page.locator('#find-count').textContent(),/too long/);
  await page.locator('#find-query').press('Enter');
  assert.equal(await page.locator('#editor').inputValue(),source);
  await page.locator('#find-query').fill('rule');
  await page.locator('#replace-all').click();
  assert.equal(await page.locator('#editor').inputValue(),'# Agent\nupdated updated');
  await page.locator('#editor').press('Control+z');
  assert.equal(await page.locator('#editor').inputValue(),source);
});

test('audit145: printing initiates loading for offscreen remote images', async t => {
  const page=await makePage(t);
  let requests=0;
  await page.route('https://print-images.example/**',async route=>{
    requests++;
    await route.fulfill({contentType:'image/png',body:png});
  });
  await edit(page,'# Print instructions\n\n'+Array.from({length:100},(_,i)=>'Paragraph '+i+'\n\n').join('')+'![diagram](https://print-images.example/chart.png)');
  await page.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));
  assert.equal(await page.locator('#preview img').getAttribute('loading'),'eager');
  await page.waitForFunction(()=>document.querySelector('#preview img').complete && document.querySelector('#preview img').naturalWidth>0);
  assert.equal(requests,1);
});

test('audit145: exported images load eagerly so printing does not depend on scrolling first', async t => {
  const page=await makePage(t,{fallback:true});
  await page.route('https://print-images.example/**',route=>route.fulfill({contentType:'image/png',body:png}));
  await edit(page,'# Export\n\n'+'Instructions\n\n'.repeat(100)+'![diagram](https://print-images.example/chart.png)');
  const exported=await downloadText(page,'#export-html');
  const reader=await page.context().newPage();
  let requests=0;
  await reader.route('https://print-images.example/**',async route=>{
    requests++;
    await route.fulfill({contentType:'image/png',body:png});
  });
  await reader.goto(pathToFileURL(exported.file).href);
  await reader.waitForFunction(()=>document.querySelector('img').complete && document.querySelector('img').naturalWidth>0);
  assert.equal(await reader.evaluate(()=>scrollY),0);
  assert.equal(requests,1);
  assert.ok(await reader.locator('img').evaluate(img=>img.getBoundingClientRect().top>innerHeight));
});

async function dropWritableFile(page,{withoutPickers=false,rejectHandle=false}={}) {
  await page.evaluate(async ({withoutPickers,rejectHandle})=>{
    const [handle]=await window.showOpenFilePicker();
    handle.kind='file';
    window.__dropHandle=handle;
    const data=new DataTransfer();
    data.items.add(new File([window.__mockText],window.__mockName,{type:'text/markdown'}));
    let insideDrop=true;
    const descriptor=Object.getOwnPropertyDescriptor(DataTransferItem.prototype,'getAsFileSystemHandle');
    Object.defineProperty(DataTransferItem.prototype,'getAsFileSystemHandle',{configurable:true,writable:true,value:()=>{
      window.__capturedDuringDrop=insideDrop;
      return rejectHandle ? Promise.reject(new DOMException('Unsupported drag source','NotSupportedError')) : Promise.resolve(handle);
    }});
    if(withoutPickers) {window.showOpenFilePicker=undefined;window.showSaveFilePicker=undefined;}
    try { document.dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:data})); }
    finally {
      insideDrop=false;
      if(descriptor) Object.defineProperty(DataTransferItem.prototype,'getAsFileSystemHandle',descriptor);
      else delete DataTransferItem.prototype.getAsFileSystemHandle;
    }
  },{withoutPickers,rejectHandle});
  await page.waitForFunction(()=>document.querySelector('#filename').value===window.__mockName && !document.querySelector('#open-document').disabled);
}

test('desktop: dropped writable files save back with button and Ctrl S without choosing another location', async t=>{
  const page=await makePage(t,{nativeMock:true});
  await dropWritableFile(page);
  assert.equal(await page.evaluate(()=>window.__capturedDuringDrop),true);
  assert.match(await page.locator('#save-document').getAttribute('title'),/原文件/);
  await edit(page,'# Saved to original');
  await page.locator('#save-document').click();
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  await edit(page,'# Saved again');
  await page.locator('#editor').press('Control+s');
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  assert.equal(await page.evaluate(()=>window.__savePickers),0);
  assert.deepEqual(await page.evaluate(()=>window.__writes),[
    {name:'local.md',text:'# Saved to original'},{name:'local.md',text:'# Saved again'}
  ]);
  await page.locator('#language-select').selectOption('en');
  assert.match(await page.locator('#save-document').getAttribute('title'),/original file/);
});

test('desktop: retained drag handles work without pickers and download Save As detaches the old target', async t=>{
  const page=await makePage(t,{nativeMock:true});
  await dropWritableFile(page,{withoutPickers:true});
  await edit(page,'# Direct original write');
  await page.locator('#editor').press('Control+s');
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  assert.equal(await page.evaluate(()=>window.__writes.length),1);
  const firstDownload=page.waitForEvent('download');
  await page.locator('#editor').press('Control+Shift+s');
  await firstDownload;
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  await edit(page,'# Download target only');
  const secondDownload=page.waitForEvent('download');
  await page.locator('#editor').press('Control+s');
  await secondDownload;
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  assert.equal(await page.evaluate(()=>window.__writes.length),1);
  assert.equal(await page.evaluate(()=>window.__mockText),'# Direct original write');
});

test('desktop: failed drag-handle capture falls back to one initial location selection', async t=>{
  const page=await makePage(t,{nativeMock:true});
  await dropWritableFile(page,{rejectHandle:true});
  await edit(page,'# Choose once');
  await page.locator('#save-document').click();
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  await edit(page,'# Then write directly');
  await page.locator('#editor').press('Control+s');
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  assert.equal(await page.evaluate(()=>window.__savePickers),1);
  assert.equal(await page.evaluate(()=>window.__writes.at(-1).text),'# Then write directly');
});

test('desktop: write permission denial preserves edits; granting once allows later direct saves', async t=>{
  const page=await makePage(t,{nativeMock:true});
  await dropWritableFile(page);
  await page.evaluate(()=>{
    window.__permission='prompt';window.__allowed=false;window.__permissionRequests=0;
    window.__dropHandle.queryPermission=async options=>{
      if(options.mode!=='readwrite') throw new Error('Wrong permission mode');
      return window.__permission;
    };
    window.__dropHandle.requestPermission=async()=>{
      window.__permissionRequests++;
      if(window.__allowed) return window.__permission='granted';
      return 'denied';
    };
  });
  await edit(page,'# Preserve on denial');
  await page.locator('#save-document').click();
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  assert.equal(await page.evaluate(()=>window.__writes.length),0);
  assert.equal(await page.locator('#dirty-dot').isVisible(),true);
  assert.match(await page.locator('#toast').textContent(),/写入权限/);
  await page.locator('#language-select').selectOption('en');
  assert.match(await page.locator('#toast').textContent(),/Write access/);
  await page.evaluate(()=>{window.__allowed=true;});
  await page.locator('#editor').press('Control+s');
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  await edit(page,'# Permission retained');
  await page.locator('#save-document').click();
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  assert.equal(await page.evaluate(()=>window.__permissionRequests),2);
  assert.equal(await page.evaluate(()=>window.__savePickers),0);
  assert.equal(await page.evaluate(()=>window.__mockText),'# Permission retained');
});

test('desktop: drag write-back still detects external changes', async t=>{
  const page=await makePage(t,{nativeMock:true});
  await dropWritableFile(page);
  await edit(page,'# My local edits');
  await page.evaluate(()=>{window.__mockText='# External agent edits';});
  page.once('dialog',dialog=>dialog.dismiss());
  await page.locator('#editor').press('Control+s');
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  assert.equal(await page.evaluate(()=>window.__writes.length),0);
  assert.equal(await page.evaluate(()=>window.__savePickers),0);
  assert.equal(await page.locator('#editor').inputValue(),'# My local edits');
});

test('desktop: native open can write back even when a save picker is unavailable', async t=>{
  const page=await makePage(t,{nativeMock:true});
  await page.evaluate(()=>{window.showSaveFilePicker=undefined;});
  await page.locator('#open-document').click();
  await page.waitForFunction(()=>document.querySelector('#filename').value==='local.md');
  await edit(page,'# Open-only picker');
  await page.locator('#save-document').click();
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  assert.equal(await page.evaluate(()=>window.__writes.at(-1).text),'# Open-only picker');
  assert.equal(await page.evaluate(()=>window.__savePickers),0);
});

test('desktop: first native save chooses a location once even without a native open picker', async t=>{
  const page=await makePage(t,{nativeMock:true});
  await page.evaluate(()=>{window.showOpenFilePicker=undefined;});
  await edit(page,'# First save');
  await page.locator('#save-document').click();
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  await edit(page,'# Save to chosen target');
  await page.locator('#editor').press('Control+s');
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  assert.equal(await page.evaluate(()=>window.__savePickers),1);
  assert.equal(await page.evaluate(()=>window.__writes.at(-1).text),'# Save to chosen target');
});

test('audit151: file I/O failures are not reported as UTF-8 decoding errors', async t=>{
  const page=await makePage(t,{fallback:true});
  const original=await page.locator('#editor').inputValue();
  await page.evaluate(()=>{
    File.prototype.arrayBuffer=async()=>{throw new DOMException('File is locked','NotReadableError');};
  });
  await page.locator('#file-input').setInputFiles({name:'AGENTS.md',mimeType:'text/markdown',buffer:Buffer.from('# Valid UTF-8')});
  await page.waitForFunction(()=>!document.querySelector('#toast').hidden);
  assert.equal(await page.locator('#editor').inputValue(),original);
  assert.match(await page.locator('#toast').textContent(),/无法读取文件/);
  assert.doesNotMatch(await page.locator('#toast').textContent(),/UTF-8/);
  await page.locator('#language-select').selectOption('en');
  assert.match(await page.locator('#toast').textContent(),/Could not read/);
});

test('audit151: edits made while waiting for write permission remain unsaved after the snapshot is written', async t=>{
  const page=await makePage(t,{nativeMock:true});
  await dropWritableFile(page);
  await page.evaluate(()=>{
    window.__dropHandle.queryPermission=()=>new Promise(resolve=>{
      window.__releasePermission=()=>resolve('granted');
    });
  });
  await edit(page,'# Permission snapshot');
  await page.locator('#save-document').click();
  await page.waitForFunction(()=>typeof window.__releasePermission==='function');
  await edit(page,'# New instructions while permission is pending');
  await page.evaluate(()=>window.__releasePermission());
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  assert.equal(await page.evaluate(()=>window.__writes.at(-1).text),'# Permission snapshot');
  assert.equal(await page.locator('#editor').inputValue(),'# New instructions while permission is pending');
  assert.equal(await page.locator('#dirty-dot').isVisible(),true);
});

test('audit151: canceling Save As retains the original direct-save target', async t=>{
  const page=await makePage(t,{nativeMock:true});
  await dropWritableFile(page);
  await edit(page,'# Original target');
  await page.locator('#save-document').click();
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  await page.evaluate(()=>{
    window.showSaveFilePicker=async()=>{
      window.__savePickers++;
      throw new DOMException('Canceled','AbortError');
    };
  });
  await page.locator('#editor').press('Control+Shift+s');
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  await edit(page,'# Continue original');
  await page.locator('#editor').press('Control+s');
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  assert.equal(await page.evaluate(()=>window.__savePickers),1);
  assert.equal(await page.evaluate(()=>window.__writes.length),2);
  assert.equal(await page.evaluate(()=>window.__mockText),'# Continue original');
  assert.match(await page.locator('#save-document').getAttribute('title'),/原文件/);
});

test('audit151: unreadable original files stop saving instead of asking to overwrite an alleged external change', async t=>{
  const page=await makePage(t,{nativeMock:true});
  await dropWritableFile(page);
  await edit(page,'# Keep these local changes');
  await page.evaluate(()=>{
    File.prototype.arrayBuffer=async()=>{throw new DOMException('File is locked','NotReadableError');};
  });
  const confirmations=[];
  page.on('dialog',async dialog=>{confirmations.push(dialog.message());await dialog.dismiss();});
  await page.locator('#save-document').click();
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  assert.deepEqual(confirmations,[]);
  assert.equal(await page.evaluate(()=>window.__writes.length),0);
  assert.equal(await page.locator('#editor').inputValue(),'# Keep these local changes');
  assert.equal(await page.locator('#dirty-dot').isVisible(),true);
  assert.match(await page.locator('#toast').textContent(),/无法读取文件/);
});

test('audit152: clearing a line in a mixed-newline file survives save and reopen', async t=>{
  const page=await makePage(t,{nativeMock:true});
  await page.evaluate(()=>{
    window.__mockText='\uFEFF# Agent\rold\nEnd';
    window.__mockName='AGENTS.md';
  });
  await dropWritableFile(page);
  const edited='# Agent\n\nEnd';
  await edit(page,edited);
  await page.locator('#editor').press('Control+s');
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  assert.equal(await page.evaluate(()=>window.__mockText.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n')),edited);
  assert.equal(await page.locator('#dirty-dot').isVisible(),false);
  await page.locator('#open-document').click();
  await page.waitForFunction(()=>!document.querySelector('#open-document').disabled);
  assert.equal(await page.locator('#editor').inputValue(),edited);
});

for (const navigation of ['outline', 'anchor']) {
  test('audit153: '+navigation+' reveals headings inside nested collapsed details', async t=>{
    const page=await makePage(t);
    const source='# Start\n\n[Jump to hidden heading](#hidden-heading)\n\n'+
      ('Paragraph before details.\n\n'.repeat(30))+
      '<details>\n<summary>Outer section</summary>\n<details>\n<summary>Inner section</summary>\n'+
      '<h2>Hidden heading</h2>\n<p>Hidden instructions</p>\n</details>\n</details>\n\n'+
      '<details><summary>Unrelated section</summary><p>Leave collapsed</p></details>\n\n'+
      ('Paragraph after details.\n\n'.repeat(50));
    await edit(page,source);
    assert.equal(await page.locator('#preview details[open]').count(),0);
    assert.equal(await page.locator('#preview h2').isVisible(),false);
    await page.locator('#sync-scroll').click();
    if(navigation==='outline'){
      await page.locator('[data-view="edit"][aria-pressed]').click();
      await page.locator('#outline a').filter({hasText:'Hidden heading'}).click();
    }else{
      await page.locator('[data-view="preview"][aria-pressed]').click();
      await page.locator('#preview a').filter({hasText:'Jump to hidden heading'}).click();
    }
    assert.equal(await page.locator('#preview details[open]').count(),2,'open all collapsed ancestors');
    assert.equal(await page.locator('#preview h2').isVisible(),true);
    assert.equal(await page.locator('#preview > details').last().getAttribute('open'),null,'leave unrelated details collapsed');
    await page.waitForTimeout(200);
    const offset=await page.evaluate(()=>document.querySelector('#preview h2').getBoundingClientRect().top-document.querySelector('#preview-scroll').getBoundingClientRect().top);
    assert.ok(Math.abs(offset-18)<3,'heading must align inside the preview viewport: '+offset);
    assert.equal(await page.locator('#editor').inputValue(),source);
  });
}

for (const action of ['print', 'export']) {
  test('audit154: '+action+' preserves manually opened and closed details in an unchanged preview', async t=>{
    const page=await makePage(t);
    const source='# Agent instructions\n\n'+
      '<details><summary>Read these instructions</summary><h2>Visible instructions</h2><p>Include this section</p></details>\n\n'+
      '<details open><summary>Optional reference</summary><h2>Hidden reference</h2><p>Keep this section collapsed</p></details>';
    await edit(page,source);
    await page.locator('#preview summary').nth(0).click();
    await page.locator('#preview summary').nth(1).click();
    assert.deepEqual(await page.locator('#preview details').evaluateAll(nodes=>nodes.map(node=>node.open)),[true,false]);
    if(action==='print'){
      await page.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));
      await page.emulateMedia({media:'print'});
      assert.equal(await page.locator('#preview h2').nth(0).isVisible(),true);
      assert.equal(await page.locator('#preview h2').nth(1).isVisible(),false);
    }else{
      const exported=await downloadText(page,'#export-html');
      const exportedPage=await page.context().newPage();
      await exportedPage.goto(pathToFileURL(exported.file).href);
      assert.deepEqual(await exportedPage.locator('details').evaluateAll(nodes=>nodes.map(node=>node.open)),[true,false]);
      assert.equal(await exportedPage.locator('h2').nth(0).isVisible(),true);
      assert.equal(await exportedPage.locator('h2').nth(1).isVisible(),false);
    }
    assert.deepEqual(await page.locator('#preview details').evaluateAll(nodes=>nodes.map(node=>node.open)),[true,false]);
    assert.equal(await page.locator('#editor').inputValue(),source);
  });
}

test('audit154: disclosure state resets when source or literal HTML mode changes', async t=>{
  const page=await makePage(t);
  const source='# Agent\n\n<details><summary>First section</summary><p>Instructions</p></details>';
  await edit(page,source);
  await page.locator('#preview summary').click();
  assert.equal(await page.locator('#preview details').getAttribute('open'),'');
  await edit(page,source.replace('First','Second'));
  assert.equal(await page.locator('#preview details').getAttribute('open'),null);
  await page.locator('#preview summary').click();
  await page.locator('#literal-html').check();
  assert.equal(await page.locator('#preview details').count(),0);
  await page.locator('#literal-html').uncheck();
  assert.equal(await page.locator('#preview details').getAttribute('open'),null);
  await page.locator('#preview summary').click();
  await page.evaluate(source=>{
    const editor=document.querySelector('#editor');
    editor.value=source;
    editor.dispatchEvent(new Event('input',{bubbles:true}));
    window.dispatchEvent(new Event('beforeprint'));
  },source.replace('First','Pending'));
  assert.equal(await page.locator('#preview summary').textContent(),'Pending section');
  assert.equal(await page.locator('#preview details').getAttribute('open'),null);
});

for (const [kind,prefix] of [['heading','# '],['quote','> '],['list','- '],['task','- [ ] ']]) {
  test('audit155: '+kind+' at the beginning of a populated line preserves the instruction text', async t=>{
    const page=await makePage(t);
    for(const source of ['Keep this instruction.','First line\nKeep this instruction.\nLast line']){
      await edit(page,source);
      const position=source.indexOf('Keep');
      await page.locator('#editor').focus();
      await page.evaluate(position=>document.querySelector('#editor').setSelectionRange(position,position),position);
      await page.locator('[data-format="'+kind+'"]').click();
      assert.equal(await page.locator('#editor').inputValue(),source.slice(0,position)+prefix+source.slice(position));
      await page.locator('#editor').press('Control+z');
      assert.equal(await page.locator('#editor').inputValue(),source);
    }
    for(const source of ['', 'First line\n\nLast line']){
      await edit(page,source);
      const position=source ? 'First line\n'.length : 0;
      await page.locator('#editor').focus();
      await page.evaluate(position=>document.querySelector('#editor').setSelectionRange(position,position),position);
      await page.locator('[data-format="'+kind+'"]').click();
      assert.equal(await page.locator('#editor').inputValue(),source.slice(0,position)+prefix+'写下你的想法'+source.slice(position));
      await page.locator('#editor').press('Control+z');
      assert.equal(await page.locator('#editor').inputValue(),source);
    }
  });
}

test('audit156: code formatting keeps nested Markdown fences inside one code block', async t=>{
  const page=await makePage(t);
  for(const count of [0,1,2,3,4,6]){
    const inner='`'.repeat(count);
    const source='Agent example:\n\n'+inner+'markdown\n# Keep this as code\n'+inner+'\n\nEnd of example.';
    await edit(page,source);
    await page.locator('#editor').selectText();
    await page.locator('[data-format=code]').click();
    const fence='`'.repeat(Math.max(3,count+1));
    await page.waitForTimeout(200);
    assert.equal(await page.locator('#preview pre > code').count(),1);
    assert.equal(await page.locator('#editor').inputValue(),'\n'+fence+'text\n'+source+'\n'+fence+'\n');
    assert.equal(await page.locator('#preview pre > code').textContent(),source+'\n');
    assert.equal(await page.locator('#preview h1').count(),0);
    await page.locator('#editor').press('Control+z');
    assert.equal(await page.locator('#editor').inputValue(),source);
  }
});

test('audit157: reopening an identical document clears the previous document undo history', async t=>{
  const page=await makePage(t,{fallback:true});
  await edit(page,'# Original rules');
  await page.locator('#editor').press('End');
  await page.locator('#editor').pressSequentially(' with edited instructions');
  const text=await page.locator('#editor').inputValue();
  await page.locator('#file-input').setInputFiles({name:'identical.md',mimeType:'text/markdown',buffer:Buffer.from(text)});
  await page.waitForFunction(()=>document.querySelector('#filename').value==='identical.md');
  await page.locator('#editor').press('Control+z');
  assert.equal(await page.locator('#editor').inputValue(),text,'undo must not restore content from the previous file');
  assert.equal(await page.locator('#dirty-dot').isVisible(),false);
});
for(const [kind,tag] of [['bold','strong'],['italic','em'],['strike','del']]){
  test('audit157: '+kind+' formats a padded selection without losing whitespace or its preview',async t=>{
    const page=await makePage(t);
    for(const [selected,leading,trailing] of [
      ['  important instructions  ','  ','  '],
      ['\timportant instructions\t','\t','\t'],
      ['\nimportant instructions\n','\n','\n']
    ]){
      const source='Before'+selected+'after';
      await edit(page,source);
      await page.locator('#editor').focus();
      await page.evaluate(length=>document.querySelector('#editor').setSelectionRange(6,6+length),selected.length);
      await page.locator('[data-format="'+kind+'"]').click();
      await page.waitForTimeout(200);
      assert.equal(await page.locator('#preview '+tag).count(),1);
      assert.equal(await page.locator('#preview '+tag).textContent(),'important instructions');
      const marker={bold:'**',italic:'*',strike:'~~'}[kind];
      assert.equal(await page.locator('#editor').inputValue(),'Before'+leading+marker+'important instructions'+marker+trailing+'after');
      await page.locator('#editor').press('Control+z');
      assert.equal(await page.locator('#editor').inputValue(),source);
    }
  });
}

test('audit157: new empty documents cannot undo into a previous empty document history', async t=>{
  const page=await makePage(t);
  await edit(page,'# Old instructions');
  await page.locator('#editor').selectText();
  await page.locator('#editor').press('Backspace');
  await page.locator('#new-document').click();
  await page.waitForFunction(()=>document.querySelector('#filename').value==='未命名.md');
  await page.locator('#editor').press('Control+z');
  assert.equal(await page.locator('#editor').inputValue(),'');
  await page.locator('#editor').press('Control+Shift+z');
  assert.equal(await page.locator('#editor').inputValue(),'');
});

test('audit157: heading links retain combining marks in multilingual titles', async t=>{
  const page=await makePage(t);
  const titles=['Cafe\u0301','नियम','قواعدُ'];
  const links=titles.map((title,index)=>'[Jump '+index+'](#'+encodeURIComponent(title.toLowerCase())+')').join('\n\n');
  const source='# Start\n\n'+links+'\n\n'+titles.map(title=>'## '+title+'\n\n'+'Paragraph.\n\n'.repeat(30)).join('\n');
  await edit(page,source);
  await page.locator('#sync-scroll').click();
  for(let index=0;index<titles.length;index++){
    const link=page.locator('#preview a').nth(index);
    assert.equal(await link.getAttribute('href'),'#heading-'+(index+1));
    await link.click();
    await page.waitForTimeout(100);
    const offset=await page.locator('#preview h2').nth(index).evaluate(element=>element.getBoundingClientRect().top-document.querySelector('#preview-scroll').getBoundingClientRect().top);
    assert.ok(Math.abs(offset-18)<3,'multilingual heading must be visible at its navigation target');
  }
  assert.equal(await page.locator('#editor').inputValue(),source);
});

test('audit157: a replacement textarea keeps input, local undo, formatting and translated placeholders working',async t=>{
  const page=await makePage(t,{fallback:true});
  await edit(page,'# Previous instructions');
  await page.locator('#editor').press('End');
  await page.locator('#editor').pressSequentially(' previous edits');
  await page.locator('#file-input').setInputFiles({name:'fresh.md',mimeType:'text/markdown',buffer:Buffer.from('# Fresh')});
  await page.waitForFunction(()=>document.querySelector('#filename').value==='fresh.md');
  await page.locator('#language-select').selectOption('en');
  assert.equal(await page.locator('#editor').getAttribute('placeholder'),'Start with a # heading and write down your ideas…');
  await page.locator('#editor').press('End');
  await page.locator('#editor').pressSequentially(' new');
  for(let index=0;index<12;index++) await page.locator('#editor').press('Control+z');
  assert.equal(await page.locator('#editor').inputValue(),'# Fresh');
  for(let index=0;index<12;index++) await page.locator('#editor').press('Control+Shift+z');
  assert.equal(await page.locator('#editor').inputValue(),'# Fresh new');
  await page.locator('#editor').selectText();
  await page.locator('#editor').press('Control+b');
  assert.equal(await page.locator('#editor').inputValue(),'**# Fresh new**');
  await waitForDraft(page,'**# Fresh new**');
  await page.locator('#language-select').selectOption('zh-CN');
  assert.equal(await page.locator('#editor').getAttribute('placeholder'),'从一个 # 标题开始，写下你的想法…');
  assert.equal(await page.locator('#preview strong').textContent(),'# Fresh new');
});

test('audit157: replacing a composing document does not pause input and autosave in the next file',async t=>{
  const page=await makePage(t,{fallback:true});
  await edit(page,'# Old composition');
  await page.locator('#editor').dispatchEvent('compositionstart');
  await page.locator('#file-input').setInputFiles({name:'next.md',mimeType:'text/markdown',buffer:Buffer.from('# Next document')});
  await page.waitForFunction(()=>document.querySelector('#filename').value==='next.md');
  await edit(page,'# New committed instructions');
  assert.equal(await page.locator('#preview h1').textContent(),'New committed instructions');
  await waitForDraft(page,'# New committed instructions');
});

test('audit157: whitespace-only inline selections retain their whitespace and use a selected placeholder',async t=>{
  const page=await makePage(t);
  const selected=' \t\n ';
  for(const [kind,marker,label] of [['bold','**','重点文字'],['italic','*','斜体文字'],['strike','~~','删除文字']]){
    await edit(page,selected);
    await page.locator('#editor').selectText();
    await page.locator('[data-format="'+kind+'"]').click();
    assert.equal(await page.locator('#editor').inputValue(),selected+marker+label+marker);
    assert.equal(await page.locator('#editor').evaluate(element=>element.value.slice(element.selectionStart,element.selectionEnd)),label);
    await page.locator('#editor').press('Control+z');
    assert.equal(await page.locator('#editor').inputValue(),selected);
  }
});

async function openNativeWorkspace(page, open = true){
  await page.evaluate(()=>{
    window.__disk={'AGENTS.md':'\uFEFF# Agent A\r\n','harness.md':'# Harness B\n'};
    window.__workspaceWrites=[];
    window.__handles=Object.keys(window.__disk).map(name=>{
      const handle={kind:'file',name,
        isSameEntry:async other=>other===handle,
        getFile:async()=>new File([window.__disk[name]],name,{type:'text/markdown'}),
        createWritable:async()=>{
          let pending;
          return {
            write:async text=>{
              pending=text;window.__workspaceWrites.push({name,text});
              if(window.__workspaceHold) await new Promise(resolve=>{window.__workspaceRelease=resolve;});
            },
            close:async()=>{window.__disk[name]=pending;},
            abort:async()=>{}
          };
        }
      };
      return handle;
    });
    window.showOpenFilePicker=async options=>{window.__openOptions=options;return window.__nextOpen||window.__handles;};
  });
  if(open){
    await page.locator('#open-document').click();
    await page.waitForFunction(()=>!document.querySelector('#open-document').disabled);
  }
}

test('workspace: a multi-file selection keeps independent source, format, cursor and undo histories',async t=>{
  const page=await makePage(t,{fallback:true});
  await page.locator('#file-input').setInputFiles([
    {name:'AGENTS.md',mimeType:'text/markdown',buffer:Buffer.from('\uFEFF# Agent A\r\n')},
    {name:'harness.md',mimeType:'text/markdown',buffer:Buffer.from('# Harness B\n')}
  ]);
  await page.waitForFunction(()=>document.querySelector('#filename').value==='harness.md');
  assert.equal(await page.getByRole('tab').count(),3);
  await page.locator('#editor').press('End');
  await page.locator('#editor').pressSequentially(' edited B');
  const b=await page.locator('#editor').inputValue();
  const bSelection=await page.locator('#editor').evaluate(element=>element.selectionStart);
  await page.getByRole('tab',{name:'AGENTS.md',exact:true}).click();
  assert.equal(await page.locator('#editor').inputValue(),'# Agent A\n');
  assert.match(await page.locator('#file-format').textContent(),/UTF-8 BOM.*CRLF/);
  await page.locator('#editor').press('End');
  await page.locator('#editor').pressSequentially(' edited A');
  const saved=await downloadText(page,'#save-document');
  assert.equal(saved.name,'AGENTS.md');
  assert.equal(saved.text,'\uFEFF# Agent A edited A\r\n');
  await page.getByRole('tab',{name:'harness.md',exact:true}).click();
  assert.equal(await page.locator('#editor').inputValue(),b);
  assert.equal(await page.locator('#editor').evaluate(element=>element.selectionStart),bSelection);
  for(let i=0;i<12;i++) await page.locator('#editor').press('Control+z');
  assert.equal(await page.locator('#editor').inputValue(),'# Harness B\n');
  await page.getByRole('tab',{name:'AGENTS.md',exact:true}).click();
  assert.equal(await page.locator('#editor').inputValue(),'# Agent A edited A\n');
});

test('workspace: native multi-open saves each original file and reselects existing handles without losing edits',async t=>{
  const page=await makePage(t,{nativeMock:true});
  await openNativeWorkspace(page);
  assert.equal(await page.evaluate(()=>window.__openOptions.multiple),true);
  await edit(page,'# Changed B');
  await page.locator('#save-document').click();
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  await page.getByRole('tab',{name:'AGENTS.md',exact:true}).click();
  await edit(page,'# Changed A');
  await page.locator('#editor').press('Control+s');
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  assert.deepEqual(await page.evaluate(()=>window.__disk),{'AGENTS.md':'\uFEFF# Changed A','harness.md':'# Changed B'});
  assert.equal(await page.evaluate(()=>window.__savePickers),0);
  await edit(page,'# Unsaved A');
  await page.evaluate(()=>{window.__nextOpen=[window.__handles[0]];});
  await page.locator('#open-document').click();
  await page.waitForFunction(()=>!document.querySelector('#open-document').disabled);
  assert.equal(await page.getByRole('tab').count(),3);
  assert.equal(await page.locator('#editor').inputValue(),'# Unsaved A');
  assert.equal(await page.locator('#dirty-dot').isVisible(),true);
});

test('workspace: drafts recover all tabs, their formats and the active document without file handles',async t=>{
  const page=await makePage(t,{nativeMock:true});
  await openNativeWorkspace(page);
  await edit(page,'# Draft B');
  await page.getByRole('tab',{name:'AGENTS.md',exact:true}).click();
  await edit(page,'# Draft A');
  await waitForDraft(page,'# Draft A');
  const draft=await readDraft(page);
  assert.equal(draft.version,2);
  assert.equal(draft.documents.length,3);
  assert.equal(draft.activeIndex,1);
  assert.equal(draft.documents[2].text,'# Draft B');
  await page.reload();
  assert.equal(await page.getByRole('tab').count(),3);
  assert.equal(await page.locator('#filename').inputValue(),'AGENTS.md');
  assert.equal(await page.locator('#editor').inputValue(),'# Draft A');
  assert.match(await page.locator('#file-format').textContent(),/UTF-8 BOM.*CRLF/);
  await page.getByRole('tab',{name:'harness.md',exact:true}).click();
  assert.equal(await page.locator('#editor').inputValue(),'# Draft B');
  await page.locator('#save-document').click();
  await page.waitForFunction(()=>window.__savePickers===1);
});

test('workspace: closing an inactive dirty tab can cancel or discard without replacing other tabs',async t=>{
  const page=await makePage(t,{fallback:true});
  await page.locator('#file-input').setInputFiles({name:'keep.md',mimeType:'text/markdown',buffer:Buffer.from('# Keep')});
  await page.waitForFunction(()=>document.querySelector('#filename').value==='keep.md');
  await edit(page,'# Changed keep');
  await page.getByRole('tab',{name:'README.md',exact:true}).click();
  const original=await page.locator('#editor').inputValue();
  const close=()=>page.getByRole('tab',{name:'keep.md',exact:true}).locator('..').locator('.tab-close').click();
  await close();
  assert.match(await page.locator('#unsaved-title').textContent(),/keep.md/);
  await page.locator('[data-choice=cancel]').click();
  await page.waitForFunction(()=>!document.querySelector('#new-document').disabled);
  assert.equal(await page.locator('#editor').inputValue(),original);
  assert.equal(await page.getByRole('tab').count(),2);
  await close();
  await page.locator('[data-choice=discard]').click();
  await page.waitForFunction(()=>!document.querySelector('#new-document').disabled);
  assert.equal(await page.locator('#editor').inputValue(),original);
  assert.equal(await page.getByRole('tab').count(),1);
  await page.locator('.document-tab.active .tab-close').click();
  await page.waitForFunction(()=>document.querySelector('#filename').value==='未命名.md');
  assert.equal(await page.locator('#editor').inputValue(),'');
  assert.equal(await page.getByRole('tab').count(),1);
});

test('workspace: a pending native write locks tab switching and retains newer edits in its owner',async t=>{
  const page=await makePage(t,{nativeMock:true});
  await openNativeWorkspace(page);
  await edit(page,'# Snapshot B');
  await page.evaluate(()=>{window.__workspaceHold=true;});
  await page.locator('#save-document').click();
  await page.waitForFunction(()=>typeof window.__workspaceRelease==='function');
  assert.equal(await page.getByRole('tab',{name:'AGENTS.md',exact:true}).isDisabled(),true);
  await page.getByRole('tab',{name:'AGENTS.md',exact:true}).dispatchEvent('click');
  assert.equal(await page.locator('#filename').inputValue(),'harness.md');
  await edit(page,'# Newer B');
  await page.evaluate(()=>{window.__workspaceHold=false;window.__workspaceRelease();});
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  assert.equal(await page.locator('#dirty-dot').isVisible(),true);
  assert.equal(await page.evaluate(()=>window.__disk['harness.md']),'# Snapshot B');
  await page.getByRole('tab',{name:'AGENTS.md',exact:true}).click();
  const warned=await page.evaluate(()=>{
    const event=new Event('beforeunload',{cancelable:true});
    window.dispatchEvent(event);return event.defaultPrevented;
  });
  assert.equal(warned,true,'inactive unsaved content must protect page exit');
});

test('workspace: Save As cannot overwrite a file already owned by another tab',async t=>{
  const page=await makePage(t,{nativeMock:true});
  await openNativeWorkspace(page);
  await edit(page,'# Protect this B');
  await page.evaluate(()=>{window.showSaveFilePicker=async()=>window.__handles[0];});
  await page.locator('#editor').press('Control+Shift+s');
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  assert.equal(await page.evaluate(()=>window.__workspaceWrites.length),0);
  assert.equal(await page.locator('#editor').inputValue(),'# Protect this B');
  assert.equal(await page.locator('#dirty-dot').isVisible(),true);
  assert.match(await page.locator('#toast').textContent(),/其他标签页/);
});

test('layout: dragging, keyboard resizing, reset and sidebar collapse persist across reload',async t=>{
  const page=await makePage(t);
  const panels=await page.locator('#panels').boundingBox();
  const divider=await page.locator('#panel-resizer').boundingBox();
  await page.mouse.move(divider.x+divider.width/2,divider.y+80);
  await page.mouse.down();
  await page.mouse.move(panels.x+panels.width*.65,divider.y+80,{steps:8});
  await page.mouse.up();
  const share=await page.locator('.editor-panel').evaluate(element=>element.getBoundingClientRect().width/document.querySelector('#panels').getBoundingClientRect().width);
  assert.ok(Math.abs(share-.65)<.015);
  assert.equal(await page.locator('body').evaluate(element=>element.classList.contains('resizing-panels')),false);
  await page.locator('#panel-resizer').dblclick();
  assert.equal(await page.locator('#panel-resizer').getAttribute('aria-valuenow'),'50');
  await page.locator('#panel-resizer').focus();
  await page.locator('#panel-resizer').press('ArrowRight');
  assert.equal(await page.locator('#panel-resizer').getAttribute('aria-valuenow'),'52');
  await page.locator('#sidebar-toggle').click();
  assert.equal(await page.locator('#sidebar').isVisible(),false);
  assert.equal(await page.locator('#sidebar-toggle').getAttribute('aria-expanded'),'false');
  await page.reload();
  assert.equal(await page.locator('#sidebar').isVisible(),false);
  assert.equal(await page.locator('#panel-resizer').getAttribute('aria-valuenow'),'52');
  await page.locator('#sidebar-toggle').click();
  assert.equal(await page.locator('#sidebar').isVisible(),true);
  await page.locator('[data-view=edit][aria-pressed]').click();
  assert.equal(await page.locator('#panel-resizer').isVisible(),false);
  await page.locator('[data-view=split][aria-pressed]').click();
  assert.equal(await page.locator('#panel-resizer').getAttribute('aria-valuenow'),'52');
});

test('layout: mobile sidebar opens as a drawer and closes by Escape or heading navigation',async t=>{
  const page=await makePage(t,{viewport:{width:390,height:844}});
  assert.equal(await page.locator('#sidebar').isVisible(),false);
  assert.equal(await page.locator('#sidebar-toggle').getAttribute('aria-expanded'),'false');
  assert.equal(await page.locator('#panel-resizer').isVisible(),false);
  await page.locator('#sidebar-toggle').click();
  assert.equal(await page.locator('#sidebar').isVisible(),true);
  assert.equal(await page.locator('.workspace').evaluate(element=>element.inert),true);
  await page.locator('#sidebar-close').press('Escape');
  assert.equal(await page.locator('#sidebar').isVisible(),false);
  assert.equal(await page.locator('.workspace').evaluate(element=>element.inert),false);
  await page.locator('#sidebar-toggle').click();
  await page.locator('#outline a').first().click();
  assert.equal(await page.locator('#sidebar').isVisible(),false);
  assert.equal(await page.locator('#preview h1').isVisible(),true);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
});

test('workspace: a multi-file drop captures every writable handle synchronously',async t=>{
  const page=await makePage(t,{nativeMock:true});
  await openNativeWorkspace(page,false);
  await page.evaluate(()=>{
    const prototype=DataTransferItem.prototype;
    const original=Object.getOwnPropertyDescriptor(prototype,'getAsFileSystemHandle');
    window.__handleCaptures=0;
    Object.defineProperty(prototype,'getAsFileSystemHandle',{configurable:true,value:function(){
      window.__handleCaptures++;
      return Promise.resolve(window.__handles.find(handle=>handle.name===this.getAsFile().name));
    }});
    const data=new DataTransfer();
    for(const handle of window.__handles) data.items.add(new File([window.__disk[handle.name]],handle.name));
    document.dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:data}));
    if(original) Object.defineProperty(prototype,'getAsFileSystemHandle',original);
    else delete prototype.getAsFileSystemHandle;
    window.showOpenFilePicker=undefined;window.showSaveFilePicker=undefined;
  });
  await page.waitForFunction(()=>document.querySelector('#filename').value==='harness.md');
  assert.equal(await page.evaluate(()=>window.__handleCaptures),2);
  await edit(page,'# Drop B');
  await page.locator('#editor').press('Control+s');
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  await page.getByRole('tab',{name:'AGENTS.md',exact:true}).click();
  await edit(page,'# Drop A');
  await page.locator('#editor').press('Control+s');
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  assert.deepEqual(await page.evaluate(()=>window.__disk),{'AGENTS.md':'\uFEFF# Drop A','harness.md':'# Drop B'});
});

test('workspace: interleaved edits keep redo, modes and folded preview state independent',async t=>{
  const page=await makePage(t,{fallback:true});
  await page.locator('#file-input').setInputFiles([
    {name:'a.md',mimeType:'text/markdown',buffer:Buffer.from('# A\n\n<details><summary>Details A</summary><p>Instructions</p></details>')},
    {name:'b.md',mimeType:'text/markdown',buffer:Buffer.from('# B')}
  ]);
  await page.waitForFunction(()=>document.querySelector('#filename').value==='b.md');
  await page.locator('#editor').press('End');await page.locator('#editor').pressSequentially(' B edit');
  await page.getByRole('tab',{name:'a.md',exact:true}).click();
  await page.locator('#preview summary').click();
  await page.locator('#editor').press('Home');await page.locator('#editor').pressSequentially('A edit ');
  await page.waitForTimeout(200);
  await page.locator('#preview summary').click();
  const a=await page.locator('#editor').inputValue();
  await page.getByRole('tab',{name:'b.md',exact:true}).click();
  await page.locator('#editor').press('Control+z');
  assert.equal(await page.locator('#editor').inputValue(),'# B');
  await page.getByRole('tab',{name:'a.md',exact:true}).click();
  assert.equal(await page.locator('#editor').inputValue(),a);
  assert.equal(await page.locator('#preview details').getAttribute('open'),'');
  await page.locator('#literal-html').check();
  await page.getByRole('tab',{name:'b.md',exact:true}).click();
  assert.equal(await page.locator('#literal-html').isChecked(),false);
  await page.locator('#redo-edit').click();
  assert.equal(await page.locator('#editor').inputValue(),'# B B edit');
  await page.getByRole('tab',{name:'a.md',exact:true}).click();
  assert.equal(await page.locator('#literal-html').isChecked(),true);
  assert.equal(await page.locator('#editor').inputValue(),a);
});

test('layout: English controls and a crowded tab bar fit narrow screens',async t=>{
  const page=await makePage(t,{fallback:true,viewport:{width:390,height:844}});
  await page.locator('#language-select').selectOption('en');
  await page.locator('#file-input').setInputFiles(Array.from({length:7},(_,index)=>({
    name:'agent-instructions-'+index+'.md',mimeType:'text/markdown',buffer:Buffer.from('# Agent '+index)
  })));
  await page.waitForFunction(()=>document.querySelector('#filename').value==='agent-instructions-6.md');
  assert.equal(await page.getByRole('tab').count(),8);
  assert.equal(await page.locator('#sidebar-toggle').getAttribute('title'),'Expand sidebar');
  await page.getByRole('tab',{name:'agent-instructions-6.md',exact:true}).focus();
  await page.getByRole('tab',{name:'agent-instructions-6.md',exact:true}).press('ArrowLeft');
  assert.equal(await page.locator('#filename').inputValue(),'agent-instructions-5.md');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:path.join(root,'test-results/multiple-documents-mobile.png')});
});

test('workspace: bulk open automatically reveals the selected tab',async t=>{
  const page=await makePage(t,{fallback:true,viewport:{width:390,height:844}});
  await page.locator('#file-input').setInputFiles(Array.from({length:7},(_,index)=>({
    name:'long-agent-instructions-'+index+'.md',mimeType:'text/markdown',buffer:Buffer.from('# Agent '+index)
  })));
  await page.waitForFunction(()=>document.querySelector('#filename').value==='long-agent-instructions-6.md');
  const bounds=await page.evaluate(()=>{
    const list=document.querySelector('#document-tabs').getBoundingClientRect();
    const active=document.querySelector('.document-tab.active').getBoundingClientRect();
    return {left:active.left,right:active.right,listLeft:list.left,listRight:list.right};
  });
  assert.ok(bounds.left>=bounds.listLeft-1 && bounds.right<=bounds.listRight+1,JSON.stringify(bounds));
});

test('layout: every formatting button remains visible in a narrow toolbar',async t=>{
  const page=await makePage(t,{viewport:{width:390,height:844}});
  const hidden=await page.locator('.format-actions button').evaluateAll(buttons=>buttons.filter(button=>{
    const box=button.getBoundingClientRect();
    return box.left<0 || box.right>innerWidth;
  }).map(button=>button.getAttribute('aria-label')));
  assert.deepEqual(hidden,[]);
});

test('audit161: switching tabs commits pending composition into the original document undo history',async t=>{
  const page=await makePage(t,{fallback:true});
  await edit(page,'# Before');
  await page.locator('#editor').dispatchEvent('compositionstart');
  await page.evaluate(()=>{
    const input=document.querySelector('#editor');
    input.value='# Before中文';input.setSelectionRange(input.value.length,input.value.length);
    input.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true,inputType:'insertCompositionText'}));
  });
  await page.locator('#new-document').click();
  assert.equal(await page.locator('#editor').inputValue(),'');
  await page.getByRole('tab',{name:'README.md',exact:true}).click();
  assert.equal(await page.locator('#editor').inputValue(),'# Before中文');
  await page.locator('#editor').press('Control+z');
  assert.equal(await page.locator('#editor').inputValue(),'# Before');
  await page.locator('#editor').press('Control+Shift+z');
  assert.equal(await page.locator('#editor').inputValue(),'# Before中文');
});

test('audit161: late composition events from an inactive tab cannot commit the active tab preedit',async t=>{
  const page=await makePage(t,{fallback:true});
  await page.locator('#file-input').setInputFiles({name:'a.md',mimeType:'text/markdown',buffer:Buffer.from('# A')});
  await page.waitForFunction(()=>document.querySelector('#filename').value==='a.md');
  await page.evaluate(()=>{window.__oldEditor=document.querySelector('#editor');});
  await page.locator('#new-document').click();
  await page.waitForFunction(()=>document.querySelector('#filename').value==='未命名.md');
  await page.locator('#editor').dispatchEvent('compositionstart');
  await page.evaluate(()=>{
    const input=document.querySelector('#editor');
    input.value='New中文';input.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true,inputType:'insertCompositionText'}));
    window.__oldEditor.value='# A final';
    window.__oldEditor.dispatchEvent(new CompositionEvent('compositionend'));
  });
  await page.waitForTimeout(950);
  assert.equal((await readDraft(page)).text,'','unfinished composition must not be backed up as committed text');
  assert.equal(await page.locator('#preview .empty-preview').count(),1);
  await page.locator('#editor').dispatchEvent('compositionend');
  await waitForDraft(page,'New中文');
  await page.getByRole('tab',{name:'a.md',exact:true}).click();
  assert.equal(await page.locator('#editor').inputValue(),'# A final');
  await page.locator('#editor').press('Control+z');
  assert.equal(await page.locator('#editor').inputValue(),'# A');
});

test('audit161: save-before-close retains composition committed while the write was pending',async t=>{
  const page=await makePage(t,{nativeMock:true});
  await page.locator('#open-document').click();
  await page.waitForFunction(()=>document.querySelector('#filename').value==='local.md');
  await edit(page,'# Save this snapshot');
  await page.evaluate(()=>{window.__holdWrite=true;});
  await page.locator('.document-tab.active .tab-close').click();
  await page.locator('[data-choice=save]').click();
  await page.waitForFunction(()=>typeof window.__releaseWrite==='function');
  await page.locator('#editor').focus();
  await page.locator('#editor').dispatchEvent('compositionstart');
  await page.evaluate(()=>{
    const input=document.querySelector('#editor');
    input.addEventListener('blur',()=>{
      input.value='# Late committed 中文';
      input.dispatchEvent(new CompositionEvent('compositionend'));
    },{once:true});
    window.__holdWrite=false;window.__releaseWrite();
  });
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  assert.equal(await page.locator('#filename').inputValue(),'local.md');
  assert.equal(await page.locator('#editor').inputValue(),'# Late committed 中文');
  assert.equal(await page.locator('#dirty-dot').isVisible(),true);
  assert.equal(await page.evaluate(()=>window.__mockText),'# Save this snapshot');
  await waitForDraft(page,'# Late committed 中文');
});

test('audit161: late events from a closed tab do not recreate cleared drafts or change the active file',async t=>{
  const page=await makePage(t,{fallback:true});
  await page.locator('#file-input').setInputFiles({name:'closed.md',mimeType:'text/markdown',buffer:Buffer.from('# Closed')});
  await page.waitForFunction(()=>document.querySelector('#filename').value==='closed.md');
  await page.evaluate(()=>{window.__closedEditor=document.querySelector('#editor');});
  await page.locator('.document-tab.active .tab-close').click();
  await page.waitForFunction(()=>!document.querySelector('#new-document').disabled);
  const current=await page.locator('#editor').inputValue();
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('#clear-draft').click();
  await page.evaluate(()=>{
    window.__closedEditor.value='# Stale completion';
    window.__closedEditor.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertCompositionText'}));
    window.__closedEditor.dispatchEvent(new CompositionEvent('compositionend'));
    window.__closedEditor.dispatchEvent(new Event('scroll'));
  });
  await page.waitForTimeout(900);
  assert.equal(await readDraft(page),null);
  assert.equal(await page.locator('#editor').inputValue(),current);
  assert.equal(await page.getByRole('tab').count(),1);
  assert.equal(await page.locator('#dirty-dot').isVisible(),false);
});

test('audit161: a damaged inactive draft does not partially replace the workspace or overwrite its backup',async t=>{
  const page=await makePage(t,{fallback:true});
  const original=await page.locator('#editor').inputValue();
  const raw=await page.evaluate(()=>{
    const data={version:2,updatedAt:Date.now(),activeIndex:0,documents:[
      {text:'# Active draft',filename:'active.md',fileSaved:false},
      {text:42,filename:'damaged.md',fileSaved:false}
    ]};
    const raw=JSON.stringify(data);
    localStorage.setItem('inkpad:draft:v1:'+location.pathname,raw);
    return raw;
  });
  await page.reload();
  assert.equal(await page.locator('#editor').inputValue(),original);
  assert.equal(await page.getByRole('tab').count(),1);
  assert.match(await page.locator('#editor-hint').textContent(),/草稿无法恢复/);
  assert.equal(await page.evaluate(()=>localStorage.getItem('inkpad:draft:v1:'+location.pathname)),raw);
  await page.locator('#literal-html').check();
  await page.locator('#literal-html').uncheck();
  await page.waitForTimeout(950);
  assert.equal(await page.evaluate(raw=>localStorage.getItem('inkpad:draft:v1:'+location.pathname)===raw,raw),true,'view-only actions must keep the damaged backup intact');
});

test('audit162: undo after saving restores the saved text instead of undoing earlier typing',async t=>{
  for(const held of [false,true]){
    const page=await makePage(t,{nativeMock:true});
    await page.evaluate(()=>{window.__mockText='';window.__mockName='agent.md';Date.now=()=>1700000000000;});
    await page.locator('#open-document').click();
    await page.waitForFunction(()=>document.querySelector('#filename').value==='agent.md');
    await page.locator('#editor').pressSequentially('ab');
    await page.evaluate(held=>{window.__holdWrite=held;},held);
    await page.locator('#save-document').click();
    if(held) await page.waitForFunction(()=>typeof window.__releaseWrite==='function');
    else await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
    await page.locator('#editor').pressSequentially('cd');
    if(held) await page.evaluate(()=>{window.__holdWrite=false;window.__releaseWrite();});
    await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
    assert.equal(await page.locator('#editor').inputValue(),'abcd');
    await page.locator('#editor').press('Control+z');
    assert.equal(await page.locator('#editor').inputValue(),'ab');
    assert.equal(await page.locator('#dirty-dot').isVisible(),false);
    assert.equal(await page.evaluate(()=>window.__mockText),'ab');
  }
});

test('audit162: typing repeated characters after moving the caret creates a separate undo step',async t=>{
  const page=await makePage(t,{fallback:true});
  await page.locator('#file-input').setInputFiles({name:'repeat.md',mimeType:'text/markdown',buffer:Buffer.from('a')});
  await page.waitForFunction(()=>document.querySelector('#filename').value==='repeat.md');
  await page.evaluate(()=>{Date.now=()=>1700000000000;});
  await page.locator('#editor').pressSequentially('a');
  await page.evaluate(()=>document.querySelector('#editor').setSelectionRange(0,0));
  await page.locator('#editor').pressSequentially('a');
  assert.equal(await page.locator('#editor').inputValue(),'aaa');
  await page.locator('#editor').press('Control+z');
  assert.equal(await page.locator('#editor').inputValue(),'aa');
  await page.locator('#editor').press('Control+z');
  assert.equal(await page.locator('#editor').inputValue(),'a');
});

test('audit162: a no-op replacement does not change an older edit redo selection',async t=>{
  const page=await makePage(t,{fallback:true});
  await page.locator('#file-input').setInputFiles({name:'noop.md',mimeType:'text/markdown',buffer:Buffer.from('')});
  await page.waitForFunction(()=>document.querySelector('#filename').value==='noop.md');
  await page.locator('#editor').pressSequentially('abc');
  await page.locator('#find-toggle').click();
  await page.locator('#find-query').fill('a');
  await page.locator('#replace-query').fill('a');
  await page.locator('#replace-all').click();
  assert.equal(await page.locator('#editor').inputValue(),'abc');
  await page.locator('#editor').press('Control+z');
  assert.equal(await page.locator('#editor').inputValue(),'');
  await page.locator('#editor').press('Control+Shift+z');
  assert.equal(await page.locator('#editor').inputValue(),'abc');
  assert.equal(await page.locator('#editor').evaluate(element=>element.selectionStart),3);
  assert.equal(await page.locator('#editor').evaluate(element=>element.selectionEnd),3);
});

test('audit162: moving away and back to the same caret position separates subsequent typing',async t=>{
  const page=await makePage(t,{fallback:true});
  await page.locator('#file-input').setInputFiles({name:'move.md',mimeType:'text/markdown',buffer:Buffer.from('ab')});
  await page.waitForFunction(()=>document.querySelector('#filename').value==='move.md');
  await page.evaluate(()=>{Date.now=()=>1700000000000;});
  await page.locator('#editor').press('End');
  await page.locator('#editor').pressSequentially('c');
  await page.locator('#editor').press('ArrowLeft');
  await page.locator('#editor').press('ArrowRight');
  await page.locator('#editor').pressSequentially('d');
  await page.locator('#editor').press('Control+z');
  assert.equal(await page.locator('#editor').inputValue(),'abc');
  await page.locator('#editor').press('Control+z');
  assert.equal(await page.locator('#editor').inputValue(),'ab');
});

test('audit162: undoing line formats restores the original selected word and selection direction',async t=>{
  const page=await makePage(t,{fallback:true});
  const source='Keep these rules unchanged';
  const start=source.indexOf('rules'),end=start+'rules'.length;
  for(const kind of ['heading','quote','list','task']){
    await edit(page,source);
    await page.locator('#editor').focus();
    await page.evaluate(({start,end})=>document.querySelector('#editor').setSelectionRange(start,end,'backward'),{start,end});
    await page.locator('[data-format="'+kind+'"]').click();
    const formatted=await page.locator('#editor').inputValue();
    const after=await page.locator('#editor').evaluate(element=>[element.selectionStart,element.selectionEnd,element.selectionDirection]);
    await page.locator('#editor').press('Control+z');
    assert.equal(await page.locator('#editor').inputValue(),source);
    assert.deepEqual(await page.locator('#editor').evaluate(element=>[element.selectionStart,element.selectionEnd,element.selectionDirection]),[start,end,'backward']);
    await page.locator('#editor').press('Control+Shift+z');
    assert.equal(await page.locator('#editor').inputValue(),formatted);
    assert.deepEqual(await page.locator('#editor').evaluate(element=>[element.selectionStart,element.selectionEnd,element.selectionDirection]),after);
  }
});

test('audit162: undoing Shift Tab restores a collapsed caret rather than selecting the whole line',async t=>{
  const page=await makePage(t,{fallback:true});
  await edit(page,'  rule');
  await page.locator('#editor').focus();
  await page.evaluate(()=>document.querySelector('#editor').setSelectionRange(4,4));
  await page.locator('#editor').press('Shift+Tab');
  assert.equal(await page.locator('#editor').inputValue(),'rule');
  await page.locator('#editor').press('Control+z');
  assert.equal(await page.locator('#editor').inputValue(),'  rule');
  assert.deepEqual(await page.locator('#editor').evaluate(element=>[element.selectionStart,element.selectionEnd]),[4,4]);
});

test('audit162: undoing Replace All restores the original match selection',async t=>{
  const page=await makePage(t,{fallback:true});
  await edit(page,'rule one rule two');
  await page.locator('#editor').focus();
  await page.evaluate(()=>document.querySelector('#editor').setSelectionRange(0,4,'backward'));
  await page.locator('#find-toggle').click();
  await page.locator('#replace-query').fill('instruction');
  await page.locator('#replace-all').click();
  assert.equal(await page.locator('#editor').inputValue(),'instruction one instruction two');
  await page.locator('#editor').press('Control+z');
  assert.equal(await page.locator('#editor').inputValue(),'rule one rule two');
  assert.deepEqual(await page.locator('#editor').evaluate(element=>[element.selectionStart,element.selectionEnd,element.selectionDirection]),[0,4,'backward']);
});

test('audit162: mixed Unicode edits, undo, redo and tab switches agree with an independent text history',async t=>{
  const page=await makePage(t,{fallback:true});
  const a='A\n中文😀\nend',b='B\nβeta\n終';
  await page.locator('#file-input').setInputFiles([
    {name:'random-a.md',mimeType:'text/markdown',buffer:Buffer.from(a)},
    {name:'random-b.md',mimeType:'text/markdown',buffer:Buffer.from(b)}
  ]);
  await page.waitForFunction(()=>document.querySelector('#filename').value==='random-b.md');
  const expected=await page.evaluate(({a,b})=>{
    const states={'random-a.md':{text:a,undo:[],redo:[]},'random-b.md':{text:b,undo:[],redo:[]}};
    let active='random-b.md',seed=0x4d41524b;
    const next=limit=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%limit;};
    for(let step=0;step<180;step++){
      const action=next(10),input=document.querySelector('#editor'),state=states[active];
      if(action<2){
        active=next(2)?'random-a.md':'random-b.md';
        [...document.querySelectorAll('[role=tab]')].find(tab=>tab.querySelector('.tab-name').textContent===active).click();
      }else if(action===2){
        if(state.undo.length){state.redo.push(state.text);state.text=state.undo.pop();document.querySelector('#undo-edit').click();}
      }else if(action===3){
        if(state.redo.length){state.undo.push(state.text);state.text=state.redo.pop();document.querySelector('#redo-edit').click();}
      }else{
        const offsets=[0];for(const character of state.text) offsets.push(offsets.at(-1)+character.length);
        const one=next(offsets.length),two=next(offsets.length);
        const start=offsets[Math.min(one,two)],end=offsets[Math.max(one,two)];
        const insertion=['A','中','😀','\n','value',''][next(6)];
        const text=state.text.slice(0,start)+insertion+state.text.slice(end);
        input.setSelectionRange(start,end,next(2)?'forward':'backward');
        input.dispatchEvent(new InputEvent('beforeinput',{bubbles:true,cancelable:true,inputType:'insertFromPaste'}));
        input.setRangeText(insertion,start,end,'end');
        input.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertFromPaste'}));
        if(text!==state.text){state.undo.push(state.text);state.redo=[];state.text=text;}
      }
      if(document.querySelector('#editor').value!==states[active].text) throw new Error('Text history differs at step '+step);
    }
    return {active,texts:Object.fromEntries(Object.entries(states).map(([name,state])=>[name,state.text]))};
  },{a,b});
  await page.waitForFunction(expected=>{
    const draft=JSON.parse(localStorage.getItem('inkpad:draft:v1:'+location.pathname));
    return draft?.filename===expected.active && Object.entries(expected.texts).every(([name,text])=>draft.documents.find(doc=>doc.filename===name)?.text===text);
  },expected);
  await page.reload();
  assert.equal(await page.locator('#filename').inputValue(),expected.active);
  for(const [name,text] of Object.entries(expected.texts)){
    await page.getByRole('tab',{name,exact:true}).click();
    assert.equal(await page.locator('#editor').inputValue(),text);
  }
});

test('audit162: canceling close returns focus to a usable control for continued editing',async t=>{
  for(const scenario of ['split','preview','save-abort']){
    const page=await makePage(t,{nativeMock:true});
    await edit(page,'# Keep editing');
    await page.locator('#editor').press('End');
    if(scenario==='preview') await page.locator('[data-view=preview][aria-pressed]').click();
    if(scenario==='save-abort') await page.evaluate(()=>{
      window.showSaveFilePicker=async()=>{throw new DOMException('canceled','AbortError');};
    });
    await page.locator('.document-tab.active .tab-close').click();
    await page.locator(scenario==='save-abort'?'[data-choice=save]':'[data-choice=cancel]').click();
    await page.waitForFunction(()=>!document.querySelector('#new-document').disabled);
    if(scenario==='preview'){
      assert.equal(await page.locator('#panels').getAttribute('data-view'),'preview');
      assert.equal(await page.locator('#find-toggle').evaluate(element=>document.activeElement===element),true);
      assert.equal(await page.locator('#editor').inputValue(),'# Keep editing');
    }else{
      assert.equal(await page.locator('#editor').evaluate(element=>document.activeElement===element),true);
      await page.keyboard.type(' continued');
      assert.equal(await page.locator('#editor').inputValue(),'# Keep editing continued');
    }
  }
});

test('audit162: navigating tabs and preview options after clearing a draft does not recreate it',async t=>{
  const page=await makePage(t,{fallback:true});
  await page.locator('#file-input').setInputFiles([
    {name:'a.md',mimeType:'text/markdown',buffer:Buffer.from('# A')},
    {name:'b.md',mimeType:'text/markdown',buffer:Buffer.from('# B')}
  ]);
  await page.waitForFunction(()=>document.querySelector('#filename').value==='b.md');
  await edit(page,'# Changed B');
  await waitForDraft(page,'# Changed B');
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('#clear-draft').click();
  await page.getByRole('tab',{name:'a.md',exact:true}).click();
  await page.getByRole('tab',{name:'b.md',exact:true}).click();
  await page.locator('#literal-html').check();
  await page.locator('#literal-html').uncheck();
  await page.locator('#find-toggle').click();
  await page.locator('#find-query').fill('B');
  await page.locator('#replace-query').fill('B');
  await page.locator('#replace-all').click();
  await page.locator('#find-close').click();
  await page.locator('.document-tab.active .tab-close').click();
  await page.locator('[data-choice=cancel]').click();
  await page.waitForFunction(()=>!document.querySelector('#new-document').disabled);
  await page.waitForTimeout(950);
  assert.equal(await readDraft(page),null);
  assert.equal(await page.locator('#editor').inputValue(),'# Changed B');
  await page.locator('#editor').press('End');
  await page.locator('#editor').pressSequentially('!');
  await waitForDraft(page,'# Changed B!');
  const draft=await readDraft(page);
  assert.equal(draft.documents.find(doc=>doc.filename==='a.md').text,'# A');
});

test('compact file and utility bars gain editing height and keep controls usable in both languages', async t => {
  const page=await makePage(t);
  const ids=['sidebar-toggle','filename','save-document','add-document','language-select','theme-toggle','help-button','export-html','find-toggle'];
  for (const width of [320,390,520,780,781,1100,1440,1920]) {
    await page.setViewportSize({width,height:980});
    for (const language of ['zh-CN','en']) {
      await page.locator('#language-select').selectOption(language);
      const layout=await page.evaluate(ids=>{
        const rect=id=>{const r=document.getElementById(id).getBoundingClientRect();return {id,x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom};};
        return {width:innerWidth,overflow:document.documentElement.scrollWidth>innerWidth,
          panels:rect('panels'),controls:ids.map(rect),
          formats:[...document.querySelectorAll('.format-actions button,.view-switch button,.mobile-file-actions button')].filter(e=>e.getClientRects().length).map(e=>{
            const r=e.getBoundingClientRect();return {id:e.id||e.dataset.format||e.dataset.view,x:r.x,right:r.right,y:r.y,bottom:r.bottom};
          })};
      },ids);
      assert.equal(layout.overflow,false,JSON.stringify({width,language,layout}));
      for (const control of [...layout.controls,...layout.formats]) {
        assert.ok(control.x>=0 && control.right<=width+1 && control.y>=0 && control.bottom<=layout.panels.y+1,JSON.stringify({width,language,control}));
      }
      const controls=layout.controls;
      for(let i=0;i<controls.length;i++) for(let j=i+1;j<controls.length;j++) {
        const a=controls[i],b=controls[j];
        assert.ok(a.right<=b.x+1 || b.right<=a.x+1 || a.bottom<=b.y+1 || b.bottom<=a.y+1,JSON.stringify({width,language,a,b}));
      }
      if (width===1440 && language==='zh-CN') {
        assert.ok(layout.panels.height>840,JSON.stringify(layout));
        assert.ok(layout.panels.y<110,JSON.stringify(layout));
        await page.screenshot({path:path.join(root,'test-results/compact-toolbar-desktop.png')});
      }
      if (width===390 && language==='zh-CN') {
        assert.ok(layout.panels.height>705,JSON.stringify(layout));
        await page.screenshot({path:path.join(root,'test-results/compact-toolbar-mobile.png')});
      }
    }
  }
  await page.setViewportSize({width:1440,height:980});
  await page.locator('#sidebar-toggle').click();
  assert.equal(await page.locator('.sidebar').isVisible(),false);
  await page.locator('#help-button').click();
  assert.equal(await page.locator('#help-dialog').isVisible(),true);
  await page.locator('#close-help').click();
  await page.locator('#theme-toggle').click();
  assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
  await page.locator('#filename').fill('compact.md');
  assert.match(await page.locator('.document-tab.active').textContent(),/compact.md/);
});

test('audit164: formatting during composition commits the text before creating its own undo step',async t=>{
  const page=await makePage(t);
  await page.locator('#file-input').setInputFiles({name:'ime.md',mimeType:'text/markdown',buffer:Buffer.from('base ')});
  await page.waitForFunction(()=>document.querySelector('#filename').value==='ime.md');
  await page.locator('#editor').focus();
  await page.evaluate(()=>{
    const input=document.querySelector('#editor');
    input.setSelectionRange(input.value.length,input.value.length);
    input.dispatchEvent(new CompositionEvent('compositionstart'));
    input.value='base 中文';
    input.setSelectionRange(5,7);
    input.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertCompositionText',isComposing:true}));
  });
  await page.locator('[data-format=bold]').click();
  assert.equal(await page.locator('#editor').inputValue(),'base **中文**');
  assert.equal(await page.locator('#undo-edit').isDisabled(),false,'formatting should finish the composition');
  await page.locator('#undo-edit').click();
  assert.equal(await page.locator('#editor').inputValue(),'base 中文','undo formatting must preserve the committed Chinese text');
  await page.locator('#undo-edit').click();
  assert.equal(await page.locator('#editor').inputValue(),'base ');
  await page.locator('#redo-edit').click();
  assert.equal(await page.locator('#editor').inputValue(),'base 中文');
  await page.locator('#redo-edit').click();
  assert.equal(await page.locator('#editor').inputValue(),'base **中文**');
});

test('audit164: whitespace around a raw HTML heading link does not navigate the application',async t=>{
  const page=await makePage(t);
  await edit(page,'<a href="  #target  ">Jump to target</a>\n\n# Start\n\n'+('Paragraph\n\n').repeat(60)+'## Target\n\n'+('After target\n\n').repeat(60));
  const before=page.url();
  await page.locator('#preview a').click();
  assert.equal(page.url(),before,'an internal link must only scroll the preview');
  const position=await outlinePosition(page,'Target');
  assert.ok(Math.abs(position.target-18)<3,JSON.stringify(position));
});

test('audit164: Chrome composition can be formatted and undone without losing the committed text',async t=>{
  const page=await makePage(t);
  await page.locator('#file-input').setInputFiles({name:'chrome-ime.md',mimeType:'text/markdown',buffer:Buffer.from('base ')});
  await page.waitForFunction(()=>document.querySelector('#filename').value==='chrome-ime.md');
  await page.locator('#editor').focus();
  await page.evaluate(()=>{const input=document.querySelector('#editor');input.setSelectionRange(input.value.length,input.value.length);});
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('Input.imeSetComposition',{text:'中文',selectionStart:2,selectionEnd:2});
  assert.equal(await page.locator('#editor').inputValue(),'base 中文');
  await page.locator('[data-format=heading]').click();
  assert.equal(await page.locator('#editor').inputValue(),'# base 中文');
  await page.locator('#undo-edit').click();
  assert.equal(await page.locator('#editor').inputValue(),'base 中文');
  await page.locator('#undo-edit').click();
  assert.equal(await page.locator('#editor').inputValue(),'base ');
  await page.locator('#redo-edit').click();
  await page.locator('#redo-edit').click();
  assert.equal(await page.locator('#editor').inputValue(),'# base 中文');
  await waitForDraft(page,'# base 中文');
  await cdp.detach();
});

test('audit164: filename native undo cannot change the source and renamed tabs keep their content',async t=>{
  const page=await makePage(t,{nativeMock:true});
  await page.locator('#open-document').click();
  await page.waitForFunction(()=>document.querySelector('#filename').value==='local.md');
  const original=await page.locator('#editor').inputValue();
  await page.locator('#editor').press('Control+End');
  await page.locator('#editor').pressSequentially(' changed');
  const content=await page.locator('#editor').inputValue();
  await page.locator('#filename').focus();
  await page.locator('#filename').press('Control+a');
  await page.locator('#filename').pressSequentially('renamed.md');
  await page.locator('#filename').press('Control+z');
  assert.equal(await page.locator('#editor').inputValue(),content);
  await page.locator('#filename').fill('renamed.md');
  await page.locator('#add-document').click();
  await page.getByRole('tab',{name:'renamed.md',exact:true}).click();
  assert.equal(await page.locator('#editor').inputValue(),content);
  await page.locator('#editor').press('Control+z');
  assert.equal(await page.locator('#editor').inputValue(),original);
  await page.locator('#save-document').click();
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  assert.equal(await page.evaluate(()=>window.__savePickers),1);
  assert.equal(await page.evaluate(()=>window.__writes.at(-1).name),'renamed.md');
});

test('audit164: preview-only tab switches preserve each document source scroll position',async t=>{
  const page=await makePage(t);
  await page.locator('#file-input').setInputFiles([
    {name:'scroll-a.md',mimeType:'text/markdown',buffer:Buffer.from('# A\n\n'+('Long instruction A '.repeat(80))+'\n'+('Line A\n').repeat(180))},
    {name:'scroll-b.md',mimeType:'text/markdown',buffer:Buffer.from('# B\n\n'+('Long instruction B '.repeat(80))+'\n'+('Line B\n').repeat(180))}
  ]);
  await page.waitForFunction(()=>document.querySelector('#filename').value==='scroll-b.md');
  await page.locator('#sync-scroll').click();
  await page.evaluate(()=>{document.querySelector('#editor').scrollTop=650;document.querySelector('#editor').scrollLeft=300;});
  await page.getByRole('tab',{name:'scroll-a.md',exact:true}).click();
  await page.evaluate(()=>{document.querySelector('#editor').scrollTop=420;document.querySelector('#editor').scrollLeft=180;});
  await page.locator('[data-view=preview][aria-pressed]').click();
  await page.getByRole('tab',{name:'scroll-b.md',exact:true}).click();
  await page.locator('[data-view=edit][aria-pressed]').click();
  assert.ok(Math.abs(await page.locator('#editor').evaluate(e=>e.scrollTop)-650)<2,'hidden source B must retain its scroll');
  assert.ok(Math.abs(await page.locator('#editor').evaluate(e=>e.scrollLeft)-300)<2);
  await page.locator('[data-view=preview][aria-pressed]').click();
  await page.getByRole('tab',{name:'scroll-a.md',exact:true}).click();
  await page.locator('[data-view=edit][aria-pressed]').click();
  assert.ok(Math.abs(await page.locator('#editor').evaluate(e=>e.scrollTop)-420)<2,'hidden source A must retain its scroll');
  assert.ok(Math.abs(await page.locator('#editor').evaluate(e=>e.scrollLeft)-180)<2);
});

test('audit164: edit-only tab switches and direct mode changes preserve preview scroll',async t=>{
  const page=await makePage(t);
  await page.locator('#file-input').setInputFiles([
    {name:'preview-a.md',mimeType:'text/markdown',buffer:Buffer.from('# A\n\n'+('Paragraph A\n\n').repeat(120))},
    {name:'preview-b.md',mimeType:'text/markdown',buffer:Buffer.from('# B\n\n'+('Paragraph B\n\n').repeat(120))}
  ]);
  await page.waitForFunction(()=>document.querySelector('#filename').value==='preview-b.md');
  await page.locator('#sync-scroll').click();
  await page.evaluate(()=>{document.querySelector('#preview-scroll').scrollTop=700;});
  await page.getByRole('tab',{name:'preview-a.md',exact:true}).click();
  await page.evaluate(()=>{document.querySelector('#preview-scroll').scrollTop=450;});
  await page.locator('[data-view=edit][aria-pressed]').click();
  await page.getByRole('tab',{name:'preview-b.md',exact:true}).click();
  await page.locator('[data-view=preview][aria-pressed]').click();
  assert.ok(Math.abs(await page.locator('#preview-scroll').evaluate(e=>e.scrollTop)-700)<2);
  await page.locator('[data-view=edit][aria-pressed]').click();
  await page.getByRole('tab',{name:'preview-a.md',exact:true}).click();
  await page.locator('[data-view=split][aria-pressed]').click();
  assert.ok(Math.abs(await page.locator('#preview-scroll').evaluate(e=>e.scrollTop)-450)<2);
  await page.locator('[data-view=edit][aria-pressed]').click();
  await page.locator('[data-view=split][aria-pressed]').click();
  assert.ok(Math.abs(await page.locator('#preview-scroll').evaluate(e=>e.scrollTop)-450)<2);
});

test('audit167: footer controls, file state and statistics stay separate across desktop and mobile widths',async t=>{
  const page=await makePage(t,{nativeMock:true});
  await page.evaluate(()=>{window.__mockText='\uFEFF# Agent\r\n\r\n'+('rule '.repeat(50)+'\r\n').repeat(200);});
  await page.locator('#open-document').click();
  await page.waitForFunction(()=>document.querySelector('#filename').value==='local.md');
  await page.locator('#save-document').click();
  await page.waitForFunction(()=>document.querySelector('#file-state').textContent==='已保存到本地');
  for(const collapsed of [false,true]){
    if(collapsed) await page.locator('#sidebar-toggle').click();
    for(const width of [320,390,520,521,600,780,781,820,900,1100,1440]){
    await page.setViewportSize({width,height:980});
    for(const language of ['zh-CN','en']){
      await page.locator('#language-select').selectOption(language);
      const layout=await page.evaluate(()=>{
        const footer=document.querySelector('.statusbar').getBoundingClientRect();
        const controls=['autosave-control','clear-draft','literal-html-control','file-state','word-count','line-count','read-time','file-format']
          .map(id=>document.getElementById(id)).filter(e=>e.getClientRects().length).map(e=>{
            const r=e.getBoundingClientRect();return {id:e.id,x:r.x,right:r.right,y:r.y,bottom:r.bottom};
          });
        return {footer:{x:footer.x,right:footer.right,y:footer.y,bottom:footer.bottom},controls};
      });
      for(const control of layout.controls){
        assert.ok(control.x>=layout.footer.x-1 && control.right<=layout.footer.right+1,JSON.stringify({width,language,layout}));
      }
      for(let i=0;i<layout.controls.length;i++)for(let j=i+1;j<layout.controls.length;j++){
        const a=layout.controls[i],b=layout.controls[j];
        assert.ok(a.right<=b.x+1 || b.right<=a.x+1 || a.bottom<=b.y+1 || b.bottom<=a.y+1,JSON.stringify({width,language,a,b}));
      }
    }
  }
  }
});

test('audit167: bottom file state follows the active document, language and restored clean draft',async t=>{
  const page=await makePage(t,{nativeMock:true});
  const state=()=>page.locator('.statusbar #file-state').textContent();
  assert.equal(await state(),'项目说明');
  await page.locator('#add-document').click();
  await page.waitForFunction(()=>document.querySelector('#filename').value==='未命名.md');
  assert.equal(await state(),'新文档');
  await page.getByRole('tab',{name:'README.md',exact:true}).click();
  assert.equal(await state(),'项目说明');
  await page.locator('#open-document').click();
  await page.waitForFunction(()=>document.querySelector('#filename').value==='local.md');
  assert.equal(await state(),'本地文件');
  await edit(page,'# Current file');
  assert.equal(await state(),'尚未保存');
  await page.locator('#save-document').click();
  await page.waitForFunction(()=>!document.querySelector('#save-document').disabled);
  assert.equal(await state(),'已保存到本地');
  await page.locator('#language-select').selectOption('en');
  assert.equal(await state(),'Saved to your device');
  await page.getByRole('tab',{name:'README.md',exact:true}).click();
  assert.equal(await state(),'Project README');
  await page.getByRole('tab',{name:'local.md',exact:true}).click();
  assert.equal(await state(),'Saved to your device');
  await page.waitForFunction(()=>{
    const draft=JSON.parse(localStorage.getItem('inkpad:draft:v1:'+location.pathname));
    return draft.filename==='local.md' && draft.fileSaved;
  });
  await page.reload();
  assert.equal(await state(),'Draft restored');
  await page.locator('#language-select').selectOption('zh-CN');
  assert.equal(await state(),'已恢复草稿');
  await edit(page,'# Changed restored file');
  assert.equal(await state(),'尚未保存');
  await page.getByRole('tab',{name:'README.md',exact:true}).click();
  assert.equal(await state(),'已恢复草稿');
});

test('audit168: keyboard file commands dismiss the mobile drawer and keep the workspace usable',async t=>{
  const page=await makePage(t,{nativeMock:true,viewport:{width:390,height:844}});
  await page.locator('#sidebar-toggle').click();
  await page.locator('#sidebar-close').press('Control+o');
  await page.waitForFunction(()=>document.querySelector('#filename').value==='local.md');
  assert.equal(await page.locator('#sidebar').isVisible(),false,'opening a file with the keyboard must reveal it');
  assert.equal(await page.locator('.workspace').evaluate(e=>e.inert),false);
  assert.equal(await page.evaluate(()=>document.activeElement.id),'editor');
  await page.locator('#sidebar-toggle').click();
  await page.locator('#sidebar-close').press('Alt+n');
  await page.waitForFunction(()=>document.querySelector('#filename').value==='未命名.md');
  assert.equal(await page.locator('#sidebar').isVisible(),false,'creating a file with the keyboard must reveal it');
  assert.equal(await page.locator('.workspace').evaluate(e=>e.inert),false);
  assert.equal(await page.evaluate(()=>document.activeElement.id),'editor');
});

test('audit168: canceling mobile file selection returns focus to the visible sidebar toggle',async t=>{
  const page=await makePage(t,{nativeMock:true,viewport:{width:390,height:844}});
  const original=await page.locator('#editor').inputValue();
  await page.evaluate(()=>{window.showOpenFilePicker=async()=>{throw new DOMException('Canceled','AbortError');};});
  for(const trigger of ['keyboard','button']){
    await page.locator('#sidebar-toggle').click();
    if(trigger==='keyboard') await page.locator('#sidebar-close').press('Control+o');
    else await page.locator('#open-document').click();
    await page.waitForFunction(()=>!document.querySelector('#open-document').disabled);
    assert.equal(await page.locator('#sidebar').isVisible(),false);
    assert.equal(await page.locator('.workspace').evaluate(e=>e.inert),false);
    assert.equal(await page.evaluate(()=>document.activeElement.id),'sidebar-toggle');
    assert.equal(await page.locator('#editor').inputValue(),original);
  }
});

test('audit168: fallback selection and file drop also dismiss the mobile drawer',async t=>{
  const page=await makePage(t,{fallback:true,viewport:{width:390,height:844}});
  await page.locator('#sidebar-toggle').click();
  const picking=page.waitForEvent('filechooser');
  await page.locator('#sidebar-close').press('Control+o');
  await (await picking).setFiles({name:'fallback-mobile.md',mimeType:'text/markdown',buffer:Buffer.from('# Fallback')});
  await page.waitForFunction(()=>document.querySelector('#filename').value==='fallback-mobile.md');
  assert.equal(await page.locator('#sidebar').isVisible(),false);
  assert.equal(await page.locator('.workspace').evaluate(e=>e.inert),false);
  await page.locator('#sidebar-toggle').click();
  await page.evaluate(()=>{
    const data=new DataTransfer();
    data.items.add(new File(['# Dropped'],'drop-mobile.md',{type:'text/markdown'}));
    document.dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:data}));
  });
  await page.waitForFunction(()=>document.querySelector('#filename').value==='drop-mobile.md');
  assert.equal(await page.locator('#sidebar').isVisible(),false,'a dropped file must be visible and editable');
  assert.equal(await page.locator('.workspace').evaluate(e=>e.inert),false);
  assert.equal(await page.evaluate(()=>document.activeElement.id),'editor');
  assert.equal(await page.getByRole('tab').count(),3);
});
