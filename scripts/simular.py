#!/usr/bin/env python3
"""Paso 4. Tormenta (EPA SWMM) en 16 manzanas y corte de Av. Corrientes (SUMO). Son modelos con supuestos, no mediciones."""
import os, json, subprocess, sys, numpy as np, pandas as pd, geopandas as gpd, shapely, osmium
import xml.etree.ElementTree as ET
CR = os.environ.get("CRUDOS", "/home/claude/crudos/crudos"); CA = os.environ.get("CACHE", "/home/claude/cache"); R = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."); UTM = 32721
def geo(g): return json.loads(gpd.GeoSeries(g, crs=UTM).to_crs(4326).to_json())["features"]
# ================= tormenta
from pyswmm import Simulation, Nodes, Links
from scipy.sparse.csgraph import minimum_spanning_tree, breadth_first_order
from scipy.spatial.distance import cdist
M = pd.read_pickle(f"{CA}/manzanas2.pkl"); c = gpd.GeoSeries(gpd.points_from_xy([-58.4470], [-34.5985]), crs=4326).to_crs(UTM).iloc[0]
s = M[(M.barrio == "Villa Crespo") & M["sup"].between(6000, 16000)]; s = s.loc[s.distance(c).sort_values().index[:16]]; P = np.c_[s.centroid.x, s.centroid.y]
sal = int(np.argmax(P @ np.array([.6, .8]))); D = cdist(P, P); mst = minimum_spanning_tree(D); o, pre = breadth_first_order(mst + mst.T, sal); ar = s["sup"].values * 1.35 / 1e4; up = ar.copy()
for i in o[::-1]:
    if i != sal: up[pre[i]] += up[i]
z = np.zeros(16)
for i in o:
    if i != sal: z[i] = z[pre[i]] + D[i, pre[i]] * .003
S_ = .003
def diam(ha, k=1.0): q = .85 * 30 / 3.6e6 * ha * 1e4 * k; return max(.3, np.ceil((q * .013 / (.3117 * S_ ** .5)) ** .375 * 20) / 20)
def modelo(lid, k=1.0):
    L = ["[OPTIONS]", "FLOW_UNITS CMS", "INFILTRATION HORTON", "FLOW_ROUTING DYNWAVE", "START_DATE 01/15/2026", "START_TIME 15:00:00", "END_DATE 01/15/2026", "END_TIME 19:00:00", "REPORT_STEP 00:01:00", "WET_STEP 00:01:00", "DRY_STEP 00:05:00", "ROUTING_STEP 2", "ALLOW_PONDING NO", "[RAINGAGES]", "G INTENSITY 0:15 1.0 TIMESERIES T", "[TIMESERIES]", "T 0:00 50", "T 0:15 50", "T 0:30 50", "T 0:45 50", "T 1:00 0", "[EVAPORATION]", "CONSTANT 0", "[SUBCATCHMENTS]"]
    L += [f"S{i} G J{i} {ar[i]:.3f} 85 {ar[i]*1e4/60:.0f} 0.5 0" for i in range(16)] + ["[SUBAREAS]"] + [f"S{i} 0.013 0.15 1.5 5 25 OUTLET" for i in range(16)] + ["[INFILTRATION]"] + [f"S{i} 50 5 4 7 0" for i in range(16)]
    if lid: L += ["[LID_CONTROLS]", "B BC", "B SURFACE 200 0.1 0.1 1 5", "B SOIL 600 0.45 0.2 0.1 120 10 80", "B STORAGE 400 0.6 10 0", "B DRAIN 0 0.5 0 0", "[LID_USAGE]"] + [f"S{i} B 1 {ar[i]*1e4*.08:.1f} 5 0 100 0" for i in range(16)]
    L += ["[JUNCTIONS]"] + [f"J{i} {z[i]:.3f} 2.2 0 0 0" for i in range(16)] + ["[OUTFALLS]", f"Out {z[sal]-.15:.3f} FREE NO", "[CONDUITS]"] + [f"C{i} J{i} J{pre[i]} {D[i,pre[i]]:.1f} 0.013 0 0 0 0" for i in range(16) if i != sal] + [f"C{sal} J{sal} Out 50 0.013 0 0 0 0", "[XSECTIONS]"] + [f"C{i} CIRCULAR {diam(up[i],k):.2f} 0 0 0 1" for i in range(16)] + ["[REPORT]", "INPUT NO", "NODES ALL"]
    f = f"{CA}/t{int(lid)}{k}.inp"; open(f, "w").write("\n".join(L)); pk = 0; fl = np.zeros(16); vol = np.zeros(16); cq = np.zeros(16); ant = None
    with Simulation(f) as sim:
        N, K = Nodes(sim), Links(sim); out = N["Out"]; ant = sim.start_time
        for _ in sim:
            dt = (sim.current_time - ant).total_seconds(); ant = sim.current_time; pk = max(pk, out.total_inflow)
            for i in range(16): q = N[f"J{i}"].flooding; fl[i] = max(fl[i], q); vol[i] += q * dt; cq[i] = max(cq[i], abs(K[f"C{i}"].flow))
        err = sim.flow_routing_error
    return dict(pico=round(pk, 2), agua=round(float(vol.sum())), vol=[round(float(v)) for v in vol], q=[round(float(v), 2) for v in cq], err=round(err, 2))
a, b, e = modelo(0), modelo(1), modelo(1, .7); print("sin", a); print("con", b); print("con, caños 30% menores", e["pico"], e["agua"])
tor = dict(sin=a, con=b, chico=dict(pico=e["pico"], agua=e["agua"]), mz=[int(i) for i in s.index], ha=round(float(ar.sum()), 1), barrio="Villa Crespo", nodos=[f["geometry"]["coordinates"] for f in geo(gpd.points_from_xy(*P.T))], canos=[[i, int(pre[i])] for i in range(16) if i != sal], sal=sal)
# ================= transito
import sumo; SH = sumo.SUMO_HOME; os.environ["SUMO_HOME"] = SH; sys.path.append(f"{SH}/tools"); import sumolib
BB = (-58.3985, -34.6120, -58.3740, -34.5960); T = f"{CA}/sumo"; os.makedirs(T, exist_ok=True)
class F(osmium.SimpleHandler):
    def __init__(s): super().__init__(); s.w = []; s.n = {}
    def way(s, w):
        if w.tags.get("highway") in {"primary", "secondary", "tertiary", "residential", "unclassified", "primary_link", "secondary_link", "tertiary_link", "living_street", "trunk"}:
            try: q = [(n.ref, n.lon, n.lat) for n in w.nodes]
            except osmium.InvalidLocationError: return
            if any(BB[0] < x < BB[2] and BB[1] < y < BB[3] for _, x, y in q): s.w.append((w.id, dict(w.tags), [n[0] for n in q])); s.n.update({r: (x, y) for r, x, y in q})
h = F(); h.apply_file(f"{CR}/caba.osm.pbf", locations=True); osm = ET.Element("osm", version="0.6")
for r, (x, y) in h.n.items(): ET.SubElement(osm, "node", id=str(r), lon=str(x), lat=str(y), version="1")
for i, t, q in h.w:
    w = ET.SubElement(osm, "way", id=str(i), version="1")
    for r in q: ET.SubElement(w, "nd", ref=str(r))
    for k, v in t.items():
        if k in ("highway", "name", "oneway", "lanes", "maxspeed", "junction"): ET.SubElement(w, "tag", k=k, v=v)
ET.ElementTree(osm).write(f"{T}/z.osm")
def run(*a): r = subprocess.run(a, capture_output=True, text=True); assert r.returncode == 0, r.stderr[-1500:]
run("netconvert", "--osm-files", f"{T}/z.osm", "-o", f"{T}/a.net.xml", "--output.street-names", "--geometry.remove", "--junctions.join", "--tls.guess", "--tls.default-type", "actuated", "--no-turnarounds", "--remove-edges.isolated", "--keep-edges.components", "1", "--keep-edges.by-vclass", "passenger", "--no-warnings")
net = sumolib.net.readNet(f"{T}/a.net.xml")
def lonlat(e): return [net.convertXY2LonLat(*p) for p in e.getShape()]
cor = [e.getID() for e in net.getEdges() if "Corrientes" in (e.getName() or "") and all(-58.3925 <= x <= -58.3827 for x, _ in lonlat(e))]; print("tramos cerrados", len(cor), sum(net.getEdge(i).getLength() for i in cor))
ET.ElementTree(ET.fromstring("<edges>" + "".join(f'<edge id="{i}" allow="pedestrian bicycle"/>' for i in cor) + "</edges>")).write(f"{T}/c.edg.xml")
run("netconvert", "-s", f"{T}/a.net.xml", "-e", f"{T}/c.edg.xml", "-o", f"{T}/b.net.xml", "--no-warnings")
run(sys.executable, f"{SH}/tools/randomTrips.py", "-n", f"{T}/b.net.xml", "-o", f"{T}/v.trips.xml", "-e", "3600", "--insertion-rate", "5000", "--fringe-factor", "8", "--min-distance", "700", "--seed", "7", "--vehicle-class", "passenger", "--validate", "--remove-loops")
def corre(n):
    open(f"{T}/{n}.add.xml", "w").write(f'<additional><edgeData id="e" file="{T}/{n}.ed.xml" excludeEmpty="true"/></additional>')
    run("sumo", "-n", f"{T}/{n}.net.xml", "-r", f"{T}/v.trips.xml", "-a", f"{T}/{n}.add.xml", "--tripinfo-output", f"{T}/{n}.ti.xml", "-e", "7200", "--device.rerouting.probability", "1", "--device.rerouting.period", "120", "--time-to-teleport", "200", "--seed", "7", "--no-warnings", "--no-step-log", "--ignore-route-errors")
    ed = {}
    for e in ET.parse(f"{T}/{n}.ed.xml").iter("edge"): ed[e.get("id")] = ed.get(e.get("id"), 0) + int(e.get("entered", 0)) + int(e.get("departed", 0))
    ti = [float(t.get("duration")) for t in ET.parse(f"{T}/{n}.ti.xml").iter("tripinfo")]; return ed, ti
(a, ta), (b, tb) = corre("a"), corre("b"); print("viajes", len(ta), len(tb), "min", np.mean(ta) / 60, np.mean(tb) / 60)
fs = [dict(type="Feature", properties=dict(n=e.getName() or "", a=a.get(e.getID(), 0), b=b.get(e.getID(), 0), c=int(e.getID() in cor)), geometry=dict(type="LineString", coordinates=[[round(x, 5), round(y, 5)] for x, y in lonlat(e)])) for e in net.getEdges() if e.getName()]
q = pd.DataFrame([dict(n=f["properties"]["n"], a=f["properties"]["a"], b=f["properties"]["b"], c=f["properties"]["c"]) for f in fs]); q = q[(q.c == 0)]; r = q.groupby("n").agg(a=("a", "mean"), b=("b", "mean"), k=("a", "size")); r = r[(r.k >= 5) & (r.a > 40)]; r["d"] = r.b - r.a; r["p"] = (r.b / r.a - 1) * 100; r = r.sort_values("d", ascending=False); print(r.head(6)); print(r.tail(3))
tra = dict(geo=dict(type="FeatureCollection", features=fs), sube=[[n, round(x.a), round(x.b), round(x.p)] for n, x in r.head(4).iterrows()], min=[round(np.mean(ta) / 60, 1), round(np.mean(tb) / 60, 1)], viajes=[len(ta), len(tb)])
json.dump(dict(tormenta=tor, transito=tra), open(f"{R}/estudios/datos/simulaciones.json", "w"), ensure_ascii=False, separators=(",", ":"))
