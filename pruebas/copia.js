// Calcula el nombre de la copia sin conexión a partir del contenido de los
// archivos. Con `npm run version` lo escribe en sw.js.

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ruta = (archivo) => new URL(`../${archivo}`, import.meta.url);
const NOMBRE = /const COPIA = "([^"]*)"/;

export function copia() {
  const sw = readFileSync(ruta("sw.js"), "utf8");
  const lista = sw.match(/const ARCHIVOS = \[([^\]]*)\]/)[1];
  const suma = createHash("sha256");
  for (const [, archivo] of lista.matchAll(/"([^"]+)"/g)) {
    suma.update(readFileSync(ruta(archivo === "./" ? "index.html" : archivo)));
  }
  return { actual: sw.match(NOMBRE)[1], correcta: `mooncalc-${suma.digest("hex").slice(0, 10)}`, sw };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { correcta, sw } = copia();
  writeFileSync(ruta("sw.js"), sw.replace(NOMBRE, `const COPIA = "${correcta}"`));
  console.log(correcta);
}
