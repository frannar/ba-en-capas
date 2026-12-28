#!/usr/bin/env python3
"""Paso 3. Escribe lo que lee la pagina: estudios/datos/*.json y los mosaicos en estudios/mosaicos/."""
import os, json, re, shutil, subprocess, collections, numpy as np, pandas as pd, geopandas as gpd, shapely
CR = os.environ.get("CRUDOS", "/home/claude/crudos/crudos"); CA = os.environ.get("CACHE", "/home/claude/cache"); R = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."); UTM = 32721
D = f"{R}/estudios/datos"; os.makedirs(D, exist_ok=True)
def out(n, o): json.dump(o, open(f"{D}/{n}.json", "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":")); print(n, os.path.getsize(f"{D}/{n}.json") // 1024, "KB")
def ll(x, y): g = gpd.GeoSeries(gpd.points_from_xy(x, y), crs=UTM).to_crs(4326); return np.c_[g.x, g.y]
M = pd.read_pickle(f"{CA}/manzanas2.pkl"); S = pd.read_pickle(f"{CA}/tramos.pkl"); E = pd.read_pickle(f"{CA}/edificios.pkl"); PA = pd.read_pickle(f"{CA}/parcelas.pkl"); U = pd.read_pickle(f"{CA}/usos.pkl"); red = pd.read_pickle(f"{CA}/red.pkl"); A = pd.read_pickle(f"{CA}/arboles.pkl")
O = (-58.54, -34.71); Q = 1e5
def cuant(x, y): p = ll(x, y); return np.round((p - O) * Q).astype(int)
def ser(p): return p.ravel().tolist()
COS = list(red["cosas"]); bar = sorted(M.barrio.unique()); tree = shapely.STRtree(M.geometry.values)
def enmz(x, y): i, j = tree.query_nearest(gpd.points_from_xy(x, y), max_distance=40, all_matches=False); r = np.full(len(x), -1); r[i] = j; return r
U["mz"] = enmz(U.x, U.y)
com = U[U.TIPO1.isin(["UNICOMERCIAL", "MULTICOMERCIAL"])]; M["loc"] = com[com.mz >= 0].groupby("mz").size().reindex(M.index).fillna(0); M["cerr"] = com[(com.mz >= 0) & (com.ESTADO == "INACTIVO")].groupby("mz").size().reindex(M.index).fillna(0)
print("locales", len(com), "inactivos", (com.ESTADO == "INACTIVO").sum())
ct = cuant(M.representative_point().x, M.representative_point().y)
# ---- rubros
RUB = {"Cafés y bares": ["CAFÉ", "BAR", "CONFITERIA", "CERVECERIA"], "Restaurantes": ["RESTAURANTE", "PARRILLA", "PIZZERIA", "COMIDA RAPIDA"], "Comida para llevar": ["COMIDAS PARA LLEVAR", "ROTISERIA", "EMPANADAS"], "Heladerías": ["HELADERIA"], "Panaderías": ["PANADERIA"], "Verdulerías": ["VERDULERIA"], "Carnicerías y granjas": ["CARNICERIA", "GRANJA"], "Dietéticas": ["DIETETICA"], "Fiambrerías": ["FIAMBRERIA Y QUESERIA"], "Supermercados y almacenes": ["SUPERMERCADO", "MINIMERCADO", "ALMACEN"], "Kioscos": ["KIOSCO", "MAXIKIOSCO"], "Vinerías": ["VINOS (VENTA)", "BEBIDAS ALCOHOLICAS"], "Farmacias": ["FARMACIA Y PERFUMERIA", "FARMACIA"], "Ópticas": ["OPTICA"], "Peluquerías y barberías": ["PELUQUERIA", "BARBERIA"], "Estética": ["CENTRO DE ESTETICA CORPORAL", "MANICURIA Y PEDICURIA"], "Gimnasios": ["GIMNASIO"], "Veterinarias y mascotas": ["VETERINARIA (ATENCION)", "PRODUCTOS VETERINARIOS", "ALIMENTOS PARA MASCOTAS"], "Indumentaria": ["INDUMENTARIA"], "Calzado": ["CALZADO"], "Librerías": ["LIBRERÍA", "LIBROS (VENTA)", "PAPELERIA"], "Jugueterías": ["JUGUETERIA"], "Bazares": ["BAZAR"], "Mueblerías": ["MUEBLES (VENTA)"], "Ferreterías": ["FERRETERIA"], "Pinturerías": ["PINTURERIA"], "Lavaderos de ropa": ["LAVADERO DE ROPA", "TINTORERIA"], "Bicicleterías": ["BICICLETAS"], "Talleres mecánicos": ["TALLER MECANICO DE AUTOMOTORES"], "Inmobiliarias": ["INMOBILIARIA"]}
act = U[U.ESTADO == "ACTIVO"]; rub = {}; cxy = np.c_[M.representative_point().x, M.representative_point().y]
from scipy.spatial import cKDTree
kc = cKDTree(cxy); pobr = np.array([M.pob.values[i].sum() for i in kc.query_ball_point(cxy, 800)]); M["pobr"] = pobr
falta = {}
for n, l in RUB.items():
    p = act[act.TIPO2.isin(l)]; cu, k = collections.Counter(zip((p.x // 250).astype(int), (p.y // 250).astype(int))).most_common(1)[0]; b = M.barrio.iloc[kc.query([(cu[0] + .5) * 250, (cu[1] + .5) * 250])[1]]
    rub[n] = dict(p=ser(cuant(p.x, p.y)), pico=k, barrio=b); q = cKDTree(p[["x", "y"]].values); cerca = q.query_ball_point(cxy, 800, return_length=True); falta[n] = cerca.tolist()
p = com[com.ESTADO == "INACTIVO"]; cu, k = collections.Counter(zip((p.x // 250).astype(int), (p.y // 250).astype(int))).most_common(1)[0]
rub["Locales cerrados"] = dict(p=ser(cuant(p.x, p.y)), pico=k, barrio=M.barrio.iloc[kc.query([(cu[0] + .5) * 250, (cu[1] + .5) * 250])[1]])
out("rubros", rub); out("falta", falta)
# ---- manzanas en columnas
V = dict(barrios=bar, cosas=COS, n=len(M), b=[bar.index(x) for x in M.barrio], c=ser(ct), min={k: np.round(M[k].fillna(99) * 10).astype(int).tolist() for k in COS})
for a, d in dict(lineas=0, pisos=1, tipo=0, pob=0, pobr=0, loc=0, cerr=0, arb=0).items(): V[a] = np.round(M[a], d).tolist() if d else np.round(M[a]).astype(int).tolist()
V["ocup"] = np.round(M.ocup * 100).astype(int).tolist(); V["sup"] = np.round(M["sup"]).astype(int).tolist()
nt = M.nod if "nod" in M else None
i, j = shapely.STRtree(shapely.line_interpolate_point(S.geometry.values, .5, normalized=True)).query(M.geometry.values, "dwithin", distance=25); V["db"] = pd.Series(S.db.values[j]).groupby(i).mean().round().reindex(M.index).fillna(0).astype(int).tolist()
V["parc"] = dict(p=np.bincount(PA.p.clip(upper=60), minlength=61).tolist()); hb = {b: np.bincount(x.p.clip(upper=60), minlength=61).tolist() for b, x in PA[PA.mz >= 0].assign(b=lambda d: M.barrio.values[d.mz]).groupby("b")}; V["parc"]["b"] = hb
ex = E.groupby("p").area.sum(); V["parc"]["m2"] = [round(sum(a * (q - l) for q, a in ex.items() if q > l)) for l in range(0, 61)]
t = red["nodo"]["subte"]; T = cKDTree(red["XY"][np.isfinite(t)]); tn = t[np.isfinite(t)]; mid = shapely.get_coordinates(shapely.line_interpolate_point(S.geometry.values, .5, normalized=True)); S["m"] = tn[T.query(mid)[1]]
V["tramos"] = dict(n=len(S), verdes=round(float((S.cada100 >= 12).mean() * 100), 1), pelados=round(float((S.cada100 < 2).mean() * 100), 1), ruido=round(float((S.db >= 70).sum() / S.db.notna().sum() * 100), 1))
gl = S[S.nombre.str.contains("^Avenida", na=False)].groupby("nombre").agg(l=("largo", "sum"), a=("arb", "sum")); gl = gl[gl.l > 3000]; gl["r"] = gl.a / gl.l * 100; V["tramos"]["top"] = [[n, round(r, 1)] for n, r in gl.r.sort_values(ascending=False).head(3).items()]
rl = S[S.nombre.str.contains("^Avenida", na=False)].dropna(subset=["db"]).groupby("nombre").agg(l=("largo", "sum"), d=("db", "mean")); V["tramos"]["ruidosas"] = [[n, round(r)] for n, r in rl[rl.l > 3000].d.sort_values(ascending=False).head(3).items()]
print(V["tramos"]); out("manzanas", V)
# ---- arboles por especie
ESP = {"Jacarandá": "Jacaranda mimosifolia", "Lapacho": "Handroanthus", "Tipa": "Tipuana tipu", "Palo borracho": "Ceiba speciosa", "Tilo": "Tilia", "Plátano": "Platanus", "Fresno": "Fraxinus", "Ceibo": "Erythrina", "Liquidámbar": "Liquidambar", "Paraíso": "Melia", "Crespón": "Lagerstroemia", "Ginkgo": "Ginkgo", "Palta": "Persea americana", "Naranjo amargo": "Citrus"}
idx = {}; nb = M.barrio.values
A["mz"] = enmz(A.x, A.y)
for n, s in ESP.items():
    p = A[A.nombre_cientifico.fillna("").str.startswith(s)]
    if len(p) < 50: print("poca", n, len(p)); continue
    f = re.sub("[^a-z]", "", n.lower()); out("arbol-" + f, ser(cuant(p.x, p.y))); w = p[p.mz >= 0]; tb = pd.Series(nb[w.mz]).value_counts(); idx[n] = dict(f=f, n=len(p), b=tb.index[0], k=int(tb.iloc[0]))
# ---- cultura y anegamiento
CU = {"Centros culturales": ["CENTRO CULTURAL"], "Librerías": ["LIBROS (VENTA)"], "Teatros": ["TEATRO"], "Galerías y museos": ["GALERIA DE ARTE", "MUSEO"], "Bibliotecas": ["BIBLIOTECA"], "Escuelas de arte": ["ESCUELA DE DANZAS", "ESCUELA DE ARTE", "ESCUELA DE TEATRO", "ESCUELA DE MUSICA", "ESCUELA DE ARTES VISUALES"], "Cines": ["CINE"]}
CU = {"Todo": sum(CU.values(), []), **CU}; cc = {}
for n, l in CU.items():
    p = act[act.TIPO2.isin(l)]; cc[n] = dict(p=ser(cuant(p.x, p.y)), b=[[k, int(v)] for k, v in pd.Series(nb[p.mz[p.mz >= 0]]).value_counts().head(3).items()])
ai = pd.read_csv(f"{CR}/aire.csv", encoding_errors="replace"); num = lambda c: pd.to_numeric(ai[c], errors="coerce"); aire = {e: {g: (round(float(num(f"{g}_{e}").mean()), 1) if num(f"{g}_{e}").notna().mean() > .4 else None) for g in ("no2", "pm10")} for e in ("centenario", "cordoba", "la_boca", "palermo")}; aire["desde"], aire["hasta"] = ai.fecha.min(), ai.fecha.max(); print(aire)
te = pd.read_csv(f"{CR}/historico_temperaturas.csv"); te = te[te.groupby("anio").mes.transform("count") == 12].groupby("anio").temperatura_media.mean().round(2); print(te.tail(4)); aire["temp"] = [[int(a), float(t)] for a, t in te.items()]
an = json.load(open(f"{R}/data/anegamiento.geojson"))["features"]; esc = json.load(open(f"{R}/data/escuelas.geojson"))["features"]; hos = json.load(open(f"{R}/data/hospitales.geojson"))["features"] + json.load(open(f"{R}/data/cesac.geojson"))["features"]
pj = lambda F: (lambda g: np.c_[g.x, g.y])(gpd.GeoSeries(gpd.points_from_xy(*zip(*[f["geometry"]["coordinates"] for f in F])), crs=4326).to_crs(UTM))
ka = cKDTree(pj(an)); pe = pj(esc); u_, ui = np.unique(np.round(pe / 15), axis=0, return_index=True); de = ka.query(pe[ui])[0] <= 200; dh = ka.query(pj(hos))[0] <= 200
oq = lambda L: [int(z) for p in L for z in np.round((np.array(p) - O) * Q)]
out("puntos", dict(arboles=idx, cultura=cc, aire=aire, anega=oq([f["geometry"]["coordinates"] for f in an]), anegan=[(f["properties"].get("d") or f["properties"].get("n") or "") for f in an], esc=oq([esc[i]["geometry"]["coordinates"] for i, d in zip(ui, de) if d]), escn=[esc[i]["properties"].get("n", "") for i, d in zip(ui, de) if d], hos=oq([h["geometry"]["coordinates"] for h, d in zip(hos, dh) if d]), hosn=[h["properties"].get("n", "") for h, d in zip(hos, dh) if d], bocas=ser(cuant(*red["sub"].T)), est=[[*oq([f["geometry"]["coordinates"]]), f["properties"]["n"], f["properties"].get("d", "")] for f in json.load(open(f"{R}/data/subte.geojson"))["features"]], tren=[[*oq([f["geometry"]["coordinates"]]), f["properties"]["n"]] for f in json.load(open(f"{R}/data/tren.geojson"))["features"]]))
# ---- zonas: delitos y locales que abren y cierran
Z = gpd.read_file(f"{CR}/zonas-moc.geojson").to_crs(UTM); Z["geometry"] = Z.make_valid().buffer(0); Z["zone_id"] = Z.zone_id.astype(int); Z = Z.sort_values("zone_id").reset_index(drop=True)
zc = Z.representative_point(); Z["b"] = M.barrio.values[kc.query(np.c_[zc.x, zc.y])[1]]; Z["km2"] = Z.area / 1e6; print("zonas", len(Z), "km2", Z.km2.sum())
d = pd.read_csv(f"{CR}/delitos.csv"); print("delitos", d.cantidad.sum()); d = d[d.latitud < -30]; g = gpd.GeoDataFrame(d, geometry=gpd.points_from_xy(d.longitud, d.latitud), crs=4326).to_crs(UTM); g = gpd.sjoin(g, Z[["geometry"]], predicate="within"); g["f"] = pd.cut(g.franja.fillna(-1), [-2, -.5, 5, 11, 17, 23], labels=False)
TI = {"Robos": g.subtipo == "Robo total", "Hurtos": g.subtipo == "Hurto total", "Robo y hurto de autos": g.subtipo.isin(["Hurto automotor", "Robo automotor"]), "Lesiones": g.subtipo == "Lesiones Dolosas", "Amenazas": g.tipo == "Amenazas", "Siniestros viales": g.tipo == "Vialidad"}
de = {k: [g[m & (g.f == h)].groupby("index_right").cantidad.sum().reindex(Z.index).fillna(0).astype(int).tolist() for h in (1, 2, 3, 4)] for k, m in TI.items()}
m = pd.read_csv(f"{CR}/COMERCIOS.TXT", sep="\t", encoding="utf-8", encoding_errors="replace"); m = m[m.PERIODO.str.contains("2018")]; ru = {}
for n, x in m.groupby("RUBRO"):
    y = x.groupby("ID_ZONA")[["APERTURAS", "CIERRES"]].mean().reindex(Z.zone_id); ru[n] = [[None if np.isnan(q) else round(q, 1) for q in y[c]] for c in ("APERTURAS", "CIERRES")]
y = m.groupby("ID_ZONA")[["APERTURAS", "CIERRES"]].mean().reindex(Z.zone_id); ru = {"Todos los rubros": [[None if np.isnan(q) else round(q, 1) for q in y[c]] for c in ("APERTURAS", "CIERRES")], **ru}
Z["geometry"] = Z.simplify(4); zz = json.loads(Z[["geometry"]].to_crs(4326).to_json(drop_id=True)); 
for i, f in enumerate(zz["features"]): f["id"] = i; f["properties"] = {}; f["geometry"]["coordinates"] = json.loads(re.sub(r"(-\d+\.\d{5})\d+", r"\1", json.dumps(f["geometry"]["coordinates"])))
i, j = shapely.STRtree(Z.geometry.values).query(gpd.points_from_xy(*cxy.T), "within"); zm = np.full(len(M), -1); zm[i] = j
out("zonas", dict(geo=zz, b=Z.b.tolist(), km2=Z.km2.round(3).tolist(), delitos=de, moc=ru, mz=zm.tolist()))
# ---- direcciones (relevamiento de usos): calle -> altura, punto y manzana
U["num"] = pd.to_numeric(U.PUERTA, errors="coerce"); d = U[(U.num > 0) & (U.mz >= 0) & U.CALLE.notna()].drop_duplicates(["CALLE", "num"]).sort_values(["CALLE", "num"]); d["g"] = d.num // 25; d = d.drop_duplicates(["CALLE", "g"]); q = cuant(d.x, d.y); d["qx"], d["qy"] = q.T
out("direcciones", {k: [z for r in x[["num", "qx", "qy", "mz"]].astype(int).values.tolist() for z in r] for k, x in d.groupby("CALLE")}); print("direcciones", len(d), d.CALLE.nunique())
# ---- mosaicos
tmp = f"{CA}/mos"; shutil.rmtree(tmp, True); os.makedirs(tmp)
def nd(g, f): g.to_crs(4326).to_file(f"{tmp}/{f}.geojsonl", driver="GeoJSONSeq")
nd(gpd.GeoDataFrame(dict(i=range(len(M))), geometry=M.simplify(.6).values, crs=UTM), "manzanas")
nd(gpd.GeoDataFrame(dict(m=S.m.round(1).clip(upper=99), a=S.cada100.round(1), d=S.db.fillna(0), n=S.nombre, t=S.tipo.isin(["primary", "secondary", "trunk", "motorway"]).astype(int)), geometry=S.simplify(.6).values, crs=UTM), "calles")
nd(gpd.GeoDataFrame(dict(p=E.p, i=E.mz), geometry=E.geometry.values, crs=UTM)[lambda x: x.area >= 10], "edificios")
b = gpd.read_file(f"{R}/data/barrios.geojson").to_crs(UTM); b["geometry"] = b.make_valid().buffer(0); b["n"] = b.nombre; nd(b[["n", "geometry"]], "barrios")
v = pd.read_pickle(f"{CA}/verdes.pkl"); v = v[v.area > 300]; nd(gpd.GeoDataFrame(dict(n=v.nombre.fillna("")), geometry=v.geometry.values, crs=UTM), "verdes")
mo = f"{R}/estudios/mosaicos"; shutil.rmtree(mo, True)
base = ["tippecanoe", "-q", "--force", "--no-tile-compression", "--no-feature-limit", "--no-tile-size-limit", "--no-tile-stats"]
subprocess.run(base + ["-Z10", "-z14", "-S4", "--no-tiny-polygon-reduction", "--detect-shared-borders", "-e", f"{tmp}/a", "-L", f"manzanas:{tmp}/manzanas.geojsonl", "-L", f"calles:{tmp}/calles.geojsonl", "-L", f"barrios:{tmp}/barrios.geojsonl", "-L", f"verdes:{tmp}/verdes.geojsonl"], check=True)
subprocess.run(base + ["-Z14", "-z14", "-b1", "-S3", "-e", f"{tmp}/e", "-L", f"edificios:{tmp}/edificios.geojsonl"], check=True)
for a, z in (("a", "base"), ("e", "edificios")):
    n = s = mx = 0
    for r, _, F in os.walk(f"{tmp}/{a}"):
        for f in F:
            if f.endswith(".pbf"): k = os.path.getsize(f"{r}/{f}"); n += 1; s += k; mx = max(mx, k)
    shutil.copytree(f"{tmp}/{a}", f"{mo}/{z}"); os.remove(f"{mo}/{z}/metadata.json"); print(z, n, "mosaicos", s // 1024, "KB, el mayor", mx // 1024)
