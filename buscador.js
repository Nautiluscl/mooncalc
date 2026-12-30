// Pestaña Objetos: búsqueda en el catálogo, visibilidad de la noche elegida y
// ficha con gráfico y encuadre.

import { nombreFase } from "./astro.js";
import { CATALOGO, CONSTELACIONES, TIPOS } from "./catalogo.js";
import { ALTURA_MAXIMA, equipoActivo } from "./config.js";
import { $, crear, opcion } from "./dom.js";
import { crearEncuadre, textoAR, textoDec } from "./encuadre.js";
import * as F from "./fechas.js";
import { curva, graficoAltura } from "./grafico.js";
import { calcularObjeto, prepararNoche } from "./objetos.js";
import { campo, focalEfectiva } from "./optica.js";

const POR_PAGINA = 40;
// La ficha reemplaza a la lista; el mismo ancho que en estilo.css.
const ANGOSTA = "(max-width: 1160px)";
const PRIMERA = F.fecha(2000, 0, 1);
const ULTIMA = F.fecha(2099, 11, 31);

// Sin acentos, espacios ni signos: "ngc5139" y "NGC 5139" son iguales.
const simple = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const compacto = (t) => simple(t).replace(/[^a-z0-9]/g, "");
const TEXTOS = new Map(CATALOGO.map((o) => {
  const nombres = [o.id, o.nombre ?? "", ...o.otros];
  return [o, {
    claves: nombres.map(compacto),
    texto: simple([...nombres, TIPOS[o.tipo], CONSTELACIONES[o.con]].join(" ")),
  }];
}));

const prefijo = (clave) => clave.match(/^([a-z]+)\d/)?.[1];
const PREFIJOS = new Set([...TEXTOS.values()].flatMap((t) => t.claves.map(prefijo)).filter(Boolean));
const ALIAS = [
  [/^\s*messier\s*(?=\d)/, "m"],
  [/^\s*caldwell\s*(?=\d)/, "c"],
  [/^\s*barnard\s*(?=\d)/, "b"],
  [/^\s*palomar\s*(?=\d)/, "pal"],
  // El 2 del catálogo solo se quita si está separado: "sharpless 240" es Sh2-240.
  [/^\s*sharpless\s*(2[\s-]+)?(?=\d)/, "sh2-"],
];

// Una designación ("m4") busca coincidencia exacta, para que no aparezcan M 40 a
// M 49, y si no la hay, por comienzo. Lo demás se busca por palabras.
export function buscar(texto) {
  if (!texto.trim()) return CATALOGO;
  const clave = compacto(texto);
  if (!clave) return [];
  const alias = compacto(ALIAS.reduce((t, [a, b]) => t.replace(a, b), simple(texto)));
  const por = (cumple) => CATALOGO.filter((o) => TEXTOS.get(o).claves.some(cumple));
  const exactos = por((c) => c === alias || c === clave);
  if (exactos.length) return exactos;
  if (PREFIJOS.has(prefijo(alias))) return por((c) => c.startsWith(alias));
  const palabras = simple(texto).split(/\s+/).filter(Boolean);
  return CATALOGO.filter((o) => palabras.every((p) => TEXTOS.get(o).texto.includes(p)));
}

export const titulo = (o) => (o.nombre ? `${o.id} · ${o.nombre}` : o.id);
export const tamano = (o) => {
  const n = (v) => F.decimal(v, v < 10 ? 1 : 0);
  return o.menor && o.menor !== o.mayor ? `${n(o.mayor)}′ × ${n(o.menor)}′` : `${n(o.mayor)}′`;
};

// Puntaje para proponer objetos: horas útiles, tamaño adecuado para el sensor y
// objetos conocidos. Con Luna toda la noche decide la altura.
function puntaje({ o, c, r }) {
  const tamanoSensor = r > 1 ? 1 / r : Math.min(1, r / 0.3);
  const conocido = o.nombre || /^(M|C) \d/.test(o.id) || o.otros.some((n) => /^C \d/.test(n));
  return (c.horasUtiles + (0.1 * alturaNoche({ c })) / 90) * (0.2 + 0.8 * tamanoSensor) * (conocido ? 1 : 0.5);
}

const ORDENES = {
  propuestos: (a, b) => puntaje(b) - puntaje(a),
  utiles: (a, b) => b.c.horasUtiles - a.c.horasUtiles || alturaNoche(b) - alturaNoche(a),
  altura: (a, b) => alturaNoche(b) - alturaNoche(a),
  tamano: (a, b) => b.o.mayor - a.o.mayor,
  magnitud: (a, b) => (a.o.mag ?? 99) - (b.o.mag ?? 99),
};
const alturaNoche = ({ c }) => c.maximoNoche?.altura ?? c.maximo.altura;

// Tamaño respecto al lado menor del sensor.
const TAMANOS = {
  chico: (r) => r < 0.15,
  medio: (r) => r >= 0.15 && r <= 1,
  mosaico: (r) => r > 1,
};

const isoDe = (f) => new Date(f * 86400000).toISOString().slice(0, 10);

// `acciones`: config(), sitio(), guardar(), avisar(texto).
export function crearBuscador(acciones) {
  const controles = $("filtros").elements;
  const encuadre = crearEncuadre(acciones);
  let fechaElegida = null;
  let elegido = null;
  let visibles = POR_PAGINA;
  let clave = "";
  let noche;
  let calculos;
  let anchoGrafico = 0;
  let botones = new Map();
  let desplazamiento = 0;
  let nocheMostrada = null;
  let graficoDibujado = 0;
  let errorAltura = "";

  controles.tipo.append(...Object.entries(TIPOS).map(([v, t]) => opcion(v, t)));
  controles.con.append(...Object.entries(CONSTELACIONES)
    .filter(([v]) => CATALOGO.some((o) => o.con === v))
    .sort((a, b) => a[1].localeCompare(b[1], "es"))
    .map(([v, t]) => opcion(v, t)));

  // Antes del mediodía todavía corre la noche que empezó ayer.
  const estaNoche = () => {
    const { zona } = acciones.sitio();
    const ahora = Date.now();
    const f = F.fechaLocal(ahora, zona);
    return ahora < F.ventanaNocturna(f, zona)[0] ? f - 1 : f;
  };
  const fecha = () => fechaElegida ?? estaNoche();

  function calcular() {
    const lugar = acciones.sitio();
    const { alturaMinima } = acciones.config();
    const nueva = JSON.stringify([fecha(), lugar, alturaMinima]);
    if (nueva === clave) return;
    clave = nueva;
    noche = prepararNoche(fecha(), lugar);
    calculos = new Map(CATALOGO.map((o) => [o, calcularObjeto(o, noche, alturaMinima)]));
  }

  function filtrar() {
    const texto = controles.texto.value.trim();
    const { alturaMinima, ...resto } = acciones.config();
    const equipo = equipoActivo(resto);
    const c = campo(equipo.camara, focalEfectiva(equipo.telescopio, equipo.reductor.factor));
    const lado = Math.min(c.ancho, c.alto) * 60;
    const cumpleTamano = TAMANOS[controles.tamano.value];
    return buscar(texto)
      .map((o) => ({ o, c: calculos.get(o), r: o.mayor / lado }))
      .filter(({ o }) => !controles.tipo.value || o.tipo === controles.tipo.value)
      .filter(({ o }) => !controles.con.value || o.con === controles.con.value)
      .filter(({ r }) => !cumpleTamano || cumpleTamano(r))
      // Quien busca por nombre quiere ver el objeto aunque esa noche esté bajo.
      .filter((x) => texto || alturaNoche(x) >= alturaMinima)
      .sort(ORDENES[controles.orden.value]);
  }

  const hora = (ms) => F.hora(F.alMinuto(ms), acciones.sitio().zona);
  const horas = (lista) => (lista.length ? lista.map(hora).join(" y ") : "--");
  const siempre = { siempre: "Siempre visible", nunca: "No sale" };

  function fila({ o, c }) {
    const dato = (nombre, valor) => crear("span", {}, crear("small", {}, nombre), valor);
    const maximo = c.maximoNoche ?? c.maximo;
    const miniatura = crear("img", {
      class: "miniatura", alt: "", width: 72, height: 72, loading: "lazy", decoding: "async", src: `miniaturas/${compacto(o.id)}.webp`,
    });
    // Sin conexión queda el recuadro oscuro, no el símbolo de imagen rota.
    miniatura.addEventListener("error", () => miniatura.removeAttribute("src"));
    const boton = crear("button", { type: "button", "aria-pressed": o === elegido },
      miniatura,
      crear("span", { class: "quien" }, crear("strong", {}, titulo(o)),
        crear("small", {}, [TIPOS[o.tipo], CONSTELACIONES[o.con], tamano(o), ...(o.mag === null ? [] : [`mag ${F.decimal(o.mag, 1)}`])].join(", "))),
      curva(c, noche),
      ...(siempre[c.estado]
        ? [crear("span", { class: "doble" }, siempre[c.estado])]
        : [dato("Sale", horas(c.salidas)), dato("Se pone", horas(c.puestas))]),
      dato("Máxima", c.estado === "nunca" ? "--" : `${Math.round(maximo.altura)}° ${hora(maximo.ms)}`),
      dato("Útiles", F.duracion(c.horasUtiles)));
    boton.addEventListener("click", () => elegir(o));
    botones.set(o, boton);
    return crear("li", {}, boton);
  }

  // La lista no se rehace al elegir: así el botón conserva el foco.
  function elegir(o) {
    const angosta = matchMedia(ANGOSTA).matches;
    if (o && angosta) desplazamiento = scrollY;
    const anterior = elegido;
    elegido = o;
    for (const [objeto, boton] of botones) boton.setAttribute("aria-pressed", objeto === o);
    mostrarFicha();
    if (!angosta) $("ficha-objeto").scrollTop = 0;
    else if (o) {
      scrollTo(0, 0);
      $("volver-lista").focus({ preventScroll: true });
    } else {
      scrollTo(0, desplazamiento);
      botones.get(anterior)?.focus({ preventScroll: true });
    }
  }

  function mostrarLista() {
    botones = new Map();
    const lista = filtrar();
    const { fase, oscuridad, horasSinLuna } = noche.noche;
    const partes = [
      `${lista.length} ${lista.length === 1 ? "objeto" : "objetos"}`,
      `${nombreFase(fase)}, ${F.decimal(fase.iluminacion * 100, 0)} %`,
      oscuridad === "ninguna" ? "sin noche astronómica" : `${F.duracion(horasSinLuna)} de noche sin Luna`,
    ];
    $("resumen-objetos").textContent = `${F.tituloNoche(fecha())}. ${partes.join(". ")}.`;
    $("lista-objetos").replaceChildren(...lista.slice(0, visibles).map(fila));
    $("mas-objetos").hidden = lista.length <= visibles;
    $("sin-objetos").hidden = lista.length > 0;
  }

  function dibujarGrafico() {
    if (!elegido) return;
    const caja = $("grafico-objeto");
    anchoGrafico = caja.clientWidth;
    if (!anchoGrafico) return;
    graficoDibujado = Date.now();
    caja.replaceChildren(graficoAltura(
      anchoGrafico, elegido, calculos.get(elegido), noche, acciones.sitio(), acciones.config().alturaMinima));
  }

  function mostrarFicha() {
    $("objetos").classList.toggle("con-ficha", elegido !== null);
    $("contenido-ficha").hidden = !elegido;
    $("ficha-vacia").hidden = elegido !== null;
    if (!elegido) return;
    const o = elegido;
    const c = calculos.get(o);
    const { zona } = acciones.sitio();
    const punto = (m) => `${F.decimal(m.altura, 1)}° a las ${hora(m.ms)}`;
    const filas = [];
    if (siempre[c.estado]) {
      filas.push(["Visibilidad", c.estado === "nunca" ? "No supera el horizonte de este lugar" : "Sobre el horizonte todo el día"]);
    } else filas.push(["Salida", horas(c.salidas)], ["Puesta", horas(c.puestas)]);
    if (c.estado !== "nunca") {
      filas.push(["Altura máxima", punto(c.maximo)]);
      filas.push(["Más alto en la noche", c.maximoNoche ? punto(c.maximoNoche) : "no hay noche astronómica"]);
    }
    filas.push(
      ["Horas útiles", F.duracion(c.horasUtiles)],
      ...(c.utiles.length ? [["Tramos útiles", c.utiles.map((t) => `${F.diaYHora(t.inicio, zona)} a ${F.diaYHora(t.fin, zona)}`).join("\n")]] : []),
      ["Distancia a la Luna", `${Math.round(c.separacionLuna)}°`],
      ["Luna", `${nombreFase(noche.noche.fase)}, ${F.decimal(noche.noche.fase.iluminacion * 100, 0)} %`],
      ["Tamaño", tamano(o)],
      ...(o.mag === null ? [] : [["Magnitud", F.decimal(o.mag, 1)]]),
      ["Coordenadas (J2000)", `${textoAR(o.ra)}, ${textoDec(o.dec)}`],
      ...(o.otros.length ? [["También", o.otros.join(", ")]] : []),
    );
    $("titulo-objeto").textContent = titulo(o);
    $("tipo-objeto").textContent = `${TIPOS[o.tipo]} en ${CONSTELACIONES[o.con]}`;
    $("datos-objeto").replaceChildren(...filas.flatMap(([t, d]) => [crear("dt", {}, t), crear("dd", {}, d)]));
    dibujarGrafico();
    encuadre.mostrar(o);
  }

  // Reescribir el mismo valor interrumpiría a quien está tecleando la fecha.
  function escribirFecha() {
    const valor = isoDe(fecha());
    if (controles.fecha.value !== valor) controles.fecha.value = valor;
  }

  function quitarErrorAltura() {
    controles.alturaMinima.removeAttribute("aria-invalid");
    controles.alturaMinima.removeAttribute("aria-describedby");
    if (errorAltura && $("aviso").textContent === errorAltura) acciones.avisar("");
    errorAltura = "";
  }

  function mostrar() {
    calcular();
    nocheMostrada = estaNoche();
    escribirFecha();
    controles.alturaMinima.value = F.decimal(acciones.config().alturaMinima, 1);
    quitarErrorAltura();
    mostrarLista();
    mostrarFicha();
  }

  $("encuadre-objeto").append(encuadre.nodo);
  $("filtros").addEventListener("submit", (e) => e.preventDefault());
  $("filtros").addEventListener("input", ({ target }) => {
    if (target.name === "fecha" || target.name === "alturaMinima") return;
    visibles = POR_PAGINA;
    mostrarLista();
  });
  controles.fecha.addEventListener("change", () => {
    const [a, m, d] = controles.fecha.value.split("-").map(Number);
    const f = a ? F.fecha(a, m - 1, d) : NaN;
    // Al teclear el año pasan valores como 0002: se espera a que esté completo.
    if (!(f >= PRIMERA && f <= ULTIMA)) return;
    fechaElegida = f;
    mostrar();
  });
  controles.fecha.addEventListener("blur", escribirFecha);
  controles.alturaMinima.addEventListener("change", ({ target }) => {
    const valor = F.leerDecimal(target.value);
    if (valor === null || valor < 0 || valor > ALTURA_MAXIMA) {
      errorAltura = `Altura mínima: escribe un número entre 0 y ${ALTURA_MAXIMA}.`;
      acciones.error(target, errorAltura);
      return;
    }
    acciones.config().alturaMinima = valor;
    acciones.guardar();
  });
  const saltar = (dias) => () => {
    fechaElegida = Math.min(ULTIMA, Math.max(PRIMERA, fecha() + dias));
    mostrar();
  };
  $("noche-anterior").addEventListener("click", saltar(-1));
  $("noche-siguiente").addEventListener("click", saltar(1));
  $("esta-noche").addEventListener("click", () => {
    fechaElegida = null;
    mostrar();
  });
  $("mas-objetos").addEventListener("click", () => {
    visibles += POR_PAGINA;
    mostrarLista();
  });
  $("volver-lista").addEventListener("click", () => elegir(null));
  new ResizeObserver(() => {
    if ($("grafico-objeto").clientWidth !== anchoGrafico) dibujarGrafico();
  }).observe($("grafico-objeto"));

  // Con la página abierta: pasa a la noche siguiente al mediodía y mueve la
  // línea "ahora" del gráfico.
  function actualizar() {
    if (fechaElegida === null && estaNoche() !== nocheMostrada) mostrar();
    else if (Date.now() - graficoDibujado > 300000) dibujarGrafico();
  }

  // Desde el calendario. No redibuja: lo hace el cambio de pestaña.
  function elegirNoche(f) {
    fechaElegida = f === estaNoche() ? null : f;
    visibles = POR_PAGINA;
    // En pantallas angostas la ficha abierta taparía la lista.
    if (matchMedia(ANGOSTA).matches) elegido = null;
  }

  return { mostrar, actualizar, elegirNoche };
}
