'use strict';
{
  const $ = i => document.getElementById(i), IDS = GRUPOS.flatMap(g => g[1]), O = [-58.54, -34.71], CAR = ['calles', 'edif', 'manz'];
  let id = 'sombra', map, listo = false, zona = null, sel = -1, pin, cargas = {}, dir = null;
  const op = {}, est = () => S[id], o = () => op[id], val = (f, ...a) => typeof f == 'function' ? f(...a) : f;
  const traer = n => cargas[n] ||= fetch('datos/' + n + '.json').then(r => { if (!r.ok) throw new Error(n); return r.json(); }).then(d => D[n] = d).catch(e => { delete cargas[n]; throw e; });
  const fc = f => ({ type: 'FeatureCollection', features: f }), punto = (c, p = {}) => ({ type: 'Feature', properties: p, geometry: { type: 'Point', coordinates: c } }), ll = (x, y) => [O[0] + x / 1e5, O[1] + y / 1e5];
  const deserie = (a, p) => { const f = []; for (let i = 0; i < a.length; i += 2) f.push(punto(ll(a[i], a[i + 1]), p)); return f; };
  const NIV = [...Array.from({ length: 14 }, (_, i) => i + 1), 16, 18, 20, 23, 26, 30, 35, 40, 48];

  // ---------- mosaicos, agrupados en paquetes (ver scripts/empaquetar.py)
  const LISTA = new Set(['base-13-1382-2467','base-13-1382-2468','base-13-1382-2469','base-13-1383-2467','base-13-1383-2468','base-13-1383-2469','base-13-1384-2467','base-13-1384-2468','base-14-2764-4934','base-14-2764-4935','base-14-2764-4936','base-14-2764-4937','base-14-2764-4938','base-14-2765-4934','base-14-2765-4935','base-14-2765-4936','base-14-2765-4937','base-14-2765-4938','base-14-2765-4939','base-14-2766-4934','base-14-2766-4935','base-14-2766-4936','base-14-2766-4937','base-14-2766-4938','base-14-2767-4934','base-14-2767-4935','base-14-2767-4936','base-14-2767-4937','base-14-2768-4935','base-14-2768-4936','base-14-2768-4937','base-10','base-11','base-12','edificios-14-2764-4934','edificios-14-2764-4935','edificios-14-2764-4936','edificios-14-2764-4937','edificios-14-2764-4938','edificios-14-2765-4934','edificios-14-2765-4935','edificios-14-2765-4936','edificios-14-2765-4937','edificios-14-2765-4938','edificios-14-2766-4934','edificios-14-2766-4935','edificios-14-2766-4936','edificios-14-2766-4937','edificios-14-2766-4938','edificios-14-2767-4935','edificios-14-2767-4936','edificios-14-2767-4937','edificios-14-2768-4936','edificios-14-2768-4937']), paq = {};
  const paquete = n => paq[n] ||= fetch('paquetes/' + n + '.bin').then(r => { if (!r.ok) throw new Error(n); return r.arrayBuffer(); }).then(b => { const h = new DataView(b).getUint32(0, true); return { b, i: JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, h))), o: 4 + h }; }).catch(e => { delete paq[n]; throw e; });
  async function mosaico(q) { const [c, z, x, y] = q.url.replace('capa://', '').split('/'), n = z < 13 ? c + '-' + z : `${c}-${z}-${x >> 1}-${y >> 1}`, k = `${z}/${x}/${y}`; if (!LISTA.has(n)) return { data: new ArrayBuffer(0) }; const p = await paquete(n), e = p.i[k]; return { data: e ? p.b.slice(p.o + e[0], p.o + e[0] + e[1]) : new ArrayBuffer(0) }; }

  // ---------- mapa
  const capasFijas = () => [
    { id: 'fondo', type: 'background', paint: { 'background-color': '#fffdfa' } },
    { id: 'verdes', type: 'fill', source: 'base', 'source-layer': 'verdes', paint: { 'fill-color': '#e3e8d3' } },
    { id: 'manz', type: 'fill', source: 'base', 'source-layer': 'manzanas', paint: { 'fill-color': GR, 'fill-antialias': false } },
    ...NIV.map((k, j) => ({ id: 'so' + j, type: 'fill', source: 'edif', 'source-layer': 'edificios', minzoom: 14, filter: ['>=', ['get', 'p'], k], layout: { visibility: 'none' }, paint: { 'fill-color': '#aaa197', 'fill-antialias': false, 'fill-translate-anchor': 'map' } })),
    { id: 'edif', type: 'fill', source: 'edif', 'source-layer': 'edificios', minzoom: 14, layout: { visibility: 'none' }, paint: { 'fill-color': GR } },
    { id: 'calles', type: 'line', source: 'base', 'source-layer': 'calles', layout: { visibility: 'none', 'line-cap': 'round' }, paint: { 'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 10, ['match', ['get', 't'], 1, 1.3, .7], 13, ['match', ['get', 't'], 1, 3, 1.9], 16, ['match', ['get', 't'], 1, 12, 8]], 'line-color': GR } },
    { id: 'zonas', type: 'fill', source: 'zonas', layout: { visibility: 'none' }, paint: { 'fill-color': GR, 'fill-opacity': .92 } },
    { id: 'calor', type: 'heatmap', source: 'pts', layout: { visibility: 'none' }, paint: {} },
    { id: 'corte', type: 'line', source: 'corte', layout: { visibility: 'none', 'line-cap': 'round' }, paint: { 'line-width': ['interpolate', ['linear'], ['zoom'], 13, 2.5, 16, 9] } },
    { id: 'canos', type: 'line', source: 'canos', layout: { visibility: 'none' }, paint: { 'line-color': '#5b8aa8', 'line-width': ['+', 2, ['*', 4, ['get', 'q']]] } },
    { id: 'barrios', type: 'line', source: 'base', 'source-layer': 'barrios', paint: { 'line-color': '#2c1c21', 'line-opacity': .35, 'line-width': 1 } },
    { id: 'puntos', type: 'circle', source: 'pts', layout: { visibility: 'none' }, paint: {} },
    { id: 'bocas', type: 'circle', source: 'bocas', layout: { visibility: 'none' }, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 2, 15, 5], 'circle-color': ['match', ['get', 't'], 1, '#5b8aa8', '#2c1c21'], 'circle-stroke-color': '#fffdfa', 'circle-stroke-width': 1.2 } },
    { id: 'ncalles', type: 'symbol', source: 'base', 'source-layer': 'calles', minzoom: 15, filter: ['!=', ['get', 'n'], ''], layout: { 'symbol-placement': 'line', 'symbol-spacing': 380, 'icon-image': ['concat', 'c:', ['get', 'n']], 'icon-rotation-alignment': 'map', 'icon-keep-upright': true, 'icon-padding': 12 } },
    { id: 'nbarrios', type: 'symbol', source: 'nb', maxzoom: 15.5, layout: { 'icon-image': ['concat', 'b:', ['get', 'n']], 'icon-padding': 3 } }
  ];
  function rotulo(k) { const g = k[0] == 'b', t = k.slice(2), q = 2, c = document.createElement('canvas'), x = c.getContext('2d'), f = (g ? '500 13px' : '400 11.5px') + ' Roboto,sans-serif'; x.font = f; c.width = (Math.ceil(x.measureText(t).width) + 8) * q; c.height = 20 * q; x.scale(q, q); x.font = f; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.lineWidth = 3.5; x.strokeStyle = '#fffdfa'; x.strokeText(t, 4, 10.5); x.fillStyle = '#2c1c21'; x.fillText(t, 4, 10.5); return x.getImageData(0, 0, c.width, c.height); }
  function crear() {
    maplibregl.addProtocol('capa', mosaico);
    const s = {}, vac = { type: 'geojson', data: fc([]) }; M.barrios.forEach(b => s[b] = [0, 0, 0]); for (let i = 0; i < M.n; i++) { const a = s[M.barrios[M.b[i]]]; a[0] += M.c[2 * i]; a[1] += M.c[2 * i + 1]; a[2]++; }
    map = new maplibregl.Map({ container: 'map', attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false, preserveDrawingBuffer: true, fadeDuration: 0, minZoom: 9.5, maxZoom: 17.9, maxBounds: [[-58.75, -34.82], [-58.13, -34.42]], bounds: [[-58.533, -34.707], [-58.334, -34.525]], fitBoundsOptions: { padding: 14 },
      style: { version: 8, sources: { base: { type: 'vector', tiles: ['capa://base/{z}/{x}/{y}'], minzoom: 10, maxzoom: 14, bounds: [-58.54, -34.71, -58.33, -34.52], promoteId: { manzanas: 'i' } }, edif: { type: 'vector', tiles: ['capa://edificios/{z}/{x}/{y}'], minzoom: 14, maxzoom: 14, bounds: [-58.5305, -34.7, -58.336, -34.5325] }, zonas: vac, pts: vac, bocas: vac, corte: vac, canos: vac, nb: { type: 'geojson', data: fc(Object.entries(s).map(([n, a]) => punto(ll(a[0] / a[2], a[1] / a[2]), { n }))) } }, layers: capasFijas() } });
    window.__map = map; map.touchZoomRotate.disableRotation(); map.keyboard.disableRotation(); map.addControl(new maplibregl.NavigationControl({ showCompass: false }));
    map.on('styleimagemissing', e => { if (!map.hasImage(e.id)) map.addImage(e.id, rotulo(e.id), { pixelRatio: 2 }); });
    map.on('error', e => { if (!/404/.test(e.error?.message || '') && e.error?.status != 404) console.warn(e.error); });
    map.on('load', () => { listo = true; mostrar(id, 0); }); map.on('move', sombra); map.on('zoomend', () => { leyenda(); aviso(); });
    map.on('mousemove', e => tocar(e, 0)); map.on('mouseout', () => $('tip').style.display = 'none'); map.on('click', e => tocar(e, 1));
  }
  const ver = (l, v) => map.setLayoutProperty(l, 'visibility', v ? 'visible' : 'none'), pinta = (l, p, v) => map.setPaintProperty(l, p, v);

  // ---------- pintar el estudio elegido
  let turno = 0;
  function pintarManz() { const s = est(), c = s.col || R; for (let i = 0; i < M.n; i++) map.setFeatureState({ source: 'base', sourceLayer: 'manzanas', id: i }, { k: s.man(i, o()) }); pinta('manz', 'fill-color', ['match', ['coalesce', ['feature-state', 'k'], -1], ...c.flatMap((x, j) => [j, x]), GR]); }
  function pintar() {
    if (!listo) return; const s = est(), v = o(), z14 = s.edif ? 14 : 25;
    if (s.man) pintarManz(); else pinta('manz', 'fill-color', s.calle || s.calor || s.arbol || s.puntos ? '#f3efe8' : GR);
    map.setLayerZoomRange('manz', 0, s.edif ? 14 : 24); ver('edif', s.edif); ver('calles', s.calle); if (s.calle) pinta('calles', 'line-color', s.calle);
    if (s.edif == 'pisos') pinta('edif', 'fill-color', ['step', ['get', 'p'], R[0], 3, R[1], 5, R[2], 8, R[3], 12, R[4]]);
    if (s.edif == 'limite') { const l = +v.l; pinta('edif', 'fill-color', ['step', ['get', 'p'], '#d9d2c8', l + 1, R[1], l + 3, R[2], l + 6, R[3]]); }
    NIV.forEach((_, j) => ver('so' + j, s.sombra)); if (s.sombra) sombra();
    zona = s.zona ? s.zona(v) : null; ver('zonas', zona);
    if (zona) { map.getSource('zonas').setData(D.zonas.geo); const c = s.colz || R; pinta('zonas', 'fill-color', ['match', ['id'], ...zona.f.flatMap((k, z) => [z, k < 0 ? GR : c[k]]), GR]); }
    ver('calor', s.calor); ver('puntos', s.arbol || s.puntos); ver('bocas', s.bocas); ver('corte', s.corte); ver('canos', s.tormenta);
    if (s.calor) { const p = s.calor(v), n = p.length / 2; map.getSource('pts').setData(fc(deserie(p))); const f = Math.min(1, Math.max(.08, 45 / Math.sqrt(n) / 2.2)); pinta('calor', 'heatmap-radius', ['interpolate', ['exponential', 2], ['zoom'], 10, 5, 11.5, 14, 14, 60, 17, 300]); pinta('calor', 'heatmap-weight', f); pinta('calor', 'heatmap-intensity', ['interpolate', ['linear'], ['zoom'], 10, .55, 12, .8, 15, 1.1]); pinta('calor', 'heatmap-opacity', .9); pinta('calor', 'heatmap-color', ['interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(243,221,179,0)', .12, R[0], .32, R[1], .55, R[2], .78, R[3], 1, R[4]]); }
    if (s.bocas) { const p = D.puntos; map.getSource('bocas').setData(fc([...(s.bocas == 2 ? p.tren.map(t => punto(ll(t[0], t[1]), { t: 1 })) : []), ...deserie(p.bocas, { t: 0 })])); }
    if (s.arbol) { const n = s.arbol(v), t = ++turno; map.getSource('pts').setData(fc([])); traer(n).then(a => { if (t == turno && est() == s) map.getSource('pts').setData(fc(deserie(a))); }).catch(fallo); pinta('puntos', 'circle-color', COLA[v.a] || '#4c7c3c'); pinta('puntos', 'circle-radius', ['interpolate', ['exponential', 1.6], ['zoom'], 10, .9, 13, 2, 16, 6]); pinta('puntos', 'circle-stroke-width', 0); pinta('puntos', 'circle-opacity', .8); }
    if (s.puntos) puntos(s.puntos);
    if (s.corte) { const x = ['get', 'a'], y = ['get', 'b'], w = v.v == 'd' ? ['step', ['-', y, x], '#5b8aa8', -15, '#ddd5ca', 15, R[1], 50, R[3]] : ['step', v.v == 'a' ? x : y, R[0], 50, R[1], 150, R[2], 300, R[3], 500, R[4]]; map.getSource('corte').setData(D.simulaciones.transito.geo); pinta('corte', 'line-color', ['case', ['==', ['get', 'c'], 1], '#e58a5a', w]); }
    if (s.tormenta) tormenta(v.c);
    leyenda(); aviso();
  }
  function puntos(q) {
    const p = D.puntos, E = { centenario: ['Parque Centenario', -58.4320, -34.6064], cordoba: ['Av. Córdoba', -58.3915, -34.5995], la_boca: ['La Boca', -58.3656, -34.6254], palermo: ['Palermo', -58.4115, -34.5838] };
    const f = q == 'anega' ? [...deserie(p.anega, { c: '#5b8aa8', r: 7 }).map((x, i) => (x.properties = { ...x.properties, n: 'Se junta agua', d: p.anegan[i] }, x)), ...deserie(p.esc).map((x, i) => (x.properties = { c: R[2], r: 4, n: p.escn[i], d: 'Escuela' }, x)), ...deserie(p.hos).map((x, i) => (x.properties = { c: R[4], r: 6, n: p.hosn[i], d: 'Salud' }, x))]
      : Object.entries(E).map(([k, [n, x, y]]) => { const a = p.aire[k]; return punto([x, y], { c: a.no2 == null ? '#aaa197' : R[3], r: 13, n, d: a.no2 == null ? 'Sin datos suficientes' : `NO₂: ${fmt(a.no2)} · PM10: ${fmt(a.pm10)}` }); });
    map.getSource('pts').setData(fc(f)); pinta('puntos', 'circle-color', ['get', 'c']); pinta('puntos', 'circle-radius', ['interpolate', ['linear'], ['zoom'], 11, ['*', .7, ['get', 'r']], 15, ['*', 1.5, ['get', 'r']]]); pinta('puntos', 'circle-stroke-width', 1.2); pinta('puntos', 'circle-stroke-color', '#fffdfa'); pinta('puntos', 'circle-opacity', 1);
  }
  function tormenta(c) { const t = D.simulaciones.tormenta, e = t[c]; map.getSource('canos').setData(fc(t.canos.map(([a, b]) => ({ type: 'Feature', properties: { q: e.q[a] }, geometry: { type: 'LineString', coordinates: [t.nodos[a], t.nodos[b]] } })))); map.getSource('pts').setData(fc(t.nodos.map((n, i) => punto(n, { v: e.vol[i], n: 'Manzana ' + (i + 1), d: `${fmt(e.vol[i], 0)} m³ en la calle` })))); ver('puntos', 1); pinta('puntos', 'circle-color', ['step', ['get', 'v'], '#fffdfa', 5, R[2], 100, R[3], 200, R[4]]); pinta('puntos', 'circle-radius', ['interpolate', ['linear'], ['get', 'v'], 0, 7, 300, 26]); pinta('puntos', 'circle-stroke-width', 2); pinta('puntos', 'circle-stroke-color', '#5b8aa8'); pinta('puntos', 'circle-opacity', 1); }
  function sombra() { if (!listo || !est().sombra) return; const s = solEn(+o().h, o().e), px = 512 * 2 ** map.getZoom() / (40075017 * Math.cos(34.61 * Math.PI / 180)), l = Math.min(3 / Math.tan(Math.max(s.alt, .07)), 40) * px; NIV.forEach((k, j) => map.setPaintProperty('so' + j, 'fill-translate', [-s.x * l * k, s.y * l * k])); }
  function leyenda() { const s = est(); if (!s) return; const l = s.zona ? s.ley(o(), zona) : id == 'pisos' ? s.ley(map ? map.getZoom() : 11) : s.ley(o()); $('ley').innerHTML = `<b>${esc(l[0])}</b>` + l[1].map((c, j) => `<span><i style="background:${c}"></i>${esc(l[2][j] ?? '')}</span>`).join(''); }
  function aviso() { const s = est(), a = $('aviso'), z = map.getZoom(), f = s.edif && z < 14; a.hidden = !f; if (f) { a.innerHTML = id == 'pisos' ? '<button>Acercate para ver cada edificio</button>' : '<button>Acercate para ver los edificios</button>'; a.firstChild.onclick = () => map.easeTo({ zoom: 14.8, duration: 700 }); } }
  const fallo = e => { console.warn(e); $('res').textContent = 'No se pudieron cargar los datos. Recargá la página.'; };

  // ---------- panel
  function textos() { const s = est(), v = o(); $('preg').textContent = val(s.preg, v); const [a, ...z] = s.res(v); $('res').innerHTML = `<b>${esc(a)}</b>${z.map(esc).join('<br>')}`; $('ops').querySelectorAll('button').forEach(b => { const d = s.ops.find(x => x.id == b.dataset.o); b.setAttribute('aria-pressed', d.tipo == 'varios' ? v[d.id].has(b.dataset.v) : v[d.id] == b.dataset.v); }); ficha(); }
  function controles() {
    const s = est(), v = o(); $('ops').innerHTML = (s.ops || []).map((d, j) => { const l = d.v && val(d.v), e = l && (Array.isArray(l) ? l.map(x => [x, x]) : (d.orden || Object.keys(l)).map(k => [k, l[k]])), h = j ? '<hr>' : '';
      if (d.tipo == 'rango') return `${h}<label><input type="range" id="op-${d.id}" data-o="${d.id}" min="${d.min}" max="${d.max}" step="${d.paso}" value="${v[d.id]}" aria-label="${d.id == 'h' ? 'Hora' : 'Límite de pisos'}"><output>${d.txt(v[d.id])}</output></label>`;
      if (d.tipo == 'lista') return `${h}<select id="op-${d.id}" data-o="${d.id}" aria-label="Elegir">${e.map(([k, t]) => `<option value="${esc(k)}"${k == v[d.id] ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
      return h + e.map(([k, t]) => `<button data-o="${d.id}" data-v="${esc(k)}">${esc(t)}</button>`).join(''); }).join('');
  }
  const datosDe = s => Promise.all(['puntos', ...(s.datos || [])].map(traer));
  async function mostrar(n, hash = 1) {
    id = IDS.includes(n) ? n : IDS[0]; const s = est(), yo = id; $('tip').style.display = 'none'; indice(0);
    $('cual').textContent = s.corto; $('pos').textContent = `${IDS.indexOf(id) + 1} de ${IDS.length}`; $('herr').textContent = s.herr; $('cod').textContent = s.cod; $('tit').textContent = s.tit; $('des').textContent = s.des; $('ojo').textContent = s.ojo;
    if (hash) try { history.replaceState(null, '', '#' + id); } catch { }
    try { await datosDe(s); } catch (e) { return fallo(e); } if (id != yo) return;
    if (!op[id]) { op[id] = {}; for (const d of s.ops || []) op[id][d.id] = Array.isArray(d.def) ? new Set(d.def) : d.def; }
    controles(); textos(); pintar(); document.querySelector('.panel').scrollTop = 0;
    if (listo && hash != 2 && !dir) { if (s.centro) { const c = s.centro == 'tormenta' ? D.simulaciones.tormenta.nodos.reduce((a, p) => [a[0] + p[0] / 16, a[1] + p[1] / 16], [0, 0]) : s.centro; map.jumpTo({ center: c, zoom: s.zoom }); } else map.fitBounds([[-58.533, -34.707], [-58.334, -34.525]], { padding: 14, duration: 0 }); }
    else if (listo && s.edif && map.getZoom() < 14 && dir) map.jumpTo({ center: dir.ll, zoom: 15.5 });
  }
  let pend; const cambio = () => { textos(); cancelAnimationFrame(pend); pend = requestAnimationFrame(() => est().sombra ? sombra() : pintar()); };
  $('ops').addEventListener('input', e => { const k = e.target.dataset.o; if (!k) return; o()[k] = e.target.value; const d = est().ops.find(x => x.id == k); if (d.tipo == 'rango') e.target.nextElementSibling.textContent = d.txt(+e.target.value); cambio(); });
  $('ops').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const k = b.dataset.o, d = est().ops.find(x => x.id == k); if (d.tipo == 'varios') { const s = o()[k]; s.has(b.dataset.v) ? s.delete(b.dataset.v) : s.add(b.dataset.v); } else o()[k] = b.dataset.v; cambio(); });
  $('indice').innerHTML = GRUPOS.map(([t, l]) => `<div><b>${t}</b>${l.map(k => `<button data-k="${k}">${S[k].corto}</button>`).join('')}</div>`).join('');
  function indice(v) { $('indice').hidden = !v; $('abrir').setAttribute('aria-expanded', !!v); if (v) $('indice').querySelectorAll('button').forEach(b => b.setAttribute('aria-current', b.dataset.k == id)); }
  $('abrir').onclick = e => { e.stopPropagation(); indice($('indice').hidden); }; $('indice').onclick = e => { const b = e.target.closest('button'); if (b) mostrar(b.dataset.k); };
  document.addEventListener('click', e => { if (!$('indice').contains(e.target)) indice(0); if (!e.target.closest('#fb,.dir')) document.querySelectorAll('#sug,.dir ul').forEach(u => u.innerHTML = ''); });
  const paso = d => mostrar(IDS[(IDS.indexOf(id) + d + IDS.length) % IDS.length]); $('ant').onclick = () => paso(-1); $('sig').onclick = () => paso(1);
  addEventListener('keydown', e => { if (e.target.closest('input,select,dialog,.maplibregl-map')) return; if (e.key == 'ArrowRight') paso(1); if (e.key == 'ArrowLeft') paso(-1); if (e.key == 'Escape') indice(0); }); addEventListener('hashchange', () => mostrar(location.hash.slice(1), 0));

  // ---------- cartelito y toque
  function tocar(e, click) {
    if (!listo) return; const s = est(), t = $('tip'), q = l => map.queryRenderedFeatures(e.point, { layers: l })[0]; let h = '', i = -1; const mz = map.queryRenderedFeatures(e.point, { layers: [map.getZoom() < 14 || !s.edif ? 'manz' : 'edif'] })[0]; if (mz) i = mz.properties.i;
    if (s.puntos || s.tormenta) { const p = q(['puntos']); if (p) h = `<b>${esc(p.properties.n)}</b>${esc(p.properties.d || '')}`; }
    else if (s.corte) { const p = map.queryRenderedFeatures([[e.point.x - 5, e.point.y - 5], [e.point.x + 5, e.point.y + 5]], { layers: ['corte'] })[0]; if (p) h = `<b>${esc(p.properties.n)}</b>` + (p.properties.c ? 'Tramo que se cierra' : `Antes: ${p.properties.a} autos<br>Después: ${p.properties.b}`); }
    else if (s.zona) { const p = q(['zonas']); if (p && p.id != null) h = `<b>${esc(D.zonas.b[p.id])}</b>${s.zona ? zona.txt(zona.v[p.id], p.id) : ''}`; }
    else if (s.edif && mz && map.getZoom() >= 14) h = `<b>${mz.properties.p} ${mz.properties.p == 1 ? 'piso' : 'pisos'}</b>`;
    else if (s.calle) { const p = map.queryRenderedFeatures([[e.point.x - 4, e.point.y - 4], [e.point.x + 4, e.point.y + 4]], { layers: ['calles'] })[0]; if (p) { const w = p.properties; h = `<b>${esc(w.n || 'Calle sin nombre')}</b>` + (id == 'subte' ? minT(w.m) + ' hasta el subte' : id == 'verde' ? `${fmt(w.a)} árboles cada 100 m` : w.d ? `Unos ${fmt(w.d, 0)} decibeles` : 'Sin dato'); } }
    if (!h && i >= 0 && s.tip && !s.edif || (id == 'pisos' && !h && i >= 0)) h = `<b>${esc(M.barrios[M.b[i]])}</b>${s.tip(i, o())}`;
    if (h) { t.innerHTML = h; t.style.display = 'block'; const W = map.getContainer().clientWidth, H = map.getContainer().clientHeight; t.style.left = Math.max(6, Math.min(W - t.offsetWidth - 6, e.point.x + 14)) + 'px'; t.style.top = (e.point.y + t.offsetHeight + 20 > H ? e.point.y - t.offsetHeight - 10 : e.point.y + 14) + 'px'; } else t.style.display = 'none';
    map.getCanvas().style.cursor = h ? 'pointer' : '';
    if (click && i >= 0) { dir = { n: 'Esta manzana', i, ll: e.lngLat.toArray() }; marcar(); ficha(); }
  }

  // ---------- direcciones, ficha y comparación
  const norm = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\b(AVENIDA|AVDA|AV|CALLE|PJE|PASAJE)\b\.?/g, ' ').replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  const lindo = t => t.toLowerCase().replace(/(^|[\s.(])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()).replace(/\b(De|Del|La|Las|Los|Y)\b/g, x => x.toLowerCase()).replace(/^./, x => x.toUpperCase()); let calles;
  async function buscar(t) {
    const d = await traer('direcciones'); calles ||= Object.keys(d).map(k => [k, norm(k)]); const x = /^(.*?)\s*(\d{1,5})\s*$/.exec(norm(t)); if (!x || !x[1]) return norm(t).length > 2 ? null : []; const n = +x[2], pal = x[1].split(' ');
    return calles.filter(c => pal.every(p => (' ' + c[1]).includes(' ' + p))).map(([k, c]) => { const a = d[k]; let b = -1, m = 1e9; for (let j = 0; j < a.length; j += 4) { const q = Math.abs(a[j] - n) + ((a[j] ^ n) & 1 ? 12 : 0); if (q < m) { m = q; b = j; } } return { k, m, e: (c == x[1] ? 0 : c.startsWith(x[1]) ? 1 : 2), n: `${lindo(k)} ${n}`, i: a[b + 3], ll: ll(a[b + 1], a[b + 2]), dif: m }; }).filter(r => r.dif < 130).sort((a, b) => a.e - b.e || a.dif - b.dif).slice(0, 6);
  }
  function buscador(inp, ul, fn) {
    let n = 0; const va = async ya => { const y = ++n, t = inp.value; if (t.trim().length < 3) { ul.innerHTML = ''; return; } let r; try { r = await buscar(t); } catch { ul.innerHTML = '<li>No se pudo cargar el buscador.</li>'; return; } if (y != n) return; if (ya && r && r.length) { ul.innerHTML = ''; inp.value = r[0].n; return fn(r[0]); }
      ul.innerHTML = r == null ? '<li>Agregá la altura, por ejemplo 3400.</li>' : r.length ? r.map((x, j) => `<li><button type="button" data-j="${j}">${esc(x.n)} <small>· ${esc(M.barrios[M.b[x.i]])}</small></button></li>`).join('') : '<li>No la encontré en la Ciudad.</li>'; ul.onclick = e => { const b = e.target.closest('button'); if (b) { const x = r[b.dataset.j]; ul.innerHTML = ''; inp.value = x.n; fn(x); } }; };
    inp.oninput = () => va(0); inp.onkeydown = e => { if (e.key == 'Enter') { e.preventDefault(); va(1); } }; }
  buscador($('q'), $('sug'), r => { dir = r; $('q').blur(); marcar(); ficha(); map.flyTo({ center: r.ll, zoom: 15.6, duration: 900 }); if (innerWidth > 900) document.querySelector('.panel').scrollTo({ top: $('ficha').offsetTop - document.querySelector('.panel').offsetTop - 8, behavior: 'smooth' }); else document.querySelector('figure').scrollIntoView({ behavior: 'smooth' }); }); $('fb').onsubmit = e => e.preventDefault();
  function marcar() { pin ||= new maplibregl.Marker({ color: '#e58a5a' }); pin.setLngLat(dir.ll).addTo(map); }
  const datos = i => [['Subte', minT(m('subte', i)), -m('subte', i)], ['Tren', minT(m('tren', i)), -m('tren', i)], ['Líneas de colectivo a 5 min', M.lineas[i], M.lineas[i]], ['Súper o almacén', minT(m('super', i)), -m('super', i)], ['Farmacia', minT(m('farmacia', i)), -m('farmacia', i)], ['Escuela', minT(m('escuela', i)), -m('escuela', i)], ['Hospital o CeSAC', minT(m('salud', i)), -m('salud', i)], ['Plaza o parque', minT(m('plaza', i)), -m('plaza', i)], ['Banco o cajero', minT(m('cajero', i)), -m('cajero', i)], ['Lo diario a 15 min', SEIS.filter(k => m(k, i) <= 15).length + ' de 6', SEIS.filter(k => m(k, i) <= 15).length], ['Ruido de día', M.db[i] ? M.db[i] + ' dB' : 'sin dato', M.db[i] ? -M.db[i] : null], ['Árboles en la manzana', M.arb[i], M.arb[i]], ['Pisos, promedio', fmt(M.pisos[i]), null], ['Locales en la manzana', `${M.loc[i]}${M.cerr[i] ? ` (${M.cerr[i]} ${M.cerr[i] == 1 ? 'cerrado' : 'cerrados'})` : ''}`, null]];
  function ficha() { if (!dir) { $('ficha').innerHTML = ''; return; } const i = dir.i, s = est(); $('ficha').innerHTML = `<h2>${esc(dir.n)}</h2><small>${esc(M.barrios[M.b[i]])}</small>${s.tip ? `<p><b>En este estudio:</b> ${s.tip(i, o())}</p>` : ''}<dl>${datos(i).map(([a, b]) => `<dt>${a}</dt><dd>${esc(b)}</dd>`).join('')}</dl><button class="bt" id="bc2">Comparar con otra</button> <button class="bt" id="bq">Quitar</button>`; $('bc2').onclick = () => comparar(); $('bq').onclick = () => { dir = null; pin?.remove(); $('q').value = ''; ficha(); }; }
  function comparar() {
    const par = [dir, null]; $('dc').innerHTML = `<h2>Compará dos direcciones</h2><div class="dos">${[0, 1].map(j => `<div class="dir"><input type="search" id="d${j}" placeholder="${j ? 'Santa Fe 2100' : 'Corrientes 3400'}" aria-label="Dirección ${j + 1}"><ul></ul></div>`).join('')}</div><div id="tc"></div>`; if (dir && dir.n != 'Esta manzana') $('d0').value = dir.n; else par[0] = dir;
    const tabla = () => { if (!par[0] || !par[1]) { $('tc').innerHTML = `<p>${par[0] ? (par[0].n == 'Esta manzana' ? 'La primera es la manzana que marcaste en el mapa. ' : '') + 'Escribí la otra dirección.' : 'Escribí las dos direcciones, con altura.'}</p>`; return; } const [a, b] = par.map(p => datos(p.i)); $('tc').innerHTML = `<table><thead><tr><th></th>${par.map(p => `<th>${esc(p.n)}<br><small>${esc(M.barrios[M.b[p.i]])}</small></th>`).join('')}</tr></thead><tbody>${a.map((x, j) => { const y = b[j], g = x[2] == null || y[2] == null || x[1] == y[1] ? 0 : x[2] > y[2] ? 1 : 2; return `<tr><td>${x[0]}</td><td${g == 1 ? ' class="g"' : ''}>${esc(x[1])}</td><td${g == 2 ? ' class="g"' : ''}>${esc(y[1])}</td></tr>`; }).join('')}</tbody></table><p><small>En naranja, la que sale mejor en cada fila.</small></p>`; };
    [0, 1].forEach(j => buscador($('d' + j), $('d' + j).nextElementSibling, r => { par[j] = r; tabla(); })); tabla(); $('dlg').showModal();
  }
  $('bcomp').onclick = comparar; $('cerrar').onclick = () => $('dlg').close(); $('dlg').onclick = e => { if (e.target == $('dlg')) $('dlg').close(); };

  // ---------- imagen para compartir (1080 x 1350)
  function lineas(x, t, w) { const r = []; for (const p of t.split('\n')) { let l = ''; for (const a of p.trim().split(' ')) { const n = l ? l + ' ' + a : a; if (x.measureText(n).width > w && l) { r.push(l); l = a; } else l = n; } r.push(l); } return r; }
  $('bshare').onclick = async () => {
    await document.fonts.ready; const s = est(), c = document.createElement('canvas'), x = c.getContext('2d'), W = 1080, H = 1350, P = 80, A = W - 2 * P; c.width = W; c.height = H; x.fillStyle = '#2c1c21'; x.fillRect(0, 0, W, H); x.textBaseline = 'top';
    const mono = '400 25px "Roboto Mono",monospace'; x.font = mono; const pr = lineas(x, val(s.preg, o()), A - 60), rs = s.res(o()).slice(0, 2).flatMap((t, j) => lineas(x, t, A - 60).map(l => [l, j])); let y = 70; const h = 50 + 36 + pr.length * 36 + 28 + rs.length * 36 + 14;
    x.strokeStyle = '#f3e3d0'; x.lineWidth = 3; x.beginPath(); x.roundRect(P, y, A, h, 18); x.save(); x.clip(); x.fillStyle = '#4a343a'; x.fillRect(P, y, A, 50); x.restore(); x.stroke(); x.beginPath(); x.moveTo(P, y + 50); x.lineTo(P + A, y + 50); x.stroke(); for (let j = 0; j < 3; j++) { x.beginPath(); x.arc(P + 30 + j * 30, y + 25, 9, 0, 7); x.stroke(); }
    x.fillStyle = '#f3e3d0'; x.font = '400 23px Roboto,sans-serif'; x.textAlign = 'center'; x.fillText(s.herr, W / 2, y + 13); x.textAlign = 'left'; x.font = mono; let t = y + 68; pr.forEach(l => { x.fillText(l, P + 30, t); t += 36; }); t += 8; x.strokeStyle = '#8d7469'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(P, t); x.lineTo(P + A, t); x.stroke(); t += 16; rs.forEach(([l, j]) => { x.fillStyle = j ? '#f3e3d0' : '#e58a5a'; x.fillText(l, P + 30, t); t += 36; });
    x.font = '800 62px Roboto,sans-serif'; const ti = lineas(x, s.tit.toUpperCase(), A); x.font = '400 28px Roboto,sans-serif'; const de = lineas(x, s.des, A).slice(0, 4), pie = ti.length * 66 + de.length * 39 + 100; y += h + 20; const mh = H - y - pie - 30, q = map.getCanvas(), e = Math.max(A / q.width, mh / q.height), sw = A / e, sh = mh / e;
    x.save(); x.beginPath(); x.roundRect(P, y, A, mh, 10); x.clip(); x.fillStyle = '#fffdfa'; x.fillRect(P, y, A, mh); x.drawImage(q, (q.width - sw) / 2, (q.height - sh) / 2, sw, sh, P, y, A, mh); x.restore();
    const lg = [...$('ley').querySelectorAll('span')].map(n => [n.firstChild.style.background, n.textContent]); x.font = '400 21px Roboto,sans-serif'; const lw = Math.max(...lg.map(l => x.measureText(l[1]).width)) + 58, lh = lg.length * 29 + 18; x.fillStyle = '#fffdfaee'; x.fillRect(P + A - lw - 10, y + mh - lh - 10, lw, lh); lg.forEach(([k, n], j) => { x.fillStyle = k; x.fillRect(P + A - lw + 4, y + mh - lh + 3 + j * 29, 20, 20); x.fillStyle = '#2c1c21'; x.fillText(n, P + A - lw + 34, y + mh - lh + 2 + j * 29); });
    y += mh + 28; x.fillStyle = '#f3e3d0'; x.font = '800 62px Roboto,sans-serif'; ti.forEach(l => { x.fillText(l, P, y); y += 66; }); y += 8; x.font = '400 28px Roboto,sans-serif'; de.forEach(l => { x.fillText(l, P, y); y += 39; }); x.fillStyle = '#c9b3a6'; x.font = '400 21px Roboto,sans-serif'; x.fillText('Buenos Aires en capas · Datos: BA Data y © OpenStreetMap', P, H - 48);
    const u = c.toDataURL('image/png'); $('dc').innerHTML = `<h2>Tu imagen</h2><img src="${u}" alt="Imagen del estudio ${esc(s.corto)}"><a class="bt" style="display:inline-flex;align-items:center;text-decoration:none" download="ba-en-capas-${id}.png" href="${u}">Descargar</a><p style="margin-top:12px"><small>Si no se descarga, mantené apretada la imagen o hacé clic derecho y elegí guardarla. Se arma con lo que estás viendo en el mapa.</small></p>`; $('dlg').showModal();
  };

  // ---------- arranque
  const h0 = location.hash.slice(1); if (IDS.includes(h0)) id = h0;
  Promise.all([traer('manzanas'), traer('puntos')]).then(([a]) => { M = a; return document.fonts.load('500 13px Roboto').catch(() => { }); }).then(() => { mostrar(id, 0); crear(); }).catch(fallo);
}
