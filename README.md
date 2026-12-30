# Mooncalc

Calendario lunar y buscador de objetos para planificar salidas de astrofotografía. Funciona en el navegador, en computador y en teléfono.

Ábrelo en https://nautiluscl.github.io/mooncalc/.

## Abrir en local

```bash
mkdir -p cielo
docker compose up -d --build
```

Abre http://localhost:8090. Crea la carpeta `cielo/` antes de levantar el contenedor: si falta, Docker la crea a nombre de root y después no podrás escribir en ella.

El contenedor lee de ahí las fotos del cielo. El repositorio público `Nautiluscl/mooncalc` trae una versión reducida. Para obtener las completas, que ocupan 2 GB:

```bash
python3 herramientas/cielo.py
```

El programa descarga 3,5 GB. Sin las fotos el simulador dibuja el objeto y el sensor a escala.

## Qué hace

- Cada día muestra la fase, la salida y la puesta de la Luna. En verde, las noches adecuadas.
- El detalle incluye la duración de la noche astronómica y el tiempo sin Luna.
- Al hacer clic en un día se abre la pestaña Objetos con esa noche elegida. En el teléfono, toca el día y luego "Ver objetos de esta noche".
- La pestaña Fines de semana lista las noches de sábado favorables de los próximos 12 meses.
- La pestaña Objetos busca entre 743 objetos y calcula su salida, altura máxima, puesta y horas útiles para la noche y el lugar que elijas. El gráfico compara su altura con la de la Luna.
- El simulador de encuadre pone tu sensor sobre una foto del cielo. Puedes girarlo, arrastrarlo y cambiar de telescopio, reductor o cámara.
- En Configuración creas tus telescopios, reductores y cámaras.
- Cada lugar guarda sus coordenadas, su zona horaria y los grados de horizonte bloqueados al norte, este, sur y oeste.
- Modo claro y oscuro, con los íconos de sol y luna. Parte en oscuro.
- En el teléfono puedes agregarla a la pantalla de inicio y usarla sin internet, salvo las fotos del cielo.

La configuración queda guardada en tu navegador. La página no envía datos a ningún servidor.

En iPhone y iPad, agrégala a la pantalla de inicio antes de configurarla: Safari borra los datos de las páginas que no usas durante 7 días.

## Cálculos

Las posiciones siguen a Meeus, *Astronomical Algorithms*. Con horizonte plano, la salida y la puesta usan la definición del USNO. Con horizonte bloqueado, son el momento en que el borde superior de la Luna cruza la altura configurada; entre dos puntos cardinales esa altura se interpola en línea recta.

El tiempo sin Luna cuenta los minutos en que la Luna está tras el horizonte configurado. Si acaba de ocultarse detrás de un cerro, todavía puede aclarar el cielo.

Las pruebas comparan los resultados con datos del USNO y de JPL Horizons. Requieren Node 18 o posterior:

```bash
npm test
```

Las horas útiles suman el tiempo de noche astronómica sin Luna en que el objeto supera la altura mínima y el horizonte bloqueado. Las salidas y puestas de cuatro objetos de prueba difieren de JPL Horizons en menos de 8 segundos.

## Catálogo

`catalogo.js` sale de OpenNGC y de `herramientas/extras.csv`, donde cada fila indica su fuente. Incluye los 110 objetos Messier, los Caldwell y una selección de NGC, IC, Sharpless, RCW, Barnard y vdB. Para cambiar los filtros edita `herramientas/catalogo.py` y ejecútalo. Después ejecuta `python3 herramientas/miniaturas.py`, que recorta de `cielo/` las miniaturas de la lista.

Los tamaños de las nebulosas Sharpless son diámetros máximos y abarcan zonas tenues.

## Publicar cambios

Antes de subir una modificación ejecuta `npm run version`. Actualiza el nombre de la copia sin conexión en `sw.js`; sin ese paso, quienes ya abrieron la página seguirían viendo la versión anterior. `npm test` avisa si falta.

Guarda el commit y ejecuta `herramientas/publicar.sh "mensaje"`. Sube la rama `main` al repositorio de la página, con las fotos de `cielo-web/`.

## Publicar en otro servidor

Son archivos estáticos: copia la carpeta a cualquier servidor web. Con HTTPS también funcionan el GPS, la instalación en el teléfono y el uso sin internet. Para probar en local, `python3 -m http.server` y abre http://localhost:8000.

Las fotos del cielo completas superan el límite de 1 GB de GitHub Pages. `python3 herramientas/cielo.py --web` genera en `cielo-web/` una versión reducida, de unos 360 MB. La página lee las fotos de `cielo/`: en otro servidor, copia ahí el contenido de `cielo-web/`.

## Créditos

- Objetos: [OpenNGC](https://github.com/mattiaverga/OpenNGC), de Mattia Verga, con licencia CC-BY-SA 4.0. `catalogo.js` es una obra derivada y conserva esa licencia. Los datos adicionales provienen de VizieR, SIMBAD y Stellarium.
- Fotos: Digitized Sky Survey, producido por el Space Telescope Science Institute, a través de HiPS del CDS y del caché de [N.I.N.A.](https://nighttime-imaging.eu/). El STScI permite usar el DSS sin fines de lucro, también en sitios web, con licencia [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.es). Las miniaturas y `cielo-web/` son obras derivadas y conservan esa licencia. Consulta los [titulares de los derechos](https://archive.stsci.edu/dss/copyright.html).

- Luna: las tablas de `tablas.js` provienen del crate [`astro`](https://crates.io/crates/astro), con licencia MIT; el aviso está en ese archivo.
