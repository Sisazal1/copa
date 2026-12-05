import { HOSTED, datos, setLlave } from './cifrado.js';

const demoName = new URLSearchParams(location.search).get('demo');
const demo = demoName !== null;
const $ = (id) => document.getElementById(id);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = (v, d = 0) => (v == null || Number.isNaN(v) ? '—' : Number(v).toLocaleString('es-ES', { maximumFractionDigits: d, minimumFractionDigits: d }));
const sgn = (v, d = 0) => (v == null ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '±') + nf(Math.abs(v), d));
const hm = (s) => { if (s == null) return '—'; const m = Math.round(s / 60); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
const clock = (iso) => (iso ? String(iso).slice(11, 16) : '—');
const dlong = (d) => new Date(d + 'T12:00').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
const dshort = (d) => new Date(d + 'T12:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
const mean = (xs) => { const v = xs.filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const icon = (id) => `<svg class="i" aria-hidden="true"><use href="#i-${id}"/></svg>`;

async function load(name) {
  try { const r = await fetch(name, { cache: 'no-store' }); return r.ok ? r.json() : null; } catch { return null; }
}

function recState(v) {
  if (v == null) return { label: 'Calibrando', c: 'var(--ink-3)', i: 'wait' };
  if (v >= 67) return { label: 'Recuperado', c: 'var(--good)', i: 'up' };
  if (v >= 34) return { label: 'Normal', c: 'var(--warn)', i: 'mid' };
  return { label: 'Baja', c: 'var(--bad)', i: 'down' };
}

/* ---------- hoy ---------- */
const ZONES = [
  { lo: 67, hi: 100, name: 'Recuperado', c: 'var(--good)' },
  { lo: 34, hi: 67, name: 'Normal', c: 'var(--warn)' },
  { lo: 0, hi: 34, name: 'Baja', c: 'var(--bad)' },
];
const zoneOf = (v) => (v >= 67 ? ZONES[0] : v >= 34 ? ZONES[1] : ZONES[2]);
const widthOf = (id) => { const el = typeof id === 'string' ? $(id) : id, cs = getComputedStyle(el); return Math.max(240, Math.round((el.clientWidth || 640) - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight))); };
const dayLabel = (d) => (d === new Date().toLocaleDateString('sv-SE') ? 'hoy' : dshort(d));
let heroDrawn = false;

function hoverable(svg, { n, x0, step, cx, label }) {
  const tip = $('tip'), cross = svg.querySelector('.cross'), hit = svg.querySelector('.hit');
  const move = (ev) => {
    const p = svg.createSVGPoint(); p.x = ev.clientX; p.y = ev.clientY;
    const sx = p.matrixTransform(svg.getScreenCTM().inverse()).x;
    const i = Math.max(0, Math.min(n - 1, Math.floor((sx - x0) / step)));
    cross.setAttribute('x1', cx(i)); cross.setAttribute('x2', cx(i)); cross.setAttribute('visibility', 'visible');
    tip.hidden = false; tip.textContent = label(i);
    tip.style.left = Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, ev.clientX - tip.offsetWidth / 2)) + 'px';
    tip.style.top = ev.clientY - 48 + 'px';
  };
  hit.addEventListener('pointermove', move);
  hit.addEventListener('pointerdown', move);
  hit.addEventListener('pointerleave', () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); });
}

function hero(days) {
  const t = days[days.length - 1], v = t.recovery, st = recState(v);
  const last = days.slice(-30), vals = last.map((d) => d.recovery);
  const m30 = mean(vals), m7 = mean(vals.slice(-7));
  $('hero').innerHTML = `
    <div class="hero-top" style="--c:${st.c}">
      <div class="score" aria-hidden="true">${v == null ? '—' : v}</div>
      <div class="hero-meta">
        <div class="state">${icon(st.i)}${st.label}</div>
        <p class="hero-sub">Recuperación de hoy<span class="sr-only">: ${v == null ? 'calibrando' : `${v} de 100`}</span></p>
      </div>
    </div>
    <figure class="strata" id="strata"></figure>
    ${m30 == null ? '' : `<p class="legend"><span><i></i>media de 30 días <b>${nf(m30)}</b></span><span>media de 7 días <b>${nf(m7)}</b></span></p>`}`;
  const W = widthOf('strata'), G = 78, T = 4, B = 22, H = innerWidth >= 980 ? 220 : 150;
  const n = last.length, step = (W - G) / n, bw = Math.max(3, Math.min(14, step - 3));
  const cx = (i) => step * i + step / 2, y = (val) => T + (H - T - B) * (1 - val / 100);
  let g = ZONES.map((z) => `<rect class="zb" x="0" y="${y(z.hi)}" width="${W - G}" height="${y(z.lo) - y(z.hi)}" fill="${z.c}"/>
    <text class="zl" x="${W - G + 10}" y="${(y(z.hi) + y(z.lo)) / 2 + 4}">${z.name}</text>`).join('');
  g += last.map((d, i) => (d.recovery == null
    ? `<rect class="gap" x="${cx(i) - bw / 2}" y="${y(0) - 2}" width="${bw}" height="2" rx="1"/>`
    : `<rect class="b" x="${cx(i) - bw / 2}" y="${y(d.recovery)}" width="${bw}" height="${Math.max(2, y(0) - y(d.recovery))}" rx="${Math.min(3, bw / 2)}" fill="${zoneOf(d.recovery).c}" opacity="${i === n - 1 ? 1 : 0.55}"/>`)).join('');
  if (m30 != null) g += `<line class="mean" x1="0" x2="${W - G}" y1="${y(m30)}" y2="${y(m30)}"/>`;
  g += `<text class="zt" x="0" y="${H - 4}">${dshort(last[0].day)}</text><text class="zt" x="${cx(n - 1) + bw / 2}" y="${H - 4}" text-anchor="end">${dayLabel(last[n - 1].day)}</text>`;
  g += `<line class="cross" y1="${T}" y2="${y(0)}" visibility="hidden"/><rect class="hit" x="0" y="0" width="${W - G}" height="${H}" fill="transparent"/>`;
  $('strata').innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Recuperación de los últimos ${n} días por zonas: media ${nf(m30)}, hoy ${v == null ? 'sin dato' : v}. Detalle en Tendencias.">${g}</svg>`;
  const svg = $('strata').querySelector('svg');
  hoverable(svg, { n, x0: 0, step, cx, label: (i) => `${dayLabel(last[i].day)} · ${last[i].recovery == null ? 'sin dato' : `${last[i].recovery} · ${zoneOf(last[i].recovery).name}`}` });
  if (!reduce && !heroDrawn) {
    const bars = [...svg.querySelectorAll('.b')], k = bars.length - 1 || 1;
    bars.forEach((el, i) => el.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }],
      { duration: 560, delay: 120 + 320 * Math.pow(i / k, 0.75), easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'backwards' }));
  }
  heroDrawn = true;
}

function zword(z) {
  if (z == null) return '';
  if (Math.abs(z) < 0.5) return 'en tu media';
  return z > 0 ? 'mejor que tu media' : 'peor que tu media';
}

const DRIVERS = [
  { k: 'hrv', label: 'HRV nocturna', get: (d) => d.hrv_night, fmt: (x) => nf(x), unit: 'ms' },
  { k: 'rhr', label: 'Pulso en reposo', get: (d) => d.rhr, fmt: (x) => nf(x), unit: 'lpm' },
  { k: 'sleep', label: 'Sueño', get: (d) => (d.sleep_s ? d.sleep_s / 3600 : null), fmt: (x) => hm(x * 3600), unit: '' },
  { k: 'temp', label: 'Temperatura de la piel', get: (d) => d.skin_temp_dev, fmt: (x) => sgn(x, 1), unit: '°C' },
];

function spark(el, vals, mu, col) {
  const W = el.clientWidth || 300, H = 36, P = 5;
  const present = vals.filter((v) => v != null);
  if (present.length < 2) { el.innerHTML = ''; return; }
  let lo = Math.min(...present, mu ?? Infinity), hi = Math.max(...present, mu ?? -Infinity);
  if (hi === lo) { hi += 1; lo -= 1; }
  const n = vals.length, x = (i) => P + ((W - 2 * P) * i) / (n - 1), y = (v) => P + (H - 2 * P) * (1 - (v - lo) / (hi - lo));
  const segs = []; let cur = [];
  vals.forEach((v, i) => { if (v == null) { if (cur.length) segs.push(cur); cur = []; } else cur.push(`${x(i).toFixed(1)},${y(v).toFixed(1)}`); });
  if (cur.length) segs.push(cur);
  let g = mu == null ? '' : `<line class="mean" x1="${P}" x2="${W - P}" y1="${y(mu)}" y2="${y(mu)}"/>`;
  g += segs.map((s) => `<path class="ln" d="M${s.join('L')}"/>`).join('');
  const li = vals.length - 1;
  if (vals[li] != null) g += `<circle class="dot" cx="${x(li)}" cy="${y(vals[li])}" r="4" style="--c:${col}"/>`;
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true">${g}</svg>`;
}

function drivers(days) {
  const t = days[days.length - 1], parts = t.recovery_parts || {}, last = days.slice(-30);
  const series = DRIVERS.map((r) => last.map(r.get));
  $('drivers').innerHTML = DRIVERS.map((r, j) => {
    const p = parts[r.k], z = p ? Math.max(-3, Math.min(3, p.z)) : null, val = r.get(t), mu = mean(series[j]);
    const col = z == null ? 'var(--ink-3)' : z >= 0.5 ? 'var(--good)' : z <= -0.5 ? 'var(--bad)' : 'var(--ink-2)';
    return `<li style="--c:${col}">
      <span class="k">${r.label}<small>${p ? zword(z) : 'sin línea base aún'}${mu == null ? '' : ` · media 30 días ${r.fmt(mu)}`}</small></span>
      <span class="v">${val == null ? '<span class="na">sin dato</span>' : `${r.fmt(val)}${r.unit ? `<small>${r.unit}</small>` : ''}`}</span>
      <span class="spark" data-j="${j}"></span>
    </li>`;
  }).join('');
  $('drivers').querySelectorAll('.spark').forEach((el) => {
    const j = +el.dataset.j, li = el.closest('li');
    spark(el, series[j], mean(series[j]), getComputedStyle(li).getPropertyValue('--c'));
  });
}

function duo(days) {
  const t = days[days.length - 1], wk = days.slice(-7);
  const active = wk.filter((d) => (d.trimp || 0) > 0).length;
  const wkBars = `<div class="wk" role="img" aria-label="Strain de los últimos 7 días: ${wk.map((d) => `${dshort(d.day)} ${d.strain == null ? 'sin dato' : nf(d.strain, 1)}`).join('; ')}">${wk.map((d) => `<span><i class="${d.strain ? '' : 'z'}" style="height:${Math.max(2, ((d.strain || 0) / 21) * 30)}px"></i>${new Date(d.day + 'T12:00').toLocaleDateString('es-ES', { weekday: 'narrow' }).toUpperCase()}</span>`).join('')}</div>`;
  let strain;
  if (t.strain == null) strain = '<div class="v">—</div><div class="s">calibrando</div>';
  else if ((t.trimp || 0) <= 0) strain = `<div class="v quiet">Hoy sin actividad registrada</div><div class="s">${active ? `${active} de los últimos 7 días con actividad` : 'Ningún día con actividad esta semana'}</div>`;
  else strain = `<div class="v">${nf(t.strain, 1)}<small>/21</small></div><div class="meter" aria-hidden="true"><i style="--c:var(--strain);--w:${(t.strain / 21) * 100}%"></i></div><div class="s">TRIMP ${nf(t.trimp)}</div>`;
  const pct = t.sleep_s && t.sleep_need_s ? Math.min(1, t.sleep_s / t.sleep_need_s) : null;
  const why = t.sleep_need_s == null ? '' : t.sleep_base_s != null
    ? `= tu base ${hm(t.sleep_base_s)} + ⅓ de la deuda (${hm(t.sleep_debt_s)})${t.sleep_extra_s ? ` + ${Math.round(t.sleep_extra_s / 60)} min por el strain de ayer` : ''}`
    : '= tu base + ⅓ de la deuda de sueño';
  $('duo').innerHTML = `
    <div><div class="k">Strain</div>${strain}${wkBars}</div>
    <div>
      <div class="k">Sueño frente a necesidad</div>
      <div class="v">${pct == null ? '—' : nf(pct * 100)}${pct == null ? '' : '<small>%</small>'}</div>
      <div class="meter" aria-hidden="true"><i style="--c:var(--sleep);--w:${(pct || 0) * 100}%"></i></div>
      <div class="s">${t.sleep_need_s ? `dormiste ${hm(t.sleep_s)} · necesitabas ${hm(t.sleep_need_s)}` : 'necesidad: calibrando'}</div>
      ${why ? `<div class="why">${why}</div>` : ''}
    </div>`;
}

/* ---------- coach ---------- */
function insights(ins) {
  const items = ins?.items || [];
  if (!items.length) {
    $('insights').innerHTML = '<div class="lead-ins"><p class="empty">Aún no hay lectura de hoy. Se escribe cada mañana tras sincronizar la banda.</p></div>';
  } else {
    const [a, ...rest] = items;
    $('insights').innerHTML = `
      <article class="lead-ins"><h3>${esc(a.title)}</h3><p>${esc(a.text)}</p>${a.evidence ? `<p class="ev">${esc(a.evidence)}</p>` : ''}</article>
      ${rest.length ? `<ul class="ins-list">${rest.map((x) => `<li><h3>${esc(x.title)}</h3><p>${esc(x.text)}</p>${x.evidence ? `<p class="ev">${esc(x.evidence)}</p>` : ''}</li>`).join('')}</ul>` : ''}
      <p class="by">Escrito por Claude${ins.day ? ` el ${esc(dlong(ins.day))}` : ''}.</p>`;
  }
  $('weekly').innerHTML = ins?.weekly?.text
    ? `<p class="by" style="margin:0 0 10px">Semana del ${esc(ins.weekly.week)}</p>` + ins.weekly.text.split(/\n+/).map((p) => `<p>${esc(p)}</p>`).join('')
    : '<p>Se escribe los lunes.</p>';
}

/* ---------- sueño ---------- */
const STAGES = [
  { lvl: 3, name: 'Despierto', c: 'var(--awake)', key: 'awake_s' },
  { lvl: 2, name: 'REM', c: 'var(--rem)', key: 'rem_s' },
  { lvl: 1, name: 'Ligero', c: 'var(--light)', key: 'light_s' },
  { lvl: 0, name: 'Profundo', c: 'var(--deep)', key: 'deep_s' },
];

const smooth = (pts, k = 5) => pts.map((p, i) => { const w = pts.slice(Math.max(0, i - k), i + k + 1); return [p[0], w.reduce((a, q) => a + q[1], 0) / w.length]; });

function hypnogram(n, W) {
  const L = 64, R = 4, rowH = 26, gap = 8, T = 4, H = T + STAGES.length * (rowH + gap) + 18;
  const x = (m) => L + ((W - L - R) * m) / n.end_min;
  const yRow = (lvl) => T + STAGES.findIndex((s) => s.lvl === lvl) * (rowH + gap);
  let g = STAGES.map((s) => `<text class="lab" x="0" y="${yRow(s.lvl) + rowH / 2 + 4}">${s.name}</text>
    <line class="row" x1="${L}" x2="${W - R}" y1="${yRow(s.lvl) + rowH / 2}" y2="${yRow(s.lvl) + rowH / 2}"/>`).join('');
  g += n.stages.map(([a, b, lvl]) => {
    const s = STAGES.find((q) => q.lvl === lvl); if (!s) return '';
    return `<rect x="${x(a)}" y="${yRow(lvl)}" width="${Math.max(1.5, x(b) - x(a) - 1)}" height="${rowH}" rx="4" fill="${s.c}"/>`;
  }).join('');
  if (n.hr?.length > 4) {
    const hr = smooth(n.hr);
    const hv = hr.map((p) => p[1]), lo = Math.min(...hv), hi = Math.max(...hv);
    const yH = (v) => T + 4 + (STAGES.length * (rowH + gap) - 16) * (1 - (v - lo) / (hi - lo || 1));
    g += `<path class="hr" d="${hr.map((p, i) => `${i ? 'L' : 'M'}${x(Math.max(0, Math.min(n.end_min, p[0]))).toFixed(1)},${yH(p[1]).toFixed(1)}`).join('')}"/>`;
  }
  const start = new Date(n.start);
  for (let m = 60 - start.getMinutes(); m < n.end_min; m += 60) {
    const t = new Date(start.getTime() + m * 60000);
    g += `<text class="tick" x="${x(m)}" y="${H - 2}" text-anchor="middle">${String(t.getHours()).padStart(2, '0')}:00</text>`;
  }
  return `<div class="hypno"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Hipnograma de la noche con el pulso superpuesto. Detalle por fases debajo.">${g}</svg></div>`;
}

const hrvStatus = (s) => ({ BALANCED: 'Equilibrada', UNBALANCED: 'Desequilibrada', LOW: 'Baja', POOR: 'Muy baja', NONE: '—' }[s] || s || '—');

function sleep(days, night) {
  const t = [...days].reverse().find((d) => d.sleep_s) || {};
  $('sleep-date').textContent = t.day ? `Noche hacia el ${dlong(t.day)}` : '';
  if (!t.sleep_s) { $('sleep').innerHTML = '<p class="empty">Sin datos de sueño todavía.</p>'; return; }
  const tot = STAGES.reduce((a, s) => a + (t[s.key] || 0), 0) || 1;
  const fact = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
  const hasNight = night && night.day === t.day && night.stages?.length;
  $('sleep').innerHTML = `
    <div class="sleep-top">
      <div><div class="big">${hm(t.sleep_s)}</div><p>${clock(t.sleep_start)} → ${clock(t.sleep_end)}${t.sleep_need_s ? ` · necesitabas ${hm(t.sleep_need_s)}` : ''}</p></div>
      <div class="r"><div class="big">${nf(t.sleep_score)}<small>/100</small></div><p>puntuación Garmin</p></div>
    </div>
    ${hasNight ? hypnogram(night, widthOf('sleep')) : `<div class="stagebar" aria-hidden="true">${[...STAGES].reverse().map((s) => (t[s.key] ? `<span style="flex:${t[s.key]};background:${s.c}"></span>` : '')).join('')}</div>`}
    <div class="stage-sum">${[...STAGES].reverse().map((s) => `<div><i style="--c:${s.c}"></i>${s.name}<b>${hm(t[s.key] || 0)}</b>${nf(((t[s.key] || 0) / tot) * 100)} %</div>`).join('')}</div>
    <dl class="facts">
      ${fact('Deuda de sueño', hm(t.sleep_debt_s))}
      ${fact('Regularidad 7 días', t.regularity == null ? '<span class="na">calibrando</span>' : `${nf(t.regularity)}<small>/100</small>`)}
      ${fact('Respiración', t.resp_sleep == null ? '<span class="na">sin dato</span>' : `${nf(t.resp_sleep, 1)}<small>rpm</small>`)}
      ${fact('Temperatura de la piel', t.skin_temp_dev == null ? '<span class="na">sin dato</span>' : `${sgn(t.skin_temp_dev, 1)}<small>°C</small>`)}
      ${fact('Estado de la HRV', esc(hrvStatus(t.hrv_status)))}
      ${fact('SpO₂', t.spo2_avg == null ? '<span class="na">tu banda no la da</span>' : `${nf(t.spo2_avg)}<small>%</small>`)}
    </dl>`;
}

/* ---------- tendencias ---------- */
const METRICS = [
  { key: 'recovery', label: 'Recuperación', unit: '', d: 0, kind: 'line', domain: [0, 100], c: 'var(--good)' },
  { key: 'hrv_night', label: 'HRV', unit: 'ms', d: 0, kind: 'line', band: true, c: 'var(--ink)' },
  { key: 'rhr', label: 'Pulso en reposo', unit: 'lpm', d: 0, kind: 'line', band: true, c: 'var(--ink)' },
  { key: 'sleep_h', label: 'Sueño', unit: 'h', d: 1, kind: 'bar', ref: 'need_h', c: 'var(--sleep)' },
  { key: 'strain', label: 'Strain', unit: '/21', d: 1, kind: 'bar', domain: [0, 21], c: 'var(--strain)' },
  { key: 'stress_avg', label: 'Estrés', unit: '', d: 0, kind: 'line', c: 'var(--ink)' },
  { key: 'bb_high', label: 'Body Battery', unit: '', d: 0, kind: 'line', domain: [0, 100], c: 'var(--ink)' },
  { key: 'steps', label: 'Pasos', unit: '', d: 0, kind: 'bar', c: 'var(--ink-2)' },
];
const state = { metric: 'recovery', range: 30 };
const barPath = (x, y, w, h) => { const r = Math.min(4, w / 2, h); return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`; };

function chart(days) {
  const m = METRICS.find((q) => q.key === state.metric);
  const all = days.map((d) => ({ ...d, sleep_h: d.sleep_s ? d.sleep_s / 3600 : null, need_h: d.sleep_need_s ? d.sleep_need_s / 3600 : null }));
  const rows = all.slice(-state.range), vals = rows.map((r) => r[m.key]), present = vals.filter((v) => v != null);
  const W = widthOf('chart'), H = 220, L = 34, R = 10, T = 12, B = 26;
  const avg = mean(present);
  const lastI = vals.findLastIndex((v) => v != null);
  $('chart-read').innerHTML = present.length
    ? `<b>${nf(vals[lastI], m.d)}</b><span>${m.unit ? m.unit + ' · ' : ''}${dshort(rows[lastI].day)} · media del periodo ${nf(avg, m.d)}</span>`
    : '';
  if (!present.length) {
    $('chart').innerHTML = '<p class="empty" style="padding:28px 0">Tu banda no ha dado esta métrica en este periodo.</p>';
    $('chart-table').innerHTML = ''; return;
  }
  let lo = m.domain ? m.domain[0] : Math.min(...present), hi = m.domain ? m.domain[1] : Math.max(...present);
  if (m.kind === 'bar' && !m.domain) lo = 0;
  if (m.ref) hi = Math.max(hi, ...rows.map((r) => r[m.ref] || 0));
  if (hi === lo) { hi += 1; if (m.kind !== 'bar') lo -= 1; }
  const pad = m.domain || m.kind === 'bar' ? 0 : (hi - lo) * 0.18; lo -= pad; hi += pad;
  const n = rows.length, step = (W - L - R) / n;
  const x = (i) => L + step * (i + 0.5), y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  const ticks = [lo, (lo + hi) / 2, hi];
  let g = `<g class="grid">${ticks.map((t) => `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/>`).join('')}</g>`;
  g += `<g class="ax">${ticks.map((t) => `<text x="${L - 8}" y="${y(t) + 4}" text-anchor="end">${nf(t, hi - lo < 5 ? 1 : 0)}</text>`).join('')}`;
  const every = Math.ceil(n / Math.max(3, Math.floor(W / 90)));
  g += rows.map((r, i) => (i % every === 0 ? `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${dshort(r.day)}</text>` : '')).join('') + '</g>';
  if (m.band) {
    const off = days.length - n;
    const bands = rows.map((r, i) => {
      const prev = days.slice(Math.max(0, off + i - 30), off + i).map((d) => d[m.key]).filter((v) => v != null);
      if (prev.length < 7) return null;
      const mu = mean(prev), sd = Math.sqrt(mean(prev.map((v) => (v - mu) ** 2)));
      return [mu - sd, mu + sd, mu];
    });
    const seg = bands.map((b, i) => (b ? i : -1)).filter((i) => i >= 0);
    if (seg.length > 1) {
      const top = seg.map((i) => `${x(i)},${y(Math.min(hi, bands[i][1]))}`).join(' ');
      const bot = seg.slice().reverse().map((i) => `${x(i)},${y(Math.max(lo, bands[i][0]))}`).join(' ');
      g += `<polygon class="band" points="${top} ${bot}"/><polyline class="base" points="${seg.map((i) => `${x(i)},${y(bands[i][2])}`).join(' ')}"/>`;
    }
  }
  if (m.kind === 'bar') {
    const bw = Math.max(2, Math.min(16, step - 3));
    g += rows.map((r, i) => (r[m.key] == null ? '' : `<path class="bar" d="${barPath(x(i) - bw / 2, y(r[m.key]), bw, Math.max(0, y(lo) - y(r[m.key])))}"/>`)).join('');
    if (m.ref) g += `<polyline class="base" points="${rows.map((r, i) => (r[m.ref] ? `${x(i)},${y(r[m.ref])}` : '')).filter(Boolean).join(' ')}"/>`;
  } else {
    const segs = []; let cur = [];
    rows.forEach((r, i) => { const v = r[m.key]; if (v == null) { if (cur.length) segs.push(cur); cur = []; } else cur.push([x(i), y(v)]); });
    if (cur.length) segs.push(cur);
    const base = y(lo);
    g += segs.map((s) => `<path class="area" d="M${s[0][0]},${base}${s.map((p) => `L${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('')}L${s[s.length - 1][0]},${base}Z"/>`).join('');
    g += segs.map((s) => `<path class="ln" d="${s.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('')}"/>`).join('');
    g += `<circle class="dot" cx="${x(lastI)}" cy="${y(vals[lastI])}" r="5"/>`;
  }
  g += `<line class="cross" y1="${T}" y2="${H - B}" visibility="hidden"/><rect class="hit" x="${L}" y="0" width="${W - L - R}" height="${H}" fill="transparent"/>`;
  $('chart').innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="--c:${m.c}" role="img" aria-label="${esc(m.label)}, últimos ${state.range} días. Detalle en la tabla.">${g}</svg>`;
  hoverable($('chart').querySelector('svg'), { n, x0: L, step, cx: x, label: (i) => { const r = rows[i]; return `${dshort(r.day)} · ${r[m.key] == null ? 'sin dato' : nf(r[m.key], m.d) + (m.unit ? ' ' + m.unit : '')}${m.ref && r[m.ref] ? ` · necesidad ${nf(r[m.ref], 1)} h` : ''}`; } });
  $('chart-table').innerHTML = `<div class="tbl" tabindex="0" role="region" aria-label="Datos del gráfico"><table><thead><tr><th>Día</th><th class="r">${esc(m.label)}</th></tr></thead><tbody>${rows.slice().reverse().map((r) => `<tr><td>${dshort(r.day)}</td><td class="r">${nf(r[m.key], m.d)}</td></tr>`).join('')}</tbody></table></div>`;
}

function controls(days) {
  $('metric-chips').innerHTML = METRICS.map((m) => `<button type="button" data-m="${m.key}" aria-pressed="${m.key === state.metric}">${m.label}</button>`).join('');
  $('metric-chips').onclick = (e) => {
    const b = e.target.closest('[data-m]'); if (!b) return;
    state.metric = b.dataset.m;
    $('metric-chips').querySelectorAll('button').forEach((q) => q.setAttribute('aria-pressed', q === b));
    chart(days);
  };
  document.querySelector('.seg').onclick = (e) => {
    const b = e.target.closest('[data-range]'); if (!b) return;
    state.range = +b.dataset.range;
    document.querySelectorAll('.seg button').forEach((q) => q.setAttribute('aria-pressed', q === b));
    chart(days);
  };
}

/* ---------- carga ---------- */
function loadPanel(days) {
  const t = days[days.length - 1];
  const cvBase = mean(days.slice(-60).map((d) => d.hrv_cv7));
  const vo2 = [...days].reverse().find((d) => d.vo2max)?.vo2max;
  const acwrNote = t.acwr == null ? 'Necesita 28 días de carga.' : t.acwr > 1.5 ? 'Subida brusca frente a tu último mes.' : t.acwr < 0.8 ? 'Por debajo de lo que sueles hacer.' : 'Dentro de tu rango habitual.';
  const pos = (v) => Math.max(0, Math.min(100, (v / 2) * 100));
  $('load').innerHTML = `
    <div class="load-row"><span>Carga aguda / crónica</span><span class="v">${nf(t.acwr, 2)}</span>
      ${t.acwr == null ? '' : `<div class="scale" role="img" aria-label="Escala de 0 a 2; zona habitual de 0,8 a 1,3; hoy ${nf(t.acwr, 2)}"><span class="zone" style="left:${pos(0.8)}%;width:${pos(1.3) - pos(0.8)}%"></span><span class="mk" style="left:${pos(t.acwr)}%"></span></div>`}
      <span class="s">${acwrNote} Media de 7 días frente a la de 28.</span></div>
    <div class="load-row"><span>Variación de la HRV en 7 días</span><span class="v">${t.hrv_cv7 == null ? '—' : nf(t.hrv_cv7, 1) + ' %'}</span>
      <span class="s">${t.hrv_cv7 == null ? 'Necesita 5 noches.' : `Tu media: ${nf(cvBase, 1)} %. Si sube, el estrés o la carga no se están absorbiendo bien.`}</span></div>
    <div class="load-row"><span>VO₂max</span><span class="v">${vo2 ? nf(vo2) : '<span class="na">—</span>'}</span><span class="s">${vo2 ? 'Estimación de Garmin.' : 'Tu banda no la da.'}</span></div>`;
}

/* ---------- actividades ---------- */
const TYPES = { walking: 'Caminata', running: 'Carrera', cycling: 'Bici', strength_training: 'Fuerza', indoor_cardio: 'Cardio', stop_watch: 'Cronómetro' };
function acts(list) {
  if (!list.length) { $('acts').innerHTML = '<p class="empty item">No hay actividades en los últimos 120 días.</p>'; return; }
  const zc = ['var(--s3)', 'var(--light)', 'var(--rem)', 'var(--warn)', 'var(--bad)'];
  $('acts').innerHTML = list.slice(0, 6).map((a) => {
    const z = [1, 2, 3, 4, 5].map((i) => a[`z${i}_s`] || 0), zt = z.reduce((p, c) => p + c, 0);
    const name = a.name && !/^(Timed Activity|Walking|Running|Cycling)$/i.test(a.name) ? a.name : TYPES[a.type] || a.type || 'Actividad';
    return `<article class="item">
      <div class="item-h"><strong>${esc(name)}</strong><span>${dshort(a.day)}</span></div>
      ${zt ? `<div class="zones" role="img" aria-label="Zonas de pulso: ${z.map((s, i) => `zona ${i + 1}, ${Math.round(s / 60)} min`).join('; ')}">${z.map((s, i) => (s > 0 ? `<span style="flex:${s / zt};background:${zc[i]}"></span>` : '')).join('')}</div>` : ''}
      <div class="meta"><span>${hm(a.duration_s)}</span>${a.distance_m ? `<span>${nf(a.distance_m / 1000, 1)} km</span>` : ''}${a.avg_hr ? `<span>${nf(a.avg_hr)} lpm de media</span>` : ''}${a.hr_drift_pct != null ? `<span>deriva ${sgn(a.hr_drift_pct, 1)} %</span>` : ''}${a.hrr2 != null ? `<span>baja ${nf(a.hrr2)} lpm en ~2 min</span>` : ''}</div>
    </article>`;
  }).join('');
}

/* ---------- vida ---------- */
function life(corr) {
  const names = { recovery: 'recuperación', sleep_s: 'sueño', hrv_night: 'HRV' };
  const rows = (corr || []).filter((c) => c.n_si > 0);
  if (!rows.length) { $('life').innerHTML = '<p class="empty item">Aún no hay días con salidas, entregas, viajes o gasto registrados.</p>'; return; }
  $('life').innerHTML = rows.map((c) => {
    const d = c.d == null ? null : Math.max(-1, Math.min(1, c.d));
    const w = d == null ? 0 : Math.abs(d) * 50, left = d == null ? 50 : d >= 0 ? 50 : 50 - w;
    const col = !c.solido ? 'var(--ink-3)' : d >= 0 ? 'var(--good)' : 'var(--bad)';
    return `<div class="item">
      <div class="item-h"><strong>${esc(c.evento)} · ${names[c.metrica] || esc(c.metrica)}</strong><span>n ${c.n_si} / ${c.n_no}</span></div>
      <div class="eff">
        <span class="zbar" role="img" aria-label="${c.diff == null ? 'pocos datos' : `efecto ${c.solido ? 'claro' : 'no concluyente'}`}"><i style="left:${left}%;width:${w}%;--c:${col}"></i></span>
        <span class="d">${c.diff == null ? '<span class="flag">pocos datos</span>' : `${sgn(c.diff, 1)} ${esc(c.unidad)}`}</span>
      </div>
      ${c.diff == null ? '' : `<p class="meta" style="margin-top:6px">${c.solido ? '<span class="flag ok">claro</span>' : '<span class="flag">no concluyente</span>'}</p>`}
    </div>`;
  }).join('');
}

function coverage(cov, n) {
  const Lb = { sleep_s: 'Sueño por fases', sleep_score: 'Puntuación de sueño', hrv_night: 'HRV nocturna', rhr: 'Pulso en reposo', bb_high: 'Body Battery', stress_avg: 'Estrés', skin_temp_dev: 'Temperatura de la piel', resp_sleep: 'Respiración', spo2_avg: 'SpO₂', breath_events: 'Variaciones de la respiración', steps: 'Pasos', vo2max: 'VO₂max', training_readiness: 'Training readiness' };
  $('coverage').innerHTML = `<p class="muted" style="margin:0 0 14px">Días con dato en los últimos ${n}.</p><div class="cov">${Object.entries(cov || {}).map(([k, v]) => `<span>${Lb[k] || esc(k)}</span>${v ? `<span class="n">${v}</span>` : '<span class="no">no llega</span>'}`).join('')}</div>`;
}

/* Web publicada: los datos llegan cifrados; la llave se pega una vez y se queda en este iPhone. */
const LLAVE_TXT = {
  'sin-llave': ['Tus datos están cifrados', 'Pega tu llave: el texto del archivo <b>.pulso-token</b> que guardaste en Archivos. Solo hace falta una vez en este iPhone.'],
  'llave-mala': ['Esa llave no abre tus datos', 'Revisa que sea el texto completo del archivo <b>.pulso-token</b>, sin espacios.'],
  'sin-datos': ['Sin conexión todavía', 'Este iPhone aún no tiene tus datos guardados. Ábrelo una vez con internet; después funciona sin conexión.'],
};
function llavePantalla(estado) {
  const [h, p] = LLAVE_TXT[estado];
  $('today-date').textContent = 'Pulso';
  $('main').innerHTML = `<section class="detail llave"><h1>${h}</h1><p class="muted">${p}</p>
    <form id="f-llave" class="panel" novalidate><label for="llave">Llave</label>
    <input id="llave" name="llave" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" required>
    <p class="err" role="alert" id="llave-err"></p><button class="btn primary">Abrir mis datos</button></form>
    <p class="muted">Copa (el registro de alcohol) funciona igual sin la llave: <a href="copa.html">abrir Copa</a>.</p></section>`;
  $('f-llave').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('llave').value.trim();
    if (!v) { $('llave-err').textContent = 'Pega la llave para continuar.'; $('llave').focus(); return; }
    setLlave(v); location.reload();
  });
  document.body.classList.add('ready');
}

async function main() {
  let data, ins;
  if (HOSTED && !demo) {
    const r = await datos();
    if (r.estado !== 'ok') { llavePantalla(r.estado); return; }
    ({ panel: data, insights: ins } = r.datos);
  } else {
    data = await load(demo ? (demoName ? `demo-${demoName.replace(/\W/g, '')}.json` : 'demo.json') : 'data.json');
    ins = await load(demo ? 'insights.demo.json' : 'insights.json');
  }
  $('demo-badge').hidden = !demo;
  if (!data?.days?.length) {
    $('today-date').textContent = 'Sin datos todavía';
    $('main').innerHTML = '<section class="detail"><h1 class="sr-only">Pulso: sin datos todavía</h1><div class="panel"><p class="empty">Aún no hay datos de la banda. En el PC: <code>py run_daily.py</code> (la primera vez, antes <code>py login.py</code>).</p></div></section>';
    document.body.classList.add('ready');
    return;
  }
  const days = data.days.map((d) => ({ ...d, recovery_parts: typeof d.recovery_parts === 'string' ? JSON.parse(d.recovery_parts || '{}') : d.recovery_parts || {} }));
  const t = days[days.length - 1];
  const isToday = t.day === new Date().toLocaleDateString('sv-SE');
  $('today-date').textContent = cap(isToday ? `hoy, ${dshort(t.day)}` : dlong(t.day));
  if (data.generated) $('updated').textContent = `datos de las ${new Date(data.generated).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`;
  hero(days); drivers(days); duo(days); insights(ins); sleep(days, data.night); controls(days); chart(days);
  loadPanel(days); acts(data.activities || []); life(data.correlations); coverage(data.coverage, days.length);
  document.body.classList.add('ready');
  let rw = innerWidth, to;
  addEventListener('resize', () => { if (innerWidth === rw) return; rw = innerWidth; clearTimeout(to); to = setTimeout(() => { hero(days); drivers(days); sleep(days, data.night); chart(days); }, 150); });
}
main();
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js');
