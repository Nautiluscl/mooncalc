import assert from "node:assert/strict";
import test from "node:test";
import { agregarPerfil, borrarPerfil, equipoActivo, inicial, normalizar } from "../config.js";

test("una configuración anterior al buscador conserva sus lugares y recibe el equipo inicial", () => {
  const { equipo, alturaMinima, ...anterior } = inicial();
  anterior.lugares = [{ ...anterior.lugares[1], nombre: "Mi cerro" }];
  anterior.lugarActivo = 2;
  const c = normalizar(anterior);
  assert.equal(c.lugares[0].nombre, "Mi cerro");
  assert.deepEqual(c.equipo, equipo);
  assert.equal(c.alturaMinima, alturaMinima);
});

test("se descartan los perfiles inválidos", () => {
  const c = inicial();
  c.equipo.telescopios.push({ id: 2, nombre: "Roto", apertura: 80, focal: 0 });
  c.equipo.camaras = [{ id: 1, nombre: "Sin medidas" }];
  c.equipo.reductores = [];
  c.equipo.activos = { telescopios: 2, reductores: 1, camaras: 9 };
  const { equipo } = normalizar(JSON.parse(JSON.stringify(c)));
  assert.equal(equipo.telescopios.length, 1);
  assert.equal(equipo.camaras.length, 5);
  assert.deepEqual(equipo.reductores, []);
  assert.deepEqual(equipo.activos, { telescopios: 1, reductores: 0, camaras: 1 });
});

test("agregar y borrar perfiles", () => {
  const c = inicial();
  const id = agregarPerfil(c, "telescopios");
  c.equipo.activos.telescopios = id;
  assert.equal(equipoActivo(c).telescopio.id, id);
  borrarPerfil(c, "telescopios", id);
  borrarPerfil(c, "telescopios", 1);
  assert.equal(equipoActivo(c).telescopio.id, 1);
  borrarPerfil(c, "reductores", 1);
  assert.equal(equipoActivo(c).reductor.factor, 1);
  assert.equal(agregarPerfil(c, "reductores"), 1);
});
