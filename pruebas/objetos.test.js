// Referencias de JPL Horizons, alturas con refracción, desde Santiago. Los
// objetos fijos se pidieron como órbitas circulares de 1e4 UA ajustadas hasta
// que la posición astrométrica coincidiera con la J2000 (error < 0,3″). Las
// salidas y puestas son el paso del centro por altura aparente 0°.

import assert from "node:assert/strict";
import test from "node:test";
import { RAD, alturaAparente, bloqueo, horizontales } from "../astro.js";
import { fecha, ventanaNocturna } from "../fechas.js";
import { calcularObjeto, precesar, prepararNoche, separacion } from "../objetos.js";

const plano = (g = 0) => ({ norte: g, este: g, sur: g, oeste: g });
const SANTIAGO = { latitud: -33.45, longitud: -70.67, zona: "America/Santiago", horizonte: plano() };
const M42 = { ra: 83.82208, dec: -5.39111 };
const OMEGA = { ra: 201.697, dec: -47.4795 };
const M31 = { ra: 10.6847, dec: 41.2688 };
const NGC253 = { ra: 11.888, dec: -25.2883 };
const noche = (a, m, d, lugar = SANTIAGO) => prepararNoche(fecha(a, m - 1, d), lugar);
const cerca = (a, b, tolerancia, caso = "") =>
  assert.ok(Math.abs(a - b) <= tolerancia, `${caso}: ${a} frente a ${b}`);
const instante = (ms, iso, segundos, caso) =>
  cerca((ms - Date.parse(iso)) / 1000, 0, segundos, `${caso} ${iso}`);

// Fecha, objeto, salidas, puestas, tránsito, altura máxima.
const JPL = [
  [[2027, 1, 9], M42, ["2027-01-09T20:45:39Z"], ["2027-01-10T09:17:38Z"], "2027-01-10T03:01:39Z", 61.933],
  [[2027, 1, 9], OMEGA, ["2027-01-10T01:42:07Z"], ["2027-01-09T20:06:04Z"], "2027-01-10T10:52:08Z", 75.837],
  [[2027, 1, 9], M31, ["2027-01-09T18:28:45Z"], ["2027-01-10T01:51:17Z"], "2027-01-09T22:10:01Z", 15.189],
  [[2027, 1, 9], NGC253, ["2027-01-09T15:00:24Z", "2027-01-10T14:56:28Z"], ["2027-01-10T05:28:56Z"], "2027-01-09T22:14:40Z", 81.694],
  // Noche de 25 h por el cambio de hora.
  [[2027, 4, 3], M42, ["2027-04-03T15:15:21Z", "2027-04-04T15:11:25Z"], ["2027-04-04T03:47:21Z"], "2027-04-03T21:31:21Z", 61.935],
  [[2027, 4, 3], OMEGA, ["2027-04-03T20:11:50Z"], ["2027-04-04T14:31:58Z"], "2027-04-04T05:21:54Z", 75.83],
  [[2027, 4, 3], M31, ["2027-04-04T12:54:31Z"], ["2027-04-03T20:21:02Z"], "2027-04-03T16:39:44Z", 15.193],
  [[2027, 4, 3], NGC253, ["2027-04-04T09:26:12Z"], ["2027-04-03T23:58:39Z"], "2027-04-03T16:44:23Z", 81.692],
];

test("salida, tránsito y puesta según JPL Horizons", () => {
  for (const [dia, objeto, salidas, puestas, transito, altura] of JPL) {
    const r = calcularObjeto(objeto, noche(...dia), 30);
    const caso = `${dia} ra ${objeto.ra}`;
    assert.equal(r.estado, "normal");
    assert.equal(r.salidas.length, salidas.length, caso);
    assert.equal(r.puestas.length, puestas.length, caso);
    r.salidas.forEach((t, i) => instante(t, salidas[i], 15, caso));
    r.puestas.forEach((t, i) => instante(t, puestas[i], 15, caso));
    instante(r.maximo.ms, transito, 15, caso);
    cerca(r.maximo.altura, altura, 0.015, caso);
  }
});

test("altura y acimut según JPL Horizons", () => {
  for (const [objeto, iso, acimut, altura] of [
    [M42, "2027-01-10T01:01Z", 51.708, 50.301],
    [M42, "2027-01-10T07:42Z", 276.515, 19.434],
    [OMEGA, "2027-01-09T18:20Z", 219.899, 11.788],
    [M31, "2027-01-10T01:02Z", 329.026, 5.438],
    [NGC253, "2027-01-10T01:02Z", 271.575, 52.761],
  ]) {
    const n = noche(2027, 1, 9);
    const p = precesar(objeto.ra, objeto.dec, Date.parse(iso));
    const sid = n.sidereoInicial + ((Date.parse(iso) - n.inicio) / 86400000) * 360.98564736629 * RAD;
    const h = horizontales(SANTIAGO, p.ra * RAD, Math.sin(p.dec * RAD), Math.cos(p.dec * RAD), sid);
    cerca(alturaAparente(h.altura), altura, 0.02, iso);
    cerca((h.acimut / RAD + 360) % 360, acimut, 0.03, iso);
  }
});

test("Sol, Luna y separación según JPL Horizons y el USNO", () => {
  const n = noche(2027, 1, 16);
  const i = n.tiempos.indexOf(Date.parse("2027-01-16T21:00Z"));
  cerca(n.sol[i], 34.3101, 0.01);
  cerca(n.luna[i], 26.802, 0.015);
  // USNO: puesta 23:56 y salida 09:44, al minuto.
  const { crepusculo } = noche(2027, 1, 9);
  instante(crepusculo.puesta, "2027-01-09T23:56Z", 45, "puesta del Sol");
  instante(crepusculo.salida, "2027-01-10T09:44Z", 45, "salida del Sol");
  // M42 culmina a las 02:34: posiciones aparentes topocéntricas de ambos.
  const r = calcularObjeto(M42, n, 30);
  instante(r.maximoNoche.ms, "2027-01-17T02:34:08Z", 20, "tránsito");
  cerca(r.separacionLuna, separacion(37.62708, 21.19617, 84.1592, -5.37715), 0.02);
});

test("precesión, ejemplo 21.b de Meeus", () => {
  // Theta Persei, con el movimiento propio ya aplicado.
  const p = precesar(41.054063, 49.22775, Date.UTC(2028, 10, 13, 0, 0) + 0.19 * 86400000 - 69200);
  cerca(p.ra, 41.547214, 2e-6);
  cerca(p.dec, 49.348483, 2e-6);
});

test("separación angular", () => {
  cerca(separacion(359.9, 0, 0.1, 0), 0.2, 1e-12);
  cerca(separacion(0, 90, 123, -90), 180, 1e-12);
  // Arturo y Espiga, ejemplo 17.a de Meeus.
  cerca(separacion(213.9154, 19.1825, 201.2983, -11.1614), 32.793, 1e-4);
});

test("objetos que nunca salen o nunca se ponen", () => {
  const n = noche(2027, 1, 9);
  const polar = calcularObjeto({ ra: 37.95, dec: 89.26 }, n, 30);
  assert.equal(polar.estado, "nunca");
  assert.equal(polar.horasUtiles, 0);
  assert.deepEqual([polar.salidas, polar.puestas], [[], []]);
  const tucan = { ra: 6.02, dec: -72.08 };
  assert.equal(calcularObjeto(tucan, n, 30).estado, "siempre");
  // Con el sur bloqueado a 20° pasa a ocultarse.
  const bloqueado = noche(2027, 1, 9, { ...SANTIAGO, horizonte: plano(20) });
  assert.equal(calcularObjeto(tucan, bloqueado, 30).estado, "normal");
});

test("máximo de la noche y ventana sin culminación", () => {
  const n = noche(2027, 1, 9);
  const [oscuro] = n.noche.astronomica;
  const andromeda = calcularObjeto(M31, n, 30);
  assert.equal(andromeda.maximoNoche.ms, oscuro.inicio);
  assert.ok(andromeda.maximo.altura > andromeda.maximoNoche.altura);
  assert.equal(calcularObjeto(OMEGA, n, 30).maximoNoche.ms, oscuro.fin);
  const orion = calcularObjeto(M42, n, 30);
  assert.deepEqual(orion.maximoNoche, orion.maximo);
  assert.equal(orion.alturas.length, n.tiempos.length);
  assert.ok(Math.max(...orion.alturas) <= orion.maximo.altura + 1e-9);

  // Con 23 h, lo que culmina justo antes no vuelve a hacerlo dentro.
  const corta = noche(2027, 9, 4);
  assert.equal(corta.tiempos.length, 23 * 6 + 1);
  const ra = corta.sidereoInicial / RAD + SANTIAGO.longitud - 5;
  const r = calcularObjeto({ ra: (ra + 360) % 360, dec: -30 }, corta, 30);
  assert.ok([corta.inicio, corta.fin].includes(r.maximo.ms));
  cerca(r.maximo.altura, Math.max(...r.alturas), 1e-9);

  const tromso = { latitud: 69.65, longitud: 18.96, zona: "Europe/Oslo", horizonte: plano() };
  const verano = noche(2027, 6, 21, tromso);
  assert.deepEqual(verano.crepusculo, { puesta: null, salida: null });
  assert.equal(calcularObjeto(M31, verano, 30).maximoNoche, null);
});

test("cruces y horas útiles contra fuerza bruta", () => {
  const horizonte = { norte: 10, este: 25, sur: 5, oeste: 15 };
  const paso = 30000;
  for (const [latitud, dia] of [[-33.45, [2027, 1, 16]], [-33.45, [2027, 4, 3]], [-33.45, [2027, 9, 4]], [55, [2027, 3, 9]]]) {
    const n = noche(...dia, { ...SANTIAGO, latitud, horizonte });
    for (let k = 0; k < 60; k++) {
      const objeto = { ra: (k * 137.5) % 360, dec: -88 + 3 * k };
      const { ra, dec } = precesar(objeto.ra, objeto.dec, (n.inicio + n.fin) / 2);
      let [util, cambios, previo] = [0, 0, null];
      for (let t = n.inicio; t <= n.fin; t += paso) {
        const sid = n.sidereoInicial + ((t - n.inicio) / 86400000) * 360.98564736629 * RAD;
        const h = horizontales(n.lugar, ra * RAD, Math.sin(dec * RAD), Math.cos(dec * RAD), sid);
        const altura = alturaAparente(h.altura);
        const visible = altura >= bloqueo(horizonte, h.acimut / RAD);
        if (previo !== null && previo !== visible) cambios++;
        previo = visible;
        const oscuro = n.noche.sinLuna.some((x) => x.inicio <= t && t < x.fin);
        if (visible && altura >= 30 && oscuro) util += paso;
      }
      const r = calcularObjeto(objeto, n, 30);
      const caso = `${latitud} ${dia} dec ${objeto.dec}`;
      assert.equal(r.salidas.length + r.puestas.length, cambios, caso);
      cerca(r.horasUtiles * 3600, util / 1000, 65, caso);
    }
  }
});

test("culminación más breve que el paso de muestreo", () => {
  // El objeto asoma unos minutos al pasar por el meridiano norte.
  const n = noche(2027, 1, 9, { ...SANTIAGO, horizonte: plano(5) });
  const objeto = (culmina) => ({ ra: 60, dec: 90 - 33.45 - culmina });
  const { altura } = calcularObjeto(objeto(5), n, 30).maximo;
  const breve = calcularObjeto(objeto(5 + (5 - altura) + 0.003), n, 30);
  assert.equal(breve.salidas.length, 1);
  assert.equal(breve.puestas.length, 1);
  assert.ok(breve.puestas[0] - breve.salidas[0] < 600000);
});

test("ventana del cambio de hora", () => {
  const n = noche(2027, 4, 3);
  assert.deepEqual([n.inicio, n.fin], ventanaNocturna(n.fecha, SANTIAGO.zona));
  assert.equal(n.tiempos.length, 25 * 6 + 1);
  assert.equal(n.tiempos.at(-1), n.fin);
});
