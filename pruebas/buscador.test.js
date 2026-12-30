import assert from "node:assert/strict";
import test from "node:test";
import { buscar } from "../buscador.js";
import { CATALOGO } from "../catalogo.js";
import { ajuste, textoAR, textoDec } from "../encuadre.js";

const ids = (texto) => buscar(texto).map((o) => o.id);

test("búsqueda por designación", () => {
  for (const [texto, id] of [
    ["m4", "M 4"], ["M 31", "M 31"], ["messier 42", "M 42"], ["ngc1976", "M 42"], ["Caldwell 80", "NGC 5139"],
    ["sharpless 249", "Sh2-249"], ["sharpless 240", "Sh2-240"], ["sharpless 2-240", "Sh2-240"],
    ["sharpless 2 240", "Sh2-240"], ["sharpless 27", "Sh2-27"], ["sh2-240", "Sh2-240"],
  ]) assert.deepEqual(ids(texto), [id], texto);
  assert.deepEqual(ids("m 40"), ["M 40"]);
  assert.deepEqual(ids("m 111"), []);
  assert.deepEqual(ids("m111"), []);
  assert.ok(ids("ngc 70").includes("NGC 7000"));
  assert.ok(!ids("ngc 70").includes("M 11"));
});

test("búsqueda por palabras", () => {
  assert.ok(ids("orion").includes("M 42"));
  assert.ok(ids("nebulosa orión").includes("M 42"));
  assert.equal(buscar("  "), CATALOGO);
  assert.deepEqual(buscar("!!!"), []);
});

test("ajuste al sensor", () => {
  const campo = { ancho: 3, alto: 2 };
  const objeto = (mayor, menor, angulo) => ({ mayor, menor, angulo });
  assert.equal(ajuste(objeto(100, 50, 0), campo, 0), "Cabe con cualquier giro");
  assert.equal(ajuste(objeto(170, 60, 90), campo, 0), "Cabe con este giro");
  assert.equal(ajuste(objeto(170, 60, 0), campo, 90), "Cabe con este giro");
  assert.match(ajuste(objeto(170, 60, 0), campo, 0), /mosaico de 1 × 2/);
  assert.match(ajuste(objeto(170, 60, null), campo, 0), /^Puede caber/);
  assert.match(ajuste(objeto(300, 200, null), campo, 0), /hasta 2 × 3/);
});

test("coordenadas en texto", () => {
  assert.equal(textoAR(359.999), "00h 00m 00s");
  assert.equal(textoAR(83.8187), "05h 35m 16s");
  assert.equal(textoDec(-0.5), "−00° 30′ 00″");
});
