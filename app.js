'use strict';
/* Alphabet Arcade app.js  v1.5
   Works on iPhone/iPad (Safari, Chrome, Edge), Android (Chrome, Samsung Internet, Firefox),
   and desktop browsers. After uploading, change VERSION in sw.js so installed copies update. */
const APP_VERSION = 'v1.5';
const $ = id => document.getElementById(id);
const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const MODES = {type:'Type the Word', pick:'Pick the Spelling'};
const POOLS = ['all','a','e','i','o','u'];
const MIN_RANK = 10;
const CLIP_RATE = 0.90; // Unity gain; no EQ or consonant boost.
const KEY = 'alphabet-arcade-v1:' + new URL('./', location.href).pathname + ':';
const IS_APPLE_MOBILE = /iP(hone|ad|od)/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const memory = new Map();
let storageOK = true;
let mode = 'type', pool = 'all', match = null, boardMode = 'type', returnTo = 'setup', frame = 0;
const on = (id, name, fn) => $(id).addEventListener(name, fn);
function note(id, text) { const el = $(id); el.textContent = text; el.hidden = !text; }

/* ---------- Sound ----------
   Recorded clips are fetched as data and played with Web Audio, which is unlocked inside
   every tap that can make sound (required by iPhone, iPad, and Android browsers).
   iPhone silent mode: newer iOS uses navigator.audioSession = 'playback'; older iOS gets a
   silent looping media track that keeps the page in "media playback" so the words are heard.
   If a clip cannot play, the device's built-in voice says the word. */
const Sound = (() => {
  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx = null, source = null, token = 0, lastError = '', keepAlive = null, primed = false;
  const buffers = new Map(), pending = new Map();
  const hasSession = !!(navigator.audioSession && 'type' in navigator.audioSession);

  function silentWavUrl() {                 // 0.25 s of silence, built in code (no extra file)
    const rate = 8000, n = rate / 4, buf = new ArrayBuffer(44 + n), v = new DataView(buf);
    const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    str(0,'RIFF'); v.setUint32(4,36 + n,true); str(8,'WAVE'); str(12,'fmt ');
    v.setUint32(16,16,true); v.setUint16(20,1,true); v.setUint16(22,1,true);
    v.setUint32(24,rate,true); v.setUint32(28,rate,true); v.setUint16(32,1,true); v.setUint16(34,8,true);
    str(36,'data'); v.setUint32(40,n,true);
    for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
    return URL.createObjectURL(new Blob([buf], {type:'audio/wav'}));
  }
  function startKeepAlive() {               // older iPhone/iPad only, when audioSession is missing
    if (!IS_APPLE_MOBILE || hasSession || document.hidden) return;
    try {
      if (!keepAlive) {
        keepAlive = document.createElement('audio');
        keepAlive.setAttribute('playsinline', ''); keepAlive.setAttribute('x-webkit-airplay', 'deny');
        keepAlive.preload = 'auto'; keepAlive.loop = true; keepAlive.src = silentWavUrl();
      }
      if (keepAlive.paused) { const p = keepAlive.play(); if (p && p.catch) p.catch(() => {}); }
    } catch {}
  }
  function unlock() {                       // call synchronously from every tap that may play sound
    try { if (hasSession) navigator.audioSession.type = 'playback'; } catch {}
    startKeepAlive();
    if (AC) {
      try {
        if (!ctx) { try { ctx = new AC({latencyHint:'interactive'}); } catch { ctx = new AC(); } }
        if (ctx.state !== 'running') { const r = ctx.resume(); if (r && r.catch) r.catch(() => {}); }
        const silent = ctx.createBufferSource();
        silent.buffer = ctx.createBuffer(1, 1, 22050);
        silent.connect(ctx.destination); silent.start(0);
      } catch (e) { lastError = 'Audio engine: ' + e.message; }
    }
    if ('speechSynthesis' in window && !primed) {         // prepares the device voice for fallback use
      try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); primed = true; } catch {}
    }
  }
  function decode(data) {                   // supports both promise and callback (older Safari) forms
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('decode timed out')), 6000);
      const done = f => v => { clearTimeout(timer); f(v); };
      try {
        const p = ctx.decodeAudioData(data, done(resolve), done(e => reject(e || new Error('decode failed'))));
        if (p && p.catch) p.catch(() => {});
      } catch (e) { clearTimeout(timer); reject(e); }
    });
  }
  function load(word) {
    if (!ctx) return Promise.reject(new Error('Web Audio unavailable'));
    if (buffers.has(word)) return Promise.resolve(buffers.get(word));
    if (pending.has(word)) return pending.get(word);
    const job = fetch(`Audio/${word}.mp3`).then(r => r.ok && !/text\/html/i.test(r.headers.get('content-type') || '') ? r : fetch(`audio/${word}.mp3`))
      .then(r => { if (!r.ok) throw new Error('clip missing (HTTP ' + r.status + ')'); return r.arrayBuffer(); })
      .then(decode)
      .then(buf => { buffers.set(word, buf); return buf; })
      .finally(() => pending.delete(word));
    pending.set(word, job); return job;
  }
  function stop() {
    token++;
    try { source && source.stop(); } catch {}
    source = null;
    try { 'speechSynthesis' in window && speechSynthesis.cancel(); } catch {}
  }
  function speak(word) {
    if (!('speechSynthesis' in window)) return false;
    try {
      const u = new SpeechSynthesisUtterance(word);
      u.lang = 'en-US'; u.rate = 0.8;
      const voices = speechSynthesis.getVoices();
      const v = voices.find(x => /^en[-_]US/i.test(x.lang) && x.localService) || voices.find(x => /^en[-_]US/i.test(x.lang));
      if (v) u.voice = v;
      speechSynthesis.cancel(); speechSynthesis.speak(u);
      return true;
    } catch { return false; }
  }
  async function play(word) {               // resolves to 'clip', 'voice', 'none', or 'stale'
    stop(); const mine = token;
    if (ctx) {
      try {
        if (ctx.state !== 'running') await ctx.resume();
        const buf = await load(word);
        if (mine !== token) return 'stale';
        if (ctx.state !== 'running') await ctx.resume();
        if (ctx.state !== 'running') throw new Error('audio engine is ' + ctx.state);
        source = ctx.createBufferSource(); source.buffer = buf;
        source.playbackRate.value = CLIP_RATE;
        source.connect(ctx.destination); source.start(0);
        lastError = ''; return 'clip';
      } catch (e) { lastError = e && e.message ? e.message : String(e); }
    } else if (!lastError) lastError = 'Web Audio unavailable';
    if (mine !== token) return 'stale';
    return speak(word) ? 'voice' : 'none';
  }
  function preload(words) { if (ctx) words.forEach(w => load(w).catch(() => {})); }
  function wake() {
    if (ctx && ctx.state !== 'running') { const r = ctx.resume(); if (r && r.catch) r.catch(() => {}); }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (keepAlive) keepAlive.pause(); }
    else wake();
  });
  window.addEventListener('pageshow', wake);
  if ('speechSynthesis' in window) { try { speechSynthesis.getVoices(); } catch {} }   // Android loads voices lazily
  return {unlock, play, stop, preload, get lastError() { return lastError; }};
})();

function soundMessage(result) {
  if (result === 'clip' || result === 'stale') return '';
  if (result === 'voice') return 'Using the device voice. Recorded clip problem: ' + Sound.lastError;
  return 'No sound available: ' + Sound.lastError + '. Check the volume and Bluetooth.';
}
async function sayCurrent() {
  if (!match || match.pictureOnly) return;
  const result = await Sound.play(match.words[match.idx][0]);
  if (result !== 'stale') note('audioStatus', soundMessage(result));
}
on('soundTest', 'click', async () => {
  Sound.unlock();
  note('soundResult', 'Playing "cat"...');
  const result = await Sound.play('cat');
  note('soundResult', result === 'clip'
    ? 'Recorded clip played. You should have heard "cat". If not, turn up the device volume and check Bluetooth.'
      + (IS_APPLE_MOBILE ? ' On iPhone, also check the silent switch.' : '')
    : soundMessage(result));
});

/* ---------- Pictures ----------
   Older Android phones and some computers lack newer emoji and show blank boxes.
   Each emoji is tested once; unsupported ones are dropped, and if none remain the
   game shows a speaker so the player listens instead of seeing a blank box. */
const pictureCheck = (() => {
  const cache = new Map();
  let canvas = null, c = null;
  try {
    canvas = document.createElement('canvas'); canvas.width = canvas.height = 32;
    c = canvas.getContext('2d', {willReadFrequently:true});
  } catch {}
  const isEmoji = s => { const cp = s.codePointAt(0); return cp >= 0x1F000 || (cp >= 0x2600 && cp <= 0x27BF) || cp === 0x2B06; };
  function draws(s) {
    if (!c || !isEmoji(s)) return true;
    if (cache.has(s)) return cache.get(s);
    let ok = true;
    try {
      c.clearRect(0, 0, 32, 32);
      c.textBaseline = 'top'; c.fillStyle = '#000';
      c.font = '28px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji","Android Emoji",sans-serif';
      c.fillText(s, 0, 0);
      const d = c.getImageData(0, 0, 32, 32).data;
      ok = false;
      for (let i = 0; i < d.length; i += 4) {       // a real emoji has colour; a blank box is black/grey
        if (d[i + 3] > 40 && (Math.abs(d[i] - d[i + 1]) > 20 || Math.abs(d[i + 1] - d[i + 2]) > 20)) { ok = true; break; }
      }
    } catch { ok = true; }                           // if testing is blocked, assume it draws
    cache.set(s, ok); return ok;
  }
  function split(text) {
    if (window.Intl && Intl.Segmenter) return [...new Intl.Segmenter('en', {granularity:'grapheme'}).segment(text)].map(x => x.segment);
    return text.match(/(?:\p{Extended_Pictographic}(?:\uFE0F)?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F)?)*)|./gsu) || [];
  }
  // Safety check: if even a 2010-era emoji tests as missing, canvas reading is blocked or
  // altered on this browser, so trust the device and show every picture as written.
  let reliable = null;
  const canTest = () => {
    if (reliable === null) { reliable = draws('\u{1F600}'); if (!reliable) cache.clear(); }
    return reliable;
  };
  return text => {
    if (!canTest()) return text;
    const kept = split(text).filter(g => g.trim() && draws(g));
    return kept.length ? kept.join('') : ''; 
  };
})();

/* ---------- Storage ---------- */
function save(key, value) {
  const raw = JSON.stringify(value); memory.set(key, raw);
  try { localStorage.setItem(KEY + key, raw); }
  catch { storageOK = false; note('storageStatus', 'Storage is unavailable. Scores only last while this page stays open.'); }
  return storageOK;
}
function read(key, fallback) {
  try {
    const raw = memory.has(key) ? memory.get(key) : localStorage.getItem(KEY + key);
    return raw === null || raw === undefined ? fallback : JSON.parse(raw);
  } catch { return fallback; }
}

/* ---------- Setup ---------- */
function show(id, focus) {
  for (const s of ['setup','game','results','leaderboard']) $(s).hidden = s !== id;
  if (focus) { try { $(focus).focus({preventScroll:true}); } catch { $(focus).focus(); } }
  window.scrollTo(0, 0);
}
function focusQuiet(el) { if (!el) return; try { el.focus({preventScroll:true}); } catch { el.focus(); } }
function pressGroup(id, data, selected) {
  for (const el of $(id).querySelectorAll('button')) el.setAttribute('aria-pressed', String(el.dataset[data] === selected));
}
const poolLabel = p => p === 'all' ? 'All vowels mixed' : 'Short ' + p.toUpperCase();
const poolWords = (p, pictureOnly = $('pictureOnly').checked) => WORDS.filter(([w]) =>
  (p === 'all' || w[1] === p) && (!pictureOnly || has(PICTURES, w)));
// Avoid offering visually interchangeable targets together in picture-only play.
const PICTURE_CONFLICTS = [['cup','mug'], ['cab','van'], ['pin','tag']];
const distinctPictures = (a,b) => !PICTURE_CONFLICTS.some(pair => pair.includes(a) && pair.includes(b));
function shuffle(items) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
/* Four choices: the answer plus near spellings that differ by one letter
   (look-alike or sound-alike), preferring real words; order fully shuffled. */
function choicesFor(word) {
  const allowed = w => !match.pictureOnly || distinctPictures(word,w);
  const near = shuffle(WORDS.map(([w]) => w).filter(w => allowed(w) && w !== word && [...w].filter((c, i) => c !== word[i]).length === 1));
  const used = new Set([word]);
  for (const i of shuffle([0, 1, 2])) { const c = near.find(w => w[i] !== word[i] && !used.has(w)); if (c) used.add(c); }
  for (const w of near) { if (used.size === 4) break; used.add(w); }
  for (const i of shuffle([0, 1, 2])) {
    for (const letter of shuffle(i === 1 ? 'aeiou' : 'bdgfhlmnprstvz')) {
      if (used.size === 4) break;
      const candidate = word.slice(0, i) + letter + word.slice(i + 1);
      if (allowed(candidate)) used.add(candidate);
    }
  }
  return shuffle(used);
}
function readCount() {                     // number inputs behave differently across devices; parse the text
  const t = String($('count').value).trim();
  return /^\d+$/.test(t) ? Number(t) : NaN;
}
function updateSetup(adjust = false) {
  const count = $('count'), max = poolWords(pool).length;
  count.max = max;
  if (adjust && readCount() > max) count.value = max;
  $('limit').textContent = `1 to ${max} words available in this group.`;
  pressGroup('modeButtons', 'mode', mode); pressGroup('poolButtons', 'pool', pool);
}
function selectGroup(id, attr, fn) {
  on(id, 'click', e => { const b = e.target.closest('button'); if (b && b.dataset[attr]) fn(b.dataset[attr]); });
}
selectGroup('modeButtons', 'mode', v => { mode = v; updateSetup(); });
selectGroup('poolButtons', 'pool', v => { pool = v; updateSetup(true); note('setupStatus', ''); });
on('pictureOnly', 'change', () => { updateSetup(true); note('setupStatus', ''); });
on('count', 'input', () => note('setupStatus', ''));
const pref = read('settings', {}) || {};
if (has(MODES, pref.mode)) mode = pref.mode;
if (POOLS.includes(pref.pool)) pool = pref.pool;
if (typeof pref.nickname === 'string') $('nickname').value = pref.nickname;
if (Number.isInteger(pref.count) && pref.count > 0) $('count').value = pref.count;
if (pref.retry === 'retry') $('retry').value = 'retry';
if (typeof pref.pause === 'boolean') $('pause').checked = pref.pause;
$('pictureOnly').checked = pref.pictureOnly === true;
updateSetup(true);

/* ---------- Timer ---------- */
const elapsed = () => match ? match.bank + (match.started === null ? 0 : performance.now() - match.started) : 0;
function freeze() { if (match) { match.bank = elapsed(); match.started = null; } }
function resume() { if (match && match.started === null) match.started = performance.now(); }
function timeLabel(ms) {
  const t = Math.max(0, Math.floor(ms / 100));
  return `${Math.floor(t / 600)}:${String(Math.floor(t / 10) % 60).padStart(2, '0')}.${t % 10}`;
}
function drawTime() { $('clock').textContent = timeLabel(elapsed()); }
function runClock() { drawTime(); frame = requestAnimationFrame(runClock); }
const accuracy = s => (s.first / s.count * 100).toLocaleString('en-US', {maximumFractionDigits:1}) + '%';
const pace = s => (s.ms / s.count / 1000).toFixed(2) + ' sec/question';

/* ---------- Game ---------- */
function begin() {
  const pictureOnly = $('pictureOnly').checked;
  if (!pictureOnly) Sound.unlock();
  else Sound.stop();
  const count = readCount(), options = poolWords(pool);
  if (!Number.isInteger(count) || count < 1 || count > options.length) {
    show('setup', 'count'); note('setupStatus', `Enter a whole number from 1 to ${options.length}.`); return;
  }
  const settings = {mode, pool, count, pictureOnly, retry:$('retry').value, pause:$('pause').checked, nickname:$('nickname').value.trim().slice(0, 24)};
  save('settings', settings);
  match = Object.assign({}, settings, {name:settings.nickname || 'Player', words:shuffle(options).slice(0, count), idx:0,
    tries:0, first:0, recovered:0, missed:0, bank:0, started:null, phase:'answer', wrongChoices:[], reveal:false});
  $('roundTitle').textContent = MODES[mode];
  note('setupStatus', ''); show('game', 'roundTitle');
  nextPrompt(); cancelAnimationFrame(frame); runClock();
}
function drawScore() { $('score').textContent = `${match.first + match.recovered} correct`; }
function setPhase(phase) {
  match.phase = phase;
  const active = phase === 'answer';
  $('answer').readOnly = !active; $('check').disabled = !active;
  for (const b of $('choices').querySelectorAll('button')) {
    const wrong = match.wrongChoices.includes(b.dataset.word);
    const correct = match.reveal && b.dataset.word === match.words[match.idx][0];
    b.disabled = !active || wrong;
    b.classList.toggle('miss-choice', wrong);
    b.classList.toggle('correct-choice', correct);
    b.setAttribute('aria-label', b.dataset.word + (correct ? ', correct answer' : wrong ? ', incorrect' : ''));
  }
  $('continue').hidden = active;
  $('continue').textContent = phase === 'retry' ? 'Try Again' : match.idx + 1 === match.count ? 'See Results' : 'Next Word';
}
function nextPrompt() {
  const [word, picture] = match.words[match.idx];
  match.tries = 0; match.wrongChoices = []; match.reveal = false;
  const prompt = $('prompt');
  const path = PICTURES[word];
  if (path) {
    const image = document.createElement('img');
    image.alt = ''; image.src = path;
    image.addEventListener('error', () => {
      if (prompt.contains(image)) prompt.textContent = match.pictureOnly ? 'Picture unavailable' : (pictureCheck(picture) || '');
    });
    prompt.replaceChildren(image);
  } else prompt.textContent = pictureCheck(picture);
  prompt.hidden = !path && !prompt.textContent;
  $('hear').hidden = match.pictureOnly;
  note('audioStatus', '');
  $('progress').textContent = `${match.idx + 1} / ${match.count}`;
  drawScore(); $('answer').value = '';
  $('typeForm').hidden = match.mode !== 'type'; $('choices').hidden = match.mode !== 'pick';
  $('choices').replaceChildren();
  if (match.mode === 'pick') for (const value of choicesFor(word)) {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.word = value; b.textContent = value; $('choices').append(b);
  }
  $('feedback').className = ''; $('feedback').textContent = '';
  setPhase('answer'); resume(); drawTime();
  if (!match.pictureOnly) {
    sayCurrent();
    Sound.preload(match.words.slice(match.idx + 1, match.idx + 3).map(w => w[0]));
  }
}
function answer(value) {
  if (!match || match.phase !== 'answer') return;
  const guess = value.trim().toLowerCase(), word = match.words[match.idx][0], fb = $('feedback');
  if (!/^[a-z]{3}$/.test(guess)) { fb.className = 'wrong'; fb.textContent = 'Enter three letters before checking.'; return; }
  if (guess === word) {
    if (match.tries === 0) match.first++; else match.recovered++;
    fb.className = 'right'; fb.textContent = match.tries ? 'Correct on the retry!' : 'Correct!';
    match.reveal = true;
    freeze(); setPhase('next'); drawScore();
  } else {
    match.tries++; match.wrongChoices.push(guess);
    if (match.pause) freeze();
    fb.className = 'wrong';
    if (match.retry === 'retry' && match.tries === 1) { fb.textContent = 'Not quite. Try once more.'; setPhase('retry'); }
    else { match.missed++; match.reveal = true; fb.textContent = `The correct spelling is ${word}.`; setPhase('next'); }
  }
  drawTime(); focusQuiet($('continue'));
}
on('start', 'click', begin); on('again', 'click', begin);
on('hear', 'click', () => { Sound.unlock(); sayCurrent(); });
on('typeForm', 'submit', e => { e.preventDefault(); answer($('answer').value); });
selectGroup('choices', 'word', answer);
on('continue', 'click', () => {
  if (!match) return;
  if (!match.pictureOnly) Sound.unlock();
  if (match.phase === 'retry') {
    $('answer').value = ''; $('feedback').textContent = ''; setPhase('answer'); resume();
    if (match.mode === 'type') focusQuiet($('answer'));
    else focusQuiet($('choices').querySelector('button:not(:disabled)'));
  } else if (match.phase === 'next') {
    if (match.idx + 1 === match.count) finish();
    else {
      match.idx++; nextPrompt();
      if (match.mode === 'type') focusQuiet($('answer'));
      else focusQuiet($('choices').querySelector('button'));
    }
  }
});
on('exit', 'click', () => {
  if (!confirm('End this round without saving a score?')) return;
  Sound.stop(); cancelAnimationFrame(frame); match = null; show('setup', 'start');
});
on('menu', 'click', () => show('setup', 'start'));

/* ---------- Scores ---------- */
function scores() {
  const list = read('scores', []);
  return Array.isArray(list) ? list.filter(s => s && has(MODES, s.mode) && POOLS.includes(s.pool) &&
    ['hard','retry'].includes(s.retry) && typeof s.pause === 'boolean' && typeof s.name === 'string' &&
    Number.isInteger(s.count) && s.count >= MIN_RANK && Number.isInteger(s.first) && s.first >= 0 && s.first <= s.count &&
    Number.isFinite(s.ms) && s.ms >= 0 && Number.isFinite(s.date)) : [];
}
function finish() {
  freeze(); Sound.stop(); cancelAnimationFrame(frame);
  const {name, mode, pool, count, pictureOnly, retry, pause, first, recovered, missed, bank:ms} = match;
  const s = {name, mode, pool, count, pictureOnly, retry, pause, first, recovered, missed, ms, date:Date.now()};
  const ranked = count >= MIN_RANK;
  const persisted = ranked && save('scores', [...scores(), s]);
  const lines = [`${accuracy(s)} first-try accuracy`, `${first} first try / ${recovered} on retry / ${missed} missed`,
    `${timeLabel(ms)} total / ${pace(s)}`,
    ranked ? (persisted ? 'Score saved on this device.' : 'Score saved for this session only.') : `Practice round. Play ${MIN_RANK} or more words for a ranked score.`];
  $('resultStats').replaceChildren(...lines.map((line, i) => { const p = document.createElement(i === 0 ? 'strong' : 'p'); p.textContent = line; return p; }));
  show('results', 'resultTitle');
}
const ruleKey = s => `${s.retry}:${s.pause ? 1 : 0}`;
function rankedScores() {
  return scores().filter(s => s.mode === boardMode && !!s.pictureOnly === $('boardPictures').checked && ruleKey(s) === $('boardRules').value)
    .sort((a, b) => b.first * a.count - a.first * b.count || a.ms / a.count - b.ms / b.count || b.count - a.count || a.date - b.date).slice(0, 20);
}
const rowText = (s, i) => `#${i + 1} ${s.name} | ${accuracy(s)} | ${pace(s)}`;
const detailsText = s => `${poolLabel(s.pool)} | ${s.count} questions | ${timeLabel(s.ms)} total | ${s.missed} missed | ${s.recovered} recovered | ${new Date(s.date).toLocaleDateString()}`;
function renderBoard() {
  pressGroup('boardTabs', 'mode', boardMode);
  const list = rankedScores();
  $('rankings').replaceChildren(...list.map((s, i) => {
    const li = document.createElement('li'), top = document.createElement('strong'), d = document.createElement('small');
    top.textContent = rowText(s, i); d.textContent = detailsText(s); li.append(top, d); return li;
  }));
  $('emptyBoard').hidden = !!list.length; $('saveBoard').disabled = !list.length; $('clearBoard').disabled = !scores().length;
}
function openBoard(from) {
  returnTo = from;
  const src = from === 'results' && match ? match : {mode, retry:$('retry').value, pause:$('pause').checked};
  boardMode = src.mode; $('boardRules').value = ruleKey(src);
  $('boardPictures').checked = from === 'results' && match ? match.pictureOnly : $('pictureOnly').checked;
  note('boardMessage', ''); renderBoard(); show('leaderboard', 'boardTitle');
}
on('openBoard', 'click', () => openBoard('setup')); on('resultBoard', 'click', () => openBoard('results'));
on('closeBoard', 'click', () => show(returnTo, returnTo === 'setup' ? 'openBoard' : 'resultBoard'));
selectGroup('boardTabs', 'mode', v => { boardMode = v; renderBoard(); });
on('boardRules', 'change', renderBoard);
on('boardPictures', 'change', renderBoard);
on('clearBoard', 'click', () => {
  if (!confirm('Clear all Alphabet Arcade scores on this device? This cannot be undone.')) return;
  const ok = save('scores', []); renderBoard();
  note('boardMessage', ok ? 'Leaderboard cleared.' : 'Session scores cleared; persistent storage is unavailable.');
});
on('saveBoard', 'click', () => {
  const list = rankedScores(); if (!list.length) return;
  const canvas = document.createElement('canvas'); canvas.width = 1000; canvas.height = 152 + list.length * 78;
  const c = canvas.getContext('2d'); if (!c) { note('boardMessage', 'Picture export is unavailable.'); return; }
  c.fillStyle = '#13182a'; c.fillRect(0, 0, canvas.width, canvas.height);
  c.fillStyle = '#fafbff'; c.font = 'bold 34px system-ui, sans-serif'; c.fillText('Alphabet Arcade Leaderboard', 30, 52);
  c.font = '22px system-ui, sans-serif'; c.fillText(`${MODES[boardMode]} | ${$('boardPictures').checked ? 'Pictures only' : 'With audio'} | ${$('boardRules').selectedOptions[0].text}`, 30, 91, 940);
  list.forEach((s, i) => {
    const y = 114 + i * 78;
    c.fillStyle = '#202939'; c.fillRect(28, y, 944, 70);
    c.fillStyle = '#fafbff'; c.font = 'bold 23px system-ui, sans-serif'; c.fillText(rowText(s, i), 42, y + 29, 912);
    c.fillStyle = '#b1bbcc'; c.font = '19px system-ui, sans-serif'; c.fillText(detailsText(s), 42, y + 55, 912);
  });
  canvas.toBlob(async blob => {
    if (!blob) { note('boardMessage', 'Picture export is unavailable.'); return; }
    const name = 'alphabet-arcade-leaderboard.png';
    try {                                   // phones: share sheet lets you Save Image to Photos
      const file = new File([blob], name, {type:'image/png'});
      if (navigator.canShare && navigator.canShare({files:[file]})) { await navigator.share({files:[file], title:'Alphabet Arcade Leaderboard'}); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    note('boardMessage', 'Leaderboard picture created. Check Downloads or the browser\u2019s download list.');
  }, 'image/png');
});

/* ---------- Offline / updates ---------- */
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const hadController = !!navigator.serviceWorker.controller;
  const ready = () => { $('offline').textContent = 'Offline ready | Alphabet Arcade ' + APP_VERSION; };
  if (hadController) ready();
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !reloaded && !match) { reloaded = true; location.reload(); }   // never interrupt a round
    else ready();
  });
  navigator.serviceWorker.register('./sw.js', {updateViaCache:'none'})
    .then(reg => reg.update().catch(() => {}))
    .catch(() => { $('offline').textContent = 'Offline setup is unavailable. Open from the published HTTPS site.'; });
} else {
  $('offline').textContent = 'Publish over HTTPS to enable Home Screen offline play.';
}
