// Comparación con valores publicados por el USNO y JPL Horizons.
// Se ejecuta con: npm test

import assert from "node:assert/strict";
import test from "node:test";
import { bloqueo, crucesLuna, fase, posicionMediaLuna } from "../astro.js";
import { inicial, normalizar } from "../config.js";
import * as F from "../fechas.js";
import { calcularDia, calcularMes, calcularSabados, pendientes } from "../planificador.js";

const CRITERIOS = inicial().criterios;
const plano = (g = 0) => ({ norte: g, este: g, sur: g, oeste: g });
const SANTIAGO = { latitud: -33.45, longitud: -70.67, zona: "America/Santiago", horizonte: plano() };
const dia = (a, m, d, lugar = SANTIAGO) => calcularDia(F.fecha(a, m - 1, d), lugar, CRITERIOS);

function cerca(calculados, esperados, segundos, caso) {
  assert.equal(calculados.length, esperados.length, caso);
  calculados.forEach((c, i) => {
    const error = (c - Date.parse(esperados[i])) / 1000;
    assert.ok(Math.abs(error) <= segundos, `${caso}: ${error.toFixed(1)} s`);
  });
}

test("posición de la Luna, ejemplo 47.a de Meeus", () => {
  const p = posicionMediaLuna((2448724.5 - 2451545) / 36525);
  assert.ok(Math.abs((p.longitud * 180) / Math.PI - 133.162655) < 1e-5);
  assert.ok(Math.abs((p.latitud * 180) / Math.PI + 3.229126) < 1e-5);
  assert.ok(Math.abs(p.distancia - 368409.7) < 0.1);
  // JPL Horizons: 67,85466 % en el mismo instante.
  const k = fase(Date.UTC(1992, 3, 12) - 69200).iluminacion;
  assert.ok(Math.abs(k - 0.6785466) < 2e-4);
});

test("salidas y puestas del USNO en Santiago, horizonte plano", () => {
  const casos = [
    [2026, 12, 28, ["2026-12-28T03:00Z"], ["2026-12-28T14:39Z"]],
    [2027, 1, 9, ["2027-01-09T11:09Z"], ["2027-01-10T01:17Z"]],
    [2027, 1, 13, ["2027-01-13T14:59Z"], []],
    [2027, 1, 16, ["2027-01-16T18:05Z"], ["2027-01-16T04:00Z"]],
    [2027, 1, 28, [], ["2027-01-28T16:38Z"]],
    [2027, 4, 3, ["2027-04-03T07:37Z"], ["2027-04-03T20:46Z"]],
    [2027, 6, 5, ["2027-06-05T12:43Z"], ["2027-06-05T22:29Z"]],
    [2027, 9, 4, ["2027-09-04T12:58Z"], ["2027-09-05T03:09Z"]],
  ];
  for (const [a, m, d, salidas, puestas] of casos) {
    const x = dia(a, m, d);
    cerca(x.salidas, salidas, 60, `salida ${a}-${m}-${d}`);
    cerca(x.puestas, puestas, 60, `puesta ${a}-${m}-${d}`);
  }
  assert.equal(dia(2027, 9, 5).puestas.length, 0);
  assert.equal(F.hora(dia(2026, 12, 28).salidas[0], SANTIAGO.zona), "00:00");
  assert.equal(dia(2026, 12, 27).salidas.length, 0);
});

test("horizonte bloqueado según JPL Horizons", () => {
  const casos = [
    [plano(5), "2027-01-09T11:38:11.9Z", "2027-01-10T00:49:00.5Z"],
    [{ norte: 10, este: 20, sur: 0, oeste: 4 }, "2027-01-09T12:42:26Z", "2027-01-10T00:58:46.7Z"],
  ];
  for (const [horizonte, salida, puesta] of casos) {
    const cruces = crucesLuna(
      { ...SANTIAGO, horizonte }, Date.parse("2027-01-09T10:00Z"), Date.parse("2027-01-10T02:00Z"),
    );
    cerca(cruces.map((c) => c.ms), [salida, puesta], 20, JSON.stringify(horizonte));
  }
  const h = { norte: 10, este: 20, sur: 0, oeste: 4 };
  assert.deepEqual([0, 45, 90, 180, 270, 315, 360, -90].map((a) => bloqueo(h, a)), [10, 15, 20, 0, 4, 7, 10, 4]);
});

test("duración de la noche y del tiempo sin Luna, horizonte plano", () => {
  for (const [a, m, d, noche, sinLuna] of [
    [2026, 12, 28, 373, 112], [2027, 1, 9, 386, 386], [2027, 1, 16, 398, 216],
    [2027, 4, 3, 577, 517], [2027, 6, 5, 662, 662], [2027, 9, 4, 584, 384],
  ]) {
    const n = dia(a, m, d).noche;
    assert.ok(Math.abs(n.horasAstronomicas * 60 - noche) <= 2, `${a}-${m}-${d}`);
    assert.ok(Math.abs(n.horasSinLuna * 60 - sinLuna) <= 2, `${a}-${m}-${d}`);
  }
});

test("sábados favorables", () => {
  const hoy = F.fecha(2026, 11, 28);
  const dias = calcularSabados(hoy, SANTIAGO, CRITERIOS);
  assert.equal(dias.length, 52);
  const aptos = dias
    .filter((d) => d.veredicto.apta && d.fecha <= F.fecha(2027, 5, 26))
    .map((d) => `${F.partes(d.fecha).dia}/${F.partes(d.fecha).mes + 1}`);
  assert.deepEqual(aptos, ["2/1", "9/1", "6/2", "6/3", "3/4", "10/4", "1/5", "8/5", "5/6"]);

  const primera = (iso) => {
    const ahora = Date.parse(iso);
    const lista = calcularSabados(F.fechaLocal(ahora, SANTIAGO.zona), SANTIAGO, CRITERIOS);
    return F.partes(pendientes(lista, ahora)[0].fecha).dia;
  };
  assert.equal(primera("2027-01-10T05:00Z"), 9); // domingo 02:00
  assert.equal(primera("2027-01-10T09:00Z"), 16); // domingo 06:00
});

test("cambios de hora en Chile", () => {
  const z = SANTIAGO.zona;
  const largo = ([a, b]) => (b - a) / 3600000;
  assert.equal(largo(F.ventanaNocturna(F.fecha(2027, 3, 3), z)), 25);
  assert.equal(largo(F.ventanaNocturna(F.fecha(2027, 8, 4), z)), 23);
  assert.equal(F.hora(F.diaCivil(F.fecha(2027, 8, 5), z)[0], z), "01:00");
  assert.equal(F.horaPrecisa(Date.parse("2027-04-04T02:30Z"), z), "23:30 (-03)");
  assert.equal(F.horaPrecisa(Date.parse("2027-04-04T03:30Z"), z), "23:30 (-04)");
  assert.equal(F.horaPrecisa(Date.parse("2027-04-04T05:30Z"), z), "01:30");
});

test("latitud alta y polos", () => {
  const tromso = { latitud: 69.65, longitud: 18.96, zona: "Europe/Oslo", horizonte: plano() };
  const verano = dia(2027, 6, 21, tromso);
  assert.equal(verano.noche.oscuridad, "ninguna");
  assert.equal(verano.veredicto.apta, false);
  assert.equal(dia(2027, 12, 13, tromso).noche.horasSinLuna, 0);
  const polo = { latitud: -90, longitud: 0, zona: "UTC", horizonte: plano(5) };
  assert.equal(calcularMes(F.fecha(2027, 5, 1), polo, CRITERIOS).length, 30);
});

test("textos y números", () => {
  assert.equal(F.duracion(1.9999), "2 h 00 min");
  assert.equal(F.decimal(-33.45, 6), "-33,45");
  assert.equal(F.leerDecimal(" -33,45 "), -33.45);
  assert.equal(F.leerDecimal("1e5"), null);
  assert.equal(F.leerDecimal(""), null);
  assert.equal(F.tituloNoche(F.fecha(2027, 6, 31)), "Noche del sáb 31 de julio al dom 1 de agosto");
  assert.deepEqual(F.partes(F.sumarMeses(F.fecha(2027, 7, 31), 6)), { anio: 2028, mes: 1, dia: 29 });
});

test("configuración guardada", () => {
  const nombres = (c) => c.lugares.map((l) => l.nombre);
  assert.deepEqual(nombres(inicial()), ["Santiago", "Minillas", "Alicahue"]);
  assert.deepEqual(normalizar(null), inicial());
  assert.deepEqual(normalizar(inicial()), inicial());
  const rota = inicial();
  rota.lugares[0].latitud = "x";
  rota.lugares[1].horizonte.norte = 500;
  rota.lugares[2].zona = "Chile/Marte";
  rota.criterios.horasMinimas = NaN;
  const c = normalizar(rota);
  assert.deepEqual(nombres(c), ["Minillas"]);
  assert.equal(c.lugares[0].horizonte.norte, 5);
  assert.equal(c.criterios.horasMinimas, 4);
  assert.equal(c.lugarActivo, 2);
  assert.equal(normalizar({ ...inicial(), tema: "claro" }).tema, "claro");
  assert.equal(normalizar({ ...inicial(), tema: "azul" }).tema, "oscuro");
  assert.equal(normalizar({ ...inicial(), tema: null }).tema, "oscuro");
});
