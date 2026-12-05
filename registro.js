// Registro de consumo en el iPhone: todas las bebidas, con alcohol puro (ml y g), tipo y episodio.
// Es la fuente del resumen y de las estadísticas. Sin PC: lo que guardas aquí es lo que cuenta.
export const DENSIDAD = 0.789;          // g/ml del etanol
export const GAP_H = 4;                 // 4 h sin beber cierran el episodio (igual que Copa y server.py)
export const CATEGORIAS = { cerveza: 'Cerveza', vino: 'Vino', espumoso: 'Champagne / cava', destilado: 'Destilado', coctel: 'Cóctel', otra: 'Otra' };
const KL = 'pulso-registro', KD = 'pulso-desde', KE = 'pulso-equiv', KU = 'pulso-unidad';

const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromYmd = (s) => new Date(`${s}T12:00`);
const addDays = (s, n) => { const d = fromYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
const ms = (iso) => new Date(iso).getTime();

/* ---------- guardado ---------- */
export const registro = () => read(KL, []);
export function guardarRegistro(list) { write(KL, list); }

/** Fecha desde la que el registro está completo. Antes de esa fecha, un día sin bebidas es "sin información", no "sin beber". */
export function desde() {
  let d = localStorage.getItem(KD);
  if (!d) { d = ymd(new Date()); localStorage.setItem(KD, d); }
  return d;
}

/** Alcohol puro de un trago: ml × % / 100 y gramos = ml × 0,789 */
export function alcoholPuro(ml, abv) {
  const pureMl = ml * abv / 100;
  return { pureMl, g: pureMl * DENSIDAD };
}

export function addEntry(e) {
  const list = registro().filter((x) => x.cid !== e.cid);
  const p = alcoholPuro(e.ml, e.abv);
  list.push({ cid: e.cid, start: e.start, end: e.end, kind: e.kind, cat: e.cat || 'otra', ml: e.ml, abv: e.abv,
    pureMl: Math.round(p.pureMl * 100) / 100, g: Math.round(p.g * 100) / 100 });
  list.sort((a, b) => a.start.localeCompare(b.start));
  guardarRegistro(list);
}
export const removeEntry = (cid) => guardarRegistro(registro().filter((x) => x.cid !== cid));

/* ---------- episodios: la misma regla que el PC ---------- */
export function episodios(list = registro()) {
  const out = [];
  for (const d of [...list].sort((a, b) => a.start.localeCompare(b.start))) {
    const cur = out[out.length - 1];
    if (!cur || ms(d.start) - ms(cur.end) > GAP_H * 3600e3) out.push({ start: d.start, end: d.end, drinks: [d], g: d.g, pureMl: d.pureMl });
    else { cur.drinks.push(d); cur.g += d.g; cur.pureMl += d.pureMl; if (d.end > cur.end) cur.end = d.end; }
  }
  return out;
}

/* ---------- periodos ---------- */
/** Rango [desde, hasta] (AAAA-MM-DD, incluidos) para un tipo de periodo y una fecha ancla. */
export function rango(tipo, ancla) {
  const d = fromYmd(ancla);
  if (tipo === 'dia') return [ancla, ancla];
  if (tipo === 'semana') { const wd = (d.getDay() + 6) % 7; const ini = addDays(ancla, -wd); return [ini, addDays(ini, 6)]; }
  if (tipo === 'mes') { const ini = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`; const f = new Date(d.getFullYear(), d.getMonth() + 1, 0); return [ini, ymd(f)]; }
  if (tipo === 'anio') return [`${d.getFullYear()}-01-01`, `${d.getFullYear()}-12-31`];
  throw new Error(`periodo desconocido: ${tipo}`);
}
/** Periodo de igual duración inmediatamente anterior (para comparar sin mezclar longitudes). */
export function anterior([ini, fin]) {
  const n = Math.round((fromYmd(fin) - fromYmd(ini)) / 86400e3) + 1;
  return [addDays(ini, -n), addDays(ini, -1)];
}
export const dias = ([ini, fin]) => Math.round((fromYmd(fin) - fromYmd(ini)) / 86400e3) + 1;

/* ---------- cálculo para un rango ---------- */
const enRango = (x, [ini, fin]) => { const day = x.start.slice(0, 10); return day >= ini && day <= fin; };

/** Todo lo que pide el resumen para un rango. Los días anteriores a `desde()` no cuentan como "sin beber". */
export function resumen(rg, list = registro()) {
  const sel = list.filter((x) => enRango(x, rg));
  const eps = episodios(list).filter((e) => e.start.slice(0, 10) >= rg[0] && e.start.slice(0, 10) <= rg[1]);
  const total = sel.reduce((a, x) => ({ pureMl: a.pureMl + x.pureMl, g: a.g + x.g }), { pureMl: 0, g: 0 });
  const dDesde = desde();
  const diasTotal = dias(rg);
  const conInfo = [];   // días del rango con información completa
  for (let i = 0; i < diasTotal; i++) { const day = addDays(rg[0], i); if (day >= dDesde) conInfo.push(day); }
  const diasConBebida = new Set(sel.map((x) => x.start.slice(0, 10)));
  const porCat = {};
  for (const x of sel) porCat[x.cat] = (porCat[x.cat] || 0) + x.pureMl;
  const porDia = {};                 // por día de la semana (0 = lunes)
  for (const x of sel) { const wd = (fromYmd(x.start.slice(0, 10)).getDay() + 6) % 7; porDia[wd] = (porDia[wd] || 0) + x.g; }
  const finde = (porDia[5] || 0) + (porDia[6] || 0);
  const peak = eps.reduce((m, e) => (!m || e.g > m.g ? e : m), null);
  return {
    rango: rg, dias: diasTotal, diasConInfo: conInfo.length,
    litros: total.pureMl / 1000, gramos: total.g, pureMl: total.pureMl,
    diasBebida: diasConBebida.size,
    diasSinBeber: conInfo.filter((d) => !diasConBebida.has(d)).length,
    sinInfo: diasTotal - conInfo.length,
    episodios: eps.length,
    mediaEpisodio: eps.length ? total.g / eps.length : null,
    pico: peak ? { start: peak.start, g: peak.g, drinks: peak.drinks.length } : null,
    porCat, porDia, finde: total.g ? finde / total.g : null,
    bebidas: sel.length,
  };
}

/** Equivalencias configurables (referencias matemáticas, no efectos fisiológicos iguales). */
export const EQUIV_DEF = {
  cerveza: { nombre: 'Cerveza estándar', ml: 330, abv: 5 },
  cervezaGrande: { nombre: 'Cerveza grande', ml: 500, abv: 5 },
  shot: { nombre: 'Shot de destilado', ml: 40, abv: 40 },
  shotPequeno: { nombre: 'Shot pequeño', ml: 30, abv: 40 },
  vino: { nombre: 'Copa de vino', ml: 150, abv: 13 },
  champagne: { nombre: 'Copa de champagne', ml: 125, abv: 12 },
  ginTonic: { nombre: 'Gin tonic (aprox.)', ml: 250, abv: 10 },
};
export function equivalencias() { return { ...EQUIV_DEF, ...read(KE, {}) }; }
export function guardarEquivalencias(v) { write(KE, v); }
export const unidadGramos = () => read(KU, 10);     // 10 g por unidad (referencia habitual en España)
export const guardarUnidadGramos = (g) => write(KU, g);

/** Cuántas unidades de referencia equivalen a `pureMl` de alcohol puro. */
export function equivale(pureMl, ref) {
  const porUnidad = ref.ml * ref.abv / 100;
  return porUnidad ? pureMl / porUnidad : 0;
}

/* ---------- exportar ---------- */
export function csv(list = registro()) {
  const cab = ['fecha', 'hora_inicio', 'hora_fin', 'tipo', 'nombre', 'ml', 'graduacion_pct', 'alcohol_puro_ml', 'alcohol_g', 'episodio_inicio'];
  const filas = list.map((x) => {
    const ep = episodios(list).find((e) => e.drinks.some((d) => d.cid === x.cid));
    return [x.start.slice(0, 10), x.start.slice(11, 16), (x.end || '').slice(11, 16), CATEGORIAS[x.cat] || x.cat, `"${String(x.kind).replace(/"/g, '""')}"`,
      x.ml, x.abv, x.pureMl, x.g, ep ? ep.start : ''].join(',');
  });
  return [cab.join(','), ...filas].join('\n');
}
