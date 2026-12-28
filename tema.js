// Aplica el modo claro u oscuro antes de dibujar la página, para que no
// parpadee. Se carga como guion normal, no como módulo.
//
// Sin elección guardada se usa el modo oscuro.
(() => {
  function guardado() {
    try {
      return JSON.parse(localStorage.getItem("mooncalc"))?.tema;
    } catch {
      return null;
    }
  }

  // Devuelve el modo aplicado.
  window.aplicarTema = (elegido) => {
    const tema = elegido === "claro" ? "claro" : "oscuro";
    document.documentElement.dataset.tema = tema;
    document
      .querySelector('meta[name="theme-color"]')
      .setAttribute("content", tema === "oscuro" ? "#23262f" : "#ffffff");
    return tema;
  };
  window.aplicarTema(guardado());
})();
