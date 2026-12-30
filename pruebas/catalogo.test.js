// Comprobaciones de catalogo.js: identificadores, rangos y cobertura de Messier y Caldwell.

import { readdirSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CATALOGO, CONSTELACIONES, TIPOS } from "../catalogo.js";

const designaciones = new Set(CATALOGO.flatMap((o) => [o.id, ...o.otros]));
const buscar = (id) => CATALOGO.find((o) => o.id === id);


test("la cantidad de objetos está entre 400 y 770", () => {
  assert.ok(CATALOGO.length >= 400 && CATALOGO.length <= 770, `hay ${CATALOGO.length}`);
});

test("los identificadores no se repiten ni figuran como alias de otro objeto", () => {
  const ids = new Set(CATALOGO.map((o) => o.id));
  assert.equal(ids.size, CATALOGO.length);
  for (const o of CATALOGO) {
    for (const otro of o.otros) assert.ok(!ids.has(otro), `${otro} está en ${o.id} y aparte`);
  }
});

test("los campos existen y están en rango", () => {
  const claves = "id,nombre,otros,tipo,con,ra,dec,mayor,menor,angulo,mag";
  const nuloO = (v, prueba) => v === null || (Number.isFinite(v) && prueba(v));
  for (const o of CATALOGO) {
    assert.equal(Object.keys(o).join(), claves, o.id);
    assert.ok(o.nombre === null || (typeof o.nombre === "string" && o.nombre), o.id);
    assert.ok(Array.isArray(o.otros) && o.otros.every((x) => typeof x === "string" && x), o.id);
    assert.ok(o.ra >= 0 && o.ra < 360 && Math.abs(o.dec) <= 90, o.id);
    assert.ok(o.mayor > 0 && o.mayor <= 1200, o.id);
    assert.ok(nuloO(o.menor, (v) => v > 0 && v <= o.mayor), o.id);
    assert.ok(nuloO(o.angulo, (v) => v >= 0 && v < 180), o.id);
    assert.ok(nuloO(o.mag, (v) => v > -2 && v < 20), o.id);
  }
});

test("los tipos y las constelaciones son válidos", () => {
  assert.equal(Object.keys(TIPOS).length, 10);
  assert.equal(Object.keys(CONSTELACIONES).length, 88);
  for (const o of CATALOGO) {
    assert.ok(Object.hasOwn(TIPOS, o.tipo), `${o.id}: ${o.tipo}`);
    assert.ok(Object.hasOwn(CONSTELACIONES, o.con), `${o.id}: ${o.con}`);
  }
  for (const t of Object.keys(TIPOS)) assert.ok(CATALOGO.some((o) => o.tipo === t), t);
});

test("están todos los Messier, salvo los excluidos", () => {
  for (let n = 1; n <= 110; n++) {
    assert.ok(buscar(`M ${n}`), `M ${n}`);
  }
  assert.ok(buscar("M 102").otros.includes("NGC 5866"));
});

test("están los 109 Caldwell", () => {
  for (let n = 1; n <= 109; n++) assert.ok(designaciones.has(`C ${n}`), `C ${n}`);
});

test("las coordenadas conocidas coinciden a 0,3°", () => {
  const conocidas = {
    "M 42": [83.82, -5.39], "M 31": [10.68, 41.27], "M 45": [56.75, 24.12],
    "NGC 5139": [201.7, -47.48], "NGC 7000": [314.75, 44.33], "B 33": [85.25, -2.46],
    "NGC 3372": [161.26, -59.87], "Sh2-240": [84.75, 27.83],
  };
  for (const [id, [ra, dec]] of Object.entries(conocidas)) {
    const o = buscar(id);
    const separacion = Math.hypot((o.ra - ra) * Math.cos((dec * Math.PI) / 180), o.dec - dec);
    assert.ok(separacion < 0.3, `${id}: ${separacion.toFixed(2)}°`);
  }
});

test("los objetos fusionados aparecen una sola vez", () => {
  const veces = (d) => CATALOGO.filter((o) => o.id === d || o.otros.includes(d)).length;
  for (const d of ["NGC 2237", "NGC 2238", "NGC 2239", "NGC 2244", "NGC 6992", "NGC 6995", "NGC 884", "NGC 4039"]) {
    assert.equal(veces(d), 1, d);
  }
});

test("los globulares llevan la magnitud de Harris y no falta ninguno brillante", () => {
  const harris = {
    "NGC 2808": 6.2, "NGC 6388": 6.72, "NGC 6723": 7.01, "NGC 6441": 7.15, "NGC 6362": 7.73,
    "NGC 6544": 7.77, "M 15": 6.2, "M 14": 7.59, "M 10": 6.6, "NGC 4372": 7.24, "NGC 5139": 3.68,
  };
  for (const [id, mag] of Object.entries(harris)) {
    const o = buscar(id);
    assert.ok(o && o.tipo === "globular", id);
    assert.ok(Math.abs(o.mag - mag) <= 0.06, `${id}: ${o.mag}`);
  }
  assert.equal(buscar("NGC 6235"), undefined);
  assert.ok(buscar("Pal 11").otros.includes("Palomar 11"));
});

test("están los objetos conocidos que OpenNGC trae con datos vacíos o erróneos", () => {
  for (const d of [
    "NGC 2451", "IC 2631", "CG 4", "NGC 7582", "NGC 4438", "NGC 4762", "IC 2574", "IC 10", "Leo I",
    "NGC 2071", "NGC 6939",
  ]) assert.ok(buscar(d), d);
  assert.equal(buscar("NGC 2451").mag, 2.8);
  assert.equal(buscar("NGC 253").mag, 7.9);
});

test("los tipos y constelaciones corregidos se mantienen", () => {
  assert.equal(designaciones.has("NGC 6813"), false);
  for (const id of ["NGC 2071", "M 78", "IC 446", "IC 2631"]) assert.equal(buscar(id).tipo, "reflexion", id);
  assert.equal(buscar("NGC 6334").tipo, "emision");
  assert.equal(buscar("NGC 6946").con, "Cep");
  assert.equal(buscar("IC 2177").con, "CMa");
});

test("los objetos alargados más conocidos tienen ángulo de posición", () => {
  const angulos = {
    "NGC 1499": 121, "M 8": 90, "IC 2118": 30, "NGC 6960": 161, "NGC 6992": 157, "IC 434": 165,
    "NGC 6334": 134, "NGC 2264": 170, "M 31": 35, "M 108": 79, "NGC 4535": 0, "B 72": 99,
  };
  for (const [id, a] of Object.entries(angulos)) {
    const error = Math.abs(buscar(id).angulo - a) % 180;
    assert.ok(buscar(id).angulo !== null && Math.min(error, 180 - error) <= 10, `${id}: ${buscar(id).angulo}`);
  }
});

test("las dimensiones corregidas son las de la fuente o las medidas", () => {
  const cerca = (v, w) => Math.abs(v - w) <= 0.12 * w;
  const tamanos = {
    "NGC 4244": [16.6, 1.9], "ESO 351-30": [39.8, 30.9], "ESO 356-4": [17, 12.6], "B 72": [33, 17],
    "NGC 4762": [8.7, 1.7], "M 104": [8.7, 3.5],
  };
  for (const [id, [mayor, menor]] of Object.entries(tamanos)) {
    const o = buscar(id);
    assert.ok(cerca(o.mayor, mayor) && cerca(o.menor, menor), `${id}: ${o.mayor} x ${o.menor}`);
  }
});

test("la cabecera indica autoría, cambios y licencia", () => {
  const cabecera = readFileSync(new URL("../catalogo.js", import.meta.url), "utf8").split("export")[0];
  assert.match(cabecera, /https:\/\/creativecommons\.org\/licenses\/by-sa\/4\.0\//);
  assert.match(cabecera, /Mattia Verga/);
  assert.match(cabecera, /modificados/);
});

test("cada objeto tiene su miniatura", () => {
  const hay = readdirSync(new URL("../miniaturas/", import.meta.url)).sort();
  const debe = CATALOGO.map((o) => `${o.id.toLowerCase().replace(/[^a-z0-9]/g, "")}.webp`).sort();
  assert.deepEqual(hay, debe, "Falta ejecutar: python3 herramientas/miniaturas.py");
});
