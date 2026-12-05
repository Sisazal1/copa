// Fase 2 en el iPhone: traducción de impacto.py (mismas reglas, mismos números) para la web publicada,
// donde Copa tiene tus noches de Garmin (datos.enc) pero no el PC.
const BASE_DAYS = 28, MIN_BASE = 7, MIN_EPISODES = 3;
const METRICS = [
  ['hrv_night', 'VFC nocturna', 'ms', +1, (v) => v],
  ['rhr', 'Pulso en reposo', 'lpm', -1, (v) => v],
  ['sleep_s', 'Sueño', 'h', +1, (v) => v / 3600],
  ['sleep_score', 'Puntuación de sueño', '', +1, (v) => v],
  ['bb_charged', 'Body Battery recargado', '', +1, (v) => v],
];
const r1 = (v) => Math.round(v * 10) / 10;
const median = (xs) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const pad = (n) => String(n).padStart(2, '0');
const isoMin = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

function nightAfter(daily, start, end) {
  const last = new Date(end || start); last.setHours(last.getHours() + 14);
  const lim = isoMin(last);
  return daily.filter((d) => d.sleep_start && d.sleep_start >= start && d.sleep_start <= lim)
    .sort((a, b) => a.sleep_start.localeCompare(b.sleep_start))[0] || null;
}

export function episodeNights(daily, episodes) {
  return new Set(episodes.filter((e) => e.end).map((e) => nightAfter(daily, e.start, e.end)?.day).filter(Boolean));
}

export function impact(daily, ep, skip) {
  if (!ep.end) return null;
  const n = nightAfter(daily, ep.start, ep.end);
  if (!n) return { pending: 'Garmin aún no tiene la noche siguiente (llega con los datos de la mañana).' };
  const since = new Date(`${n.day}T12:00`); since.setDate(since.getDate() - BASE_DAYS);
  const from = since.toLocaleDateString('sv-SE');
  const base = daily.filter((d) => d.day >= from && d.day < n.day && !skip.has(d.day));
  const metrics = [];
  for (const [key, label, unit, sign, conv] of METRICS) {
    if (n[key] == null) continue;
    const v = conv(n[key]);
    const vals = base.filter((d) => d[key] != null).map((d) => conv(d[key]));
    if (vals.length < MIN_BASE) { metrics.push({ key, label, unit, value: r1(v), base: null }); continue; }
    // Rango normal robusto: mediana ± 2 desviaciones robustas (MAD), igual que impacto.py
    const med = median(vals);
    const s = Math.max(1.4826 * median(vals.map((x) => Math.abs(x - med))), 0.05 * Math.abs(med), 0.5);
    const lo = med - 2 * s, hi = med + 2 * s;
    const flag = v >= lo && v <= hi ? 'normal' : ((v - med) * sign > 0 ? 'mejor' : 'peor');
    metrics.push({ key, label, unit, value: r1(v), base: r1(med), lo: r1(lo), hi: r1(hi), delta: r1(v - med), flag, n_base: vals.length });
  }
  return { night: n.day, sleep_start: n.sleep_start, metrics };
}

export function summary(daily, episodes) {
  const skip = episodeNights(daily, episodes), per = {};
  let eps = 0;
  for (const e of episodes) {
    const imp = impact(daily, e, skip);
    if (!imp?.metrics) continue;
    eps++;
    for (const m of imp.metrics) if (m.base != null) (per[m.key] ||= []).push(m);
  }
  if (eps < MIN_EPISODES) return { episodes: eps, needed: MIN_EPISODES, metrics: [] };
  const metrics = [];
  for (const [key, label, unit, sign] of METRICS) {
    const ms = per[key] || [];
    if (ms.length < MIN_EPISODES) continue;
    metrics.push({ key, label, unit, n: ms.length, sign, worse: ms.filter((m) => m.flag === 'peor').length,
      delta: r1(ms.reduce((a, m) => a + m.delta, 0) / ms.length) });
  }
  return { episodes: eps, needed: MIN_EPISODES, metrics };
}
