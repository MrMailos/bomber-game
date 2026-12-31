'use strict';
const UK = document.documentElement.lang === 'uk', L = (ru, uk) => UK ? uk : ru;
const $ = id => document.getElementById(id), MAX = 5, OFF = 10000;
const COL = ['#e8402f', '#13a89a', '#7a4fd0', '#e07a00', '#1f7fd6'];
const store = (s, k, v) => { try { if (v === undefined) return window[s].getItem('volna_' + k); window[s].setItem('volna_' + k, v); } catch (e) { return null; } };
const el = (t, x, c) => { const e = document.createElement(t); if (x != null) e.textContent = x; if (c) e.className = c; return e; };
const clip = (s, n) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);
const num = v => typeof v === 'number' && isFinite(v) ? Math.max(0, Math.min(100, v)) : 50;
const rid = () => [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join('');

let me = store('sessionStorage', 'id'); if (!me) store('sessionStorage', 'id', me = rid());
let nick = '', code = '', S = null, seen = {}, chat = [], joined = false, helloN = 0, helloT = 0;
let secret = null;                       // цель знает только ведущий: {r: номер попытки, t: 0..100}
try { secret = JSON.parse(store('sessionStorage', 'secret') || 'null'); } catch (e) { }

// ---------- связь: зашифрованные сообщения через открытые MQTT-серверы, сразу несколько на случай сбоя ----------
const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).get('ws');
const BROKERS = local ? local.split(',') : ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];
let links = [], key = null, topic = '', got = new Set(), out = 0;
const boot = rid();
async function connect() {
  const te = new TextEncoder(), base = await crypto.subtle.importKey('raw', te.encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: te.encode('volna-v1'), iterations: 100000 }, base, 384));
  key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
  topic = 'volna1/' + [...bits.slice(32)].map(b => b.toString(16).padStart(2, '0')).join('');
  links = BROKERS.map(u => {
    const c = mqtt.connect(u, { clientId: 'v' + rid(), clean: true, keepalive: 20, reconnectPeriod: 2500, connectTimeout: 8000, queueQoSZero: true });
    c.on('connect', () => { c.subscribe(topic); c.up = true; netUI(); }); c.on('close', () => { c.up = false; netUI(); }); c.on('error', () => { });
    c.on('message', (t, p) => recv(p)); return c;
  });
}
let netT = 0;
function netUI() { clearTimeout(netT); if (links.some(c => c.up)) $('net').hidden = true; else netT = setTimeout(() => { $('net').hidden = !code; }, 4000); }
let outQ = Promise.resolve(), inQ = Promise.resolve();
function send(m) {
  m = { ...m, f: me, i: boot + (++out) }; handle(m);
  outQ = outQ.then(async () => {
    const iv = crypto.getRandomValues(new Uint8Array(12)), b = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(m))));
    const p = new Uint8Array(12 + b.length); p.set(iv); p.set(b, 12); for (const c of links) if (c.up || m.k !== 'hb') c.publish(topic, p);
  }).catch(() => { });
}
function recv(p) {
  inQ = inQ.then(async () => {
    p = new Uint8Array(p); const m = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: p.slice(0, 12) }, key, p.slice(12))));
    if (!m || typeof m.f !== 'string' || m.f === me || got.has(m.i)) return; got.add(m.i); if (got.size > 3000) got = new Set([...got].slice(-1000)); handle(m);
  }).catch(() => { });
}

// ---------- игра. Состояние ведёт хозяин комнаты; если он пропал, его место занимает следующий ----------
const BID = 'bot', bot = () => S && S.giver === BID, need = () => S.bot ? 1 : 2;   // бот-ведущий: не игрок, ходы за него делает хозяин комнаты
const hintOf = (c, h) => ((BOT[c] || [])[h] || ['', '…', '…'])[UK ? 2 : 1], clueOf = o => o.h >= 0 ? hintOf(o.c, o.h) : o.t, clueNow = () => clueOf({ c: S.card, h: S.h, t: S.clue });
const alive = id => id === me || id === BID || Date.now() - (seen[id] || 0) < OFF;
const pOf = id => S && S.players.find(p => p.id === id), nameOf = id => id === BID ? 'Бот' : (pOf(id) || {}).n || L('Игрок', 'Гравець');
const isHost = () => S && S.host === me, isGiver = () => S && S.giver === me;
const guessers = () => S.players.filter(p => p.id !== S.giver && alive(p.id));
const sync = () => { S.rev++; send({ k: 'st', s: S }); };
const say = (q, t) => send({ k: 'chat', sys: 1, q, t: String(t) });
const SYS = { back: t => t + L(' снова с нами', ' знову з нами'), join: t => t + L(' заходит в комнату', ' заходить до кімнати'), clue: t => L('Подсказка: ', 'Підказка: ') + t, bclue: t => { const [c, h] = t.split(':'); return L('Бот: ', 'Бот: ') + hintOf(+c, +h); }, boton: () => L('Ведущим будет бот', 'Ведучим буде бот'), botoff: () => L('Бот выключен', 'Бота вимкнено'), pts: t => +t ? L('Попали! Очков: ', 'Влучили! Очок: ') + t : L('Мимо, ноль очков', 'Повз, нуль очок') };
const newer = s => !S || s.ep > S.ep || (s.ep === S.ep && (s.host === S.host ? s.rev >= S.rev : s.host < S.host));

function handle(m) {
  if (m.k !== 'bye') seen[m.f] = Date.now();
  if (m.k === 'st') {
    const s = m.s; if (m.f === me) return render(); if (!s || !Array.isArray(s.players) || s.host !== m.f || !newer(s)) return;
    if (!s.players.some(p => p.id === me)) { if (joined) { S = s; joined = false; hello(); } return; }
    const drag = dragging && S && S.att === s.att ? S.needle : null; S = s; if (drag !== null) S.needle = drag;
    if (!joined) { joined = true; helloN = 0; show(); } afterState(); render();
  } else if (m.k === 'chat') {
    if (!m.sys && S && !pOf(m.f)) return; if (m.sys && S && m.f !== S.host) return;
    if (m.sys && !Object.hasOwn(SYS, m.q)) return;
    chat.push({ f: m.sys ? '' : m.f, q: m.sys ? m.q : '', n: m.sys ? '' : nameOf(m.f), t: clip(m.t, 200) }); if (chat.length > 60) chat.shift(); drawChat();
  } else if (m.k === 'hist') { if (m.to === me && !chat.length && Array.isArray(m.c)) { chat = m.c.slice(-60).map(c => ({ f: String(c.f), q: Object.hasOwn(SYS, c.q) ? c.q : '', n: clip(c.n, 16), t: clip(c.t, 200) })); drawChat(); } }
  else if (m.k === 'full') { if (m.to === me && !joined) leave(L('В комнате уже пять игроков', 'У кімнаті вже п’ять гравців')); }
  else if (m.k === 'nd') { if (S && m.f !== me && S.phase === 'guess' && m.a === S.att && m.f !== S.giver && pOf(m.f)) { S.needle = num(m.v); S.ready = []; S.by = m.f; if (!dragging) moveNeedle(true); actions(); } }
  else if (m.k === 'bye') { seen[m.f] = 0; if (S) render(); }
  if (isHost()) host(m);
}
function host(m) {
  const g = m.f === S.giver, P = pOf(m.f), a = m.a === S.att;
  if (m.k === 'hello') {
    if (!P) {
      const n = clip(m.n, 16) || L('Игрок', 'Гравець'), old = S.players.find(p => p.n === n && !alive(p.id));
      if (old) { if (S.giver === old.id) S.giver = m.f; old.id = m.f; }
      else {
        if (S.players.length >= MAX) { const i = S.players.findIndex(p => !alive(p.id) && p.id !== S.giver); if (i < 0) return send({ k: 'full', to: m.f }); S.players.splice(i, 1); }
        const c = COL.findIndex((_, i) => !S.players.some(p => p.c === i)); S.players.push({ id: m.f, n, c });
      }
      if (S.phase === 'guess') S.ready = [];
      say(old ? 'back' : 'join', n);
    }
    sync(); send({ k: 'hist', to: m.f, c: chat });
  }
  else if (!P) return;
  else if (m.k === 'start' && (S.phase === 'lobby' || S.phase === 'end') && S.players.filter(p => alive(p.id)).length >= need()) {
    const n = S.players.filter(p => alive(p.id)).length; Object.assign(S, { round: 0, total: S.bot ? 8 : n < 4 ? 6 : n * 2, score: 0, log: [], giver: S.giver || S.players[S.players.length - 1].id }); nextTurn(true);
  }
  else if (m.k === 'bot' && (S.phase === 'lobby' || S.phase === 'end') && !!m.on !== !!S.bot) { S.bot = m.on ? 1 : 0; say(S.bot ? 'boton' : 'botoff', ''); sync(); }
  else if (m.k === 'card' && g && a && (S.phase === 'spin' || (S.phase === 'clue' && !S.swap)) && CARDS[m.c]) { if (S.phase === 'clue') S.swap = 1; S.phase = 'clue'; S.card = m.c; useCard(m.c); sync(); }
  else if (m.k === 'clue' && g && a && S.phase === 'clue' && clip(m.t, 60)) { S.clue = clip(m.t, 60); S.phase = 'guess'; S.needle = 50; S.ready = []; S.by = ''; say('clue', S.clue); sync(); }
  else if (m.k === 'ready' && !g && a && S.phase === 'guess') { if (Math.abs(num(m.v) - S.needle) > 1.5 && S.by !== m.f) return sync(); S.needle = num(m.v); if (!S.ready.includes(m.f)) S.ready.push(m.f); if (!checkReady()) sync(); }
  else if (m.k === 'open' && g && a && S.phase === 'open') reveal(num(m.t));
  else if (m.k === 'next' && a && S.phase === 'reveal') { if (S.round >= S.total) { S.phase = 'end'; sync(); } else nextTurn(true); }
  else if (m.k === 'redo' && g && a) { S.phase = 'spin'; fresh(); sync(); }
  else if (m.k === 'pass' && a && !alive(S.giver)) nextTurn(false);
}
function reveal(t) {
  S.target = t; const d = Math.abs(t - S.needle); S.pts = d <= 2.5 ? 4 : d <= 7.5 ? 3 : d <= 12.5 ? 2 : 0; S.score += S.pts; S.phase = 'reveal';
  S.log.push({ c: S.card, t: S.clue, h: S.h, g: S.giver === BID ? '' : nameOf(S.giver), p: S.pts }); say('pts', S.pts); sync();
}
// ход бота: сначала подсказка с известным местом, потом зона вокруг неё с небольшим разбросом
let botAtt = -1, botT = 0, old = []; try { old = JSON.parse(store('localStorage', 'hints') || '[]'); } catch (e) { } if (!Array.isArray(old)) old = [];
function botStep() {
  const now = Date.now(), mineT = secret && secret.r === code + S.att;
  if (S.phase === 'spin') {
    if (botAtt !== S.att) { botAtt = S.att; botT = now; return; } if (now - botT < 2000) return;
    const all = []; BOT.forEach((hs, c) => { if (!S.used.includes(c)) hs.forEach((x, h) => all.push([c, h])); });
    const fr = all.filter(([c, h]) => !old.includes(c + ':' + h)), pool = fr.length ? fr : all, [c, h] = pool[Math.floor(Math.random() * pool.length)];
    old.push(c + ':' + h); old = old.slice(-500); store('localStorage', 'hints', JSON.stringify(old));
    secret = { r: code + S.att, t: Math.max(3, Math.min(97, BOT[c][h][0] + Math.random() * 8 - 4)) }; store('sessionStorage', 'secret', JSON.stringify(secret));
    S.card = c; S.h = h; useCard(c); S.phase = 'guess'; say('bclue', c + ':' + h); sync();
  } else if (['guess', 'open'].includes(S.phase)) { if (!mineT) { S.phase = 'spin'; fresh(); sync(); } else if (S.phase === 'open') reveal(secret.t); }   // зону знал прежний хозяин: загадываем заново
}
function useCard(c) { S.used.push(c); if (S.used.length > CARDS.length - 10) S.used = S.used.slice(-20); }
function fresh() { S.att++; S.card = -1; S.h = -1; S.clue = ''; S.needle = 50; S.ready = []; S.target = null; S.pts = 0; S.swap = 0; S.by = ''; }
function nextTurn(count) {
  if (S.bot) S.giver = BID; else pickGiver(); if (count) S.round++; S.phase = 'spin'; fresh(); sync();
}
function pickGiver() {
  const L = S.players, i = L.findIndex(p => p.id === S.giver); for (let k = 1; k <= L.length; k++) { const p = L[(i + k + L.length) % L.length]; if (alive(p.id)) { S.giver = p.id; break; } }
}
function checkReady() { const g = guessers(); if (S.phase !== 'guess' || !g.length || !g.every(p => S.ready.includes(p.id))) return false; S.phase = 'open'; sync(); return true; }
function afterState() {
  if (!isGiver() || !['clue', 'guess', 'open'].includes(S.phase)) return;
  if (!secret || secret.r !== code + S.att) return send({ k: 'redo', a: S.att });       // ведущий потерял цель: крутим заново
  if (S.phase === 'open') send({ k: 'open', a: S.att, t: secret.t });
}
let last = Date.now(), beat = 0, onKey = '';
setInterval(() => {
  const now = Date.now(); if (!code || !key) return;
  if (now - last > 5000) for (const k in seen) if (seen[k]) seen[k] = now;               // вкладка спала: даём остальным время отозваться
  last = now;
  if (!joined) { if (now - helloT > 2000) hello(); return; }
  if (++beat % 3 === 0) { if (isHost()) send({ k: 'st', s: S }); else send({ k: 'hb' }); }
  if (!isHost() && !alive(S.host)) { const h = S.players.find(p => alive(p.id)); if (h && h.id === me) { S.host = me; S.ep++; sync(); } }
  if (isHost()) {
    if (S.phase === 'lobby') { const n = S.players.length; S.players = S.players.filter(p => alive(p.id)); if (S.players.length !== n) sync(); }
    checkReady(); if (bot()) botStep(); else if (S.phase === 'open') afterState();
  }
  const k = S.players.map(p => +alive(p.id)).join(''); if (k !== onKey) { onKey = k; render(); }
}, 1000);
addEventListener('pagehide', () => { if (joined) send({ k: 'bye' }); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && joined) { for (const k in seen) if (seen[k]) seen[k] = last = Date.now(); send({ k: 'hello', n: nick }); } });
function hello() { helloT = Date.now(); if (++helloN > 5) return leave(links.some(c => c.up) ? L('Такой комнаты нет или в ней никого не осталось', 'Такої кімнати немає або в ній нікого не лишилося') : L('Нет связи с сервером. Проверь интернет и попробуй ещё раз', 'Немає зв’язку із сервером. Перевір інтернет і спробуй ще раз')); send({ k: 'hello', n: nick }); }

// ---------- вход ----------
const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function busy(b) { $('mk').disabled = $('jn').disabled = b; }
async function enter(create) {
  nick = clip($('nick').value, 16); if (!nick) { $('err').textContent = L('Сначала напиши имя', 'Спершу напиши ім’я'); $('nick').focus(); return; }
  const c = create ? [...crypto.getRandomValues(new Uint8Array(6))].map(b => ABC[b % ABC.length]).join('') : clip($('jc').value, 6).toUpperCase();
  if (c.length !== 6) { $('err').textContent = L('В коде шесть знаков', 'У коді шість знаків'); return; }
  store('localStorage', 'nick', nick); busy(true); $('err').textContent = create ? '' : L('Ищу комнату…', 'Шукаю кімнату…'); code = c; S = null; chat = []; helloN = 0; helloT = 0;
  try { await connect(); } catch (e) { return leave(L('Браузер не смог подключиться', 'Браузер не зміг під’єднатися')); }
  if (create) { S = { ep: 1, rev: 0, att: 0, host: me, phase: 'lobby', players: [{ id: me, n: nick, c: 0 }], round: 0, total: 6, score: 0, giver: '', bot: 0, used: [], log: [] }; fresh(); joined = true; show(); sync(); } else hello();
}
function leave(t) { for (const c of links) c.end(true); links = []; key = null; code = ''; S = null; joined = false; busy(false); $('game').hidden = true; $('home').hidden = false; $('net').hidden = true; $('err').textContent = t; }
function show() { $('home').hidden = true; $('game').hidden = false; busy(false); history.replaceState(null, '', location.pathname + location.search + '#' + code); render(); }
$('hf').onsubmit = e => { e.preventDefault(); enter($('jc').value.trim().length === 6 && document.activeElement === $('jc') ? false : !$('mk').dataset.join); }; $('jn').onclick = () => enter(false);
$('nick').value = store('localStorage', 'nick') || '';
{ const h = location.hash.slice(1).toUpperCase(); if (/^[A-Z0-9]{6}$/.test(h)) { $('jc').value = h; $('mk').textContent = L('Войти в комнату ', 'Увійти до кімнати ') + h; $('mk').dataset.join = 1; $('jn').parentElement.hidden = true; } }
$('code').onclick = async () => {
  const u = location.href; let ok = false;
  try { if (navigator.share && matchMedia('(pointer:coarse)').matches) { await navigator.share({ title: L('На одной волне', 'На одній хвилі'), text: L('Заходи играть, комната ', 'Заходь грати, кімната ') + code, url: u }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(u); ok = true; } catch (e) { }
  $('code').textContent = ok ? L('Ссылка скопирована', 'Посилання скопійовано') : 'Код ' + code; setTimeout(head, 1600);
};

// ---------- шкала ----------
const pt = (v, r) => { const a = Math.PI * (1 - v / 100); return (200 + r * Math.cos(a)).toFixed(2) + ' ' + (200 - r * Math.sin(a)).toFixed(2); };
const sector = (a, b, r, f) => `<path d="M200 200L${pt(a, r)}A${r} ${r} 0 0 1 ${pt(b, r)}Z" fill="${f}"/>`;
const PTS = [2, 3, 4, 3, 2], WC = ['#ffc62f', '#ff8a2b', '#e8402f', '#ff8a2b', '#ffc62f'];
function dialSVG(id) {
  let t = ''; for (let i = 0; i <= 20; i++) t += `<path d="M${pt(i * 5, 184)}L${pt(i * 5, i % 5 ? 178 : 172)}" stroke="#3a2150" stroke-width="${i % 5 ? 1.5 : 3}"/>`;
  // сектор нарисован у середины шкалы, на место его ставит поворот
  const w = PTS.map((p, i) => sector(37.5 + i * 5, 42.5 + i * 5, 186, WC[i]) + `<text x="200" y="38" transform="rotate(${(i - 2) * 9} 200 200)" text-anchor="middle" font-family="Unbounded,Arial" font-weight="800" font-size="17" fill="#251634">${p}</text>`).join('');
  let r = ''; for (let i = 0; i < 9; i++) r += `<path d="M${pt(6 + i * 11, 40)}L${pt(6 + i * 11, 176)}" stroke="#0d8a7f" stroke-width="7" stroke-linecap="round"/>`;
  return `<defs><clipPath id="c${id}"><path d="M14 200A186 186 0 0 1 386 200Z"/></clipPath></defs><path d="M6 202A194 194 0 0 1 394 202Z" fill="#251634"/><g clip-path="url(#c${id})"><path d="M14 200A186 186 0 0 1 386 200Z" fill="#fffaf0"/><g id="wed${id}">${w}</g>${t}<g id="lid${id}"><path d="M14 200A186 186 0 0 1 386 200Z" fill="#13a89a"/>${r}</g></g>
  <g id="ndl${id}"><path d="M196 200L199 30H201L204 200Z" fill="#fff" stroke="#251634" stroke-width="2.5" stroke-linejoin="round"/><circle cx="200" cy="34" r="9" fill="#fff" stroke="#251634" stroke-width="3"/></g><path d="M164 204A36 36 0 0 1 236 204Z" fill="#fff" stroke="#251634" stroke-width="3"/>`;
}
$('svg').innerHTML = dialSVG(''); $('pic').innerHTML = `<svg viewBox="0 0 400 204" style="display:block;width:100%" aria-hidden="true">${dialSVG('H')}</svg>`;
$('wedH').setAttribute('transform', 'rotate(32 200 200)'); $('lidH').setAttribute('transform', 'rotate(-118 200 200)'); $('ndlH').setAttribute('transform', 'rotate(22 200 200)');
const deg = v => (v - 50) * 1.8;
function moveNeedle(far) { $('ndl').setAttribute('class', far ? 'far' : ''); $('ndl').style.transform = `rotate(${deg(S.needle)}deg)`; $('svg').setAttribute('aria-valuenow', Math.round(S.needle)); }
let dragging = false, sentT = 0, lateT = 0;
const canMove = () => S && S.phase === 'guess' && !isGiver();
function setNeedle(v, fin) {
  S.needle = Math.max(0, Math.min(100, v)); S.ready = []; S.by = me; moveNeedle(false); actions(); clearTimeout(lateT);
  const go = () => { sentT = Date.now(); send({ k: 'nd', a: S.att, v: +S.needle.toFixed(1) }); }; if (fin || Date.now() - sentT > 110) go(); else lateT = setTimeout(go, 120);
}
const evV = e => { const r = $('svg').getBoundingClientRect(), k = 400 / r.width, x = (e.clientX - r.left) * k - 200, y = Math.max(0, 200 - (e.clientY - r.top) * k); return Math.hypot(x, y) < 14 ? S.needle : 100 - Math.atan2(y, x) / Math.PI * 100; };
$('svg').onpointerdown = e => { if (!canMove()) return; dragging = true; try { $('svg').setPointerCapture(e.pointerId); } catch (_) { } setNeedle(evV(e)); };
$('svg').onpointermove = e => { if (dragging && canMove()) setNeedle(evV(e)); };
$('svg').onpointerup = $('svg').onpointercancel = e => { if (!dragging) return; dragging = false; if (canMove()) setNeedle(S.needle, true); };
$('svg').onkeydown = e => { const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key]; if (d && canMove()) { e.preventDefault(); setNeedle(S.needle + d, true); } };

// ---------- экран ----------
function head() { if (S) $('code').textContent = L('Позвать: ', 'Покликати: ') + code; }
let spinning = false;
function spin() {
  const free = CARDS.map((_, i) => i).filter(i => !S.used.includes(i)), t = 3 + Math.random() * 94; secret = { r: code + S.att, t }; store('sessionStorage', 'secret', JSON.stringify(secret));
  const w = $('wed'); spinning = true; w.setAttribute('class', ''); w.style.transform = 'rotate(0deg)'; w.getBoundingClientRect(); w.setAttribute('class', 'spin'); w.style.transform = `rotate(${1080 + deg(t)}deg)`;
  send({ k: 'card', a: S.att, c: free[Math.floor(Math.random() * free.length)] }); setTimeout(() => { spinning = false; if (S) render(); }, 1900);
}
function render() {
  if (!S || $('game').hidden) return; head(); const ph = S.phase, mine = isGiver() && secret && secret.r === code + S.att;
  $('rd').textContent = ph === 'lobby' ? '' : L(`Раунд ${S.round} из ${S.total}`, `Раунд ${S.round} з ${S.total}`); $('sc').textContent = ph === 'lobby' ? '' : `Очки: ${S.score}`;
  $('pl').replaceChildren(...S.players.map(p => { const s = el('span', null, (alive(p.id) ? '' : 'off ') + (p.id === S.giver && ph !== 'lobby' && ph !== 'end' ? 'g' : '')), i = el('i'); i.style.background = COL[p.c] || COL[0]; s.append(i, p.n + (p.id === me ? L(' (ты)', ' (ти)') : '') + (S.ready.includes(p.id) && ph === 'guess' ? ' ✓' : '')); return s; }));
  if (S.bot) { const s = el('span', '🤖 Бот', bot() && ph !== 'lobby' && ph !== 'end' ? 'g' : ''); $('pl').append(s); }
  const t = ph === 'reveal' ? S.target : mine ? secret.t : null, open = t !== null && ph !== 'spin' && ph !== 'end' && ph !== 'lobby';
  if (t !== null && !spinning) { $('wed').setAttribute('class', ''); $('wed').style.transform = `rotate(${deg(t)}deg)`; }
  $('wed').style.visibility = open || spinning ? 'visible' : 'hidden'; $('lid').setAttribute('class', open || spinning ? 'open' : ph === 'spin' ? 'sh' : '');
  $('ndl').style.visibility = ph === 'guess' || ph === 'open' || ph === 'reveal' || ph === 'lobby' ? 'visible' : 'hidden'; if (!dragging) moveNeedle(true);
  $('dial').className = canMove() ? 'can' : ''; $('dial').hidden = ph === 'end';
  const c = CARDS[S.card]; $('cat').textContent = c ? CATS[c[0]].n : ''; const [a, b] = $('poles').children; a.textContent = c ? '← ' + c[1] : ''; b.textContent = c ? c[2] + ' →' : '';
  $('ci').disabled = isGiver() && ph === 'guess'; $('ci').placeholder = $('ci').disabled ? L('Ведущий молчит, пока все угадывают', 'Ведучий мовчить, поки всі вгадують') : L('Написать в чат', 'Написати в чат');
  actions();
}
let actKey = '', ideas = [];
function actions() {
  const ph = S.phase, g = isGiver(), lost = !alive(S.giver), n = S.players.filter(p => alive(p.id)).length, G = nameOf(S.giver);
  const k = [ph, S.att, g, lost, n, S.swap, S.card, S.ready.join(), S.by, S.players.length, spinning, S.bot].join('|'); if (k === actKey) return; actKey = k;
  const M = $('msg'), A = $('act'), kids = []; const msg = (b, t) => { M.replaceChildren(); if (b) M.append(el('span', b, 'big')); if (t) M.append(t); };
  const btn = (t, f, c, d) => { const b = el('button', t, c); b.type = 'button'; b.onclick = f; b.disabled = !!d; kids.push(b); return b; };
  const act = (k, x) => () => send({ k, a: S.att, ...x });
  const draft = $('clue') ? $('clue').value : '';
  const botBtn = () => { const b = btn(S.bot ? L('🤖 Бот-ведущий: включён', '🤖 Бот-ведучий: увімкнено') : L('🤖 Бот-ведущий: выключен', '🤖 Бот-ведучий: вимкнено'), () => send({ k: 'bot', on: !S.bot }), S.bot ? '' : 'alt'); b.setAttribute('aria-pressed', !!S.bot); };
  if (ph === 'lobby') { msg(L('Комната ', 'Кімната ') + code, S.bot ? L('Бот крутит колесо и даёт подсказки, а вы угадываете. Можно играть даже одному.', 'Бот крутить колесо й дає підказки, а ви вгадуєте. Можна грати навіть самому.') : n < 2 ? L('Отправь друзьям ссылку. Нужно от двух до пяти игроков. Или включи бота.', 'Надішли друзям посилання. Потрібно від двох до п’яти гравців. Або увімкни бота.') : L(`Вас уже ${n}. Можно начинать.`, `Вас уже ${n}. Можна починати.`)); btn(L('Начать игру', 'Почати гру'), act('start'), 'red', n < need()); botBtn(); btn(L('Позвать друзей', 'Покликати друзів'), () => $('code').click(), 'alt'); }
  else if (ph === 'end') {
    const top = S.total * 4, q = S.score / top; msg(L(`${S.score} из ${top}`, `${S.score} з ${top}`), q >= .75 ? L('Вы читаете мысли друг друга.', 'Ви читаєте думки одне одного.') : q >= .5 ? L('Почти на одной волне. Ещё разок?', 'Майже на одній хвилі. Ще разок?') : q >= .25 ? L('Волна есть, но с помехами.', 'Хвиля є, але з перешкодами.') : L('Вы точно знакомы?', 'Ви точно знайомі?'));
    const u = el('ul'); u.id = 'hist'; for (const r of S.log) { const li = el('li'), d = el('div', clueOf(r)); d.append(el('small', L(`${CARDS[r.c][1]} ↔ ${CARDS[r.c][2]}, ведущий ${r.g || 'бот'}`, `${CARDS[r.c][1]} ↔ ${CARDS[r.c][2]}, ведучий ${r.g || 'бот'}`))); li.append(d, el('b', '+' + r.p)); u.append(li); } kids.push(u); btn(L('Играть ещё', 'Грати ще'), act('start'), 'red', n < need()); botBtn();
  }
  else if (lost && ph !== 'reveal') { msg('', L(`${G} без связи. Можно подождать или передать ход.`, `${G} без зв’язку. Можна зачекати або передати хід.`)); btn(L('Передать ход', 'Передати хід'), act('pass')); }
  else if (ph === 'spin') { if (g) { msg(L('Ты ведущий', 'Ти ведучий'), L('Крути колесо. Зону увидишь только ты.', 'Крути колесо. Зону побачиш тільки ти.')); btn(L('Крутить', 'Крутити'), spin, 'red', spinning || n < 2); } else msg('', L(`${G} крутит колесо…`, `${G} крутить колесо…`)); }
  else if (ph === 'clue') {
    if (!g) msg('', L(`${G} видит зону и придумывает подсказку.`, `${G} бачить зону й вигадує підказку.`));
    else {
      msg('', L('Придумай, что стоит на шкале ровно там, где зона.', 'Вигадай, що стоїть на шкалі саме там, де зона.'));
      const f = el('form'), i = el('input'); i.id = 'clue'; i.maxLength = 60; i.placeholder = L('Твоя подсказка', 'Твоя підказка'); i.setAttribute('aria-label', L('Подсказка', 'Підказка')); i.autocomplete = 'off'; i.value = draft; f.append(i, el('button', L('Отправить', 'Надіслати'), 'red')); f.onsubmit = e => { e.preventDefault(); if (clip(i.value, 60)) act('clue', { t: i.value })(); }; kids.push(f);
      const box = el('div'); box.id = 'ideas'; kids.push(box); const pool = CATS[CARDS[S.card][0]].ideas;
      const deal = () => { ideas = pool.slice().sort(() => Math.random() - .5).slice(0, 4); box.replaceChildren(...ideas.map(t => { const b = el('button', t, 'alt'); b.type = 'button'; b.onclick = () => { i.value = t; i.focus(); }; return b; })); };
      btn(L('Подкинуть идеи', 'Підкинути ідеї'), deal); if (!S.swap) btn(L('Другая шкала', 'Інша шкала'), () => { const fr = CARDS.map((_, j) => j).filter(j => !S.used.includes(j)); act('card', { c: fr[Math.floor(Math.random() * fr.length)] })(); }, 'alt');
    }
  }
  else if (ph === 'guess') {
    const w = guessers().filter(p => !S.ready.includes(p.id)).map(p => p.n);
    if (g) msg(clueNow(), S.by ? L(`Стрелку двигает ${nameOf(S.by)}`, `Стрілку рухає ${nameOf(S.by)}`) : L('Молчи и смотри, куда поставят стрелку.', 'Мовчи й дивись, куди поставлять стрілку.'));
    else { msg(clueNow(), S.ready.length && w.length ? L('Ждём: ', 'Чекаємо: ') + w.join(', ') : L('Двигай стрелку по шкале. Когда все согласны, открываем.', 'Рухай стрілку по шкалі. Коли всі згодні, відкриваємо.')); btn(S.ready.includes(me) ? L('Ждём остальных', 'Чекаємо на інших') : L('Согласен, открываем', 'Згода, відкриваємо'), () => { clearTimeout(lateT); send({ k: 'ready', a: S.att, v: +S.needle.toFixed(1) }); }, 'red', S.ready.includes(me)); }
  }
  else if (ph === 'open') msg(clueNow(), L('Открываем…', 'Відкриваємо…'));
  else if (ph === 'reveal') { msg(S.pts ? `+${S.pts}` + (S.pts === 4 ? L(', в самый центр!', ', у самий центр!') : '') : L('Мимо', 'Повз'), L(`Подсказка: ${clueNow()}`, `Підказка: ${clueNow()}`)); btn(S.round >= S.total ? L('Итоги', 'Підсумки') : L('Дальше', 'Далі'), act('next'), 'red'); }
  A.replaceChildren(...kids);
}
function drawChat() {
  const L = $('log'), low = L.scrollHeight - L.scrollTop - L.clientHeight < 60;
  L.replaceChildren(...chat.map(c => { if (!c.f) return el('p', c.q ? SYS[c.q](c.t) : c.t, 's'); const p = el('p'), b = el('b', c.n + ': '), q = pOf(c.f); b.style.color = q ? COL[q.c] : ''; p.append(b, c.t); return p; })); if (low) L.scrollTop = L.scrollHeight;
}
$('cf').onsubmit = e => { e.preventDefault(); const t = clip($('ci').value, 200); if (!t || !S || $('ci').disabled) return; send({ k: 'chat', t }); $('ci').value = ''; $('log').scrollTop = 1e9; };
