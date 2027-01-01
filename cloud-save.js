// Хмарне збереження без реєстрації. Гра й далі пише прогрес у localStorage, а цей файл відправляє його знімок у Firebase.
// Браузер отримує анонімний номер (uid), збереження лежить під випадковим кодом: cs_saves/{код}, прив'язка браузера: cs_links/{uid}.
// Код гравцеві не показуємо: його видає власник гри. Якщо ключа немає або хмара недоступна, гра працює як раніше.
(() => {
  const META = 'cosmo_cloud', BAK = 'cosmo_cloud_bak', NEXT = 'cosmo_cloud_next', ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', MAX = 60000, MAX_BEST = 60;
  const KEYS = ['cosmo_rewards', 'cosmo_look', 'cosmo_dress', 'cosmo_awards', 'cosmo_swaga', 'cosmo_test', 'cosmo_nick', 'cosmo_career3', 'cosmo_program', 'cosmo_program_on', 'cosmo_program_t', 'cosmo_program_q'];
  const mine = k => KEYS.includes(k) || k.startsWith('cosmo_best_');
  const hasProgress = d => 'cosmo_rewards' in d || 'cosmo_career3' in d;
  const normCode = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const okCode = c => c.length === 10 && [...c].every(q => ABC.includes(q));
  const newCode = () => { let s = ''; while (s.length < 10) for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < 248 && s.length < 10) s += ABC[b % 31]; return s; };   // 248 = 31 * 8, щоб усі знаки були однаково ймовірні
  const hash = s => { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };
  class Denied extends Error { }

  function create(cfg) {
    const { db, key, store } = cfg, net = cfg.fetch, now = cfg.now, stamp = { '.sv': 'timestamp' };
    let busy = null;
    const meta = () => { try { return JSON.parse(store.getItem(META)) || {}; } catch (e) { return {}; } };
    const setMeta = o => { const m = { ...meta(), ...o }; store.setItem(META, JSON.stringify(m)); return m; };
    function snapshot() {
      const ks = []; for (let i = 0; i < store.length; i++) { const k = store.key(i); if (k && mine(k)) ks.push(k); }
      const best = ks.filter(k => k.startsWith('cosmo_best_')).sort((a, b) => (+store.getItem(b) || 0) - (+store.getItem(a) || 0)).slice(MAX_BEST);
      const d = {}; for (const k of ks.sort()) if (!best.includes(k)) d[k] = store.getItem(k); return d;
    }
    const put = d => { for (const k of Object.keys(snapshot())) store.removeItem(k); for (const [k, v] of Object.entries(d)) if (mine(k) && typeof v === 'string') store.setItem(k, v); };
    // сторінка кар'єри зберігається під час закриття й може переписати відновлене, тож після перезавантаження кладемо його ще раз, до старту гри
    { let d = null; try { d = JSON.parse(store.getItem(NEXT)); } catch (e) { } if (d && typeof d === 'object') put(d); if (d !== null) store.removeItem(NEXT); }
    // дані стерли, а номер браузера лишився: хмара головна. Перевіряємо одразу, поки гра не створила порожній прогрес
    let wiped = !!meta().had && !hasProgress(snapshot());

    async function post(url, body, type) { const r = await net(url, { method: 'POST', headers: { 'Content-Type': type }, body }); if (!r.ok) throw new Denied('auth ' + r.status); return r.json(); }
    async function token() {
      const m = meta(); if (m.tok && m.exp > now() + 60000) return m.tok;
      if (m.rt) try {
        const j = await post('https://securetoken.googleapis.com/v1/token?key=' + key, 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(m.rt), 'application/x-www-form-urlencoded');
        setMeta({ uid: j.user_id, tok: j.id_token, rt: j.refresh_token, exp: now() + j.expires_in * 1000 }); return j.id_token;
      } catch (e) { if (!(e instanceof Denied)) throw e; }
      const j = await post('https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=' + key, '{"returnSecureToken":true}', 'application/json');
      setMeta({ uid: j.localId, tok: j.idToken, rt: j.refreshToken, exp: now() + j.expiresIn * 1000 }); return j.idToken;
    }
    async function req(method, path, body, keepalive) {
      const r = await net(db + '/' + path + '.json?auth=' + await token(), { method, keepalive: !!keepalive, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      if (r.status === 401 || r.status === 403) throw new Denied(path); if (!r.ok) throw new Error('http ' + r.status); return r.json();
    }
    const link = async code => { await token(); return req('PUT', 'cs_links/' + meta().uid, code); };
    function pack(d) {
      let f = 0, n = ''; try { f = Math.max(0, Math.min(1e9, Math.floor(JSON.parse(d.cosmo_rewards).f) || 0)); } catch (e) { }
      n = String(d.cosmo_nick || '').replace(/[\u0000-\u001f<>&"'`]/g, '').trim().slice(0, 12) || 'Гравець';
      return { n, f, d: JSON.stringify(d) };
    }
    const backup = () => store.setItem(BAK, JSON.stringify({ t: now(), code: meta().code || '', d: snapshot() }));
    function apply(code, s) {
      let d = {}; try { d = JSON.parse(s.d) || {}; } catch (e) { }
      backup(); put(d); const local = JSON.stringify(snapshot()); store.setItem(NEXT, local); setMeta({ code, rev: s.rev, h: hash(local), sent: [], had: hasProgress(JSON.parse(local)) }); wiped = false; cfg.reload();
    }
    async function begin(d) {
      for (let i = 0; i < 3; i++) {
        const code = newCode(), p = pack(d);
        try { await req('PUT', 'cs_saves/' + code, { ...p, t0: stamp, t: stamp, rev: 1 }); } catch (e) { if (e instanceof Denied && i < 2) continue; throw e; }   // зайнятий код: беремо інший
        setMeta({ code, rev: 1, h: hash(p.d), sent: [], had: true }); await link(code); return;
      }
    }
    // cloud новіша за нашу останню відому версію: або це наш запис без відповіді, або інший пристрій
    async function pull() {
      const m = meta(); let s; try { s = await req('GET', 'cs_saves/' + m.code); } catch (e) { if (!(e instanceof Denied)) throw e; await link(m.code); s = await req('GET', 'cs_saves/' + m.code); }
      if (!s) return 'gone'; const h = hash(s.d);
      if (!wiped && (s.rev <= m.rev || h === hash(JSON.stringify(snapshot())) || (m.sent || []).includes(h))) { setMeta({ rev: s.rev, h, sent: [] }); return 'ours'; }
      if (!cfg.idle()) return 'wait'; apply(m.code, s); return 'applied';
    }
    async function send(keepalive) {
      const m = meta(), d = snapshot(), p = pack(d), h = hash(p.d); if (h === m.h || p.d.length > MAX) return;
      setMeta({ sent: [...(m.sent || []), h].slice(-5) });
      await req('PATCH', 'cs_saves/' + m.code, { ...p, t: stamp, rev: m.rev + 1 }, keepalive); setMeta({ rev: m.rev + 1, h, sent: [], had: m.had || hasProgress(d) });
    }
    let checked = false;
    async function run() {
      const d = snapshot(); if (!meta().code) { if (hasProgress(d)) { await begin(d); checked = true; } return; }   // порожні збереження не створюємо
      if (!checked || wiped) { const r = await pull(); if (r === 'wait' || r === 'applied' || r === 'gone') return; checked = true; }
      try { await send(); } catch (e) { if (!(e instanceof Denied)) throw e; checked = false; const r = await pull(); if (r === 'ours') { checked = true; await send(); } }
    }
    const lock = f => { const p = (busy || Promise.resolve()).catch(() => { }).then(f); busy = p; return p; };
    const sync = () => key ? lock(run).catch(() => { }) : Promise.resolve();
    const fail = e => ({ ok: false, err: e instanceof Denied ? 'code' : 'net' });
    async function fetchBy(raw) { const code = normCode(raw); if (!okCode(code)) throw new Denied('code'); await link(code); const s = await req('GET', 'cs_saves/' + code); if (!s) throw new Denied('code'); return [code, s]; }
    const preview = raw => key ? lock(async () => { const [, s] = await fetchBy(raw); return { ok: true, n: s.n, f: s.f, t: s.t }; }).catch(fail) : Promise.resolve({ ok: false, err: 'off' });
    const cancel = () => key && meta().code ? lock(() => link(meta().code)).catch(() => { }) : Promise.resolve();
    const restore = raw => key ? lock(async () => { const [code, s] = await fetchBy(raw); apply(code, s); return { ok: true }; }).catch(fail) : Promise.resolve({ ok: false, err: 'off' });
    // під час закриття сторінки чекати не можна: шлемо лише з готовим токеном і після звірки
    const leave = () => { const m = meta(); if (key && checked && !wiped && m.code && m.tok && m.exp > now() + 60000) send(true).catch(() => { }); };
    return { sync, preview, cancel, restore, leave, snapshot, on: !!key };
  }

  // У грі: один екземпляр на сторінку. Перезавантажуємо тільки з меню, щоб не обірвати виступ.
  const CONFIG = { db: 'https://sonion-1d829-default-rtdb.europe-west1.firebasedatabase.app', key: 'AIzaSyDRkCDNUS_Y0cRtf7XH6Xuws0wmRHM4L8w' };   // key: веб-ключ проєкту Firebase, він не секретний. Порожній: хмару вимкнено
  const seen = id => { const e = document.getElementById(id); return !!e && e.offsetParent !== null; };
  function init() {
    try {
      const c = create({ ...CONFIG, store: localStorage, fetch: (u, o) => fetch(u, o), now: () => Date.now(), reload: () => location.reload(), idle: () => seen('nickIn') || seen('cpNick') });
      Object.assign(window.CloudSave, c); if (!c.on) return;
      setTimeout(c.sync, 1500); setInterval(() => { if (!document.hidden) c.sync(); }, 20000);
      addEventListener('pagehide', c.leave); document.addEventListener('visibilitychange', () => { if (document.hidden) c.leave(); });
    } catch (e) { }   // сховище заборонене: граємо без хмари
  }
  window.CloudSave = { create, init, normCode };
})();
