#!/usr/bin/env python3
"""Paso 2. Edificios (pisos), tipos de manzana, arboles, ruido, delitos, poblacion y locales."""
import os, json, numpy as np, pandas as pd, geopandas as gpd, shapely
from shapely import STRtree
from scipy.spatial import cKDTree
CR = os.environ.get("CRUDOS", "/home/claude/crudos/crudos"); CA = os.environ.get("CACHE", "/home/claude/cache"); UTM = 32721
M = pd.read_pickle(f"{CA}/manzanas.pkl"); C = pd.read_pickle(f"{CA}/calles.pkl"); ar = STRtree(M.geometry.values)
# ---- edificios: una pieza por parcela y altura; pisos = altura / 3 m
t = gpd.read_file(f"{CR}/tejido.gpkg", columns=["smp", "altura"]).to_crs(UTM); n0 = len(t)
t = t[(t.altura >= 2) & (t.altura < 260)]; t["p"] = np.maximum(1, np.round(t.altura / 3)).astype(int); t["geometry"] = shapely.make_valid(t.geometry.values)
print("volumenes", n0, "usados", len(t), "alturas descartadas >260 m", )
g = t.dissolve(["smp", "p"], as_index=False, method="unary")[["smp", "p", "geometry"]].explode(ignore_index=True); g = g[(g.geom_type == "Polygon") & (g.area >= 6)].reset_index(drop=True)
print("piezas", len(g)); g["area"] = g.area
rp = shapely.point_on_surface(g.geometry.values); i, j = ar.query(rp, "within"); mz = np.full(len(g), -1); mz[i] = j; g["mz"] = mz
g.to_pickle(f"{CA}/edificios.pkl")
# por parcela: pisos maximos (con al menos 15 m2) = un edificio
pa = g[g.area >= 15].groupby("smp").agg(p=("p", "max"), mz=("mz", "first"), a=("area", "sum")).reset_index(); pa.to_pickle(f"{CA}/parcelas.pkl")
print("edificios", len(pa), pa.p.describe().to_dict(), "8+: %.1f%%" % ((pa.p >= 8).mean() * 100))
e = g[g.mz >= 0].groupby("mz"); M["sup"] = M.area; M["ocup"] = (e.area.sum() / M["sup"]).reindex(M.index).fillna(0).clip(0, 1); M["pisos"] = pa[pa.mz >= 0].groupby("mz").p.mean().reindex(M.index).fillna(0)
M["m2"] = (g.assign(m=g.area * g.p).groupby("mz").m.sum()).reindex(M.index).fillna(0)
M["grano"] = (pa[pa.mz >= 0].groupby("mz").size()).reindex(M.index).fillna(0) / M["sup"] * 1e4
# ---- tipos de manzana
from sklearn.preprocessing import StandardScaler
from sklearn.cluster import KMeans
s = (M.ocup > .08) & (M.grano > 0); X = StandardScaler().fit_transform(M.loc[s, ["sup", "ocup", "grano"]].rank()); k = KMeans(4, n_init=20, random_state=7).fit_predict(X); M["tipo"] = -1; M.loc[s, "tipo"] = k
print(M[s].groupby("tipo")[["sup", "ocup", "grano", "pisos"]].median().assign(n=M[s].groupby("tipo").size()))
# ---- tramos de calle (cortados en ~120 m) con arboles y ruido
seg = []
for r in C.itertuples():
    n = max(1, round(r.geometry.length / 120)); d = np.linspace(0, r.geometry.length, n + 1)
    for a, b in zip(d[:-1], d[1:]): seg.append((r.nombre, r.tipo, shapely.ops.substring(r.geometry, a, b)))
S = gpd.GeoDataFrame(seg, columns=["nombre", "tipo", "geometry"], crs=UTM); cb = gpd.read_file(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", "barrios.geojson")).to_crs(UTM); cb = cb.make_valid().buffer(25).union_all(); shapely.prepare(cb); S = S[shapely.covers(cb, S.geometry.values)].reset_index(drop=True); S["largo"] = S.length
a = gpd.read_file(f"{CR}/arbolado.gpkg", columns=["nombre_cientifico", "altura_arbol", "long", "lat"]); pt = gpd.GeoSeries(gpd.points_from_xy(a.long, a.lat), crs=4326).to_crs(UTM); a = pd.DataFrame(a.drop(columns="geometry")); a["x"], a["y"] = pt.x, pt.y; a = a[np.isfinite(a.x)]; a.to_pickle(f"{CA}/arboles.pkl")
sx = STRtree(S.geometry.values); q, d = sx.query_nearest(gpd.points_from_xy(a.x, a.y), max_distance=30, return_distance=True, all_matches=False); S["arb"] = np.bincount(q[1], minlength=len(S)); S["cada100"] = S.arb / S.largo.clip(lower=40) * 100
i, j = ar.query(gpd.points_from_xy(a.x, a.y), "dwithin", distance=12); M["arb"] = pd.Series(i).groupby(j).nunique().reindex(M.index).fillna(0)
r = gpd.read_file(f"{CR}/ruido2.gpkg").to_crs(UTM); r["geometry"] = r.make_valid(); r = r.explode(ignore_index=True); r = r[r.geom_type.isin(["Polygon", "MultiPolygon"])].reset_index(drop=True); rt = STRtree(r.geometry.values); shapely.prepare(r.geometry.values)
mid = shapely.line_interpolate_point(S.geometry.values, .5, normalized=True); i, j = rt.query(mid, "within"); S["db"] = pd.Series(r.DB_LO.values[j] + 2.5).groupby(i).max().reindex(S.index); print("ruido con dato %.0f%%" % (S.db.notna().mean() * 100)); print(S.db.describe())
S.to_pickle(f"{CA}/tramos.pkl"); print(S.cada100.describe())
# ---- poblacion: radios repartidos por m2 construidos residenciales aproximados
ra = gpd.read_file(f"{CR}/radios.gpkg").to_crs(UTM); ra["geometry"] = ra.make_valid(); c = M.representative_point(); j = gpd.sjoin(gpd.GeoDataFrame(geometry=c, crs=UTM), ra[["TOTAL_POB", "geometry"]], how="left", predicate="within"); j = j[~j.index.duplicated()]
peso = M.m2.clip(lower=1); tot = peso.groupby(j.index_right).transform("sum"); M["pob"] = (j.TOTAL_POB * peso / tot).fillna(0); print("poblacion repartida", round(M.pob.sum()), "de", ra.TOTAL_POB.sum())
M.to_pickle(f"{CA}/manzanas2.pkl")
