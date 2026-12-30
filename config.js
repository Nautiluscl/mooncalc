// Configuración guardada en el navegador.

import { zonaValida } from "./fechas.js";

const CLAVE = "mooncalc";
export const BLOQUEO_MAXIMO = 80;

export const horizonte = (g) => ({ norte: g, este: g, sur: g, oeste: g });
const lugar = (id, nombre, latitud, longitud) => ({
  id, nombre, latitud, longitud, zona: "America/Santiago", horizonte: horizonte(5),
});

// Campos numéricos de cada tipo de perfil, con sus límites. Medidas en
// milímetros, salvo el píxel, en micrómetros.
export const EQUIPO = {
  telescopios: { apertura: [5, 5000], focal: [5, 50000] },
  reductores: { factor: [0.1, 10] },
  camaras: { ancho: [1, 200], alto: [1, 200], pixel: [0.5, 50] },
};
export const ALTURA_MAXIMA = 85;

const equipoInicial = () => ({
  telescopios: [{ id: 1, nombre: "William Optics ZenithStar 73", apertura: 73, focal: 430 }],
  reductores: [{ id: 1, nombre: "Reductor 0,8×", factor: 0.8 }],
  camaras: [
    { id: 1, nombre: "QHY 294M Pro", ancho: 19.28, alto: 12.95, pixel: 4.63 },
    { id: 2, nombre: "QHY 294M Pro, píxel de 2,315 µm", ancho: 19.28, alto: 12.95, pixel: 2.315 },
    // El píxel de las DSLR depende del modelo: 24, 21 y 24 megapíxeles.
    { id: 3, nombre: "DSLR Canon APS-C", ancho: 22.3, alto: 14.9, pixel: 3.72 },
    { id: 4, nombre: "DSLR Nikon APS-C", ancho: 23.5, alto: 15.7, pixel: 4.22 },
    { id: 5, nombre: "DSLR full frame", ancho: 36, alto: 24, pixel: 6 },
  ],
  // Perfiles en uso; el reductor 0 es la focal nativa.
  activos: { telescopios: 1, reductores: 0, camaras: 1 },
});

export const inicial = () => ({
  version: 1,
  tema: "oscuro",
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
  equipo: equipoInicial(),
  // Altura desde la que un objeto se considera fotografiable, en grados.
  alturaMinima: 30,
});

const enRango = (v, a, b) => typeof v === "number" && v >= a && v <= b;

function lugarValido(l) {
  return (
    l && Number.isInteger(l.id) && typeof l.nombre === "string" &&
    enRango(l.latitud, -90, 90) && enRango(l.longitud, -180, 180) &&
    typeof l.zona === "string" && zonaValida(l.zona)
  );
}

function normalizarEquipo(dato) {
  const base = equipoInicial();
  if (!dato || typeof dato !== "object") return base;
  const equipo = { activos: {} };
  for (const [tipo, campos] of Object.entries(EQUIPO)) {
    const ids = new Set();
    const lista = (Array.isArray(dato[tipo]) ? dato[tipo] : base[tipo])
      .filter((p) => p && Number.isInteger(p.id) && p.id > 0 && typeof p.nombre === "string" &&
        Object.entries(campos).every(([c, [a, b]]) => enRango(p[c], a, b)) &&
        !ids.has(p.id) && ids.add(p.id))
      .map((p) => Object.fromEntries(["id", "nombre", ...Object.keys(campos)].map((c) => [c, p[c]])));
    equipo[tipo] = lista.length || tipo === "reductores" ? lista : base[tipo];
    const activo = dato.activos?.[tipo];
    equipo.activos[tipo] = equipo[tipo].some((p) => p.id === activo)
      ? activo
      : tipo === "reductores" ? 0 : equipo[tipo][0].id;
  }
  return equipo;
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
  config.equipo = normalizarEquipo(dato.equipo);
  if (enRango(dato.alturaMinima, 0, ALTURA_MAXIMA)) config.alturaMinima = dato.alturaMinima;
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

const NATIVA = { id: 0, nombre: "Focal nativa", factor: 1 };

export function equipoActivo({ equipo }) {
  const de = (tipo) => equipo[tipo].find((p) => p.id === equipo.activos[tipo]);
  return { telescopio: de("telescopios"), reductor: de("reductores") ?? NATIVA, camara: de("camaras") };
}

// Agrega una copia del último perfil, o el inicial si no hay. Devuelve su id.
export function agregarPerfil({ equipo }, tipo) {
  const lista = equipo[tipo];
  const id = Math.max(0, ...lista.map((p) => p.id)) + 1;
  lista.push({ ...(lista.at(-1) ?? equipoInicial()[tipo][0]), id, nombre: "Perfil nuevo" });
  return id;
}

export function borrarPerfil({ equipo }, tipo, id) {
  if (tipo !== "reductores" && equipo[tipo].length < 2) return;
  equipo[tipo] = equipo[tipo].filter((p) => p.id !== id);
  if (equipo.activos[tipo] === id) equipo.activos[tipo] = tipo === "reductores" ? 0 : equipo[tipo][0].id;
}
