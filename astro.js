// Posiciones del Sol y de la Luna según Meeus, "Astronomical Algorithms", y
// búsqueda de salidas, puestas y tramos de noche. Los tiempos son milisegundos
// UTC, como en Date. Este archivo no conoce zonas horarias ni la página.

import { LATITUD, LONGITUD_DISTANCIA } from "./tablas.js";

const { PI, sin, cos, asin, acos, atan2, abs, min, max, sqrt } = Math;
const TAU = 2 * PI;
export const RAD = PI / 180;
const DIA = 86400000;

const MS_J2000 = Date.UTC(2000, 0, 1, 12);
// TT − UTC. Para 2026-2028 se predice entre 69,1 y 69,4 s.
const DELTA_T = 69200;

const KM_POR_UA = 149597870.7;
const RADIO_ECUATORIAL = 6378.14;
const REFRACCION = (34 / 60) * RAD;
const SEMIDIAMETRO_POR_PARALAJE = 0.2725;

export const modulo = (x, n) => ((x % n) + n) % n;
export const siglosTT = (ms) => (ms + DELTA_T - MS_J2000) / DIA / 36525;

// Nutación abreviada (cap. 22), en radianes.
function nutacion(t) {
  const nodo = (125.04452 - 1934.136261 * t) * RAD;
  const sol = (280.4665 + 36000.7698 * t) * RAD;
  const luna = (218.3165 + 481267.8813 * t) * RAD;
  const longitud =
    -17.2 * sin(nodo) - 1.32 * sin(2 * sol) - 0.23 * sin(2 * luna) + 0.21 * sin(2 * nodo);
  const oblicuidad =
    9.2 * cos(nodo) + 0.57 * cos(2 * sol) + 0.1 * cos(2 * luna) - 0.09 * cos(2 * nodo);
  const media = 23.4392911 - t * (0.013004167 + t * (1.64e-7 - t * 5.04e-7));
  return {
    longitud: (longitud / 3600) * RAD,
    oblicuidad: (media + oblicuidad / 3600) * RAD,
  };
}

// Tiempo sidéreo aparente en Greenwich (cap. 12), en radianes.
export function sidereo(ms, nut) {
  const dias = (ms - MS_J2000) / DIA;
  const t = dias / 36525;
  const medio =
    280.46061837 + 360.98564736629 * dias + t * t * (0.000387933 - t / 38710000);
  return modulo(medio, 360) * RAD + nut.longitud * cos(nut.oblicuidad);
}

// Sol (cap. 25). Longitud y latitud en radianes; distancia en kilómetros.
function posicionSol(t, nut) {
  const media = 280.46646 + t * (36000.76983 + t * 0.0003032);
  const anomalia = (357.52911 + t * (35999.05029 - t * 0.0001537)) * RAD;
  const e = 0.016708634 - t * (0.000042037 + t * 0.0000001267);
  const centro =
    (1.914602 - t * (0.004817 + t * 0.000014)) * sin(anomalia) +
    (0.019993 - t * 0.000101) * sin(2 * anomalia) +
    0.000289 * sin(3 * anomalia);
  const radio = (1.000001018 * (1 - e * e)) / (1 + e * cos(anomalia + centro * RAD));
  return {
    longitud: modulo(media + centro - 0.00569, 360) * RAD + nut.longitud,
    latitud: 0,
    distancia: radio * KM_POR_UA,
  };
}

// Luna (cap. 47), referida al equinoccio medio de la fecha.
export function posicionMediaLuna(t) {
  const angulo = (a, b, c, d, e) =>
    modulo(a + t * (b + t * (c + t * (d + t * e))), 360) * RAD;
  const l = angulo(218.3164477, 481267.88123421, -0.0015786, 1 / 538841, -1 / 65194000);
  const d = angulo(297.8501921, 445267.1114034, -0.0018819, 1 / 545868, -1 / 113065000);
  const m = angulo(357.5291092, 35999.0502909, -0.0001536, 1 / 24490000, 0);
  const mp = angulo(134.9633964, 477198.8675055, 0.0087414, 1 / 69699, -1 / 14712000);
  const f = angulo(93.272095, 483202.0175233, -0.0036539, -1 / 3526000, 1 / 863310000);
  const a1 = (119.75 + 131.849 * t) * RAD;
  const a2 = (53.09 + 479264.29 * t) * RAD;
  const a3 = (313.45 + 481266.484 * t) * RAD;
  const e = 1 - t * (0.002516 + t * 0.0000074);
  // Los términos con M se corrigen por la excentricidad de la órbita terrestre.
  const pesos = [1, e, e * e];

  let sumaL = 0;
  let sumaR = 0;
  let sumaB = 0;
  for (const [kd, km, kmp, kf, seno, coseno] of LONGITUD_DISTANCIA) {
    const arg = kd * d + km * m + kmp * mp + kf * f;
    const peso = pesos[abs(km)];
    sumaL += seno * peso * sin(arg);
    sumaR += coseno * peso * cos(arg);
  }
  for (const [kd, km, kmp, kf, seno] of LATITUD) {
    sumaB += seno * pesos[abs(km)] * sin(kd * d + km * m + kmp * mp + kf * f);
  }
  sumaL += 3958 * sin(a1) + 1962 * sin(l - f) + 318 * sin(a2);
  sumaB +=
    -2235 * sin(l) + 382 * sin(a3) + 175 * (sin(a1 - f) + sin(a1 + f)) +
    127 * sin(l - mp) - 115 * sin(l + mp);

  return {
    longitud: l + sumaL * 1e-6 * RAD,
    latitud: sumaB * 1e-6 * RAD,
    distancia: 385000.56 + sumaR / 1000,
  };
}

function posicionLuna(t, nut) {
  const p = posicionMediaLuna(t);
  p.longitud += nut.longitud;
  return p;
}

// Altura geométrica y acimut desde el norte hacia el este, en radianes, de un
// punto con ascensión recta y declinación de la fecha; `sid` es el tiempo
// sidéreo en Greenwich. `sitio` tiene latitud y longitud en grados.
export function horizontales(sitio, ascension, senDec, cosDec, sid) {
  const horario = sid + sitio.longitud * RAD - ascension;
  const senLat = sin(sitio.latitud * RAD);
  const cosLat = cos(sitio.latitud * RAD);
  const cosH = cos(horario);
  return {
    altura: asin(max(-1, min(1, senLat * senDec + cosLat * cosDec * cosH))),
    acimut: atan2(-cosDec * sin(horario), senDec * cosLat - cosDec * cosH * senLat),
  };
}

// Altura geocéntrica, sin refracción ni paralaje, y acimut del Sol o la Luna.
function direccion(sitio, p, ms, nut) {
  const senEps = sin(nut.oblicuidad);
  const cosEps = cos(nut.oblicuidad);
  const senL = sin(p.longitud);
  const senB = sin(p.latitud);
  const cosB = cos(p.latitud);
  const ascension = atan2(senL * cosEps - (senB / cosB) * senEps, cos(p.longitud));
  const senDec = senB * cosEps + cosB * senEps * senL;
  const cosDec = sqrt(max(0, 1 - senDec * senDec));
  return horizontales(sitio, ascension, senDec, cosDec, sidereo(ms, nut));
}

// Grados bloqueados hacia un acimut en grados; entre puntos cardinales se
// interpola en línea recta.
export function bloqueo(horizonte, acimut) {
  const puntos = [horizonte.norte, horizonte.este, horizonte.sur, horizonte.oeste];
  const cuartos = modulo(acimut, 360) / 90;
  const i = Math.floor(cuartos) % 4;
  const fraccion = cuartos - Math.floor(cuartos);
  return puntos[i] * (1 - fraccion) + puntos[(i + 1) % 4] * fraccion;
}

// Refracción (Bennett) para una altura aparente en grados, ajustada para dar
// 34′ en el horizonte.
const bennett = (g) => 1 / Math.tan((g + 7.31 / (g + 4.4)) * RAD);
export const refraccion = (g) => (REFRACCION * bennett(g)) / bennett(0);

// Altura aparente en grados a partir de la geométrica en radianes. Bajo el
// horizonte se mantienen los 34′: ahí la fórmula deja de valer.
export function alturaAparente(altura) {
  let g = altura / RAD;
  for (let i = 0; i < 5; i++) g = (altura + refraccion(max(0, g))) / RAD;
  return g;
}

// Altura del borde superior de la Luna sobre el horizonte local, exacta al
// cruzar el cero. Con horizonte plano es la definición del USNO.
export function lunaSobreHorizonte(sitio, ms) {
  const t = siglosTT(ms);
  const nut = nutacion(t);
  const p = posicionLuna(t, nut);
  const { altura, acimut } = direccion(sitio, p, ms, nut);
  const grados = bloqueo(sitio.horizonte, acimut / RAD);
  const paralaje = asin(RADIO_ECUATORIAL / p.distancia);
  return (
    altura + refraccion(grados) -
    paralaje * (cos(grados * RAD) - SEMIDIAMETRO_POR_PARALAJE) - grados * RAD
  );
}

// Centro de la Luna visto desde el lugar, sin refracción, en radianes.
export function lunaTopocentrica(sitio, ms) {
  const t = siglosTT(ms);
  const nut = nutacion(t);
  const p = posicionLuna(t, nut);
  const { altura, acimut } = direccion(sitio, p, ms, nut);
  return {
    altura: atan2(sin(altura) - RADIO_ECUATORIAL / p.distancia, cos(altura)),
    acimut,
  };
}

// Altura geométrica del centro del Sol, en radianes.
export function alturaSol(sitio, ms) {
  const t = siglosTT(ms);
  const nut = nutacion(t);
  return direccion(sitio, posicionSol(t, nut), ms, nut).altura;
}

// Altura del centro del Sol sobre −18°: negativa en la noche astronómica.
const solSobreCrepusculo = (sitio, ms) => alturaSol(sitio, ms) + 18 * RAD;

// Fase (cap. 48): fracción iluminada y elongación en grados de 0 a 360.
export function fase(ms) {
  const t = siglosTT(ms);
  const nut = nutacion(t);
  const luna = posicionLuna(t, nut);
  const sol = posicionSol(t, nut);
  const diferencia = luna.longitud - sol.longitud;
  const psi = acos(max(-1, min(1, cos(luna.latitud) * cos(diferencia))));
  const i = atan2(sol.distancia * sin(psi), luna.distancia - sol.distancia * cos(psi));
  return { iluminacion: (1 + cos(i)) / 2, elongacion: modulo(diferencia, TAU) / RAD };
}

export function nombreFase({ elongacion }) {
  // La elongación avanza unos 12,2° por día: con ±6,1° cada fase principal
  // suele abarcar una sola noche.
  const cerca = (angulo) => {
    const d = modulo(elongacion - angulo, 360);
    return min(d, 360 - d) <= 6.1;
  };
  if (cerca(0)) return "Luna nueva";
  if (cerca(90)) return "Cuarto creciente";
  if (cerca(180)) return "Luna llena";
  if (cerca(270)) return "Cuarto menguante";
  if (elongacion < 90) return "Luna creciente";
  if (elongacion < 180) return "Gibosa creciente";
  if (elongacion < 270) return "Gibosa menguante";
  return "Luna menguante";
}

export const PASO = 600000;
const TOLERANCIA = 100;

function bisecar(f, a, b) {
  const positivo = f(a) >= 0;
  while (b - a > TOLERANCIA) {
    const medio = (a + b) / 2;
    if (f(medio) >= 0 === positivo) a = medio;
    else b = medio;
  }
  return (a + b) / 2;
}

// Mínimo de una función con un solo valle, por sección áurea.
function minimo(f, a, b) {
  const razon = (sqrt(5) - 1) / 2;
  let c = b - razon * (b - a);
  let d = a + razon * (b - a);
  let fc = f(c);
  let fd = f(d);
  while (b - a > TOLERANCIA) {
    if (fc < fd) {
      [b, d, fd] = [d, c, fc];
      c = b - razon * (b - a);
      fc = f(c);
    } else {
      [a, c, fc] = [c, d, fd];
      d = a + razon * (b - a);
      fd = f(d);
    }
  }
  return (a + b) / 2;
}

// Cruces de `f` por cero en [inicio, fin], en orden, y el signo inicial. Se
// muestrea cada 10 minutos; si tres muestras encierran un extremo próximo a
// cero, se busca, para no perder salidas breves de latitudes altas.
export function buscarCruces(f, inicio, fin) {
  if (fin <= inicio) return { empiezaNegativa: false, cruces: [] };
  const pasos = max(2, Math.ceil((fin - inicio) / PASO));
  const muestras = Array.from({ length: pasos + 1 }, (_, i) => {
    const t = inicio + ((fin - inicio) * i) / pasos;
    return [t, f(t)];
  });
  const puntos = [muestras[0]];
  for (let i = 1; i < pasos; i++) {
    const [previa, actual, proxima] = [muestras[i - 1], muestras[i], muestras[i + 1]];
    const signo = actual[1] >= 0 ? 1 : -1;
    const [x, y, z] = [previa[1] * signo, actual[1] * signo, proxima[1] * signo];
    if (x > 0 && z > 0 && y <= x && y < z) {
      const extremo = minimo((t) => f(t) * signo, previa[0], proxima[0]);
      const valor = f(extremo);
      if (valor * signo < 0) {
        const nuevo = [extremo, valor];
        puntos.push(...(extremo < actual[0] ? [nuevo, actual] : [actual, nuevo]));
        continue;
      }
    }
    puntos.push(actual);
  }
  puntos.push(muestras[pasos]);

  const cruces = [];
  for (let i = 1; i < puntos.length; i++) {
    const sube = puntos[i][1] >= 0;
    if (puntos[i - 1][1] >= 0 !== sube) {
      cruces.push({ ms: bisecar(f, puntos[i - 1][0], puntos[i][0]), sube });
    }
  }
  return { empiezaNegativa: muestras[0][1] < 0, cruces };
}

// Tramos en que la función es negativa, a partir de sus cruces.
export function tramosNegativos({ empiezaNegativa, cruces }, inicio, fin) {
  const tramos = [];
  let desde = empiezaNegativa ? inicio : null;
  for (const { ms, sube } of cruces) {
    if (!sube) desde = ms;
    else if (desde !== null) {
      tramos.push({ inicio: desde, fin: ms });
      desde = null;
    }
  }
  if (desde !== null) tramos.push({ inicio: desde, fin });
  return tramos;
}

export const interseccion = (a, b) =>
  a.flatMap((x) =>
    b
      .map((y) => ({ inicio: max(x.inicio, y.inicio), fin: min(x.fin, y.fin) }))
      .filter((t) => t.inicio < t.fin),
  );

export const horas = (tramos) => tramos.reduce((s, t) => s + (t.fin - t.inicio), 0) / 3600000;

export const crucesLuna = (sitio, inicio, fin) =>
  buscarCruces((t) => lunaSobreHorizonte(sitio, t), inicio, fin).cruces;

// Noche astronómica y tiempo sin Luna en una ventana de mediodía a mediodía.
// Las duraciones se restan en UTC: los cambios de hora no las alteran.
export function calcularNoche(sitio, inicio, fin) {
  const sol = buscarCruces((t) => solSobreCrepusculo(sitio, t), inicio, fin);
  const luna = buscarCruces((t) => lunaSobreHorizonte(sitio, t), inicio, fin);
  const astronomica = tramosNegativos(sol, inicio, fin);
  const sinLuna = interseccion(astronomica, tramosNegativos(luna, inicio, fin));
  const hay = astronomica.length > 0;
  const desde = hay ? astronomica[0].inicio : inicio;
  const hasta = hay ? astronomica[astronomica.length - 1].fin : fin;
  let oscuridad = "normal";
  if (!hay) oscuridad = "ninguna";
  else if (astronomica[0].inicio === inicio && astronomica[0].fin === fin) oscuridad = "continua";
  return {
    oscuridad,
    astronomica,
    sinLuna,
    horasAstronomicas: horas(astronomica),
    horasSinLuna: horas(sinLuna),
    crucesLuna: luna.cruces.filter((c) =>
      astronomica.some((t) => t.inicio <= c.ms && c.ms < t.fin),
    ),
    fase: fase((desde + hasta) / 2),
    termina: hasta,
  };
}
