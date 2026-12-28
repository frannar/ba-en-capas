#!/usr/bin/env python3
"""Paso 1. Red peatonal de OpenStreetMap y minutos a pie desde cada manzana hasta cada cosa.
Entrada: crudos/ (rama temporal). Salida: archivos intermedios en CACHE."""
import os, sys, json, numpy as np, pandas as pd, geopandas as gpd, shapely, osmium
from scipy.spatial import cKDTree
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import dijkstra
CR = os.environ.get("CRUDOS", "/home/claude/crudos/crudos"); CA = os.environ.get("CACHE", "/home/claude/cache"); R = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
UTM = 32721; V = 75.0  # metros por minuto (4,5 km/h)
def pts(lon, lat): g = gpd.GeoSeries(gpd.points_from_xy(lon, lat), crs=4326).to_crs(UTM); return np.c_[g.x, g.y]
def capa(n):
    f = json.load(open(f"{R}/data/{n}.geojson"))["features"]; return pts(*zip(*[x["geometry"]["coordinates"] for x in f])), [x["properties"] for x in f]
# ---- red
NO = {"motorway", "motorway_link", "trunk", "trunk_link", "construction", "proposed", "raceway", "platform", "disused", "busway", "elevator", "services", "rest_area", "corridor", "bridleway"}
W, bocas = [], []
class H(osmium.SimpleHandler):
    def node(s, n):
        if n.tags.get("railway") == "subway_entrance": bocas.append((n.location.lon, n.location.lat))
    def way(s, w):
        h = w.tags.get("highway")
        if not h or w.tags.get("area") == "yes": return
        try: W.append((w.id, h, w.tags.get("name", ""), w.tags.get("oneway", ""), w.tags.get("lanes", ""), w.tags.get("foot", ""), w.tags.get("access", ""), [(n.ref, n.lon, n.lat) for n in w.nodes]))
        except osmium.InvalidLocationError: pass
H().apply_file(f"{CR}/caba.osm.pbf", locations=True)
caba = gpd.read_file(f"{R}/data/barrios.geojson").to_crs(UTM); caba["geometry"] = caba.make_valid().buffer(0); borde = caba.union_all().buffer(300); shapely.prepare(borde)
A, B, ids, XY = [], [], {}, []
def nid(r, lo, la):
    if r not in ids: ids[r] = len(ids); XY.append((lo, la))
    return ids[r]
for w in W:
    if w[1] in NO or w[5] == "no" or w[6] in ("private", "no"): continue
    q = [nid(*n) for n in w[7]]; A += q[:-1]; B += q[1:]
XY = pts(*zip(*XY)); A, B = np.array(A), np.array(B); L = np.hypot(*(XY[A] - XY[B]).T) + .01
G = csr_matrix((np.r_[L, L], (np.r_[A, B], np.r_[B, A])), shape=(len(XY),) * 2)
from scipy.sparse.csgraph import connected_components
_, cc = connected_components(G, directed=False); gr = np.flatnonzero(cc == np.bincount(cc).argmax()); T = cKDTree(XY[gr])
print("red", len(XY), "nodos,", len(gr), "conectados;", round(L.sum() / 1000), "km; bocas", len(bocas))
def minutos(P, lim=6000):
    d, i = T.query(P); src = gr[i]; o = pd.Series(d).groupby(src).min()
    N = len(XY); g = csr_matrix((np.r_[G.data, o.values + .01], (np.r_[G.tocoo().row, np.full(len(o), N)], np.r_[G.tocoo().col, o.index.values])), shape=(N + 1, N + 1))
    return dijkstra(g, indices=N, limit=lim)[:N] / V
# ---- manzanas
M = gpd.read_file(f"{CR}/manzanas.gpkg").to_crs(UTM); M["geometry"] = M.make_valid().buffer(0); M = M[~M.is_empty & (M.area > 150)].reset_index(drop=True)
c = M.representative_point(); M["barrio"] = gpd.sjoin(gpd.GeoDataFrame(geometry=c), caba[["nombre", "geometry"]], how="left").groupby(level=0).nombre.first(); M = M[M.barrio.notna()].reset_index(drop=True)
# nodos de la red pegados a cada manzana (para promediar la caminata desde todo su perimetro)
per = shapely.segmentize(M.geometry.values, 40); co, ix = shapely.get_coordinates(per, return_index=True); _, k = T.query(co); nod = gr[k]
def pmz(t): return pd.Series(np.minimum(t[nod], 99)).groupby(ix).mean().reindex(range(len(M))).values
# ---- cosas
u = gpd.read_file(f"{CR}/usos2.gpkg", columns=["TIPO1", "TIPO2", "ESTADO", "CALLE", "PUERTA", "SMP"]); u = u.to_crs(UTM); p = u.representative_point(); u["x"], u["y"] = p.x, p.y
u = pd.DataFrame(u.drop(columns="geometry")); u.to_pickle(f"{CA}/usos.pkl"); act = u[u.ESTADO != "INACTIVO"]
def uso(*n): return act[act.TIPO2.isin(n)][["x", "y"]].values
v = gpd.read_file(f"{CR}/verdes.gpkg").to_crs(UTM); print(v.drop(columns="geometry").iloc[0].to_dict())
v["geometry"] = v.make_valid(); vg = v[(v.area > 2500) & v.clasificac.str.contains("PLAZA|PARQUE|JARD")]; plaza = shapely.get_coordinates(shapely.segmentize(vg.geometry.values, 60))
sub = pts(*zip(*bocas)); est, _ = capa("subte"); sub = sub[cKDTree(est).query(sub)[0] < 350]; lejos = cKDTree(sub).query(est)[0] > 350; sub = np.r_[sub, est[lejos]]; print("bocas usadas", len(sub), "estaciones sin boca", lejos.sum())
COSAS = {"subte": sub, "tren": capa("tren")[0], "farmacia": np.r_[uso("FARMACIA Y PERFUMERIA", "FARMACIA"), capa("farmacias")[0]], "super": uso("SUPERMERCADO", "MINIMERCADO", "ALMACEN"), "verduleria": uso("VERDULERIA"),
  "escuela": capa("escuelas")[0], "salud": np.r_[capa("cesac")[0], capa("hospitales")[0]], "plaza": plaza, "cajero": np.r_[capa("cajeros")[0], uso("BANCO")], "ecobici": capa("ecobici")[0], "cafe": uso("CAFÉ", "BAR", "CONFITERIA"),
  "gimnasio": uso("GIMNASIO"), "biblioteca": capa("bibliotecas")[0]}
nodo = {}
for k_, P in COSAS.items(): nodo[k_] = minutos(P); M[k_] = pmz(nodo[k_]); print(k_, len(P), "mediana %.1f min, >10: %.1f%%" % (M[k_].median(), (M[k_] > 10).mean() * 100))
# ---- colectivos: lineas a 5 minutos
cq = gpd.read_file(f"{CR}/colectivos.gpkg"); cp = pts(cq.Coord_X.astype(float), cq.Coord_Y.astype(float)); lin = {}
for i, r in enumerate(cq[[f"L{j}" for j in range(1, 7)]].values):
    for z in r:
        z = str(z).split(".")[0].strip()
        if z.isdigit() and int(z) > 0: lin.setdefault(int(z), []).append(i)
n = np.zeros(len(M)); print(len(lin), "lineas")
for z, i in lin.items(): t = minutos(cp[i], 500); n += pd.Series(t[nod] <= 5).groupby(ix).mean().reindex(range(len(M))).values >= .5
M["lineas"] = n
# ---- calles para pintar
E, NM = [], []
VER = {"residential", "secondary", "tertiary", "primary", "living_street", "pedestrian", "unclassified", "trunk", "motorway"}
for w in W:
    if w[1] in VER and len(w[7]) > 1: E.append((w[0], w[1], w[2], w[3], [n[0] for n in w[7]], shapely.LineString([(n[1], n[2]) for n in w[7]])))
C = gpd.GeoDataFrame(pd.DataFrame(E, columns=["id", "tipo", "nombre", "mano", "refs", "geometry"]), geometry="geometry", crs=4326).to_crs(UTM); C = C[C.intersects(borde.buffer(-250))].reset_index(drop=True)
M.to_pickle(f"{CA}/manzanas.pkl"); C.to_pickle(f"{CA}/calles.pkl"); v.to_pickle(f"{CA}/verdes.pkl"); pd.to_pickle(dict(ids=ids, XY=XY, nodo=nodo, sub=sub, W=W, cosas=COSAS), f"{CA}/red.pkl")
print(len(M), "manzanas", len(C), "calles"); print(M.lineas.describe())
