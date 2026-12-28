#!/usr/bin/env python3
"""Calcula los estudios por celda (hexágonos de ~110 m) con los datos de data/ y los deja en estudios/datos.json.
Las caminatas son línea recta x 1,3 a 75 m por minuto: todavía no siguen las calles."""
import json, os, collections
import numpy as np
from scipy.spatial import cKDTree
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
KX, KY, X0, Y0 = 91700.0, 110570.0, -58.54, -34.71
PASO = 110.0
def cargar(n): return json.load(open(f"{R}/data/{n}.geojson", encoding="utf-8"))["features"]
def m(c): return ((c[0] - X0) * KX, (c[1] - Y0) * KY)
def puntos(*ns, f=lambda p: True): return np.array([m(x["geometry"]["coordinates"]) for n in ns for x in cargar(n) if f(x["properties"])])
def dentro(P, r):
    r = np.asarray(r); c = np.zeros(len(P), bool); x, y = P.T
    for (x1, y1), (x2, y2) in zip(r, np.roll(r, -1, 0)):
        k = (y1 > y) != (y2 > y)
        if y1 != y2: c ^= k & (x < (x2 - x1) * (y - y1) / (y2 - y1) + x1)
    return c
barrios = [(b["properties"]["nombre"], [[m(c) for c in p[0]] for p in b["geometry"]["coordinates"]]) for b in cargar("barrios")]
alto = PASO * 3 ** .5 / 2
cel = [(i, j) for j in range(int(21500 / alto)) for i in range(int(19500 / PASO))]
P = np.array([(i * PASO + (j % 2) * PASO / 2, j * alto) for i, j in cel])
de = np.full(len(P), -1)
for k, (_, rs) in enumerate(barrios):
    for r in rs: de[dentro(P, r)] = k
ok = de >= 0; P, de = P[ok], de[ok]; cel = [c for c, o in zip(cel, ok) if o]
gastro = cargar("gastronomia")
vistos, locales = set(), []
for g in gastro:
    p = g["properties"]; k = (p.get("n"), p.get("d"))
    if k in vistos: continue
    vistos.add(k); locales.append((p.get("e", ""), m(g["geometry"]["coordinates"])))
plaza = lambda p: p.get("e", "").split(" ")[0] in ("PLAZA", "PARQUE", "BOSQUE", "RESERVA") or p.get("e", "").startswith("JARD")
LUGARES = {
    "comer": np.array([q for _, q in locales]), "farmacia": puntos("farmacias"), "escuela": puntos("escuelas"),
    "salud": puntos("cesac", "hospitales"), "plaza": puntos("verdes", f=plaza), "subte": puntos("subte"),
}
mins = {}
for k, q in LUGARES.items():
    d, _ = cKDTree(q).query(P)
    mins[k] = d * 1.3 / 75
def calor(q, s=200):
    v = np.zeros(len(P))
    for ii, (x, y) in zip(cKDTree(P).query_ball_point(q, 3 * s), q):
        v[ii] += np.exp(-((P[ii] - (x, y)) ** 2).sum(1) / (2 * s * s))
    return v
CAT = {"todos": lambda e: True, "restaurante": lambda e: e == "RESTAURANTE", "cafe": lambda e: e in ("CAFE", "CONFITERIA"), "bar": lambda e: e in ("BAR", "PUB")}
dens = {}
for k, f in CAT.items():
    q = np.array([x for e, x in locales if f(e)]); v = calor(q)
    cu, n = collections.Counter((int(x // 250), int(y // 250)) for x, y in q).most_common(1)[0]
    c = np.array([(cu[0] + .5) * 250, (cu[1] + .5) * 250]); b = barrios[de[np.argmin(((P - c) ** 2).sum(1))]][0]
    dens[k] = dict(n=len(q), pico=n, barrio=b, xy=[round(t) for t in c], v="".join(chr(35 + int(t)) for t in np.round(v / v.max() * 80)))
C = "".join
sal = dict(
    paso=PASO, ij=[x for c in cel for x in c], b=de.tolist(),
    barrios=[dict(n=n, r=[[[round(x), round(y)] for x, y in r] for r in rs]) for n, rs in barrios],
    mins={k: [int(t) for t in np.minimum(np.ceil(v * 2), 199)] for k, v in mins.items()}, dens=dens,
    lineas=[dict(l=f["properties"]["linea"], p=[[round(t) for t in m(c)] for c in f["geometry"]["coordinates"]]) for f in cargar("subte_lineas")],
    est=[[round(t) for t in m(f["geometry"]["coordinates"])] + [f["properties"]["n"]] for f in cargar("subte")],
    n={k: len(q) for k, q in LUGARES.items()})
json.dump(sal, open(f"{R}/estudios/datos.json", "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
T = np.array(list(mins.values()))
print(len(P), "celdas", {k: len(q) for k, q in LUGARES.items()})
print("subte: mediana %.1f, >5 %.1f%%, >10 %.1f%%, >15 %.1f%%" % (np.median(mins["subte"]), *[(mins["subte"] > t).mean() * 100 for t in (5, 10, 15)]))
for t in (5, 10, 15): print(t, "min las seis: %.1f%%" % ((T <= t).all(0).mean() * 100), {k: round((v <= t).mean() * 100) for k, v in mins.items()})
print({k: (v["n"], v["pico"], v["barrio"]) for k, v in dens.items()})
