# Mooncalc

Calendario lunar para planificar salidas de astrofotografía. Funciona en el navegador, en computador y en teléfono.

**Abrir:** https://nautiluscl.github.io/mooncalc/

- Cada día muestra la fase, la salida y la puesta de la Luna. En verde, las noches adecuadas.
- El detalle incluye la duración de la noche astronómica y el tiempo sin Luna.
- La pestaña Fines de semana lista las noches de sábado favorables de los próximos 12 meses.
- Cada lugar guarda sus coordenadas, su zona horaria y los grados de horizonte bloqueados al norte, este, sur y oeste.
- Modo claro y oscuro, con los íconos de sol y luna. Al principio sigue el modo de tu dispositivo.
- En el teléfono puedes agregarla a la pantalla de inicio y usarla sin internet.

La configuración queda guardada en tu navegador. La página no envía datos a ningún servidor.

En iPhone y iPad, agrégala a la pantalla de inicio antes de configurarla: Safari borra los datos de las páginas que no usas durante 7 días.

## Cálculos

Las posiciones siguen a Meeus, *Astronomical Algorithms*. Con horizonte plano, la salida y la puesta usan la definición del USNO. Con horizonte bloqueado, son el momento en que el borde superior de la Luna cruza la altura configurada; entre dos puntos cardinales esa altura se interpola en línea recta.

El tiempo sin Luna cuenta los minutos en que la Luna está tras el horizonte configurado. Si acaba de ocultarse detrás de un cerro, todavía puede aclarar el cielo.

Las pruebas comparan los resultados con datos del USNO y de JPL Horizons. Requieren Node 18 o posterior:

```bash
npm test
```

## Publicar cambios

Antes de subir una modificación ejecuta `npm run version`. Actualiza el nombre de la copia sin conexión en `sw.js`; sin ese paso, quienes ya abrieron la página seguirían viendo la versión anterior. `npm test` avisa si falta.

## Publicar en otro servidor

Son archivos estáticos: copia la carpeta a cualquier servidor web. Con HTTPS también funcionan el GPS, la instalación en el teléfono y el uso sin internet. Para probar en local, `python3 -m http.server` y abre http://localhost:8000.

## Créditos

Las tablas lunares de `tablas.js` provienen del crate [`astro`](https://crates.io/crates/astro), con licencia MIT; el aviso está en ese archivo.
