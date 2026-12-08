// Cuentas de la lectura. Lo usan la pestaña «Lectura», la tarjeta del hábito y
// scripts/lectura.mjs (GitHub), así que Pablo e Instinct ven las mismas cifras.
//
// Instinct apunta dos cosas (formato en INSTINCT.md):
// - datos/libros/libros.json: la ficha de cada libro (título, autor, páginas,
//   estado, estrellas, review…).
// - datos/libros/AAAA-MM.json: cada rato de lectura, con la página a la que llegó
//   (o las páginas leídas, o el % del ebook).
// Las páginas leídas cada día las calcula este código, no Instinct.
import { sumarDias } from "./estado.js?v=3198aed";

export const ESTADOS = ["leyendo", "pausado", "terminado", "abandonado"];
export const FORMATOS = ["papel", "ebook", "audiolibro"];

const num = v => (typeof v === "number" && isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && isFinite(+v.replace(",", ".")) ? +v.replace(",", ".") : null);
const fechaOK = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && sumarDias(s, 0) === s;
const diasEntre = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);

/** Objetivo diario de páginas del hábito «lectura» de config/habitos.json (null si no hay). */
export function objetivoLectura(config) {
  const h = config?.habitos?.find(x => x.id === "lectura");
  const p = num(h?.objetivo?.paginas);
  return p > 0 ? { paginas: p, minimo: h.minimo ?? "", desde: h.desde ?? null } : null;
}

/**
 * libros: contenido de datos/libros/libros.json · sesiones: todas las de datos/libros/AAAA-MM.json.
 * Devuelve { libros: [ficha + cifras], porId, dias: {fecha: {paginas, minutos, libros}}, revisar }.
 */
export function calcularLectura(libros, sesiones, hoy, objetivo = null) {
  const revisar = [];
  const lista = (Array.isArray(libros) ? libros : []).filter((l, i) => {
    if (l && typeof l === "object" && typeof l.id === "string" && l.id) return true;
    revisar.push({ motivo: `el libro ${i + 1} de libros.json no tiene id` }); return false;
  });
  const porId = {};
  for (const l of lista) {
    if (porId[l.id]) { revisar.push({ libro: l.id, motivo: "id repetido en libros.json" }); continue; }
    const paginas = num(l.paginas);
    if (!l.titulo) revisar.push({ libro: l.id, motivo: "libro sin título" });
    if (!l.autor) revisar.push({ libro: l.id, motivo: "libro sin autor" });
    if (!(paginas > 0)) revisar.push({ libro: l.id, motivo: "libro sin número de páginas" });
    if (l.estado && !ESTADOS.includes(l.estado)) revisar.push({ libro: l.id, motivo: `estado desconocido: '${l.estado}'` });
    if (l.estrellas != null && !(num(l.estrellas) >= 0.5 && num(l.estrellas) <= 5)) revisar.push({ libro: l.id, motivo: "estrellas fuera de 0,5–5" });
    if (l.estado === "terminado" && !fechaOK(l.terminado)) revisar.push({ libro: l.id, motivo: "terminado sin fecha de fin" });
    const inicio = Math.max(0, num(l.pagina_inicio) ?? 0);
    porId[l.id] = { ...l, paginas: paginas > 0 ? paginas : null, estado: ESTADOS.includes(l.estado) ? l.estado : "leyendo",
      estrellas: num(l.estrellas), pagina_inicio: inicio, pagina_actual: inicio, leidas: 0, minutos: 0, sesiones: 0,
      primera: null, ultima: null, dias: {} };
  }

  // Sesiones en orden: por fecha y, dentro del día, por hora (las sin hora, primero).
  const orden = (Array.isArray(sesiones) ? sesiones : []).map((s, i) => ({ s, i }))
    .filter(({ s }) => s && typeof s === "object")
    .sort((a, b) => (a.s.fecha ?? "").localeCompare(b.s.fecha ?? "") || (a.s.hora ?? "").localeCompare(b.s.hora ?? "") || a.i - b.i);
  const dias = {};
  for (const { s } of orden) {
    const donde = { fecha: s.fecha, hora: s.hora, libro: s.libro };
    if (!fechaOK(s.fecha)) { revisar.push({ ...donde, motivo: "sesión con fecha no válida" }); continue; }
    if (s.fecha > hoy) { revisar.push({ ...donde, motivo: "sesión con fecha futura" }); continue; }
    const l = porId[s.libro];
    if (!l) { revisar.push({ ...donde, motivo: `libro que no está en libros.json: '${s.libro ?? ""}'` }); continue; }
    let pagina = num(s.pagina);
    const pct = num(s.porcentaje), cuantas = num(s.paginas), min = Math.max(0, num(s.minutos) ?? 0);
    if (pagina == null && pct != null) {
      if (l.paginas) pagina = Math.round(l.paginas * Math.min(100, Math.max(0, pct)) / 100);
      else revisar.push({ ...donde, motivo: "porcentaje sin páginas del libro: no se puede convertir" });
    }
    let leidas = 0;
    if (pagina != null) {
      if (l.paginas && pagina > l.paginas) { revisar.push({ ...donde, motivo: `página ${pagina} mayor que las ${l.paginas} del libro` }); pagina = l.paginas; }
      if (pagina < l.pagina_actual) { revisar.push({ ...donde, motivo: `la página baja (${l.pagina_actual} → ${pagina}): ¿relectura o error?` }); continue; }
      leidas = pagina - l.pagina_actual; l.pagina_actual = pagina;
    } else if (cuantas != null && cuantas >= 0) {
      leidas = cuantas; l.pagina_actual = l.paginas ? Math.min(l.paginas, l.pagina_actual + cuantas) : l.pagina_actual + cuantas;
    } else if (!min) { revisar.push({ ...donde, motivo: "sesión sin página, páginas, porcentaje ni minutos" }); continue; }
    l.leidas += leidas; l.minutos += min; l.sesiones++;
    l.primera ??= s.fecha; l.ultima = s.fecha;
    l.dias[s.fecha] = (l.dias[s.fecha] ?? 0) + leidas;
    const d = dias[s.fecha] ??= { paginas: 0, minutos: 0, libros: [] };
    d.paginas += leidas; d.minutos += min;
    if (!d.libros.includes(l.id)) d.libros.push(l.id);
  }
  if (objetivo) for (const d of Object.values(dias)) d.objetivo_cumplido = d.paginas >= objetivo.paginas;

  // Progreso, ritmo y fecha estimada de fin de cada libro.
  for (const l of Object.values(porId)) {
    if (l.estado === "terminado" && l.paginas) l.pagina_actual = l.paginas;
    l.pct = l.paginas ? Math.min(1, l.pagina_actual / l.paginas) : null;
    l.restantes = l.paginas ? Math.max(0, l.paginas - l.pagina_actual) : null;
    const empezado = fechaOK(l.empezado) ? l.empezado : l.primera;
    l.empezado_calc = empezado;
    // Ritmo: páginas por día natural en los últimos 14 días (o desde que lo empezó, si es más reciente).
    if (empezado && l.estado === "leyendo") {
      const desde = empezado > sumarDias(hoy, -13) ? empezado : sumarDias(hoy, -13);
      const n = diasEntre(hoy, desde) + 1;
      const pags = Object.entries(l.dias).filter(([f]) => f >= desde && f <= hoy).reduce((a, [, p]) => a + p, 0);
      l.ritmo = n > 0 ? pags / n : null;
      l.fin_estimado = l.ritmo > 0 && l.restantes != null ? sumarDias(hoy, Math.ceil(l.restantes / l.ritmo)) : null;
    } else { l.ritmo = null; l.fin_estimado = null; }
    l.dias_leyendo = l.estado === "terminado" && empezado && fechaOK(l.terminado) ? diasEntre(l.terminado, empezado) + 1 : null;
  }
  const todos = Object.values(porId);
  return { libros: todos, porId, dias, revisar };
}

/** Totales de páginas: hoy, semana (lunes a hoy), mes, año y libros terminados este año. */
export function totalesLectura(calc, hoy, objetivo = null) {
  const dow = (new Date(hoy + "T12:00:00Z").getUTCDay() + 6) % 7, lunes = sumarDias(hoy, -dow);
  const suma = desde => Object.entries(calc.dias).filter(([f]) => f >= desde && f <= hoy).reduce((a, [, d]) => a + d.paginas, 0);
  const ult28 = Array.from({ length: 28 }, (_, i) => sumarDias(hoy, -i));
  const hoyD = calc.dias[hoy];
  return {
    hoy: hoyD?.paginas ?? 0, minutos_hoy: hoyD?.minutos ?? 0, leido_hoy: !!hoyD,
    semana: suma(lunes), mes: suma(hoy.slice(0, 7) + "-01"), anio: suma(hoy.slice(0, 4) + "-01-01"),
    dias_leidos_28: ult28.filter(f => calc.dias[f]).length,
    dias_objetivo_28: objetivo ? ult28.filter(f => (calc.dias[f]?.paginas ?? 0) >= objetivo.paginas).length : null,
    terminados_anio: calc.libros.filter(l => l.estado === "terminado" && (l.terminado ?? "").startsWith(hoy.slice(0, 4))).length,
  };
}

/** Lo que guarda scripts/lectura.mjs en datos/lectura.json para que lo lea Instinct. */
export function resumenLectura(calc, hoy, objetivo) {
  const r = n => Math.round(n * 10) / 10;
  return {
    hoy, objetivo_paginas: objetivo?.paginas ?? null,
    totales: totalesLectura(calc, hoy, objetivo),
    libros: calc.libros.map(l => ({ id: l.id, titulo: l.titulo ?? "", autor: l.autor ?? "", estado: l.estado,
      pagina_actual: l.pagina_actual, paginas: l.paginas, pct: l.pct == null ? null : Math.round(100 * l.pct),
      leidas: l.leidas, minutos: l.minutos, ultima_sesion: l.ultima, ritmo_paginas_dia: l.ritmo == null ? null : r(l.ritmo),
      fin_estimado: l.fin_estimado, estrellas: l.estrellas })),
    dias: Object.fromEntries(Object.entries(calc.dias).sort().map(([f, d]) => [f, d])),
    revisar: calc.revisar,
  };
}

/** Para la tarjeta del hábito: páginas de hoy y los libros que lee. */
export function resumenLecturaDia(datos, hoy, objetivo) {
  if (!datos || datos.error) return null;
  const calc = calcularLectura(datos.libros, datos.sesiones, hoy, objetivo);
  const d = calc.dias[hoy];
  return { paginas: d?.paginas ?? 0, minutos: d?.minutos ?? 0, leido: !!d,
    leyendo: calc.libros.filter(l => l.estado === "leyendo").map(l => l.titulo).filter(Boolean) };
}
