'use strict';
const APP_VERSION = 'v1.1';
const $ = id => document.getElementById(id);
const MODES = {type:'Type the Word', pick:'Pick the Spelling'};
const MIN_RANK = 10;
const KEY = 'alphabet-arcade-v1:' + new URL('./', location.href).pathname + ':';
const memory = new Map();
let storageOK = true;
let mode = 'type', pool = 'all', match = null, boardMode = 'type', returnTo = 'setup', frame = 0;
const on = (id, name, fn) => $(id).addEventListener(name, fn);
function note(id, text) { const el = $(id); el.textContent = text; el.hidden = !text; }

/* ---------- Sound ----------
   iPad Safari is strict about audio: it must be unlocked inside a tap, and
   media-element playback through an offline service worker is unreliable.
   Recorded clips are therefore fetched as data and played with Web Audio.
   If a clip cannot be decoded, the device's built-in voice says the word. */
const Sound = (() => {
  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx = null, source = null, token = 0, lastError = '';
  const buffers = new Map(), pending = new Map();

  function unlock() {               // call synchronously from every tap that may play sound
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
    if (AC) {
      try {
        if (!ctx) ctx = new AC();
        if (ctx.state !== 'running') ctx.resume().catch(() => {});
        const silent = ctx.createBufferSource();
        silent.buffer = ctx.createBuffer(1, 1, 22050);
        silent.connect(ctx.destination); silent.start(0);
      } catch (e) { lastError = 'Audio engine: ' + e.message; }
    }
    if ('speechSynthesis' in window && !unlock.spoke) {   // primes the device voice for fallback use
      try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); unlock.spoke = true; } catch {}
    }
  }
  function decode(data) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('decode timed out')), 5000);
      const done = f => v => { clearTimeout(timer); f(v); };
      const p = ctx.decodeAudioData(data, done(resolve), done(e => reject(e || new Error('decode failed'))));
      if (p && p.catch) p.catch(() => {});
    });
  }
  function load(word) {
    if (!ctx) return Promise.reject(new Error('Web Audio unavailable'));
    if (buffers.has(word)) return Promise.resolve(buffers.get(word));
    if (pending.has(word)) return pending.get(word);
    const job = fetch(`audio/${word}.mp3`)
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
    const u = new SpeechSynthesisUtterance(word);
    u.lang = 'en-US'; u.rate = 0.8;
    const v = speechSynthesis.getVoices().find(x => /^en[-_]US/i.test(x.lang) && x.localService);
    if (v) u.voice = v;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
    return true;
  }
  async function play(word) {      // resolves to 'clip', 'voice', 'none', or 'stale'
    stop(); const mine = token;
    if (ctx) {
      try {
        if (ctx.state !== 'running') await ctx.resume();
        const buf = await load(word);
        if (mine !== token) return 'stale';
        if (ctx.state !== 'running') throw new Error('audio engine is ' + ctx.state);
        source = ctx.createBufferSource(); source.buffer = buf;
        source.connect(ctx.destination); source.start(0);
        lastError = ''; return 'clip';
      } catch (e) { lastError = e && e.message ? e.message : String(e); }
    } else if (!lastError) lastError = 'Web Audio unavailable';
    if (mine !== token) return 'stale';
    return speak(word) ? 'voice' : 'none';
  }
  function preload(words) { if (ctx) words.forEach(w => load(w).catch(() => {})); }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); });
  return {unlock, play, stop, preload, get lastError() { return lastError; }, get state() { return ctx ? ctx.state : 'none'; }};
})();

function soundMessage(result) {
  if (result === 'clip' || result === 'stale') return '';
  if (result === 'voice') return 'Using the iPad voice. Recorded clip problem: ' + Sound.lastError;
  return 'No sound available: ' + Sound.lastError + '. Check volume and Bluetooth.';
}
async function sayCurrent() {
  if (!match) return;
  const result = await Sound.play(match.words[match.idx][0]);
  if (result !== 'stale') note('audioStatus', soundMessage(result));
}
on('soundTest', 'click', async () => {
  Sound.unlock();
  note('soundResult', 'Playing "cat"...');
  const result = await Sound.play('cat');
  note('soundResult', result === 'clip' ? 'Recorded clip played. You should have heard "cat". If not, turn up the iPad volume and check Bluetooth.'
    : soundMessage(result));
});

/* ---------- Storage ---------- */
function save(key, value) {
  const raw = JSON.stringify(value); memory.set(key, raw);
  try { localStorage.setItem(KEY + key, raw); }
  catch { storageOK = false; note('storageStatus', 'Storage is unavailable. Scores only last while this page stays open.'); }
  return storageOK;
}
function read(key, fallback) {
  try { const raw = memory.get(key) ?? localStorage.getItem(KEY + key); return raw === null ? fallback : JSON.parse(raw); }
  catch { return fallback; }
}

/* ---------- Setup ---------- */
function show(id, focus) {
  for (const s of ['setup','game','results','leaderboard']) $(s).hidden = s !== id;
  if (focus) $(focus).focus({preventScroll:true});
  window.scrollTo(0, 0);
}
function pressGroup(id, data, selected) {
  for (const el of $(id).querySelectorAll('button')) el.setAttribute('aria-pressed', String(el.dataset[data] === selected));
}
const poolLabel = p => p === 'all' ? 'All vowels mixed' : 'Short ' + p.toUpperCase();
const poolWords = p => WORDS.filter(([w]) => p === 'all' || w[1] === p);
function shuffle(items) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
/* Four choices: the answer plus near spellings that differ by one letter
   (look-alike or sound-alike), preferring real words; order fully shuffled. */
function choicesFor(word) {
  const near = shuffle(WORDS.map(([w]) => w).filter(w => w !== word && [...w].filter((c, i) => c !== word[i]).length === 1));
  const used = new Set([word]);
  for (const i of shuffle([0, 1, 2])) { const c = near.find(w => w[i] !== word[i] && !used.has(w)); if (c) used.add(c); }
  for (const w of near) { if (used.size === 4) break; used.add(w); }
  for (const i of shuffle([0, 1, 2])) {
    for (const letter of shuffle(i === 1 ? 'aeiou' : 'bdgfhlmnprstvz')) {
      if (used.size === 4) break;
      used.add(word.slice(0, i) + letter + word.slice(i + 1));
    }
  }
  return shuffle(used);
}
function updateSetup(adjust = false) {
  const count = $('count'), max = poolWords(pool).length;
  count.max = max;
  if (adjust && count.valueAsNumber > max) count.value = max;
  $('limit').textContent = `1 to ${max} words available in this group.`;
  pressGroup('modeButtons', 'mode', mode); pressGroup('poolButtons', 'pool', pool);
}
function selectGroup(id, attr, fn) {
  on(id, 'click', e => { const b = e.target.closest('button'); if (b && b.dataset[attr]) fn(b.dataset[attr]); });
}
selectGroup('modeButtons', 'mode', v => { mode = v; updateSetup(); });
selectGroup('poolButtons', 'pool', v => { pool = v; updateSetup(true); note('setupStatus', ''); });
on('count', 'input', () => note('setupStatus', ''));
const pref = read('settings', {}) || {};
if (Object.hasOwn(MODES, pref.mode)) mode = pref.mode;
if (['all','a','e','i','o','u'].includes(pref.pool)) pool = pref.pool;
if (typeof pref.nickname === 'string') $('nickname').value = pref.nickname;
if (Number.isInteger(pref.count) && pref.count > 0) $('count').value = pref.count;
if (pref.retry === 'retry') $('retry').value = 'retry';
if (typeof pref.pause === 'boolean') $('pause').checked = pref.pause;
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
  Sound.unlock();
  const count = $('count').valueAsNumber, options = poolWords(pool);
  if (!Number.isInteger(count) || count < 1 || count > options.length) {
    show('setup', 'count'); note('setupStatus', `Enter a whole number from 1 to ${options.length}.`); return;
  }
  const settings = {mode, pool, count, retry:$('retry').value, pause:$('pause').checked, nickname:$('nickname').value.trim().slice(0, 24)};
  save('settings', settings);
  match = {...settings, name:settings.nickname || 'Player', words:shuffle(options).slice(0, count), idx:0,
    tries:0, first:0, recovered:0, missed:0, bank:0, started:null, phase:'answer', wrongChoice:null};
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
    b.disabled = !active || b.dataset.word === match.wrongChoice;
    b.classList.toggle('miss-choice', b.dataset.word === match.wrongChoice);
  }
  $('continue').hidden = active;
  $('continue').textContent = phase === 'retry' ? 'Try Again' : match.idx + 1 === match.count ? 'See Results' : 'Next Word';
}
function nextPrompt() {
  const [word, picture] = match.words[match.idx];
  match.tries = 0; match.wrongChoice = null;
  $('prompt').textContent = picture;
  $('progress').textContent = `${match.idx + 1} / ${match.count}`;
  drawScore(); $('answer').value = '';
  $('typeForm').hidden = match.mode !== 'type'; $('choices').hidden = match.mode !== 'pick';
  $('choices').replaceChildren();
  if (match.mode === 'pick') for (const value of choicesFor(word)) {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.word = value; b.textContent = value; $('choices').append(b);
  }
  $('feedback').className = ''; $('feedback').textContent = '';
  setPhase('answer'); resume(); drawTime();
  sayCurrent();
  Sound.preload(match.words.slice(match.idx + 1, match.idx + 3).map(w => w[0]));
}
function answer(value) {
  if (!match || match.phase !== 'answer') return;
  const guess = value.trim().toLowerCase(), word = match.words[match.idx][0], fb = $('feedback');
  if (!/^[a-z]{3}$/.test(guess)) { fb.className = 'wrong'; fb.textContent = 'Enter three letters before checking.'; return; }
  if (guess === word) {
    if (match.tries === 0) match.first++; else match.recovered++;
    fb.className = 'right'; fb.textContent = match.tries ? 'Correct on the retry!' : 'Correct!';
    freeze(); setPhase('next'); drawScore();
  } else {
    match.tries++; match.wrongChoice = guess;
    if (match.pause) freeze();
    fb.className = 'wrong';
    if (match.retry === 'retry' && match.tries === 1) { fb.textContent = 'Not quite. Listen again or try once more.'; setPhase('retry'); }
    else { match.missed++; fb.textContent = `The correct spelling is ${word}.`; setPhase('next'); }
  }
  drawTime(); $('continue').focus({preventScroll:true});
}
on('start', 'click', begin); on('again', 'click', begin);
on('hear', 'click', () => { Sound.unlock(); sayCurrent(); });
on('typeForm', 'submit', e => { e.preventDefault(); answer($('answer').value); });
selectGroup('choices', 'word', answer);
on('continue', 'click', () => {
  if (!match) return;
  Sound.unlock();
  if (match.phase === 'retry') {
    $('answer').value = ''; $('feedback').textContent = ''; setPhase('answer'); resume();
    if (match.mode === 'type') $('answer').focus({preventScroll:true});
    else $('choices').querySelector('button:not(:disabled)')?.focus({preventScroll:true});
  } else if (match.phase === 'next') {
    if (match.idx + 1 === match.count) finish();
    else {
      match.idx++; nextPrompt();
      if (match.mode === 'type') $('answer').focus({preventScroll:true});
      else $('choices').querySelector('button')?.focus({preventScroll:true});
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
  return Array.isArray(list) ? list.filter(s => s && Object.hasOwn(MODES, s.mode) && ['all','a','e','i','o','u'].includes(s.pool) &&
    ['hard','retry'].includes(s.retry) && typeof s.pause === 'boolean' && typeof s.name === 'string' &&
    Number.isInteger(s.count) && s.count >= MIN_RANK && Number.isInteger(s.first) && s.first >= 0 && s.first <= s.count &&
    Number.isFinite(s.ms) && s.ms >= 0 && Number.isFinite(s.date)) : [];
}
function finish() {
  freeze(); Sound.stop(); cancelAnimationFrame(frame);
  const {name, mode, pool, count, retry, pause, first, recovered, missed, bank:ms} = match;
  const s = {name, mode, pool, count, retry, pause, first, recovered, missed, ms, date:Date.now()};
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
  return scores().filter(s => s.mode === boardMode && ruleKey(s) === $('boardRules').value)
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
  note('boardMessage', ''); renderBoard(); show('leaderboard', 'boardTitle');
}
on('openBoard', 'click', () => openBoard('setup')); on('resultBoard', 'click', () => openBoard('results'));
on('closeBoard', 'click', () => show(returnTo, returnTo === 'setup' ? 'openBoard' : 'resultBoard'));
selectGroup('boardTabs', 'mode', v => { boardMode = v; renderBoard(); });
on('boardRules', 'change', renderBoard);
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
  c.fillStyle = '#fafbff'; c.font = 'bold 34px system-ui'; c.fillText('Alphabet Arcade Leaderboard', 30, 52);
  c.font = '22px system-ui'; c.fillText(`${MODES[boardMode]} | ${$('boardRules').selectedOptions[0].text}`, 30, 91, 940);
  list.forEach((s, i) => {
    const y = 114 + i * 78;
    c.fillStyle = '#202939'; c.fillRect(28, y, 944, 70);
    c.fillStyle = '#fafbff'; c.font = 'bold 23px system-ui'; c.fillText(rowText(s, i), 42, y + 29, 912);
    c.fillStyle = '#b1bbcc'; c.font = '19px system-ui'; c.fillText(detailsText(s), 42, y + 55, 912);
  });
  const a = document.createElement('a'); a.href = canvas.toDataURL('image/png'); a.download = 'alphabet-arcade-leaderboard.png';
  document.body.append(a); a.click(); a.remove();
});

/* ---------- Offline / updates ---------- */
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const hadController = !!navigator.serviceWorker.controller;
  const ready = () => { $('offline').textContent = 'Offline ready | Alphabet Arcade ' + APP_VERSION; };
  if (hadController) ready();
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !reloaded) { reloaded = true; location.reload(); }   // switch an older install to this version
    else ready();
  });
  navigator.serviceWorker.register('./sw.js', {updateViaCache:'none'})
    .then(reg => reg.update().catch(() => {}))
    .catch(() => { $('offline').textContent = 'Offline setup is unavailable. Open from the published HTTPS site.'; });
} else {
  $('offline').textContent = 'Publish over HTTPS to enable Home Screen offline play.';
}
