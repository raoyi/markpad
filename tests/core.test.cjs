const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const h = require('../assets/markdown.js');
const root = path.join(__dirname, '..');

test('filenames stay portable and extension is predictable', () => {
  assert.equal(h.safeFilename(''), '未命名.md');
  assert.equal(h.safeFilename('../a:b?.md'), '.._a_b_.md');
  assert.equal(h.safeFilename('notes.markdown'), 'notes.markdown');
  assert.equal(h.safeFilename('notes.md', '.html'), 'notes.html');
  assert.equal(h.safeFilename('CON'), '_CON.md');
  assert.equal(h.safeFilename('LPT1.txt'), '_LPT1.txt');
  assert.equal(h.safeFilename('a.  '), 'a.md');
});
test('UTF-8 text normalizes BOM and Windows line endings', () => {
  assert.equal(h.normalizeText('\uFEFF# Hello\r\n你好\rEnd'), '# Hello\n你好\nEnd');
});
test('CJK characters and non-CJK words have useful counts', () => {
  assert.deepEqual(h.stats('你好 world\nagain'), {words:4,lines:2,minutes:1});
  assert.deepEqual(h.stats(''), {words:0,lines:1,minutes:0});
});
test('export title escapes HTML metacharacters', () => {
  assert.equal(h.escapeHTML('<script>"&\''), '&lt;script&gt;&quot;&amp;&#39;');
});
test('vendored parser supports tables, tasks, fenced code and remote images', () => {
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(root, 'vendor/marked.min.js'), 'utf8'), context);
  const html = context.marked.parse('# Hi\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n- [x] Done\n\n\`\`\`js\nx < 3\n\`\`\`\n\n![remote](https://example.com/p.png)');
  assert.match(html, /<h1>Hi<\/h1>/);
  assert.match(html, /<table>/);
  assert.match(html, /type="checkbox"/);
  assert.match(html, /language-js/);
  assert.match(html, /https:\/\/example.com\/p.png/);
});
test('runtime dependency hashes match the checked-in distribution', () => {
  const hashes = JSON.parse(fs.readFileSync(path.join(root, 'vendor/checksums.json'), 'utf8'));
  for (const [file, hash] of Object.entries(hashes)) {
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(root, 'vendor', file))).digest('hex'), hash, file);
  }
});
test('all application JavaScript parses without a build step', () => {
  for (const file of ['assets/markdown.js','assets/i18n.js','assets/app.js']) {
    new vm.Script(fs.readFileSync(path.join(root, file), 'utf8'), {filename:file});
  }
});

test('long filenames preserve supported suffixes and complete Unicode characters',()=>{
  const name='n'.repeat(140)+'.markdown';
  assert.equal(h.safeFilename(name),name);
  const truncated=h.safeFilename('n'.repeat(300)+'.markdown');
  assert.ok(truncated.endsWith('.markdown'));
  assert.ok(truncated.length<=255);
  const unicode=h.safeFilename('a'.repeat(119)+'😀.md');
  assert.equal(unicode,unicode.toWellFormed());
  assert.equal(h.safeFilename(h.safeFilename(name)),name);
});

test('valid filename stems and extension-only names are preserved exactly',()=>{
  for(const name of ['release..md','notes .markdown','.md','..md','report..txt',' leading.md']) {
    assert.equal(h.safeFilename(name),name,name);
    assert.equal(h.safeFilename(h.safeFilename(name)),name,name);
  }
  assert.equal(h.safeFilename('CON .md'),'_CON .md');
});

test('instruction-file saves preserve BOM, newline styles and trailing newlines', () => {
  for (const bom of ['', '\uFEFF']) for (const eol of ['\n', '\r\n', '\r']) {
    for (const trailing of ['', eol]) {
      const raw = bom + '# Agent' + eol + 'instructions' + trailing;
      const format = h.textFormat(raw);
      assert.equal(h.serializeText(h.normalizeText(raw), format, raw), raw);
      assert.equal(h.serializeText(h.normalizeText(raw).replace('instructions','updated'), format, raw),
        raw.replace('instructions','updated'));
      assert.equal(h.serializeText(h.normalizeText(raw), format), raw);
    }
  }
  const mixed = '\uFEFFone\r\ntwo\nthree\rfour';
  assert.equal(h.serializeText(h.normalizeText(mixed),h.textFormat(mixed),mixed),mixed);
  assert.equal(h.serializeText('one\nTWO\nthree\nfour',h.textFormat(mixed),mixed),mixed.replace('two','TWO'));
  assert.equal(h.serializeText('one\nnew\ntwo\nthree\nfour',h.textFormat(mixed),mixed),'\uFEFFone\r\nnew\r\ntwo\nthree\rfour');
  assert.equal(h.serializeText('a\nb',null),'a\nb');
});

test('front matter is recognized only at the start and only when closed', () => {
  assert.deepEqual(h.splitFrontMatter('---\nname: agent\n---\n# Rules'),{metadata:'name: agent',body:'# Rules'});
  assert.deepEqual(h.splitFrontMatter('---\n---\n# Rules'),{metadata:'',body:'# Rules'});
  assert.deepEqual(h.splitFrontMatter('---\nname: agent\n...\n# Rules'),{metadata:'name: agent',body:'# Rules'});
  for (const text of ['# Text\n---\ntitle\n---','---\nunclosed','---\na\n ---\nrest']) {
    assert.deepEqual(h.splitFrontMatter(text),{metadata:null,body:text});
  }
  const source='---\ncontent: |\n  <script>alert(1)</script>\n---\n# Heading';
  assert.equal(h.splitFrontMatter(source).metadata,'content: |\n  <script>alert(1)</script>');
});

test('literal search handles regex punctuation, Unicode offsets and bounded results', () => {
  for (const query of ['$1','[tool]','a+b','.*','\\','(x)','{x}','?','^']) {
    const source='prefix '+query+' suffix '+query;
    const result=h.literalMatches(source,query);
    assert.equal(result.matches.length,2,query);
    assert.equal(source.slice(result.matches[0].start,result.matches[0].end),query);
  }
  assert.deepEqual(h.literalMatches('İ😀 agent AGENT','agent').matches,[{start:4,end:9},{start:10,end:15}]);
  assert.equal(h.literalMatches('agent AGENT','agent',true).matches.length,1);
  assert.equal(h.literalMatches('aaa','aa').matches.length,1);
  assert.deepEqual(h.literalMatches('anything',''),{matches:[],truncated:false});
  assert.equal(h.literalMatches('a'.repeat(10001),'a').truncated,true);
  assert.equal(h.literalMatches('a'.repeat(10000),'a').truncated,false);
});

test('literal tag rendering does not change global Markdown parser behavior', () => {
  const context=vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(root,'vendor/marked.min.js'),'utf8'),context);
  const sanitizer={sanitize:value=>value}; // Sanitizer behavior is covered in the browser suite.
  const source='<instructions>\nUse **rules**\n</instructions>\n\nInline <tool>name</tool>';
  const literal=h.renderMarkdown(source,context.marked,sanitizer,true);
  assert.match(literal,/&lt;instructions&gt;/);
  assert.match(literal,/&lt;tool&gt;/);
  assert.doesNotMatch(literal,/<instructions>/);
  assert.match(h.renderMarkdown('<img src="https://example.com/a.png">',context.marked,sanitizer),/<img/);
});

test('oversized literal queries fail explicitly without throwing or returning partial matches', () => {
  const query='a'.repeat(10000);
  let threw=false, result;
  try {result=h.literalMatches(query,query);} catch {threw=true;}
  assert.equal(threw,false);
  assert.equal(result.tooLong,true);
  assert.deepEqual(result.matches,[]);
  for (const character of ['a','[','s','K','中','😀']) {
    const supported=character.repeat(Math.floor(4096/character.length));
    assert.equal(h.literalMatches(supported,supported).matches.length,1,character);
  }
});

function syncFixture(t, app, readme) {
  const dir=path.join(root,'test-results');
  fs.mkdirSync(dir,{recursive:true});
  const fixture=fs.mkdtempSync(path.join(dir,'readme-sync-'));
  t.after(()=>{
    const resolved=fs.realpathSync(fixture);
    assert.equal(path.dirname(resolved),fs.realpathSync(dir));
    fs.rmSync(resolved,{recursive:true,force:true});
  });
  fs.mkdirSync(path.join(fixture,'scripts'));
  fs.mkdirSync(path.join(fixture,'assets'));
  fs.copyFileSync(path.join(root,'scripts/sync-readme.cjs'),path.join(fixture,'scripts/sync-readme.cjs'));
  fs.writeFileSync(path.join(fixture,'README.md'),readme);
  fs.writeFileSync(path.join(fixture,'assets/app.js'),app);
  const run=(...args)=>require('node:child_process').spawnSync(process.execPath,[path.join(fixture,'scripts/sync-readme.cjs'),...args],{cwd:fixture,encoding:'utf8'});
  const source=()=>fs.readFileSync(path.join(fixture,'assets/app.js'),'utf8');
  return {run,source};
}

test('README sync check is read-only; generation preserves code and safely embeds normalized text', t => {
  const original='globalThis.before=17;\n  // BEGIN GENERATED README\n  const DEFAULT_DOCUMENT = "old";\n  // END GENERATED README\nglobalThis.after=23; globalThis.document=DEFAULT_DOCUMENT;\n';
  const readme='\uFEFF# README\r\n"quotes" \\\\ </script> '+'$'+'{globalThis.executed=true}\r\n中文 😀\u2028last\r\n';
  const fixture=syncFixture(t,original,readme);
  const stale=fixture.run('--check');
  assert.equal(stale.status,1);
  assert.match(stale.stderr,/npm run sync:readme/);
  assert.equal(fixture.source(),original);
  assert.equal(fixture.run().status,0);
  const generated=fixture.source();
  const context=vm.createContext({});
  vm.runInContext(generated,context);
  assert.equal(context.before,17);
  assert.equal(context.after,23);
  assert.equal(context.document,h.normalizeText(readme));
  assert.equal(context.executed,undefined);
  assert.equal(fixture.run('--check').status,0);
  assert.equal(fixture.source(),generated);
  assert.equal(fixture.run().status,0);
  assert.equal(fixture.source(),generated);
});

test('README sync refuses missing or duplicate markers without modifying source', t => {
  for (const app of [
    'globalThis.before=17;\n',
    '  // BEGIN GENERATED README\n  // BEGIN GENERATED README\n  // END GENERATED README\n',
    '  // BEGIN GENERATED README\n  // END GENERATED README\n  // END GENERATED README\n',
    '  // END GENERATED README\n  // BEGIN GENERATED README\n  // END GENERATED README\n'
  ]) {
    const fixture=syncFixture(t,app,'# README');
    assert.notEqual(fixture.run().status,0);
    assert.equal(fixture.source(),app);
  }
});

test('README sync preserves BOM and line endings outside its generated region', t=>{
  for (const eol of ['\r\n','\r','\n']) {
    const prefix='\uFEFFglobalThis.before=17;'+eol;
    const suffix='globalThis.after=23;\n// keep mixed line endings\r\n';
    const original=prefix+'  // BEGIN GENERATED README'+eol+'  const DEFAULT_DOCUMENT = "old";'+eol+'  // END GENERATED README'+eol+suffix;
    const fixture=syncFixture(t,original,'# Updated README');
    assert.equal(fixture.run().status,0);
    assert.ok(fixture.source().startsWith(prefix),'BOM and prefix line endings must remain unchanged');
    assert.ok(fixture.source().endsWith(suffix),'suffix line endings must remain unchanged');
    assert.equal(fixture.run('--check').status,0);
  }
});

test('mixed newline saves retain blank lines and roundtrip normalized edits', ()=>{
  const endings=['\r','\n','\r\n'];
  for(const bom of ['','\uFEFF']) for(const first of endings) for(const second of endings) {
    const raw=bom+'first'+first+'middle'+second+'last';
    const edited='first\n\nlast';
    assert.equal(h.normalizeText(h.serializeText(edited,h.textFormat(raw),raw)),edited);
    assert.equal(h.serializeText(h.normalizeText(raw),h.textFormat(raw),raw),raw);
  }
  let seed=0x4d41524b;
  const next=limit=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%limit;};
  for(let round=0;round<300;round++){
    let raw=next(2)?'\uFEFF':'';
    const count=next(8)+1;
    for(let i=0;i<count;i++){
      raw+=next(3)?'line_'+i+'_你':'';
      if(i<count-1) raw+=endings[next(endings.length)];
    }
    const original=h.normalizeText(raw).split('\n');
    const variations=[];
    let lines=[...original];lines[next(lines.length)]='';variations.push(lines);
    lines=[...original];lines.splice(next(lines.length+1),0,'');variations.push(lines);
    lines=[...original];lines.splice(next(lines.length),1);variations.push(lines);
    lines=[...original];lines[next(lines.length)]='updated';variations.push(lines);
    for(const changed of variations){
      const edited=changed.join('\n');
      const output=h.serializeText(edited,h.textFormat(raw),raw);
      assert.equal(h.normalizeText(output),edited,'saved text must retain every edited line');
    }
  }
});
