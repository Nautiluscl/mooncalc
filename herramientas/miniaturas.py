#!/usr/bin/env python3
"""Genera la miniatura de cada objeto del catálogo a partir de las fotos de cielo/.

Uso: miniaturas.py [--cielo cielo] [--salida miniaturas] [--lado 144] ["M 42" ...]

Sin designaciones se generan todas, en unos minutos.

Cada una se centra en el objeto, con el norte arriba y el este a la izquierda. El
nombre del archivo es la designación en minúsculas, sin espacios ni signos.
"""
import argparse
import json
import math
import re
from concurrent.futures import ProcessPoolExecutor
from functools import partial
from pathlib import Path

import numpy as np
from PIL import Image

RAIZ = Path(__file__).resolve().parent.parent
PIXEL = 9 / 3600  # grados por píxel de las fotos originales
MARGEN = 1.35
CAMPO_MINIMO = 10 / 60
CAMPO_MAXIMO = 12


def objetos():
    texto = (RAIZ / "catalogo.js").read_text(encoding="utf-8")
    patron = r'\{id:"([^"]+)".*?\bra:([\d.]+), dec:(-?[\d.]+), mayor:([\d.]+)'
    return [(i, float(a), float(d), float(m)) for i, a, d, m in re.findall(patron, texto)]


def base(ra, dec):
    """Vectores unitarios hacia el punto, hacia el este y hacia el norte."""
    a, d = math.radians(ra), math.radians(dec)
    return np.array([
        [math.cos(d) * math.cos(a), math.cos(d) * math.sin(a), math.sin(d)],
        [-math.sin(a), math.cos(a), 0],
        [-math.sin(d) * math.cos(a), -math.sin(d) * math.sin(a), math.cos(d)],
    ])


def nombre(designacion):
    return re.sub(r"[^a-z0-9]", "", designacion.lower())


def miniatura(cielo, salida, lado_final, indice, objeto):
    designacion, ra, dec, mayor = objeto
    campo = min(CAMPO_MAXIMO, max(CAMPO_MINIMO, mayor / 60 * MARGEN))
    n = min(1500, max(lado_final // 4, round(campo / PIXEL)))
    eje = np.radians((0.5 - (np.arange(n) + 0.5) / n) * campo)
    x, y = np.meshgrid(eje, eje)  # este a la izquierda y norte arriba
    centro, este, norte = base(ra, dec)
    puntos = centro + x[..., None] * este + y[..., None] * norte
    lienzo = np.zeros((n, n, 3), np.uint8)
    falta = np.ones((n, n), bool)
    # Primero la foto de centro más cercano; las demás completan lo que falte.
    for a, d, archivo in sorted(indice["imagenes"], key=lambda i: -base(i[0], i[1])[0] @ centro):
        c, e, m = base(a, d)
        if c @ centro < math.cos(math.radians(campo * 0.75 + 4)):
            break
        frente = puntos @ c
        with np.errstate(divide="ignore", invalid="ignore"):
            u = 0.5 - np.degrees(puntos @ e / frente) / indice["lado"]
            v = 0.5 - np.degrees(puntos @ m / frente) / indice["lado"]
        dentro = falta & (frente > 0) & (u >= 0) & (u < 1) & (v >= 0) & (v < 1)
        if not dentro.any():
            continue
        with Image.open(cielo / archivo) as foto:
            datos = np.asarray(foto.convert("RGB"))
        alto, ancho = datos.shape[:2]
        lienzo[dentro] = datos[(v[dentro] * alto).astype(int), (u[dentro] * ancho).astype(int)]
        falta &= ~dentro
        if not falta.any():
            break
    destino = salida / f"{nombre(designacion)}.webp"
    Image.fromarray(lienzo).resize((lado_final, lado_final), Image.LANCZOS).save(destino, "WEBP", quality=72, method=6)
    return destino.stat().st_size, designacion if falta.any() else None


def principal():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--cielo", type=Path, default=RAIZ / "cielo")
    a.add_argument("--salida", type=Path, default=RAIZ / "miniaturas")
    a.add_argument("--lado", type=int, default=144)
    a.add_argument("solo", nargs="*", help="designaciones que se rehacen; sin ninguna, todas")
    op = a.parse_args()
    lista = objetos()
    nombres = {nombre(o[0]) for o in lista}
    assert len(nombres) == len(lista), "hay designaciones que comparten nombre de archivo"
    op.salida.mkdir(parents=True, exist_ok=True)
    indice = json.loads((op.cielo / "indice.json").read_text(encoding="utf-8"))
    with ProcessPoolExecutor(4) as p:
        hechas = list(p.map(partial(miniatura, op.cielo, op.salida, op.lado, indice), [o for o in lista if not op.solo or o[0] in op.solo], chunksize=4))
    # Restos de objetos que ya no están en el catálogo.
    for archivo in op.salida.glob("*.webp"):
        if archivo.stem not in nombres:
            archivo.unlink()
    print(f"{len(hechas)} miniaturas, {sum(h[0] for h in hechas) / 1e6:.1f} MB")
    incompletas = [h[1] for h in hechas if h[1]]
    if incompletas:
        print("con zonas sin foto:", ", ".join(incompletas))


if __name__ == "__main__":
    principal()
