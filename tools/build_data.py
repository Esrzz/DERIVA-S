"""Descarga los catálogos reales y los convierte a los formatos que lee el juego.

Uso:  python tools/build_data.py [--refresh]
Solo usa la librería estándar. Las descargas quedan en data_raw/ (caché);
--refresh las vuelve a bajar (por ejemplo, para actualizar posiciones).

Marco de coordenadas del juego: eclíptica J2000 con +Y = norte eclíptico.
    mundo = (x_ecl, z_ecl, -y_ecl)
"""
import base64
import csv
import datetime
import io
import json
import math
import re
import struct
import sys
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW, OUT, TEX = ROOT / "data_raw", ROOT / "public/data", ROOT / "public/textures"
REFRESH = "--refresh" in sys.argv
PC_LY = 3.261563777
OBLIQUITY = math.radians(23.4392911)
TODAY_JD = datetime.date.today().toordinal() + 1721424.5


def fetch(name, url, params=None, folder=RAW, magic=None):
    path = folder / name
    if path.exists() and not REFRESH:
        return path
    if params:
        url += "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"User-Agent": "space-game-data-builder/1.0"})
    for attempt in range(4):
        try:
            data = urllib.request.urlopen(req, timeout=120).read()
            if magic and not data.startswith(magic):
                raise ValueError(f"respuesta inesperada: {data[:80]!r}")
            path.write_bytes(data)
            print(f"  {name}: {len(data) / 1e6:.2f} MB", flush=True)
            return path
        except Exception as err:
            if attempt == 3:
                raise RuntimeError(f"No se pudo bajar {name}: {err}") from err


def eq_to_world(x, y, z):
    c, s = math.cos(OBLIQUITY), math.sin(OBLIQUITY)
    return x, -y * s + z * c, -(y * c + z * s)


def num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


# ---------------------------------------------------------------- estrellas
def star_temperature(ci, spect):
    """Ballesteros (2012) a partir de B-V; si falta, la clase espectral."""
    if ci is not None:
        ci = max(-0.38, min(ci, 2.6))
        return 4600 * (1 / (0.92 * ci + 1.7) + 1 / (0.92 * ci + 0.62))
    return {"O": 35000, "B": 17000, "A": 8700, "F": 6700, "G": 5600, "K": 4500,
            "M": 3200, "D": 10000, "L": 1900, "T": 1200}.get((spect or "G")[0], 5500)


GREEK = dict(zip("Alp Bet Gam Del Eps Zet Eta The Iot Kap Lam Mu Nu Xi Omi Pi Rho Sig Tau Ups Phi Chi Psi Ome".split(),
                 "αβγδεζηθικλμνξοπρστυφχψω"))


def star_name(r):
    if r["proper"]:
        return r["proper"]
    if r["bayer"]:
        return f'{GREEK.get(r["bayer"][:3].strip("-"), r["bayer"])}{r["bayer"][3:]} {r["con"]}'
    if r["flam"]:
        return f'{r["flam"]} {r["con"]}'
    for key, prefix in (("gl", ""), ("hd", "HD "), ("hip", "HIP ")):
        if r[key]:
            return prefix + r[key]
    return "HYG " + r["id"]


def build_stars(hyg_path, exo_path):
    stars, by_hip, grid, proper = [], {}, {}, []
    dropped = 0

    def add(name, spect, eq, absmag, temp):
        stars.append((name, spect, *eq_to_world(*eq), absmag, temp))
        return len(stars) - 1

    with open(hyg_path, encoding="utf-8") as fh:
        for r in csv.DictReader(fh):
            dist = float(r["dist"])
            if dist >= 100000:  # HYG marca así las paralajes desconocidas
                dropped += 1
                continue
            # HYG pone al Sol a 1 UA del origen; acá es exactamente el origen.
            xyz = [0.0] * 3 if r["id"] == "0" else [float(r[k]) * PC_LY for k in "xyz"]
            i = add(star_name(r), r["spect"], xyz,
                    float(r["absmag"]), star_temperature(num(r["ci"]), r["spect"]))
            if r["hip"]:
                by_hip[r["hip"]] = i
            if r["proper"]:
                proper.append(i)
            ra, dec = float(r["ra"]) * 15, float(r["dec"])
            grid.setdefault((int(ra) % 360, math.floor(dec)), []).append((ra, dec, dist, i))
    n_hyg = len(stars)

    hosts, no_dist = {}, set()
    with open(exo_path, encoding="utf-8") as fh:
        for r in csv.DictReader(fh):
            if num(r["sy_dist"]) is None:
                no_dist.add(r["hostname"])
                continue
            hosts.setdefault(r["hostname"], []).append(r)

    systems, matched = {}, 0
    for host, rows in hosts.items():
        r = rows[0]
        ra, dec, dist = float(r["ra"]), float(r["dec"]), float(r["sy_dist"])
        teff, rad, mass = num(r["st_teff"]), num(r["st_rad"]), num(r["st_mass"])
        hip = r["hip_name"].replace("HIP", "").split()
        idx = by_hip.get(hip[0]) if hip else None
        if idx is None:
            best = 0.01
            for gx in (-1, 0, 1):
                for gy in (-1, 0, 1):
                    for sra, sdec, sd, si in grid.get(((int(ra) + gx) % 360, math.floor(dec) + gy), ()):
                        sep = math.hypot((sra - ra) * math.cos(math.radians(dec)), sdec - dec)
                        if sep < best and abs(sd - dist) < 0.2 * dist:
                            best, idx = sep, si
        if idx is not None:
            matched += 1
        else:
            vmag = num(r["sy_vmag"])
            if vmag is not None:
                absmag = vmag - 5 * math.log10(dist / 10)
            elif teff and rad:
                absmag = 4.74 - 2.5 * math.log10(rad ** 2 * (teff / 5772) ** 4)
            else:
                absmag = 10.0
            a, d = math.radians(ra), math.radians(dec)
            eq = [dist * PC_LY * v for v in (math.cos(d) * math.cos(a), math.cos(d) * math.sin(a), math.sin(d))]
            idx = add(host, r["st_spectype"], eq, absmag, teff or 5000)
        planets = []
        for p in rows:
            period, axis = num(p["pl_orbper"]), num(p["pl_orbsmax"])
            m = mass or 1.0
            if axis is None and period:
                axis = (m * (period / 365.25) ** 2) ** (1 / 3)
            if axis is None:
                continue
            period = period or 365.25 * math.sqrt(axis ** 3 / m)
            planets.append({"n": p["pl_name"], "a": axis, "p": period, "e": min(num(p["pl_orbeccen"]) or 0, 0.95),
                            # lim distinto de 0: es solo un límite, no una medición
                            "r": None if p["pl_radelim"] in ("1", "-1") else num(p["pl_rade"]),
                            "m": None if p["pl_bmasselim"] in ("1", "-1") else num(p["pl_bmasse"]), 
                            # c: r = radio calculado, m = masa calculada, i = masa mínima
                            "c": ("r" if "CALCULATED" in p["pl_rade_reflink"].upper() else "") + {"M-R relationship": "m", "Msini": "i"}.get(p["pl_bmassprov"], ""), "t": num(p["pl_eqt"]),
                            "y": p["disc_year"], "d": p["discoverymethod"]})
        if planets:
            entry = systems.setdefault(str(idx), {"host": host, "teff": teff, "rad": rad, "mass": mass, "planets": []})
            entry["planets"] += planets
    for s in systems.values():
        s["planets"].sort(key=lambda p: p["a"])

    with open(OUT / "stars.bin", "wb") as fh:
        for s in stars:
            fh.write(struct.pack("<5f", *s[2:]))
    (OUT / "stars.txt").write_text("\n".join(f"{s[0]}\t{s[1]}" for s in stars), encoding="utf-8")
    (OUT / "exoplanets.json").write_text(json.dumps(systems, separators=(",", ":")), encoding="utf-8")
    info = {"hyg": n_hyg, "sinParalaje": dropped, "extraExo": len(stars) - n_hyg, "sistemas": len(systems),
            "exoplanetas": sum(len(s["planets"]) for s in systems.values()), "hostsEnHyg": matched,
            "hostsSinDistancia": len(no_dist)}
    return info, proper


# ----------------------------------------------------------- sistema solar
# clave: (nombre, id Horizons, padre, radio km, color, período sidéreo en días o None)
BODIES = {
    "mercury": ("Mercurio", "199", "sun", 2439.7, "#9c8f84", None),
    "venus": ("Venus", "299", "sun", 6051.8, "#e8d3a2", None),
    "earth": ("Tierra", "399", "sun", 6371.0, "#5b87c7", None),
    "mars": ("Marte", "499", "sun", 3389.5, "#c96f45", None),
    "ceres": ("Ceres", "1;", "sun", 469.7, "#8d8780", None),
    "jupiter": ("Júpiter", "599", "sun", 69911.0, "#d0a985", None),
    "saturn": ("Saturno", "699", "sun", 58232.0, "#e3cf9f", None),
    "uranus": ("Urano", "799", "sun", 25362.0, "#a7dde2", None),
    "neptune": ("Neptuno", "899", "sun", 24622.0, "#6f9be0", None),
    "pluto": ("Plutón", "999", "sun", 1188.3, "#cdb59b", None),
    "haumea": ("Haumea", "136108;", "sun", 780.0, "#d8d8d8", None),
    "makemake": ("Makemake", "136472;", "sun", 715.0, "#c99f82", None),
    "eris": ("Eris", "136199;", "sun", 1163.0, "#dedede", None),
    "sedna": ("Sedna", "90377;", "sun", 498.0, "#b5533c", None),
    "moon": ("Luna", "301", "earth", 1737.4, "#b8b4ae", 27.321661),
    "phobos": ("Fobos", "401", "mars", 11.1, "#8c7f73", 0.318910),
    "deimos": ("Deimos", "402", "mars", 6.2, "#a3968a", 1.262441),
    "io": ("Ío", "501", "jupiter", 1821.6, "#e6d36a", 1.769138),
    "europa": ("Europa", "502", "jupiter", 1560.8, "#cfc0a5", 3.551181),
    "ganymede": ("Ganímedes", "503", "jupiter", 2634.1, "#a3968a", 7.154553),
    "callisto": ("Calisto", "504", "jupiter", 2410.3, "#7d7066", 16.689017),
    "mimas": ("Mimas", "601", "saturn", 198.2, "#c8c8c8", 0.942422),
    "enceladus": ("Encélado", "602", "saturn", 252.1, "#f2f6f8", 1.370218),
    "tethys": ("Tetis", "603", "saturn", 531.1, "#dcdcd8", 1.887802),
    "dione": ("Dione", "604", "saturn", 561.4, "#cfcfcb", 2.736915),
    "rhea": ("Rea", "605", "saturn", 763.8, "#c9c6c0", 4.517500),
    "titan": ("Titán", "606", "saturn", 2574.7, "#dfa44c", 15.945421),
    "iapetus": ("Jápeto", "608", "saturn", 734.5, "#a8987f", 79.3301825),
    "ariel": ("Ariel", "701", "uranus", 578.9, "#bdb9b3", 2.520379),
    "umbriel": ("Umbriel", "702", "uranus", 584.7, "#77736f", 4.144177),
    "titania": ("Titania", "703", "uranus", 788.4, "#b5a99c", 8.705872),
    "oberon": ("Oberón", "704", "uranus", 761.4, "#a5958a", 13.463239),
    "miranda": ("Miranda", "705", "uranus", 235.8, "#b8b8b8", 1.413479),
    "triton": ("Tritón", "801", "neptune", 1353.4, "#d8c3b8", 5.876854),
    "proteus": ("Proteo", "808", "neptune", 210.0, "#77716c", 1.122315),
    "charon": ("Caronte", "901", "pluto", 606.0, "#9f958d", 6.387223),
}
CENTER = {"sun": "10", "earth": "399", "mars": "499", "jupiter": "599", "saturn": "699",
          "uranus": "799", "neptune": "899", "pluto": "999"}


def fetch_elements(key):
    _, hid, parent, *_ = BODIES[key]
    return fetch(f"hz_{key}.txt", "https://ssd.jpl.nasa.gov/api/horizons.api", {
        "format": "text", "COMMAND": f"'{hid}'", "CENTER": f"'500@{CENTER[parent]}'",
        "EPHEM_TYPE": "ELEMENTS", "REF_PLANE": "ECLIPTIC", "OUT_UNITS": "KM-D",
        "TLIST": f"'{TODAY_JD}'", "OBJ_DATA": "NO", "CSV_FORMAT": "YES"})


def build_solar(paths):
    out = []
    for key, path in paths.items():
        text = path.read_text()
        if "$$SOE" not in text:
            raise RuntimeError(f"Horizons no devolvió elementos para {key}:\n{text[:600]}")
        v = [c.strip() for c in text.split("$$SOE")[1].split("$$EOE")[0].strip().split(",")]
        ec, _, inc, node, peri, _, _, ma, _, a, _, period = map(float, v[2:14])
        name, _, parent, radius, color, sidereal = BODIES[key]
        # El período osculante de una luna oscila; el sidéreo medio evita que derive.
        out.append({"id": key, "name": name, "parent": parent, "radius": radius, "color": color,
                    "a": a, "e": ec, "i": inc, "node": node, "peri": peri, "m0": ma,
                    "epoch": float(v[0]), "period": sidereal or period})
    (OUT / "solar.json").write_text(json.dumps(out, ensure_ascii=False, indent=0), encoding="utf-8")
    return len(out)


def build_small(ast_path, com_path):
    n = {}
    with open(OUT / "small.bin", "wb") as fh:
        for kind, path in enumerate((ast_path, com_path)):
            doc = json.loads(path.read_text())
            f = {k: i for i, k in enumerate(doc["fields"])}
            for row in doc["data"]:
                vals = [num(row[f[k]]) for k in ("a", "e", "i", "om", "w", "ma", "epoch")]
                if None in vals or vals[0] <= 0 or vals[1] >= 0.985:
                    continue
                a, e, i, om, w, ma, epoch = vals
                motion = 360 / (365.256898 * a ** 1.5)
                ma = (ma + motion * (TODAY_JD - epoch)) % 360
                fh.write(struct.pack("<8f", a, e, *map(math.radians, (i, om, w, ma, motion)), kind))
                n[kind] = n.get(kind, 0) + 1
    return n


# ---------------------------------------------------------------- cúmulos
HEASARC = "https://heasarc.gsfc.nasa.gov/xamin/vo/tap/sync"
SIZES = {"double": (8, ">d"), "float": (4, ">f"), "int": (4, ">i"), "short": (2, ">h"), "long": (8, ">q")}


def tap(query):
    return {"REQUEST": "doQuery", "LANG": "ADQL", "FORMAT": "votable", "QUERY": query}


def read_votable(path):
    """Lector mínimo de VOTable BINARY: devuelve una lista de diccionarios."""
    text = path.read_text(encoding="utf-8")
    if 'value="ERROR"' in text:
        raise RuntimeError(f"HEASARC rechazó la consulta: {text[-600:]}")
    fields = [(re.search(r'name="([^"]+)"', f)[1], re.search(r'datatype="([^"]+)"', f)[1], re.search(r'arraysize="([^"]+)"', f))
              for f in re.findall(r"<FIELD[^>]*>", text)]
    data = base64.b64decode(re.search(r"<STREAM[^>]*>(.*?)</STREAM>", text, re.S)[1])
    pos, rows = 0, []
    while pos < len(data):
        row = {}
        for name, kind, size in fields:
            if kind == "char":
                if size and "*" in size[1]:
                    n = struct.unpack_from(">i", data, pos)[0]
                    pos += 4
                else:
                    n = int(size[1]) if size else 1
                row[name] = data[pos:pos + n].decode("latin-1").strip("\0 ")
                pos += n
            else:
                n, fmt = SIZES[kind]
                v = struct.unpack_from(fmt, data, pos)[0]
                row[name] = None if v != v else v
                pos += n
        rows.append(row)
    return rows


def build_clusters(open_path, glob_path):
    out, skipped = [], 0

    def add(name, alt, r, ly, radius, kind, age, mag, extra):
        a, d = math.radians(r["ra"]), math.radians(r["dec"])
        p = eq_to_world(ly * math.cos(d) * math.cos(a), ly * math.cos(d) * math.sin(a), ly * math.sin(d))
        out.append([name, alt, *(round(v, 2) for v in p), round(radius, 2), kind, age, mag, extra])

    for r in read_votable(open_path):
        dist, diam = r["distance"], r["apparent_diameter"]
        # D: dudoso · N y NF: inexistente o no encontrado · G: posible globular
        if not dist or dist <= 0 or r["type_flag"] in ("D", "N", "NF", "G"):
            skipped += 1
            continue
        ly = dist * PC_LY
        # Sin diámetro medido se supone un radio típico de 8 años luz
        radius = math.radians((diam or 0) / 120) * ly or 8
        add(r["name"], "", r, ly, min(max(radius, 1.5), 120), 0, r["log_age"] or None, None, r["trumpler_type"] or None)
    for r in read_votable(glob_path):
        kpc = r["helio_distance"]
        if not kpc:
            skipped += 1
            continue
        ly = kpc * 1000 * PC_LY
        add(r["name"], r["alt_name"], r, ly, math.radians((r["half_light_radius"] or 1) / 60) * ly, 1, None, r["abs_vmag"], r["metallicity"])
    (OUT / "clusters.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return {"abiertos": sum(c[6] == 0 for c in out), "globulares": sum(c[6] == 1 for c in out), "omitidos": skipped}


# ---------------------------------------------------------------- texturas
def usgs(system, body, layer, w):
    return (f"{body}.jpg", "https://planetarymaps.usgs.gov/cgi-bin/mapserv", {
        "map": f"/maps/{system}{body}_simp_cyl.map", "SERVICE": "WMS", "VERSION": "1.1.1", "REQUEST": "GetMap",
        "LAYERS": layer, "STYLES": "", "SRS": "EPSG:4326", "BBOX": "-180,-90,180,90",
        "WIDTH": w, "HEIGHT": w // 2, "FORMAT": "image/jpeg"})


NASA = "https://assets.science.nasa.gov/"
SVS = NASA + "dynamicimage/assets/science/cds/svs/a000000/a004700/a004720/"
TEXTURES = [
    ("moon.jpg", SVS + "lroc_color_poles_4k.tif", {"w": 4096}),
    ("earth.jpg", NASA + "content/dam/science/esd/eo/images/bmng/bmng-topography-bathymetry/december/"
                         "world.topo.bathy.200412.3x5400x2700.jpg", None),
    ("moon_height.jpg", SVS + "ldem_16_uint.tif", {"w": 4096}),
    usgs("mercury/", "mercury", "MESSENGER", 2048),
    usgs("mars/", "mars", "MDIM21_color", 4096),
    usgs("jupiter/", "jupiter", "CASSINI", 2048),
    usgs("jupiter/", "io", "SSI_VGR_color", 2048),
    usgs("jupiter/", "europa", "GALILEO_VOYAGER", 2048),
    usgs("jupiter/", "ganymede", "GALILEO_VOYAGER", 2048),
    usgs("jupiter/", "callisto", "GALILEO_VOYAGER", 2048),
    usgs("saturn/", "mimas", "CASSINI_MIMAS_MOSAIC", 1024),
    usgs("saturn/", "enceladus", "CASSINI", 2048),
    usgs("saturn/", "tethys", "CASSINI", 1024),
    usgs("saturn/", "dione", "CASSINI_VOYAGER", 1024),
    usgs("saturn/", "rhea", "CASSINI_VOYAGER", 1024),
    usgs("saturn/", "iapetus", "CASSINI_VOYAGER", 1024),
    usgs("neptune/", "triton", "TRITON_VOYAGER2", 1024),
    usgs("pluto/", "pluto", "NEWHORIZONS_PLUTO_MOSAIC", 2048),
    usgs("pluto/", "charon", "NEWHORIZONS_CHARON_MOSAIC", 1024),
]

EXO_COLUMNS = ("pl_name,hostname,hip_name,ra,dec,sy_dist,sy_vmag,pl_orbper,pl_orbsmax,pl_rade,pl_bmasse,"
               "pl_orbeccen,pl_eqt,st_teff,st_rad,st_mass,st_spectype,disc_year,discoverymethod,"
               "pl_bmasselim,pl_radelim,pl_bmassprov,pl_rade_reflink")
SBDB = "https://ssd-api.jpl.nasa.gov/sbdb_query.api"
SB_FIELDS = "full_name,a,e,i,om,w,ma,epoch,H,class"


def main():
    for d in (RAW, OUT, TEX):
        d.mkdir(parents=True, exist_ok=True)
    print("Descargando...", flush=True)
    with ThreadPoolExecutor(4) as jpl, ThreadPoolExecutor(8) as web:
        hyg = web.submit(fetch, "hyg_v41.csv", "https://raw.githubusercontent.com/astronexus/HYG-Database/"
                                               "main/hyg/CURRENT/hygdata_v41.csv")
        exo = web.submit(fetch, "exoplanets.csv", "https://exoplanetarchive.ipac.caltech.edu/TAP/sync",
                         {"query": f"select {EXO_COLUMNS} from pscomppars", "format": "csv"})
        ast = web.submit(fetch, "asteroids.json", SBDB, {"fields": SB_FIELDS, "sb-kind": "a",
                                                         "sb-cdata": '{"AND":["H|LT|13"]}'})
        com = web.submit(fetch, "comets.json", SBDB, {"fields": SB_FIELDS, "sb-kind": "c"})
        ocl = web.submit(fetch, "openclust.xml", HEASARC, tap("select name,ra,dec,type_flag,apparent_diameter,distance,log_age,trumpler_type from openclust"))
        gcl = web.submit(fetch, "globclust.xml", HEASARC, tap("select name,alt_name,ra,dec,helio_distance,half_light_radius,abs_vmag,metallicity from globclust"))
        tex = [web.submit(fetch, n, u, p, TEX, b"\xff\xd8") for n, u, p in TEXTURES]
        hz = {k: jpl.submit(fetch_elements, k) for k in BODIES}
        paths = {k: f.result() for k, f in hz.items()}
        failed = [str(f.exception()) for f in tex if f.exception()]
        hyg, exo, ast, com, ocl, gcl = (f.result() for f in (hyg, exo, ast, com, ocl, gcl))
    print("Procesando...", flush=True)
    info, proper = build_stars(hyg, exo)
    info["cuerpos"] = build_solar(paths)
    info["cumulos"] = build_clusters(ocl, gcl)
    info["menores"] = build_small(ast, com)
    (OUT / "meta.json").write_text(json.dumps({"epoch": TODAY_JD, "proper": proper, "counts": info}))
    print(json.dumps(info, indent=2, ensure_ascii=False))
    for f in failed:
        print("AVISO textura:", f)


if __name__ == "__main__":
    main()
