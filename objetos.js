// Visibilidad de objetos de cielo profundo durante una noche. Ángulos en grados
// e instantes en milisegundos UTC. Las posiciones se refieren al equinoccio
// medio de la fecha: sin nutación ni aberración, que suman menos de 40″ (pocos
// segundos en una salida).

import {
  PASO, RAD, alturaAparente, alturaSol, bloqueo, buscarCruces, calcularNoche, horas,
  horizontales, interseccion, lunaTopocentrica, modulo, refraccion, sidereo, siglosTT,
  tramosNegativos,
} from "./astro.js";
import { ventanaNocturna } from "./fechas.js";

const { sin, cos, atan2, hypot } = Math;
const SIN_NUTACION = { longitud: 0, oblicuidad: 0 };
const VUELTA = 360;
// Avance del tiempo sidéreo, en radianes por milisegundo.
const GIRO = (360.98564736629 * RAD) / 86400000;
const DIA_SIDEREO = (VUELTA * RAD) / GIRO;
const CREPUSCULO = -0.833;

// Precesión rigurosa desde J2000 (Meeus, cap. 21).
export function precesar(ra, dec, ms) {
  const t = siglosTT(ms);
  const segundos = (a, b, c) => ((t * (a + t * (b + t * c))) / 3600) * RAD;
  const zeta = segundos(2306.2181, 0.30188, 0.017998);
  const z = segundos(2306.2181, 1.09468, 0.018203);
  const theta = segundos(2004.3109, -0.42665, -0.041833);
  const [a, d] = [ra * RAD + zeta, dec * RAD];
  const x = cos(theta) * cos(d) * cos(a) - sin(theta) * sin(d);
  const y = cos(d) * sin(a);
  const w = sin(theta) * cos(d) * cos(a) + cos(theta) * sin(d);
  return {
    ra: modulo((atan2(y, x) + z) / RAD, VUELTA),
    dec: atan2(w, hypot(x, y)) / RAD,
  };
}

// Distancia angular, estable también para ángulos muy pequeños o cercanos a 180°.
export function separacion(ra1, dec1, ra2, dec2) {
  const [d1, d2, a] = [dec1 * RAD, dec2 * RAD, (ra2 - ra1) * RAD];
  const x = cos(d1) * sin(d2) - sin(d1) * cos(d2) * cos(a);
  const y = cos(d2) * sin(a);
  return atan2(hypot(x, y), sin(d1) * sin(d2) + cos(d1) * cos(d2) * cos(a)) / RAD;
}

// Lo que no depende del objeto. `sol` es la altura geométrica del centro.
export function prepararNoche(f, lugar) {
  const [inicio, fin] = ventanaNocturna(f, lugar.zona);
  const tiempos = [];
  for (let t = inicio; t <= fin; t += PASO) tiempos.push(t);
  const { cruces } = buscarCruces(
    (t) => alturaSol(lugar, t) - CREPUSCULO * RAD, inicio, fin,
  );
  return {
    fecha: f,
    lugar,
    inicio,
    fin,
    tiempos,
    sol: tiempos.map((t) => alturaSol(lugar, t) / RAD),
    luna: tiempos.map((t) => alturaAparente(lunaTopocentrica(lugar, t).altura)),
    crepusculo: {
      puesta: cruces.find((c) => !c.sube)?.ms ?? null,
      salida: cruces.filter((c) => c.sube).pop()?.ms ?? null,
    },
    noche: calcularNoche(lugar, inicio, fin),
    sidereoInicial: sidereo(inicio, SIN_NUTACION),
  };
}

export function calcularObjeto(objeto, preparada, alturaMinima) {
  const { lugar, inicio, fin, tiempos, noche, sidereoInicial } = preparada;
  const { ra, dec } = precesar(objeto.ra, objeto.dec, (inicio + fin) / 2);
  const [ascension, senDec, cosDec] = [ra * RAD, sin(dec * RAD), cos(dec * RAD)];
  const posicion = (t) =>
    horizontales(lugar, ascension, senDec, cosDec, sidereoInicial + (t - inicio) * GIRO);
  const punto = (t) => {
    const { altura, acimut } = posicion(t);
    return { ms: t, altura: alturaAparente(altura), acimut: modulo(acimut / RAD, VUELTA) };
  };

  // Radianes que faltan para alcanzar una altura aparente en grados.
  const falta = (altura, grados) => grados * RAD - refraccion(grados) - altura;
  const bajoHorizonte = (t) => {
    const { altura, acimut } = posicion(t);
    return falta(altura, bloqueo(lugar.horizonte, acimut / RAD));
  };
  // El margen permite detectar pasos breves junto a los bordes de la ventana.
  const tramos = (f) => {
    const [a, b] = [inicio - PASO, fin + PASO];
    const busqueda = buscarCruces(f, a, b);
    return { cruces: busqueda.cruces, visibles: tramosNegativos(busqueda, a, b) };
  };
  const horizonte = tramos(bajoHorizonte);
  const cruces = horizonte.cruces.filter((c) => c.ms >= inicio && c.ms <= fin);
  let estado = "normal";
  if (!cruces.length) estado = bajoHorizonte(inicio) < 0 ? "siempre" : "nunca";

  // En 24 h puede haber dos culminaciones iguales: vale la primera. En una
  // ventana de 23 h puede no haber ninguna, y el máximo queda en un extremo.
  const transitos = [];
  const arco = modulo(ascension - sidereoInicial - lugar.longitud * RAD, VUELTA * RAD);
  for (let t = inicio + arco / GIRO; t <= fin; t += DIA_SIDEREO) transitos.push(t);
  const masAlto = (instantes) =>
    instantes.map(punto).reduce((a, b) => (b.altura > a.altura ? b : a));
  const maximo = transitos.length ? punto(transitos[0]) : masAlto([inicio, fin]);
  const candidatos = noche.astronomica.flatMap((n) => [
    ...transitos.filter((t) => t >= n.inicio && t <= n.fin), n.inicio, n.fin,
  ]);
  const maximoNoche = candidatos.length ? masAlto(candidatos) : null;

  // Separación topocéntrica, en coordenadas horizontales y sin refracción.
  const momento = (maximoNoche ?? maximo).ms;
  const [o, l] = [posicion(momento), lunaTopocentrica(lugar, momento)];
  const separacionLuna = separacion(
    o.acimut / RAD, o.altura / RAD, l.acimut / RAD, l.altura / RAD,
  );

  const despejado = interseccion(noche.sinLuna, horizonte.visibles);
  const utiles = despejado.length
    ? interseccion(despejado, tramos((t) => falta(posicion(t).altura, alturaMinima)).visibles)
    : [];
  const puntos = tiempos.map(punto);
  return {
    estado,
    salidas: cruces.filter((c) => !c.sube).map((c) => c.ms),
    puestas: cruces.filter((c) => c.sube).map((c) => c.ms),
    maximo,
    maximoNoche,
    alturas: puntos.map((p) => p.altura),
    bloqueos: puntos.map((p) => bloqueo(lugar.horizonte, p.acimut)),
    separacionLuna,
    utiles,
    horasUtiles: horas(utiles),
  };
}
