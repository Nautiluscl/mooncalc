// Página: dibuja el calendario, los fines de semana y la configuración, y
// reparte las pestañas.

import { nombreFase } from "./astro.js";
import { crearBuscador } from "./buscador.js";
import * as Config from "./config.js";
import { $, crear, opcion, svg } from "./dom.js";
import { mostrarEquipo } from "./equipo.js";
import * as F from "./fechas.js";
import {
  calcularMes, calcularSabados, MESES_BUSQUEDA, pendientes,
} from "./planificador.js";

const PESTANAS = ["calendario", "sabados", "objetos", "ajustes"];
// Fuera de este rango la diferencia TT − UTC constante deja de ser razonable.
const PRIMER_MES = F.fecha(2000, 0, 1);
const ULTIMO_MES = F.fecha(2099, 11, 1);

let config = Config.leer();
let pestana = "calendario";
// Primer día del mes visible; null sigue al mes actual.
let mesElegido = null;

// --- Utilidades ---------------------------------------------------------

function avisar(texto) {
  $("aviso").textContent = texto;
}

// Guarda el último resultado y lo recalcula solo si cambia la clave.
function memoria(calcular) {
  let clave;
  let valor;
  return (...datos) => {
    const nueva = JSON.stringify(datos);
    if (nueva !== clave) {
      valor = calcular(...datos);
      clave = nueva;
    }
    return valor;
  };
}

const mesDe = memoria(calcularMes);
const sabadosDe = memoria(calcularSabados);

// Solo lo que afecta a los cálculos: cambiar el nombre no obliga a repetirlos.
function sitio() {
  const { latitud, longitud, zona, horizonte } = Config.activo(config);
  return { latitud, longitud, zona, horizonte };
}

const hoy = () => F.fechaLocal(Date.now(), Config.activo(config).zona);
const porcentaje = (dia, decimales) => `${F.decimal(dia.noche.fase.iluminacion * 100, decimales)} %`;
const mayuscula = (t) => t[0].toUpperCase() + t.slice(1);

// --- Dibujo de la Luna --------------------------------------------------

function luna({ iluminacion: k, elongacion }, latitud) {
  const R = 47;
  // En el hemisferio sur la Luna creciente se ve iluminada por la izquierda.
  const derecha = elongacion < 180 === latitud >= 0;
  const raiz = svg("svg", { viewBox: "-50 -50 100 100", class: "luna", "aria-hidden": "true" });
  // Limbo derecho de arriba abajo y vuelta por el terminador, que es media elipse.
  const semieje = Math.abs(1 - 2 * k) * R;
  const luz = `M0 ${-R}A${R} ${R} 0 0 1 0 ${R}A${semieje} ${R} 0 0 ${k < 0.5 ? 0 : 1} 0 ${-R}Z`;
  raiz.append(
    svg("circle", { r: R, class: "disco" }),
    svg("path", { d: luz, class: "luz", ...(derecha ? {} : { transform: "scale(-1 1)" }) }),
    svg("circle", { r: R, class: "borde" }),
  );
  return raiz;
}

// --- Detalle de un día --------------------------------------------------

function textoHoras(instantes, zona) {
  return instantes.length ? instantes.map((t) => F.horaPrecisa(t, zona)).join(" y ") : "--";
}

function ficha(dia, zona) {
  const { noche, veredicto } = dia;
  const tramos = (lista) =>
    lista.map((t) => `${F.diaYHora(t.inicio, zona)} a ${F.diaYHora(t.fin, zona)}`).join("\n");
  const cuando = `${F.DIAS[F.columna(dia.fecha)]} ${F.partes(dia.fecha).dia}`;
  const filas = [
    [`Salida de la Luna (${cuando})`, textoHoras(dia.salidas, zona)],
    [`Puesta de la Luna (${cuando})`, textoHoras(dia.puestas, zona)],
  ];
  if (noche.oscuridad === "ninguna") {
    filas.push(["Noche astronómica", "no hay: el Sol no baja de −18°"]);
  } else {
    filas.push(
      ["Noche astronómica", noche.oscuridad === "continua" ? "todo el día" : tramos(noche.astronomica)],
      ["Duración de la noche", F.duracion(noche.horasAstronomicas)],
      ["Tiempo sin Luna", F.duracion(noche.horasSinLuna)],
    );
    if (noche.sinLuna.length) filas.push(["Tramos sin Luna", tramos(noche.sinLuna)]);
    for (const { ms, sube } of noche.crucesLuna) {
      filas.push([`Durante la noche ${sube ? "sale" : "se pone"}`, F.diaYHora(ms, zona)]);
    }
  }

  let conclusion = "No cumple los criterios";
  if (veredicto.apta) conclusion = "Adecuada para astrofotografía";
  else if (noche.oscuridad === "ninguna") conclusion = "No es adecuada: no hay noche astronómica";
  else if (veredicto.horas === null && veredicto.iluminacion === null) conclusion = "Sin criterios activos";

  const criterio = (nombre, cumple) =>
    cumple === null
      ? []
      : [crear("p", { class: cumple ? "cumple" : "falla" }, `${nombre}: ${cumple ? "cumple" : "no cumple"}`)];
  return crear("div", { class: "ficha" },
    crear("h2", {}, F.tituloNoche(dia.fecha)),
    crear("p", {}, `${nombreFase(noche.fase)}, ${porcentaje(dia, 1)} iluminada`),
    crear("dl", {}, ...filas.flatMap(([a, b]) => [crear("dt", {}, a), crear("dd", {}, b)])),
    crear("p", veredicto.apta ? { class: "cumple" } : {}, crear("strong", {}, conclusion)),
    ...criterio("Horas sin Luna", veredicto.horas),
    ...criterio("Iluminación", veredicto.iluminacion),
  );
}

function ocultarFlotante() {
  $("flotante").hidden = true;
}

function moverFlotante(evento) {
  const caja = $("flotante");
  const { width, height } = caja.getBoundingClientRect();
  const margen = 14;
  let x = evento.clientX + margen;
  let y = evento.clientY + margen;
  if (x + width > innerWidth - 8) x = evento.clientX - width - margen;
  if (y + height > innerHeight - 8) y = innerHeight - height - 8;
  caja.style.transform = `translate(${Math.max(8, x)}px, ${Math.max(8, y)}px)`;
}

// Con ratón, el detalle sigue al cursor; `pista` dice qué hace el clic.
function conDetalle(boton, dia, zona, pista) {
  boton.addEventListener("pointerenter", (e) => {
    if (e.pointerType !== "mouse") return;
    $("flotante").replaceChildren(ficha(dia, zona), crear("p", { class: "pista" }, pista));
    $("flotante").hidden = false;
    moverFlotante(e);
  });
  boton.addEventListener("pointermove", (e) => {
    if (!$("flotante").hidden) moverFlotante(e);
  });
  boton.addEventListener("pointerleave", ocultarFlotante);
}

function abrirDetalle(dia, zona) {
  ocultarFlotante();
  $("detalle-contenido").replaceChildren(ficha(dia, zona));
  $("ver-objetos").onclick = () => {
    $("detalle").close();
    irAObjetos(dia.fecha);
  };
  $("detalle").showModal();
}

function irAObjetos(fecha) {
  buscador.elegirNoche(fecha);
  elegirPestana("objetos");
  // El día pulsado queda oculto y perdería el foco.
  $("tab-objetos").focus({ preventScroll: true });
}

// --- Calendario ---------------------------------------------------------

function mesVisible() {
  const { anio, mes } = F.partes(mesElegido ?? hoy());
  return F.fecha(anio, mes, 1);
}

function celda(dia, fechaHoy, lugar) {
  const clases = ["dia"];
  if (F.esFinDeSemana(dia.fecha)) clases.push("finde");
  if (dia.veredicto.apta) clases.push("apto");
  if (dia.fecha === fechaHoy) clases.push("hoy");
  const { dia: numero, mes } = F.partes(dia.fecha);
  const breve = (lista) => (lista.length ? lista.map((t) => F.hora(t, lugar.zona)).join(" ") : "--");
  const linea = (largo, corto, lista) =>
    crear("span", {}, crear("i", { class: "largo" }, `${largo} `), crear("i", { class: "corto" }, corto), breve(lista));

  const boton = crear("button", {
    class: clases.join(" "),
    "aria-label": [
      `${F.DIAS[F.columna(dia.fecha)]} ${numero} de ${F.MESES[mes]}: ${nombreFase(dia.noche.fase)}`,
      porcentaje(dia, 0),
      `sale ${textoHoras(dia.salidas, lugar.zona)}`,
      `se pone ${textoHoras(dia.puestas, lugar.zona)}`,
      dia.veredicto.apta ? "adecuado" : "no adecuado",
    ].join(", "),
  },
  crear("b", {}, String(numero)),
  luna(dia.noche.fase, lugar.latitud),
  crear("div", { class: "horas" }, linea("Salida", "↑", dia.salidas), linea("Puesta", "↓", dia.puestas)));
  conDetalle(boton, dia, lugar.zona, "Haz clic para buscar objetos esta noche");
  // Con ratón el detalle ya está a la vista. Al tocar o pulsar Intro se abre
  // fijo, con un botón que lleva a los objetos.
  boton.addEventListener("click", (e) => {
    if (e.pointerType === "mouse") irAObjetos(dia.fecha);
    else abrirDetalle(dia, lugar.zona);
  });
  return boton;
}

function mostrarCalendario() {
  const lugar = sitio();
  const primero = mesVisible();
  const { anio, mes } = F.partes(primero);
  $("titulo-mes").textContent = `${mayuscula(F.MESES[mes])} de ${anio}`;
  $("anterior").disabled = primero <= PRIMER_MES;
  $("siguiente").disabled = primero >= ULTIMO_MES;

  const fechaHoy = hoy();
  const celdas = mesDe(primero, lugar, config.criterios).map((d) => celda(d, fechaHoy, lugar));
  // El primer día se coloca en la columna que le toca.
  celdas[0].style.gridColumnStart = F.columna(primero) + 1;
  $("mes").replaceChildren(...celdas);

  const g = (v) => `${F.decimal(v, 1)}°`;
  const h = lugar.horizonte;
  $("horizonte-actual").textContent =
    `Horizonte bloqueado: N ${g(h.norte)}, E ${g(h.este)}, S ${g(h.sur)}, O ${g(h.oeste)}`;
}

function cambiarMes(pasos) {
  mesElegido = F.sumarMeses(mesVisible(), pasos);
  mostrar();
}

// --- Fines de semana ----------------------------------------------------

function resumenCriterios({ usarHoras, horasMinimas, usarIluminacion, iluminacionMaxima, combinacion }) {
  const partes = [];
  if (usarHoras) partes.push(`al menos ${F.decimal(horasMinimas, 2)} h sin Luna`);
  if (usarIluminacion) partes.push(`hasta ${F.decimal(iluminacionMaxima, 1)} % de iluminación`);
  if (!partes.length) return "No hay criterios activos.";
  return `Se pide ${partes.join(combinacion === "alguno" ? " o " : " y ")}.`;
}

function motivoVacio(dias) {
  const c = config.criterios;
  if (!c.usarHoras && !c.usarIluminacion) return "Activa al menos un criterio en Configuración.";
  if (dias.every((d) => d.noche.oscuridad === "ninguna")) {
    return "En este lugar el Sol no baja de −18°: no hay noche astronómica.";
  }
  const maximo = Math.max(0, ...dias.map((d) => d.noche.horasSinLuna));
  return `Ninguna noche cumple los criterios. La de más tiempo sin Luna ofrece ${F.duracion(maximo)}.`;
}

function mostrarSabados() {
  const lugar = sitio();
  const dias = pendientes(sabadosDe(hoy(), lugar, config.criterios), Date.now());
  const aptos = dias.filter((d) => d.veredicto.apta);
  $("sabados").querySelector("h1").textContent =
    `Noches de sábado a domingo favorables, próximos ${MESES_BUSQUEDA} meses`;
  $("resumen").textContent =
    `${aptos.length} de ${dias.length} noches en ${Config.activo(config).nombre}. ${resumenCriterios(config.criterios)}` +
    (aptos.length ? "" : ` ${motivoVacio(dias)}`);

  const corta = (f) => {
    const { dia, mes } = F.partes(f);
    return `${dia} ${F.MESES[mes].slice(0, 3)}`;
  };
  const dato = (nombre, valor) => crear("span", {}, crear("small", {}, nombre), valor);
  const hora = (ms) => F.horaPrecisa(F.alMinuto(ms), lugar.zona);
  $("lista-sabados").replaceChildren(...aptos.map((d) => {
    const boton = crear("button", {},
      luna(d.noche.fase, lugar.latitud),
      crear("strong", {}, `sáb ${corta(d.fecha)} a dom ${corta(d.fecha + 1)} ${F.partes(d.fecha + 1).anio}`),
      dato("Iluminación", porcentaje(d, 1)),
      dato("Noche astronómica", F.duracion(d.noche.horasAstronomicas)),
      dato("Sin Luna", F.duracion(d.noche.horasSinLuna)),
      dato("Tramos sin Luna", d.noche.sinLuna.map((t) => `${hora(t.inicio)} a ${hora(t.fin)}`).join(", ")));
    conDetalle(boton, d, lugar.zona, "Haz clic para ver el mes en el calendario");
    boton.addEventListener("click", () => {
      mesElegido = d.fecha;
      elegirPestana("calendario");
    });
    return crear("li", {}, boton);
  }));
}

// --- Configuración ------------------------------------------------------

const ETIQUETAS = {
  latitud: "Latitud", longitud: "Longitud",
  norte: "Norte", este: "Este", sur: "Sur", oeste: "Oeste",
  horasMinimas: "Horas mínimas", iluminacionMaxima: "Iluminación máxima",
};

// Cada campo numérico: dónde vive, límites y decimales que se muestran.
const lugarActivo = () => Config.activo(config);
const NUMEROS = {
  latitud: [lugarActivo, -90, 90, 6],
  longitud: [lugarActivo, -180, 180, 6],
  ...Object.fromEntries(["norte", "este", "sur", "oeste"].map((punto) => [
    punto, [() => lugarActivo().horizonte, 0, Config.BLOQUEO_MAXIMO, 2],
  ])),
  horasMinimas: [() => config.criterios, 0, 24, 2],
  iluminacionMaxima: [() => config.criterios, 0, 100, 1],
};

const conError = () => [...document.querySelectorAll("#ajustes [aria-invalid]")];

function quitarError(campo) {
  campo.removeAttribute("aria-invalid");
  campo.removeAttribute("aria-describedby");
}

function marcarError(campo, error) {
  campo.setAttribute("aria-invalid", "true");
  campo.setAttribute("aria-describedby", "aviso");
  avisar(error);
}

const equipo = { config: () => config, guardar: aplicarCambios, error: marcarError, sinError: quitarError };

// Lo escrito en un campo con error se conserva para corregirlo.
function mostrarAjustes() {
  const lugares = $("form-lugar").elements;
  const criterios = $("form-criterios").elements;
  const lugar = lugarActivo();
  const escribir = (campo, valor) => {
    if (!campo.hasAttribute("aria-invalid")) campo.value = valor;
  };
  if (!config.criterios.usarHoras) quitarError(criterios.horasMinimas);
  if (!config.criterios.usarIluminacion) quitarError(criterios.iluminacionMaxima);
  for (const [nombre, [destino, , , decimales]] of Object.entries(NUMEROS)) {
    escribir(lugares[nombre] ?? criterios[nombre], F.decimal(destino()[nombre], decimales));
  }
  escribir(lugares.nombre, lugar.nombre);
  escribir(lugares.zona, lugar.zona);
  const c = config.criterios;
  criterios.usarHoras.checked = c.usarHoras;
  criterios.usarIluminacion.checked = c.usarIluminacion;
  criterios.horasMinimas.disabled = !c.usarHoras;
  criterios.iluminacionMaxima.disabled = !c.usarIluminacion;
  criterios.combinacion.value = c.combinacion;
  $("combinacion").disabled = !(c.usarHoras && c.usarIluminacion);
  $("borrar").disabled = config.lugares.length < 2;
  mostrarEquipo(equipo);
}

function alCambiarCampo({ target: campo }) {
  const { name, value } = campo;
  let error = "";
  if (name in NUMEROS) {
    const [destino, minimo, maximo] = NUMEROS[name];
    const numero = F.leerDecimal(value);
    if (numero === null || numero < minimo || numero > maximo) {
      error = `${ETIQUETAS[name]}: escribe un número entre ${minimo} y ${maximo}. Sigue vigente el valor anterior.`;
    } else destino()[name] = numero;
  } else if (name === "nombre") {
    if (value.trim()) lugarActivo().nombre = value.trim();
    else error = "El lugar necesita un nombre.";
  } else if (name === "zona") {
    if (F.zonaValida(value.trim())) lugarActivo().zona = value.trim();
    else error = "No se reconoce la zona horaria. Elige una de la lista, por ejemplo America/Santiago.";
  } else if (name === "combinacion") {
    config.criterios.combinacion = value;
  } else {
    config.criterios[name] = campo.checked;
  }
  if (error) {
    marcarError(campo, error);
    return;
  }
  quitarError(campo);
  aplicarCambios();
}

function aplicarCambios() {
  const guardado = Config.guardar(config);
  mostrar();
  if (!guardado) avisar("El navegador no permite guardar: los cambios se perderán al cerrar.");
  else if (!conError().length) avisar("");
}

// Para cuando pasa a verse otro lugar: los errores eran del anterior.
function cambiarLugar() {
  conError().forEach(quitarError);
  aplicarCambios();
}

function recargar() {
  config = Config.leer();
  conError().forEach(quitarError);
  mostrar();
}

function usarUbicacion() {
  if (!navigator.geolocation) {
    avisar("Este navegador no ofrece la ubicación.");
    return;
  }
  avisar("Buscando la ubicación…");
  $("ubicar").disabled = true;
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => {
      $("ubicar").disabled = false;
      const zona = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const valida = Boolean(zona) && F.zonaValida(zona);
      Config.agregar(config, {
        nombre: "Mi ubicación",
        latitud: Number(coords.latitude.toFixed(5)),
        longitud: Number(coords.longitude.toFixed(5)),
        zona: valida ? zona : "UTC",
        horizonte: Config.horizonte(5),
      });
      cambiarLugar();
      if (!valida) avisar("No se pudo detectar la zona horaria. Elígela en la lista.");
    },
    () => {
      $("ubicar").disabled = false;
      avisar("No se pudo obtener la ubicación. Revisa el permiso del navegador.");
    },
    { timeout: 20000 },
  );
}

// --- Objetos ------------------------------------------------------------

const buscador = crearBuscador({ config: () => config, sitio, guardar: aplicarCambios, avisar, error: marcarError });

// --- General ------------------------------------------------------------

function mostrarTema() {
  const tema = window.aplicarTema(config.tema);
  for (const t of ["claro", "oscuro"]) $(`tema-${t}`).setAttribute("aria-pressed", t === tema);
}

function mostrar() {
  mostrarTema();
  ocultarFlotante();
  $("lugar").replaceChildren(...config.lugares.map((l) => opcion(l.id, l.nombre)));
  $("lugar").value = config.lugarActivo;
  for (const p of PESTANAS) {
    const visible = p === pestana;
    $(p).hidden = !visible;
    $(`tab-${p}`).setAttribute("aria-selected", visible);
    $(`tab-${p}`).tabIndex = visible ? 0 : -1;
  }
  ({ calendario: mostrarCalendario, sabados: mostrarSabados, objetos: () => buscador.mostrar(), ajustes: mostrarAjustes })[pestana]();
}

function elegirPestana(nueva) {
  pestana = nueva;
  if (!conError().length) avisar("");
  mostrar();
  scrollTo(0, 0);
}

for (const [i, p] of PESTANAS.entries()) {
  $(`tab-${p}`).addEventListener("click", () => elegirPestana(p));
  $(`tab-${p}`).addEventListener("keydown", (e) => {
    const paso = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!paso) return;
    const otra = PESTANAS[(i + paso + PESTANAS.length) % PESTANAS.length];
    elegirPestana(otra);
    $(`tab-${otra}`).focus();
  });
}
$("lugar").addEventListener("change", (e) => {
  config.lugarActivo = Number(e.target.value);
  cambiarLugar();
});
for (const tema of ["claro", "oscuro"]) {
  $(`tema-${tema}`).addEventListener("click", () => {
    config.tema = tema;
    mostrarTema();
    if (!Config.guardar(config)) avisar("El navegador no permite guardar: los cambios se perderán al cerrar.");
  });
}
$("anterior").addEventListener("click", () => cambiarMes(-1));
$("siguiente").addEventListener("click", () => cambiarMes(1));
$("hoy").addEventListener("click", () => {
  mesElegido = null;
  mostrar();
});
$("agregar").addEventListener("click", () => {
  Config.agregar(config);
  cambiarLugar();
  $("form-lugar").elements.nombre.select();
});
$("borrar").addEventListener("click", () => {
  if (!confirm(`¿Borrar «${lugarActivo().nombre}»?`)) return;
  Config.borrarActivo(config);
  cambiarLugar();
});
$("ubicar").addEventListener("click", usarUbicacion);
for (const id of ["form-lugar", "form-criterios"]) $(id).addEventListener("change", alCambiarCampo);
for (const id of ["form-lugar", "form-equipo", "form-criterios"]) {
  $(id).addEventListener("submit", (e) => e.preventDefault());
}
$("detalle").addEventListener("click", (e) => {
  if (e.target === $("detalle")) $("detalle").close();
});
addEventListener("scroll", ocultarFlotante, { passive: true });
// Otra pestaña del navegador cambió la configuración.
addEventListener("storage", (e) => {
  if (Config.esNuestra(e)) recargar();
});
// Página recuperada con el botón Atrás: pudo perderse cambios de otra pestaña.
addEventListener("pageshow", (e) => {
  if (e.persisted) recargar();
});

$("dias-semana").replaceChildren(...F.DIAS.map((d, i) =>
  crear("span", i >= 5 ? { class: "finde" } : {}, mayuscula(d))));
$("zonas").replaceChildren(...(Intl.supportedValuesOf?.("timeZone") ?? []).map((z) =>
  opcion(z, "")));
mostrar();

// Para que "hoy" avance aunque la página quede abierta.
let ultimoHoy = hoy();
setInterval(() => {
  if (pestana === "objetos") buscador.actualizar();
  if (hoy() === ultimoHoy || pestana === "ajustes" || pestana === "objetos") return;
  ultimoHoy = hoy();
  mostrar();
}, 60000);

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
