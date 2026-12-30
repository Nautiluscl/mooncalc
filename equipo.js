// Perfiles de telescopios, reductores y cámaras en la pestaña Configuración.

import * as Config from "./config.js";
import { $, crear } from "./dom.js";
import { decimal, leerDecimal } from "./fechas.js";

const TITULOS = { nombre: "Nombre", apertura: "Apertura (mm)", focal: "Focal (mm)", factor: "Factor", ancho: "Ancho (mm)", alto: "Alto (mm)", pixel: "Píxel (µm)" };
const BOTONES = { telescopios: "Agregar telescopio", reductores: "Agregar reductor", camaras: "Agregar cámara" };
const NOMBRES = { telescopios: "Telescopios", reductores: "Reductores y extensores", camaras: "Cámaras" };

let dibujado = "";

const campo = (tipo, id, clave) => $(`equipo-${tipo}-${id}-${clave}`);

function fila(tipo, perfil, acciones) {
  const campos = Object.keys(Config.EQUIPO[tipo]).map((clave) => {
    const entrada = crear("input", { id: `equipo-${tipo}-${perfil.id}-${clave}`, inputmode: "decimal" });
    entrada.addEventListener("change", () => cambiar(tipo, perfil.id, clave, entrada, acciones));
    return crear("label", {}, crear("span", {}, TITULOS[clave]), entrada);
  });
  const nombre = crear("input", { id: `equipo-${tipo}-${perfil.id}-nombre`, maxlength: 80 });
  nombre.addEventListener("change", () => cambiar(tipo, perfil.id, "nombre", nombre, acciones));
  const borrar = crear("button", { type: "button" }, "Borrar");
  // Siempre queda al menos un telescopio y una cámara; sin reductores se usa la focal nativa.
  borrar.disabled = tipo !== "reductores" && acciones.config().equipo[tipo].length < 2;
  borrar.addEventListener("click", () => {
    if (!confirm(`¿Borrar «${acciones.config().equipo[tipo].find((p) => p.id === perfil.id).nombre}»?`)) return;
    Config.borrarPerfil(acciones.config(), tipo, perfil.id);
    acciones.guardar();
    $(`equipo-${tipo}-agregar`).focus();
  });
  return crear("div", { class: "perfil", id: `equipo-${tipo}-${perfil.id}` },
    crear("label", { class: "perfil-nombre" }, crear("span", {}, TITULOS.nombre), nombre), ...campos, borrar);
}

function cambiar(tipo, id, clave, entrada, acciones) {
  const perfil = acciones.config().equipo[tipo].find((p) => p.id === id);
  let error = "";
  if (clave === "nombre") {
    if (entrada.value.trim()) perfil.nombre = entrada.value.trim();
    else error = "El perfil necesita un nombre.";
  } else {
    const [minimo, maximo] = Config.EQUIPO[tipo][clave];
    const numero = leerDecimal(entrada.value);
    if (numero === null || numero < minimo || numero > maximo) {
      error = `${TITULOS[clave]}: escribe un número entre ${decimal(minimo, 2)} y ${decimal(maximo, 2)}. Sigue vigente el valor anterior.`;
    } else perfil[clave] = numero;
  }
  if (error) acciones.error(entrada, error);
  else {
    acciones.sinError(entrada);
    acciones.guardar();
  }
}

// Las filas solo se rehacen si cambia la lista: así no se pierde el foco al
// pasar de un campo a otro.
export function mostrarEquipo(acciones) {
  const { equipo } = acciones.config();
  const tipos = Object.keys(Config.EQUIPO);
  const clave = JSON.stringify(tipos.map((t) => equipo[t].map((p) => p.id)));
  if (clave !== dibujado) {
    dibujado = clave;
    $("equipo").replaceChildren(...tipos.map((tipo) => {
      const agregar = crear("button", { type: "button", id: `equipo-${tipo}-agregar` }, BOTONES[tipo]);
      agregar.addEventListener("click", () => {
        const id = Config.agregarPerfil(acciones.config(), tipo);
        acciones.guardar();
        campo(tipo, id, "nombre").select();
      });
      return crear("fieldset", { class: `perfiles ${tipo}` }, crear("legend", {}, NOMBRES[tipo]),
        ...equipo[tipo].map((p) => fila(tipo, p, acciones)), agregar);
    }));
  }
  for (const tipo of tipos) {
    for (const perfil of equipo[tipo]) {
      $(`equipo-${tipo}-${perfil.id}`).querySelector("button").setAttribute("aria-label", `Borrar ${perfil.nombre}`);
      for (const c of ["nombre", ...Object.keys(Config.EQUIPO[tipo])]) {
        const entrada = campo(tipo, perfil.id, c);
        if (!entrada.hasAttribute("aria-invalid")) entrada.value = c === "nombre" ? perfil.nombre : decimal(perfil[c], 3);
      }
    }
  }
}
