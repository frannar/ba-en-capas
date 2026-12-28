# Buenos Aires en capas

Mapa de capas de la Ciudad de Buenos Aires. Buscás una dirección o tocás el mapa y ves la ficha de esa zona: el barrio, sus datos y su puesto entre los 48, y lo más cercano a pie.

- **Barrios pintados** según un dato elegido, en total o por km².
- **Capas de la Ciudad** (subte, tren, hospitales, centros de salud y más), bajadas de [BA Data](https://data.buenosaires.gob.ar/).
- **Capas en vivo** de OpenStreetMap (comercios, gastronomía, farmacias, bancos, escuelas, plazas), al acercarse al mapa.
- **Búsqueda por dirección** con Nominatim, limitada a la Ciudad.

## Cómo se actualizan los datos

`.github/workflows/datos.yml` corre todos los lunes (y cuando se lo dispara a mano desde Actions). Ejecuta `scripts/actualizar_datos.py`, que lee cada dataset de BA Data, deja los puntos de la Ciudad en `data/*.geojson`, cuenta cuántos hay por barrio en `data/barrios_stats.json` y anota todo en `data/manifest.json`. Si una capa falla, queda la versión anterior.

Para sumar una capa nueva alcanza con agregar una línea a `CAPAS` en el script.

## Ver el sitio en la compu

```
python3 -m http.server 8000
```

y abrir http://localhost:8000.

## Fuentes y licencias

- Datos de la Ciudad: BA Data, Gobierno de la Ciudad de Buenos Aires, licencia CC-BY 2.5 AR.
- Mapa base: © colaboradores de OpenStreetMap.
- Búsqueda: Nominatim. Capas en vivo: Overpass API.

## Estudios (carpeta `estudios/`)

Atlas de 23 estudios a nivel manzana, calle y edificio. Es una página estática: `index.html`, `estudios.js` (textos, colores y resultados de cada estudio), `app.js` (mapa y panel), `datos/` y `paquetes/`.

Para rehacer los datos: correr la acción "Bajar datos crudos de los estudios" (deja todo en la rama `crudos-tmp`) y después, con `CRUDOS` apuntando a esa carpeta, `scripts/calculo_base.py`, `calculo_capas.py`, `calculo_salida.py`, `simular.py` y `empaquetar.py`, en ese orden.

Supuestos: un piso = 3 m; caminata a 4,5 km/h por la red de OpenStreetMap; población del censo 2010; la tormenta y el corte de calle son modelos con supuestos, no mediciones. Las calles de OpenStreetMap se usan bajo licencia ODbL. MapLibre GL JS, licencia BSD.
