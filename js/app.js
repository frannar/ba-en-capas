(async function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dist = (a, b, c, d) => { const r = Math.PI / 180, x = (d - b) * r * Math.cos((a + c) / 2 * r), y = (c - a) * r; return Math.sqrt(x * x + y * y) * 6371000; };
  const walk = m => Math.max(1, Math.round(m * 1.3 / 75)); // línea recta × 1,3, a 75 m por minuto
  const fmt = (v, dec) => v.toLocaleString('es-AR', { maximumFractionDigits: dec || 0, minimumFractionDigits: dec || 0 });

  const SUBTE = { A: '#18a9d6', B: '#e30613', C: '#0067b1', D: '#00965e', E: '#6c2c91', H: '#f2c200' };
  const COLORES = { subte: '#111', tren: '#5b5b5b', hospitales: '#c8102e', cesac: '#00965e', ecobici: '#f28c00', farmacias: '#0f9d58', escuelas: '#1f5fbf', bibliotecas: '#8a5a00', verdes: '#3a8f2b', puntosverdes: '#6aa84f', comisarias: '#24408e' };
  const PALETA = ['#1f5fbf', '#f28c00', '#6c2c91', '#0f9d58', '#8a5a00', '#c2185b'];
  const RAMP = ['#fde3e6', '#f7a8b2', '#ef6b7d', '#e4002b', '#8e0019'];
  const VIVO = [
    { id: 'comercios', label: 'Comercios', color: '#1f5fbf', q: 'nwr["shop"]' },
    { id: 'gastro', label: 'Gastronomía', color: '#f28c00', q: 'nwr["amenity"~"^(restaurant|cafe|bar|fast_food|ice_cream|pub)$"]' },
    { id: 'farmacias_osm', label: 'Farmacias', color: '#0f9d58', q: 'nwr["amenity"="pharmacy"]' },
    { id: 'bancos', label: 'Bancos y cajeros', color: '#24408e', q: 'nwr["amenity"~"^(bank|atm)$"]' },
    { id: 'educacion', label: 'Escuelas y jardines', color: '#6c2c91', q: 'nwr["amenity"~"^(school|kindergarten|college|university)$"]' },
    { id: 'verde_osm', label: 'Plazas y parques', color: '#3a8f2b', q: 'nwr["leisure"~"^(park|garden|playground)$"]' }
  ];
  const ZOOM_VIVO = 15;
  const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
  const CABA = { viewbox: '-58.531,-34.527,-58.335,-34.705' };

  // ---------- datos
  const get = f => fetch('data/' + f, { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(f); return r.json(); });
  let man, barriosGJ, stats, lineas;
  try {
    [man, barriosGJ, stats, lineas] = await Promise.all([get('manifest.json'), get('barrios.geojson'), get('barrios_stats.json'), get('subte_lineas.geojson').catch(() => null)]);
  } catch (e) {
    $('card').innerHTML = '<div class="empty">No pude cargar los datos del mapa. Probá recargar la página.</div>';
    return;
  }
  const capas = man.capas;
  const capaData = {};
  const color = (c, i) => COLORES[c.id] || PALETA[i % PALETA.length];
  const B = barriosGJ.features.map(f => ({ n: f.properties.nombre, c: f.properties.comuna, s: stats[f.properties.nombre] || {}, f }));

  const IND = capas.map(c => ({ id: c.id, label: c.label, unit: c.label.toLowerCase() }))
    .concat([{ id: 'area', label: 'Superficie', unit: 'km²', dec: 1, noDens: true }]);

  // ---------- estado (se guarda en la dirección de la página)
  const state = { pintar: IND[0].id, km: false, on: new Set(['subte']), vivo: new Set(), sel: null, pt: null };
  function leerHash() {
    const h = new URLSearchParams(location.hash.slice(1));
    if (IND.some(i => i.id === h.get('pintar'))) state.pintar = h.get('pintar');
    state.km = h.get('km') === '1';
    if (h.has('capas')) state.on = new Set(h.get('capas').split(',').filter(id => capas.some(c => c.id === id)));
    if (h.has('vivo')) state.vivo = new Set(h.get('vivo').split(',').filter(id => VIVO.some(v => v.id === id)));
    const p = (h.get('p') || '').split(',').map(Number);
    if (p.length === 2 && p.every(isFinite)) state.pt = p;
    const v = (h.get('v') || '').split(',').map(Number);
    return v.length === 3 && v.every(isFinite) ? v : null;
  }
  function guardarHash() {
    const c = map.getCenter();
    const h = new URLSearchParams();
    h.set('v', [c.lat.toFixed(5), c.lng.toFixed(5), map.getZoom()].join(','));
    h.set('pintar', state.pintar);
    if (state.km) h.set('km', '1');
    h.set('capas', [...state.on].join(','));
    if (state.vivo.size) h.set('vivo', [...state.vivo].join(','));
    if (state.pt) h.set('p', state.pt.map(x => x.toFixed(5)).join(','));
    history.replaceState(null, '', '#' + h.toString().replace(/%2C/g, ','));
  }
  const vista = leerHash();

  // ---------- mapa
  const map = L.map('map', { preferCanvas: true, minZoom: 11, maxZoom: 19, zoomSnap: 0.5, maxBounds: [[-34.80, -58.66], [-34.43, -58.22]] });
  const oscuro = matchMedia('(prefers-color-scheme: dark)').matches;
  L.tileLayer('https://{s}.basemaps.cartocdn.com/' + (oscuro ? 'dark_all' : 'light_all') + '/{z}/{x}/{y}{r}.png', {
    subdomains: 'abcd', maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">colaboradores de OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>'
  }).addTo(map);
  if (vista) map.setView([vista[0], vista[1]], vista[2]); else map.fitBounds([[-34.705, -58.531], [-34.527, -58.335]]);
  map.createPane('barrios').style.zIndex = 350;
  map.createPane('lineas').style.zIndex = 420;

  const polys = B.map((b, i) => {
    const p = L.geoJSON(b.f, { pane: 'barrios', style: { weight: 1, color: '#fff', fillOpacity: 0.55 } }).addTo(map);
    p.on('click', e => elegir(e.latlng.lat, e.latlng.lng, i));
    p.bindTooltip(b.n, { sticky: true });
    return p;
  });
  map.on('click', e => { if (barrioEn(e.latlng.lat, e.latlng.lng) < 0) elegir(e.latlng.lat, e.latlng.lng, -1); });
  const etiquetas = L.layerGroup();
  B.forEach((b, i) => L.marker(polys[i].getBounds().getCenter(), { icon: L.divIcon({ className: 'blabel', html: esc(b.n), iconSize: null }), interactive: false, keyboard: false }).addTo(etiquetas));
  const verEtiquetas = () => { const z = map.getZoom(); (z >= 13 && z < 16) ? etiquetas.addTo(map) : etiquetas.remove(); };
  map.on('zoomend', verEtiquetas); verEtiquetas();

  function dentro(x, y, ring) { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [x1, y1] = ring[i], [x2, y2] = ring[j]; if ((y1 > y) !== (y2 > y) && x < (x2 - x1) * (y - y1) / (y2 - y1) + x1) c = !c; } return c; }
  function barrioEn(lat, lon) {
    return B.findIndex(b => { const g = b.f.geometry; const ps = g.type === 'MultiPolygon' ? g.coordinates : [g.coordinates]; return ps.some(p => dentro(lon, lat, p[0])); });
  }

  // ---------- pintar barrios
  const ind = () => IND.find(i => i.id === state.pintar);
  const valor = (i, b) => { const v = i.id === 'area' ? (b.s.area || 0) : (b.s[i.id] || 0); return state.km && !i.noDens && b.s.area ? v / b.s.area : v; };
  const puesto = (i, b) => 1 + B.filter(x => valor(i, x) > valor(i, b)).length;
  function pintar() {
    const i = ind(), vals = B.map(b => valor(i, b)), max = Math.max(...vals) || 1;
    B.forEach((b, k) => {
      const v = vals[k], cls = v <= 0 ? -1 : Math.min(4, Math.floor(v / max * 5));
      polys[k].setStyle({ fillColor: cls < 0 ? (oscuro ? '#2a2a2a' : '#ececec') : RAMP[cls], weight: state.sel === k ? 3 : 1, color: state.sel === k ? '#111' : '#fff' });
      if (state.sel === k) polys[k].bringToFront();
    });
    const dec = state.km && !i.noDens ? 1 : (i.dec || 0);
    $('legend').innerHTML = `<span>0</span><span class="bar">${RAMP.map(c => `<i style="background:${c}"></i>`).join('')}</span><span>${fmt(max, dec)} ${esc(i.unit)}${state.km && !i.noDens ? ' por km²' : ''}</span>`;
    $('pintar').value = state.pintar;
    $('porkm').checked = state.km; $('porkm').disabled = !!i.noDens;
  }
  const temasDe = {};
  capas.forEach(c => (temasDe[c.tema] = temasDe[c.tema] || []).push(c));
  $('pintar').innerHTML = Object.entries(temasDe).map(([t, cs]) => `<optgroup label="${esc(t)}">${cs.map(c => `<option value="${esc(c.id)}">${esc(c.label)}</option>`).join('')}</optgroup>`).join('') + '<optgroup label="Barrio"><option value="area">Superficie</option></optgroup>';
  $('pintar').onchange = e => { state.pintar = e.target.value; pintar(); ficha(); guardarHash(); };
  $('porkm').onchange = e => { state.km = e.target.checked; pintar(); ficha(); guardarHash(); };

  // ---------- capas de la Ciudad
  const subteDe = d => { const m = String(d || '').toUpperCase().match(/\b([ABCDEH])\b/) || String(d || '').toUpperCase().match(/([ABCDEH])$/); return m ? m[1] : null; };
  const grupos = {}, cargando = {};
  function cargarCapa(c) {
    if (!cargando[c.id]) cargando[c.id] = get(c.archivo).then(g => { capaData[c.id] = g.features; armarCapa(c, capas.indexOf(c)); }).catch(() => { capaData[c.id] = []; });
    return cargando[c.id];
  }
  function armarCapa(c, i) {
    const g = grupos[c.id];
    if (c.id === 'subte' && lineas) L.geoJSON(lineas, { pane: 'lineas', style: f => ({ color: SUBTE[f.properties.linea] || '#111', weight: 4, opacity: 0.9 }), interactive: false }).addTo(g);
    (capaData[c.id] || []).forEach(f => {
      const [x, y] = f.geometry.coordinates, p = f.properties;
      let m;
      if (c.id === 'hospitales') m = L.marker([y, x], { icon: L.divIcon({ className: '', html: '<div class="hx">H</div>', iconSize: [18, 18] }) });
      else {
        const l = c.id === 'subte' ? subteDe(p.d) : null;
        m = L.circleMarker([y, x], { pane: c.id === 'subte' ? 'lineas' : 'overlayPane', radius: c.id === 'subte' ? 6 : 5, color: '#fff', weight: 2, fillColor: l ? SUBTE[l] : color(c, i), fillOpacity: 1 });
      }
      m.bindPopup(`<b>${esc(p.n || c.label)}</b>${p.d ? '<br>' + esc(c.id === 'subte' ? 'Línea ' + (subteDe(p.d) || p.d) : p.d) : ''}${p.e ? '<br>' + esc(p.e) : ''}`);
      m.addTo(g);
    });
  }
  Object.entries(temasDe).forEach(([t, cs]) => {
    const box = document.createElement('div'); box.className = 'grupo';
    box.innerHTML = `<div class="gt">${esc(t)}</div><div class="chips"></div>`;
    cs.forEach(c => {
      const i = capas.indexOf(c);
      grupos[c.id] = L.layerGroup();
      const lb = document.createElement('label');
      lb.innerHTML = `<input type="checkbox" ${state.on.has(c.id) ? 'checked' : ''}><span class="sw" style="background:${color(c, i)}"></span>${esc(c.label)} <span class="n">${fmt(c.n || 0)}</span>`;
      lb.querySelector('input').onchange = e => { e.target.checked ? state.on.add(c.id) : state.on.delete(c.id); mostrarCapas(); guardarHash(); };
      box.querySelector('.chips').append(lb);
    });
    $('chips').append(box);
  });
  function mostrarCapas() { capas.forEach(c => { if (state.on.has(c.id)) { cargarCapa(c); grupos[c.id].addTo(map); } else grupos[c.id].remove(); }); }

  // ---------- capas en vivo (OpenStreetMap vía Overpass)
  const vivoGrupo = {}, vivoCuenta = {}, cache = new Map();
  VIVO.forEach(v => {
    vivoGrupo[v.id] = L.layerGroup();
    const lb = document.createElement('label');
    lb.innerHTML = `<input type="checkbox" ${state.vivo.has(v.id) ? 'checked' : ''}><span class="sw" style="background:${v.color}"></span>${esc(v.label)}`;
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
      const z = map.getZoom(), cerca = z >= ZOOM_VIVO;
      $('vivoHint').textContent = cerca ? '' : 'Acercate al mapa para verlas';
      $('vivo').querySelectorAll('label').forEach(l => l.classList.toggle('off', !cerca));
      VIVO.forEach(v => { if (!state.vivo.has(v.id) || !cerca) { vivoGrupo[v.id].remove(); delete vivoCuenta[v.id]; } });
      if (!cerca || !state.vivo.size) { $('estado').textContent = ''; ficha(); return; }
      const b = map.getBounds(), bb = [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()].map(n => n.toFixed(4)).join(',');
      const yo = ++pedido;
      $('estado').textContent = 'Buscando en OpenStreetMap…';
      try {
        for (const v of VIVO.filter(v => state.vivo.has(v.id))) {
          const key = v.id + '|' + bb;
          let els = cache.get(key);
          if (!els) {
            const res = await overpass(`[out:json][timeout:25];(${v.q}(${bb}););out center tags 800;`);
            els = res.elements || []; cache.set(key, els);
          }
          if (yo !== pedido) return;
          const g = vivoGrupo[v.id]; g.clearLayers();
          els.forEach(e => {
            const lat = e.lat != null ? e.lat : e.center && e.center.lat, lon = e.lon != null ? e.lon : e.center && e.center.lon;
            if (lat == null) return;
            const t = e.tags || {}, nombre = t.name || t.brand || t['name:es'] || '', tipo = t.shop || t.amenity || t.leisure || '';
            const dir = [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' ');
            L.circleMarker([lat, lon], { radius: 4, color: '#fff', weight: 1, fillColor: v.color, fillOpacity: 0.95 })
              .bindPopup(`<b>${esc(nombre || v.label)}</b>${tipo ? '<br>' + esc(tipo.replace(/_/g, ' ')) : ''}${dir ? '<br>' + esc(dir) : ''}`).addTo(g);
          });
          g.addTo(map);
          vivoCuenta[v.id] = els.length;
        }
        $('estado').textContent = 'En pantalla: ' + VIVO.filter(v => v.id in vivoCuenta).map(v => `${fmt(vivoCuenta[v.id])} ${v.label.toLowerCase()}`).join(', ') + '. Fuente: OpenStreetMap, puede estar incompleto.';
      } catch (e) {
        if (yo === pedido) $('estado').textContent = 'OpenStreetMap no respondió. Probá de nuevo en un rato.';
      }
      ficha();
    }, 600);
  }
  map.on('moveend', () => { cargarVivo(); guardarHash(); });

  // ---------- ficha
  let pin = null;
  function elegir(lat, lon, i) {
    state.pt = [lat, lon];
    state.sel = i >= 0 ? i : barrioEn(lat, lon);
    if (pin) pin.remove();
    pin = L.marker([lat, lon], { icon: L.divIcon({ className: '', html: '<div class="pin"></div>', iconSize: [20, 20] }), keyboard: false, zIndexOffset: 1000 }).addTo(map);
    pintar(); ficha(); guardarHash();
  }
  function cercano(id) {
    let best = null;
    (capaData[id] || []).forEach(f => { const [x, y] = f.geometry.coordinates, d = dist(state.pt[0], state.pt[1], y, x); if (!best || d < best.d) best = { d, p: f.properties }; });
    return best;
  }
  function ficha() {
    const el = $('card');
    if (state.sel == null || state.sel < 0) {
      el.innerHTML = state.pt ? '<div class="empty">Ese punto queda fuera de los barrios de la Ciudad.</div>' : '<div class="empty">Buscá una dirección o tocá un barrio del mapa para ver su ficha.</div>';
      return;
    }
    const b = B[state.sel];
    const filas = IND.map(i => {
      const v = valor(i, b), p = puesto(i, b), dec = state.km && !i.noDens ? 1 : (i.dec || 0);
      let extra = '';
      if (state.pt && i.id !== 'area') {
        if (!capaData[i.id]) { const cp = capas.find(x => x.id === i.id); if (cp) cargarCapa(cp).then(ficha); }
        const c = cercano(i.id);
        if (c) extra = `<div class="d">Más cerca: ${i.id === 'subte' && subteDe(c.p.d) ? `<span class="badge" style="background:${SUBTE[subteDe(c.p.d)]};color:${subteDe(c.p.d) === 'H' ? '#111' : '#fff'}">${subteDe(c.p.d)}</span>` : ''}${esc(c.p.n || c.p.d || i.label)}${c.p.n && c.p.d && i.id !== 'subte' ? ' (' + esc(c.p.d) + ')' : ''}, unos ${walk(c.d)} min a pie (${fmt(Math.max(50, Math.round(c.d / 50) * 50))} m en línea recta)</div>`;
      }
      return `<div class="row"><div class="m">${fmt(v, dec)}${i.id === 'area' ? '<small>km²</small>' : ''}</div><div><div class="k">${esc(i.label)}${state.km && !i.noDens ? ' por km²' : ''}</div><div class="d">Puesto ${p} de ${B.length}</div><div class="rk">${Array.from({ length: 12 }, (_, k) => `<i class="${k < Math.round((B.length - p + 1) / B.length * 12) ? 'on' : ''}"></i>`).join('')}</div>${extra}</div></div>`;
    }).join('');
    const vivo = Object.keys(vivoCuenta).length ? `<h3 class="sec">En lo que ves del mapa, según OpenStreetMap</h3>` + VIVO.filter(v => v.id in vivoCuenta).map(v => `<div class="row"><div class="m">${fmt(vivoCuenta[v.id])}</div><div><div class="k">${esc(v.label)}</div></div></div>`).join('') : '';
    el.innerHTML = `<h2>${esc(b.n)}</h2><p class="sub">Comuna ${esc(b.c)}${b.s.area ? ' · ' + fmt(b.s.area, 1) + ' km²' : ''}</p>${filas}${vivo}<p class="note">Los minutos a pie son estimados: distancia en línea recta por 1,3, caminando a 75 m por minuto.</p>`;
  }

  // ---------- búsqueda por dirección (Nominatim, solo dentro de la Ciudad)
  $('buscar').onsubmit = async e => {
    e.preventDefault();
    const q = $('q').value.trim(), ul = $('resultados');
    if (!q) return;
    ul.innerHTML = '<li class="msg">Buscando…</li>';
    try {
      const u = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=ar&accept-language=es&bounded=1&viewbox=' + CABA.viewbox + '&q=' + encodeURIComponent(q);
      const r = await fetch(u, { headers: { Accept: 'application/json' } });
      const res = r.ok ? await r.json() : [];
      if (!res.length) { ul.innerHTML = '<li class="msg">No encontré esa dirección dentro de la Ciudad. Probá con calle y altura, por ejemplo "Rivadavia 4500".</li>'; return; }
      ul.innerHTML = '';
      res.forEach(x => {
        const li = document.createElement('li'), bt = document.createElement('button');
        bt.type = 'button'; bt.textContent = x.display_name.replace(/, Ciudad Autónoma de Buenos Aires.*$/, '');
        bt.onclick = () => { ul.innerHTML = ''; const lat = +x.lat, lon = +x.lon; map.setView([lat, lon], 16); elegir(lat, lon, -1); };
        li.append(bt); ul.append(li);
      });
      if (res.length === 1) ul.querySelector('button').click();
    } catch (err) {
      ul.innerHTML = '<li class="msg">El buscador no respondió. Probá de nuevo en un rato.</li>';
    }
  };

  // ---------- catálogo
  const PROXIMAS = {
    Transporte: [['ecobici', 'Estaciones de Ecobici'], [null, 'Paradas de colectivo'], [null, 'Ciclovías'], [null, 'Metrobus'], [null, 'Viajes en subte por estación']],
    Salud: [['farmacias', 'Farmacias']],
    Comercio: [[null, 'Habilitaciones aprobadas'], [null, 'Locales en venta'], [null, 'Oferta gastronómica'], [null, 'Distritos económicos'], [null, 'Conteos peatonales'], [null, 'Oportunidades comerciales (2019)']],
    Gente: [['escuelas', 'Escuelas'], ['bibliotecas', 'Bibliotecas'], [null, 'Censo por radio'], [null, 'Población por edad']],
    'Inmuebles y plata': [[null, 'Alquileres'], [null, 'Bancos'], [null, 'Cajeros automáticos']],
    Normas: [[null, 'Código urbanístico'], [null, 'Usos del suelo 2022-2024']],
    Ambiente: [['verdes', 'Espacios verdes'], ['puntosverdes', 'Puntos verdes (reciclaje)'], [null, 'Arbolado'], [null, 'Calidad del aire'], [null, 'Mapa de ruido'], [null, 'Riesgo hídrico']],
    Seguridad: [['comisarias', 'Comisarías']]
  };
  const temas = {};
  capas.forEach(c => { (temas[c.tema] = temas[c.tema] || []).push([c.id, c.label, true]); });
  Object.entries(PROXIMAS).forEach(([t, ls]) => ls.forEach(([id, label]) => { if (!id || !capas.some(c => c.id === id)) (temas[t] = temas[t] || []).push([id, label, false]); }));
  $('temas').innerHTML = Object.entries(temas).map(([t, ls]) => `<div class="theme"><h4>${esc(t)}</h4><ul>${ls.map(([, l, ok]) => `<li>${esc(l)}<span class="${ok ? 'ok' : ''}">${ok ? 'Cargada' : 'Próxima'}</span></li>`).join('')}</ul></div>`).join('')
    + `<div class="theme"><h4>En vivo, de OpenStreetMap</h4><ul>${VIVO.map(v => `<li>${esc(v.label)}<span class="ok">De cerca</span></li>`).join('')}</ul></div>`;

  // ---------- pie
  const fecha = man.actualizado ? new Date(man.actualizado + 'T12:00:00').toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  $('pie').innerHTML = `Datos de la Ciudad: <a href="https://data.buenosaires.gob.ar/">BA Data</a>, Gobierno de la Ciudad de Buenos Aires, licencia CC-BY 2.5 AR (${capas.map(c => `<a href="${esc(c.fuente)}">${esc(c.label)}</a>`).join(', ')})${fecha ? ', actualizados el ' + fecha : ''}. Mapa base y capas en vivo: © colaboradores de <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, con mapa de <a href="https://carto.com/attributions">CARTO</a>, búsqueda de <a href="https://nominatim.org/">Nominatim</a> y consultas de <a href="https://overpass-api.de/">Overpass</a>. Contornos de barrio simplificados y superficies aproximadas.`;

  // ---------- arranque
  mostrarCapas(); pintar();
  if (state.pt) elegir(state.pt[0], state.pt[1], -1); else ficha();
  cargarVivo();
})();
