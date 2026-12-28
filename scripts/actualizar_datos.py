#!/usr/bin/env python3
"""Baja capas de BA Data (datos abiertos de la Ciudad de Buenos Aires) y las deja
livianas en data/ para que el sitio las muestre. Solo usa la biblioteca estándar.

Lo corre GitHub Actions (.github/workflows/datos.yml). Si una capa falla, deja la
versión anterior y sigue con las demás.
"""
import csv, datetime, io, json, os, re, sys, urllib.request

API = "https://data.buenosaires.gob.ar/api/3/action/package_show?id="
DATA = os.path.join(os.path.dirname(__file__), "..", "data")
UA = {"User-Agent": "ba-en-capas/1.0 (datos abiertos)"}

# id de dataset en BA Data, palabra para elegir el recurso, capa, tema, campos de nombre y dirección
# (dataset en BA Data, pista para elegir el archivo, id de capa, tema, nombre visible,
#  campos para el nombre, campos para la dirección, campos para un dato extra)
# "a+b" junta dos campos, por ejemplo calle y altura.
CAPAS = [
    ("subte-estaciones", "estaciones_de_subte", "subte", "Transporte", "Estaciones de subte", ["estacion"], ["linea"], []),
    ("estaciones-ferrocarril", "estaciones", "tren", "Transporte", "Estaciones de tren", ["nombre"], ["linea"], ["ramal"]),
    ("estaciones-bicicletas-publicas", "", "ecobici", "Transporte", "Estaciones de Ecobici", ["nombre"], ["direccion"], ["anclajes"]),
    ("hospitales", "hospitales", "hospitales", "Salud", "Hospitales públicos", ["nombre"], ["dirreccion", "direccion"], ["tipo", "especialid"]),
    ("centros-salud-accion-comunitaria-cesac", "cesac", "cesac", "Salud", "Centros de salud (CeSAC)", ["nombre"], ["direccion"], ["especialid"]),
    ("farmacias", "", "farmacias", "Salud", "Farmacias", ["nombre", "razon_social"], ["calle_nomb+altura", "direccion"], []),
    ("establecimientos-educativos", "", "escuelas", "Gente", "Escuelas", ["nombre"], ["dirreccion", "direccion"], ["nivel_moda", "gestion"]),
    ("bibliotecas", "", "bibliotecas", "Gente", "Bibliotecas", ["nombre"], ["dirreccion", "direccion"], ["tipo"]),
    ("espacios-verdes", "", "verdes", "Ambiente", "Espacios verdes", ["nombre", "nom_mapa"], ["ubicacion"], ["clasificac"]),
    ("puntos-verdes", "", "puntosverdes", "Ambiente", "Puntos verdes (reciclaje)", ["nombre"], ["direccion"], ["materiales"]),
    ("comisarias-policia-ciudad", "", "comisarias", "Seguridad", "Comisarías", ["nombre"], ["direccion", "calle+altura"], []),
]

def get(url, binary=False):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=120) as r:
        b = r.read()
    return b if binary else b.decode("utf-8-sig", "replace")

def recursos(ds):
    return json.loads(get(API + ds))["result"]["resources"]

def elegir(res, pista):
    def ok(r, fmt):
        u = (r.get("url") or "").lower()
        return (fmt in (r.get("format") or "").lower() or u.endswith("." + fmt)) and (not pista or pista in u)
    for fmt in ("geojson", "json", "csv"):
        for r in res:
            if ok(r, fmt) and not (r.get("url") or "").lower().endswith((".zip", ".xlsx")):
                return r["url"], ("geojson" if fmt in ("geojson", "json") else "csv")
    return None, None

def campo(props, nombres):
    low = {k.lower(): v for k, v in props.items()}
    for n in nombres:
        partes = [low.get(p.lower()) for p in n.split("+")]
        partes = [str(v).strip() for v in partes if v not in (None, "") and str(v).strip() not in ("", "0")]
        if partes:
            return re.sub(r"\s+", " ", " ".join(partes))
    return ""

def centro(geom):
    t, c = geom.get("type"), geom.get("coordinates")
    if t == "Point":
        return c[0], c[1]
    pts = []
    def junta(x):
        if isinstance(x[0], (int, float)):
            pts.append(x)
        else:
            for y in x:
                junta(y)
    junta(c)
    if not pts:
        return None
    return sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)

def num(v):
    try:
        return float(str(v).replace(",", "."))
    except (TypeError, ValueError):
        return None

def desde_csv(txt):
    filas = list(csv.DictReader(io.StringIO(txt), delimiter=";" if txt.count(";") > txt.count(",") else ","))
    out = []
    for f in filas:
        low = {k.lower().strip(): v for k, v in f.items() if k}
        x = y = None
        for kx, ky in (("long", "lat"), ("longitud", "latitud"), ("lng", "lat"), ("lon", "lat"), ("x", "y")):
            if kx in low and ky in low:
                x, y = num(low[kx]), num(low[ky])
                break
        if x is None:
            m = re.search(r"POINT\s*\(\s*(-?[\d.]+)\s+(-?[\d.]+)", " ".join(str(v) for v in low.values()))
            if m:
                x, y = float(m.group(1)), float(m.group(2))
        if x is not None and y is not None:
            out.append(({k: v for k, v in f.items() if k}, (x, y)))
    return out

def dentro(x, y, anillo):
    c = False
    for (x1, y1), (x2, y2) in zip(anillo, anillo[1:] + anillo[:1]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            c = not c
    return c

def dist_borde(x, y, anillo):
    """Distancia aproximada en metros de un punto al borde de un anillo."""
    kx, ky = 91700.0, 110570.0
    best = float("inf")
    for (x1, y1), (x2, y2) in zip(anillo, anillo[1:] + anillo[:1]):
        ax, ay, bx, by, px, py = x1 * kx, y1 * ky, x2 * kx, y2 * ky, x * kx, y * ky
        dx, dy = bx - ax, by - ay
        t = 0 if dx == dy == 0 else max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
        best = min(best, ((px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2) ** 0.5)
    return best

def main():
    barrios = json.load(open(os.path.join(DATA, "barrios.geojson"), encoding="utf-8"))
    anillos = []
    for f in barrios["features"]:
        g = f["geometry"]
        polys = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
        anillos.append((f["properties"]["nombre"], [p[0] for p in polys]))
    man_path = os.path.join(DATA, "manifest.json")
    man = json.load(open(man_path, encoding="utf-8")) if os.path.exists(man_path) else {"capas": []}
    previas = {c["id"]: c for c in man["capas"]}
    stats = {n: {} for n, _ in anillos}
    stats_path = os.path.join(DATA, "barrios_stats.json")
    if os.path.exists(stats_path):
        for n, v in json.load(open(stats_path, encoding="utf-8")).items():
            stats.setdefault(n, {}).update(v)
    capas = []
    for ds, pista, cid, tema, etiqueta, fn, fd, fe in CAPAS:
        try:
            url, tipo = elegir(recursos(ds), pista)
            if not url:
                raise RuntimeError("sin recurso GeoJSON o CSV")
            if tipo == "geojson":
                gj = json.loads(get(url))
                items = [(f.get("properties") or {}, centro(f.get("geometry") or {})) for f in gj.get("features", [])]
            else:
                items = desde_csv(get(url))
            if items:
                print(f"     campos de {cid}: {sorted(items[0][0].keys())[:40]}")
            feats = []
            cuenta = {n: 0 for n, _ in anillos}
            for props, xy in items:
                if not xy:
                    continue
                x, y = xy
                if not (-58.6 < x < -58.2 and -34.75 < y < -34.5):
                    continue
                barrio = next((n for n, rs in anillos if any(dentro(x, y, r) for r in rs)), None)
                if not barrio:
                    # cae justo afuera de un contorno simplificado o entre dos barrios: se acepta
                    # hasta 300 m si la fuente dice que es de la Ciudad, y hasta 60 m si no lo dice
                    d, n = min((dist_borde(x, y, r), n) for n, rs in anillos for r in rs)
                    barrio = n if d < (300 if campo(props, ["barrio", "comuna"]) else 60) else None
                if not barrio:  # fuera de la Ciudad (por ejemplo, estaciones del conurbano)
                    continue
                cuenta[barrio] += 1
                feats.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [round(x, 5), round(y, 5)]},
                              "properties": {k: v for k, v in (("n", campo(props, fn)[:90]), ("d", campo(props, fd)[:90]),
                                                                 ("e", campo(props, fe)[:120])) if v}})
            if not feats:
                raise RuntimeError("0 puntos dentro de la Ciudad")
            json.dump({"type": "FeatureCollection", "features": feats},
                      open(os.path.join(DATA, cid + ".geojson"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
            for n in cuenta:
                stats[n][cid] = cuenta[n]
            capas.append({"id": cid, "tema": tema, "label": etiqueta, "archivo": cid + ".geojson", "n": len(feats),
                          "fuente": "https://data.buenosaires.gob.ar/dataset/" + ds})
            print(f"ok   {cid}: {len(feats)} puntos ({tipo})")
        except Exception as e:  # deja la versión anterior
            print(f"FALLA {cid}: {e}", file=sys.stderr)
            if cid in previas:
                capas.append(previas[cid])
    man["capas"] = capas
    man["actualizado"] = datetime.date.today().isoformat()
    json.dump(man, open(man_path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    json.dump(stats, open(stats_path, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))

if __name__ == "__main__":
    main()
