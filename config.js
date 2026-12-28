// Configuración guardada en el navegador.

import { zonaValida } from "./fechas.js";

const CLAVE = "mooncalc";
export const BLOQUEO_MAXIMO = 80;

export const horizonte = (g) => ({ norte: g, este: g, sur: g, oeste: g });
const lugar = (id, nombre, latitud, longitud) => ({
  id, nombre, latitud, longitud, zona: "America/Santiago", horizonte: horizonte(5),
});

export const inicial = () => ({
  version: 1,
  // "claro", "oscuro" o null, que sigue al sistema.
  tema: null,
  lugarActivo: 1,
  criterios: {
    usarHoras: true,
    horasMinimas: 4,
    usarIluminacion: true,
    iluminacionMaxima: 25,
    combinacion: "ambos",
  },
  lugares: [
    lugar(1, "Santiago", -33.45, -70.67),
    lugar(2, "Minillas", -32.516966, -70.697628),
    lugar(3, "Alicahue", -32.333378, -70.742621),
  ],
});

const enRango = (v, a, b) => typeof v === "number" && v >= a && v <= b;

function lugarValido(l) {
  return (
    l && Number.isInteger(l.id) && typeof l.nombre === "string" &&
    enRango(l.latitud, -90, 90) && enRango(l.longitud, -180, 180) &&
    typeof l.zona === "string" && zonaValida(l.zona)
  );
}

// Descarta lo que no sirva de una configuración guardada.
export function normalizar(dato) {
  const base = inicial();
  if (!dato || typeof dato !== "object") return base;
  const ids = new Set();
  const lugares = (Array.isArray(dato.lugares) ? dato.lugares : [])
    .filter((l) => lugarValido(l) && !ids.has(l.id) && ids.add(l.id))
    .map((l) => {
      const h = horizonte(5);
      for (const punto of Object.keys(h)) {
        if (enRango(l.horizonte?.[punto], 0, BLOQUEO_MAXIMO)) h[punto] = l.horizonte[punto];
      }
      const { id, nombre, latitud, longitud, zona } = l;
      return { id, nombre, latitud, longitud, zona, horizonte: h };
    });
  const c = { ...base.criterios };
  const d = dato.criterios ?? {};
  if (typeof d.usarHoras === "boolean") c.usarHoras = d.usarHoras;
  if (typeof d.usarIluminacion === "boolean") c.usarIluminacion = d.usarIluminacion;
  if (enRango(d.horasMinimas, 0, 24)) c.horasMinimas = d.horasMinimas;
  if (enRango(d.iluminacionMaxima, 0, 100)) c.iluminacionMaxima = d.iluminacionMaxima;
  if (d.combinacion === "alguno") c.combinacion = "alguno";

  const config = { ...base, criterios: c, lugares: lugares.length ? lugares : base.lugares };
  if (dato.tema === "claro" || dato.tema === "oscuro") config.tema = dato.tema;
  config.lugarActivo = config.lugares.some((l) => l.id === dato.lugarActivo)
    ? dato.lugarActivo
    : config.lugares[0].id;
  return config;
}

export function leer() {
  try {
    return normalizar(JSON.parse(localStorage.getItem(CLAVE)));
  } catch {
    return inicial();
  }
}

// Devuelve false si el navegador no permite guardar.
export function guardar(config) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(config));
    return true;
  } catch {
    return false;
  }
}

export const esNuestra = (evento) => evento.key === CLAVE || evento.key === null;

export const activo = (config) => config.lugares.find((l) => l.id === config.lugarActivo);

// Agrega un lugar basado en el activo y lo deja activo.
export function agregar(config, cambios = {}) {
  const id = Math.max(...config.lugares.map((l) => l.id)) + 1;
  config.lugares.push({ ...structuredClone(activo(config)), nombre: "Lugar nuevo", ...cambios, id });
  config.lugarActivo = id;
}

export function borrarActivo(config) {
  if (config.lugares.length < 2) return;
  config.lugares = config.lugares.filter((l) => l.id !== config.lugarActivo);
  config.lugarActivo = config.lugares[0].id;
}
