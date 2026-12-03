// Estimador EXPERIMENTAL de alcohol en sangre (g/L): traducción fiel de alcohol.py para que el iPhone calcule sin el PC.
// Mismo modelo y parámetros (Watson + absorción de 1er orden + Michaelis-Menten, Monte Carlo → p10/p50/p90).
// Solo cambia el generador aleatorio (numpy no existe aquí): las cifras difieren unas centésimas. Ver ALCOHOL.md.

export const ETHANOL_DENSITY = 0.789;
export const BLOOD_WATER = 0.80;
export const N_SIM = 2000;
export const FED = {
  no: { ka: [6.0, 0.45], F: [0.90, 1.00] },
  poco: { ka: [3.0, 0.45], F: [0.80, 0.95] },
  si: { ka: [1.5, 0.45], F: [0.70, 0.90] },
  null: { ka: [3.0, 0.70], F: [0.70, 1.00] },
};
export const BETA = [0.10, 0.25];
export const KM = 0.08;
export const TBW_CV = 0.10;
export const GAP_H = 4;

export const grams = (ml, abv) => ml * abv / 100 * ETHANOL_DENSITY;

export function watsonTbw(sex, age, height, weight) {
  return sex === 'm'
    ? 2.447 - 0.09516 * age + 0.1074 * height + 0.3362 * weight
    : -2.097 + 0.1069 * height + 0.2466 * weight;
}

export function toGL(value, unit) {
  if (unit === 'pct') return value * 10;   // 0,05 % = 0,5 g/L
  if (unit === 'mgL') return value * 2;    // relación española aire:sangre 1:2000
  return value;
}

// "2026-12-05T23:10" (hora local) → ms
export const ms = (iso) => new Date(iso).getTime();

function rng(seed) {             // mulberry32: rápido y reproducible
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normals(rand, n) {      // Box-Muller
  const out = new Float64Array(n);
  for (let i = 0; i < n; i += 2) {
    const u = 1 - rand(), v = rand();
    const r = Math.sqrt(-2 * Math.log(u));
    out[i] = r * Math.cos(2 * Math.PI * v);
    if (i + 1 < n) out[i + 1] = r * Math.sin(2 * Math.PI * v);
  }
  return out;
}

// Percentil con interpolación lineal, igual que numpy.percentile por defecto. `sorted` ya ordenado.
function pct(sorted, q) {
  const h = (sorted.length - 1) * q / 100, lo = Math.floor(h), hi = Math.ceil(h);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (h - lo);
}

/** drinks: [{start, end, g}] con start/end en ms. Devuelve {t0, minutes, p10, p50, p90} o null. */
export function simulate(drinks, profile, fed = null, { n = N_SIM, seed = 7 } = {}) {
  if (!drinks?.length || !profile) return null;
  const rand = rng(seed);
  const t0 = Math.min(...drinks.map((d) => d.start));
  const spans = drinks.map((d) => [(d.start - t0) / 60000, Math.max(1, ((d.end ?? d.start) - d.start) / 60000), d.g]);
  const base = watsonTbw(profile.sex, profile.age, profile.height, profile.weight);
  const f = FED[fed] || FED.null;
  const z1 = normals(rand, n), z2 = normals(rand, n);
  const tbw = new Float64Array(n), kAbs = new Float64Array(n), F = new Float64Array(n), beta = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    tbw[i] = base * Math.min(1.25, Math.max(0.75, 1 + TBW_CV * z1[i]));
    const ka = Math.exp(Math.log(f.ka[0]) + f.ka[1] * z2[i]) / 60;           // por minuto
    kAbs[i] = 1 - Math.exp(-ka);
    F[i] = f.F[0] + (f.F[1] - f.F[0]) * rand();
    beta[i] = (BETA[0] + (BETA[1] - BETA[0]) * rand()) / 60;                  // g/L por minuto
  }
  const lastIn = Math.max(...spans.map(([s, d]) => s + d));
  const horizon = Math.min(lastIn + 60 + 24 * 60, 36 * 60);
  const gut = new Float64Array(n), body = new Float64Array(n), conc = new Float64Array(n), gs = new Float64Array(n);
  const minutes = [], p10 = [], p50 = [], p90 = [];
  for (let t = 0; t <= horizon; t++) {
    let add = 0;
    for (const [s, d, g] of spans) if (s <= t && t < s + d) add += g / d;
    for (let i = 0; i < n; i++) {
      gut[i] += add;
      const moved = gut[i] * kAbs[i];
      gut[i] -= moved;
      const c = BLOOD_WATER * body[i] / tbw[i];
      const elim = beta[i] * c / (KM + c) * tbw[i] / BLOOD_WATER;
      body[i] = Math.max(0, body[i] + moved * F[i] - elim);
      conc[i] = BLOOD_WATER * body[i] / tbw[i];
      gs[i] = gut[i];
    }
    conc.sort(); gs.sort();     // conc se recalcula entero en cada paso: ordenarla no altera la simulación
    minutes.push(t); p10.push(pct(conc, 10)); p50.push(pct(conc, 50)); p90.push(pct(conc, 90));
    if (t > lastIn + 30 && pct(conc, 90) < 0.005 && pct(gs, 90) < 0.05) break;
  }
  return { t0, minutes, p10, p50, p90 };
}

const r3 = (v) => Math.round(v * 1000) / 1000;

/** Curva reducida (≤ ~240 puntos) y franja en `now` (ms). Misma forma que alcohol.summarize. */
export function summarize(sim, now) {
  if (!sim) return null;
  const m = sim.minutes, L = m.length;
  const step = Math.max(1, Math.floor(L / 240));
  const curve = [];
  for (let i = 0; i < L; i += step) curve.push([m[i], r3(sim.p10[i]), r3(sim.p50[i]), r3(sim.p90[i])]);
  const k = Math.min(L - 1, Math.max(0, Math.floor((now - sim.t0) / 60000)));
  let ip = 0;
  for (let i = 1; i < L; i++) if (sim.p50[i] > sim.p50[ip]) ip = i;
  return {
    t0: sim.t0,
    curve,
    now: now >= sim.t0 ? { p10: r3(sim.p10[k]), p50: r3(sim.p50[k]), p90: r3(sim.p90[k]) } : null,
    peak: { minute: m[ip], p10: r3(sim.p10[ip]), p50: r3(sim.p50[ip]), p90: r3(sim.p90[ip]) },
  };
}
