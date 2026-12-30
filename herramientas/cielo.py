#!/usr/bin/env python3
"""Prepara las imágenes de fondo del cielo (DSS, caché del asistente de encuadre de NINA).

Uso:
  cielo.py [--zip ruta] [--destino cielo]          extrae las 2.131 imágenes completas
  cielo.py --web [--destino cielo] [--salida cielo-web]
                 [--lado px] [--calidad n]         genera WebP reducidos para la web
  cielo.py --web --muestra 60                      solo estima el tamaño total

Cada imagen cubre 5°x5° en proyección gnomónica, con el norte arriba y el este a la izquierda.
"""
import argparse
import io
import json
import math
import random
import re
import shutil
import sys
import tempfile
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
URL = "https://nighttime-imaging.eu/downloads/Setup/Releases/FramingAssistantCache_Full.zip"
CARPETA = "FramingAssistantCache/"
TOTAL = 2131
LADO = 5  # grados
RADIO = 4  # grados alrededor de cada objeto que cubre la versión web
LIMITE_MB = 500
# Centro real de las dos imágenes polares, medido por correlación con sus vecinas (dec ±85,5).
# El índice de NINA da 172,812 y ±89,9308, con errores de hasta 32 px en la del norte.
CENTROS = {(172.812, 89.9308): (172.979, 89.8525), (172.812, -89.9308): (172.979, -89.929)}


def escribir_indice(carpeta, imagenes):
    filas = ",\n".join(json.dumps(i, separators=(",", ":")) for i in imagenes)
    (carpeta / "indice.json").write_text(f'{{"lado":{LADO},"imagenes":[\n{filas}\n]}}\n', encoding="utf-8")


def comprobar_escritura(carpeta):
    """Crea la carpeta y prueba a escribir en ella, para no descubrirlo tras bajar 3,5 GB."""
    try:
        carpeta.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryFile(dir=carpeta):
            pass
    except OSError as e:
        sys.exit(f"no se puede escribir en {carpeta}: {e.strerror}. Si la creó Docker como root, "
                 f"hay que cambiarle el dueño: sudo chown -R $USER {carpeta}")


def bajar(destino):
    print("bajando 3,5 GB de", URL)
    with urllib.request.urlopen(URL, timeout=60) as r, open(destino, "wb") as f:
        shutil.copyfileobj(r, f, 1 << 20)


def extraer(ruta_zip, destino):
    destino.mkdir(parents=True, exist_ok=True)
    imagenes = []
    with zipfile.ZipFile(ruta_zip) as z:
        entradas = ET.fromstring(z.read(CARPETA + "CacheInfo.xml")).findall("Image")
        completas = [e for e in entradas if not re.search(r"_\d+px\.jpg$", e.get("FileName"))]
        for e in completas:
            if float(e.get("FoVW")) != LADO * 60 or float(e.get("Rotation")) != 0:
                sys.exit(f"imagen con otro campo o girada: {e.get('FileName')}")
        # Orden estable, de sur a norte. El índice de NINA da la ascensión recta en horas.
        completas.sort(key=lambda e: (float(e.get("Dec")), float(e.get("RA"))))
        for n, e in enumerate(completas):
            # El nombre de salida es propio: las rutas del zip no se usan para escribir.
            nombre = f"{n:04d}.jpg"
            datos = z.read(CARPETA + e.get("FileName"))
            if datos[:2] != b"\xff\xd8":
                sys.exit(f"no es JPEG: {e.get('FileName')}")
            (destino / nombre).write_bytes(datos)
            centro = (round(float(e.get("RA")) * 15, 6), round(float(e.get("Dec")), 6))
            imagenes.append([*CENTROS.get(centro, centro), nombre])
    escribir_indice(destino, imagenes)
    if len(imagenes) != TOTAL:
        sys.exit(f"se esperaban {TOTAL} imágenes y hay {len(imagenes)}")
    print(len(imagenes), "imágenes en", destino)


def objetos():
    """Posiciones (ra, dec) del catálogo, leídas de catalogo.js."""
    texto = (RAIZ / "catalogo.js").read_text(encoding="utf-8")
    return [(float(a), float(d)) for a, d in re.findall(r"\bra:([\d.]+), dec:(-?[\d.]+)", texto)]


def cubre(imagen, ra, dec, radio=RADIO):
    """Indica si el círculo de ese radio alrededor del punto toca el cuadrado de la imagen."""
    a, d = math.radians(ra - imagen[0]), math.radians(dec)
    d0 = math.radians(imagen[1])
    x = math.cos(d) * math.sin(a)
    y = math.cos(d0) * math.sin(d) - math.sin(d0) * math.cos(d) * math.cos(a)
    z = math.sin(d0) * math.sin(d) + math.cos(d0) * math.cos(d) * math.cos(a)
    if z <= 0:
        return False
    # Distancia angular del punto al borde del cuadrado, en el plano tangente.
    fuera = lambda v: max(0, abs(math.degrees(math.atan2(v, z))) - LADO / 2)
    return math.hypot(fuera(x), fuera(y)) <= radio


def reducir(tarea):
    from PIL import Image
    origen, salida, lado, calidad = tarea
    with Image.open(origen) as im:
        im = im.convert("RGB").resize((lado, lado), Image.LANCZOS)
        b = io.BytesIO()
        im.save(b, "WEBP", quality=calidad, method=6)
    if salida:
        Path(salida).write_bytes(b.getvalue())
    return len(b.getvalue())


def web(origen, destino, lado, calidad, muestra):
    indice = json.loads((origen / "indice.json").read_text(encoding="utf-8"))["imagenes"]
    puntos = objetos()
    elegidas = [i for i in indice if any(cubre(i, ra, dec) for ra, dec in puntos)]
    print(f"{len(elegidas)} de {len(indice)} imágenes rodean algún objeto del catálogo")
    if muestra:
        prueba = random.Random(1).sample(elegidas, min(muestra, len(elegidas)))
        tareas = [(origen / i[2], None, lado, calidad) for i in prueba]
        with ProcessPoolExecutor() as p:
            pesos = list(p.map(reducir, tareas))
        media = sum(pesos) / len(pesos)
        print(f"lado {lado}, calidad {calidad}: media {media / 1e3:.0f} kB, "
              f"total estimado {media * len(elegidas) / 1e6:.0f} MB")
        return
    destino.mkdir(parents=True, exist_ok=True)
    salida = [[i[0], i[1], i[2].replace(".jpg", ".webp")] for i in elegidas]
    tareas = [(origen / i[2], destino / s[2], lado, calidad) for i, s in zip(elegidas, salida)]
    with ProcessPoolExecutor() as p:
        total = sum(p.map(reducir, tareas, chunksize=8)) / 1e6
    # Restos de una selección anterior.
    for sobra in {a.name for a in destino.glob("[0-9]*.webp")} - {s[2] for s in salida}:
        (destino / sobra).unlink()
    escribir_indice(destino, salida)
    print(f"{len(salida)} imágenes, {total:.0f} MB en {destino}")
    if total > LIMITE_MB:
        sys.exit(f"supera los {LIMITE_MB} MB: hay que bajar --lado o --calidad")


def principal():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--zip", type=Path)
    a.add_argument("--destino", type=Path, default=RAIZ / "cielo")
    a.add_argument("--web", action="store_true")
    a.add_argument("--salida", type=Path, default=RAIZ / "cielo-web")
    a.add_argument("--lado", type=int, default=1200)
    a.add_argument("--calidad", type=int, default=60)
    a.add_argument("--muestra", type=int, default=0)
    op = a.parse_args()
    if not op.web or not op.muestra:
        comprobar_escritura(op.salida if op.web else op.destino)
    if op.web:
        web(op.destino, op.salida, op.lado, op.calidad, op.muestra)
    elif op.zip:
        extraer(op.zip, op.destino)
    else:
        with tempfile.TemporaryDirectory(dir=RAIZ) as t:
            bajar(Path(t) / "cielo.zip")
            extraer(Path(t) / "cielo.zip", op.destino)


if __name__ == "__main__":
    principal()
