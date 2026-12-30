// Creación de elementos, común a todas las pestañas.

function completar(nodo, atributos, hijos) {
  for (const [clave, valor] of Object.entries(atributos)) nodo.setAttribute(clave, valor);
  nodo.append(...hijos);
  return nodo;
}

export const $ = (id) => document.getElementById(id);

export const crear = (etiqueta, atributos = {}, ...hijos) =>
  completar(document.createElement(etiqueta), atributos, hijos);

export const svg = (etiqueta, atributos = {}, ...hijos) =>
  completar(document.createElementNS("http://www.w3.org/2000/svg", etiqueta), atributos, hijos);

export const opcion = (valor, texto) => crear("option", { value: valor }, texto);
