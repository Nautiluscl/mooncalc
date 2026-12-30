// Óptica del equipo y proyección gnomónica (plano tangente). Las coordenadas
// del plano son tan(θ) expresada en grados: x hacia el este, y hacia el norte.

const { sin, cos, atan, atan2, hypot, PI } = Math;
const RAD = PI / 180;

export const focalEfectiva = (telescopio, factor = 1) => telescopio.focal * factor;
export const relacionFocal = (telescopio, factor = 1) =>
  focalEfectiva(telescopio, factor) / telescopio.apertura;

// Campo del sensor, en grados. Ancho, alto y focal en milímetros.
export function campo(camara, focal) {
  const angulo = (lado) => (2 * atan(lado / (2 * focal))) / RAD;
  return { ancho: angulo(camara.ancho), alto: angulo(camara.alto) };
}

// Segundos de arco por píxel; `pixel` en micrómetros.
export const escala = (camara, focal) => ((camara.pixel / 1000 / focal) * 3600) / RAD;

const punto = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// Vectores unitarios hacia el punto y hacia el este y el norte locales.
function base(ra, dec) {
  const [sa, ca, sd, cd] = [sin(ra * RAD), cos(ra * RAD), sin(dec * RAD), cos(dec * RAD)];
  return {
    centro: [cd * ca, cd * sa, sd],
    este: [-sa, ca, 0],
    norte: [-sd * ca, -sd * sa, cd],
  };
}

// `null` si el punto está a 90° o más del centro.
export function proyectar(ra0, dec0, ra, dec) {
  const b = base(ra0, dec0);
  const p = base(ra, dec).centro;
  const w = punto(p, b.centro);
  if (w <= 1e-12) return null;
  return { x: punto(p, b.este) / w / RAD, y: punto(p, b.norte) / w / RAD };
}

export function desproyectar(ra0, dec0, x, y) {
  const b = base(ra0, dec0);
  const [X, Y, Z] = [0, 1, 2].map(
    (i) => b.centro[i] + (x * b.este[i] + y * b.norte[i]) * RAD,
  );
  return { ra: (atan2(Y, X) / RAD + 360) % 360, dec: atan2(Z, hypot(X, Y)) / RAD };
}

// Matriz 3x3 por filas: lleva (x, y, 1) del plano de una imagen centrada en
// (raI, decI) al de la vista centrada en (ra0, dec0). El resultado se divide por
// el tercer componente; si es <= 0, el punto queda detrás.
export function homografia(ra0, dec0, raI, decI) {
  const v = base(ra0, dec0);
  const i = base(raI, decI);
  const fila = (eje, k) => [
    punto(eje, i.este) * k, punto(eje, i.norte) * k, (punto(eje, i.centro) * k) / RAD,
  ];
  return [...fila(v.este, 1), ...fila(v.norte, 1), ...fila(v.centro, RAD)];
}

// Ángulo entre +y y el norte local de (ra, dec), en el plano centrado en
// (ra0, dec0), positivo hacia el este: la derivada de la proyección hacia el norte.
export function giroNorte(ra0, dec0, ra, dec) {
  const v = base(ra0, dec0);
  const { centro, norte } = base(ra, dec);
  const w = punto(centro, v.centro);
  const dw = punto(norte, v.centro);
  const derivada = (eje) => punto(norte, eje) * w - punto(centro, eje) * dw;
  return atan2(derivada(v.este), derivada(v.norte)) / RAD;
}
