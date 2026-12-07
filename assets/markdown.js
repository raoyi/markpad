/* Shared browser / Node helpers. No runtime network calls. */
(function (root) {
  'use strict';
  const ALLOWED_TAGS = ['h1','h2','h3','h4','h5','h6','p','br','hr','strong','em','del','s','blockquote','ul','ol','li','pre','code','a','img','table','thead','tbody','tfoot','tr','th','td','input','sup','sub','kbd','details','summary','div','span','dl','dt','dd'];
  const ALLOWED_ATTR = ['href','src','alt','title','class','type','checked','disabled','start','colspan','rowspan','align','open'];
  const escapeHTML = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function safeFilename(value, extension = '.md', fallback = '未命名') {
    let name = String(value || '').replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, '_').replace(/[. ]+$/g, '') || fallback;
    const existing = name.match(/\.(md|markdown|txt)$/i);
    let suffix = existing ? existing[0] : '.md';
    if (extension === '.html') {
      name = name.replace(/\.(md|markdown|txt|html)$/i, '');
      suffix = '.html';
    } else if (existing) name = name.slice(0, -suffix.length);
    // Spaces/periods before an extension are valid parts of the filename.
    const deviceName = name.split('.')[0].trim();
    if (/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])$/i.test(deviceName)) name = '_' + name;
    let base = '';
    for (const character of name) {
      const code = character.codePointAt(0);
      const safe = code >= 0xd800 && code <= 0xdfff ? '_' : character;
      if (base.length + safe.length > 255 - suffix.length) break;
      base += safe;
    }
    return base + suffix;
  }
  function stats(text) {
    // CJK characters count individually; other letters/numbers count by word.
    const cjk = text.match(/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3040-\u30ff\uac00-\ud7af]/g) || [];
    const rest = text.replace(/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3040-\u30ff\uac00-\ud7af]/g, ' ');
    const words = rest.match(/[\p{L}\p{N}]+(?:['’_-][\p{L}\p{N}]+)*/gu) || [];
    const count = cjk.length + words.length;
    return { words: count, lines: text.split('\n').length, minutes: count ? Math.ceil(count / 400) : 0 };
  }
  function normalizeText(text) { return text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'); }
  function textFormat(raw) {
    const endings = raw.match(/\r\n|\r|\n/g) || [];
    const counts = new Map();
    for (const ending of endings) counts.set(ending, (counts.get(ending) || 0) + 1);
    const eol = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] || '\n';
    return {bom:raw.startsWith('\uFEFF'), eol};
  }
  function validFormat(format) {
    return !!format && typeof format.bom === 'boolean' && ['\n','\r\n','\r'].includes(format.eol);
  }
  function serializeText(text, format, originalRaw = null) {
    if (!validFormat(format)) format = {bom:false, eol:'\n'};
    let body;
    if (typeof originalRaw === 'string') {
      const original = normalizeText(originalRaw);
      if (original === text) return originalRaw;
      const endings = originalRaw.match(/\r\n|\r|\n/g) || [];
      const before = original.split('\n');
      const after = text.split('\n');
      let prefix = 0, suffix = 0;
      while (prefix < Math.min(before.length, after.length) && before[prefix] === after[prefix]) prefix++;
      while (suffix < Math.min(before.length, after.length) - prefix &&
             before[before.length - 1 - suffix] === after[after.length - 1 - suffix]) suffix++;
      let previousEnding = '';
      body = after.map((line, i) => {
        if (i === after.length - 1) return line;
        const index = i < prefix || before.length === after.length ? i :
          i >= after.length - suffix ? i + before.length - after.length : -1;
        let ending = endings[index] || format.eol;
        // A bare CR followed by an empty line ending in LF would fuse into one
        // CRLF, silently deleting a logical blank line. Keep both line breaks.
        if (!line && previousEnding === '\r' && ending === '\n') ending = '\r\n';
        previousEnding = ending;
        return line + ending;
      }).join('');
    } else body = text.replace(/\n/g, format.eol);
    return (format.bom ? '\uFEFF' : '') + body;
  }
  function splitFrontMatter(source) {
    // A closed block at the very start only; never parse or execute YAML.
    const match = /^(?:\uFEFF)?---[ \t]*\n((?:[^\n]*\n)*?)(?:---|\.\.\.)[ \t]*(?:\n|$)/.exec(source);
    return match ? {metadata:match[1].replace(/\n$/, ''), body:source.slice(match[0].length)} : {metadata:null, body:source};
  }
  function literalMatches(text, query, sensitive = false, limit = 10000) {
    if (!query) return {matches:[], truncated:false};
    // Long Unicode/case-insensitive literal patterns can exceed engine limits.
    // Reject the entire query explicitly; never truncate before replacement.
    if (query.length > 4096) return {matches:[], truncated:false, tooLong:true};
    const pattern = new RegExp(query.replace(/[.*+?^{}$()|[\]\\]/g, '\\$&'), sensitive ? 'gu' : 'giu');
    const matches = [];
    for (const match of text.matchAll(pattern)) {
      if (matches.length === limit) return {matches, truncated:true};
      matches.push({start:match.index, end:match.index + match[0].length});
    }
    return {matches, truncated:false};
  }
  function renderMarkdown(source, parser, sanitizer, literalHTML = false) {
    const options = {gfm:true, breaks:false, async:false};
    if (literalHTML) {
      const renderer = new parser.Renderer();
      renderer.html = token => token.block
        ? '<pre><code>' + escapeHTML(token.text) + '</code></pre>\n'
        : escapeHTML(token.text);
      options.renderer = renderer;
    }
    const html = parser.parse(source, options);
    return sanitizer.sanitize(html, { ALLOWED_TAGS, ALLOWED_ATTR, ALLOW_DATA_ATTR: false, ALLOW_ARIA_ATTR: false });
  }
  const api = { escapeHTML, safeFilename, stats, normalizeText, textFormat, validFormat, serializeText, splitFrontMatter, literalMatches, renderMarkdown };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MarkpadMarkdown = api;
})(typeof globalThis === 'undefined' ? this : globalThis);
