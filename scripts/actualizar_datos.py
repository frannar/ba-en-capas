#!/usr/bin/env python3
"""Baja datos abiertos de la Ciudad de Buenos Aires (BA Data) y los deja listos en data/.

Para cada capa puede:
  - "puntos": guardar los puntos para el mapa y contar cuántos hay por barrio;
  - "conteo": solo contar por barrio (para datasets enormes, como delitos o arbolado),
              y opcionalmente desglosar por una categoría (tipo de delito, rubro, etc.);
  - "suma":   sumar un campo numérico por barrio (por ejemplo, población por radio censal);
  - "mediana": mediana de un campo numérico por barrio (por ejemplo, precio de alquiler).

Lo corre GitHub Actions todos los lunes. Si una capa falla, queda la versión anterior.
Solo usa la biblioteca estándar de Python.
"""
import csv, datetime, io, json, math, os, re, statistics, sys, urllib.request

csv.field_size_limit(10**8)
API = "https://data.buenosaires.gob.ar/api/3/action/package_show?id="
DATA = os.path.join(os.path.dirname(__file__), "..", "data")
UA = {"User-Agent": "ba-en-capas/1.0 (datos abiertos)"}

NOMBRES = ["nombre", "name", "establecimiento", "nombre_est", "razon_social", "nom_mapa", "denominacion", "titulo", "estacion"]
DIRECCIONES = ["direccion", "dirreccion", "domicilio", "ubicacion", "calle_nomb+altura", "calle+altura",
               "calle_nombre+calle_altura", "calle+numero", "direccion_normalizada"]


def C(id, ds, tema, label, modo="puntos", pista="", n=None, d=None, e=None, grupo=None, campo=None, unidad=None, nota=None):
    return dict(id=id, ds=ds, tema=tema, label=label, modo=modo, pista=pista, n=n or [], d=d or [], e=e or [],
                grupo=grupo or [], campo=campo or [], unidad=unidad, nota=nota)


CAPAS = [
    # Gente
    C("poblacion", "informacion-censal-por-radio", "Gente", "Población", "suma",
      campo=["total_pob", "poblacion", "pob_total", "total_poblacion", "personas", "total", "pob"], unidad="habitantes",
      nota="Censo por radio censal"),
    C("escuelas", "establecimientos-educativos", "Educación", "Escuelas", n=["nombre"], d=["dirreccion", "direccion"], e=["nivel_moda", "gestion"]),
    C("universidades", "universidades", "Educación", "Universidades", n=["universidad", "nombre", "unidad_academica"], e=["unidad_academica", "regimen"]),
    C("bibliotecas", "bibliotecas", "Cultura", "Bibliotecas", e=["tipo"]),
    C("cultura", "espacios-culturales", "Cultura", "Espacios culturales", e=["funcion_principal", "subcategoria", "tipo"]),
    C("deporte", "polideportivos", "Deporte", "Polideportivos"),
    # Transporte
    C("subte", "subte-estaciones", "Transporte", "Estaciones de subte", pista="estaciones_de_subte", n=["estacion"], d=["linea"]),
    C("tren", "estaciones-ferrocarril", "Transporte", "Estaciones de tren", pista="estaciones_ferroviarias", d=["linea"], e=["ramal"]),
    C("colectivos", "colectivos-paradas", "Transporte", "Paradas de colectivo", "conteo", grupo=[]),
    C("ecobici", "estaciones-bicicletas-publicas", "Transporte", "Estaciones de Ecobici", e=["anclajes"]),
    # Salud
    C("hospitales", "hospitales", "Salud", "Hospitales públicos", pista="hospitales", e=["tipo", "especialid"]),
    C("cesac", "centros-salud-accion-comunitaria-cesac", "Salud", "Centros de salud (CeSAC)", pista="cesac", e=["especialid"]),
    C("farmacias", "farmacias", "Salud", "Farmacias"),
    # Comercio y economía
    C("gastronomia", "oferta-establecimientos-gastronomicos", "Comercio", "Locales gastronómicos", e=["categoria", "tipo"]),
    C("bancos", "bancos", "Comercio", "Bancos", n=["nombre", "banco", "entidad"]),
    C("cajeros", "cajeros-automaticos", "Comercio", "Cajeros automáticos", n=["banco", "nombre"], e=["red"]),
    C("usos", "relevamiento-usos-suelo", "Comercio", "Locales relevados (usos del suelo)", "conteo",
      grupo=["tipo2", "tipo1", "rubro", "uso"], nota="Relevamiento de usos del suelo 2022-2024; cada fila es un local o parcela"),
    C("locales_venta", "locales-en-venta", "Inmuebles", "Precio de locales en venta", "mediana",
      campo=["usdm2", "preciousd", "precio_usd", "precio"], unidad="USD por m²", nota="Avisos de venta, último año publicado"),
    # Ambiente
    C("verdes", "espacios-verdes", "Ambiente", "Espacios verdes", n=["nombre_ev", "nombre", "nom_mapa"], d=["ubicacion"], e=["tipo_ev", "clasificac"]),
    C("verde_m2", "espacios-verdes", "Ambiente", "Superficie verde", "suma", campo=["superficie", "area"], unidad="m²"),
    C("arboles", "arbolado-publico-lineal", "Ambiente", "Árboles en veredas", "conteo",
      grupo=["nombre_cientifico", "nombre_cie", "especie", "nombre_com"]),
    C("anegamiento", "sitios-posibles-anegamiento", "Ambiente", "Sitios con riesgo de anegamiento"),
    C("puntosverdes", "puntos-verdes", "Ambiente", "Puntos verdes (reciclaje)", pista=".geojson", e=["materiales"]),
    # Seguridad
    C("comisarias", "comisarias-policia-ciudad", "Seguridad", "Comisarías"),
    C("delitos", "delitos", "Seguridad", "Delitos denunciados", "conteo",
      grupo=["tipo", "tipo_delito", "subtipo", "delito"], nota="Último año publicado"),
]


def get(url):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=300) as r:
        return r.read().decode("utf-8-sig", "replace")


def elegir(res, pista):
    """Elige un recurso GeoJSON o CSV; si hay varios años, el más reciente."""
    cand = []
    for r in res:
        u = (r.get("url") or "").lower()
        f = (r.get("format") or "").lower()
        if u.endswith((".zip", ".xlsx", ".xls", ".shp", ".kml", ".pdf", ".docx")):
            continue
        tipo = "geojson" if ("geojson" in f or u.endswith((".geojson", ".json"))) else "csv" if ("csv" in f or u.endswith(".csv")) else None
        if not tipo:
            continue
        txt = u + " " + (r.get("name") or "").lower()
        anios = [int(a) for a in re.findall(r"(?<!\d)(20[0-3]\d)(?!\d)", txt)]
        cand.append(((pista in u.rsplit("/", 1)[-1]) if pista else True, max(anios) if anios else 0, tipo == "geojson", r["url"], tipo))
    if not cand:
        return None, None
    cand.sort(reverse=True)
    return cand[0][3], cand[0][4]


def low(props):
    return {str(k).lower().strip(): v for k, v in props.items() if k is not None}


def campo(props, nombres):
    lp = low(props)
    for n in nombres:
        partes = [lp.get(p) for p in n.split("+")]
        partes = [str(v).strip() for v in partes if v not in (None, "") and str(v).strip() not in ("", "0", "None")]
        if partes:
            return re.sub(r"\s+", " ", " ".join(partes))
    return ""


def num(v):
    if v in (None, ""):
        return None
    s = str(v).strip().replace("$", "").replace("USD", "").replace(" ", "")
    if re.match(r"^-?\d{1,3}(\.\d{3})+(,\d+)?$", s):
        s = s.replace(".", "").replace(",", ".")
    else:
        s = s.replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return None


def centro(geom):
    if not geom:
        return None
    t, c = geom.get("type"), geom.get("coordinates")
    if t == "Point":
        return (c[0], c[1]) if c else None
    pts = []
    def junta(x):
        if x and isinstance(x[0], (int, float)):
            pts.append(x)
        else:
            for y in x or []:
                junta(y)
    junta(c)
    return (sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)) if pts else None


PARES = (("long", "lat"), ("longitud", "latitud"), ("lng", "lat"), ("lon", "lat"), ("x", "y"),
         ("coord_x", "coord_y"), ("wgs84_lon", "wgs84_lat"), ("longitude", "latitude"))


def desde_csv(txt):
    muestra = txt[:5000]
    sep = ";" if muestra.count(";") > muestra.count(",") else ","
    out = []
    for f in csv.DictReader(io.StringIO(txt), delimiter=sep):
        lp = low(f)
        x = y = None
        for kx, ky in PARES:
            if kx in lp and ky in lp:
                x, y = num(lp[kx]), num(lp[ky])
                if x is not None and y is not None:
                    break
        if x is None or y is None:
            w = lp.get("wkt") or lp.get("geometry") or lp.get("geom") or ""
            if not w:
                w = next((str(v) for v in lp.values() if re.match(r"\s*(MULTI)?(POINT|POLYGON|LINESTRING)", str(v))), "")
            pares = re.findall(r"(-?\d+\.\d+)\s+(-?\d+\.\d+)", w)
            if pares:
                xs = [float(a) for a, _ in pares]; ys = [float(b) for _, b in pares]
                x, y = sum(xs) / len(xs), sum(ys) / len(ys)
        def arregla(v, ent):  # "-583.711.538" -> -58.3711538 (puntos de miles mal puestos)
            if v is None or abs(v) < 180:
                return v
            dig = re.sub(r"\D", "", str(v))
            return float(("-" if v < 0 else "") + dig[:ent] + "." + dig[ent:]) if len(dig) > ent else None
        if x is not None and y is not None:
            raw_x = next((lp[k] for k, _ in PARES if k in lp), None); raw_y = next((lp[k2] for _, k2 in PARES if k2 in lp), None)
            if abs(x) >= 180 or abs(y) >= 180:
                x, y = arregla(-abs(float(re.sub(r"[^\d]", "", str(raw_x)) or 0)), 2), arregla(-abs(float(re.sub(r"[^\d]", "", str(raw_y)) or 0)), 2)
        if x is not None and y is not None and -35 < x < -34 and -59 < y < -58:  # columnas al revés
            x, y = y, x
        out.append((f, (x, y) if x is not None and y is not None else None))
    return out


def dentro(x, y, anillo):
    c = False
    for (x1, y1), (x2, y2) in zip(anillo, anillo[1:] + anillo[:1]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            c = not c
    return c


def dist_borde(x, y, anillo):
    kx, ky = 91700.0, 110570.0
    best = float("inf")
    for (x1, y1), (x2, y2) in zip(anillo, anillo[1:] + anillo[:1]):
        ax, ay, bx, by, px, py = x1 * kx, y1 * ky, x2 * kx, y2 * ky, x * kx, y * ky
        dx, dy = bx - ax, by - ay
        t = 0 if dx == dy == 0 else max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
        best = min(best, ((px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2) ** 0.5)
    return best


def norma(t):
    t = str(t or "").upper().strip()
    for a, b in (("Á", "A"), ("É", "E"), ("Í", "I"), ("Ó", "O"), ("Ú", "U"), ("Ü", "U"), ("Ñ", "N")):
        t = t.replace(a, b)
    return re.sub(r"[^A-Z0-9 ]", "", t).replace("MONSERRAT", "MONTSERRAT")


class Barrios:
    def __init__(self, gj):
        self.items = []
        for f in gj["features"]:
            g = f["geometry"]
            polys = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
            anillos = [p[0] for p in polys]
            xs = [p[0] for r in anillos for p in r]; ys = [p[1] for r in anillos for p in r]
            self.items.append((f["properties"]["nombre"], anillos, (min(xs), min(ys), max(xs), max(ys))))
        self.cache = {}
        self.por_nombre = {norma(n): n for n, _, _ in self.items}

    def por_campo(self, props):
        v = campo(props, ["barrio", "barrios_", "barrio_", "nombre_barrio"])
        return self.por_nombre.get(norma(v)) if v else None

    def donde(self, x, y, props=None):
        k = (round(x, 4), round(y, 4))
        if k in self.cache:
            return self.cache[k]
        res = None
        for n, rs, (a, b, c, d) in self.items:
            if a <= x <= c and b <= y <= d and any(dentro(x, y, r) for r in rs):
                res = n
                break
        if res is None:
            tol = 300 if props is not None and campo(props, ["barrio", "comuna"]) else 60
            dd, n = min((dist_borde(x, y, r), n) for n, rs, _ in self.items for r in rs)
            res = n if dd < tol else None
        self.cache[k] = res
        return res


def main():
    barrios = Barrios(json.load(open(os.path.join(DATA, "barrios.geojson"), encoding="utf-8")))
    nombres_b = [n for n, _, _ in barrios.items]
    man_path = os.path.join(DATA, "manifest.json")
    man = json.load(open(man_path, encoding="utf-8")) if os.path.exists(man_path) else {"capas": []}
    previas = {c["id"]: c for c in man["capas"]}
    stats_path = os.path.join(DATA, "barrios_stats.json")
    stats = {n: {} for n in nombres_b}
    if os.path.exists(stats_path):
        for n, v in json.load(open(stats_path, encoding="utf-8")).items():
            stats.setdefault(n, {}).update(v)
    grupos_path = os.path.join(DATA, "grupos.json")
    grupos = json.load(open(grupos_path, encoding="utf-8")) if os.path.exists(grupos_path) else {}
    capas = []
    for c in CAPAS:
        cid = c["id"]
        try:
            url, tipo = elegir(json.loads(get(API + c["ds"]))["result"]["resources"], c["pista"])
            if not url:
                raise RuntimeError("sin recurso GeoJSON o CSV")
            if tipo == "geojson":
                gj = json.loads(get(url))
                items = [(f.get("properties") or {}, centro(f.get("geometry"))) for f in gj.get("features", [])]
            else:
                items = desde_csv(get(url))
            if items:
                print(f"     {cid}: {len(items)} filas de {url.rsplit('/', 1)[-1]}; campos {sorted(low(items[0][0]).keys())[:45]}")
            cuenta = {n: 0 for n in nombres_b}
            valores = {n: [] for n in nombres_b}
            porgrupo = {n: {} for n in nombres_b}
            feats = []
            sin_coord = fuera = 0
            if items:
                print(f"     ejemplo: {str(list(items[0][0].items())[:12])[:300]} -> {items[0][1]}")
            for props, xy in items:
                b = None
                if xy and xy[0] is not None and -58.6 < xy[0] < -58.2 and -34.75 < xy[1] < -34.5:
                    x, y = xy
                    b = barrios.donde(x, y, props)
                else:
                    xy = None
                    b = barrios.por_campo(props)  # sin coordenadas: uso el campo barrio
                if not b:
                    if xy:
                        fuera += 1
                    else:
                        sin_coord += 1
                    continue
                if c["modo"] == "suma" or c["modo"] == "mediana":
                    v = num(campo(props, c["campo"]))
                    if v is None or v <= 0:
                        continue
                    valores[b].append(v)
                    continue
                cuenta[b] += 1
                if c["grupo"]:
                    g = campo(props, c["grupo"])[:60] or "Sin dato"
                    porgrupo[b][g] = porgrupo[b].get(g, 0) + 1
                if c["modo"] == "puntos" and xy:
                    p = {"n": campo(props, c["n"] + NOMBRES)[:90], "d": campo(props, c["d"] + DIRECCIONES)[:90], "e": campo(props, c["e"])[:120]}
                    feats.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [round(x, 5), round(y, 5)]},
                                  "properties": {k: v for k, v in p.items() if v}})
            if c["modo"] in ("suma", "mediana"):
                usados = sum(len(v) for v in valores.values())
                if not usados:
                    raise RuntimeError(f"no encontré el campo numérico ({', '.join(c['campo'])})")
                for n in nombres_b:
                    vs = valores[n]
                    stats[n][cid] = (round(sum(vs)) if c["modo"] == "suma" else round(statistics.median(vs), 1)) if vs else None
                total = usados
            else:
                total = sum(cuenta.values())
                if not total:
                    raise RuntimeError("0 puntos dentro de la Ciudad")
                for n in nombres_b:
                    stats[n][cid] = cuenta[n]
                if c["grupo"]:
                    tot = {}
                    for n in nombres_b:
                        for g, k in porgrupo[n].items():
                            tot[g] = tot.get(g, 0) + k
                    top = [g for g, _ in sorted(tot.items(), key=lambda t: -t[1])[:8]]
                    grupos[cid] = {"top": top, "barrios": {n: {g: porgrupo[n].get(g, 0) for g in top} for n in nombres_b}}
            if feats:
                json.dump({"type": "FeatureCollection", "features": feats},
                          open(os.path.join(DATA, cid + ".geojson"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
            info = {"id": cid, "tema": c["tema"], "label": c["label"], "modo": c["modo"], "n": total,
                    "fuente": "https://data.buenosaires.gob.ar/dataset/" + c["ds"], "recurso": url.rsplit("/", 1)[-1]}
            if feats:
                info["archivo"] = cid + ".geojson"
            if c["unidad"]:
                info["unidad"] = c["unidad"]
            if c["nota"]:
                info["nota"] = c["nota"]
            if c["grupo"] and cid in grupos:
                info["grupos"] = True
            capas.append(info)
            print(f"ok   {cid}: {total} ({c['modo']}, {tipo}); sin coordenadas {sin_coord}, fuera {fuera}")
        except Exception as e:
            print(f"FALLA {cid}: {e}", file=sys.stderr)
            if cid in previas:
                capas.append(previas[cid])
    # superficie, siempre
    man["capas"] = capas
    man["actualizado"] = datetime.date.today().isoformat()
    json.dump(man, open(man_path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    json.dump(stats, open(stats_path, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    json.dump(grupos, open(grupos_path, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main()
