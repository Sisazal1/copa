// Resumen del registro de alcohol en el iPhone: periodos, cifras, comparación, tipos, días y exportación.
import { registro, desde, rango, anterior, dias, resumen, equivalencias, guardarEquivalencias, EQUIV_DEF,
  unidadGramos, guardarUnidadGramos, equivale, csv, CATEGORIAS, ymd, fromYmd } from './registro.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = (v, d = 0) => (v == null || Number.isNaN(v) ? '—' : Number(v).toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d }));
const pct = (v) => (v == null ? '—' : `${nf(v * 100, 0)} %`);
const DIAS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const CORTO = (s) => fromYmd(s).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }).replace('.', '');

let tipo = 'semana';
let ancla = ymd(new Date());
let manual = null;            // [ini, fin] del modo rango

function rg() {
  if (tipo === 'rango') return manual;
  return rango(tipo, ancla);
}
function etiqueta([ini, fin]) {
  if (tipo === 'dia') return `${DIAS[(fromYmd(ini).getDay() + 6) % 7]} ${fromYmd(ini).getDate()} de ${MESES[fromYmd(ini).getMonth()]}`;
  if (tipo === 'semana' || tipo === 'rango') return `${CORTO(ini)} – ${CORTO(fin)}${fromYmd(fin).getFullYear() !== new Date().getFullYear() ? ` ${fromYmd(fin).getFullYear()}` : ''}`;
  if (tipo === 'mes') return `${MESES[fromYmd(ini).getMonth()]} ${fromYmd(ini).getFullYear()}`;
  return `${fromYmd(ini).getFullYear()}`;
}
/** Periodo calendario anterior del mismo tipo (un día, una semana, un mes, un año). */
function anteriorPeriodo() {
  if (tipo === 'rango') return anterior(manual);
  const d = fromYmd(ancla);
  if (tipo === 'dia') return rango('dia', ymd(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1)));
  if (tipo === 'semana') return rango('semana', ymd(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 7)));
  if (tipo === 'mes') return rango('mes', ymd(new Date(d.getFullYear(), d.getMonth() - 1, 1)));
  return rango('anio', ymd(new Date(d.getFullYear() - 1, 0, 1)));
}
function mover(sentido) {
  const d = fromYmd(ancla);
  if (tipo === 'dia') ancla = ymd(new Date(d.getFullYear(), d.getMonth(), d.getDate() + sentido));
  if (tipo === 'semana') ancla = ymd(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7 * sentido));
  if (tipo === 'mes') ancla = ymd(new Date(d.getFullYear(), d.getMonth() + sentido, 1));
  if (tipo === 'anio') ancla = ymd(new Date(d.getFullYear() + sentido, 0, 1));
  if (tipo === 'rango') { const n = dias(manual); manual = [ymd(new Date(fromYmd(manual[0]).getTime() + sentido * n * 864e5)), ymd(new Date(fromYmd(manual[1]).getTime() + sentido * n * 864e5))]; $('f-ini').value = manual[0]; $('f-fin').value = manual[1]; }
  render();
}

function filas(r, eq, unidad) {
  const conInfo = r.diasConInfo;
  const u = r.gramos / unidad;
  const cerv = equivale(r.pureMl, eq.cerveza), shots = equivale(r.pureMl, eq.shot), vinos = equivale(r.pureMl, eq.vino);
  const pico = r.pico ? `${CORTO(r.pico.start.slice(0, 10))} · ${nf(r.pico.g, 0)} g · ${r.pico.drinks} ${r.pico.drinks === 1 ? 'bebida' : 'bebidas'}` : '—';
  const rows = [
    ['Alcohol puro', r.bebidas ? `${nf(r.litros, 2)} L · ${nf(r.gramos, 0)} g` : 'Sin bebidas'],
    [`Unidades estándar (${nf(unidad, 1)} g)`, r.bebidas ? nf(u, 1) : '—'],
    [`Cervezas equivalentes (${eq.cerveza.ml} ml, ${nf(eq.cerveza.abv, 1)} %)`, r.bebidas ? nf(cerv, 1) : '—'],
    [`Shots equivalentes (${eq.shot.ml} ml, ${nf(eq.shot.abv, 0)} %)`, r.bebidas ? nf(shots, 1) : '—'],
    [`Copas de vino equivalentes (${eq.vino.ml} ml, ${nf(eq.vino.abv, 0)} %)`, r.bebidas ? nf(vinos, 1) : '—'],
    ['Días con alcohol', conInfo ? `${r.diasBebida} de ${conInfo}` : 'Sin información'],
    ['Días sin alcohol', conInfo ? `${r.diasSinBeber} de ${conInfo}` : 'Sin información'],
    ['Episodios de consumo', `${r.episodios}`],
    ['Media por episodio', r.episodios ? `${nf(r.mediaEpisodio, 0)} g` : '—'],
    ['Episodio más alto', pico],
  ];
  return rows.map(([k, v]) => `<div class="fila"><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');
}

function comparacion(r, prev, pr) {
  const sinPrev = prev.diasConInfo === 0;
  if (!r.diasConInfo) return '<p class="hint">Este periodo es anterior a tu primer registro: no hay nada que comparar.</p>';
  if (sinPrev) return `<p class="hint">El periodo anterior (${esc(etiqueta(pr))}) no tiene información: empezaste a registrar después.</p>`;
  const delta = prev.gramos ? (r.gramos - prev.gramos) / prev.gramos : null;
  const dir = delta == null ? '' : delta > 0 ? 'Más' : delta < 0 ? 'Menos' : 'Igual';
  const linea = (k, a, b, unit = '') => `<div class="fila"><dt>${esc(k)}</dt><dd>${esc(a)}${unit} <span class="muted">antes ${esc(b)}${unit}</span></dd></div>`;
  return `<dl class="filas">
    <div class="fila"><dt>Alcohol puro</dt><dd>${delta == null ? (r.gramos ? 'Antes no había' : 'Igual que antes (0 g)') : `${esc(dir)} ${nf(Math.abs(delta) * 100, 0)} %`} <span class="muted">${nf(r.gramos, 0)} g frente a ${nf(prev.gramos, 0)} g</span></dd></div>
    ${linea('Días con alcohol', `${r.diasBebida} de ${r.diasConInfo}`, `${prev.diasBebida} de ${prev.diasConInfo}`)}
    ${linea('Episodios', `${r.episodios}`, `${prev.episodios}`)}
    </dl><p class="hint">Se compara con ${esc(etiqueta(pr))}: periodo de igual tipo justo antes.</p>`;
}

function barras(items) {   // items: [{k, v, texto}] con v en 0..1 respecto al máximo
  const max = Math.max(0, ...items.map((i) => i.v));
  return items.map((i) => `<div class="barra"><span class="barra-k">${esc(i.k)}</span>
    <span class="barra-track" aria-hidden="true"><span class="barra-fill" style="width:${max ? (i.v / max * 100).toFixed(1) : 0}%"></span></span>
    <span class="barra-v">${esc(i.texto)}</span></div>`).join('');
}

function tipos(r) {
  const total = r.pureMl;
  if (!total) return '<p class="hint">Sin bebidas en este periodo.</p>';
  const items = Object.entries(CATEGORIAS).map(([c, nombre]) => ({ c, nombre, pure: r.porCat[c] || 0 }))
    .filter((x) => x.pure > 0).sort((a, b) => b.pure - a.pure)
    .map((x) => ({ k: x.nombre, v: x.pure, texto: `${pct(x.pure / total)} · ${nf(x.pure * 0.789, 0)} g` }));
  return barras(items);
}

function dias_(r) {
  const nombres = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
  if (!r.gramos) return '<p class="hint">Sin bebidas en este periodo.</p>';
  const items = nombres.map((n, i) => ({ k: n, v: r.porDia[i] || 0, texto: `${nf(r.porDia[i] || 0, 0)} g` }));
  return `${barras(items)}<p class="hint">Fin de semana (sábado y domingo): ${pct(r.finde)} del alcohol de este periodo.</p>`;
}

function meses(anio) {
  const out = [];
  for (let m = 0; m < 12; m++) {
    const mr = rango('mes', `${anio}-${String(m + 1).padStart(2, '0')}-01`);
    out.push({ m, r: resumen(mr) });
  }
  const conDatos = out.filter((x) => x.r.diasConInfo > 0);
  const mayor = conDatos.reduce((a, x) => (!a || x.r.gramos > a.r.gramos ? x : a), null);
  const menor = conDatos.reduce((a, x) => (!a || x.r.gramos < a.r.gramos ? x : a), null);
  const items = out.map((x) => ({ k: MESES[x.m], v: x.r.gramos, texto: x.r.diasConInfo ? `${nf(x.r.gramos, 0)} g` : 'sin información' }));
  const notas = [];
  if (mayor && mayor.r.gramos > 0) notas.push(`Mes con más alcohol: ${MESES[mayor.m]} (${nf(mayor.r.gramos, 0)} g).`);
  if (menor && conDatos.length > 1) notas.push(`Mes con menos alcohol: ${MESES[menor.m]} (${nf(menor.r.gramos, 0)} g).`);
  const parcial = out.filter((x) => x.r.diasConInfo > 0 && x.r.diasConInfo < x.r.dias);
  if (parcial.length) notas.push('Un mes con datos parciales cuenta solo sus días con registro.');
  return `${barras(items)}<p class="hint">${notas.map(esc).join(' ')}</p>`;
}

function formEquiv() {
  const eq = equivalencias();
  $('equiv-form').innerHTML = Object.entries(EQUIV_DEF).map(([k, def]) => `<fieldset class="equiv">
      <legend>${esc(def.nombre)}</legend>
      <label>ml<input type="number" inputmode="decimal" min="1" max="2000" step="1" data-k="${k}" data-f="ml" value="${eq[k].ml}"></label>
      <label>% vol<input type="number" inputmode="decimal" min="0.1" max="96" step="0.1" data-k="${k}" data-f="abv" value="${eq[k].abv}"></label>
    </fieldset>`).join('');
  $('equiv-form').querySelectorAll('input').forEach((i) => i.addEventListener('change', () => {
    const v = equivalencias(); const k = i.dataset.k, f = i.dataset.f;
    const n = Number(String(i.value).replace(',', '.'));
    if (!Number.isFinite(n) || n <= 0) { i.value = v[k][f]; return; }      // no guarda basura: vuelve al valor anterior
    v[k] = { ...v[k], [f]: n }; guardarEquivalencias(Object.fromEntries(Object.entries(v).filter(([kk]) => EQUIV_DEF[kk])));
    render();
  }));
  $('f-unidad').value = unidadGramos();
  $('f-unidad').onchange = () => { const n = Number(String($('f-unidad').value).replace(',', '.')); if (n >= 5 && n <= 20) { guardarUnidadGramos(n); render(); } else $('f-unidad').value = unidadGramos(); };
}

function render() {
  const r0 = rg();
  if (!r0 || r0[0] > r0[1]) { $('rango-txt').textContent = 'La fecha de inicio es posterior a la de fin.'; $('filas').innerHTML = ''; return; }
  const r = resumen(r0);
  const pr = anteriorPeriodo();
  const prev = resumen(pr);
  const eq = equivalencias();
  const unidad = unidadGramos();
  $('rango-txt').textContent = etiqueta(r0);
  $('rango-fechas').hidden = tipo !== 'rango';
  $('nav-periodo').hidden = tipo === 'rango';
  document.querySelectorAll('#periodo [data-tipo]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tipo === tipo)));
  $('filas').innerHTML = filas(r, eq, unidad);
  const d = desde();
  $('sin-info').textContent = r.sinInfo
    ? `${r.sinInfo} días de este periodo son anteriores a ${CORTO(d)}, cuando empezaste a registrar. No cuentan como días sin alcohol.`
    : '';
  $('cmp').innerHTML = comparacion(r, prev, pr);
  $('tipos').innerHTML = tipos(r);
  $('dias').innerHTML = dias_(r);
  $('sec-meses').hidden = tipo !== 'anio';
  if (tipo === 'anio') $('meses').innerHTML = meses(Number(ancla.slice(0, 4)));
  formEquiv();
}

function descargar() {
  const blob = new Blob(['﻿' + csv()], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `registro-alcohol-${ymd(new Date())}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

document.querySelectorAll('#periodo [data-tipo]').forEach((b) => b.addEventListener('click', () => {
  tipo = b.dataset.tipo;
  if (tipo === 'rango') { manual = manual || rango('semana', ancla); $('f-ini').value = manual[0]; $('f-fin').value = manual[1]; }
  render();
}));
$('prev').onclick = () => mover(-1);
$('next').onclick = () => mover(1);
$('f-ini').onchange = () => { manual = [$('f-ini').value, manual?.[1] || $('f-ini').value]; render(); };
$('f-fin').onchange = () => { manual = [manual?.[0] || $('f-fin').value, $('f-fin').value]; render(); };
$('exportar').onclick = descargar;

desde();                       // primer uso: se fija la fecha desde la que el registro está completo
render();
document.body.classList.add('ready');   // app.css oculta main hasta el primer pintado
