// Criterios, datos de cada día, del mes visible y de los próximos sábados.

import { calcularNoche, crucesLuna } from "./astro.js";
import {
  alMinuto, columna, diaCivil, fecha, fechaLocal, partes, sumarMeses, ventanaNocturna,
} from "./fechas.js";

export const MESES_BUSQUEDA = 12;
const SABADO = 5;

// `null` indica un criterio apagado.
export function evaluar(criterios, noche) {
  const c = criterios;
  const horas = c.usarHoras ? noche.horasSinLuna >= c.horasMinimas : null;
  const iluminacion = c.usarIluminacion
    ? noche.fase.iluminacion * 100 <= c.iluminacionMaxima
    : null;
  const activos = [horas, iluminacion].filter((x) => x !== null);
  const cumple =
    activos.length > 0 &&
    (c.combinacion === "alguno" ? activos.some(Boolean) : activos.every(Boolean));
  return { apta: cumple && noche.oscuridad !== "ninguna", horas, iluminacion };
}

function salidasYPuestas(f, lugar) {
  // Se redondea antes de asignar la fecha: una salida a las 23:59:50 se muestra
  // como 00:00 del día siguiente. Por eso se busca con un minuto extra.
  const [inicio, fin] = diaCivil(f, lugar.zona);
  const salidas = [];
  const puestas = [];
  for (const { ms, sube } of crucesLuna(lugar, inicio - 60000, fin + 60000)) {
    const t = alMinuto(ms);
    if (fechaLocal(t, lugar.zona) === f) (sube ? salidas : puestas).push(t);
  }
  return { salidas, puestas };
}

export function calcularDia(f, lugar, criterios) {
  const noche = calcularNoche(lugar, ...ventanaNocturna(f, lugar.zona));
  return { fecha: f, noche, veredicto: evaluar(criterios, noche), ...salidasYPuestas(f, lugar) };
}

export function calcularMes(f, lugar, criterios) {
  const { anio, mes } = partes(f);
  const primero = fecha(anio, mes, 1);
  const total = fecha(anio, mes + 1, 1) - primero;
  return Array.from({ length: total }, (_, i) => calcularDia(primero + i, lugar, criterios));
}

// Noches de sábado desde ayer: en la madrugada del domingo, la del sábado sigue
// en curso. Las terminadas se descartan con `pendientes`.
export function calcularSabados(hoy, lugar, criterios) {
  const limite = sumarMeses(hoy, MESES_BUSQUEDA);
  const primero = hoy - 1 + ((SABADO - columna(hoy - 1) + 7) % 7);
  const dias = [];
  for (let f = primero; f <= limite; f += 7) dias.push(calcularDia(f, lugar, criterios));
  return dias;
}

export const pendientes = (dias, ahora) => dias.filter((d) => alMinuto(d.noche.termina) > ahora);
