// Fechas civiles, zonas horarias y textos en español.
//
// Una fecha civil es el número de días desde el 1 de enero de 1970: así se suman
// días sin pasar por ninguna zona horaria.

const DIA = 86400000;
const MINUTO = 60000;

export const DIAS = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];
export const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

// `mes` va de 0 a 11 y puede salirse: 12 es enero del año siguiente.
export const fecha = (anio, mes, dia) => Date.UTC(anio, mes, dia) / DIA;

export function partes(f) {
  const d = new Date(f * DIA);
  return { anio: d.getUTCFullYear(), mes: d.getUTCMonth(), dia: d.getUTCDate() };
}

// Lunes 0, domingo 6.
export const columna = (f) => (((f + 3) % 7) + 7) % 7;
export const esFinDeSemana = (f) => columna(f) >= 5;

export function sumarMeses(f, meses) {
  const { anio, mes, dia } = partes(f);
  const ultimo = partes(fecha(anio, mes + meses + 1, 0)).dia;
  return fecha(anio, mes + meses, Math.min(dia, ultimo));
}

const formatos = new Map();

function formato(zona) {
  if (!formatos.has(zona)) {
    formatos.set(
      zona,
      new Intl.DateTimeFormat("en-US", {
        timeZone: zona, hourCycle: "h23", era: "short",
        year: "numeric", month: "numeric", day: "numeric",
        hour: "numeric", minute: "numeric", second: "numeric",
      }),
    );
  }
  return formatos.get(zona);
}

export function zonaValida(zona) {
  try {
    formato(zona);
    return zona !== "";
  } catch {
    return false;
  }
}

// Hora local expresada como si fuera UTC, en milisegundos.
function local(ms, zona) {
  const p = {};
  for (const { type, value } of formato(zona).formatToParts(ms)) p[type] = value;
  return Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
}

const desfase = (ms, zona) => local(ms, zona) - Math.floor(ms / 1000) * 1000;

// Instantes candidatos para una hora local: con el desfase de la víspera y con
// el del día siguiente. Solo difieren junto a un cambio de hora.
const candidatos = (l, zona) => [l - desfase(l - DIA, zona), l - desfase(l + DIA, zona)];

// Hora local a UTC. Si se repite, vale la primera; si no existe, se avanza el
// tamaño del salto: las 00:00 pasan a ser la 01:00.
export function aUTC(f, hora, zona) {
  const l = f * DIA + hora * 3600000;
  const [antes, despues] = candidatos(l, zona);
  if (local(antes, zona) === l) return antes;
  return local(despues, zona) === l ? despues : antes;
}

// Ventana de mediodía a mediodía; dura 23, 24 o 25 horas.
export const ventanaNocturna = (f, zona) => [aUTC(f, 12, zona), aUTC(f + 1, 12, zona)];
export const diaCivil = (f, zona) => [aUTC(f, 0, zona), aUTC(f + 1, 0, zona)];

export const alMinuto = (ms) => Math.round(ms / MINUTO) * MINUTO;
export const fechaLocal = (ms, zona) => Math.floor(local(ms, zona) / DIA);

const dos = (n) => String(n).padStart(2, "0");

export function hora(ms, zona) {
  const d = new Date(local(ms, zona));
  return `${dos(d.getUTCHours())}:${dos(d.getUTCMinutes())}`;
}

// Si la hora se repite por el cambio de hora, agrega el desfase: 23:30 (-04).
export function horaPrecisa(ms, zona) {
  const l = local(ms, zona);
  const [a, b] = candidatos(l, zona);
  const texto = hora(ms, zona);
  if (a === b || local(a, zona) !== l || local(b, zona) !== l) return texto;
  const minutos = desfase(ms, zona) / MINUTO;
  const m = Math.abs(minutos);
  const resto = m % 60 ? `:${dos(m % 60)}` : "";
  return `${texto} (${minutos < 0 ? "-" : "+"}${dos(Math.floor(m / 60))}${resto})`;
}

export function diaYHora(ms, zona) {
  const t = alMinuto(ms);
  return `${DIAS[columna(fechaLocal(t, zona))]} ${horaPrecisa(t, zona)}`;
}

export function duracion(horas) {
  const minutos = Math.round(horas * 60);
  return `${Math.floor(minutos / 60)} h ${dos(minutos % 60)} min`;
}

export const decimal = (valor, decimales) =>
  String(Number(valor.toFixed(decimales))).replace(".", ",");

// Acepta coma o punto; devuelve null si no es un número.
export function leerDecimal(texto) {
  const normal = String(texto).trim().replace(/\s*°$/, "").replace(",", ".").replace("−", "-");
  return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(normal) ? Number(normal) : null;
}

export function tituloNoche(f) {
  const [a, b] = [partes(f), partes(f + 1)];
  const [da, db] = [DIAS[columna(f)], DIAS[columna(f + 1)]];
  const mes = a.mes === b.mes ? "" : ` de ${MESES[a.mes]}`;
  return `Noche del ${da} ${a.dia}${mes} al ${db} ${b.dia} de ${MESES[b.mes]}`;
}
