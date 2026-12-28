#!/bin/bash
# Segunda tanda de datos crudos: edificios con altura, aperturas y cierres de locales, temperaturas
mkdir -p crudos tmp; cd tmp
C=https://cdn.buenosaires.gob.ar/datosabiertos/datasets
trozos(){ # url salida: baja en 10 partes a la vez
  n=$(curl -sIL -m 60 "$1" | tr -d '\r' | awk 'tolower($1)=="content-length:"{x=$2}END{print x}'); echo "$2 pesa $n"
  p=$((n/10+1)); for i in $(seq 0 9); do curl -sSL --retry 4 -m 900 -r $((i*p))-$(( (i+1)*p-1 < n-1 ? (i+1)*p-1 : n-1 )) "$1" -o "$2.$i" & done; wait
  cat $(seq -f "$2.%g" 0 9) > "$2"; ls -la "$2"; }
trozos $C/secretaria-de-desarrollo-urbano/tejido-urbano/tejido.zip tejido.zip
unzip -qo tejido.zip -d t; find t -type f -exec ls -la {} \;
s=$(find t -iname '*.shp' | head -1); ogrinfo -so -al "$s" | head -60
ogr2ogr -t_srs EPSG:4326 -nlt PROMOTE_TO_MULTI -skipfailures -nln tejido -f GPKG ../crudos/tejido.gpkg "$s" 2>&1 | head -5
gzip -f ../crudos/tejido.gpkg
for q in mapa-oportunidades-comerciales-moc registro-temperatura-ciudad; do
  curl -sSL -m 60 "https://data.buenosaires.gob.ar/api/3/action/package_show?id=$q" | python3 -c "
import json,sys
for r in json.load(sys.stdin)['result']['resources']: print(r['url'],'|',r.get('description'))" > l.txt; cat l.txt
  cut -d' ' -f1 l.txt | grep -Ei '\.(csv|geojson|txt)$' | while read u; do f=$(basename "$u"); curl -sSL -m 300 "$u" -o "$f"; echo "--- $f"; ls -la "$f"; head -3 "$f" | cut -c1-600; gzip -c "$f" > ../crudos/$f.gz; done
done
cd ../crudos
for f in *; do if [ $(stat -c%s "$f") -gt 90000000 ]; then split -b 90M "$f" "$f.p" && rm "$f"; fi; done; ls -la
