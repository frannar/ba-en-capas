#!/bin/bash
# Baja los datos crudos de los estudios (BA Data y OpenStreetMap) a crudos/
mkdir -p crudos tmp; cd tmp
API="https://data.buenosaires.gob.ar/api/3/action"
echo "inicio $(date -u +%T)"; for q in ruido temperatura calor aire colectivos riesgo censo; do
  echo "== busqueda $q"; curl -sSL -m 60 "$API/package_search?rows=15&q=$q" | python3 -c "
import json,sys
for p in json.load(sys.stdin)['result']['results']: print(p['name'],'|',p['title'],'|',[r['url'].rsplit('/',1)[-1] for r in p['resources']][:8])"
done
for ds in tejido-urbano manzanas arbolado-publico-lineal relevamiento-usos-suelo subte-estaciones colectivos-paradas delitos espacios-verdes informacion-censal-por-radio mapa-de-ruido mapa-ruido calidad-aire; do
  curl -sSL -m 120 "$API/package_show?id=$ds" -o $ds.json
  echo "== $ds"; python3 - "$ds" <<'P'
import json,sys
try:
    for x in json.load(open(sys.argv[1]+'.json'))['result']['resources']: print(x.get('format'),x.get('size'),x.get('name'),x['url'])
except Exception as e: print('ERR',e)
P
done
osm(){
  curl -sSL -m 700 -w '%{http_code} %{size_download} %{time_total}\n' https://download.geofabrik.de/south-america/argentina-latest.osm.pbf -o ar.pbf
  osmium extract -b -58.54,-34.71,-58.33,-34.52 ar.pbf -o ../crudos/caba.osm.pbf --overwrite; }
bajar(){ # dataset, patron, salida
  url=$(python3 - "$1" "$2" <<'P'
import json,sys,re
try: r=json.load(open(sys.argv[1]+'.json'))['result']['resources']
except Exception: r=[]
c=[x['url'] for x in r if re.search(sys.argv[2],x['url'],re.I) and not re.search(r'\.(pdf|xlsx?|docx?|kml)$',x['url'],re.I)]
def k(u):
    f=u.rsplit('/',1)[-1].lower()
    return max([int(a) for a in re.findall(r'20[0-3]\d',f)] or [0]),'geojson' in f,f.endswith('.zip'),f.endswith('.csv')
print(max(c,key=k) if c else '')
P
)
  echo ">> $3 <- $url"; [ -z "$url" ] && return
  f="$3-$(basename "$url")"; curl -sSL -m 700 -w '%{http_code} %{size_download} %{time_total}\n' "$url" -o "$f"; ls -la "$f"
  src="$f"; case "$f" in *.zip) mkdir -p "$3-z"; unzip -qo "$f" -d "$3-z"; find "$3-z" -type f | head; src=$(find "$3-z" \( -iname '*.shp' -o -iname '*.geojson' -o -iname '*.csv' \) | head -1);; esac
  case "$src" in
   *.csv) head -3 "$src" | cut -c1-900; gzip -c "$src" > ../crudos/$3.csv.gz;;
   *) ogrinfo -so -al "$src" | head -60; ogr2ogr -t_srs EPSG:4326 -nlt PROMOTE_TO_MULTI -skipfailures -f GPKG ../crudos/$3.gpkg "$src" 2>&1 | head -5; gzip -f ../crudos/$3.gpkg;;
  esac
}
export API; export -f bajar osm
lanzar(){ timeout 900 bash -c "$2" > log-$1.txt 2>&1 || echo "CORTADO $1" >> log-$1.txt; }
lanzar osm osm &
lanzar tejido "bajar tejido-urbano '.' tejido" &
lanzar manzanas "bajar manzanas '.' manzanas" &
lanzar arbolado "bajar arbolado-publico-lineal '.' arbolado" &
lanzar usos "bajar relevamiento-usos-suelo '.' usos" &
lanzar bocas "bajar subte-estaciones 'boca' bocas" &
lanzar colectivos "bajar colectivos-paradas '.' colectivos" &
lanzar delitos "bajar delitos '.' delitos" &
lanzar verdes "bajar espacios-verdes '.' verdes" &
lanzar radios "bajar informacion-censal-por-radio '.' radios" &
lanzar ruido "bajar mapa-de-ruido '.' ruido" &
lanzar ruido2 "bajar mapa-ruido '.' ruido2" &
lanzar aire "bajar calidad-aire '.' aire" &
wait
for l in log-*.txt; do echo "#### $l"; cat $l; done
echo "fin $(date -u +%T)"
cd ../crudos
for f in *; do if [ $(stat -c%s "$f") -gt 90000000 ]; then split -b 90M "$f" "$f.p" && rm "$f"; fi; done; ls -la
