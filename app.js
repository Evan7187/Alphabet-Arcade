'use strict';
const $ = id => document.getElementById(id);
const MODES = {type:'Type the Word',pick:'Pick the Spelling'};
const MIN_RANK = 10;
const KEY = 'alphabet-arcade-v1:' + new URL('./', location.href).pathname + ':';
const memory = new Map();
const voice = $('voice');
let storageOK = true;
let mode = 'type', pool = 'all', match = null, boardMode = 'type', returnTo = 'setup', soundToken = 0;
let frame = 0;
const on = (id, name, fn) => $(id).addEventListener(name, fn);
function note(id, text) { const el = $(id); el.textContent = text; el.hidden = !text; }
function save(key, value) {
  const raw = JSON.stringify(value); memory.set(key, raw);
  try { localStorage.setItem(KEY + key, raw); }
  catch { storageOK = false; note('storageStatus','Storage is unavailable. Scores only last while this page stays open.'); }
  return storageOK;
}
function read(key, fallback) {
  try {
    const raw = memory.get(key) ?? localStorage.getItem(KEY + key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch { return fallback; }
}
function show(id, focus) {
  for (const screen of ['setup','game','results','leaderboard']) $(screen).hidden = screen !== id;
  if (focus) $(focus).focus({preventScroll:true});
  window.scrollTo(0,0);
}
function pressGroup(id, data, selected) {
  for (const el of $(id).querySelectorAll('button')) el.setAttribute('aria-pressed',String(el.dataset[data] === selected));
}
function poolLabel(p) { return p === 'all' ? 'All vowels mixed' : 'Short ' + p.toUpperCase(); }
function poolWords(p) { return WORDS.filter(([word]) => p === 'all' || word[1] === p); }
function shuffle(items) {
  const copy = [...items];
  for (let i=copy.length-1;i>0;i--) {
    const j = Math.floor(Math.random()*(i+1)); [copy[i],copy[j]] = [copy[j],copy[i]];
  }
  return copy;
}
function choicesFor(word) {
  const near = shuffle(WORDS.map(([w]) => w).filter(w => w !== word && [...w].filter((c,i) => c !== word[i]).length === 1));
  const used = new Set([word]);
  for (const i of shuffle([0,1,2])) {
    const candidate = near.find(w => w[i] !== word[i] && !used.has(w));
    if (candidate) used.add(candidate);
  }
  for (const option of near) { if (used.size === 4) break; used.add(option); }
  // Use one-letter CVC nonwords only if the real-word bank lacks enough neighbors.
  for (const i of shuffle([0,1,2])) {
    for (const letter of shuffle(i === 1 ? 'aeiou' : 'bdgfhlmnprstvz')) {
      if (used.size === 4) break;
      used.add(word.slice(0,i) + letter + word.slice(i+1));
    }
  }
  return shuffle(used);
}
function updateSetup(adjust = false) {
  const count = $('count'), max = poolWords(pool).length;
  count.max = max;
  if (adjust && count.valueAsNumber > max) count.value = max;
  $('limit').textContent = `1 to ${max} words available in this group.`;
  pressGroup('modeButtons','mode',mode);
  pressGroup('poolButtons','pool',pool);
}
function selectGroup(id, attr, fn) {
  on(id,'click',e => { const button = e.target.closest('button'); if (button && button.dataset[attr]) fn(button.dataset[attr]); });
}
selectGroup('modeButtons','mode',value => { mode=value; updateSetup(); });
selectGroup('poolButtons','pool',value => { pool=value; updateSetup(true); note('setupStatus',''); });
on('count','input',() => note('setupStatus',''));
const pref = read('settings',{}) || {};
if (Object.hasOwn(MODES,pref.mode)) mode=pref.mode;
if (['all','a','e','i','o','u'].includes(pref.pool)) pool=pref.pool;
if (typeof pref.nickname === 'string') $('nickname').value=pref.nickname;
if (Number.isInteger(pref.count) && pref.count > 0) $('count').value=pref.count;
if (pref.retry === 'retry') $('retry').value='retry';
if (typeof pref.pause === 'boolean') $('pause').checked=pref.pause;
updateSetup(true);
function elapsed() { return match ? match.bank + (match.started === null ? 0 : performance.now() - match.started) : 0; }
function freeze() { if (match) { match.bank=elapsed(); match.started=null; } }
function resume() { if (match && match.started === null) match.started=performance.now(); }
function timeLabel(ms) {
  const t = Math.max(0,Math.floor(ms/100));
  return `${Math.floor(t/600)}:${String(Math.floor(t/10)%60).padStart(2,'0')}.${t%10}`;
}
function drawTime() { $('clock').textContent=timeLabel(elapsed()); }
function runClock() { drawTime(); frame=requestAnimationFrame(runClock); }
function accuracy(stat) { return (stat.first/stat.count*100).toLocaleString('en-US',{maximumFractionDigits:1}) + '%'; }
function pace(stat) { return (stat.ms/stat.count/1000).toFixed(2) + ' sec/question'; }
function stopAudio() { soundToken++; voice.pause(); }
function playWord() {
  if (!match) return;
  const token=++soundToken, word=match.words[match.idx][0];
  const path = new URL(`audio/${word}.mp3`, location.href).href;
  note('audioStatus','');
  if (voice.src !== path) voice.src=path;
  else { try { voice.currentTime=0; } catch {} }
  voice.play().catch(err => {
    if (token === soundToken && err.name !== 'AbortError') note('audioStatus','Audio did not start. Tap Hear Again.');
  });
}
function begin() {
  const count=$('count').valueAsNumber, options=poolWords(pool);
  if (!Number.isInteger(count) || count < 1 || count > options.length) {
    show('setup','count'); note('setupStatus',`Enter a whole number from 1 to ${options.length}.`); return;
  }
  const settings = {mode,pool,count,retry:$('retry').value,pause:$('pause').checked,nickname:$('nickname').value.trim().slice(0,24)};
  save('settings',settings);
  match = {...settings, name:settings.nickname || 'Player', words:shuffle(options).slice(0,count), idx:0,
    tries:0, first:0, recovered:0, missed:0, bank:0, started:null, phase:'answer', wrongChoice:null};
  $('roundTitle').textContent=MODES[mode];
  note('setupStatus',''); show('game','roundTitle');
  nextPrompt(); cancelAnimationFrame(frame); runClock();
}
function drawScore() { $('score').textContent=`${match.first + match.recovered} correct`; }
function setPhase(phase) {
  match.phase=phase;
  const active = phase === 'answer';
  $('answer').readOnly=!active; $('check').disabled=!active;
  for (const b of $('choices').querySelectorAll('button')) {
    b.disabled=!active || b.dataset.word === match.wrongChoice;
    b.classList.toggle('miss-choice',b.dataset.word === match.wrongChoice);
  }
  const advance = $('continue');
  advance.hidden=active;
  advance.textContent=phase === 'retry' ? 'Try Again' : match.idx + 1 === match.count ? 'See Results' : 'Next Word';
}
function nextPrompt() {
  const [word,picture]=match.words[match.idx];
  match.tries=0; match.wrongChoice=null;
  $('prompt').textContent=picture;
  $('progress').textContent=`${match.idx+1} / ${match.count}`;
  drawScore(); $('answer').value='';
  $('typeForm').hidden=match.mode !== 'type'; $('choices').hidden=match.mode !== 'pick';
  $('choices').replaceChildren();
  if (match.mode === 'pick') for (const value of choicesFor(word)) {
    const button=document.createElement('button'); button.type='button'; button.dataset.word=value;
    button.textContent=value; $('choices').append(button);
  }
  $('feedback').className=''; $('feedback').textContent='';
  setPhase('answer'); resume(); drawTime(); playWord();
}
function answer(value) {
  if (!match || match.phase !== 'answer') return;
  const guess=value.trim().toLowerCase(), word=match.words[match.idx][0];
  const feedback=$('feedback');
  if (!/^[a-z]{3}$/.test(guess)) {
    feedback.className='wrong'; feedback.textContent='Enter three letters before checking.'; return;
  }
  if (guess === word) {
    if (match.tries === 0) match.first++; else match.recovered++;
    feedback.className='right'; feedback.textContent=match.tries ? 'Correct on the retry!' : 'Correct!';
    freeze(); setPhase('next'); drawScore();
  } else {
    match.tries++; match.wrongChoice=guess;
    if (match.pause) freeze();
    feedback.className='wrong';
    if (match.retry === 'retry' && match.tries === 1) {
      feedback.textContent='Not quite. Listen again or try once more.';
      setPhase('retry');
    } else {
      match.missed++; feedback.textContent=`The correct spelling is ${word}.`;
      setPhase('next');
    }
  }
  drawTime(); $('continue').focus({preventScroll:true});
}
on('start','click',begin); on('again','click',begin);
on('hear','click',playWord);
on('typeForm','submit',e => { e.preventDefault(); answer($('answer').value); });
selectGroup('choices','word',answer);
on('continue','click',() => {
  if (!match) return;
  if (match.phase === 'retry') {
    $('answer').value=''; $('feedback').textContent=''; setPhase('answer');
    resume();
    if (match.mode === 'type') $('answer').focus({preventScroll:true});
    else $('choices').querySelector('button:not(:disabled)')?.focus({preventScroll:true});
  } else if (match.phase === 'next') {
    if (match.idx+1 === match.count) finish();
    else {
      match.idx++; nextPrompt();
      if (match.mode === 'type') $('answer').focus({preventScroll:true});
      else $('choices').querySelector('button')?.focus({preventScroll:true});
    }
  }
});
on('exit','click',() => {
  if (!confirm('End this round without saving a score?')) return;
  stopAudio(); cancelAnimationFrame(frame); match=null; show('setup','start');
});
on('menu','click',() => show('setup','start'));
function scores() {
  const list=read('scores',[]);
  return Array.isArray(list) ? list.filter(s => s && Object.hasOwn(MODES,s.mode) && ['all','a','e','i','o','u'].includes(s.pool) &&
    ['hard','retry'].includes(s.retry) && typeof s.pause === 'boolean' && typeof s.name === 'string' &&
    Number.isInteger(s.count) && s.count >= MIN_RANK && Number.isInteger(s.first) && s.first >= 0 && s.first <= s.count &&
    Number.isFinite(s.ms) && s.ms >= 0 && Number.isFinite(s.date)) : [];
}
function finish() {
  freeze(); stopAudio(); cancelAnimationFrame(frame);
  const {name,mode,pool,count,retry,pause,first,recovered,missed,bank:ms}=match;
  const s={name,mode,pool,count,retry,pause,first,recovered,missed,ms,date:Date.now()};
  const ranked=count >= MIN_RANK;
  const persisted=ranked && save('scores',[...scores(),s]);
  const lines=[`${accuracy(s)} first-try accuracy`, `${first} first try / ${recovered} on retry / ${missed} missed`,
    `${timeLabel(ms)} total / ${pace(s)}`,
    ranked ? (persisted ? 'Score saved on this device.' : 'Score saved for this session only.') : `Practice round. Play ${MIN_RANK} or more words for a ranked score.`];
  $('resultStats').replaceChildren(...lines.map((line,i) => {
    const p=document.createElement(i === 0 ? 'strong' : 'p'); p.textContent=line; return p;
  }));
  show('results','resultTitle');
}
const ruleKey = s => `${s.retry}:${s.pause ? 1 : 0}`;
function rankedScores() {
  return scores().filter(s => s.mode === boardMode && ruleKey(s) === $('boardRules').value)
    .sort((a,b) => b.first*a.count-a.first*b.count || a.ms/a.count-b.ms/b.count || b.count-a.count || a.date-b.date).slice(0,20);
}
function rowText(s,i) { return `#${i+1} ${s.name} | ${accuracy(s)} | ${pace(s)}`; }
function detailsText(s) { return `${poolLabel(s.pool)} | ${s.count} questions | ${timeLabel(s.ms)} total | ${s.missed} missed | ${s.recovered} recovered | ${new Date(s.date).toLocaleDateString()}`; }
function renderBoard() {
  pressGroup('boardTabs','mode',boardMode);
  const list=rankedScores();
  $('rankings').replaceChildren(...list.map((s,i) => {
    const row=document.createElement('li'), top=document.createElement('strong'), detail=document.createElement('small');
    top.textContent=rowText(s,i); detail.textContent=detailsText(s); row.append(top,detail); return row;
  }));
  $('emptyBoard').hidden=!!list.length;
  $('saveBoard').disabled=!list.length;
  $('clearBoard').disabled=!scores().length;
}
function openBoard(from) {
  returnTo=from;
  const source=from === 'results' && match ? match : {mode,retry:$('retry').value,pause:$('pause').checked};
  boardMode=source.mode; $('boardRules').value=ruleKey(source);
  note('boardMessage',''); renderBoard(); show('leaderboard','boardTitle');
}
on('openBoard','click',() => openBoard('setup')); on('resultBoard','click',() => openBoard('results'));
on('closeBoard','click',() => show(returnTo,returnTo === 'setup' ? 'openBoard' : 'resultBoard'));
selectGroup('boardTabs','mode',value => { boardMode=value; renderBoard(); });
on('boardRules','change',renderBoard);
on('clearBoard','click',() => {
  if (confirm('Clear all Alphabet Arcade scores on this device? This cannot be undone.')) {
    const persisted=save('scores',[]); renderBoard();
    note('boardMessage',persisted ? 'Leaderboard cleared.' : 'Session scores cleared; persistent storage is unavailable.');
  }
});
on('saveBoard','click',() => {
  const list=rankedScores(); if (!list.length) return;
  const canvas=document.createElement('canvas'); canvas.width=1000; canvas.height=152+list.length*78;
  const c=canvas.getContext('2d'); if (!c) { note('boardMessage','Picture export is unavailable.'); return; }
  c.fillStyle='#13182a'; c.fillRect(0,0,canvas.width,canvas.height);
  c.fillStyle='#fafbff'; c.font='bold 34px system-ui'; c.fillText('Alphabet Arcade Leaderboard',30,52);
  c.font='22px system-ui'; c.fillText(`${MODES[boardMode]} | ${$('boardRules').selectedOptions[0].text}`,30,91,940);
  list.forEach((s,i) => {
    const y=114+i*78;
    c.fillStyle='#202939'; c.fillRect(28,y,944,70);
    c.fillStyle='#fafbff'; c.font='bold 23px system-ui'; c.fillText(rowText(s,i),42,y+29,912);
    c.fillStyle='#b1bbcc'; c.font='19px system-ui'; c.fillText(detailsText(s),42,y+55,912);
  });
  const a=document.createElement('a'); a.href=canvas.toDataURL('image/png'); a.download='alphabet-arcade-leaderboard.png';
  document.body.append(a); a.click(); a.remove();
});
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const setReady=() => { $('offline').textContent='Offline ready | Alphabet Arcade v1'; };
  const watch = worker => worker?.addEventListener('statechange',() => {
    if (worker.state === 'redundant' && !navigator.serviceWorker.controller) $('offline').textContent='Offline setup did not finish. Check that all app files were uploaded.';
  });
  if (navigator.serviceWorker.controller) setReady();
  navigator.serviceWorker.addEventListener('controllerchange',setReady);
  navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(reg => {
    watch(reg.installing); reg.addEventListener('updatefound',() => watch(reg.installing));
  }).catch(() => { $('offline').textContent='Offline setup is unavailable. Open from the published HTTPS site.'; });
} else {
  $('offline').textContent='Publish over HTTPS to enable Home Screen offline play.';
}
