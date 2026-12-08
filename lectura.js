// Pestaña Lectura: lo que lees hoy, los libros en curso y tu biblioteca.
// Los datos los apunta Instinct en datos/libros/; las cuentas, lectura-datos.js.
import { sumarDias } from "./estado.js?v=3198aed";
import { calcularLectura, totalesLectura } from "./lectura-datos.js?v=3198aed";

const NS = "http://www.w3.org/2000/svg";
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const sv = (tag, atr, txt) => { const e = document.createElementNS(NS, tag); for (const k in atr) e.setAttribute(k, atr[k]); if (txt != null) e.textContent = txt; return e; };
const n0 = v => Math.round(v).toLocaleString("es-ES");
const n1 = v => v.toLocaleString("es-ES", { maximumFractionDigits: 1 });
const fechaCorta = f => new Date(f + "T12:00:00").toLocaleDateString("es-ES", { day: "numeric", month: "short", year: f.slice(0, 4) === new Date().toISOString().slice(0, 4) ? undefined : "numeric" });
const fechaLarga = f => new Date(f + "T12:00:00").toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });
const diaCorto = f => new Date(f + "T12:00:00").toLocaleDateString("es-ES", { weekday: "narrow" });
const sinTildes = s => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const ESTADO = { leyendo: "Leyendo", pausado: "En pausa", terminado: "Terminado", abandonado: "Abandonado" };
const FORMATO = { papel: "papel", ebook: "ebook", audiolibro: "audiolibro" };
// Colores de lomo (de la paleta de la app), fijos para cada libro.
const LOMOS = ["#b5594a", "#2f6db5", "#6b8f5e", "#d9a441", "#8a7a6c", "#c4623f", "#4e6a8a", "#3f6234"];
const lomo = id => LOMOS[[...String(id)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % LOMOS.length];

/** «★★★★½» con estrellas vacías hasta 5. */
export function estrellas(n) {
  if (n == null) return "";
  const llenas = Math.floor(n), media = n - llenas >= 0.5;
  return "★".repeat(llenas) + (media ? "½" : "") + "☆".repeat(5 - llenas - (media ? 1 : 0));
}

const filtro = { estado: "todos", orden: "reciente", buscar: "" };   // se mantiene al volver a la pestaña

function grafico(dias, hoy, objetivo, W) {
  const N = 28, H = Math.round(Math.min(200, Math.max(150, W * 0.38))), m = { i: 30, d: 6, a: 12, b: 22 };
  const fechas = Array.from({ length: N }, (_, i) => sumarDias(hoy, i - N + 1));
  const tope = Math.max(objetivo?.paginas ?? 0, 10, ...fechas.map(f => dias[f]?.paginas ?? 0)) * 1.12;
  const y = v => m.a + (H - m.a - m.b) * (1 - v / tope), paso = (W - m.i - m.d) / N, ancho = Math.max(4, paso * 0.66);
  const svg = sv("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Páginas leídas en los últimos 28 días" });
  const salto = tope > 120 ? 50 : tope > 50 ? 20 : 10;
  for (let v = 0; v <= tope; v += salto) svg.append(
    sv("line", { x1: m.i, x2: W - m.d, y1: y(v), y2: y(v), stroke: "#d9cfbd", "stroke-width": 1 }),
    sv("text", { x: m.i - 5, y: y(v) + 4, "text-anchor": "end", "font-size": 10.5, fill: "#6f6155" }, n0(v)));
  fechas.forEach((f, i) => {
    const x = m.i + paso * i + (paso - ancho) / 2, p = dias[f]?.paginas ?? 0;
    const cumple = objetivo && p >= objetivo.paginas;
    if (dias[f]) {
      const alto = Math.max(3, y(0) - y(p));
      svg.append(sv("rect", { x, width: ancho, y: y(0) - alto, height: alto, fill: cumple ? "#b5594a" : "#d97757", opacity: cumple ? 1 : 0.7 }, null));
    } else svg.append(sv("rect", { x, width: ancho, y: y(0) - 2, height: 2, fill: "#d9cfbd" }));
    const t = sv("title", {}, `${f}: ${dias[f] ? n0(p) + " páginas" + (dias[f].minutos ? " · " + n0(dias[f].minutos) + " min" : "") : "sin lectura"}`);
    svg.lastChild.append(t);
    if (i % 7 === 6 || i === N - 1) svg.append(sv("text", { x: x + ancho / 2, y: H - 6, "text-anchor": "middle", "font-size": 10.5,
      fill: f === hoy ? "#2a1d18" : "#6f6155", "font-weight": f === hoy ? 700 : 400 }, f === hoy ? "hoy" : f.slice(8) + "/" + f.slice(5, 7)));
  });
  if (objetivo) svg.append(
    sv("line", { x1: m.i, x2: W - m.d, y1: y(objetivo.paginas), y2: y(objetivo.paginas), stroke: "#2a1d18", "stroke-width": 1.5, "stroke-dasharray": "5 4" }),
    sv("text", { x: W - m.d, y: y(objetivo.paginas) - 5, "text-anchor": "end", "font-size": 10.5, fill: "#2a1d18",
      "paint-order": "stroke", stroke: "#fbf8f0", "stroke-width": 4 }, "objetivo " + objetivo.paginas));
  return svg;
}

function barra(pct) {
  const b = el("div", "lc-barra"), i = el("i"); i.style.width = Math.round(100 * Math.min(1, pct)) + "%"; b.append(i); return b;
}

function tarjetaEnCurso(l, hoy) {
  const c = el("article", "lc-curso");
  c.style.setProperty("--lomo", lomo(l.id));
  const cab = el("div", "lc-cab");
  const t = el("div"); t.append(el("strong", "", l.titulo ?? l.id), el("span", "", l.autor ?? ""));
  cab.append(t);
  if (l.estado === "pausado") cab.append(el("em", "etq", "en pausa"));
  c.append(cab);
  if (l.paginas) {
    c.append(barra(l.pct));
    c.append(el("p", "lc-progreso", `Página ${n0(l.pagina_actual)} de ${n0(l.paginas)} · ${Math.round(100 * l.pct)} %`));
  } else c.append(el("p", "lc-progreso", `Página ${n0(l.pagina_actual)} · faltan las páginas totales del libro`));
  const bits = [];
  if (l.dias[hoy]) bits.push(`hoy ${n0(l.dias[hoy])} pág.`);
  if (l.ritmo > 0) bits.push(`ritmo ${n1(l.ritmo)} pág./día`);
  if (l.fin_estimado) bits.push(`lo acabas hacia el ${fechaCorta(l.fin_estimado)}`);
  if (l.empezado_calc) bits.push(`empezado el ${fechaCorta(l.empezado_calc)}`);
  if (bits.length) c.append(el("p", "lc-sub", bits.join(" · ")));
  return c;
}

function fichaLibro(l) {
  const li = el("li", "lc-libro " + l.estado);
  li.style.setProperty("--lomo", lomo(l.id));
  const det = el("details"), sum = el("summary");
  const izq = el("div");
  izq.append(el("strong", "", l.titulo ?? l.id));
  if (l.subtitulo) izq.append(el("small", "lc-subt", l.subtitulo));
  izq.append(el("span", "", l.autor ?? ""));
  const der = el("div", "lc-der");
  if (l.estrellas != null) der.append(el("b", "lc-estrellas", estrellas(l.estrellas)));
  der.append(el("em", "lc-estado " + l.estado, ESTADO[l.estado]));
  sum.append(izq, der);
  det.append(sum);

  const cuerpo = el("div", "lc-ficha");
  const datos = [
    l.paginas ? n0(l.paginas) + " páginas" : null, FORMATO[l.formato], l.editorial, l.publicado ? String(l.publicado) : null, l.idioma && l.idioma !== "es" ? l.idioma : null,
  ].filter(Boolean);
  if (datos.length) cuerpo.append(el("p", "lc-meta", datos.join(" · ")));
  if (Array.isArray(l.generos) && l.generos.length) {
    const g = el("p", "lc-generos"); for (const x of l.generos) g.append(el("em", "", x)); cuerpo.append(g);
  }
  const fechas = [];
  if (l.empezado_calc) fechas.push("Empezado el " + fechaCorta(l.empezado_calc));
  if (l.estado === "terminado" && l.terminado) fechas.push("terminado el " + fechaCorta(l.terminado) + (l.dias_leyendo ? ` (${l.dias_leyendo} días)` : ""));
  else if (l.estado === "abandonado" && l.terminado) fechas.push("abandonado el " + fechaCorta(l.terminado));
  else if (l.paginas && l.estado !== "terminado") fechas.push(`página ${n0(l.pagina_actual)} (${Math.round(100 * l.pct)} %)`);
  if (l.minutos) fechas.push(n0(l.minutos) + " min apuntados");
  if (fechas.length) cuerpo.append(el("p", "lc-meta", fechas.join(" · ")));
  if (l.sinopsis) cuerpo.append(el("p", "lc-sinopsis", l.sinopsis));
  if (l.review) { const r = el("div", "lc-review"); r.append(el("b", "", "Mi review"), el("p", "", l.review)); cuerpo.append(r); }
  if (Array.isArray(l.citas) && l.citas.length) {
    const r = el("div", "lc-citas"); r.append(el("b", "", "Citas"));
    for (const c of l.citas) {
      const q = el("blockquote"); q.append(el("p", "", c.texto ?? String(c)));
      if (c.pagina) q.append(el("cite", "", "pág. " + c.pagina));
      r.append(q);
    }
    cuerpo.append(r);
  }
  const extra = [l.recomendado_por ? "Recomendado por " + l.recomendado_por : null, l.isbn ? "ISBN " + l.isbn : null, l.nota].filter(Boolean);
  if (extra.length) cuerpo.append(el("p", "lc-meta", extra.join(" · ")));
  det.append(cuerpo);
  li.append(det);
  return li;
}

function pintarBiblioteca(ul, libros, contador) {
  const q = sinTildes(filtro.buscar.trim());
  let lista = libros.filter(l => (filtro.estado === "todos" || l.estado === filtro.estado)
    && (!q || sinTildes([l.titulo, l.subtitulo, l.autor, l.review, l.editorial, ...(l.generos ?? [])].join(" ")).includes(q)));
  const reciente = l => l.terminado ?? l.ultima ?? l.empezado_calc ?? "";
  const cmp = {
    reciente: (a, b) => reciente(b).localeCompare(reciente(a)),
    titulo: (a, b) => sinTildes(a.titulo).localeCompare(sinTildes(b.titulo), "es"),
    autor: (a, b) => sinTildes(a.autor).localeCompare(sinTildes(b.autor), "es") || sinTildes(a.titulo).localeCompare(sinTildes(b.titulo), "es"),
    estrellas: (a, b) => (b.estrellas ?? -1) - (a.estrellas ?? -1) || reciente(b).localeCompare(reciente(a)),
  }[filtro.orden];
  lista = lista.sort(cmp);
  ul.replaceChildren(...lista.map(fichaLibro));
  if (!lista.length) ul.append(el("li", "vacio", q ? "Ningún libro coincide con la búsqueda." : "Ningún libro en este estado."));
  contador.textContent = lista.length === libros.length ? `${libros.length} ${libros.length === 1 ? "libro" : "libros"}` : `${lista.length} de ${libros.length}`;
}

function chips(opciones, actual, alElegir, etiqueta) {
  const c = el("div", "chips"); c.setAttribute("role", "group"); c.setAttribute("aria-label", etiqueta);
  for (const [v, txt] of opciones) {
    const b = el("button", v === actual ? "activa" : "", txt); b.type = "button";
    b.onclick = () => { for (const x of c.children) x.classList.toggle("activa", x === b); alElegir(v); };
    c.append(b);
  }
  return c;
}

/**
 * datos: { libros, sesiones } · null mientras carga · { error } si falla.
 * ctx: { hoy, objetivo: {paginas, minimo} | null }
 */
export function pintarLectura(caja, datos, ctx) {
  caja.replaceChildren();
  if (!datos) { caja.append(el("p", "vacio", "Cargando lectura…")); return; }
  if (datos.error) { caja.append(el("p", "vacio", datos.error)); return; }
  const { hoy, objetivo } = ctx;
  const calc = calcularLectura(datos.libros, datos.sesiones, hoy, objetivo), T = totalesLectura(calc, hoy, objetivo);

  // ---- Portada: hoy frente al objetivo
  const portada = el("section", "lc-portada");
  const cifra = el("strong"); cifra.append(n0(T.hoy), el("span", "", objetivo ? ` / ${objetivo.paginas} páginas` : " páginas"));
  portada.append(el("small", "", "Hoy · " + fechaLarga(hoy)), cifra);
  if (objetivo) portada.append(barra(T.hoy / objetivo.paginas));
  portada.append(el("p", "", !T.leido_hoy ? (objetivo?.minimo ? "Aún sin leer hoy. Mínimo: " + objetivo.minimo.toLowerCase() + "." : "Aún sin leer hoy.")
    : objetivo && T.hoy >= objetivo.paginas ? "Objetivo del día cumplido." + (T.minutos_hoy ? ` ${n0(T.minutos_hoy)} min de lectura.` : "")
    : objetivo ? `Te faltan ${n0(objetivo.paginas - T.hoy)} para el objetivo. Lo leído ya cuenta para el hábito.` : ""));
  caja.append(portada);

  if (!calc.libros.length) {
    caja.append(el("p", "vacio lc-vacio", "Todavía no hay libros. Dile a Instinct «empiezo X de Y» y, cada vez que leas, «he leído hasta la página N». Aparecerán aquí."));
    return;
  }

  // ---- En curso
  const enCurso = calc.libros.filter(l => l.estado === "leyendo" || l.estado === "pausado")
    .sort((a, b) => (a.estado === "pausado") - (b.estado === "pausado") || (b.ultima ?? "").localeCompare(a.ultima ?? ""));
  if (enCurso.length) {
    caja.append(el("h2", "", "LEYENDO AHORA"));
    const g = el("div", "lc-cursos"); for (const l of enCurso) g.append(tarjetaEnCurso(l, hoy)); caja.append(g);
  }

  // ---- Últimos 28 días
  caja.append(el("h2", "", "ÚLTIMOS 28 DÍAS"));
  const marco = el("div", "grafico lc-grafico"); caja.append(marco);
  marco.append(grafico(calc.dias, hoy, objetivo, Math.max(280, caja.clientWidth - 28 || 320)));
  const fichas = el("div", "fichas lc-fichas");
  const ficha = (nombre, valor, unidad, pie) => {
    const c = el("div"), v = el("strong"); v.append(valor, el("span", "", unidad ?? ""));
    c.append(el("small", "", nombre), v, el("div", "pie-ficha", pie ?? "")); fichas.append(c);
  };
  ficha("Esta semana", n0(T.semana), " pág.");
  ficha("Este mes", n0(T.mes), " pág.");
  ficha("Este año", n0(T.anio), " pág.", `${T.terminados_anio} ${T.terminados_anio === 1 ? "libro terminado" : "libros terminados"}`);
  ficha("Días leyendo", String(T.dias_leidos_28), " / 28", objetivo ? `${T.dias_objetivo_28} con ${objetivo.paginas} páginas o más` : "");
  caja.append(fichas);

  // ---- Biblioteca
  const cab = el("h2", "lc-cab-biblio"), contador = el("small");
  cab.append("BIBLIOTECA ", contador); caja.append(cab);
  const buscar = el("input", "lc-buscar"); buscar.type = "search"; buscar.placeholder = "Buscar por título, autor, género o review";
  buscar.value = filtro.buscar; buscar.setAttribute("aria-label", "Buscar en la biblioteca"); buscar.autocomplete = "off";
  const ul = el("ul", "lc-biblio");
  const repinta = () => pintarBiblioteca(ul, calc.libros, contador);
  buscar.oninput = () => { filtro.buscar = buscar.value; repinta(); };
  const hay = e => calc.libros.some(l => l.estado === e);
  caja.append(buscar,
    chips([["todos", "Todos"], ...["leyendo", "terminado", "pausado", "abandonado"].filter(hay).map(e => [e, ESTADO[e]])], filtro.estado,
      v => { filtro.estado = v; repinta(); }, "Filtrar por estado"),
    chips([["reciente", "Recientes"], ["titulo", "Título"], ["autor", "Autor"], ["estrellas", "Estrellas"]], filtro.orden,
      v => { filtro.orden = v; repinta(); }, "Ordenar"),
    ul);
  repinta();

  // ---- Avisos de datos
  if (calc.revisar.length) {
    const det = el("details", "plegable"), lista = el("ul", "objetivos");
    det.append(el("summary", "", `Datos a revisar (${calc.revisar.length})`));
    for (const r of calc.revisar) {
      const li = el("li"); li.append(el("span", "", r.motivo), el("small", "", [r.fecha, r.hora, r.libro].filter(Boolean).join(" · ")));
      lista.append(li);
    }
    det.append(lista, el("p", "nota", "Díselo a Instinct para que lo corrija."));
    caja.append(det);
  }

  const como = el("details", "plegable");
  como.append(el("summary", "", "Cómo se calcula"),
    el("p", "nota", "Instinct apunta la ficha de cada libro y, cada vez que lees, la página a la que has llegado (o las páginas leídas, o el % del ebook). Las páginas de cada día salen de la diferencia con la página anterior."),
    el("p", "nota", objetivo ? `El hábito cuenta con leer lo mínimo (${(objetivo.minimo || "una página").toLowerCase()}); el objetivo de ${objetivo.paginas} páginas es la meta del día, no una condición.` : "El hábito cuenta con leer lo mínimo."),
    el("p", "nota", "El ritmo es la media de páginas por día de las dos últimas semanas (o desde que empezaste el libro), y la fecha de fin sale de ese ritmo."));
  caja.append(como);
}
