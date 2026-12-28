'use strict';
// Cada estudio: pregunta, código, textos, opciones, colores y resultado. M = datos/manzanas.json
const R = ['#f3ddb3', '#e3a765', '#c0562f', '#741a3a', '#2a1420'], RI = [...R].reverse(), GR = '#e9e4dc';
const VERDE = ['#e9e1cf', '#c3cf9b', '#86a860', '#4c7c3c', '#234d25'];
const fmt = (v, d = 1) => v.toLocaleString('es-AR', { maximumFractionDigits: d }), esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt() + ';');
const COSA = { subte: 'Subte', tren: 'Tren', farmacia: 'Farmacia', super: 'Súper o almacén', verduleria: 'Verdulería', escuela: 'Escuela', salud: 'Hospital o CeSAC', plaza: 'Plaza o parque', cajero: 'Banco o cajero', ecobici: 'Ecobici', cafe: 'Café o bar', gimnasio: 'Gimnasio', biblioteca: 'Biblioteca' };
const SEIS = ['super', 'farmacia', 'escuela', 'salud', 'plaza', 'subte'];
let M, D = {};
const m = (k, i) => M.min[k][i] / 10, minT = v => v >= 98 ? 'más de 80 min' : Math.max(1, Math.round(v)) + ' min';
const pct = f => { let c = 0; for (let i = 0; i < M.n; i++) if (f(i)) c++; return c / M.n * 100; };
const pctPob = f => { let c = 0, t = 0; for (let i = 0; i < M.n; i++) { t += M.pob[i]; if (f(i)) c += M.pob[i]; } return c / t * 100; };
const topBarrio = (f, min = 40) => { const s = M.barrios.map(() => [0, 0]); for (let i = 0; i < M.n; i++) { const a = s[M.b[i]]; a[1]++; if (f(i)) a[0]++; } return s.map((a, j) => [M.barrios[j], a[0] / a[1] * 100, a[1]]).filter(a => a[2] >= min).sort((a, b) => b[1] - a[1]); };
const cls = (v, c) => { let k = 0; while (k < c.length && v > c[k]) k++; return k; };
const CAMINA = 'Caminata por las calles de OpenStreetMap, a 4,5 km por hora. No cuenta semáforos ni escaleras.';
const cu = (v, a) => cls(v, a);
const pasoH = h => String(Math.floor(h)).padStart(2, '0') + ':' + (h % 1 ? '30' : '00');
function solEn(h, est) { const r = Math.PI / 180, n = est == 'v' ? 15 : 196, la = -34.6 * r, d = 23.45 * r * Math.sin(2 * Math.PI * (284 + n) / 365), B = 2 * Math.PI * (n - 81) / 364, eq = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B), H = (h + (4 * (-58.44 + 45) + eq) / 60 - 12) * 15 * r, alt = Math.asin(Math.sin(la) * Math.sin(d) + Math.cos(la) * Math.cos(d) * Math.cos(H)); return { alt, x: -Math.cos(d) * Math.sin(H) / Math.cos(alt), y: (Math.sin(d) - Math.sin(alt) * Math.sin(la)) / (Math.cos(alt) * Math.cos(la)) }; }
const pisosLey = ['Pisos', R, ['1 a 2', '3 a 4', '5 a 7', '8 a 11', '12 o más']], PC = [2, 4, 7, 11];
const FRANJA = { t: 'Todo el día', 0: 'Madrugada', 1: 'Mañana', 2: 'Tarde', 3: 'Noche' };
const cuantil = (a, qs) => { const s = a.filter(v => v != null).sort((x, y) => x - y); return qs.map(q => s[Math.floor(q * (s.length - 1))]); };

const GRUPOS = [['Los del posteo', ['sombra', 'tejido', 'subte', 'altura', 'rubros', 'pisos', 'tormenta', 'verde', 'corte', 'quince']], ['Para moverse y vivir', ['desiertos', 'trenes', 'colectivos', 'ruido', 'delitos', 'anegamiento', 'aire']], ['Para un negocio', ['falta', 'cerrados', 'abren']], ['Para mirar', ['arboles', 'cultura']], ['Tuyo', ['armar']]];
const S = {
  sombra: {
    corto: 'Sombra según la hora', herr: 'Claude + BA Data', preg: o => `> Pintá los edificios por pisos y sumá la sombra\n  a las ${pasoH(+o.h)} del 15 de ${o.e == 'v' ? 'enero' : 'julio'}.`,
    cod: 'alt = asin(sin(lat)*sin(dec) + cos(lat)*cos(dec)*cos(H))\nlargo = pisos * 3 / tan(alt)',
    tit: 'La sombra a cada hora', des: 'Mové la hora y mirá cómo cae la sombra. Sirve para elegir una vereda, una mesa afuera o un departamento con sol.', ojo: 'El terreno se toma plano y no se cuentan los árboles. Un piso son 3 metros. Alturas de la Ciudad, publicadas en 2021.',
    ops: [{ id: 'h', tipo: 'rango', min: 8, max: 18, paso: .5, def: 15, txt: pasoH }, { id: 'e', def: 'v', v: { v: '15 de enero', i: '15 de julio' } }],
    edif: 'pisos', sombra: 1, zoom: 15.6, centro: [-58.3816, -34.6037], ley: () => ['Pisos', [...R, '#aaa197'], [...pisosLey[2], 'Sombra']],
    res: o => { const s = solEn(+o.h, o.e), g = s.alt * 180 / Math.PI; return g < 4 ? ['A esa hora el sol está casi en el horizonte', 'Todo queda en sombra'] : [`Sol a ${fmt(g, 0)}° de altura a las ${pasoH(+o.h)}`, `Un edificio de 10 pisos tira ${fmt(30 / Math.tan(s.alt), 0)} metros de sombra`]; }
  },
  tejido: {
    corto: 'Tipos de manzana', herr: 'Claude + scikit-learn', preg: '> Agrupá las manzanas en cuatro tipos por tamaño,\n  superficie ocupada y cantidad de edificios.',
    cod: 'X = StandardScaler().fit_transform(\n    M[["sup", "ocup", "grano"]].rank())\nM["tipo"] = KMeans(4, n_init=20,\n    random_state=7).fit_predict(X)',
    tit: 'Los tipos de manzana', des: 'La computadora agrupa las que se parecen. Las grandes y muy ocupadas dibujan el centro y los ejes; las de lotes chicos, los barrios de casas.', ojo: 'Los nombres de los grupos los puse yo mirando la mediana de cada uno. Quedan afuera parques y predios casi vacíos.',
    col: ['#e3a765', '#741a3a', '#2a1420', '#c0562f'], man: i => M.tipo[i], ley: () => ['Tipo de manzana', ['#2a1420', '#741a3a', '#c0562f', '#e3a765'], ['Grande y llena', 'Chica y llena', 'Mediana, lotes chicos', 'Grande y más abierta']],
    res: () => { const n = [0, 1, 2, 3].map(t => M.tipo.filter(x => x == t).length); return [`Grandes y llenas: ${fmt(n[2], 0)} manzanas`, `Chicas y llenas: ${fmt(n[1], 0)}. Medianas: ${fmt(n[3], 0)}. Más abiertas: ${fmt(n[0], 0)}`]; },
    tip: i => `${fmt(M.sup[i], 0)} m², ${M.ocup[i]}% ocupado`
  },
  subte: {
    corto: 'Caminata al subte', herr: 'Claude + OpenStreetMap', preg: '> Calculá cuánto se tarda caminando hasta el subte,\n  calle por calle. ¿Quién queda a más de 15 minutos?',
    cod: 'metros = dijkstra(G, indices=bocas, limit=6000)\nminutos = metros / 75\nlejos = (M.subte > 15).mean() * 100',
    tit: 'Caminata al subte', des: 'Lo oscuro es lo que queda lejos. El sur y el oeste casi no tienen bocas: son los lugares para mirar qué colectivo o tren los cubre.', ojo: CAMINA + ' El porcentaje de gente usa el censo 2010.',
    calle: ['step', ['get', 'm'], R[0], 5, R[1], 10, R[2], 15, R[3], 30, R[4]], bocas: 1, ley: () => ['Minutos a pie', R, ['Hasta 5', '5 a 10', '10 a 15', '15 a 30', 'Más de 30']],
    res: () => [`A más de 15 minutos: ${fmt(pct(i => m('subte', i) > 15))}% de las manzanas`, `Ahí vive el ${fmt(pctPob(i => m('subte', i) > 15))}% de la gente`], tip: i => minT(m('subte', i)) + ' hasta el subte'
  },
  altura: {
    corto: 'Probar un límite de altura', herr: 'Claude + BA Data', preg: '> Poné un límite de pisos y mostrame\n  qué edificios ya lo pasan.',
    cod: 'pisos = round(altura / 3)\npasan = (parcelas.p > limite).sum()\nm2 = (area * (pisos - limite)).sum()',
    tit: 'Probá un límite de altura', des: 'Mové el número y compará. Los edificios que lo pasan se pintan; el resto queda en gris.', ojo: 'El límite es un ejercicio: no es la norma de cada zona. Un piso son 3 metros y cada parcela cuenta como un edificio.',
    ops: [{ id: 'l', tipo: 'rango', min: 2, max: 30, paso: 1, def: 6, txt: v => v + ' pisos' }], edif: 'limite', zoom: 14.6, centro: [-58.4180, -34.5930], ley: () => ['Sobre el límite', [R[1], R[2], R[3], '#d9d2c8'], ['1 a 2 pisos', '3 a 5 pisos', '6 o más', 'No lo pasa']],
    res: o => { const l = +o.l, p = M.parc.p, t = p.reduce((a, b) => a + b), n = p.reduce((a, b, j) => a + (j > l ? b : 0), 0); return [`Más de ${l} pisos: ${fmt(n, 0)} de ${fmt(t, 0)} (${fmt(n / t * 100)}%)`, `Superficie por encima: ${fmt(M.parc.m2[l] / 1e6)} millones de m²`]; }
  },
  rubros: {
    corto: 'Locales por rubro', herr: 'Claude + BA Data', preg: o => `> Buscá todos los locales de este rubro\n  y mostrame dónde se amontonan: ${o.r.toLowerCase()}.`,
    cod: 'p = usos[usos.TIPO2.isin(RUBROS[rubro])]\ncuadro = Counter(zip(p.x // 250, p.y // 250))\ncuadro.most_common(1)', tit: 'Dónde se amontonan', des: 'Elegí un rubro. Lo oscuro es donde ya hay mucha competencia junta; lo claro, donde casi no hay oferta.', ojo: 'Relevamiento calle por calle de la Ciudad, 2022 a 2024. Desde entonces algunos locales cambiaron.',
    datos: ['rubros'], ops: [{ id: 'r', tipo: 'lista', def: 'Cafés y bares', v: () => Object.keys(D.rubros) }], calor: o => D.rubros[o.r].p, ley: () => ['Locales cerca', [...RI], ['Muchos', '', '', '', 'Pocos']],
    res: o => { const r = D.rubros[o.r]; return [`${fmt(r.p.length / 2, 0)} locales`, `Cuadrado de 250 metros con más: ${r.pico}, en ${r.barrio}`]; }
  },
  pisos: {
    corto: 'Pisos por edificio', herr: 'Claude + BA Data', preg: '> ¿Cuántos pisos tienen los edificios de Buenos Aires?\n  ¿Dónde están los altos?',
    cod: 't["p"] = np.maximum(1, np.round(t.altura / 3))\nparcelas = t.groupby("smp").p.max()\naltos = (parcelas >= 8).mean() * 100', tit: 'La altura de cada edificio', des: 'De lejos ves el promedio de cada manzana. Acercate y aparece cada edificio. Las avenidas se leen solas: son las líneas oscuras.', ojo: 'Alturas medidas por la Ciudad con fotos aéreas, publicadas en 2021. Un piso son 3 metros, así que los pisos son aproximados.',
    edif: 'pisos', man: i => M.pisos[i] && M.ocup[i] > 4 ? cls(M.pisos[i], [2, 3, 4.5, 7]) : -1, manMax: 14, ley: z => z < 14 ? ['Pisos, promedio', R, ['Hasta 2', '2 a 3', '3 a 4,5', '4,5 a 7', 'Más de 7']] : pisosLey,
    res: () => { const p = M.parc.p, t = p.reduce((a, b) => a + b), al = a => a.reduce((x, y, j) => x + (j >= 8 ? y : 0), 0), b = Object.entries(M.parc.b).map(([n, a]) => [n, al(a) / a.reduce((x, y) => x + y) * 100]).sort((a, b) => b[1] - a[1])[0]; return [`8 pisos o más: ${fmt(al(p) / t * 100)}% de ${fmt(t, 0)} edificios`, `${b[0]} es el barrio con más: ${fmt(b[1])}%`]; }, tip: i => `Promedio: ${fmt(M.pisos[i])} pisos`
  },
  tormenta: {
    corto: 'Simular una tormenta', herr: 'Claude + EPA SWMM', preg: '> Tirá 50 mm de lluvia en una hora sobre 16 manzanas\n  de Villa Crespo. Después pasá el 8% a jardines de lluvia.',
    cod: 'with Simulation("tormenta.inp") as sim:\n    for paso in sim:\n        pico = max(pico, salida.total_inflow)\n        agua += nodo.flooding * dt', tit: 'Simulá la tormenta', des: 'La misma lluvia, dos veces. Con jardines de lluvia el agua llega más despacio a los caños y no desborda.', ojo: 'Es un ejemplo, no un pronóstico: los caños, la pendiente y el 85% de superficie impermeable son supuestos míos. Para decidir obras hace falta la red real.',
    datos: ['simulaciones'], ops: [{ id: 'c', def: 'sin', v: { sin: 'Como está', con: 'Con jardines de lluvia' } }], tormenta: 1, zoom: 15.6, centro: 'tormenta', ley: () => ['Agua en la calle', ['#c0562f', '#741a3a', '#2a1420', '#5b8aa8'], ['Hasta 100 m³', '100 a 200 m³', 'Más de 200 m³', 'Caño']],
    res: () => { const t = D.simulaciones.tormenta; return [`Agua en la calle: de ${fmt(t.sin.agua, 0)} a ${fmt(t.con.agua, 0)} m³`, `Caudal máximo: de ${fmt(t.sin.pico, 2)} a ${fmt(t.con.pico, 2)} m³ por segundo`]; }
  },
  verde: {
    corto: 'Calles verdes', herr: 'Claude + BA Data', preg: '> ¿Qué calles tienen más árboles?\n  Contalos cada 100 metros.',
    cod: 'q, d = tramos.query_nearest(arboles, max_distance=30)\nS["arb"] = np.bincount(q[1], minlength=len(S))\nS["cada100"] = S.arb / S.largo * 100', tit: 'Las calles verdes', des: 'Cada calle, pintada por la cantidad de árboles en la vereda. Es un censo árbol por árbol, así que acá se ven hasta los sueltos.', ojo: 'Censo de arbolado 2017-2018: no están los plantados ni los sacados después. En las avenidas anchas los árboles se reparten entre las dos manos.',
    calle: ['step', ['get', 'a'], VERDE[0], 2, VERDE[1], 7, VERDE[2], 12, VERDE[3], 18, VERDE[4]], ley: () => ['Árboles cada 100 m', VERDE, ['Menos de 2', '2 a 7', '7 a 12', '12 a 18', 'Más de 18']],
    res: () => [`${fmt(M.tramos.verdes)}% de los tramos tiene 12 o más cada 100 m`, `Avenida más arbolada: ${M.tramos.top[0][0]} (${fmt(M.tramos.top[0][1])})`], tip: i => `${M.arb[i]} árboles en la manzana`
  },
  corte: {
    corto: 'Cortar una calle', herr: 'Claude + SUMO', preg: '> Cerrá Corrientes a los autos entre Callao y Libertad.\n  ¿A dónde se va el tránsito?',
    cod: '<edge id="corrientes" allow="pedestrian bicycle"/>\n\nsumo -n despues.net.xml -r viajes.xml\n     --device.rerouting.probability 1', tit: 'Cerrá una calle', des: 'Los mismos viajes, con y sin Corrientes. Cambiá entre antes y después para ver qué calles se cargan.', ojo: 'Son 5.001 viajes inventados en una hora, repartidos al azar. Muestra hacia dónde se corre el tránsito, no cuántos autos pasan de verdad.',
    datos: ['simulaciones'], ops: [{ id: 'v', def: 'b', v: { a: 'Antes', b: 'Después', d: 'Diferencia' } }], corte: 1, zoom: 15.1, centro: [-58.3868, -34.6040], ley: o => o.v == 'd' ? ['Autos por tramo', ['#741a3a', '#e3a765', '#5b8aa8', '#e58a5a'], ['50 más', '15 a 50 más', '15 menos', 'Cerrada']] : ['Autos por tramo', [...R, '#e58a5a'], ['Hasta 50', '50 a 150', '150 a 300', '300 a 500', 'Más de 500', 'Tramo a cerrar']],
    res: () => { const t = D.simulaciones.transito, s = t.sube; return [`${s[0][0]}: de ${s[0][1]} a ${s[0][2]} autos por tramo, +${s[0][3]}%`, `Viaje promedio: de ${fmt(t.min[0])} a ${fmt(t.min[1])} minutos`]; }
  },
  quince: {
    corto: 'La ciudad de 15 minutos', herr: 'Claude + OpenStreetMap', preg: o => `> ¿Qué manzanas tienen las seis cosas de todos\n  los días a ${o.t} minutos a pie?`, cod: 'for k, P in COSAS.items():\n    M[k] = pmz(minutos(P))\nseis = (M[SEIS] <= t).all(axis=1).mean() * 100', tit: 'La ciudad de 15 minutos', des: 'Súper, farmacia, escuela, hospital o centro de salud, plaza y subte. Lo que más falta es el subte.', ojo: CAMINA + ' No dice nada de horarios ni de calidad.',
    ops: [{ id: 't', def: '15', v: { 5: '5 minutos', 10: '10 minutos', 15: '15 minutos' } }], man: (i, o) => { const c = SEIS.filter(k => m(k, i) <= +o.t).length; return Math.max(0, c - 2); }, ley: o => ['A ' + o.t + ' minutos', RI, ['Las 6', '5', '4', '3', '2 o menos']],
    res: o => { const f = i => SEIS.every(k => m(k, i) <= +o.t), b = topBarrio(f)[0]; return [`Las seis a ${o.t} minutos: ${fmt(pct(f))}% de las manzanas`, ...SEIS.map(k => [k, pct(i => m(k, i) <= +o.t)]).sort((a, b) => a[1] - b[1]).slice(0, 2).map(([k, p]) => `${COSA[k]}: ${fmt(p)}%`)]; },
    tip: (i, o) => { const l = SEIS.filter(k => m(k, i) > +o.t); return `${6 - l.length} de 6` + l.map(k => `<br>Lejos: ${COSA[k]} (${minT(m(k, i))})`).join(''); }
  },
  desiertos: {
    corto: 'Desiertos', herr: 'Claude + OpenStreetMap', preg: o => `> ¿Dónde hay que caminar más de 10 minutos\n  para llegar a esto: ${COSA[o.k].toLowerCase()}?`, cod: 'M[k] = pmz(minutos(COSAS[k]))\ndesierto = (M[k] > 10).mean() * 100', tit: 'Los desiertos', des: 'Elegí algo de todos los días y mirá dónde falta. Lo oscuro es donde más hay que caminar.', ojo: CAMINA + ' El porcentaje de gente usa el censo 2010.',
    ops: [{ id: 'k', tipo: 'lista', def: 'farmacia', v: () => Object.fromEntries(M.cosas.filter(k => k != 'subte').map(k => [k, COSA[k]])) }], man: (i, o) => cls(m(o.k, i), [3, 5, 10, 15]), ley: () => ['Minutos a pie', R, ['Hasta 3', '3 a 5', '5 a 10', '10 a 15', 'Más de 15']],
    res: o => { const f = i => m(o.k, i) > 10, b = topBarrio(f)[0]; return [`A más de 10 minutos: ${fmt(pct(f))}% de las manzanas`, `Vive ahí el ${fmt(pctPob(f))}% de la gente`, `Barrio con más: ${b[0]} (${fmt(b[1], 0)}%)`]; }, tip: (i, o) => minT(m(o.k, i))
  },
  trenes: {
    corto: 'Sin subte ni tren', herr: 'Claude + OpenStreetMap', preg: '> ¿Qué queda lejos del subte y también del tren?', cod: 'M["riel"] = M[["subte", "tren"]].min(axis=1)\nlejos = (M.riel > 15).mean() * 100', tit: 'Sin subte ni tren', des: 'El mapa del subte castiga a barrios que sí tienen tren. Este cuenta lo que tengas más cerca de los dos.', ojo: CAMINA + ' No mira la frecuencia de cada servicio.',
    man: i => cls(Math.min(m('subte', i), m('tren', i)), [5, 10, 15, 25]), bocas: 2, ley: () => ['Minutos a pie', R, ['Hasta 5', '5 a 10', '10 a 15', '15 a 25', 'Más de 25']],
    res: () => { const f = i => Math.min(m('subte', i), m('tren', i)) > 15, b = topBarrio(f); return [`A más de 15 minutos de los dos: ${fmt(pct(f))}% de las manzanas`, `Vive ahí el ${fmt(pctPob(f))}% de la gente`, `Enteros o casi: ${b.filter(x => x[1] > 95).slice(0, 4).map(x => x[0]).join(', ') || b[0][0]}`]; }, tip: i => `Subte: ${minT(m('subte', i))}<br>Tren: ${minT(m('tren', i))}`
  },
  colectivos: {
    corto: 'Cuántos colectivos tenés', herr: 'Claude + BA Data', preg: '> ¿A cuántas líneas de colectivo llegás\n  caminando 5 minutos?', cod: 'for z, paradas in lineas.items():\n    t = minutos(paradas, 500)\n    n += t[manzana] <= 5', tit: 'Cuántos colectivos tenés', des: 'Cada manzana, por la cantidad de líneas distintas que paran a 5 minutos caminando.', ojo: 'Según el listado de paradas de la Ciudad. Puede faltar algún recorrido nuevo.',
    man: i => cls(M.lineas[i], [2, 5, 9, 14]), ley: () => ['Líneas a 5 minutos', RI, ['15 o más', '10 a 14', '6 a 9', '3 a 5', '0 a 2']],
    res: () => { const j = M.lineas.indexOf(Math.max(...M.lineas)); return [`La que más tiene: ${M.lineas[j]} líneas, en ${M.barrios[M.b[j]]}`, `Con 2 líneas o menos: ${fmt(pct(i => M.lineas[i] <= 2))}% de las manzanas`]; }, tip: i => M.lineas[i] + ' líneas a 5 minutos'
  },
  ruido: {
    corto: 'Ruido de cada calle', herr: 'Claude + BA Data', preg: '> ¿Qué calles son las más ruidosas de día?', cod: 'mid = line_interpolate_point(tramos, .5)\nS["db"] = ruido.query(mid, "within").DB_LO', tit: 'El ruido de cada calle', des: 'Una conversación normal ronda los 60 decibeles. Las avenidas y autopistas se dibujan solas.', ojo: 'Mapa de ruido diurno de la Ciudad, 2018: es un modelo, no una medición en cada cuadra. En gris, sin dato.',
    calle: ['step', ['get', 'd'], '#d9d2c8', 1, R[0], 65, R[1], 70, R[2], 75, R[3], 80, R[4]], ley: () => ['Decibeles de día', R, ['Menos de 65', '65 a 70', '70 a 75', '75 a 80', 'Más de 80']],
    res: () => [`70 decibeles o más: ${fmt(M.tramos.ruido)}% de los tramos`, `Más ruidosas: ${M.tramos.ruidosas.slice(0, 2).map(x => x[0].replace('Avenida ', 'Av. ')).join(' y ')}`], tip: i => M.db[i] ? `Alrededor: ${M.db[i]} decibeles` : 'Sin dato'
  },
  delitos: {
    corto: 'Delitos por zona y horario', herr: 'Claude + BA Data', preg: o => `> Denuncias de 2025 por zona y horario: ${o.t.toLowerCase()},\n  ${FRANJA[o.f].toLowerCase()}.`, cod: 'g = sjoin(delitos, zonas, predicate="within")\ng.groupby(["zona", "tipo", "franja"]).cantidad.sum()', tit: 'Denuncias por zona', des: 'Por kilómetro cuadrado, para poder comparar zonas de distinto tamaño. Cambiá el tipo y el horario.', ojo: 'Son denuncias, no todo lo que pasa. El centro y los nodos de transporte dan alto en parte porque circula mucha más gente. Se muestra por zona para no marcar direcciones.',
    datos: ['zonas'], ops: [{ id: 't', tipo: 'lista', def: 'Robos', v: () => Object.keys(D.zonas.delitos) }, { id: 'f', def: 't', v: FRANJA, orden: ['t', '0', '1', '2', '3'] }],
    zona: o => { const d = D.zonas.delitos[o.t], v = D.zonas.km2.map((k, z) => (o.f == 't' ? d.reduce((a, x) => a + x[z], 0) : d[o.f][z]) / k), c = cuantil(v, [.2, .4, .6, .8]); return { v, c, f: v.map(x => cls(x, c)), txt: x => fmt(x, 0) + ' por km²' }; }, ley: (o, z) => ['Denuncias por km²', RI, [`Más de ${fmt(z.c[3], 0)}`, `${fmt(z.c[2], 0)} a ${fmt(z.c[3], 0)}`, `${fmt(z.c[1], 0)} a ${fmt(z.c[2], 0)}`, `${fmt(z.c[0], 0)} a ${fmt(z.c[1], 0)}`, `Hasta ${fmt(z.c[0], 0)}`]],
    res: o => { const d = D.zonas.delitos[o.t].map(x => x.reduce((a, b) => a + b)), t = d.reduce((a, b) => a + b), j = d.indexOf(Math.max(...d)); return [`${fmt(o.f == 't' ? t : d[o.f], 0)} denuncias en 2025`, `Horario con más: ${FRANJA[j].toLowerCase()} (${fmt(d[j] / t * 100, 0)}%)`]; }
  },
  anegamiento: {
    corto: 'Dónde se junta agua', herr: 'Claude + BA Data', preg: '> ¿Qué escuelas y hospitales quedan a menos\n  de 200 metros de un lugar que se inunda?', cod: 'k = cKDTree(anegamiento)\ncerca = k.query(escuelas)[0] <= 200', tit: 'Dónde se junta agua', des: 'Los puntos que la Ciudad marca como posibles de inundarse con lluvias fuertes, con las escuelas y los hospitales o centros de salud cercanos.', ojo: 'Listado de 2019: no tiene en cuenta obras posteriores. La distancia es en línea recta. Varias escuelas en un mismo edificio cuentan una vez.',
    puntos: 'anega', ley: () => ['Qué es cada punto', ['#5b8aa8', R[2], R[4]], ['Se junta agua', 'Escuela', 'Hospital o CeSAC']], res: () => { const p = D.puntos; return [`${p.anega.length / 2} lugares marcados`, `Cerca hay ${p.esc.length / 2} edificios escolares y ${p.hos.length / 2} de salud`]; }
  },
  aire: {
    corto: 'Aire y temperatura', herr: 'Claude + BA Data', preg: '> ¿Qué publica la Ciudad sobre el aire y el calor?', cod: 'aire[["no2", "pm10"]].mean()\ntemp.groupby("anio").temperatura_media.mean()', tit: 'El aire y el calor', des: 'Hay pocas estaciones de medición, así que esto no alcanza para pintar un mapa cuadra por cuadra. Muestro lo que hay.', ojo: 'NO₂ (gases de los autos) y PM10 (polvo fino): promedios de 2026 hasta el 9 de diciembre, en las unidades que publica la Ciudad. Palermo no tiene datos suficientes. La ubicación de las estaciones es aproximada.',
    puntos: 'aire', ley: () => ['Estaciones', [R[3], '#aaa197'], ['Con datos', 'Sin datos suficientes']], res: () => { const t = D.puntos.aire.temp, p = (a, b) => { const x = t.filter(z => z[0] >= a && z[0] <= b); return x.reduce((s, z) => s + z[1], 0) / x.length; }, u = t[t.length - 1][0]; return [`Temperatura media 1991-2000: ${fmt(p(1991, 2000))} °C`, `Últimos diez años (${u - 9}-${u}): ${fmt(p(u - 9, u))} °C`]; }
  },
  falta: {
    corto: 'Qué falta en cada zona', herr: 'Claude + BA Data', preg: o => `> ¿Dónde vive mucha gente y hay pocos locales\n  de este rubro: ${o.r.toLowerCase()}?`, cod: 'cerca = locales.query_ball_point(manzana, 800)\ngente = pob[vecinas].sum()\nfalta = gente / len(cerca)', tit: 'Qué falta en tu zona', des: 'Vecinos por cada local a unas 8 cuadras. Lo oscuro es donde más gente se reparte cada local: un punto de partida para elegir dónde abrir.', ojo: 'Usa el censo 2010 y locales de 2022 a 2024. No mira alquileres, ventas ni gente que trabaja de paso. En gris, zonas con pocos vecinos.',
    datos: ['falta'], ops: [{ id: 'r', tipo: 'lista', def: 'Cafés y bares', v: () => Object.keys(D.falta) }], man: (i, o) => { if (M.pobr[i] < 6000) return -1; const s = S.falta, k = o.r; if (s._k != k) { s._k = k; s._c = cuantil(D.falta[k].map((n, j) => M.pobr[j] < 6000 ? null : M.pobr[j] / Math.max(n, .5)), [.2, .4, .6, .8]); } return cls(M.pobr[i] / Math.max(D.falta[k][i], .5), s._c); },
    ley: () => { const c = S.falta._c.map(x => fmt(Math.round(x / 50) * 50, 0)); return ['Vecinos por local', RI, [`Más de ${c[3]}`, `${c[2]} a ${c[3]}`, `${c[1]} a ${c[2]}`, `${c[0]} a ${c[1]}`, `Hasta ${c[0]}`]]; },
    res: o => { const s = M.barrios.map(() => [0, 0, 0]); for (let i = 0; i < M.n; i++) if (M.pobr[i] >= 6000) { const a = s[M.b[i]]; a[0] += M.pobr[i]; a[1] += D.falta[o.r][i]; a[2]++; } const l = s.map((a, j) => [M.barrios[j], a[0] / Math.max(a[1], 1), a[2]]).filter(a => a[2] > 60).sort((a, b) => b[1] - a[1]); return [`Donde más falta: ${l.slice(0, 3).map(x => x[0]).join(', ')}`, `En ${l[0][0]}: ${fmt(l[0][1], 0)} vecinos por local`, `En ${l[l.length - 1][0]}: ${fmt(l[l.length - 1][1], 0)}`]; }, tip: (i, o) => `${D.falta[o.r][i]} locales a 8 cuadras<br>${fmt(M.pobr[i], 0)} vecinos`
  },
  cerrados: {
    corto: 'Locales cerrados', herr: 'Claude + BA Data', preg: '> ¿Dónde hay más persianas bajas?', cod: 'com = usos[usos.TIPO1 == "UNICOMERCIAL"]\ncerrados = (com.ESTADO == "INACTIVO").mean()', tit: 'Las persianas bajas', des: 'Porcentaje de locales inactivos en cada manzana, según el relevamiento. Muchos juntos puede ser una zona en baja, o alquileres para negociar.', ojo: 'Relevamiento 2022 a 2024: un local inactivo ese día pudo haber abierto después. En gris, manzanas con menos de 4 locales.',
    man: i => M.loc[i] < 4 ? -1 : cls(M.cerr[i] / M.loc[i] * 100, [5, 15, 25, 40]), ley: () => ['Locales inactivos', RI, ['Más de 40%', '25 a 40%', '15 a 25%', '5 a 15%', 'Hasta 5%']],
    res: () => { const s = M.barrios.map(() => [0, 0]); let a = 0, t = 0; for (let i = 0; i < M.n; i++) { s[M.b[i]][0] += M.cerr[i]; s[M.b[i]][1] += M.loc[i]; a += M.cerr[i]; t += M.loc[i]; } const l = s.map((x, j) => [M.barrios[j], x[0] / x[1] * 100, x[1]]).filter(x => x[2] > 500).sort((x, y) => y[1] - x[1]); return [`${fmt(a, 0)} de ${fmt(t, 0)} locales: ${fmt(a / t * 100)}%`, `El barrio con más: ${l[0][0]} (${fmt(l[0][1], 0)}%)`, `El que menos: ${l[l.length - 1][0]} (${fmt(l[l.length - 1][1], 0)}%)`]; }, tip: i => `${M.cerr[i]} cerrados de ${M.loc[i]}`
  },
  abren: {
    corto: 'Abren y cierran', herr: 'Claude + BA Data', preg: o => `> ¿En qué zonas abrían más locales de los que cerraban?\n  ${o.r}.`, cod: 'm = moc[moc.PERIODO.str.contains("2018")]\ny = m.groupby("zona")[["APERTURAS", "CIERRES"]].mean()\nsaldo = y.APERTURAS - y.CIERRES', tit: 'Abren y cierran', des: 'La diferencia entre el porcentaje de locales que abrió y el que cerró en cada zona.', ojo: 'Ojo con la fecha: el Mapa de Oportunidades Comerciales llega hasta 2018, y no encontré una versión más nueva en BA Data. Sirve como referencia, no como foto de hoy.',
    datos: ['zonas'], ops: [{ id: 'r', tipo: 'lista', def: 'Todos los rubros', v: () => Object.keys(D.zonas.moc) }], colz: ['#741a3a', '#c0562f', '#e9e1cf', '#86a860', '#234d25'], zona: o => { const [a, c] = D.zonas.moc[o.r], v = a.map((x, z) => x == null || c[z] == null ? null : x - c[z]); return { v, f: v.map(x => x == null ? -1 : cls(x, [-2, -.5, .5, 2])), txt: (x, z) => x == null ? 'Sin dato' : `Abrió ${fmt(a[z])}%<br>Cerró ${fmt(c[z])}%` }; }, ley: () => ['Aperturas menos cierres', ['#234d25', '#86a860', '#e9e1cf', '#c0562f', '#741a3a'], ['Más de 2 puntos', '0,5 a 2', 'Parejo', '−0,5 a −2', 'Menos de −2']],
    res: o => { const [a, c] = D.zonas.moc[o.r], n = [0, 0, 0]; a.forEach((x, z) => { if (x != null && c[z] != null) { n[2]++; if (x > c[z]) n[0]++; else if (x < c[z]) n[1]++; } }); return [`Cerraban más de lo que abrían: ${n[1]} de ${n[2]} zonas`, `Abrían más de lo que cerraban: ${n[0]}`]; }
  },
  arboles: {
    corto: 'Qué árbol es', herr: 'Claude + BA Data', preg: o => `> Mostrame dónde están: ${o.a.toLowerCase()}.`, cod: 'p = arboles[arboles.nombre_cientifico\n            .str.startswith(especie)]\np.groupby("barrio").size().idxmax()', tit: 'Qué árbol es', des: 'Cada punto es un árbol. Elegí la especie y encontrá las calles que florecen.', ojo: 'Censo de veredas 2017-2018. No incluye los árboles de plazas y parques. Fresno, tilo y plátano juntan varias especies del mismo género.',
    ops: [{ id: 'a', tipo: 'lista', def: 'Jacarandá', v: () => Object.keys(D.puntos.arboles) }], arbol: o => 'arbol-' + D.puntos.arboles[o.a].f, ley: o => ['Un punto, un árbol', [COLA[o.a] || '#4c7c3c'], [o.a]], res: o => { const a = D.puntos.arboles[o.a]; return [`${fmt(a.n, 0)} en las veredas`, `El barrio con más: ${a.b} (${fmt(a.k, 0)})`]; }
  },
  cultura: {
    corto: 'Vida cultural', herr: 'Claude + BA Data', preg: '> ¿Dónde se concentra la vida cultural?', cod: 'p = usos[usos.TIPO2.isin(CULTURA[tipo])]\np.barrio.value_counts().head(3)', tit: 'La vida cultural', des: 'Teatros, librerías, centros culturales, museos y más. Elegí uno y mirá en qué barrios se junta.', ojo: 'Relevamiento 2022 a 2024. Cuenta lugares, no actividad: un teatro grande y una sala chica valen lo mismo.',
    ops: [{ id: 'c', tipo: 'lista', def: 'Todo', v: () => Object.keys(D.puntos.cultura) }], calor: o => D.puntos.cultura[o.c].p, ley: () => ['Lugares cerca', RI, ['Muchos', '', '', '', 'Pocos']], res: o => { const c = D.puntos.cultura[o.c]; return [`${fmt(c.p.length / 2, 0)} lugares`, c.b.map(x => `${x[0]}: ${x[1]}`).join('. ')]; }
  },
  armar: {
    corto: 'Armá tu mapa', herr: 'Claude + vos', preg: o => `> Quiero vivir a ${o.t} minutos de: ${[...o.k].map(k => (COSA[k] || EXTRA[k][0]).toLowerCase()).join(', ') || 'elegí algo'}.`, cod: 'cumple = [M[k] <= t for k in elegidos]\npuntaje = sum(cumple) / len(cumple)', tit: 'Armá tu mapa', des: 'Marcá lo que te importa y el mapa te muestra dónde se junta todo.', ojo: CAMINA + ' Calle tranquila: menos de 68 decibeles de día. Muchos árboles: 25 o más en la manzana.',
    ops: [{ id: 't', def: '10', v: { 5: '5 minutos', 10: '10 minutos', 15: '15 minutos' } }, { id: 'k', tipo: 'varios', def: ['subte', 'plaza', 'farmacia'], v: () => ({ ...COSA, tranquila: 'Calle tranquila', arbolada: 'Muchos árboles' }) }], man: (i, o) => { const n = o.k.size; if (!n) return -1; const c = cumple(i, o); return c == n ? 4 : Math.min(3, Math.floor(c / n * 4)); }, ley: () => ['Se cumple', RI, ['Todo', 'Casi todo', 'La mitad', 'Poco', 'Nada']],
    res: o => { if (!o.k.size) return ['Marcá al menos una cosa']; const f = i => cumple(i, o) == o.k.size, p = pct(f), b = topBarrio(f).filter(x => x[1] > 0).slice(0, 3); return [`Cumple todo: ${fmt(p)}% de las manzanas`, b.length ? `Mejores barrios: ${b.map(x => `${x[0]} (${fmt(x[1], 0)}%)`).join(', ')}` : 'Ninguna manzana cumple todo: sacá algo o subí los minutos']; },
    tip: (i, o) => `${cumple(i, o)} de ${o.k.size}` + [...o.k].filter(k => !ok(i, k, +o.t)).map(k => `<br>No: ${COSA[k] ? COSA[k] + ' (' + minT(m(k, i)) + ')' : EXTRA[k][0]}`).join('')
  }
};
const COLA = { 'Jacarandá': '#7a5cc0', 'Lapacho': '#d4588f', 'Ceibo': '#c4302b', 'Palo borracho': '#d987a8', 'Tipa': '#d3a013', 'Ginkgo': '#d9b51c', 'Crespón': '#c65a9a', 'Liquidámbar': '#b8472a', 'Naranjo amargo': '#e07b1a' };
const EXTRA = { tranquila: ['Calle tranquila', i => M.db[i] > 0 && M.db[i] < 68], arbolada: ['Muchos árboles', i => M.arb[i] >= 25] };
const ok = (i, k, t) => EXTRA[k] ? EXTRA[k][1](i) : m(k, i) <= t, cumple = (i, o) => { let c = 0; for (const k of o.k) if (ok(i, k, +o.t)) c++; return c; };
