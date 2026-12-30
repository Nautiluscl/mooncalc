import assert from "node:assert/strict";
import test from "node:test";
import * as O from "../optica.js";
import { separacion } from "../objetos.js";

const cerca = (a, b, tolerancia, caso = "") =>
  assert.ok(Math.abs(a - b) <= tolerancia, `${caso}: ${a} frente a ${b}`);

test("campo, escala y focal", () => {
  const camara = { ancho: 19.28, alto: 12.95, pixel: 4.63 };
  const telescopio = { apertura: 86, focal: 430 };
  assert.equal(O.focalEfectiva(telescopio, 1), 430);
  assert.equal(O.focalEfectiva(telescopio, 0.8), 344);
  assert.equal(O.relacionFocal(telescopio, 0.8), 4);
  cerca(O.campo(camara, 430).ancho, 2.57, 0.005);
  cerca(O.campo(camara, 430).alto, 1.73, 0.005);
  cerca(O.escala(camara, 430), 2.22, 0.005);
  cerca(O.campo(camara, 344).ancho, 3.21, 0.005);
  cerca(O.campo(camara, 344).alto, 2.16, 0.005);
});

test("proyección, ida y vuelta", () => {
  for (const [ra0, dec0] of [[83.8, -5.4], [359.9, 41], [0.1, -89.8], [120, 90], [30, -90]]) {
    for (const [x, y] of [[0, 0], [1.5, 0], [0, -2], [-3, 4], [20, 30]]) {
      const c = O.desproyectar(ra0, dec0, x, y);
      const p = O.proyectar(ra0, dec0, c.ra, c.dec);
      cerca(p.x, x, 1e-9);
      cerca(p.y, y, 1e-9);
      const angulo = (Math.atan((Math.hypot(x, y) * Math.PI) / 180) * 180) / Math.PI;
      cerca(separacion(ra0, dec0, c.ra, c.dec), angulo, 1e-9);
    }
  }
  assert.ok(O.proyectar(359.9, 0, 0.1, 0).x > 0, "el este queda en +x");
  assert.ok(O.proyectar(10, 0, 10, 1).y > 0, "el norte queda en +y");
  assert.equal(O.proyectar(0, 0, 90, 0), null);
  assert.equal(O.proyectar(0, 0, 180, 0), null);
});

test("homografía entre planos tangentes", () => {
  const aplicar = (m, x, y) =>
    [0, 3, 6].map((i) => m[i] * x + m[i + 1] * y + m[i + 2]);
  for (const [vista, imagen] of [
    [[83.8, -5.4], [85, -4]], [[359.5, 10], [1.2, 11]], [[0.5, -30], [358, -31]],
    [[40, 89.5], [220, 89]], [[0, -90], [130, -88]], [[10, 20], [10, 20]],
  ]) {
    const m = O.homografia(...vista, ...imagen);
    for (const [x, y] of [[0, 0], [2, -1.5], [-3, 3]]) {
      const c = O.desproyectar(...imagen, x, y);
      const p = O.proyectar(...vista, c.ra, c.dec);
      const [u, v, w] = aplicar(m, x, y);
      assert.ok(w > 0);
      cerca(u / w, p.x, 1e-9, `${vista} ${imagen}`);
      cerca(v / w, p.y, 1e-9, `${vista} ${imagen}`);
    }
  }
  assert.ok(aplicar(O.homografia(0, 0, 180, 0), 0, 0)[2] <= 0);
});

test("giro del norte local", () => {
  cerca(O.giroNorte(50, -30, 50, -30), 0, 1e-12);
  cerca(O.giroNorte(50, -30, 50, 10), 0, 1e-12);
  const e = 1e-5;
  for (const [ra0, dec0, ra, dec] of [
    [83, -5, 90, -10], [359, 60, 5, 62], [359, -60, 5, -62], [0, 90, 40, 88], [0, -90, 40, -88],
  ]) {
    const a = O.proyectar(ra0, dec0, ra, dec - e);
    const b = O.proyectar(ra0, dec0, ra, dec + e);
    const numerico = (Math.atan2(b.x - a.x, b.y - a.y) * 180) / Math.PI;
    cerca(O.giroNorte(ra0, dec0, ra, dec), numerico, 1e-4, `${ra0} ${dec0}`);
  }
  // Al este del centro, en el hemisferio norte, el norte se inclina al oeste.
  assert.ok(O.giroNorte(0, 60, 5, 60) < 0);
  assert.ok(O.giroNorte(0, -60, 5, -60) > 0);
});
