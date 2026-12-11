'use strict';

/* ================= configuration ================= */
const PROVIDERS = {
  openai:    { label: 'OpenAI',            base: 'https://api.openai.com/v1',     format: 'openai',    model: 'gpt-4o-mini' },
  nim:       { label: 'NVIDIA NIM',        base: 'http://127.0.0.1:8787/nim/v1', format: 'openai',    model: 'nvidia/llama-3.1-70b-instruct', hint: 'NVIDIA NIM sends no CORS headers, so the browser blocks direct calls. Run <code>python3 serve_proxy.py</code> in the app folder (stdlib-only) and open <code>http://127.0.0.1:8787/</code> — the proxy serves the app and forwards <code>/nim/*</code> to integrate.api.nvidia.com with CORS headers added.' },
  openrouter:{ label: 'OpenRouter',        base: 'https://openrouter.ai/api/v1',   format: 'openai',    model: 'openai/gpt-4o-mini' },
  groq:      { label: 'Groq',              base: 'https://api.groq.com/openai/v1', format: 'openai',    model: 'llama-3.3-70b-versatile' },
  together:  { label: 'Together AI',       base: 'https://api.together.xyz/v1',    format: 'openai',    model: 'meta-llama/Llama-3.3-70B-Instruct-Turbo' },
  mistral:   { label: 'Mistral',           base: 'https://api.mistral.ai/v1',      format: 'openai',    model: 'mistral-small-latest' },
  ollama:    { label: 'Ollama (local)',    base: 'http://localhost:11434/v1',      format: 'openai',    model: 'llama3.1' },
  lmstudio:  { label: 'LM Studio (local)', base: 'http://localhost:1234/v1',       format: 'openai',    model: 'local-model' },
  anthropic: { label: 'Anthropic',         base: 'https://api.anthropic.com/v1',  format: 'anthropic', model: 'claude-sonnet-4-5' }
};

const ARTIFACT_CSS_GUIDE = [
  'Use these built-in classes in generated HTML. They match the app: near-black canvas, subtle charcoal panels, fine dark borders, white text, and restrained gray secondary text.',
  '.card1: flat charcoal panel with rounded corners and subtle border; .card2: same panel with a thin white top accent; .card3: transparent panel with dashed border.',
  '.grid: responsive auto-fit card grid; .grid-2 and .grid-3: two- and three-column grids that collapse on narrow screens; .row: wrapping horizontal layout; .between: distribute row children; .stack: vertical spacing.',
  '.eyebrow: small uppercase section label; .muted: secondary gray text; .accent: white emphasis; .mono: monospace; .stat-value and .stat-label: metric pair.',
  '.badge: compact pill; add .ok, .warn, .bad, or .info for status colors.',
  '.btn: charcoal outlined button; .btn-primary: white button with black text; .btn-ghost: transparent button; .btn-block: full-width button.',
  '.callout: subtle dark note panel with left rule; optional .ok, .warn, or .bad status variant.',
  '.meter with a child <i style="width:62%">: thin progress bar.',
  '.mt-1, .mt-2, .mb-1: spacing helpers. Headings, paragraphs, lists, tables, details/summary, links, inputs, selects, range sliders, code, and pre are styled too.'
].join('\n');

const SYSTEM_PROMPT = [
  'You are a helpful, sharp assistant. Every response MUST be one complete, valid HTML5 document and nothing else.',
  'Start with <!doctype html> and include <html>, <head>, <title>, and <body>. Do not use Markdown, code fences, or text outside the HTML document.',
  'Use semantic, polished, user-friendly HTML: a clear heading, concise description, useful sections, and lists or pointers when they help. Choose a layout that fits the request; keep simple answers simple and avoid decorative UI that adds no value.',
  'The app injects its bundled offline design system into the document head. Use its classes instead of external CSS frameworks, stylesheets, fonts, or CDN assets.',
  '',
  'Bundled design system classes:',
  ARTIFACT_CSS_GUIDE,
  '',
  'Interaction rules:',
  '  - Add real buttons, labeled inputs, selects, range sliders, accordions, or other controls when they improve the answer.',
  '  - For interactions, include working vanilla JavaScript in inline <script> tags in the HTML document. Keep behavior local to the document; never rely on a backend.',
  '  - No external URLs, network requests, CDNs, or external scripts. Inline SVG is allowed for small diagrams and charts.',
  '  - Make controls keyboard accessible, label inputs, show visible focus, and provide readable contrast. Keep responsive on narrow screens.',
  '  - For source code examples, show the code as escaped text inside <pre><code>; do not execute it.',
  '  - Close all tags and return the complete document.'
].join('\n');

const SETTINGS_KEY = 'chatbot.settings.v1';
const HISTORY_KEY = 'chatbot.history.v1';
const CHATS_KEY = 'chatbot.chats.v1';

/* ================= state ================= */
let settings = loadSettings();
const savedChatState = loadChats();
let chats = savedChatState.chats;
let activeChatId = savedChatState.activeChatId;
let history = (chats.find(chat => chat.id === activeChatId) || {}).messages || [];
let streaming = false;
let abortController = null;
let userScrolledUp = false;

/* ================= elements ================= */
const $ = id => document.getElementById(id);
const chatMain = $('chatMain'), turnsEl = $('turns'), emptyState = $('emptyState');
const chatList = $('chatList'), appLayout = $('appLayout');
const cssOverlay = $('cssOverlay'), cssViewerBtn = $('cssViewerBtn'), cssLibraryContent = $('cssLibraryContent');
const input = $('input'), sendBtn = $('sendBtn'), form = $('composerForm');
const modelBadge = $('modelBadge');
const overlay = $('settingsOverlay');
const providerSelect = $('providerSelect'), keyInput = $('keyInput'), modelInput = $('modelInput'), baseInput = $('baseInput');
const saveBtn = $('saveBtn'), testBtn = $('testBtn'), clearKeyBtn = $('clearKeyBtn'), testResult = $('testResult');
const discoverBtn = $('discoverBtn'), modelList = $('modelList'), discoverStatus = $('discoverStatus');
const keyBanner = $('keyBanner');
const providerHint = $('providerHint');

/* ================= storage ================= */
function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
    return Object.assign({ provider: 'openai', base: '', model: '', key: '' }, s);
  } catch (e) { return { provider: 'openai', base: '', model: '', key: '' }; }
}
function saveSettings() {
  settings.provider = providerSelect.value;
  settings.base = baseInput.value.trim() || (PROVIDERS[settings.provider] || {}).base || '';
  settings.model = modelInput.value.trim();
  settings.key = keyInput.value.trim();
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  updateBadge();
  keyBanner.style.display = settings.key ? 'none' : 'flex';
}
function loadChats() {
  try {
    const saved = JSON.parse(localStorage.getItem(CHATS_KEY) || 'null');
    if (saved && Array.isArray(saved.chats)) {
      return {
        chats: saved.chats.filter(chat => chat && chat.id && Array.isArray(chat.messages)),
        activeChatId: saved.activeChatId || null
      };
    }
    const legacy = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    if (Array.isArray(legacy) && legacy.length) {
      const chat = { id: createId(), title: makeChatTitle(legacy), updatedAt: Date.now(), messages: legacy.slice(-80) };
      return { chats: [chat], activeChatId: chat.id };
    }
  } catch (e) {}
  return { chats: [], activeChatId: null };
}
function saveHistory() {
  const active = chats.find(chat => chat.id === activeChatId);
  if (active) {
    active.messages = history.slice(-80);
    active.updatedAt = Date.now();
    active.title = makeChatTitle(active.messages) || active.title;
  }
  try { localStorage.setItem(CHATS_KEY, JSON.stringify({ activeChatId, chats })); } catch (e) {}
  renderChatList();
}

function createId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
function makeChatTitle(messages) {
  const first = (messages || []).find(message => message.role === 'user');
  if (!first) return '';
  const title = String(first.content || '').replace(/\s+/g, ' ').trim();
  return title.length > 42 ? title.slice(0, 39) + '…' : title;
}

function renderChatList() {
  if (!chatList) return;
  chatList.replaceChildren();
  [...chats].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).forEach(chat => {
    const row = document.createElement('div');
    row.className = 'chat-item' + (chat.id === activeChatId ? ' active' : '');
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'chat-open';
    open.textContent = chat.title || 'New chat';
    open.title = chat.title || 'New chat';
    open.addEventListener('click', () => switchChat(chat.id));
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'chat-delete';
    remove.textContent = '×';
    remove.title = 'Delete chat';
    remove.setAttribute('aria-label', 'Delete chat: ' + (chat.title || 'New chat'));
    remove.addEventListener('click', () => deleteChat(chat.id));
    row.append(open, remove);
    chatList.appendChild(row);
  });
}

function renderConversation() {
  turnsEl.replaceChildren();
  for (const message of history) {
    const turn = addTurn(message.role, '', false);
    const answer = turn.querySelector('.answer');
    if (message.role === 'user') answer.textContent = message.content;
    else syncSegments(answer, message.content);
  }
  updateEmptyState();
  window.scrollTo(0, 0);
}

function startNewChat() {
  saveHistory();
  const current = chats.find(chat => chat.id === activeChatId);
  if (current && current.messages.length === 0) {
    renderConversation();
    if (window.matchMedia('(max-width: 560px)').matches) appLayout.classList.add('sidebar-collapsed');
    input.focus();
    return;
  }
  const chat = { id: createId(), title: 'New chat', updatedAt: Date.now(), messages: [] };
  chats.push(chat);
  activeChatId = chat.id;
  history = chat.messages;
  saveHistory();
  renderConversation();
  if (window.matchMedia('(max-width: 560px)').matches) appLayout.classList.add('sidebar-collapsed');
  input.focus();
}

function switchChat(id) {
  if (id === activeChatId) return;
  saveHistory();
  const chat = chats.find(item => item.id === id);
  if (!chat) return;
  activeChatId = id;
  history = chat.messages;
  try { localStorage.setItem(CHATS_KEY, JSON.stringify({ activeChatId, chats })); } catch (e) {}
  renderChatList();
  renderConversation();
  if (window.matchMedia('(max-width: 560px)').matches) appLayout.classList.add('sidebar-collapsed');
}

function deleteChat(id) {
  saveHistory();
  chats = chats.filter(chat => chat.id !== id);
  if (activeChatId === id) {
    const next = [...chats].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
    activeChatId = next ? next.id : null;
    history = next ? next.messages : [];
    renderConversation();
  }
  try { localStorage.setItem(CHATS_KEY, JSON.stringify({ activeChatId, chats })); } catch (e) {}
  renderChatList();
}

/* ================= bundled answer design system ================= */
const ARTIFACT_CSS = `
:root { color-scheme: dark; }
* { box-sizing: border-box; }
html, body { width: 100%; min-height: 0; }
body { margin: 0; padding: 0; background: #000; color: #fff; font: 16px/1.62 -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, sans-serif; -webkit-font-smoothing: antialiased; }
h1, h2, h3, h4 { line-height: 1.25; margin: .9em 0 .35em; color: #ffffff; letter-spacing: -0.025em; }
h1 { font-size: clamp(1.55rem, 5vw, 2.15rem); } h2 { font-size: 1.35rem; } h3 { font-size: 1.08rem; } h4 { font-size: .95rem; }
p { margin: .5em 0; }
ul, ol { padding-left: 1.3em; margin: .5em 0; }
li { margin: .25em 0; }
a { color: #8ab4ff; }
code { background: #171a21; border-radius: 4px; padding: .1em .4em; font-size: .88em; font-family: Consolas, 'SFMono-Regular', Menlo, monospace; }
pre { background: #0a0a0a; border: 1px solid #1d1d1d; border-radius: 10px; padding: 10px 12px; overflow: auto; }
pre code { background: none; padding: 0; }
.card1, .card2, .card3 { background: #0d0d0d; border: 1px solid #1d1d1d; border-radius: 12px; padding: 16px 18px; margin: .5em 0; }
.card2 { border-top: 2px solid #fff; }
.card3 { background: transparent; border-style: dashed; }
.grid { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); margin: .6em 0; }
.grid-2 { display: grid; gap: 12px; grid-template-columns: repeat(2, 1fr); margin: .6em 0; }
.grid-3 { display: grid; gap: 12px; grid-template-columns: repeat(3, 1fr); margin: .6em 0; }
@media (max-width: 560px) { .grid-2, .grid-3 { grid-template-columns: 1fr; } }
.row { display: flex; align-items: center; gap: .6em; flex-wrap: wrap; }
.between { justify-content: space-between; }
.stack { display: flex; flex-direction: column; gap: 10px; }
.eyebrow { color: #b5b5b5; font-size: .72rem; font-weight: 700; letter-spacing: .13em; text-transform: uppercase; }
.stat-value { font-size: 1.65rem; font-weight: 700; letter-spacing: -.02em; color: #fff; }
.stat-label { font-size: .66rem; letter-spacing: .12em; text-transform: uppercase; color: #888; margin-top: .25em; }
.badge { display: inline-block; padding: 2px 10px; border-radius: 999px; font-size: .72rem; font-weight: 600; letter-spacing: .03em; border: 1px solid transparent; }
.badge.ok { color: #4ade80; border-color: rgba(74,222,128,.35); background: rgba(74,222,128,.08); }
.badge.warn { color: #fbbf24; border-color: rgba(251,191,36,.35); background: rgba(251,191,36,.08); }
.badge.bad { color: #f87171; border-color: rgba(248,113,113,.35); background: rgba(248,113,113,.08); }
.badge.info { color: #8ab4ff; border-color: rgba(138,180,255,.35); background: rgba(138,180,255,.08); }
.btn { display: inline-flex; align-items: center; justify-content: center; gap: .4em; font: inherit; font-size: .85rem; font-weight: 600; color: #fff; background: #0a0a0a; border: 1px solid #242424; border-radius: 9px; padding: 9px 15px; cursor: pointer; transition: background .15s, transform .1s; }
.btn:hover { background: #171717; }
.btn:active { transform: scale(.96); }
.btn-primary { background: #fff; border-color: #fff; color: #000; }
.btn-primary:hover { background: #e6e6e6; }
.btn-ghost { background: transparent; }
.btn-block { width: 100%; justify-content: center; }
.btn:focus-visible, a:focus-visible, input:focus-visible, select:focus-visible, summary:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
input, select { max-width: 100%; color: inherit; background: #0a0a0a; border: 1px solid #242424; border-radius: 9px; padding: 9px 11px; font: inherit; }
input[type="range"] { accent-color: #fff; padding: 0; }
label { color: #b5b5b5; font-size: .88rem; }
.callout { border-left: 3px solid #777; background: #0d0d0d; border-radius: 8px; padding: 10px 14px; margin: .6em 0; }
.callout.ok { border-color: #4ade80; background: #0f1a14; }
.callout.warn { border-color: #fbbf24; background: #1a1710; }
.callout.bad { border-color: #f87171; background: #1a1015; }
.muted { color: #888; }
.accent { color: #ffffff; }
.mono { font-family: Consolas, 'SFMono-Regular', Menlo, monospace; }
.meter { height: 8px; border-radius: 4px; background: #1a1a1a; overflow: hidden; }
.meter > i { display: block; height: 100%; background: #fff; border-radius: 4px; }
.mt-1 { margin-top: .5em; } .mt-2 { margin-top: 1em; } .mb-1 { margin-bottom: .5em; }
table { width: 100%; border-collapse: collapse; font-size: .9em; margin: .6em 0; }
th, td { border: 1px solid #1f1f1f; padding: 6px 10px; text-align: left; }
th { background: #141414; color: #fff; }
details { border: 1px solid #1f1f1f; border-radius: 10px; padding: 10px 14px; margin: .5em 0; background: #141414; }
summary { cursor: pointer; font-weight: 600; color: #fff; }
hr { border: none; border-top: 1px solid #1b1b1b; margin: 1em 0; }
`;

const ARTIFACT_RESIZE_JS = [
  '<script>',
  '(function () {',
  '  function report() {',
  "    try { var h = Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0);",
  "      parent.postMessage({ __artifact: 'height', height: Math.max(h, 48) }, '*'); } catch (e) {}",
  '  }',
  "  if (window.ResizeObserver) { new ResizeObserver(report).observe(document.documentElement); if (document.body) new ResizeObserver(report).observe(document.body); }",
  "  window.addEventListener('load', report);",
  "  document.addEventListener('click', function () { setTimeout(report, 50); setTimeout(report, 300); }, true);",
  "  document.addEventListener('input', function () { setTimeout(report, 200); }, true);",
  '  report();',
  '})();',
  '</scr' + 'ipt>'
].join('\n');

function buildArtifactDocument(html) {
  const head = '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
    + '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data: blob:; font-src data:; connect-src \'none\'; media-src data: blob:; object-src \'none\'; frame-src \'none\'; form-action \'none\'; base-uri \'none\'">'
    + '<meta name="color-scheme" content="dark"><style>' + ARTIFACT_CSS + '</style>';
  let doc = html;
  if (/<!doctype|<html[\s>]/i.test(doc)) {
    if (/<head(?:\s[^>]*)?>/i.test(doc)) doc = doc.replace(/<head(?:\s[^>]*)?>/i, match => match + head);
    else doc = doc.replace(/(<html[^>]*>)/i, '$1<head>' + head + '</head>');
    if (/<\/body>/i.test(doc)) doc = doc.replace(/<\/body>/i, ARTIFACT_RESIZE_JS + '</body>');
    else doc += ARTIFACT_RESIZE_JS;
    return doc;
  }
  return '<!DOCTYPE html><html><head>' + head + '</head><body>' + doc + ARTIFACT_RESIZE_JS + '</body></html>';
}

// Best-effort repair of a truncated artifact body while it is still streaming in.
function repairArtifactHtml(html) {
  let s = html;
  const dangling = s.match(/<[a-zA-Z\/][^>]*$/);
  if (dangling) s = s.slice(0, dangling.index);
  const opens = (s.match(/<script\b/gi) || []).length;
  const closes = (s.match(/<\/script>/gi) || []).length;
  if (opens > closes) s += '\n</script>';
  const sopens = (s.match(/<style\b/gi) || []).length;
  const scloses = (s.match(/<\/style>/gi) || []).length;
  if (sopens > scloses) s += '\n</style>';
  return s;
}

function createArtifactFrame() {
  const frame = document.createElement('iframe');
  frame.className = 'artifact-frame';
  frame.sandbox = 'allow-scripts'; // no allow-same-origin: artifact cannot touch localStorage / parent DOM
  frame.setAttribute('title', 'Generated answer');
  frame.setAttribute('referrerpolicy', 'no-referrer');
  return frame;
}

window.addEventListener('message', e => {
  const d = e.data;
  if (!d || typeof d !== 'object' || d.__artifact !== 'height') return;
  const h = Number(d.height);
  if (!isFinite(h) || h < 24) return;
  document.querySelectorAll('.artifact-frame').forEach(f => {
    if (f.contentWindow === e.source) f.style.height = Math.max(24, Math.ceil(h) + 2) + 'px';
  });
});

/* ================= stream splitting ================= */
// Split mixed text into { type: 'text' } | { type: 'code' } | { type: 'html' } segments.
function splitSegments(text) {
  // New replies are complete HTML documents rendered in the isolated artifact frame.
  // Keep accepting fenced HTML so older saved conversations still render.
  if (/^\s*(?:<!doctype\s+html\b|<html\b)/i.test(text)) {
    return [{ type: 'artifact', html: text.trim(), complete: true }];
  }
  const segs = [];
  const re = /```([a-zA-Z0-9_+#-]*)[^\S\r\n]*\r?\n/g;
  let last = 0, m;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) segs.push({ type: 'text', text: text.slice(last, m.index) });
    const lang = (m[1] || '').toLowerCase();
    const bodyStart = re.lastIndex;
    const close = text.indexOf('```', bodyStart);
    const complete = close !== -1;
    const body = text.slice(bodyStart, complete ? close : text.length);
    if (lang === 'html') segs.push({ type: 'artifact', html: body, complete });
    else segs.push({ type: 'code', code: body, lang, complete });
    last = complete ? close + 3 : text.length;
    if (!complete) break;
  }
  if (last < text.length) segs.push({ type: 'text', text: text.slice(last) });
  return segs;
}

function makeSegmentEl(seg) {
  if (seg.type === 'text') {
    const el = document.createElement('div');
    el.className = 'plain-text';
    return { type: 'text', el, raw: null };
  }
  if (seg.type === 'code') {
    const el = document.createElement('pre');
    el.className = 'codeblock';
    return { type: 'code', el, raw: null };
  }
  const frame = createArtifactFrame();
  return { type: 'artifact', el: frame, frame, raw: null };
}

function syncSegments(answerEl, full) {
  const segments = splitSegments(full);
  const segs = answerEl._segs || (answerEl._segs = []);
  while (segs.length > segments.length) segs.pop().el.remove();
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    let seg = segs[i];
    if (seg && seg.type !== s.type) { seg.el.remove(); seg = null; }
    if (!seg) {
      seg = makeSegmentEl(s);
      segs[i] = seg;
      answerEl.appendChild(seg.el);
    }
    if (s.type === 'text') {
      if (seg.raw !== s.text) { seg.el.textContent = s.text; seg.raw = s.text; }
    } else if (s.type === 'code') {
      if (seg.raw !== s.code) { seg.el.textContent = s.code; seg.raw = s.code; }
    } else {
      if (seg.raw !== s.html) {
        seg.frame.srcdoc = buildArtifactDocument(repairArtifactHtml(s.html));
        seg.raw = s.html;
      }
    }
  }
}

/* ================= init ================= */
Object.entries(PROVIDERS).forEach(([key, p]) => {
  const opt = document.createElement('option');
  opt.value = key; opt.textContent = p.label;
  providerSelect.appendChild(opt);
});
providerSelect.value = settings.provider;
keyInput.value = settings.key;
modelInput.value = settings.model;
baseInput.value = settings.base;
const preset = PROVIDERS[settings.provider] || PROVIDERS.openai;
if (!settings.base) baseInput.value = preset.base;
if (!settings.model) modelInput.value = preset.model;
syncProviderHint();
updateBadge();
keyBanner.style.display = settings.key ? 'none' : 'flex';

function syncProviderHint() {
  const p = PROVIDERS[providerSelect.value];
  if (p && p.hint) { providerHint.innerHTML = p.hint; providerHint.classList.add('show'); }
  else { providerHint.innerHTML = ''; providerHint.classList.remove('show'); }
}

function updateBadge() {
  const p = PROVIDERS[settings.provider] || { label: settings.provider };
  const model = settings.model || 'no model set';
  modelBadge.textContent = p.label + ' · ' + model;
}

providerSelect.addEventListener('change', () => {
  const p = PROVIDERS[providerSelect.value];
  if (p) {
    baseInput.value = p.base;
    if (!modelInput.value.trim()) modelInput.value = p.model;
  }
  syncProviderHint();
});

/* ================= model discovery ================= */
async function discoverModels() {
  modelList.innerHTML = '';
  modelList.style.display = 'none';
  discoverStatus.className = 'discover-status';
  if (!keyInput.value.trim()) {
    discoverStatus.className = 'discover-status fail';
    discoverStatus.textContent = 'Add your API key first — discovery needs it.';
    return;
  }
  const provider = PROVIDERS[providerSelect.value] || PROVIDERS.openai;
  const base = (baseInput.value.trim() || provider.base).replace(/\/+$/, '');
  const key = keyInput.value.trim();
  discoverBtn.disabled = true;
  discoverStatus.textContent = 'Discovering…';
  try {
    let models = [];
    if (provider.format === 'anthropic') {
      const res = await fetch(base + '/models', { headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' } });
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      const data = await res.json();
      models = (data.data || data.models || [])
        .map(m => ({ id: m.id || m.model || m.name, label: m.display_name || m.id }))
        .filter(m => m.id);
    } else {
      const res = await fetch(base + '/models', { headers: { Authorization: 'Bearer ' + key } });
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      const data = await res.json();
      models = (data.data || [])
        .map(m => ({ id: m.id || m.model, label: m.id }))
        .filter(m => m.id);
    }
    models.sort((a, b) => String(a.label).localeCompare(String(b.label)));
    const current = modelInput.value.trim();
    if (current && !models.some(m => m.id === current)) models.unshift({ id: current, label: current + ' — current' });

    discoverStatus.className = 'discover-status ok';
    discoverStatus.textContent = '✓ Found ' + models.length + ' models';
    for (const m of models) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'model-option' + (m.id === current ? ' current' : '');
      b.dataset.modelId = m.id;
      b.title = m.id;
      b.textContent = m.label;
      b.addEventListener('click', () => {
        modelInput.value = m.id;
        modelList.style.display = 'none';
      });
      modelList.appendChild(b);
    }
    modelList.style.display = 'flex';
    requestAnimationFrame(() => {
      const cur = modelList.querySelector('.model-option.current');
      if (cur) cur.scrollIntoView({ block: 'nearest' });
      modelList.scrollIntoView({ block: 'nearest' });
    });
  } catch (err) {
    discoverStatus.className = 'discover-status fail';
    discoverStatus.textContent = '✗ ' + explainError(err);
  } finally {
    discoverBtn.disabled = false;
  }
}
discoverBtn.addEventListener('click', discoverModels);

/* ================= layout helpers ================= */
function scrollChat(force) {
  if (force || !userScrolledUp) window.scrollTo(0, document.documentElement.scrollHeight);
}
window.addEventListener('scroll', () => {
  userScrolledUp = document.documentElement.scrollHeight - window.scrollY - window.innerHeight > 140;
});

function addTurn(role, text, fresh) {
  const turn = document.createElement('div');
  turn.className = 'turn ' + role;

  const who = document.createElement('div');
  who.className = 'who';
  who.textContent = role === 'user' ? 'You' : 'Answer';

  const answer = document.createElement('div');
  answer.className = 'answer';
  answer.textContent = text;
  if (role === 'user' && fresh) answer.classList.add('fresh');

  turn.appendChild(who);
  turn.appendChild(answer);
  turnsEl.appendChild(turn);
  updateEmptyState();
  if (role === 'user') scrollChat(true);
  return turn;
}

let streamSyncAt = 0;
function syncLive(answerEl, full) {
  const now = performance.now();
  if (now - streamSyncAt >= 80) {
    streamSyncAt = now;
    syncSegments(answerEl, full);
  }
  scrollChat(false);
}

function finalizeAnswer(turn, text) {
  const answer = turn.querySelector('.answer');
  answer.classList.remove('streaming');
  syncSegments(answer, text);
  answer.classList.add('fresh');
  turn.dataset.raw = text;
  scrollChat(false);
}

function updateEmptyState() {
  const hasTurns = turnsEl.querySelector('.turn') !== null;
  emptyState.style.display = hasTurns ? 'none' : 'flex';
  turnsEl.style.display = hasTurns ? 'flex' : 'none';
}

/* ================= API ================= */
function explainError(err) {
  const msg = (err && err.message) ? err.message : String(err || 'unknown error');
  if (/failed to fetch|networkerror|load failed|refused|ERR_/i.test(msg)) {
    return 'Network error — the browser could not reach the endpoint (blocked by CORS, or the server is down). Open Settings; for NVIDIA NIM run "python3 serve_proxy.py" and use Base URL http://127.0.0.1:8787/nim/v1.';
  }
  return msg;
}

function getActiveProvider() {
  return PROVIDERS[settings.provider] || PROVIDERS.openai;
}

async function parseErrorResponse(res) {
  let detail = '';
  try {
    const text = await res.text();
    detail = text.slice(0, 300);
  } catch (e) {}
  if (res.status === 401 || res.status === 403) return 'Authentication failed (' + res.status + '). Check your API key. ' + detail;
  if (res.status === 429) return 'Rate limited (' + res.status + '). ' + detail;
  if (res.status === 404) return 'Not found (' + res.status + '). Check the base URL and model name. ' + detail;
  return 'Request failed (' + res.status + '). ' + detail;
}

async function streamOpenAI(base, key, model, messages, onDelta) {
  const res = await fetch(base.replace(/\/+$/, '') + '/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
    body: JSON.stringify({ model, messages, stream: true }),
    signal: abortController ? abortController.signal : undefined
  });
  if (!res.ok) throw new Error(await parseErrorResponse(res));

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '', full = '';

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const raw of lines) {
      const line = raw.trim();
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') return full;
      try {
        const json = JSON.parse(data);
        const delta = json.choices?.[0]?.delta?.content || '';
        if (delta) { full += delta; onDelta(full); }
      } catch (e) {}
    }
  }
  return full;
}

async function callAnthropic(base, key, model, messages, system) {
  const res = await fetch(base.replace(/\/+$/, '') + '/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': key,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({ model, max_tokens: 4096, system, messages }),
    signal: abortController ? abortController.signal : undefined
  });
  if (!res.ok) throw new Error(await parseErrorResponse(res));
  const data = await res.json();
  return (data.content || [])
    .filter(b => b.type === 'text' && b.text)
    .map(b => b.text).join('\n') || '(no text returned)';
}

/* ================= chat flow ================= */
async function sendMessage(text) {
  text = (text || '').trim();
  if (!text || streaming) return;
  if (!settings.key) { openSettings(); return; }

  const provider = getActiveProvider();
  const base = (settings.base || provider.base).replace(/\/+$/, '');
  const model = settings.model || provider.model;
  if (!model) { openSettings(); return; }

  if (!chats.some(chat => chat.id === activeChatId)) startNewChat();
  history.push({ role: 'user', content: text });
  saveHistory();

  addTurn('user', text, true);
  input.value = '';
  autoResize();

  streaming = true;
  sendBtn.disabled = true;
  abortController = new AbortController();

  const answerTurn = addTurn('assistant', '', false);
  const answer = answerTurn.querySelector('.answer');
  answer.classList.add('streaming');

  let full = '';
  try {
    const messages = [
      ...(provider.format === 'openai' ? [{ role: 'system', content: SYSTEM_PROMPT }] : []),
      ...history.slice(-20).map(m => ({ role: m.role, content: m.content }))
    ];
    if (provider.format === 'openai') {
      full = await streamOpenAI(base, settings.key, model, messages, f => syncLive(answer, f));
    } else {
      // Anthropic takes system as a top-level param; strip it from the array
      full = await callAnthropic(base, settings.key, model, messages.filter(m => m.role !== 'system'), SYSTEM_PROMPT);
      syncLive(answer, full);
    }
    if (!full.trim()) full = '(the model returned no text)';
  } catch (err) {
    const msg = err && err.name === 'AbortError' ? 'Request cancelled.' : explainError(err);
    answer.classList.remove('streaming');
    answer.classList.add('error-box');
    answer.textContent = msg;
    streaming = false;
    sendBtn.disabled = false;
    abortController = null;
    scrollChat(false);
    input.focus();
    return;
  }

  history.push({ role: 'assistant', content: full });
  saveHistory();
  finalizeAnswer(answerTurn, full);

  streaming = false;
  sendBtn.disabled = false;
  abortController = null;
  scrollChat(true);
  input.focus();
}

/* ================= settings modal ================= */
function openSettings() {
  providerSelect.value = settings.provider;
  keyInput.value = settings.key;
  modelInput.value = settings.model;
  baseInput.value = settings.base || (PROVIDERS[settings.provider] || {}).base || '';
  testResult.textContent = '';
  testResult.className = 'test-result';
  modelList.innerHTML = '';
  modelList.style.display = 'none';
  discoverStatus.className = 'discover-status';
  discoverStatus.textContent = '';
  syncProviderHint();
  overlay.classList.add('open');
  setTimeout(() => keyInput.focus(), 60);
}
function closeSettings() { overlay.classList.remove('open'); }

$('settingsBtn').addEventListener('click', openSettings);
$('bannerKeyBtn').addEventListener('click', openSettings);
$('closeSettings').addEventListener('click', closeSettings);
overlay.addEventListener('click', e => { if (e.target === overlay) closeSettings(); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { closeSettings(); cssOverlay.classList.remove('open'); }
});

function closeCssViewer() { cssOverlay.classList.remove('open'); }
function openCssViewer() {
  cssLibraryContent.replaceChildren();
  const guide = document.createElement('div');
  guide.className = 'css-library-guide';
  guide.textContent = ARTIFACT_CSS_GUIDE;
  const heading = document.createElement('h3');
  heading.textContent = 'Bundled CSS';
  const source = document.createElement('pre');
  source.className = 'css-library-code';
  source.textContent = ARTIFACT_CSS;
  cssLibraryContent.append(guide, heading, source);
  cssOverlay.classList.add('open');
}
cssViewerBtn.addEventListener('click', openCssViewer);
$('closeCss').addEventListener('click', closeCssViewer);
cssOverlay.addEventListener('click', e => { if (e.target === cssOverlay) closeCssViewer(); });
$('sidebarToggle').addEventListener('click', () => appLayout.classList.toggle('sidebar-collapsed'));
if (window.matchMedia('(max-width: 560px)').matches) appLayout.classList.add('sidebar-collapsed');

saveBtn.addEventListener('click', () => {
  saveSettings();
  closeSettings();
  updateEmptyState();
});

clearKeyBtn.addEventListener('click', () => {
  keyInput.value = '';
  saveSettings();
  closeSettings();
});

testBtn.addEventListener('click', async () => {
  testResult.className = 'test-result';
  testResult.textContent = 'Testing…';
  saveSettings();
  const provider = getActiveProvider();
  const base = settings.base || provider.base;
  const model = settings.model || provider.model;
  try {
    let text = '';
    if (provider.format === 'openai') {
      const res = await fetch(base.replace(/\/+$/, '') + '/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + settings.key },
        body: JSON.stringify({ model, max_tokens: 8, messages: [{ role: 'user', content: 'Reply with exactly: OK' }] })
      });
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      const data = await res.json();
      text = data.choices?.[0]?.message?.content || '';
    } else {
      const res = await fetch(base.replace(/\/+$/, '') + '/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': settings.key, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model, max_tokens: 16, system: 'Reply with exactly: OK', messages: [{ role: 'user', content: 'Ping' }] })
      });
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      const data = await res.json();
      text = (data.content || []).map(b => b.text).join('');
    }
    testResult.className = 'test-result ok';
    testResult.textContent = '✓ Connection OK — model replied: ' + text.slice(0, 80).trim();
  } catch (err) {
    testResult.className = 'test-result fail';
    testResult.textContent = '✗ ' + explainError(err);
  }
});

/* ================= form / events ================= */
form.addEventListener('submit', e => {
  e.preventDefault();
  sendMessage(input.value);
});

input.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendMessage(input.value);
  }
});
input.addEventListener('input', autoResize);
function autoResize() {
  input.style.height = 'auto';
  input.style.height = Math.min(input.scrollHeight, 160) + 'px';
}

$('newChatBtn').addEventListener('click', startNewChat);
$('sidebarNewChat').addEventListener('click', startNewChat);

/* ================= restore ================= */
renderChatList();
updateEmptyState();
renderConversation();
