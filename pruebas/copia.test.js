import assert from "node:assert/strict";
import test from "node:test";
import { copia } from "./copia.js";

test("la copia sin conexión corresponde a los archivos publicados", () => {
  const { actual, correcta } = copia();
  assert.equal(actual, correcta, "Falta ejecutar: npm run version");
});
