(async function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dist = (a, b, c, d) => { const r = Math.PI / 180, x = (d - b) * r * Math.cos((a + c) / 2 * r), y = (c - a) * r; return Math.sqrt(x * x + y * y) * 6371000; };
  const walk = m => Math.max(1, Math.round(m * 1.3 / 75)); // línea recta × 1,3, a 75 m por minuto
  const fmt = (v, dec) => v == null || !isFinite(v) ? '–' : v.toLocaleString('es-AR', { maximumFractionDigits: dec || 0, minimumFractionDigits: dec || 0 });
  const auto = v => v == null ? '–' : Math.abs(v) >= 100 ? fmt(v) : Math.abs(v) >= 10 ? fmt(v, 1) : fmt(v, 2);

  const SUBTE = { A: '#18a9d6', B: '#e30613', C: '#0067b1', D: '#00965e', E: '#6c2c91', H: '#f2c200' };
  const TEMA_COLOR = { Transporte: '#334155', Salud: '#c2410c', Educación: '#7c3aed', Cultura: '#be185d', Deporte: '#0e7490', Comercio: '#1d4ed8', Inmuebles: '#a16207', Ambiente: '#15803d', Seguridad: '#475569', Gente: '#0f766e' };
  const RAMP = ['#e8f1f8', '#b9d4ea', '#7fb1d6', '#3f86bd', '#1b5a96'];
  const VIVO = [
    { id: 'comercios', label: 'Comercios', color: '#1d4ed8', q: 'nwr["shop"]' },
    { id: 'gastro', label: 'Gastronomía', color: '#c2410c', q: 'nwr["amenity"~"^(restaurant|cafe|bar|fast_food|ice_cream|pub)$"]' },
    { id: 'farmacias_osm', label: 'Farmacias', color: '#15803d', q: 'nwr["amenity"="pharmacy"]' },
    { id: 'bancos_osm', label: 'Bancos y cajeros', color: '#334155', q: 'nwr["amenity"~"^(bank|atm)$"]' },
    { id: 'educacion', label: 'Escuelas y jardines', color: '#7c3aed', q: 'nwr["amenity"~"^(school|kindergarten|college|university)$"]' },
    { id: 'verde_osm', label: 'Plazas y parques', color: '#15803d', q: 'nwr["leisure"~"^(park|garden|playground)$"]' }
  ];
  const ZOOM_VIVO = 15;
  const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
  const VIEWBOX = '-58.531,-34.527,-58.335,-34.705';

  // ---------- datos
  const get = f => fetch('data/' + f, { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(f); return r.json(); });
  let man, barriosGJ, stats, lineas, grupos;
  try {
    [man, barriosGJ, stats, lineas, grupos] = await Promise.all([get('manifest.json'), get('barrios.geojson'), get('barrios_stats.json'),
      get('subte_lineas.geojson').catch(() => null), get('grupos.json').catch(() => ({}))]);
  } catch (e) {
    $('card').innerHTML = '<p class="empty">No pude cargar los datos. Probá recargar la página.</p>';
    return;
  }
  const capas = man.capas.map(c => Object.assign({ modo: c.archivo ? 'puntos' : 'conteo' }, c));
  const capaPorId = Object.fromEntries(capas.map(c => [c.id, c]));
  const capaData = {};
  const B = barriosGJ.features.map(f => ({ n: f.properties.nombre, c: f.properties.comuna, s: stats[f.properties.nombre] || {}, f }));
  const hayPob = B.some(b => b.s.poblacion > 0);
  const area = b => b.s.area || 0;
  const pob = b => b.s.poblacion || 0;
  const sumB = k => B.reduce((t, b) => t + (b.s[k] || 0), 0);

  // indicadores: cada capa + superficie
  const IND = capas.filter(c => B.some(b => b.s[c.id] != null)).map(c => ({
    id: c.id, label: c.label, tema: c.tema, modo: c.modo, unidad: c.unidad, k: c.modo === 'suma' && c.id !== 'poblacion' ? 1 : 10000,
    medidas: c.modo === 'mediana' ? ['valor'] : c.id === 'poblacion' ? ['total', 'km2'] : hayPob ? ['total', 'km2', 'hab'] : ['total', 'km2']
  }));
  IND.push({ id: 'area', label: 'Superficie', tema: 'Barrio', modo: 'area', unidad: 'km²', medidas: ['valor'] });
  const MEDIDA = { total: 'Total', km2: 'Por km²', hab: 'Cada 10.000 hab.', valor: 'Valor' };
  const crudo = (i, b) => i.id === 'area' ? area(b) : b.s[i.id];
  function valor(i, b, m) {
    const v = crudo(i, b);
    if (v == null) return null;
    if (m === 'km2') return area(b) ? v / area(b) : null;
    if (m === 'hab') return pob(b) ? v / pob(b) * i.k : null;
    return v;
  }
  function ciudad(i, m) { // valor de la Ciudad entera, comparable con el del barrio
    if (i.modo === 'mediana') { const vs = B.map(b => crudo(i, b)).filter(v => v != null).sort((a, b) => a - b); return vs.length ? vs[Math.floor(vs.length / 2)] : null; }
    if (i.id === 'area') return sumB('area') / B.length;
    const t = sumB(i.id);
    if (m === 'km2') return t / sumB('area');
    if (m === 'hab') return sumB('poblacion') ? t / sumB('poblacion') * i.k : null;
    return t / B.length;
  }
  const unidadDe = (i, m) => m === 'km2' ? (i.id === 'poblacion' ? 'hab. por km²' : (i.unidad ? i.unidad + ' ' : '') + 'por km²') : m === 'hab' ? (i.k === 1 ? (i.unidad || '') + ' por habitante' : 'cada 10.000 hab.') : (i.unidad || '');

  // ---------- estado en la dirección
  const def = IND.find(i => i.id === 'poblacion') || IND[0];
  const state = { pintar: def.id, medida: def.medidas.includes('km2') ? 'km2' : def.medidas[0], on: new Set(capaPorId.subte ? ['subte'] : []), vivo: new Set(), sel: null, pt: null, tab: 'zona' };
  function leerHash() {
    const h = new URLSearchParams(location.hash.slice(1));
    const i = IND.find(x => x.id === h.get('pintar'));
    if (i) { state.pintar = i.id; state.medida = i.medidas.includes(h.get('m')) ? h.get('m') : i.medidas[0]; }
    if (h.has('capas')) state.on = new Set(h.get('capas').split(',').filter(id => capaPorId[id] && capaPorId[id].archivo));
    if (h.has('vivo')) state.vivo = new Set(h.get('vivo').split(',').filter(id => VIVO.some(v => v.id === id)));
    const p = (h.get('p') || '').split(',').map(Number);
    if (p.length === 2 && p.every(isFinite)) state.pt = p;
    const v = (h.get('v') || '').split(',').map(Number);
    return v.length === 3 && v.every(isFinite) ? v : null;
  }
  function guardarHash() {
    const c = map.getCenter(), h = new URLSearchParams();
    h.set('v', [c.lat.toFixed(5), c.lng.toFixed(5), map.getZoom()].join(','));
    h.set('pintar', state.pintar); h.set('m', state.medida);
    if (state.on.size) h.set('capas', [...state.on].join(','));
    if (state.vivo.size) h.set('vivo', [...state.vivo].join(','));
    if (state.pt) h.set('p', state.pt.map(x => x.toFixed(5)).join(','));
    history.replaceState(null, '', '#' + h.toString().replace(/%2C/g, ','));
  }
  const vista = leerHash();

  // ---------- mapa
  const map = L.map('map', { preferCanvas: true, minZoom: 11, maxZoom: 19, zoomSnap: 0.5, zoomControl: false, maxBounds: [[-34.80, -58.66], [-34.43, -58.22]] });
  L.control.zoom({ position: 'topright' }).addTo(map);
  let base = null;
  try {
    if (L.maplibreGL && window.maplibregl) {
      base = L.maplibreGL({ style: 'https://tiles.openfreemap.org/styles/positron', attribution: '<a href="https://openfreemap.org">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/">OpenMapTiles</a> Datos de <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);
    }
  } catch (e) { base = null; }
  if (!base) L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 16, maxZoom: 19, attribution: 'Esri, HERE, Garmin, © colaboradores de OpenStreetMap' }).addTo(map);
  if (vista) map.setView([vista[0], vista[1]], vista[2]); else map.fitBounds([[-34.705, -58.531], [-34.527, -58.335]], { padding: [10, 10] });
  map.createPane('barrios').style.zIndex = 350;
  map.createPane('lineas').style.zIndex = 420;

  const polys = B.map((b, i) => {
    const p = L.geoJSON(b.f, { pane: 'barrios', style: { weight: 1, color: '#fff', opacity: .9, fillOpacity: 0.62 } }).addTo(map);
    p.on('click', e => elegir(e.latlng.lat, e.latlng.lng, i));
    p.bindTooltip(() => tooltip(i), { sticky: true });
    return p;
  });
  map.on('click', e => { if (barrioEn(e.latlng.lat, e.latlng.lng) < 0) elegir(e.latlng.lat, e.latlng.lng, -1); });
  const etiquetas = L.layerGroup();
  B.forEach((b, i) => L.marker(polys[i].getBounds().getCenter(), { icon: L.divIcon({ className: 'blabel', html: esc(b.n), iconSize: null }), interactive: false, keyboard: false }).addTo(etiquetas));
  const verEtiquetas = () => { const z = map.getZoom(); (z >= 12.5 && z < 15.5) ? etiquetas.addTo(map) : etiquetas.remove(); };
  map.on('zoomend', verEtiquetas); verEtiquetas();

  function dentro(x, y, ring) { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [x1, y1] = ring[i], [x2, y2] = ring[j]; if ((y1 > y) !== (y2 > y) && x < (x2 - x1) * (y - y1) / (y2 - y1) + x1) c = !c; } return c; }
  function barrioEn(lat, lon) { return B.findIndex(b => { const g = b.f.geometry; return (g.type === 'MultiPolygon' ? g.coordinates : [g.coordinates]).some(p => dentro(lon, lat, p[0])); }); }

  // ---------- colorear barrios (cortes por quintiles)
  const ind = () => IND.find(i => i.id === state.pintar);
  let cortes = [];
  function clase(v) { if (v == null) return -1; let k = 0; while (k < cortes.length && v > cortes[k]) k++; return k; }
  function puesto(i, b, m) { const v = valor(i, b, m); if (v == null) return null; return 1 + B.filter(x => (valor(i, x, m) ?? -Infinity) > v).length; }
  function tooltip(k) { const i = ind(), v = valor(i, B[k], state.medida); return `<b>${esc(B[k].n)}</b><br>${esc(i.label)}: ${auto(v)} ${esc(unidadDe(i, state.medida))}`; }
  function pintar() {
    const i = ind(), m = state.medida;
    const vals = B.map(b => valor(i, b, m)), ok = vals.filter(v => v != null).sort((a, b) => a - b);
    cortes = [1, 2, 3, 4].map(q => ok[Math.min(ok.length - 1, Math.floor(ok.length * q / 5))]);
    B.forEach((b, k) => {
      const c = clase(vals[k]);
      polys[k].setStyle({ fillColor: c < 0 ? '#e5e7eb' : RAMP[c], weight: state.sel === k ? 2.5 : 1, color: state.sel === k ? '#111827' : '#fff' });
      if (state.sel === k) polys[k].bringToFront();
    });
    const ticks = [ok[0]].concat(cortes, [ok[ok.length - 1]]);
    $('legend').innerHTML = `<div class="bar">${RAMP.map(c => `<i style="background:${c}"></i>`).join('')}</div><div class="ticks">${[ticks[0], ticks[2], ticks[4], ticks[5]].map(auto).map(t => `<span>${t}</span>`).join('')}</div><div class="cap">${esc(i.label)}${unidadDe(i, m) ? ', ' + esc(unidadDe(i, m)) : ''}. Cada color agrupa un quinto de los barrios.</div>`;
    $('pintar').value = i.id;
    $('medida').innerHTML = ['total', 'km2', 'hab', 'valor'].filter(x => i.medidas.includes(x)).map(x => `<button type="button" data-m="${x}" aria-pressed="${x === m}">${x === 'hab' && i.k === 1 ? 'Por habitante' : MEDIDA[x]}</button>`).join('');
    $('medida').querySelectorAll('button').forEach(bt => bt.onclick = () => { state.medida = bt.dataset.m; pintar(); render(); guardarHash(); });
    ranking();
  }
  const temasDe = {};
  IND.forEach(i => (temasDe[i.tema] = temasDe[i.tema] || []).push(i));
  $('pintar').innerHTML = Object.entries(temasDe).map(([t, is]) => `<optgroup label="${esc(t)}">${is.map(i => `<option value="${esc(i.id)}">${esc(i.label)}</option>`).join('')}</optgroup>`).join('');
  $('pintar').onchange = e => { const i = IND.find(x => x.id === e.target.value); state.pintar = i.id; if (!i.medidas.includes(state.medida)) state.medida = i.medidas.includes('hab') ? 'hab' : i.medidas[0]; pintar(); render(); guardarHash(); };

  // ---------- ranking de los 48 barrios
  function ranking() {
    const i = ind(), m = state.medida;
    const rows = B.map((b, k) => ({ k, b, v: valor(i, b, m) })).filter(r => r.v != null).sort((a, b) => b.v - a.v);
    const max = rows.length ? rows[0].v : 1, prom = ciudad(i, m);
    $('ranking').innerHTML = `<h2>${esc(i.label)}</h2><p class="sub">${esc(unidadDe(i, m) || MEDIDA[m])}. Ciudad: ${auto(prom)}${i.modo === 'mediana' ? ' (mediana)' : m === 'total' ? ' (promedio por barrio)' : ''}.</p><div class="bars rank">` +
      rows.map((r, n) => `<div class="row${state.sel === r.k ? ' sel' : ''}" data-k="${r.k}"><span class="pos">${n + 1}</span><div><div class="name">${esc(r.b.n)}</div><div class="track"><div class="fill" style="width:${Math.max(1, r.v / max * 100)}%"></div></div></div><span class="num">${auto(r.v)}</span></div>`).join('') + '</div>';
    $('ranking').querySelectorAll('.row').forEach(el => el.onclick = () => { const k = +el.dataset.k; const c = polys[k].getBounds().getCenter(); map.fitBounds(polys[k].getBounds(), { padding: [30, 30] }); elegir(c.lat, c.lng, k, true); });
  }

  // ---------- capas de puntos
  const subteDe = d => { const m = String(d || '').toUpperCase().match(/\b([ABCDEH])\b/) || String(d || '').toUpperCase().match(/([ABCDEH])$/); return m ? m[1] : null; };
  const colorCapa = c => TEMA_COLOR[c.tema] || '#334155';
  const grupos_ = {}, cargando = {};
  function cargarCapa(c) {
    if (!c.archivo) return Promise.resolve();
    if (!cargando[c.id]) cargando[c.id] = get(c.archivo).then(g => { capaData[c.id] = g.features; armarCapa(c); }).catch(() => { capaData[c.id] = []; });
    return cargando[c.id];
  }
  function armarCapa(c) {
    const g = grupos_[c.id];
    if (c.id === 'subte' && lineas) L.geoJSON(lineas, { pane: 'lineas', style: f => ({ color: SUBTE[f.properties.linea] || '#111', weight: 4, opacity: 0.9 }), interactive: false }).addTo(g);
    (capaData[c.id] || []).forEach(f => {
      const [x, y] = f.geometry.coordinates, p = f.properties;
      let m;
      if (c.id === 'hospitales') m = L.marker([y, x], { icon: L.divIcon({ className: '', html: '<div class="hx">H</div>', iconSize: [14, 14] }) });
      else {
        const l = c.id === 'subte' ? subteDe(p.d) : null;
        m = L.circleMarker([y, x], { pane: c.id === 'subte' ? 'lineas' : 'overlayPane', radius: c.id === 'subte' ? 5 : 4, color: '#fff', weight: 1.5, fillColor: l ? SUBTE[l] : colorCapa(c), fillOpacity: 1 });
      }
      m.bindPopup(`<b>${esc(p.n || c.label)}</b>${p.d ? '<br>' + esc(c.id === 'subte' ? 'Línea ' + (subteDe(p.d) || p.d) : p.d) : ''}${p.e ? '<br><span class="muted">' + esc(p.e) + '</span>' : ''}`);
      m.addTo(g);
    });
  }
  const temasPuntos = {};
  capas.filter(c => c.archivo).forEach(c => (temasPuntos[c.tema] = temasPuntos[c.tema] || []).push(c));
  Object.entries(temasPuntos).forEach(([t, cs]) => {
    const box = document.createElement('div'); box.className = 'grupo';
    box.innerHTML = `<div class="gt">${esc(t)}</div>`;
    cs.forEach(c => {
      grupos_[c.id] = L.layerGroup();
      const lb = document.createElement('label'); lb.className = 'sw-row';
      lb.innerHTML = `<input type="checkbox" ${state.on.has(c.id) ? 'checked' : ''}><span class="dot" style="background:${colorCapa(c)}"></span><span class="lbl">${esc(c.label)}</span><span class="n">${fmt(c.n || 0)}</span>`;
      lb.querySelector('input').onchange = e => { e.target.checked ? state.on.add(c.id) : state.on.delete(c.id); mostrarCapas(); guardarHash(); };
      box.append(lb);
    });
    $('chips').append(box);
  });
  function mostrarCapas() { capas.filter(c => c.archivo).forEach(c => { if (state.on.has(c.id)) { cargarCapa(c); grupos_[c.id].addTo(map); } else grupos_[c.id].remove(); }); }

  // ---------- en vivo (OpenStreetMap vía Overpass)
  const vivoGrupo = {}, vivoCuenta = {}, cache = new Map();
  VIVO.forEach(v => {
    vivoGrupo[v.id] = L.layerGroup();
    const lb = document.createElement('label'); lb.className = 'sw-row';
    lb.innerHTML = `<input type="checkbox" ${state.vivo.has(v.id) ? 'checked' : ''}><span class="dot" style="background:${v.color}"></span><span class="lbl">${esc(v.label)}</span>`;
    lb.querySelector('input').onchange = e => { e.target.checked ? state.vivo.add(v.id) : state.vivo.delete(v.id); cargarVivo(); guardarHash(); };
    $('vivo').append(lb);
  });
  async function overpass(q) {
    let err;
    for (const url of OVERPASS) {
      try {
        const r = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
        if (r.ok) return await r.json();
        err = new Error('HTTP ' + r.status);
      } catch (e) { err = e; }
    }
    throw err;
  }
  let tVivo, pedido = 0;
  function cargarVivo() {
    clearTimeout(tVivo);
    tVivo = setTimeout(async () => {
      const cerca = map.getZoom() >= ZOOM_VIVO;
      $('vivoHint').textContent = cerca ? 'Muestra lo que hay en la parte del mapa que estás viendo.' : 'Acercá el mapa a nivel de cuadras para ver estas capas.';
      $('vivo').querySelectorAll('.sw-row').forEach(l => l.classList.toggle('off', !cerca));
      VIVO.forEach(v => { if (!state.vivo.has(v.id) || !cerca) { vivoGrupo[v.id].remove(); delete vivoCuenta[v.id]; } });
      if (!cerca || !state.vivo.size) { $('estado').textContent = ''; render(); return; }
      const b = map.getBounds(), bb = [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()].map(n => n.toFixed(4)).join(',');
      const yo = ++pedido;
      $('estado').textContent = 'Buscando en OpenStreetMap…';
      try {
        for (const v of VIVO.filter(v => state.vivo.has(v.id))) {
          const key = v.id + '|' + bb;
          let els = cache.get(key);
          if (!els) { const res = await overpass(`[out:json][timeout:25];(${v.q}(${bb}););out center tags 800;`); els = res.elements || []; cache.set(key, els); }
          if (yo !== pedido) return;
          const g = vivoGrupo[v.id]; g.clearLayers();
          els.forEach(e => {
            const lat = e.lat != null ? e.lat : e.center && e.center.lat, lon = e.lon != null ? e.lon : e.center && e.center.lon;
            if (lat == null) return;
            const t = e.tags || {}, nombre = t.name || t.brand || '', tipo = t.shop || t.amenity || t.leisure || '';
            const dir = [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' ');
            L.circleMarker([lat, lon], { radius: 4, color: '#fff', weight: 1, fillColor: v.color, fillOpacity: 0.95 })
              .bindPopup(`<b>${esc(nombre || v.label)}</b>${tipo ? '<br>' + esc(tipo.replace(/_/g, ' ')) : ''}${dir ? '<br>' + esc(dir) : ''}`).addTo(g);
          });
          g.addTo(map); vivoCuenta[v.id] = els.length;
        }
        $('estado').textContent = 'En pantalla: ' + VIVO.filter(v => v.id in vivoCuenta).map(v => `${fmt(vivoCuenta[v.id])} ${v.label.toLowerCase()}`).join(', ') + '. OpenStreetMap puede estar incompleto.';
      } catch (e) { if (yo === pedido) $('estado').textContent = 'OpenStreetMap no respondió. Probá de nuevo en un rato.'; }
      render();
    }, 600);
  }
  map.on('moveend', () => { cargarVivo(); guardarHash(); });

  // ---------- ficha de la zona
  let pin = null;
  function elegir(lat, lon, i, sinPin) {
    state.sel = i >= 0 ? i : barrioEn(lat, lon);
    state.pt = sinPin ? null : [lat, lon];
    if (pin) { pin.remove(); pin = null; }
    if (!sinPin) pin = L.marker([lat, lon], { icon: L.divIcon({ className: '', html: '<div class="pin"></div>', iconSize: [16, 16] }), keyboard: false, zIndexOffset: 1000 }).addTo(map);
    tab('zona'); pintar(); render(); guardarHash();
    if (state.pt) Promise.all(capas.filter(c => c.archivo).map(cargarCapa)).then(render);
  }
  function cercano(id) {
    let best = null;
    (capaData[id] || []).forEach(f => { const [x, y] = f.geometry.coordinates, d = dist(state.pt[0], state.pt[1], y, x); if (!best || d < best.d) best = { d, p: f.properties }; });
    return best;
  }
  function vsCiudad(v, c, i) {
    if (v == null || c == null || !c) return '<span class="vs eq">–</span>';
    const r = (v / c - 1) * 100;
    if (Math.abs(r) < 5) return '<span class="vs eq">≈ igual</span>';
    const malo = ['delitos', 'anegamiento'].includes(i.id);
    const cls = (r > 0) !== malo ? 'down' : 'up';
    return `<span class="vs ${cls}">${r > 0 ? '+' : '−'}${fmt(Math.abs(r))}%</span>`;
  }
  function vistaCiudad() {
    const tot = sumB('poblacion'), sup = sumB('area');
    const bloques = Object.entries(temasDe).filter(([t]) => t !== 'Barrio').map(([t, is]) => `<h3>${esc(t)}</h3>` + is.map(i => {
      const m = i.medidas.includes('hab') ? 'hab' : i.medidas[0];
      const top = B.map(b => ({ b, v: valor(i, b, m) })).filter(r => r.v != null).sort((a, z) => z.v - a.v).slice(0, 3);
      const total = i.modo === 'mediana' ? auto(ciudad(i, 'valor')) + ' ' + esc(i.unidad || '') : fmt(sumB(i.id)) + (i.unidad ? ' ' + esc(i.unidad) : '');
      return `<div class="dato" data-id="${esc(i.id)}" data-m="${m}"><div class="dato-h"><b>${esc(i.label)}</b><span>${total}</span></div><div class="dato-t">Más ${i.modo === 'mediana' ? 'caros' : 'altos'} ${m === 'hab' ? '(' + esc(unidadDe(i, m)) + ')' : m === 'km2' ? '(por km²)' : ''}: ${top.map(r => `${esc(r.b.n)} <span class="muted">${auto(r.v)}</span>`).join(' · ')}</div></div>`;
    }).join('')).join('');
    return `<h2>Ciudad de Buenos Aires</h2><p class="sub">Tocá un dato para pintar el mapa con él, o buscá una dirección para ver la ficha de esa zona.</p>
      <div class="kpis"><div class="kpi"><b>${tot ? fmt(tot) : '–'}</b><span>habitantes</span></div><div class="kpi"><b>${fmt(sup, 1)}</b><span>km²</span></div><div class="kpi"><b>${IND.length - 1}</b><span>datos por barrio</span></div></div>${bloques}`;
  }
  function render() {
    const el = $('card');
    if (state.sel == null || state.sel < 0) {
      el.innerHTML = (state.pt ? '<p class="empty">Ese punto queda fuera de los barrios de la Ciudad.</p>' : '') + vistaCiudad();
      el.querySelectorAll('.dato').forEach(d => d.onclick = () => { state.pintar = d.dataset.id; state.medida = d.dataset.m; pintar(); guardarHash(); });
      return;
    }
    const b = B[state.sel], medTasa = hayPob ? 'hab' : 'km2';
    const filas = Object.entries(temasDe).filter(([t]) => t !== 'Barrio').map(([t, is]) => {
      const rows = is.map(i => {
        const tot = crudo(i, b);
        if (i.modo === 'mediana') return `<tr><td>${esc(i.label)}<br><span class="muted">${esc(i.unidad || '')}, mediana</span></td><td>${auto(tot)}</td><td>–</td><td>${vsCiudad(tot, ciudad(i, 'valor'), i)}</td><td class="muted">${puesto(i, b, 'valor') ? puesto(i, b, 'valor') + '.º' : '–'}</td></tr>`;
        const m = i.id === 'poblacion' ? 'km2' : medTasa, tasa = valor(i, b, m);
        const nota = i.id === 'poblacion' ? '<br><span class="muted">tasa: hab. por km²</span>' : i.k === 1 ? `<br><span class="muted">tasa: ${esc(i.unidad)} por habitante</span>` : '';
        return `<tr><td>${esc(i.label)}${nota}</td><td>${fmt(tot)}</td><td>${auto(tasa)}</td><td>${vsCiudad(tasa, ciudad(i, m), i)}</td><td class="muted">${puesto(i, b, m) ? puesto(i, b, m) + '.º' : '–'}</td></tr>`;
      }).join('');
      return `<tr><th colspan="5" style="text-align:left;padding-top:14px">${esc(t)}</th></tr>${rows}`;
    }).join('');
    let near = '';
    if (state.pt) {
      const items = capas.filter(c => c.archivo && capaData[c.id]).map(c => ({ c, r: cercano(c.id) })).filter(x => x.r).sort((a, z) => a.r.d - z.r.d);
      near = items.length ? `<h3>Lo más cercano a pie</h3><ul class="near">${items.map(({ c, r }) => {
        const l = c.id === 'subte' ? subteDe(r.p.d) : null;
        return `<li><span>${l ? `<span class="badge" style="background:${SUBTE[l]};color:${l === 'H' ? '#111' : '#fff'}">${l}</span>` : ''}${esc(r.p.n || r.p.d || c.label)}<small>${esc(c.label)}</small></span><span>${walk(r.d)} min · ${fmt(Math.max(50, Math.round(r.d / 50) * 50))} m</span></li>`;
      }).join('')}</ul><p class="hint">Minutos estimados: distancia en línea recta por 1,3, a 75 m por minuto.</p>` : '<h3>Lo más cercano a pie</h3><p class="hint">Cargando…</p>';
    }
    const des = capas.filter(c => grupos[c.id] && grupos[c.id].barrios && grupos[c.id].barrios[b.n]).map(c => {
      const g = grupos[c.id], mine = g.barrios[b.n], tot = Object.values(mine).reduce((a, z) => a + z, 0);
      if (!tot) return '';
      const max = Math.max(...Object.values(mine));
      return `<h3>${esc(c.label)}, por tipo</h3><div class="bars">${g.top.filter(k => mine[k]).map(k => `<div class="row"><div><div class="name">${esc(k)}</div><div class="track"><div class="fill" style="width:${mine[k] / max * 100}%"></div></div></div><span class="num">${fmt(mine[k] / tot * 100)}%</span></div>`).join('')}</div>`;
    }).join('');
    const vivo = Object.keys(vivoCuenta).length ? `<h3>En pantalla, según OpenStreetMap</h3><table class="t"><tbody>${VIVO.filter(v => v.id in vivoCuenta).map(v => `<tr><td>${esc(v.label)}</td><td>${fmt(vivoCuenta[v.id])}</td></tr>`).join('')}</tbody></table>` : '';
    el.innerHTML = `<h2>${esc(b.n)}</h2><p class="sub">Comuna ${esc(b.c)}</p>
      <div class="kpis"><div class="kpi"><b>${pob(b) ? fmt(pob(b)) : '–'}</b><span>habitantes</span></div><div class="kpi"><b>${fmt(area(b), 1)}</b><span>km²</span></div><div class="kpi"><b>${pob(b) && area(b) ? fmt(pob(b) / area(b)) : '–'}</b><span>hab. por km²</span></div></div>
      ${near}
      <h3>El barrio en datos</h3><table class="t"><thead><tr><th>Dato</th><th>Total</th><th>${hayPob ? 'c/10 mil hab.' : 'por km²'}</th><th>vs. Ciudad</th><th>Puesto</th></tr></thead><tbody>${filas}</tbody></table>
      <p class="hint">"vs. Ciudad" compara la tasa del barrio con la de toda la Ciudad. El puesto es entre los 48 barrios, de mayor a menor.</p>
      ${des}${vivo}`;
  }

  // ---------- pestañas
  function tab(t) {
    state.tab = t;
    document.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === t));
    ['zona', 'ranking', 'capas', 'datos'].forEach(x => { $('tab-' + x).hidden = x !== t; });
  }
  document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => tab(b.dataset.tab));

  // ---------- búsqueda (Nominatim, solo dentro de la Ciudad)
  $('buscar').onsubmit = async e => {
    e.preventDefault();
    const q = $('q').value.trim(), ul = $('resultados');
    if (!q) return;
    ul.innerHTML = '<li class="msg">Buscando…</li>';
    try {
      const u = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&countrycodes=ar&accept-language=es&bounded=1&viewbox=' + VIEWBOX + '&q=' + encodeURIComponent(q);
      const r = await fetch(u, { headers: { Accept: 'application/json' } });
      const res = (r.ok ? await r.json() : []).filter(x => barrioEn(+x.lat, +x.lon) >= 0).slice(0, 5);
      if (!res.length) { ul.innerHTML = '<li class="msg">No encontré esa dirección dentro de la Ciudad. Probá con calle y altura, por ejemplo Rivadavia 4500.</li>'; return; }
      ul.innerHTML = '';
      res.forEach(x => {
        const li = document.createElement('li'), bt = document.createElement('button');
        bt.type = 'button'; bt.textContent = x.display_name.replace(/, Ciudad Autónoma de Buenos Aires.*$/, '').replace(/, Buenos Aires.*$/, '');
        bt.onclick = () => { ul.innerHTML = ''; const lat = +x.lat, lon = +x.lon; map.setView([lat, lon], 16); elegir(lat, lon, -1); };
        li.append(bt); ul.append(li);
      });
      if (res.length === 1) ul.querySelector('button').click();
    } catch (err) { ul.innerHTML = '<li class="msg">El buscador no respondió. Probá de nuevo en un rato.</li>'; }
  };
  document.addEventListener('click', e => { if (!$('buscar').contains(e.target)) $('resultados').innerHTML = ''; });

  // ---------- catálogo de datos
  const MODO = { puntos: 'Puntos en el mapa y conteo por barrio', conteo: 'Conteo por barrio', suma: 'Suma por barrio', mediana: 'Mediana por barrio' };
  const fecha = man.actualizado ? new Date(man.actualizado + 'T12:00:00').toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  $('temas').innerHTML = `<h2>Qué datos hay</h2><p class="sub">${capas.length} datasets de la Ciudad${fecha ? ', actualizados el ' + fecha : ''}. Se actualizan solos todos los lunes.</p>` +
    Object.entries(capas.reduce((a, c) => ((a[c.tema] = a[c.tema] || []).push(c), a), {})).map(([t, cs]) => `<h3>${esc(t)}</h3>` + cs.map(c => `<div class="cat"><b>${esc(c.label)}</b> <span class="muted">· ${fmt(c.n || 0)}</span><div class="meta">${MODO[c.modo] || ''}${c.nota ? '. ' + esc(c.nota) : ''}. <a href="${esc(c.fuente)}" target="_blank" rel="noopener">Fuente</a></div></div>`).join('')).join('');
  $('pie').innerHTML = `Datos: <a href="https://data.buenosaires.gob.ar/">BA Data</a>, Gobierno de la Ciudad de Buenos Aires, licencia CC-BY 2.5 AR. Mapa: © colaboradores de <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, <a href="https://openfreemap.org">OpenFreeMap</a>. Búsqueda: <a href="https://nominatim.org/">Nominatim</a>. Capas en vivo: <a href="https://overpass-api.de/">Overpass</a>. Contornos de barrio simplificados; superficies aproximadas.`;

  // ---------- arranque
  mostrarCapas(); pintar();
  if (state.pt) elegir(state.pt[0], state.pt[1], -1); else render();
  cargarVivo();
})();
