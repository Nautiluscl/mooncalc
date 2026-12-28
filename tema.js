// Aplica el modo claro u oscuro antes de dibujar la página, para que no
// parpadee. Se carga como guion normal, no como módulo.
//
// Sin elección guardada se sigue el modo del sistema.
(() => {
  const sistema = matchMedia("(prefers-color-scheme: dark)");

  function guardado() {
    try {
      return JSON.parse(localStorage.getItem("mooncalc"))?.tema;
    } catch {
      return null;
    }
  }

  // Recibe "claro", "oscuro" o null y devuelve el modo aplicado.
  window.aplicarTema = (elegido) => {
    let tema = sistema.matches ? "oscuro" : "claro";
    if (elegido === "claro" || elegido === "oscuro") tema = elegido;
    document.documentElement.dataset.tema = tema;
    document
      .querySelector('meta[name="theme-color"]')
      .setAttribute("content", tema === "oscuro" ? "#23262f" : "#ffffff");
    return tema;
  };
  window.aplicarTema(guardado());
})();
