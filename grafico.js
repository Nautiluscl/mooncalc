// Gráfico de altura del objeto y de la Luna, de mediodía a mediodía.

import { crear, svg } from "./dom.js";
import * as F from "./fechas.js";

const HORA = 3600000;
const linea = (puntos) => `M${puntos.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L")}`;

// Curva pequeña para la lista.
export function curva(calculo, noche) {
  const [ancho, alto] = [120, 36];
  const n = noche.tiempos.length - 1;
  const x = (ms) => ((ms - noche.inicio) / (noche.fin - noche.inicio)) * ancho;
  const y = (g) => alto - (Math.max(0, g) / 90) * alto;
  const serie = (alturas) => linea(alturas.map((g, i) => [(i / n) * ancho, y(g)]));
  return svg("svg", { class: "curva", viewBox: `0 0 ${ancho} ${alto}`, preserveAspectRatio: "none", "aria-hidden": "true" },
    ...noche.noche.astronomica.map((t) =>
      svg("rect", { class: "fondo-noche", x: x(t.inicio), y: 0, width: x(t.fin) - x(t.inicio), height: alto })),
    svg("path", { class: "serie-luna", d: serie(noche.luna) }),
    svg("path", { class: "serie-objeto", d: serie(calculo.alturas) }));
}

export function graficoAltura(ancho, objeto, calculo, noche, lugar, alturaMinima) {
  const alto = ancho < 500 ? 240 : 290;
  const m = { izq: 34, der: 10, sup: 22, inf: 24 };
  const [w, h] = [ancho - m.izq - m.der, alto - m.sup - m.inf];
  const x = (ms) => m.izq + ((ms - noche.inicio) / (noche.fin - noche.inicio)) * w;
  const y = (g) => m.sup + h - (Math.min(90, Math.max(0, g)) / 90) * h;
  const banda = (clase, t) =>
    svg("rect", { class: clase, x: x(t.inicio), y: m.sup, width: Math.max(0, x(t.fin) - x(t.inicio)), height: h });
  // La curva se corta en el horizonte en vez de seguir pegada al eje.
  const serie = (alturas) => {
    const tramos = [[]];
    alturas.forEach((g, i) => {
      if (g >= 0) tramos.at(-1).push([x(noche.tiempos[i]), y(g)]);
      else if (tramos.at(-1).length) tramos.push([]);
    });
    return tramos.filter((t) => t.length > 1).map(linea).join("");
  };
  const texto = (clase, px, py, contenido, ancla = "middle") =>
    svg("text", { class: clase, x: px, y: py, "text-anchor": ancla }, contenido);

  const raiz = svg("svg", { class: "grafico", viewBox: `0 0 ${ancho} ${alto}`, width: ancho, height: alto, role: "img",
    "aria-label": `Altura de ${objeto.id} y de la Luna durante la noche. Los valores están en la tabla siguiente.` });
  raiz.append(svg("rect", { class: "fondo-dia", x: m.izq, y: m.sup, width: w, height: h }));
  const { puesta, salida } = noche.crepusculo;
  // En la noche polar el Sol no sale: no hay cruces y todo es crepúsculo o noche.
  if (puesta || salida || noche.sol[0] < -0.833) raiz.append(banda("fondo-crepusculo", { inicio: puesta ?? noche.inicio, fin: salida ?? noche.fin }));
  raiz.append(...noche.noche.astronomica.map((t) => banda("fondo-noche", t)));
  for (const g of [0, 30, 60, 90]) {
    raiz.append(svg("path", { class: "rejilla", d: `M${m.izq} ${y(g)}h${w}` }), texto("eje", m.izq - 6, y(g) + 4, `${g}°`, "end"));
  }
  const cada = ancho < 500 ? 4 : 2;
  for (const t of noche.tiempos) {
    const hora = F.hora(t, lugar.zona);
    if (hora.endsWith(":00") && parseInt(hora, 10) % cada === 0) {
      raiz.append(svg("path", { class: "rejilla", d: `M${x(t)} ${m.sup + h}v4` }), texto("eje", x(t), alto - 6, hora.slice(0, 2)));
    }
  }
  const tapado = calculo.bloqueos.map((g, i) => [x(noche.tiempos[i]), y(g)]);
  raiz.append(
    svg("path", { class: "horizonte", d: `${linea(tapado)}L${x(noche.fin)} ${y(0)}L${x(noche.inicio)} ${y(0)}Z` }),
    svg("path", { class: "minima", d: `M${m.izq} ${y(alturaMinima)}h${w}` }),
    ...calculo.utiles.map((t) =>
      svg("rect", { class: "util", x: x(t.inicio), y: m.sup + h - 5, width: x(t.fin) - x(t.inicio), height: 5 })),
    svg("path", { class: "serie-luna", d: serie(noche.luna) }),
    svg("path", { class: "serie-objeto", d: serie(calculo.alturas) }));

  // Salida, máximo y puesta sobre la curva.
  const alturaEn = (ms) => {
    const i = Math.min(noche.tiempos.length - 2, Math.max(0, noche.tiempos.findIndex((t) => t > ms) - 1));
    const p = (ms - noche.tiempos[i]) / (noche.tiempos[i + 1] - noche.tiempos[i]);
    return calculo.alturas[i] * (1 - p) + calculo.alturas[i + 1] * p;
  };
  const marcas = [
    ...calculo.salidas.map((ms) => ["Sale", ms, alturaEn(ms)]),
    ...calculo.puestas.map((ms) => ["Se pone", ms, alturaEn(ms)]),
  ];
  if (calculo.estado !== "nunca") marcas.push(["Máx.", calculo.maximo.ms, calculo.maximo.altura]);
  const cercanas = marcas.some(([n, ms]) => n !== "Máx." && Math.abs(x(ms) - x(calculo.maximo.ms)) < 85);
  for (const [nombre, ms, g] of marcas) {
    // Junto al máximo, "Sale" se escribe a su izquierda y "Se pone" a su derecha.
    const junto = nombre !== "Máx." && calculo.estado !== "nunca" && Math.abs(x(ms) - x(calculo.maximo.ms)) < 85;
    const ancla = !junto ? "middle" : nombre === "Sale" ? "end" : "start";
    const [antes, despues] = { middle: [40, 44], end: [70, 0], start: [0, 90] }[ancla];
    const px = Math.min(ancho - despues, Math.max(m.izq + antes, x(ms)));
    raiz.append(svg("circle", { class: "marca", cx: x(ms), cy: y(g), r: 4.5 }),
      texto("rotulo", px, y(g) - (nombre === "Máx." && cercanas ? 23 : 9), `${nombre} ${F.hora(F.alMinuto(ms), lugar.zona)}`, ancla));
  }
  const ahora = Date.now();
  if (ahora > noche.inicio && ahora < noche.fin) {
    raiz.append(svg("path", { class: "ahora", d: `M${x(ahora)} ${m.sup}v${h}` }), texto("eje", x(ahora), 14, "ahora"));
  }

  // Lectura al pasar el cursor o tocar.
  const guia = svg("path", { class: "guia" });
  const lectura = crear("p", { class: "lectura", "aria-hidden": "true" });
  const reposo = "Pasa el cursor o toca el gráfico para leer las alturas.";
  lectura.textContent = reposo;
  raiz.append(guia);
  const leer = (e) => {
    const caja = raiz.getBoundingClientRect();
    const p = (((e.clientX - caja.left) / caja.width) * ancho - m.izq) / w;
    const i = Math.round(Math.min(1, Math.max(0, p)) * (noche.tiempos.length - 1));
    const t = noche.tiempos[i];
    guia.setAttribute("d", `M${x(t)} ${m.sup}v${h}`);
    const g = (v) => (v < 0 ? "bajo el horizonte" : `${Math.round(v)}°`);
    lectura.textContent = `${F.diaYHora(t, lugar.zona)}: ${objeto.id} ${g(calculo.alturas[i])}, Luna ${g(noche.luna[i])}`;
  };
  raiz.addEventListener("pointermove", leer);
  raiz.addEventListener("pointerdown", leer);
  raiz.addEventListener("pointerleave", (e) => {
    if (e.pointerType !== "mouse") return;
    guia.removeAttribute("d");
    lectura.textContent = reposo;
  });

  const clave = (clase, nombre) => crear("span", {}, crear("i", { class: `muestra ${clase}` }), nombre);
  return crear("div", { class: "caja-grafico" }, raiz, lectura,
    crear("p", { class: "leyenda" },
      clave("linea objeto", objeto.id), clave("linea luna", "Luna"), clave("noche", "Noche astronómica"),
      clave("tapado", "Horizonte bloqueado"), clave("aprovechable", "Horas útiles"),
      clave("linea limite", `Altura mínima, ${F.decimal(alturaMinima, 1)}°`)));
}
