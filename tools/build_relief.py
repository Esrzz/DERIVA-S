"""Mapas de altura reales → public/relief/*.bin (los lee src/relief.js).

Uso:  python tools/build_relief.py [mundo ...]
Solo usa la librería estándar. De los archivos de cientos de MB baja únicamente las filas necesarias.
Formato: 'RLF1', ancho u16, alto u16, metros por unidad f32; luego gzip de las diferencias entre
vecinos (int16 en zigzag, primero todos los bytes bajos y después todos los altos).
La columna 0 es la longitud −180° y la fila 0, el polo norte.
"""
import array
import gzip
import math
import struct
import sys
import urllib.request
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from pathlib import Path

from build_data import RAW, ROOT, fetch

OUT = ROOT / "public/relief"
PDS = "https://pds-geosciences.wustl.edu/"
USGS = "https://planetarymaps.usgs.gov/mosaic/"
NOAA = ("https://gis.ngdc.noaa.gov/arcgis/rest/services/DEM_mosaics/DEM_global_mosaic/ImageServer/exportImage"
        "?bbox=-180,-90,180,90&bboxSR=4326&imageSR=4326&size=4096,2048&format=tiff&pixelType=S16"
        "&interpolation=RSP_BilinearInterpolation&f=image")
# mundo: (url, tipo, ancho final, metros por unidad en origen, metros por unidad guardada, máximo creíble en m)
WORLDS = {
    "earth": (NOAA, "tif", 4096, 1, 10, 11000),
    "moon": (PDS + "lro/lro-l-lola-3-rdr-v1/lrolol_1xxx/data/lola_gdr/cylindrical/img/ldem_16.img", "<img", 4096, 0.5, 5, 11000),
    "mars": (PDS + "mgs/mgs-m-mola-5-megdr-l3-v1/mgsl_300x/meg016/megt90n000eb.img", ">img", 4096, 1, 8, 22000),
    "venus": (USGS + "Venus_Magellan_Topography_Global_4641m_v02.tif", "tif", 2048, 1, 8, 12000),
    "mercury": (USGS + "Mercury_Messenger_USGS_DEM_Global_665m_v2.tif", "remote", 2048, 0.5, 5, 6000),
    "pluto": (USGS + "Pluto_NewHorizons_Global_DEM_300m_Jul2017_16bit.tif", "remote", 2048, 1, 4, 7000),
    "charon": (USGS + "Charon_NewHorizons_Global_DEM_300m_Jul2017_16bit.tif", "remote", 1024, 1, 5, 15000),
}


def part(url, a, b):
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, headers={"Range": f"bytes={a}-{b}", "User-Agent": "space-game-data-builder/1.0"})
            with urllib.request.urlopen(req, timeout=60) as r:
                if r.status != 206:
                    raise ValueError("el servidor no entrega partes")
                return r.read()
        except Exception:
            if attempt == 3:
                raise


def tiff(read):
    """Ancho, alto y desplazamiento de cada fila de un TIFF de 16 bits sin comprimir."""
    e = "<" if read(0, 1) == b"II" else ">"
    ifd = struct.unpack(e + "I", read(4, 7))[0]
    n = struct.unpack(e + "H", read(ifd, ifd + 1))[0]
    d, tags = read(ifd + 2, ifd + 1 + n * 12), {}
    for i in range(n):
        tag, kind, count = struct.unpack_from(e + "HHI", d, i * 12)
        size = {3: 2, 4: 4}.get(kind)
        if size:
            fmt = e + str(count) + ("H" if kind == 3 else "I")
            tags[tag] = struct.unpack(fmt, d[i * 12 + 8:i * 12 + 8 + size * count] if size * count <= 4 else
                                      read(*(lambda o: (o, o + size * count - 1))(struct.unpack_from(e + "I", d, i * 12 + 8)[0])))
    assert tags[258][0] == 16 and tags.get(259, (1,))[0] == 1, "TIFF comprimido o con otro formato"
    w, h, tiled = tags[256][0], tags[257][0], 322 in tags
    if tiled:
        return e, w, h, tags
    per = tags.get(278, (h,))[0]
    return e, w, h, [tags[273][y // per] + (y % per) * w * 2 for y in range(h)]


def samples(raw, big):
    a = array.array("h", raw)
    if big != (sys.byteorder == "big"):
        a.byteswap()
    return a


def rows_of(name):
    """Devuelve ancho, alto, función fila(y) y desfase de columnas (los .img empiezan en longitud 0°)."""
    url, kind, w, *_ = WORLDS[name]
    if kind == "remote":
        folder = RAW / f"relief_{name}"
        folder.mkdir(parents=True, exist_ok=True)
        e, sw, sh, off = tiff(lambda a, b: part(url, a, b))
        need = sorted({min(sh - 1, int((y + 0.5) * sh / (w // 2))) for y in range(w // 2)})

        def get(y):
            f = folder / f"{y}.row"
            if not f.exists() or f.stat().st_size != sw * 2:
                f.write_bytes(part(url, off[y], off[y] + sw * 2 - 1))
        with ThreadPoolExecutor(12) as ex:
            list(ex.map(get, need))
        return sw, sh, lambda y: samples((folder / f"{y}.row").read_bytes(), e == ">"), 0 if name == "charon" else sw // 2  # Mercurio y Plutón empiezan en 0°
    data = fetch(f"relief_{name}.{'tif' if kind == 'tif' else 'img'}", url).read_bytes()
    if kind == "tif":
        e, sw, sh, off = tiff(lambda a, b: data[a:b + 1])
        if isinstance(off, dict):  # en mosaicos
            t, tw, th = off, off[322][0], off[323][0]
            across = (sw + tw - 1) // tw

            def row(y):
                out = array.array("h")
                for c in range(across):
                    o = t[324][y // th * across + c] + (y % th) * tw * 2
                    out.extend(samples(data[o:o + tw * 2], e == ">"))
                return out[:sw]
            return sw, sh, row, 0
        return sw, sh, lambda y: samples(data[off[y]:off[y] + sw * 2], e == ">"), 0
    sh = int(math.sqrt(len(data) / 4))
    sw = sh * 2
    return sw, sh, lambda y: samples(data[y * sw * 2:(y + 1) * sw * 2], kind[0] == ">"), sw // 2


def build(name):
    _, _, w, unit, q, limit = WORLDS[name]
    h = w // 2
    sw, sh, row, shift = rows_of(name)
    k, sx, cache = unit / q, sw / w, {}
    lim = limit / unit
    step = max(1, round(sx))

    def line(y):
        """Fila del origen llevada al ancho final: promedio si achica mucho, interpolación si no."""
        y = min(max(y, 0), sh - 1)
        if y not in cache:
            r = [v if -lim <= v <= lim else 0 for v in row(y)]
            r = r[shift:] + r[:shift]
            if step >= 3:
                cache[y] = [sum(r[a:a + step]) / len(r[a:a + step]) for a in (min(int(x * sx), sw - 1) for x in range(w))]
            elif sw == w:
                cache[y] = r
            else:
                out = []
                for x in range(w):
                    p = (x + 0.5) * sx - 0.5
                    i = math.floor(p)
                    f = p - i
                    out.append(r[i % sw] * (1 - f) + r[(i + 1) % sw] * f)
                cache[y] = out
        return cache[y]

    lo, hi, low, high = 1e9, -1e9, bytearray(), bytearray()
    for y in range(h):
        p = (y + 0.5) * sh / h - 0.5
        if step >= 3 or sh == h:
            cur = line(min(sh - 1, int((y + 0.5) * sh / h)))
        else:
            i = math.floor(p)
            a, b, f = line(i), line(i + 1), p - i
            cur = [u * (1 - f) + v * f for u, v in zip(a, b)]
            for old in [c for c in cache if c < i]:
                del cache[old]
        if len(cache) > 8:
            cache.clear()
        cur = [round(v * k) for v in cur]
        lo, hi, prev = min(lo, min(cur)), max(hi, max(cur)), 0
        for v in cur:
            d = v - prev
            prev = v
            z = (d << 1) ^ (d >> 31)
            low.append(z & 255)
            high.append((z >> 8) & 255)
    OUT.mkdir(parents=True, exist_ok=True)
    out = b"RLF1" + struct.pack("<HHf", w, h, q) + gzip.compress(bytes(low + high), 9, mtime=0)
    (OUT / f"{name}.bin").write_bytes(out)
    return f"{name}: origen {sw}x{sh} · {w}x{h} · de {lo * q} a {hi * q} m · {len(out) / 1e6:.2f} MB"


if __name__ == "__main__":
    names = sys.argv[1:] or list(WORLDS)
    with ProcessPoolExecutor(4) as pool:
        for job in [pool.submit(build, n) for n in names]:
            try:
                print(job.result(), flush=True)
            except Exception as err:
                print("AVISO:", repr(err), flush=True)
