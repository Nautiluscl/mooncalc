#!/usr/bin/env python3
"""Genera catalogo.js a partir de OpenNGC (CC-BY-SA 4.0) y de extras.csv.

Uso: catalogo.py [NGC.csv addendum.csv] [--salida catalogo.js]
Sin rutas, se bajan los dos CSV de OpenNGC.
"""
import argparse
import csv
import io
import json
import re
import sys
import urllib.request
from pathlib import Path

AQUI = Path(__file__).resolve().parent
OPENNGC = "https://raw.githubusercontent.com/mattiaverga/OpenNGC/master/database_files/"

TIPOS = {
    "galaxia": "Galaxia", "abierto": "Cúmulo abierto", "globular": "Cúmulo globular",
    "emision": "Nebulosa de emisión", "reflexion": "Nebulosa de reflexión",
    "oscura": "Nebulosa oscura", "planetaria": "Nebulosa planetaria",
    "remanente": "Resto de supernova",
    "doble": "Estrella doble",
    "asterismo": "Asterismo",
}

CONSTELACIONES = dict(p.split(":") for p in """
And:Andrómeda|Ant:Máquina Neumática|Aps:Ave del Paraíso|Aqr:Acuario|Aql:Águila|Ara:Altar|Ari:Aries
Aur:Auriga|Boo:Boyero|Cae:Buril|Cam:Jirafa|Cnc:Cáncer|CVn:Perros de Caza|CMa:Can Mayor|CMi:Can Menor
Cap:Capricornio|Car:Quilla|Cas:Casiopea|Cen:Centauro|Cep:Cefeo|Cet:Ballena|Cha:Camaleón|Cir:Compás
Col:Paloma|Com:Cabellera de Berenice|CrA:Corona Austral|CrB:Corona Boreal|Crv:Cuervo|Crt:Copa
Cru:Cruz del Sur|Cyg:Cisne|Del:Delfín|Dor:Dorado|Dra:Dragón|Equ:Caballito|Eri:Erídano|For:Horno
Gem:Géminis|Gru:Grulla|Her:Hércules|Hor:Reloj|Hya:Hidra|Hyi:Hidra Macho|Ind:Indio|Lac:Lagarto|Leo:Leo
LMi:León Menor|Lep:Liebre|Lib:Libra|Lup:Lobo|Lyn:Lince|Lyr:Lira|Men:Mesa|Mic:Microscopio|Mon:Unicornio
Mus:Mosca|Nor:Escuadra|Oct:Octante|Oph:Ofiuco|Ori:Orión|Pav:Pavo|Peg:Pegaso|Per:Perseo|Phe:Fénix
Pic:Pintor|Psc:Piscis|PsA:Pez Austral|Pup:Popa|Pyx:Brújula|Ret:Retículo|Sge:Flecha|Sgr:Sagitario
Sco:Escorpión|Scl:Escultor|Sct:Escudo|Ser:Serpiente|Sex:Sextante|Tau:Tauro|Tel:Telescopio|Tri:Triángulo
TrA:Triángulo Austral|Tuc:Tucán|UMa:Osa Mayor|UMi:Osa Menor|Vel:Vela|Vir:Virgo|Vol:Pez Volador|Vul:Zorra
""".strip().replace("\n", "|").split("|"))

TIPO_ONGC = {
    "G": "galaxia", "OCl": "abierto", "GCl": "globular", "PN": "planetaria", "SNR": "remanente",
    "HII": "emision", "EmN": "emision", "Neb": "emision", "Cl+N": "emision", "RfN": "reflexion",
    "DrkN": "oscura", "*Ass": "abierto",
}
NEBULOSAS = {"HII", "EmN", "Neb", "Cl+N", "RfN", "SNR", "DrkN"}

# Correcciones a OpenNGC. Los tamaños son [mayor, menor]. Fuentes: Ced = Cederblad 1946
# (VII/231), Sh2 = Sharpless 1959 (VII/20), RCW = Rodgers 1960 (VII/216), LBN = Lynds 1965
# (VII/9), vdB = van den Bergh 1966 (VII/21), DSO = catálogo de Stellarium 3.23.
AJUSTES = {
    # Los dos Messier que no son de cielo profundo. M 40: separación del par (WDS), unos 52″.
    "M040": {"tam": [0.9, None], "tipo": "doble", "forzar": True, "otros": ["Winnecke 4", "WDS J12222+5805"]},
    "NGC6994": {"tam": [2.8, None], "tipo": "asterismo", "forzar": True},  # cuatro estrellas; tamaño de SEDS
    "NGC1976": {"tam": [66, 60], "otros": ["Sh2-281", "LBN 974"]},  # Ced 55d
    "NGC1982": {"tipo": "emision"},
    "NGC6523": {"tam": [90, 40], "otros": ["Sh2-25", "RCW 146", "NGC 6530", "NGC 6526"]},  # Ced 152a
    "NGC6611": {"tam": [35, 28], "otros": ["Sh2-49", "RCW 165", "IC 4703"]},  # Ced 159; 120x25 es LBN 67
    "NGC6618": {"tam": [46, 37], "otros": ["Sh2-45", "RCW 160"]},  # Ced 161
    "NGC6514": {"otros": ["Sh2-30"]},
    "NGC2068": {"tam": [8, 6], "otros": ["vdB 59", "NGC 2064", "NGC 2067"]},  # Ced 55u
    "NGC6960": {"tam": [66, 10]},  # medido en DSS; 210x160 es el Velo completo
    "NGC6992": {"tam": [78, 26], "pos": [314.093, 31.421],
                "otros": ["NGC 6995", "IC 1340"]},  # medido en DSS, con NGC 6995
    "NGC7000": {"tam": [120, 100], "otros": ["Sh2-117"]},  # DSO; Ced 183d da 120x90
    "IC5070": {"otros": ["IC 5067"]},
    "IC1318": {"tam": [180, None], "pos": [305.647, 40.257], "tipo": "emision",
               "otros": ["Sh2-108", "LBN 245"], "mag": None},  # Sh2-108; OpenNGC apunta a la estrella
    "IC1396": {"tam": [170, None], "pos": [324.751, 57.480], "otros": ["Sh2-131", "Tr 37"]},  # Sh2-131
    "IC1805": {"tam": [150, None], "otros": ["Sh2-190", "Mel 15"]},  # Sh2-190
    "IC1848": {"tam": [120, None], "pos": [43.639, 60.400], "otros": ["Sh2-199"]},  # Sh2-199
    "IC1795": {"otros": ["NGC 896"]},
    "NGC7822": {"tam": [180, None], "pos": [1.167, 67.150], "otros": ["Sh2-171", "Ced 214"]},  # Sh2-171
    "NGC281": {"otros": ["Sh2-184", "IC 1590"]},
    "NGC7380": {"otros": ["Sh2-142"]},
    "NGC7538": {"otros": ["Sh2-158"]},
    "NGC7635": {"otros": ["Sh2-162"]},
    "NGC7023": {"tam": [18, None], "tipo": "reflexion", "otros": ["vdB 139", "LBN 487"]},  # Ced 187
    "NGC7129": {"tam": [7.5, 7], "tipo": "reflexion", "otros": ["IC 5134"]},  # Ced 196
    "IC5146": {"tam": [12, None], "otros": ["Sh2-125"]},  # Ced 198
    "NGC6888": {"otros": ["Sh2-105"]},
    "NGC6914": {"tam": [6, None]},  # Ced 176d
    "NGC6820": {"tam": [40, None], "pos": [295.790, 23.280], "tipo": "emision", "mag": None,
                "otros": ["Sh2-86", "NGC 6823"]},  # Sh2-86
    "NGC2237": {"tam": [90, None], "pos": [98.070, 4.928], "otros": [
        "NGC 2238", "NGC 2239", "NGC 2244", "NGC 2246", "Sh2-275", "C 49", "C 50"]},  # posición de Ced 76b; tamaño medido en DSS
    "NGC2264": {"tam": [60, 30], "otros": ["Sh2-273"]},  # Ced 84b
    "NGC2174": {"pos": [92.414, 20.500], "otros": ["NGC 2175", "Sh2-252"]},  # centro de Sh2-252
    "IC2177": {"con": "CMa", "tam": [200, None], "pos": [106.450, -11.210], "tipo": "emision",
               "otros": ["Sh2-296", "Sh2-292", "NGC 2327", "RCW 1", "RCW 2", "vdB 93"]},  # Sh2-296
    "NGC2359": {"otros": ["Sh2-298", "RCW 5", "Gum 4"]},
    "NGC2467": {"tam": [8, 7], "otros": ["Sh2-311", "RCW 16"]},  # LBN 1065
    "NGC1977": {"tam": [42, 26], "tipo": "reflexion",
                "otros": ["NGC 1973", "NGC 1975", "Sh2-279"]},  # Ced 55e
    "NGC1909": {"otros": ["IC 2118"], "id": "IC 2118"},
    "NGC1333": {"tipo": "reflexion", "otros": ["LBN 741"]},
    "NGC1499": {"otros": ["Sh2-220"]},
    "NGC1579": {"tam": [12, 8], "tipo": "reflexion", "otros": ["Sh2-222"]},  # Ced 35
    "NGC1788": {"tam": [8, 5.5], "mag": None, "forzar": True, "otros": ["LBN 916"]},  # Ced 40
    "NGC1555": {"forzar": True, "otros": ["NGC 1554", "Sh2-238"]},
    "NGC1491": {"otros": ["Sh2-206"]},
    "NGC1931": {"tam": [7, None], "forzar": True, "otros": ["Sh2-237"]},  # Sh2-237
    "NGC2024": {"otros": ["Sh2-277"]},
    "IC434": {"tam": [69, 10], "pos": [85.315, -2.694], "mag": None},  # medido en DSS
    "IC405": {"otros": ["Sh2-229", "vdB 34"]},
    "IC410": {"otros": ["Sh2-236", "NGC 1893"]},
    "IC417": {"otros": ["Sh2-234"]},
    "IC443": {"otros": ["Sh2-248", "SNR G189.1+3.0"]},
    "IC348": {"tipo": "reflexion"},
    "NGC2736": {"tam": [25, 5], "pos": [135.02, -46.016], "tipo": "remanente", "otros": ["RCW 37"]},  # medido en DSS
    "NGC3372": {"otros": ["RCW 53", "Tr 14", "Tr 16", "Cr 228"]},
    "NGC3199": {"otros": ["RCW 48", "Gum 28"]},
    "NGC3247": {"tam": [90, 35], "pos": [155.961, -57.704], "mag": None,
                "otros": ["RCW 49", "Gum 29", "Westerlund 2"]},  # RCW 49
    "NGC3324": {"tam": [15.5, 14], "otros": ["IC 2599"]},  # Ced 108
    "NGC3576": {"tam": [24, 15], "pos": [168.076, -61.218], "forzar": True, "otros": [
        "NGC 3579", "NGC 3581", "NGC 3582", "NGC 3584", "NGC 3586", "RCW 57"]},  # medido en DSS
    "NGC3603": {"forzar": True},
    "IC2944": {"tam": [80, None], "pos": [174.334, -63.177], "otros": ["IC 2948", "RCW 62", "Gum 42"]},  # RCW 62
    "IC2872": {"tam": [50, None], "pos": [172.190, -62.776], "otros": ["RCW 60", "Gum 39"]},  # RCW 60
    "NGC6164": {"tam": [8, 4], "pos": [248.468, -48.111], "forzar": True, "tipo": "emision", "mag": None,
                "otros": ["NGC 6165", "RCW 107"]},  # RCW 107, centrada en HD 148937
    "NGC6188": {"otros": ["RCW 108"]},
    "IC4628": {"otros": ["Gum 56"]},
    "NGC6334": {"tam": [50, 25], "pos": [260.089, -35.850], "tipo": "emision",
                "otros": ["RCW 127", "Sh2-8", "Gum 64"]},  # RCW 127; OpenNGC lo da como SNR
    "NGC6357": {"tam": [90, None], "tipo": "emision", "forzar": True,
                "otros": ["Sh2-11", "RCW 131", "Pismis 24"]},  # Sh2-11
    "NGC6302": {"tam": [1.5, 0.7], "otros": ["Sh2-6", "RCW 124"]},  # DSO
    "NGC6559": {"otros": ["IC 4685"]},
    "NGC6589": {"tam": [5, 3.5], "tipo": "reflexion", "otros": ["NGC 6590", "NGC 6595"]},  # Ced 157a
    "IC1284": {"otros": ["Sh2-37"]},
    "NGC6729": {"tipo": "reflexion", "otros": ["NGC 6726", "NGC 6727", "IC 4812"]},
    "IC4592": {"tam": [195, 95], "otros": ["vdB 100"]},  # Ced 128
    "IC4601": {"tam": [22, 15], "tipo": "reflexion", "otros": ["vdB 102"]},  # Ced 129b
    "IC4603": {"tipo": "reflexion"},
    "IC4604": {"tipo": "reflexion", "otros": ["vdB 106"]},
    "IC4605": {"tipo": "reflexion", "otros": ["vdB 108"]},
    "IC4606": {"tam": [126, 78], "pos": [247.351, -26.432], "tipo": "reflexion", "forzar": True, "mag": None,
               "otros": ["vdB 107", "LBN 1107"]},  # tamaño de Ced 132, centro de vdB 107 (Antares)
    "NGC2070": {"tam": [30, 20]},  # DSO; 16' es solo la zona central
    "NGC346": {"tipo": "emision", "forzar": True},
    # Reflexión según Magakian 2003 (J/A+A/399/141), clase C, o vdB.
    "NGC2071": {"tipo": "reflexion", "otros": ["vdB 60", "LBN 938"]},
    "IC446": {"tipo": "reflexion", "otros": ["IC 2167", "vdB 79"]},
    "IC447": {"tipo": "reflexion", "otros": ["IC 2169", "vdB 76", "vdB 77", "vdB 78"]},
    "IC448": {"tipo": "reflexion", "otros": ["vdB 81"]},
    "IC4591": {"tipo": "reflexion"},
    "IC1274": {"tam": [9, 7.5]},  # Ced 154d
    # Objetos conocidos que OpenNGC trae sin tamaño o magnitud, con un dato erróneo, o que
    # quedan justo fuera del filtro.
    "IC2631": {"tam": [8, None], "tipo": "reflexion", "forzar": True,
               "otros": ["Ced 112"]},  # medido en DSS
    "NGC1999": {"tipo": "reflexion", "forzar": True, "mag": None, "otros": ["LBN 979"]},
    "NGC2579": {"forzar": True, "mag": None, "otros": ["RCW 20", "Gum 11"]},
    "NGC1624": {"tam": [5, None], "mag": None, "otros": ["Sh2-212"]},  # DSO
    "NGC602": {"tipo": "emision", "forzar": True, "mag": None, "otros": ["N 90"]},
    # Magnitud de Wikipedia, que cita a Finlay 2014 (OpenNGC da 9,5); tamaño de DSO.
    "NGC2451": {"tam": [45, None], "mag": 2.8, "forzar": True, "otros": ["Cr 161"]},
    "NGC6416": {"tam": [30, None], "mag": 5.7, "forzar": True},  # DSO
    "NGC6774": {"forzar": True, "otros": ["Ru 147"]},
    "NGC6520": {"forzar": True},
    "NGC6939": {"forzar": True},
    "MWSC3171": {"id": "Pal 11", "mag": 9.8, "forzar": True, "otros": ["Palomar 11"]},  # Harris
    "IC10": {"forzar": True},
    "IC2574": {"forzar": True},
    "NGC404": {"forzar": True},
    "NGC1512": {"forzar": True, "otros": ["NGC 1510"]},
    "NGC4151": {"forzar": True},
    "NGC4438": {"forzar": True, "otros": ["NGC 4435", "Arp 120"]},
    "NGC4666": {"forzar": True},
    "NGC4699": {"forzar": True},
    "NGC4762": {"forzar": True},
    "NGC7582": {"forzar": True, "otros": ["NGC 7552", "NGC 7590", "NGC 7599"]},
    "UGC05470": {"id": "Leo I", "forzar": True, "otros": ["UGC 5470"]},
    # Ángulos del RC3 confirmados en la foto donde el de OpenNGC no coincide.
    "NGC45": {"angulo": 142},
    "NGC4535": {"angulo": 0},
    "NGC4697": {"angulo": 70},
    "ESO351-030": {"angulo": 110},
    "NGC6946": {"con": "Cep"},
    "NGC1981": {"tipo": "abierto"},
    "NGC6250": {"tipo": "abierto"},
    # Envolvente calculada con las posiciones de OpenNGC de NGC 2170, 2182, 2183 y 2185.
    "NGC2170": {"grupo": ["NGC2170", "NGC2182", "NGC2183", "NGC2185"], "tipo": "reflexion",
                "forzar": True, "otros": ["NGC 2182", "NGC 2183", "NGC 2185"]},
    "NGC4038": {"otros": ["NGC 4039", "C 61", "Arp 244"]},
    "NGC6882": {"mag": 8.1, "otros": ["NGC 6885"]},
    "C014": {"id": "NGC 869", "otros": ["NGC 884", "C 14"]},
    "C041": {"id": "Mel 25", "otros": ["C 41", "Cr 50"]},
    "C009": {"id": "Sh2-155", "otros": ["C 9"]},
    # Tamaño: Darling, The Universal Book of Astronomy, "casi 7 por 5 grados" (vía Wikipedia).
    "C099": {"id": "C 99", "tam": [420, 300]},
    "Cl399": {"id": "Cr 399", "forzar": True},
    "B033": {"id": "B 33", "otros": ["Barnard 33"]},
    "IC4715": {"mag": 4.5},
    "HCG092": {"id": "HCG 92", "tipo": "galaxia", "forzar": True,
               "otros": ["NGC 7317", "NGC 7318", "NGC 7319", "NGC 7320", "Arp 319"]},
    "ESO056-115": {"id": "LMC", "otros": ["PGC 17223"]},
    "NGC292": {"id": "SMC", "otros": ["NGC 292"]},
    "ESO097-013": {"id": "ESO 97-13", "forzar": True},
    "Mel111": {"forzar": True, "mag": 1.8, "otros": ["Cr 256"]},  # magnitud de DSO
    "NGC650": {"tam": [3.1, 2.3]},  # DSO
    "NGC6101": {"mag": 10.1},  # DSO
    "NGC4656": {"mag": 10.5, "angulo": 33, "tipo": "galaxia", "forzar": True, "otros": ["NGC 4657"]},
    "NGC4567": {"tam": [6, None], "forzar": True, "otros": ["NGC 4568"]},  # envolvente del par

}

# Diámetro de los cúmulos en minutos de arco según el catálogo DSO de Stellarium 3.23. Los de
# OpenNGC salen de MWSC y rondan la mitad del tamaño aparente (M 22: 12,6 frente a 32).
CUMULOS = {n: float(d) for n, d in (p.split(":") for p in """
IC2391:60 IC2488:18 IC2602:100 IC4651:14 IC4665:70 IC4725:26 IC4756:45 NGC129:21 NGC225:12
NGC362:12.9 NGC457:20 NGC581:6 NGC663:15 NGC752:75 NGC869:30 NGC884:30 NGC1027:18 NGC1261:12.9
NGC1342:15 NGC1528:25 NGC1545:18 NGC1582:37 NGC1647:40 NGC1662:20 NGC1664:15 NGC1746:45
NGC1778:6 NGC1807:15 NGC1817:16 NGC1851:12 NGC1857:9 NGC1893:12 NGC1904:9.6 NGC1912:15
NGC1960:10 NGC2099:15 NGC2129:6 NGC2232:29 NGC2251:10 NGC2252:20 NGC2281:15 NGC2286:14
NGC2287:39 NGC2301:15 NGC2345:10 NGC2353:20 NGC2354:20 NGC2360:14 NGC2374:19 NGC2395:12
NGC2396:10 NGC2409:17 NGC2422:25 NGC2423:20 NGC2477:27 NGC2482:12 NGC2489:7 NGC2539:21
NGC2546:40 NGC2547:15 NGC2567:10 NGC2571:13 NGC2669:12 NGC2670:15 NGC3114:30 NGC3201:18.2
NGC3293:8 NGC3532:50 NGC3572:6 NGC3680:12 NGC3766:15 NGC4349:15 NGC4590:11 NGC4755:10
NGC4833:13.5 NGC5024:13 NGC5053:11 NGC5138:7 NGC5139:55 NGC5286:11 NGC5460:30 NGC5617:15
NGC5822:40 NGC5823:12 NGC5904:23 NGC6025:15 NGC6067:15 NGC6087:15 NGC6093:10 NGC6101:10.7
NGC6124:29 NGC6134:9 NGC6169:12 NGC6171:13 NGC6193:15 NGC6200:12 NGC6208:15 NGC6218:16
NGC6242:10 NGC6254:20 NGC6259:15 NGC6266:15 NGC6273:17 NGC6322:10 NGC6333:12 NGC6397:32
NGC6405:25 NGC6425:15 NGC6475:80 NGC6494:25 NGC6531:16 NGC6541:15 NGC6546:15 NGC6626:11.2
NGC6633:20 NGC6637:8.1 NGC6656:32 NGC6664:18 NGC6694:10 NGC6705:14 NGC6709:12 NGC6715:12
NGC6752:20.4 NGC6755:14 NGC6779:8.8 NGC6809:19 NGC6811:15 NGC6830:8 NGC6864:6.8 NGC6871:30
NGC6882:20 NGC6883:35 NGC6913:10 NGC6934:8.4 NGC6940:20 NGC6981:6.6 NGC7039:25 NGC7078:18
NGC7089:16 NGC7092:31 NGC7099:12 NGC7160:7 NGC7209:20 NGC7243:30 NGC7510:7 NGC7654:16
NGC7686:14 NGC7789:30
""".split())}

# Galaxias cuyo tamaño en OpenNGC se aparta más de un 25 % del RC3 en alguno de los ejes
# (D25 y R25, VizieR VII/155).
GALAXIAS = {n: [float(x) for x in t.split("x")] for n, t in (p.split(":") for p in """
NGC3623:9.8x2.9 NGC4406:8.9x5.8 NGC4501:6.9x3.7 NGC4552:5.1x4.7 NGC4736:11.2x9.1
NGC5866:4.7x1.9 NGC205:21.9x11.0 NGC45:8.5x5.9 NGC147:13.2x7.8 NGC772:7.2x4.3 NGC1395:5.9x4.5
NGC1404:3.3x3.0 NGC1553:4.5x2.8 NGC2336:7.1x3.9 NGC2768:8.1x4.3 NGC3198:8.5x3.3
NGC3521:11.0x5.1 NGC3556:8.7x2.2 NGC3585:4.7x2.6 NGC3621:12.3x7.1 NGC3628:14.8x3.0
NGC4214:8.5x6.6 NGC4365:6.9x5.0 NGC4395:13.2x11.0 NGC4449:6.2x4.4 NGC4526:7.2x2.4
NGC4656:15.1x3.0 NGC5248:6.2x4.5 NGC6744:20.0x12.9 NGC7424:9.5x8.1 IC356:5.2x3.9
IC5332:7.8x6.2 NGC55:32.4x5.6 NGC253:27.5x6.8 NGC1332:4.7x1.4 NGC1433:6.5x5.9 NGC1808:6.5x3.9
NGC3109:19.1x3.7 NGC3607:4.9x2.5 NGC4125:5.8x3.2 NGC4244:16.6x1.9 NGC4293:5.6x2.6
NGC4490:6.3x3.1 NGC4535:7.1x5.0 NGC4565:15.8x2.1 NGC4594:8.7x3.5 NGC5005:5.8x2.8
NGC5194:11.2x6.9 NGC7606:5.4x2.1 NGC4762:8.7x1.7 NGC4438:8.5x3.2 NGC4151:6.3x4.5
NGC1512:8.9x5.6 IC2574:13.2x5.4 IC10:6.3x5.1 NGC7582:5.0x2.1 NGC1187:5.5x4.1 NGC1425:5.8x2.6
NGC2280:6.3x3.1 NGC2442:5.5x4.9 NGC3338:5.9x3.6 NGC3359:7.2x4.4 NGC3377:5.2x3.0
NGC3593:5.2x1.9 NGC3631:5.0x4.8 NGC3718:8.1x4.0 NGC3938:5.4x4.9 NGC4026:5.2x1.3
NGC4274:6.8x2.5 NGC5364:6.8x4.4 NGC6384:6.2x4.1 ESO351-030:39.8x30.9 ESO356-004:17.0x12.6
ESO097-013:6.9x3.0
""".split())}

# Magnitud V integrada de los globulares galácticos, de Harris 1996 (edición de 2010,
# physics.mcmaster.ca/~harris/mwgc.dat). OpenNGC la trae vacía o errónea en muchos (M 15, M 14).
HARRIS = {n: float(v) for n, v in (p.split(":") for p in """
NGC104:3.95 NGC288:8.09 NGC362:6.4 NGC1261:8.29 NGC1851:7.14 NGC1904:7.73 NGC2298:9.29
NGC2419:10.41 NGC2808:6.2 NGC3201:6.75 NGC4147:10.32 NGC4372:7.24 NGC4590:7.84 NGC4833:6.91
NGC5024:7.61 NGC5053:9.47 NGC5139:3.68 NGC5272:6.19 NGC5286:7.34 NGC5466:9.04 NGC5634:9.47
NGC5694:10.17 IC4499:9.76 NGC5824:9.09 NGC5897:8.53 NGC5904:5.65 NGC5927:8.01 NGC5946:9.61
NGC5986:7.52 NGC6093:7.33 NGC6121:5.63 NGC6101:9.16 NGC6144:9.01 NGC6139:8.99 NGC6171:7.93
NGC6205:5.78 NGC6229:9.39 NGC6218:6.7 NGC6235:9.97 NGC6254:6.6 NGC6256:11.29 NGC6266:6.45
NGC6273:6.77 NGC6284:8.83 NGC6287:9.35 NGC6293:8.22 NGC6304:8.22 NGC6316:8.43 NGC6341:6.44
NGC6325:10.33 NGC6333:7.72 NGC6342:9.66 NGC6356:8.25 NGC6355:9.14 NGC6352:7.96 NGC6366:9.2
NGC6362:7.73 NGC6380:11.31 NGC6388:6.72 NGC6402:7.59 NGC6401:9.45 NGC6397:5.73 NGC6426:11.01
NGC6440:9.2 NGC6441:7.15 NGC6453:10.08 NGC6496:8.54 NGC6517:10.23 NGC6522:8.27 NGC6535:10.47
NGC6528:9.6 NGC6539:9.33 NGC6540:9.3 NGC6544:7.77 NGC6541:6.3 NGC6553:8.06 NGC6558:9.26
IC1276:10.34 NGC6569:8.55 NGC6584:8.27 NGC6624:7.87 NGC6626:6.79 NGC6638:9.02 NGC6637:7.64
NGC6642:9.13 NGC6652:8.62 NGC6656:5.1 Pal8:11.02 NGC6681:7.87 NGC6712:8.1 NGC6715:7.6
NGC6717:9.28 NGC6723:7.01 NGC6752:5.4 NGC6760:8.88 NGC6779:8.27 NGC6809:6.32 Pal11:9.8
NGC6838:8.19 NGC6864:8.52 NGC6934:8.83 NGC6981:9.27 NGC7006:10.56 NGC7078:6.2 NGC7089:6.47
NGC7099:7.19 NGC7492:11.29
""".split())}

# Ángulo de posición de objetos alargados que OpenNGC trae sin él, de norte a este. Medidos sobre
# las fotos DSS de cielo/, con precisión de unos 5 a 10 grados. Los que no muestran una
# orientación clara en la foto quedan sin ángulo.
ANGULOS = {n: int(a) for n, a in (p.split(":") for p in """
NGC1499:121 NGC6523:90 IC2118:30 NGC1909:30 IC4592:125 NGC6992:157 NGC6960:161 IC434:165
NGC2264:170 NGC6334:134 IC405:95 NGC1977:95 NGC2736:22 NGC3576:0 NGC6188:5 NGC6888:32
NGC7635:154 IC4701:158 IC4601:125 NGC1952:129 NGC1788:117 NGC2071:117 NGC650:125 NGC2261:173
NGC6164:144 NGC6302:96
""".split())}

# Partes de otro objeto del catálogo, zonas dudosas de Tauro y regiones menores de la
# Nube Grande de Magallanes.
EXCLUIDOS = set("""
IC336 IC341 IC349 IC353 IC354 IC359A IC360 IC420 IC423 IC426 IC430 IC431 IC432 IC444 IC1310
IC1340 IC1590 IC1831 IC2599 IC2948 IC4685 IC4703 IC4812 IC5134 NGC896 NGC1432 NGC1435 NGC1760
NGC1893 NGC1945 NGC1948 NGC1973 NGC1975 NGC1980 NGC2052 NGC2064 NGC2067 NGC2069 NGC2081 NGC2122
NGC2175 NGC2183 NGC2238 NGC2239 NGC2246 NGC2818A NGC3579 NGC4039 NGC6526 NGC6530 NGC6604 NGC6726
NGC6727 NGC6823 NGC6847 NGC6885 NGC6979 NGC6995 NGC6997 NGC869 NGC884 NGC6813 NGC4435 NGC7552
NGC4568
""".split())  # NGC 6813 no es planetaria

NOMBRES = dict(l.split("=") for l in """
M 1=Nebulosa del Cangrejo
M 4=Cúmulo del Cangrejo
M 6=Cúmulo de la Mariposa
M 7=Cúmulo de Ptolomeo
M 8=Nebulosa de la Laguna
M 11=Cúmulo del Pato Salvaje
M 13=Gran Cúmulo de Hércules
M 16=Nebulosa del Águila
M 17=Nebulosa Omega
M 20=Nebulosa Trífida
M 22=Cúmulo de Sagitario
M 24=Nube Estelar de Sagitario
M 27=Nebulosa Dumbbell
M 31=Galaxia de Andrómeda
M 33=Galaxia del Triángulo
M 42=Nebulosa de Orión
M 43=Nebulosa de De Mairan
M 44=Cúmulo del Pesebre
M 45=Pléyades
M 51=Galaxia del Remolino
M 57=Nebulosa del Anillo
M 61=Galaxia Espiral Creciente
M 63=Galaxia del Girasol
M 64=Galaxia del Ojo Negro
M 74=Galaxia Fantasma
M 76=Pequeña Dumbbell
M 77=Cetus A
M 81=Galaxia de Bode
M 82=Galaxia del Cigarro
M 83=Molinete Austral
M 87=Virgo A
M 97=Nebulosa del Búho
M 99=Galaxia del Remolino de Coma
M 101=Galaxia del Molinete
M 102=Galaxia del Huso
M 104=Galaxia del Sombrero
NGC 40=Nebulosa de la Pajarita
NGC 55=Galaxia de la Ballena Austral
NGC 104=47 Tucanae
NGC 188=Cúmulo de Polarissima
NGC 246=Nebulosa de la Calavera
NGC 253=Galaxia del Escultor
NGC 281=Nebulosa Pacman
NGC 404=Fantasma de Mirach
NGC 457=Cúmulo del Búho
NGC 869=Cúmulo Doble de Perseo
NGC 891=Galaxia de la Astilla de Plata
NGC 1275=Perseo A
NGC 1333=Nebulosa del Embrión
NGC 1360=Nebulosa del Huevo de Petirrojo
NGC 1316=Fornax A
NGC 1365=Gran Galaxia Barrada de Fornax
NGC 1491=Nebulosa de la Huella Fósil
NGC 1499=Nebulosa California
NGC 1535=Ojo de Cleopatra
NGC 1555=Nebulosa Variable de Hind
NGC 1579=Trífida del Norte
NGC 1788=Nebulosa del Murciélago
NGC 1977=Nebulosa del Hombre Corriendo
NGC 2024=Nebulosa de la Flama
NGC 2070=Nebulosa de la Tarántula
NGC 2170=Nebulosa del Ángel
NGC 2174=Nebulosa de la Cabeza de Mono
NGC 2237=Nebulosa Roseta
NGC 2261=Nebulosa Variable de Hubble
NGC 2264=Nebulosa del Cono
NGC 2442=Galaxia del Gancho
NGC 2359=Casco de Thor
NGC 2362=Cúmulo de Tau Canis Majoris
NGC 2392=Nebulosa del Esquimal
NGC 2419=Vagabundo Intergaláctico
NGC 2467=Nebulosa de la Calavera y los Huesos
NGC 2683=Galaxia Ovni
NGC 2736=Nebulosa del Lápiz
NGC 3115=Galaxia del Huso (Sextante)
NGC 3132=Anillo del Sur
NGC 3242=Fantasma de Júpiter
NGC 3324=Nebulosa Gabriela Mistral
NGC 3372=Nebulosa de Carina
NGC 3532=Cúmulo del Pozo de los Deseos
NGC 3576=Nebulosa de la Estatua de la Libertad
NGC 3628=Galaxia de la Hamburguesa
NGC 3766=Cúmulo de la Perla
NGC 4038=Galaxias Antenas
NGC 4244=Galaxia de la Aguja de Plata
NGC 4438=Los Ojos
NGC 4490=Galaxia del Capullo
NGC 4565=Galaxia de la Aguja
NGC 4567=Gemelas Siamesas
NGC 4631=Galaxia de la Ballena
NGC 4656=Galaxia del Palo de Hockey
NGC 4762=Galaxia de la Cometa de Papel
NGC 4755=Joyero
NGC 5128=Centaurus A
NGC 5139=Omega Centauri
NGC 5907=Galaxia de la Astilla
NGC 6188=Dragones de Ara
NGC 6164=Nebulosa del Huevo de Dragón
NGC 6302=Nebulosa del Insecto
NGC 6334=Nebulosa de la Pata de Gato
NGC 6357=Nebulosa de la Langosta
NGC 6369=Pequeño Fantasma
NGC 6543=Nebulosa del Ojo de Gato
NGC 6729=Nebulosas de la Corona Austral
NGC 6744=Galaxia de Pavo
NGC 6818=Pequeña Gema
NGC 6819=Cúmulo de la Cabeza de Zorro
NGC 6822=Galaxia de Barnard
NGC 6826=Planetaria Parpadeante
NGC 6888=Nebulosa Creciente
NGC 6946=Galaxia de los Fuegos Artificiales
NGC 6960=Velo Occidental (Escoba de la Bruja)
NGC 6992=Velo Oriental
NGC 7000=Nebulosa Norteamérica
NGC 7009=Nebulosa Saturno
NGC 7023=Nebulosa del Iris
NGC 7293=Nebulosa de la Hélice
NGC 7380=Nebulosa del Mago
NGC 7582=Cuarteto de la Grulla
NGC 7635=Nebulosa de la Burbuja
NGC 7662=Bola de Nieve Azul
NGC 7789=Rosa de Carolina
IC 63=Fantasma de Casiopea
IC 342=Galaxia Oculta
IC 405=Nebulosa de la Estrella Llameante
IC 410=Nebulosa de los Renacuajos
IC 417=Nebulosa de la Araña
IC 434=Nebulosa de emisión de la Cabeza de Caballo
IC 443=Nebulosa de la Medusa (Géminis)
IC 1318=Región de Sadr (Mariposa)
IC 1396=Nebulosa de la Trompa de Elefante
IC 1795=Nebulosa de la Cabeza de Pez
IC 1805=Nebulosa del Corazón
IC 1848=Nebulosa del Alma
IC 2118=Nebulosa de la Cabeza de Bruja
IC 2177=Nebulosa de la Gaviota
IC 2220=Nebulosa de la Jarra Toby
IC 2391=Cúmulo de Omicron Velorum
IC 2574=Nebulosa de Coddington
IC 2602=Pléyades del Sur
IC 2944=Nebulosa del Pollo Corredor
IC 4406=Nebulosa de la Retina
IC 4592=Cabeza de Caballo Azul
IC 4604=Nebulosa de Rho Ophiuchi
IC 4606=Nebulosa de Antares
IC 4628=Nebulosa del Camarón (Escorpión)
IC 5070=Nebulosa del Pelícano
IC 5146=Nebulosa del Capullo
Sh2-155=Nebulosa de la Cueva
B 33=Nebulosa Cabeza de Caballo
C 99=Saco de Carbón
Mel 25=Híades
Mel 111=Cúmulo de Coma Berenices
Cr 399=Cúmulo de la Percha
HCG 92=Quinteto de Stephan
ESO 351-30=Enana del Escultor
ESO 356-4=Enana de Fornax
PGC 143=Wolf-Lundmark-Melotte
LMC=Nube Grande de Magallanes
SMC=Nube Pequeña de Magallanes
ESO 97-13=Galaxia del Compás
""".strip().split("\n"))

# Nombres de uso corriente que no trae OpenNGC, para la búsqueda.
ALIAS = {
    "M 1": ["Crab Nebula"], "M 17": ["Nebulosa del Cisne", "Omega Nebula"], "M 44": ["Beehive"],
    "M 45": ["Siete Hermanas", "Seven Sisters"], "NGC 2070": ["30 Doradus"],
    "NGC 2264": ["Cúmulo del Árbol de Navidad", "Cone Nebula", "Fox Fur"],
    "NGC 2237": ["Rosette Nebula"], "NGC 2359": ["Thor's Helmet"], "NGC 2174": ["Monkey Head"],
    "NGC 281": ["Pacman Nebula"], "NGC 3324": ["Gabriela Mistral Nebula"],
    "NGC 3576": ["Statue of Liberty Nebula"], "NGC 6334": ["Cat's Paw Nebula"],
    "NGC 6357": ["Lobster Nebula", "War and Peace"], "NGC 6188": ["Fighting Dragons"],
    "NGC 7380": ["Wizard Nebula"], "NGC 6302": ["Bug Nebula", "Nebulosa de la Mariposa"],
    "NGC 7293": ["Ojo de Dios"], "IC 405": ["Flaming Star"], "IC 410": ["Tadpoles"],
    "IC 443": ["Jellyfish Nebula"], "IC 1805": ["Heart Nebula"], "IC 1848": ["Soul Nebula"],
    "IC 1318": ["Sadr"], 
    "IC 2118": ["Witch Head Nebula"], "IC 2177": ["Seagull Nebula"], "IC 63": ["Ghost of Cassiopeia"], "NGC 7582": ["Grus Quartet"],
   
    "IC 2944": ["Running Chicken Nebula"], "IC 4592": ["Blue Horsehead"], "IC 4628": ["Prawn Nebula"],
    "IC 1795": ["Fishhead Nebula"], "NGC 6960": ["Witch's Broom"], "NGC 6888": ["Crescent Nebula"],
    "NGC 1977": ["Running Man Nebula"], "C 99": ["Coalsack"], "NGC 5139": ["Omega Cen"],
}


def numero(texto):
    return float(texto) if texto else None


def grados(ra, dec):
    h, m, s = map(float, ra.split(":"))
    g, n, c = map(float, dec.lstrip("+-").split(":"))
    return (h + m / 60 + s / 3600) * 15, (g + n / 60 + c / 3600) * (-1 if dec[0] == "-" else 1)


def corto(nombre):
    """NGC0224 -> NGC224, que es la clave de las tablas de arriba."""
    return re.sub(r"^(NGC|IC)0+", r"\1", nombre)


def leer(rutas):
    filas = []
    for ruta, archivo in zip(rutas or [None, None], ("NGC.csv", "addendum.csv")):
        if ruta:
            texto = Path(ruta).read_text(encoding="utf-8")
        else:
            with urllib.request.urlopen(OPENNGC + archivo, timeout=60) as r:
                texto = r.read().decode("utf-8")
        filas += csv.DictReader(io.StringIO(texto), delimiter=";")
    return filas


def caldwell(fila):
    m = re.search(r"(?:^|,)C 0*(\d+)(?:,|$)", fila["Identifiers"])
    return int(m[1]) if m else None


def interesa(fila, tipo, mayor, ajuste):
    """Criterio de selección de lo que no es Messier ni Caldwell."""
    if ajuste.get("forzar"):
        return True
    clave = corto(fila["Name"])
    v, b = HARRIS.get(clave) or numero(fila["V-Mag"]), numero(fila["B-Mag"])
    if fila["Type"] == "G":
        mag = v if v is not None else (b - 0.8 if b is not None else 99)
        return (mag <= 11 and mayor >= (4 if mag <= 10.5 else 5)
                and (numero(fila["SurfBr"]) or 23) <= 24.1)
    if fila["Type"] == "OCl":
        return (v if v is not None else (b if b is not None else 99)) <= 7.5 and mayor >= 5
    if fila["Type"] == "GCl":
        return (v if v is not None else (b - 0.7 if b is not None else 99)) <= 9
    if fila["Type"] == "PN":
        return mayor >= 1.5 or (mayor >= 0.5 and min(v or 99, b or 99) <= 13)
    if fila["Type"] in NEBULOSAS or ajuste.get("tipo"):
        return mayor >= 5
    return False


def identificador(fila):
    if fila["M"] and fila["Type"] != "Dup":
        return f"M {int(fila['M'])}"
    m = re.match(r"(NGC|IC|PGC|UGC|Mel|H|HCG)0*(\d+)(.*)", fila["Name"])
    if m:
        return f"{m[1]} {m[2]}{m[3]}"
    m = re.match(r"ESO0*(\d+)-0*(\d+)", fila["Name"])
    return f"ESO {m[1]}-{m[2]}" if m else fila["Name"]


def envolvente(filas):
    """Centro y diámetro del círculo que contiene un grupo cercano (plano local)."""
    from math import cos, hypot, radians
    pos = [grados(f["RA"], f["Dec"]) for f in filas]
    ra = sum(p[0] for p in pos) / len(pos)
    dec = sum(p[1] for p in pos) / len(pos)
    c = cos(radians(dec))
    radio = max(hypot((p[0] - ra) * c, p[1] - dec) + (numero(f["MajAx"]) or 0) / 120
                for p, f in zip(pos, filas))
    return ra, dec, round(radio * 120)


def de_openngc(filas):
    por_nombre = {corto(f["Name"]): f for f in filas}
    alternos = {}
    for f in filas:
        if f["Type"] != "Dup":
            continue
        # M 102 figura como duplicado de M 101; aquí se identifica con NGC 5866.
        if f["Name"] == "M102":
            continue
        for campo, prefijo in (("NGC", "NGC"), ("IC", "IC")):
            for n in f[campo].split(","):
                if n:
                    alternos.setdefault(prefijo + n.lstrip("0"), []).append(identificador(f))
        if f["M"]:
            destino = next((g for g in filas if g["M"] == f["M"] and g["Type"] != "Dup"), None)
            if destino:
                alternos.setdefault(corto(destino["Name"]), []).append(identificador(f))
    salida = []
    for f in filas:
        clave = corto(f["Name"])
        ajuste = AJUSTES.get(clave, {})
        if f["Type"] in ("Dup", "NonEx") or clave in EXCLUIDOS or " NED" in clave:
            continue
        tipo = ajuste.get("tipo") or TIPO_ONGC.get(f["Type"])
        if not tipo or not f["RA"]:
            continue
        ra, dec = ajuste.get("pos") or grados(f["RA"], f["Dec"])
        mayor, menor = ajuste.get("tam") or GALAXIAS.get(clave) or (CUMULOS.get(clave) or numero(f["MajAx"]), numero(f["MinAx"]))
        if "grupo" in ajuste:
            ra, dec, mayor = envolvente([por_nombre[n] for n in ajuste["grupo"]])
            menor = None
        c = caldwell(f)
        fijo = f["M"] or c or re.fullmatch(r"C\d+", clave) or clave == "NGC5866"
        # Las asociaciones estelares de OpenNGC solo entran por Messier o por ajuste.
        if not fijo and (f["Type"] == "*Ass" and not ajuste.get("forzar")
                         or not mayor or not interesa(f, tipo, mayor, ajuste)):
            continue
        if not mayor:
            print("sin tamaño:", clave, file=sys.stderr)
            continue
        ident = "M 102" if clave == "NGC5866" else ajuste.get("id") or identificador(f)
        propio = identificador({**f, "M": ""})
        otros = [propio] if re.match(r"(NGC|IC|Mel) ", propio) else []
        otros += [f"C {c}"] if c else []
        otros += ajuste.get("otros", []) + alternos.get(clave, [])
        for p in f["Identifiers"].split(","):
            m = re.match(r"(SH 2-|LBN |Mel |UGC |ESO )0*(\S+)$", p.strip())
            if m and (m[1] != "ESO " or tipo == "galaxia"):
                otros.append(m[1].replace("SH 2-", "Sh2-") + re.sub(r"-0+", "-", m[2]))
        otros += [n.strip() for n in f["Common names"].split(",") if n.strip()]
        # Una V más débil que la B delata un dato cruzado (NGC 253, NGC 4945).
        v, b = numero(f["V-Mag"]), numero(f["B-Mag"])
        mag = ajuste["mag"] if "mag" in ajuste else (
            HARRIS.get(clave) or (min(v or 99, b or 99) if v or b else None))
        angulo = ajuste.get("angulo", ANGULOS.get(clave, numero(f["PosAng"])))
        salida.append(objeto(ident, NOMBRES.get(ident), otros, tipo,
                             ajuste.get("con") or re.sub(r"^Se[12]$", "Ser", f["Const"]), ra, dec, mayor, menor, angulo, mag))
    return salida


def objeto(ident, nombre, otros, tipo, con, ra, dec, mayor, menor, angulo, mag):
    if menor is not None and (menor <= 0 or menor == mayor):
        menor = None
    vistos, limpios = {ident.lower(), (nombre or "").lower()}, []
    for o in otros + ALIAS.get(ident, []):
        if o.lower() not in vistos:
            vistos.add(o.lower())
            limpios.append(o)
    red = lambda x, n: None if x is None else (int(x) if float(x).is_integer() else round(x, n))
    return {"id": ident, "nombre": nombre, "otros": limpios, "tipo": tipo, "con": con,
            "ra": red(ra % 360, 4), "dec": red(dec, 4), "mayor": red(mayor, 1), "menor": red(menor, 1),
            "angulo": red(angulo % 180, 0) if angulo is not None and menor else None, "mag": red(mag, 1)}


def de_extras():
    with open(AQUI / "extras.csv", encoding="utf-8", newline="") as a:
        for f in csv.DictReader(a, delimiter=";"):
            yield objeto(f["id"], f["nombre"] or None, [o for o in f["otros"].split("|") if o],
                         f["tipo"], f["con"], float(f["ra"]), float(f["dec"]), float(f["mayor"]),
                         numero(f["menor"]), numero(f["angulo"]), numero(f["mag"]))


ORDEN = ["M", "NGC", "IC", "C", "Sh2", "RCW", "B"]


def clave_orden(o):
    prefijo, resto = re.match(r"([A-Za-z]+\d*?|Sh2)(?=[ \-]|$)[ \-]?(.*)", o["id"]).groups()
    n = re.match(r"\D*(\d+)", resto)
    return (ORDEN.index(prefijo) if prefijo in ORDEN else 99, prefijo, int(n[1]) if n else 0, o["id"])


def en_js(o):
    pares = (f"{k}:{json.dumps(v, ensure_ascii=False)}" for k, v in o.items())
    return "  {" + ", ".join(pares) + "},"


def principal():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("csv", nargs="*", help="rutas de NGC.csv y addendum.csv")
    a.add_argument("--salida", default=AQUI.parent / "catalogo.js", type=Path)
    op = a.parse_args()
    if len(op.csv) not in (0, 2):
        a.error("hay que dar los dos CSV o ninguno")
    objetos = sorted(de_openngc(leer(op.csv)) + list(de_extras()), key=clave_orden)
    ids = [o["id"] for o in objetos]
    repetidos = {i for i in ids if ids.count(i) > 1}
    if repetidos:
        sys.exit(f"identificadores repetidos: {sorted(repetidos)}")
    objeto_js = lambda d: "{ " + ", ".join(f'{k}:{json.dumps(v, ensure_ascii=False)}' for k, v in d.items()) + " }"
    lineas = [
        "// Generado por herramientas/catalogo.py; no se edita a mano.",
        "// Datos de OpenNGC, de Mattia Verga (https://github.com/mattiaverga/OpenNGC), modificados:",
        "// selección propia, tamaños, posiciones, magnitudes y tipos corregidos con otros catálogos,",
        "// nombres en español y objetos añadidos desde herramientas/extras.csv.",
        "// Esta obra derivada se distribuye con la misma licencia, CC BY-SA 4.0:",
        "// https://creativecommons.org/licenses/by-sa/4.0/",
        "// ra y dec en grados J2000; mayor y menor en minutos de arco; angulo de norte a este.",
        f"export const TIPOS = {objeto_js(TIPOS)};",
        f"export const CONSTELACIONES = {objeto_js(CONSTELACIONES)};",
        "export const CATALOGO = [", *map(en_js, objetos), "];", "",
    ]
    op.salida.write_text("\n".join(lineas), encoding="utf-8")
    print(len(objetos), "objetos en", op.salida)


if __name__ == "__main__":
    principal()
