// Simulador de encuadre: imágenes del cielo, objeto a escala y recuadro del
// sensor. El norte queda arriba y el este a la izquierda.
//
// Cada imagen es una proyección gnomónica. Pasar de una a otra es una
// homografía, así que matrix3d las une de forma exacta.

import { equipoActivo } from "./config.js";
import { crear, opcion, svg } from "./dom.js";
import { decimal } from "./fechas.js";
import { separacion } from "./objetos.js";
import * as Optica from "./optica.js";

const RAD = Math.PI / 180;
const CARPETA = "cielo/";
const LADO_CSS = 1000;
// Campo visible, en grados: más allá habría que unir demasiadas imágenes.
const VISTA_MINIMA = 0.3;
const VISTA_MAXIMA = 14;
const SOLAPE = 0.1;

// Largo en el plano tangente de un ángulo centrado en él.
const plano = (grados) => (2 * Math.tan((grados / 2) * RAD)) / RAD;
const modulo = (x, n) => ((x % n) + n) % n;

let indice = null;
// Un fallo no se guarda: el dibujo siguiente vuelve a intentarlo.
const cargarIndice = () =>
  (indice ??= fetch(`${CARPETA}indice.json`)
    .then((r) => (r.ok ? r.json() : Promise.reject()))
    .catch(() => (indice = null)));

const producto = (a, b) =>
  Array.from({ length: 9 }, (_, i) => {
    const [f, c] = [Math.floor(i / 3) * 3, i % 3];
    return a[f] * b[c] + a[f + 1] * b[c + 3] + a[f + 2] * b[c + 6];
  });

// Medio ancho y medio alto de la elipse girada `d` radianes respecto al recuadro.
const extension = (a, b, d) => [
  Math.hypot(a * Math.sin(d), b * Math.cos(d)),
  Math.hypot(a * Math.cos(d), b * Math.sin(d)),
];

// Hay objetos alargados sin ángulo de posición en el catálogo.
const sinOrientacion = (o) => o.angulo === null && o.menor !== null && o.menor < o.mayor;

export function ajuste(objeto, campo, giro) {
  const a = objeto.mayor / 120;
  const b = (objeto.menor ?? objeto.mayor) / 120;
  const paneles = (largo, lado) => 1 + Math.max(0, Math.ceil((largo - lado) / (lado * (1 - SOLAPE)) - 1e-9));
  const [corto, largo] = [campo.ancho, campo.alto].sort((p, q) => p - q);
  if (2 * a <= corto) return "Cabe con cualquier giro";
  if (sinOrientacion(objeto)) {
    if (2 * b <= corto && 2 * a <= largo) return "Puede caber según el giro: el catálogo no indica la orientación del objeto";
    return `No cabe: mosaico de hasta ${paneles(2 * a, campo.ancho)} × ${paneles(2 * a, campo.alto)}, según la orientación del objeto`;
  }
  const [x, y] = extension(a, b, ((objeto.angulo ?? 0) - giro) * RAD);
  if (2 * x <= campo.ancho && 2 * y <= campo.alto) return "Cabe con este giro";
  return `No cabe: mosaico de ${paneles(2 * x, campo.ancho)} × ${paneles(2 * y, campo.alto)} con este giro`;
}

function sexagesimal(total, separadores) {
  const partes = [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60];
  return partes.map((p, i) => String(p).padStart(2, "0") + separadores[i]).join(" ");
}
export const textoAR = (ra) => sexagesimal(modulo(Math.round(ra * 240), 86400), ["h", "m", "s"]);
export const textoDec = (dec) => `${dec < 0 ? "−" : "+"}${sexagesimal(Math.round(Math.abs(dec) * 3600), ["°", "′", "″"])}`;

// `acciones`: config(), guardar().
export function crearEncuadre(acciones) {
  let objeto = null;
  let giro = 0;
  let acercamiento = 1;
  // Centro del sensor en el plano tangente del objeto, en grados.
  let centro = { x: 0, y: 0 };
  // Punto del mismo plano que ocupa el medio del visor; el zoom lo lleva al sensor.
  let origen = { x: 0, y: 0 };
  let pedido = 0;

  const cielo = crear("div", { class: "cielo" });
  const capa = svg("svg", { class: "capa", tabindex: 0, role: "img" });
  const estado = crear("p", { class: "nota visor-estado" });
  const visor = crear("div", { class: "visor" }, cielo, capa);
  const datos = crear("dl", { class: "datos" });
  const selectores = Object.fromEntries(["telescopios", "reductores", "camaras"].map((tipo) => {
    const lista = crear("select");
    lista.addEventListener("change", () => {
      acciones.config().equipo.activos[tipo] = Number(lista.value);
      acciones.guardar();
    });
    return [tipo, lista];
  }));
  const rotacion = crear("input", { type: "range", min: 0, max: 359, step: 1, value: 0 });
  const valorRotacion = crear("output", {}, "0°");
  rotacion.addEventListener("input", () => {
    giro = Number(rotacion.value);
    dibujar(false);
  });
  const boton = (texto, titulo, accion) => {
    const b = crear("button", { type: "button", "aria-label": titulo, title: titulo }, texto);
    b.addEventListener("click", accion);
    return b;
  };
  const acercar = (factor) => () => {
    acercamiento *= factor;
    origen = { ...centro };
    dibujar(true);
  };
  const alejar = boton("−", "Alejar", acercar(1 / 1.4));
  const acercarse = boton("+", "Acercar", acercar(1.4));
  const nodo = crear("section", { class: "encuadre" },
    crear("h3", {}, "Encuadre"),
    crear("div", { class: "campos" },
      crear("label", {}, "Telescopio", selectores.telescopios),
      crear("label", {}, "Reductor", selectores.reductores),
      crear("label", {}, "Cámara", selectores.camaras)),
    crear("div", { class: "visor-controles" },
      crear("label", {}, "Giro ", rotacion, valorRotacion),
      alejar,
      acercarse,
      boton("Centrar", "Centrar en el objeto", () => {
        centro = { x: 0, y: 0 };
        origen = { x: 0, y: 0 };
        dibujar(true);
      })),
    visor, estado, datos);

  function medidas() {
    const equipo = equipoActivo(acciones.config());
    const focal = Optica.focalEfectiva(equipo.telescopio, equipo.reductor.factor);
    return { ...equipo, focal, campo: Optica.campo(equipo.camara, focal) };
  }

  // Lado mayor visible, en grados del plano tangente, y píxeles por grado.
  function vista() {
    const { campo } = medidas();
    const sensor = Math.hypot(plano(campo.ancho), plano(campo.alto)) * 1.1;
    const util = Math.max(VISTA_MINIMA, sensor, Math.min(VISTA_MAXIMA, (objeto.mayor / 60) * 1.2));
    // Con focales cortas se deja crecer la vista hasta que quepa el sensor.
    const maxima = Math.max(VISTA_MAXIMA, util);
    acercamiento = Math.min(util / VISTA_MINIMA, Math.max(util / maxima, acercamiento));
    const visible = util / acercamiento;
    alejar.disabled = visible >= maxima * 0.999;
    acercarse.disabled = visible <= VISTA_MINIMA * 1.001;
    const ancho = visor.clientWidth;
    const alto = visor.clientHeight;
    const escala = Math.min(ancho, alto) / visible;
    // Medio del plano en pantalla, y hasta dónde puede moverse el sensor.
    return {
      ancho, alto, escala, visible, limite: Math.max(util, visible) / 2,
      x0: ancho / 2 + origen.x * escala, y0: alto / 2 + origen.y * escala,
    };
  }

  function sinFotos(motivo) {
    cielo.replaceChildren();
    estado.textContent = `${motivo}: se muestra un dibujo a escala.`;
  }

  async function dibujarCielo({ ancho, alto, escala, visible, x0, y0 }) {
    const mio = ++pedido;
    if (visible > VISTA_MAXIMA) {
      sinFotos("El campo es demasiado amplio para las fotos del cielo");
      return;
    }
    const datosIndice = await cargarIndice();
    if (mio !== pedido) return;
    if (!datosIndice) {
      sinFotos("Sin fotos del cielo");
      return;
    }
    const { lado, imagenes } = datosIndice;
    const radio = Math.hypot(ancho, alto) / 2 / escala + (lado / 2) * Math.SQRT2;
    // `lado` es el ancho en el plano tangente, medido con la escala del centro.
    const medio = lado / 2;
    const paso = (2 * medio) / LADO_CSS;
    // De píxeles de la imagen a su plano tangente, y del plano de la vista a la pantalla.
    const deImagen = [-paso, 0, medio, 0, -paso, medio, 0, 0, 1];
    const aPantalla = [-escala, 0, x0, 0, -escala, y0, 0, 0, 1];
    const medioVisor = Optica.desproyectar(objeto.ra, objeto.dec, origen.x, origen.y);
    const previas = new Map([...cielo.children].map((n) => [n.dataset.archivo, n]));
    const cercanas = imagenes
      .filter(([ra, dec]) => separacion(medioVisor.ra, medioVisor.dec, ra, dec) < radio)
      .map(([ra, dec, archivo]) => ({ ra, dec, archivo, lejos: separacion(objeto.ra, objeto.dec, ra, dec) }))
      // La más cercana al objeto va encima: así las uniones quedan lejos de él.
      .sort((a, b) => b.lejos - a.lejos);
    estado.textContent = "Fotos: Digitized Sky Survey (DSS). Norte arriba, este a la izquierda. Arrastra el recuadro para mover el encuadre.";
    cielo.replaceChildren(...cercanas.map(({ ra, dec, archivo }) => {
      let foto = previas.get(archivo);
      if (!foto) {
        foto = crear("img", { alt: "", draggable: "false", src: CARPETA + archivo });
        foto.dataset.archivo = archivo;
        // Al quitarla, el dibujo siguiente vuelve a pedirla.
        foto.addEventListener("error", () => {
          foto.remove();
          if (!cielo.children.length) sinFotos("Sin fotos del cielo");
        });
      }
      const m = producto(aPantalla, producto(Optica.homografia(objeto.ra, objeto.dec, ra, dec), deImagen));
      foto.style.transform =
        `matrix3d(${[m[0], m[3], 0, m[6], m[1], m[4], 0, m[7], 0, 0, 1, 0, m[2], m[5], 0, m[8]].join(",")})`;
      return foto;
    }));
  }

  function dibujarCapa({ ancho, alto, escala, x0, y0 }) {
    const { campo, camara, telescopio, reductor, focal } = medidas();
    capa.setAttribute("viewBox", `0 0 ${ancho} ${alto}`);
    const enCielo = Optica.desproyectar(objeto.ra, objeto.dec, centro.x, centro.y);
    const norte = Optica.giroNorte(objeto.ra, objeto.dec, enCielo.ra, enCielo.dec);
    // En pantalla el este está a la izquierda: un ángulo hacia el este gira al revés de las agujas del reloj.
    const [cx, cy] = [x0 - centro.x * escala, y0 - centro.y * escala];
    const [w, h] = [plano(campo.ancho) * escala, plano(campo.alto) * escala];
    // Sin orientación conocida se dibuja el círculo que contiene al objeto.
    const a = objeto.mayor / 120;
    const b = sinOrientacion(objeto) ? a : (objeto.menor ?? objeto.mayor) / 120;
    capa.replaceChildren(
      svg("ellipse", {
        class: "contorno", cx: x0, cy: y0, rx: b * escala, ry: a * escala,
        transform: `rotate(${-(objeto.angulo ?? 0)} ${x0} ${y0})`,
      }),
      svg("g", { class: "sensor", transform: `translate(${cx} ${cy}) rotate(${-(giro + norte)})` },
        svg("rect", { x: -w / 2, y: -h / 2, width: w, height: h }),
        svg("path", { d: `M0 ${-h / 2}v-9M-7 0h14M0 -7v14` })),
    );
    const cabe = ajuste(objeto, campo, giro);
    capa.setAttribute("aria-label", `Encuadre de ${objeto.id}. ${cabe}. Las flechas mueven el recuadro.`);
    valorRotacion.textContent = `${giro}°`;
    const g = (v) => `${decimal(v, 2)}°`;
    datos.replaceChildren(...[
      ["Resultado", cabe],
      ["Campo", `${g(campo.ancho)} × ${g(campo.alto)}`],
      ["Focal", `${decimal(focal, 0)} mm, f/${decimal(Optica.relacionFocal(telescopio, reductor.factor), 1)}`],
      ["Escala", `${decimal(Optica.escala(camara, focal), 2)}″ por píxel`],
      ["Centro (J2000)", `${textoAR(enCielo.ra)}, ${textoDec(enCielo.dec)}`],
    ].flatMap(([t, d]) => [crear("dt", {}, t), crear("dd", {}, d)]));
  }

  function dibujar(conCielo) {
    if (!objeto || !visor.clientWidth) return;
    const v = vista();
    dibujarCapa(v);
    if (conCielo) dibujarCielo(v);
  }

  function mover(x, y) {
    const { limite } = vista();
    const acotar = (v) => Math.max(-limite, Math.min(limite, v));
    centro = { x: acotar(x), y: acotar(y) };
    dibujar(false);
  }

  let agarre = null;
  capa.addEventListener("pointerdown", (e) => {
    if (!e.target.closest(".sensor")) return;
    capa.setPointerCapture(e.pointerId);
    agarre = { x: e.clientX, y: e.clientY, centro };
  });
  capa.addEventListener("pointermove", (e) => {
    if (!agarre) return;
    const { escala } = vista();
    mover(agarre.centro.x - (e.clientX - agarre.x) / escala, agarre.centro.y - (e.clientY - agarre.y) / escala);
  });
  for (const fin of ["pointerup", "pointercancel"]) capa.addEventListener(fin, () => { agarre = null; });
  capa.addEventListener("keydown", (e) => {
    const [dx, dy] = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key] ?? [];
    if (dx === undefined) return;
    e.preventDefault();
    const paso = 10 / vista().escala;
    mover(centro.x + dx * paso, centro.y + dy * paso);
  });
  new ResizeObserver(() => dibujar(true)).observe(visor);

  return {
    nodo,
    mostrar(nuevo) {
      if (nuevo !== objeto) {
        objeto = nuevo;
        centro = { x: 0, y: 0 };
        origen = { x: 0, y: 0 };
        acercamiento = 1;
      }
      const { equipo } = acciones.config();
      for (const [tipo, lista] of Object.entries(selectores)) {
        lista.replaceChildren(
          ...(tipo === "reductores" ? [opcion(0, "Focal nativa")] : []),
          ...equipo[tipo].map((p) => opcion(p.id, p.nombre)));
        lista.value = equipo.activos[tipo];
      }
      dibujar(true);
    },
  };
}
