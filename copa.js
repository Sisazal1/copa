// Copa: registrar bebidas en dos toques y ver la franja ESTIMADA, con o sin el PC.
// En el PC (server.py) cada cambio se guarda también allí. En la web publicada todo vive en el iPhone: sin PC ni Tailscale,
// y las noches de Garmin llegan cifradas (cifrado.js) para ver cómo dormiste tras cada episodio (impacto.js).
import { simulate, summarize, grams, toGL, ms, GAP_H } from './bac.js';
import { HOSTED, datos } from './cifrado.js';
import { impact as impactOf, summary as summaryOf, episodeNights } from './impacto.js';
import { addEntry, removeEntry, desde, CATEGORIAS } from './registro.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = (v, d = 2) => Number(v).toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d });
const hhmm = (iso) => iso.slice(11, 16);
const clock = (t) => new Date(t).toTimeString().slice(0, 5);
const dlong = (iso) => new Date(iso).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
const UNIT = { pct: '% BAC', mgL: 'mg/L aire', gL: 'g/L' };
const FED = { no: 'sin comer', poco: 'con algo de comida', si: 'con comida' };
const isoOf = (t) => new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const nowISO = () => isoOf(Date.now());
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
// Igual que PRESETS en server.py: si el iPhone nunca llegó a hablar con el PC, los botones siguen ahí.
const DEFAULT_PRESETS = [
  { id: 'cana', label: 'Caña', ml: 250, abv: 5, min: 20, cat: 'cerveza' }, { id: 'tercio', label: 'Tercio', ml: 330, abv: 5, min: 25, cat: 'cerveza' },
  { id: 'pinta', label: 'Pinta', ml: 500, abv: 5, min: 30, cat: 'cerveza' }, { id: 'vino', label: 'Copa de vino', ml: 150, abv: 13, min: 25, cat: 'vino' },
  { id: 'cubata', label: 'Cubata', ml: 50, abv: 40, min: 30, cat: 'destilado' }, { id: 'chupito', label: 'Chupito', ml: 30, abv: 40, min: 1, cat: 'destilado' },
];
// Mis bebidas: las que guardas con «Guardar en mis bebidas». Viven en este iPhone.
const KF = 'pulso-favoritas';
const favoritas = () => read(KF, []);
const todasLasBebidas = () => [...presetsOf(S || {}), ...favoritas()];

/* ---------- almacenamiento del iPhone ---------- */
const SK = 'pulso-estado', QK = 'pulso-cola', FK = 'pulso-comida';
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));
let S = read(SK, null);          // último estado que dio el PC
let link = 'desconocido';        // 'ok' | 'sin-red' | 'llave' | 'solo'
// Copia publicada (GitHub Pages): no habla con el PC (Simón no quiere Tailscale, 5-dic). Lo apuntado queda en el iPhone.
const PK = 'pulso-pc';
let PC = null;                   // { url, key } — solo si algún día se vuelve a conectar desde «Tus datos»
let BUNDLE = null;               // noches de Garmin y tu perfil, descifrados con tu llave (solo en la web publicada)
const LK = 'pulso-copia';        // última vez que el PC recibió todo
let toastTimer = 0;

const queue = () => read(QK, []).map((op) => (op.path ? op : { ...op, path: '/api/drink' }));   // colas antiguas: solo bebidas
const saveQ = (q) => write(QK, q);
function enqueue(path, body, label) {
  const qid = body.client_id || newId();
  saveQ([...queue(), { qid, path, body, label }]);
  return qid;
}
const unqueue = (qid) => saveQ(queue().filter((op) => op.qid !== qid));

/* ---------- red ---------- */
async function api(path, body) {
  if (HOSTED && !PC) throw Object.assign(new Error('Sin PC conectado'), { offline: true, solo: true });
  const key = HOSTED && PC.key ? { 'X-Pulso-Token': PC.key } : {};
  let r;
  try {
    const signal = AbortSignal.timeout?.(8000);   // PC dormido o Tailscale apagado: no colgar la cola
    r = await fetch(HOSTED ? PC.url + path : path, body === undefined ? { cache: 'no-store', headers: key, signal } : {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...key }, body: JSON.stringify(body), signal,
    });
  } catch { throw Object.assign(new Error('Sin conexión con el PC'), { offline: true }); }
  let j = {};
  try { j = await r.json(); } catch { /* sin cuerpo */ }
  if (r.status === 401) throw Object.assign(new Error('Este aparato no tiene la llave.'), { status: 401 });
  if (!r.ok || j.ok === false) throw Object.assign(new Error(j.error || `Error ${r.status}`), { status: r.status });
  return j;
}

let syncing = null;
const sync = () => (syncing ||= doSync().finally(() => { syncing = null; }));
async function doSync() {
  let sent = 0;
  const wasOff = link !== 'ok';      // con conexión normal no se avisa: taparía el «Deshacer» de la bebida
  try {
    for (const op of queue()) {
      try { await api(op.path, op.body); sent++; } catch (e) {
        if (e.offline || e.status === 401) throw e;              // se queda en la cola
        toast(`No se pudo guardar ${op.label}: ${e.message}`, { error: true });
      }
      unqueue(op.qid);
    }
    S = await api('/api/alcohol');
    write(SK, S);
    write(LK, Date.now());
    link = 'ok';
    if (sent && wasOff && !HOSTED) toast(`${sent} ${sent === 1 ? 'cambio guardado en el iPhone enviado' : 'cambios guardados en el iPhone enviados'} al PC.`);
  } catch (e) {
    link = e.solo ? 'solo' : e.status === 401 ? 'llave' : e.offline ? 'sin-red' : link;
    if (!e.offline && e.status !== 401) toast(e.message, { error: true });
  }
  render();
}

/* ---------- vista: lo último del PC + lo que el iPhone tiene en cola ---------- */
const presetsOf = (st) => (st?.presets?.length ? st.presets : DEFAULT_PRESETS);

function drinkFrom(body) {
  const kind = String(body.kind || '').trim().slice(0, 40) || 'Bebida';
  const min = body.min || 20;
  return { client_id: body.client_id, kind, cat: body.cat || 'otra', ml: body.ml, abv: body.abv, start: body.start,
    end: body.end || isoOf(ms(body.start) + min * 60000) };
}
const lastEnd = (ep) => ep.drinks.reduce((a, d) => (d.end > a ? d.end : a), '');

function view() {
  const V = S ? structuredClone(S) : { profile: null, presets: DEFAULT_PRESETS, episode: null, history: [] };
  V.presets = [...presetsOf(V), ...favoritas()];
  let ep = V.episode;
  if (ep && !ep.end && ep.drinks.length && Date.now() - ms(lastEnd(ep)) > GAP_H * 3600e3) ep.end = lastEnd(ep);
  for (const op of queue()) {
    const b = op.body;
    if (op.path === '/api/drink') {
      if (ep?.drinks.some((d) => d.client_id && d.client_id === b.client_id)) continue;   // ya llegó al PC
      const d = { ...drinkFrom(b), pending: op.qid };
      if (!ep || ep.end || (ep.drinks.length && ms(d.start) - ms(lastEnd(ep)) > GAP_H * 3600e3)) {
        if (ep?.drinks.length && !ep.id) {   // el episodio anterior pasa al historial del iPhone
          V.history = [{ id: null, start: ep.start, end: ep.end || lastEnd(ep), n: ep.drinks.length,
            g: Math.round(ep.drinks.reduce((a, x) => a + grams(x.ml, x.abv), 0) * 10) / 10 }, ...(V.history || [])];
        }
        ep = { id: null, start: d.start, end: null, fed: null, drinks: [], readings: [] };
      }
      ep.drinks.push(d);
      if (d.start < ep.start) ep.start = d.start;
    } else if (op.path === '/api/drink/delete' && ep) {
      ep.drinks = ep.drinks.filter((d) => d.id !== b.id);
    } else if (op.path === '/api/reading' && ep) {
      if (ep.readings.some((r) => r.client_id && r.client_id === b.client_id)) continue;
      ep.readings.push({ client_id: b.client_id, t: b.t, raw: b.value, unit: b.unit, value_gL: toGL(b.value, b.unit), pending: op.qid });
    } else if (op.path === '/api/reading/delete' && ep) {
      ep.readings = ep.readings.filter((r) => r.id !== b.id);
    } else if (op.path === '/api/episode/fed' && ep) {
      ep.fed = b.fed;
    } else if (op.path === '/api/episode/end' && ep && !ep.end) {
      ep.end = b.t;
    } else if (op.path === '/api/profile') {
      V.profile = { sex: b.sex, age: b.age, height: b.height, weight: b.weight };
    }
  }
  if (!V.profile && BUNDLE?.profile) V.profile = BUNDLE.profile;   // tus datos del PC, sin volver a escribirlos
  // 4 h sin bebidas cierran el episodio también cuando solo existe en el iPhone
  if (ep && !ep.end && ep.drinks.length && Date.now() - ms(lastEnd(ep)) > GAP_H * 3600e3) ep.end = lastEnd(ep);
  if (ep) {
    ep.drinks.sort((a, b) => a.start.localeCompare(b.start));
    ep.open = !ep.end;
    ep.grams = ep.drinks.reduce((a, d) => a + grams(d.ml, d.abv), 0);
    ep.estimate = estimateFor(ep, V.profile);
  }
  V.episode = ep;
  V.pending = queue().length;
  return V;
}

// La curva solo cambia si cambian bebidas, comida o perfil. Se calcula en un Worker; mientras, se ve la anterior.
// El último cálculo se guarda en el iPhone: al abrir Copa la franja sale al instante, sin esperar.
const MK = 'pulso-sim';
let { key: simKey = '', sim: simVal = null } = read(MK, {});
let wantKey = '', worker = null;
const keep = (key, sim) => {
  simKey = key; simVal = sim;
  const r4 = (a) => a.map((v) => Math.round(v * 1e4) / 1e4);
  try { write(MK, { key, sim: { ...sim, p10: r4(sim.p10), p50: r4(sim.p50), p90: r4(sim.p90) } }); } catch { /* sin espacio: da igual */ }
};
try {
  worker = new Worker('bac-worker.js', { type: 'module' });
  worker.onmessage = (e) => { if (e.data.key === wantKey) { keep(e.data.key, e.data.sim); render(); } };
  worker.onerror = () => { worker = null; wantKey = ''; render(); };   // sin Worker: se calcula aquí mismo
} catch { worker = null; }

function estimateFor(ep, profile) {
  if (!profile || !ep.drinks.length) return null;
  const key = JSON.stringify([profile, ep.fed, ep.drinks.map((d) => [d.start, d.end, d.ml, d.abv])]);
  if (key !== simKey && key !== wantKey) {
    wantKey = key;
    const drinks = ep.drinks.map((d) => ({ start: ms(d.start), end: ms(d.end), g: grams(d.ml, d.abv) }));
    if (worker) worker.postMessage({ key, drinks, profile, fed: ep.fed });
    else keep(key, simulate(drinks, profile, ep.fed));
  }
  return simVal ? summarize(simVal, Date.now()) : 'calculando';
}

/* ---------- aviso con deshacer ---------- */
function toast(msg, { action, label = 'Deshacer', error = false } = {}) {
  const t = $('toast'), b = $('toast-undo');
  clearTimeout(toastTimer);
  $('toast-msg').textContent = msg;
  t.classList.toggle('error', error);
  b.hidden = !action;
  b.textContent = label;
  b.onclick = action ? () => { hideToast(); action(); } : null;
  t.hidden = false;
  toastTimer = setTimeout(hideToast, action ? 7000 : 3500);
}
function hideToast() { $('toast').hidden = true; }

/* ---------- acciones: todas se guardan primero en el iPhone ---------- */
function commit(path, body, label) {
  const qid = enqueue(path, body, label);
  render();
  sync();
  return qid;
}

function removeDrink(d) {                   // pendiente: se borra de la cola; ya en el PC: se pide borrarla
  if (d.client_id) removeEntry(d.client_id);   // el registro del iPhone (resumen) también la quita
  if (d.pending) unqueue(d.pending);
  else commit('/api/drink/delete', { id: d.id }, `quitar ${d.kind}`);
  render();
}
function removeReading(r) {
  if (r.pending) unqueue(r.pending);
  else commit('/api/reading/delete', { id: r.id }, 'quitar lectura');
  render();
}

function addDrink(body, label) {
  const before = view().episode;
  if (body.preset) {                       // botón: se resuelve aquí para que el registro sepa tipo, ml y %
    const p = todasLasBebidas().find((x) => x.id === body.preset) || DEFAULT_PRESETS[0];
    body = { kind: p.label, cat: p.cat || 'otra', ml: p.ml, abv: p.abv, min: p.min, start: body.start };
  }
  body = { ...body, start: body.start || nowISO(), client_id: body.client_id || newId() };
  const cid = commit('/api/drink', body, label);
  addEntry({ cid, start: body.start, end: drinkFrom(body).end, kind: body.kind, cat: body.cat, ml: body.ml, abv: body.abv });
  const fed = read(FK, null);
  if (fed && !(before?.open)) { commit('/api/episode/fed', { fed }, 'comida'); localStorage.removeItem(FK); }
  toast(`Añadido: ${label} · ${hhmm(body.start)}`, { action: () => undoDrink(cid) });
}
async function undoDrink(cid) {
  if (queue().some((op) => op.qid === cid)) { unqueue(cid); render(); return; }
  const d = view().episode?.drinks.find((x) => x.client_id === cid);
  if (d) removeDrink(d);
  toast('Bebida quitada');
}

/* ---------- pintar ---------- */
function render() {
  const V = view(), ep = V.episode, open = !!ep?.open;
  status(V);
  estimate(V);
  chart(V);
  presets(V.presets);
  const fed = open ? ep.fed : read(FK, null);
  $('fed').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(fed === b.dataset.fed)));
  $('list-h').textContent = open ? 'Esta vez' : 'Última vez';
  list(ep);
  $('end-ep').hidden = !open;
  history(V);
  document.body.classList.add('ready');   // app.css oculta main hasta el primer pintado
}

function status(V) {
  const el = $('sync'), n = V.pending;
  const cambios = `${n} ${n === 1 ? 'cambio' : 'cambios'}`;
  const txt = link === 'solo' ? ''
    : link === 'llave' ? (HOSTED ? 'El PC no acepta la llave. Lo apuntado se guarda aquí; revísala en «Conectar con el PC».'
      : 'Este aparato no tiene la llave del PC. Lo apuntado se guarda aquí; recarga la página para escribirla.')
    : link === 'sin-red' ? `Sin conexión con el PC: todo se calcula y se guarda en el iPhone.${n ? ` ${cambios} se enviarán solos.` : ''}`
      : n && link === 'ok' ? `Enviando ${cambios} al PC…` : '';
  el.textContent = HOSTED ? '' : txt;            // la copia publicada no habla del PC: copia sola, en silencio
  el.hidden = HOSTED || !txt;
  const pc = $('pc-state');
  if (pc) {
    const last = read(LK, 0);
    pc.textContent = !PC ? 'Copia en el PC: desactivada.'
      : n ? `${cambios} esperan al PC. Se copian solos cuando el iPhone tenga Tailscale encendido y el PC esté despierto.`
        : last ? `Copia en el PC al día (última: ${dlong(isoOf(last))}, ${clock(last)}).` : 'Copia en el PC: aún no ha conectado nunca.';
  }
}

function estimate(V) {
  const el = $('est'), ep = V.episode;
  if (!V.profile) {
    el.innerHTML = `<div class="est-empty"><h1>Falta un dato para estimar</h1>
      <p>Para calcular la franja hacen falta tu sexo biológico, edad, altura y peso. Puedes ir registrando bebidas igualmente.</p>
      <button type="button" class="btn primary wide" id="cta-profile">Añadir tus datos</button></div>`;
    $('cta-profile').onclick = () => openDlg('d-profile');
    return;
  }
  if (!ep || !ep.drinks.length) {
    el.innerHTML = '<div class="est-empty"><h1>Sin bebidas registradas</h1><p>La primera bebida que añadas abre un episodio nuevo.</p></div>';
    return;
  }
  if (ep.estimate === 'calculando') {     // mismo hueco que la franja final: la pantalla no salta
    el.innerHTML = `<h1 class="est-k">${ep.open ? 'Ahora · estimado, no medido' : `Último episodio · ${esc(dlong(ep.start))}`}</h1>
      <p class="range" aria-hidden="true">…</p><p class="est-sub">Calculando la franja…</p>${ep.open ? '<p class="est-sub">&nbsp;</p>' : ''}`;
    return;
  }
  const e = ep.estimate, pk = e.peak;
  const peakAt = clock(e.t0 + pk.minute * 60000);
  const peakTxt = `pico estimado ${nf(pk.p10)}–${nf(pk.p90)} g/L hacia las ${peakAt}`;
  if (!ep.open) {
    el.innerHTML = `<h1 class="est-k">Último episodio · ${esc(dlong(ep.start))}</h1>
      <p class="range">${nf(pk.p10)}–${nf(pk.p90)}<small>g/L</small></p>
      <p class="est-sub">Pico estimado, lo más probable <b>${nf(pk.p50)}</b> hacia las ${peakAt} · ${ep.drinks.length} ${ep.drinks.length === 1 ? 'bebida' : 'bebidas'}, ${nf(ep.grams, 0)} g de alcohol</p>`;
    return;
  }
  const n = e.now;
  if (!n) {
    el.innerHTML = `<h1 class="est-k">Aún no has empezado</h1><p class="est-sub">Tu primera bebida empieza a las ${hhmm(ep.drinks[0].start)}. ${peakTxt}.</p>`;
    return;
  }
  // Siempre con cifra (lo pidió Simón): franja en g/L y equivalente en % BAC. Nada de «sobrio» ni hora de «cero».
  const rising = Date.now() < e.t0 + pk.minute * 60000;
  const trend = rising ? `Subiendo: ${peakTxt}` : `Bajando · ${peakTxt.replace('pico estimado', 'el pico fue')}`;
  el.innerHTML = `<h1 class="est-k">Ahora · estimado, no medido</h1>
    <p class="range">${nf(n.p10)}–${nf(n.p90)}<small>g/L</small></p>
    <p class="est-sub">Lo más probable: <b>${nf(n.p50)} g/L</b> (${nf(n.p50 / 10, 3)} % BAC) · ${trend}${!rising && n.p90 < 0.05 ? '. Que salga casi 0 no indica que puedas conducir.' : ''}</p>
    <p class="est-sub">${ep.fed ? `Marcado ${FED[ep.fed]}.` : 'Sin marcar si has comido: franja más ancha.'}</p>`;
}

/* ---------- gráfico: franja p10–p90, mediana, bebidas y lecturas medidas ---------- */
function chart(V) {
  const box = $('est-chart'), ep = V.episode, e = ep?.estimate;
  if (e === 'calculando') { box.innerHTML = '<div class="est-ph" aria-hidden="true"></div>'; return; }
  if (!V.profile || !e) { box.innerHTML = ''; return; }
  const t0 = e.t0;
  const minOf = (iso) => (ms(iso) - t0) / 60000;
  const nowMin = (Date.now() - t0) / 60000;
  const reads = ep.readings.map((r) => ({ m: minOf(r.t), v: r.value_gL }));
  const c = e.curve;
  const xMax = Math.max(c.at(-1)[0], ep.open ? nowMin + 15 : 0, ...reads.map((r) => r.m + 10), 60);
  const yMax = Math.max(0.1, ...c.map((p) => p[3]), ...reads.map((r) => r.v)) * 1.15;
  const W = Math.max(280, box.clientWidth || 340), H = 180, L = 34, R = 8, T = 10, B = 26;
  const x = (m) => L + (m / xMax) * (W - L - R);
  const y = (v) => T + (1 - v / yMax) * (H - T - B);
  const up = c.map((p) => `${x(p[0]).toFixed(1)},${y(p[3]).toFixed(1)}`);
  const dn = c.map((p) => `${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).reverse();
  const mid = c.map((p, i) => `${i ? 'L' : 'M'}${x(p[0]).toFixed(1)},${y(p[2]).toFixed(1)}`).join('');
  const step = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20].find((s) => yMax / s <= 4) || 50;
  let grid = '';
  for (let v = step; v < yMax; v += step) {
    grid += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${nf(v, step < 1 ? 1 : 0)}</text>`;
  }
  const fit = Math.max(2, Math.floor((W - L - R) / 52));    // etiquetas que caben sin pisarse
  const hourEvery = [60, 120, 180, 240, 360, 480, 720].find((s) => xMax / s <= fit) || 720;
  const off = (60 - new Date(t0).getMinutes()) % 60;
  for (let m = off; m <= xMax; m += hourEvery) {
    grid += `<text class="ax" x="${x(m)}" y="${H - 6}" text-anchor="middle">${String(new Date(t0 + m * 60000).getHours()).padStart(2, '0')}:00</text>`;
  }
  const ticks = ep.drinks.map((d) => `<rect class="tk" x="${x(minOf(d.start)) - 1}" y="${H - B - 8}" width="2" height="8" rx="1"/>`).join('');
  const meas = reads.map((r) => `<circle class="meas" cx="${x(r.m)}" cy="${y(r.v)}" r="5"/>`).join('');
  const nowL = ep.open && nowMin <= xMax ? `<line class="now" x1="${x(nowMin)}" x2="${x(nowMin)}" y1="${T}" y2="${H - B}"/>` : '';
  const pk = e.peak;
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img"
      aria-label="Franja estimada de alcohol en sangre: pico entre ${nf(pk.p10)} y ${nf(pk.p90)} g/L.${reads.length ? ` ${reads.length} lectura(s) medida(s).` : ''}">
      ${grid}<polygon class="band" points="${up.concat(dn).join(' ')}"/><path class="mid" d="${mid}"/>${ticks}${nowL}${meas}
      <line class="cross" x1="0" x2="0" y1="${T}" y2="${H - B}" visibility="hidden"/></svg>
    <div class="key"><span><i class="k-band"></i>Estimado (80 % de los casos)</span><span><i class="k-drink"></i>Bebida</span>${reads.length ? '<span><i class="k-meas"></i>Medido</span>' : ''}</div>
    <p class="est-sub" id="est-read" aria-hidden="true">&nbsp;</p>`;
  const svg = box.querySelector('svg'), cross = svg.querySelector('.cross'), out = $('est-read');
  svg.addEventListener('pointermove', (ev) => {
    const r = svg.getBoundingClientRect();
    const m = ((ev.clientX - r.left) * (W / r.width) - L) / (W - L - R) * xMax;
    if (m < 0 || m > c.at(-1)[0]) { cross.setAttribute('visibility', 'hidden'); out.innerHTML = '&nbsp;'; return; }
    const p = c.reduce((a, b) => (Math.abs(b[0] - m) < Math.abs(a[0] - m) ? b : a));
    cross.setAttribute('x1', x(p[0])); cross.setAttribute('x2', x(p[0])); cross.setAttribute('visibility', 'visible');
    out.textContent = `${clock(t0 + p[0] * 60000)} · estimado ${nf(p[1])}–${nf(p[3])} g/L`;
  });
  svg.addEventListener('pointerleave', () => { cross.setAttribute('visibility', 'hidden'); out.innerHTML = '&nbsp;'; });
}

function presets(ps) {
  const box = $('presets');
  const sig = ps.map((p) => p.id).join();
  if (box.dataset.sig === sig) return;
  box.dataset.sig = sig;
  box.innerHTML = ps.map((p) => `<button type="button" class="preset" data-id="${esc(p.id)}">
      <b>${esc(p.label)}</b><span>${p.ml} ml · ${nf(p.abv, 0)} %</span></button>`).join('');
  box.querySelectorAll('.preset').forEach((b) => b.addEventListener('click', () => {
    addDrink({ preset: b.dataset.id }, b.querySelector('b').textContent);
  }));
}

/* ---------- lista del episodio ---------- */
function list(ep) {
  const box = $('drinks');
  const tag = (x) => (x.pending ? ' · <span class="pend">solo en el iPhone</span>' : '');
  const rows = [
    ...(ep?.drinks || []).map((d, i) => ({ t: d.start, html: `<div class="drink${d.pending ? ' pending' : ''}"><strong>${esc(d.kind)}</strong>
        <span class="meta">${hhmm(d.start)}–${hhmm(d.end)} · ${nf(d.ml, 0)} ml · ${nf(d.abv, 1).replace(',0', '')} % · ${nf(grams(d.ml, d.abv), 0)} g${tag(d)}</span>
        <button type="button" data-drink="${i}" aria-label="Quitar ${esc(d.kind)} de las ${hhmm(d.start)}">Quitar</button></div>` })),
    ...(ep?.readings || []).map((r, i) => ({ t: r.t, html: `<div class="drink reading${r.pending ? ' pending' : ''}"><strong>${nf(r.value_gL)} g/L</strong>
        <span class="meta">${hhmm(r.t)} · alcoholímetro: ${nf(r.raw, r.unit === 'pct' ? 3 : 2)} ${UNIT[r.unit]}${tag(r)}</span>
        <button type="button" data-read="${i}" aria-label="Quitar la lectura de las ${hhmm(r.t)}">Quitar</button></div>` })),
  ].sort((a, b) => a.t.localeCompare(b.t));
  box.innerHTML = rows.length ? rows.map((r) => r.html).join('') : '<p class="empty muted">Nada registrado todavía.</p>';
  box.querySelectorAll('[data-drink]').forEach((b) => b.addEventListener('click', () => {
    const d = ep.drinks[Number(b.dataset.drink)];
    removeDrink(d);
    if (!d.pending) toast(`Quitado: ${d.kind}`, { action: () => addDrink({ kind: d.kind, cat: d.cat, ml: d.ml, abv: d.abv, start: d.start, end: d.end }, d.kind) });
    else toast(`Quitado: ${d.kind}`);
  }));
  box.querySelectorAll('[data-read]').forEach((b) => b.addEventListener('click', () => {
    const r = ep.readings[Number(b.dataset.read)];
    removeReading(r);
    toast('Lectura quitada', { action: () => commit('/api/reading', { value: r.raw, unit: r.unit, t: r.t, client_id: newId() }, 'lectura') });
  }));
}

/* Fase 2: la noche siguiente frente a tu normal (datos de Garmin ya medidos; lo calcula el PC). */
const FLAG = { peor: 'peor que tu normal', mejor: 'mejor que tu normal', normal: 'dentro de tu normal' };
const mval = (m, v) => `${nf(v, m.unit === 'h' ? 1 : 0)}${m.unit ? ` ${m.unit}` : ''}`;
function impactHtml(imp) {
  if (!imp) return '';
  if (imp.pending) return `<p class="imp-note">Noche siguiente: ${esc(imp.pending)}</p>`;
  if (!imp.metrics.length) return '';
  return `<p class="imp-note">Esa noche (${esc(dlong(imp.night))}), frente a tus noches normales:</p><ul class="imp">${imp.metrics.map((m) => `<li class="imp-${m.flag || 'nd'}">
      <span>${esc(m.label)}</span><b>${mval(m, m.value)}</b>
      <span class="imp-base">${m.base == null ? 'aún sin línea base' : `normal ${mval(m, m.base)} · ${FLAG[m.flag]}`}</span></li>`).join('')}</ul>`;
}
function summaryHtml(sm) {
  if (!sm) return '';
  if (!sm.metrics.length) return sm.episodes ? `<p class="hint">Con ${sm.needed} noches con datos de Garmin verás la media de cómo te afecta el alcohol (llevas ${sm.episodes}).</p>` : '';
  return `<div class="panel imp-sum"><p class="imp-note">De media en tus ${sm.episodes} noches con alcohol, frente a tu normal:</p><ul class="imp">${sm.metrics.map((m) => {
    const worse = m.delta * m.sign < 0;
    return `<li class="imp-${worse ? 'peor' : 'mejor'}"><span>${esc(m.label)}</span><b>${m.delta > 0 ? '+' : ''}${mval(m, m.delta)}</b>
      <span class="imp-base">peor de lo normal en ${m.worse} de ${m.n} noches</span></li>`;
  }).join('')}</ul><p class="hint">Es una asociación: esas noches también puede influir dormir tarde, el ejercicio o estar enfermo.</p></div>`;
}
function history(V) {
  const ep = V.episode;
  let past = (V.history || []).filter((h) => !(ep?.open && h.id != null && h.id === ep.id));
  if (ep && !ep.open && ep.drinks.length && !past.some((h) => h.start === ep.start)) {
    past = [{ id: ep.id, start: ep.start, end: ep.end, n: ep.drinks.length, g: Math.round(ep.grams * 10) / 10 }, ...past];
  }
  let sum = V.impact_summary;
  if (BUNDLE?.daily) {            // web publicada: lo calcula el iPhone con tus noches de Garmin
    const skip = episodeNights(BUNDLE.daily, past);
    past = past.map((h) => ({ ...h, impact: h.impact || impactOf(BUNDLE.daily, h, skip) }));
    sum = summaryOf(BUNDLE.daily, past);
  }
  $('imp-sum').innerHTML = HOSTED && !BUNDLE
    ? '<p class="hint">Para ver cómo dormiste después, abre <a href="./">Pulso</a> una vez y pega tu llave.</p>' : summaryHtml(sum);
  $('history').innerHTML = past.length
    ? past.map((h) => `<div class="drink hist"><strong>${esc(dlong(h.start))}</strong>
        <span class="meta">${hhmm(h.start)}${h.end ? `–${hhmm(h.end)}` : ''} · ${h.n} ${h.n === 1 ? 'bebida' : 'bebidas'} · ${nf(h.g || 0, 0)} g de alcohol</span>${impactHtml(h.impact)}</div>`).join('')
    : '<p class="empty muted">Aún no hay episodios anteriores.</p>';
}

/* ---------- formularios: se validan aquí (sin PC no hay quien lo haga después) ---------- */
const dec = (v) => Number(String(v).trim().replace(',', '.'));
function atToday(hm) {   // "HH:MM" → ISO local; si queda en el futuro, era de ayer
  if (!hm) return undefined;
  const d = new Date(); const [h, m] = hm.split(':').map(Number);
  d.setHours(h, m, 0, 0);
  if (d.getTime() > Date.now() + 5 * 60000) d.setDate(d.getDate() - 1);
  return isoOf(d.getTime());
}
const range = (v, lo, hi, what) => (v < lo || v > hi ? `${what} está fuera de rango (${nf(lo, lo % 1 ? 1 : 0)}–${nf(hi, hi % 1 ? 1 : 0)}).` : '');

function openDlg(id) {
  if (id === 'd-favs') { renderFavs(); $(id).showModal(); return; }
  const d = $(id), f = d.querySelector('form');
  f.querySelector('.err').textContent = '';
  f.querySelectorAll('[aria-invalid]').forEach((i) => i.removeAttribute('aria-invalid'));
  const now = clock(Date.now());
  if (id === 'd-other') { f.start.value = now; f.end.value = ''; f.fav.checked = false; f.cat.value = 'cerveza'; }
  if (id === 'd-reading') f.t.value = now;
  const p = view().profile;
  if (id === 'd-pc') { f.url.value = PC?.url || ''; f.key.value = PC?.key || ''; }
  if (id === 'd-profile' && p) {
    f.querySelector(`input[name=sex][value=${p.sex}]`).checked = true;
    f.age.value = p.age; f.height.value = p.height; f.weight.value = String(p.weight).replace('.', ',');
  }
  d.showModal();
}

function wire(id, build) {
  const d = $(id), f = d.querySelector('form'), err = f.querySelector('.err');
  f.addEventListener('submit', (ev) => {
    if (ev.submitter?.value === 'cancel') return;            // cierra solo
    ev.preventDefault();
    err.textContent = '';
    f.querySelectorAll('[aria-invalid]').forEach((i) => i.removeAttribute('aria-invalid'));
    const bad = [...f.querySelectorAll('[required]')].filter((i) => !i.value.trim() || (i.inputMode === 'decimal' || i.inputMode === 'numeric') && !Number.isFinite(dec(i.value)));
    if (bad.length) {
      bad.forEach((i) => i.setAttribute('aria-invalid', 'true'));
      err.textContent = 'Revisa los campos marcados: hacen falta números.';
      bad[0].focus();
      return;
    }
    const problem = build(f);                                 // devuelve un texto de error o nada
    if (problem) { err.textContent = problem; return; }       // el formulario conserva lo escrito
    d.close();
  });
}

wire('d-other', (f) => {
  const ml = dec(f.ml.value), abv = dec(f.abv.value), start = atToday(f.start.value) || nowISO(), end = atToday(f.end.value);
  const kind = f.kind.value.trim() || 'Bebida', cat = f.cat.value;
  const p = range(ml, 1, 2000, 'La cantidad en ml') || range(abv, 0.1, 96, 'La graduación')
    || (grams(ml, abv) > 120 ? `Eso son ${nf(grams(ml, abv), 0)} g de alcohol en una sola bebida. Revisa los ml y el %.` : '')
    || (end && end < start ? 'La hora de fin es anterior a la de inicio.' : '');
  if (p) return p;
  if (f.fav.checked) {                       // se guarda como favorita para la próxima vez
    const min = end ? Math.max(1, Math.round((ms(end) - ms(start)) / 60000)) : 20;
    write(KF, [...favoritas().filter((x) => x.label !== kind), { id: `fav-${newId()}`, label: kind, ml, abv, min, cat }]);
  }
  addDrink({ kind, cat, ml, abv, start, end }, kind);
  return '';
});
wire('d-reading', (f) => {
  const value = dec(f.value.value), unit = f.unit.value;
  const p = range(value, 0, { pct: 0.6, mgL: 3, gL: 6 }[unit], 'La lectura');
  if (p) return p;
  const cid = commit('/api/reading', { value, unit, t: atToday(f.t.value) || nowISO(), client_id: newId() }, 'lectura');
  toast(`Lectura guardada: ${nf(toGL(value, unit))} g/L medidos`, {
    action: () => { const r = view().episode?.readings.find((x) => x.client_id === cid); if (r) removeReading(r); else { unqueue(cid); render(); } },
  });
  return '';
});
wire('d-profile', (f) => {
  const sex = f.querySelector('input[name=sex]:checked')?.value;
  if (!sex) return 'Elige el sexo biológico (la fórmula de agua corporal lo necesita).';
  const age = dec(f.age.value), height = dec(f.height.value), weight = dec(f.weight.value);
  const p = range(age, 16, 100, 'La edad') || range(height, 120, 230, 'La altura en cm') || range(weight, 30, 250, 'El peso en kg');
  if (p) return p;
  commit('/api/profile', { sex, age, height, weight }, 'tus datos');
  toast('Datos guardados');
  return '';
});

wire('d-pc', (f) => {
  const url = f.url.value.trim().replace(/\/+$/, ''), key = f.key.value.trim();
  if (!url && !key) { PC = null; write(PK, null); link = 'solo'; render(); toast('Copia en el PC desactivada: todo sigue en este iPhone'); return ''; }
  if (!/^(https:\/\/[^/\s]+|http:\/\/(127\.0\.0\.1|localhost)(:\d+)?)$/.test(url)) return 'La dirección empieza por https:// y no lleva nada después del nombre (copia la de Tailscale).';
  PC = { url, key }; write(PK, PC); link = 'desconocido';
  toast('Conectando con el PC…');
  sync();
  return '';
});

function renderFavs() {
  const fs = favoritas();
  $('favs-list').innerHTML = fs.length ? fs.map((x) => `<div class="drink"><strong>${esc(x.label)}</strong>
    <span class="meta">${nf(x.ml, 0)} ml · ${nf(x.abv, 1).replace(',0', '')} % · ${esc(CATEGORIAS[x.cat] || x.cat)}</span>
    <button type="button" data-fav="${esc(x.id)}" aria-label="Quitar ${esc(x.label)} de mis bebidas">Quitar</button></div>`).join('')
    : '<p class="empty muted">Aún no tienes bebidas guardadas. Al añadir una bebida, marca «Guardar en mis bebidas».</p>';
  $('favs-list').querySelectorAll('[data-fav]').forEach((b) => b.addEventListener('click', () => {
    write(KF, favoritas().filter((x) => x.id !== b.dataset.fav)); renderFavs(); render();
  }));
}
$('open-favs').onclick = () => openDlg('d-favs');

/* ---------- controles fijos ---------- */
$('open-other').onclick = () => openDlg('d-other');
$('open-reading').onclick = () => openDlg('d-reading');
$('open-profile').onclick = () => openDlg('d-profile');
$('open-pc').hidden = true;      // sin copia al PC desde el iPhone (no Tailscale)
$('pc-state').hidden = true;
if (HOSTED) datos().then((r) => { if (r.estado === 'ok') { BUNDLE = r.datos; render(); } });
$('open-pc').onclick = () => { $('d-profile').close(); openDlg('d-pc'); };
$('end-ep').onclick = () => {
  commit('/api/episode/end', { t: nowISO() }, 'cerrar episodio');
  toast('Episodio cerrado. La próxima bebida abre uno nuevo.');
};
$('fed').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
  const fed = b.getAttribute('aria-pressed') === 'true' ? null : b.dataset.fed;
  if (view().episode?.open) commit('/api/episode/fed', { fed }, 'comida');
  else { write(FK, fed); render(); }                       // sin episodio: se aplicará a la primera bebida
}));

let lastW = innerWidth;
addEventListener('resize', () => { if (innerWidth !== lastW) { lastW = innerWidth; chart(view()); } });
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
addEventListener('online', () => sync());
setInterval(() => { if (!document.hidden) { render(); sync(); } }, 60000);
desde();                                       // primer uso: desde aquí el registro está completo
if (S || queue().length) render();             // al instante con lo guardado en el iPhone; la 1.ª vez, espera al PC
sync();
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js');
