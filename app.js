'use strict';
/* PIB Master — app de viajes tipo Uber (moto, carro, van, lujo, taxi, envíos).
   100 % estática: mapa con Leaflet + OpenStreetMap, rutas con OSRM y direcciones con Nominatim. */

const CENTRO = [4.6533, -74.0836]; // Bogotá
const MONEDA = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });
const $ = (s) => document.querySelector(s);

// factor = cuánto tarda respecto a un carro normal (la moto esquiva el tráfico)
const VEHICULOS = [
  { id: 'moto',      nombre: 'Moto',     icono: '🏍️', base: 2000, km: 850,  min: 120, minima: 4500,  factor: 0.75, cap: 1, desc: 'La más rápida y barata', etiqueta: 'Rápido' },
  { id: 'economico', nombre: 'Carro',    icono: '🚗', base: 3500, km: 1250, min: 220, minima: 7000,  factor: 1,    cap: 4, desc: 'Viajes del día a día' },
  { id: 'taxi',      nombre: 'Taxi',     icono: '🚕', base: 3800, km: 1300, min: 230, minima: 7500,  factor: 1,    cap: 4, desc: 'Taxi amarillo certificado' },
  { id: 'confort',   nombre: 'Confort',  icono: '🚙', base: 5000, km: 1650, min: 280, minima: 10000, factor: 1,    cap: 4, desc: 'Carros nuevos y amplios' },
  { id: 'xl',        nombre: 'XL / Van', icono: '🚐', base: 6500, km: 2100, min: 330, minima: 14000, factor: 1.1,  cap: 6, desc: 'Para grupos y maletas' },
  { id: 'lujo',      nombre: 'Lujo',     icono: '🏎️', base: 9000, km: 3000, min: 450, minima: 22000, factor: 1,    cap: 4, desc: 'Experiencia premium' },
  { id: 'envio',     nombre: 'Envíos',   icono: '📦', base: 2500, km: 900,  min: 100, minima: 5000,  factor: 0.8,  cap: 0, desc: 'Paquetes y domicilios' },
];
const VEH = (id) => VEHICULOS.find((v) => v.id === id) || VEHICULOS[0];

const NOMBRES = ['Carlos', 'Andrea', 'Julián', 'Valentina', 'Mateo', 'Laura', 'Santiago', 'Camila', 'Diego', 'Sofía', 'Felipe', 'Daniela'];
const APELLIDOS = ['Gómez', 'Rodríguez', 'Martínez', 'López', 'Hernández', 'Pérez', 'Ramírez', 'Torres', 'Castro', 'Ríos'];
const MODELOS = {
  moto: ['Yamaha NMAX', 'Honda CB 190', 'AKT 125', 'Suzuki Gixxer', 'Bajaj Pulsar'],
  economico: ['Chevrolet Spark', 'Kia Picanto', 'Renault Kwid', 'Suzuki Swift'],
  taxi: ['Hyundai i10', 'Kia Picanto', 'Chevrolet Spark'],
  confort: ['Mazda 3', 'Toyota Corolla', 'Kia Rio', 'Renault Duster'],
  xl: ['Toyota Hiace', 'Kia Carnival', 'Chevrolet N300'],
  lujo: ['Mercedes C200', 'BMW Serie 3', 'Audi A4'],
  envio: ['Moto con maleta', 'Furgón pequeño'],
};

const al = (arr) => arr[Math.floor(Math.random() * arr.length)];
const letras = (n) => Array.from({ length: n }, () => 'ABCDEFGHJKLMNPRSTUVWXYZ'[Math.floor(Math.random() * 23)]).join('');
const digitos = (n) => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join('');
const placa = (id) => (id === 'moto' ? letras(3) + digitos(2) + letras(1) : letras(3) + digitos(3));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const acortar = (s) => (s ? s.split(',').slice(0, 3).join(',').trim() : s);

function haversine(a, b) {
  const R = 6371, r = (x) => (x * Math.PI) / 180;
  const dLat = r(b[0] - a[0]), dLng = r(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function tarifa(v, ruta) {
  const total = v.base + v.km * ruta.km + v.min * ruta.min * v.factor;
  return Math.max(v.minima, Math.round(total / 100) * 100);
}
function fetchTimeout(url, ms = 7000) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  return fetch(url, { signal: c.signal }).finally(() => clearTimeout(t));
}
let tToast;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('ver');
  clearTimeout(tToast);
  tToast = setTimeout(() => t.classList.remove('ver'), 3200);
}

/* ---------- Rutas ---------- */
async function obtenerRuta(a, b) {
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${a[1]},${a[0]};${b[1]},${b[0]}?overview=full&geometries=geojson`;
    const d = await (await fetchTimeout(url)).json();
    if (d.code !== 'Ok' || !d.routes || !d.routes.length) throw new Error('sin ruta');
    const rt = d.routes[0];
    return { coords: rt.geometry.coordinates.map((c) => [c[1], c[0]]), km: rt.distance / 1000, min: rt.duration / 60, real: true };
  } catch {
    const km = haversine(a, b) * 1.35; // aproximación si el servicio de rutas no responde
    return { coords: [a, b], km, min: (km / 25) * 60, real: false };
  }
}

/* ---------- Mapa ---------- */
const mapa = L.map('mapa', { zoomControl: false }).setView(CENTRO, 13);
L.control.zoom({ position: 'topright' }).addTo(mapa);
L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
  attribution: '&copy; OpenStreetMap &copy; CARTO', maxZoom: 19, subdomains: 'abcd',
}).addTo(mapa);
const icono = (emoji, clase = '') =>
  L.divIcon({ className: 'marcador ' + clase, html: `<span>${emoji}</span>`, iconSize: [40, 40], iconAnchor: [20, 20] });

const marcadores = { origen: null, destino: null };
let lineaRuta = null;
let mConductor = null;
let lineaConductor = null;
const capaConductorModo = L.layerGroup().addTo(mapa);

/* ---------- Estado ---------- */
const estado = { vista: 'pasajero', origen: null, destino: null, ruta: null, vehiculo: 'moto', campoActivo: 'origen', viaje: null };

/* ---------- Pestañas ---------- */
document.querySelectorAll('.pestana').forEach((b) =>
  b.addEventListener('click', () => {
    estado.vista = b.dataset.vista;
    document.querySelectorAll('.pestana').forEach((x) => x.classList.toggle('activa', x === b));
    document.querySelectorAll('.vista').forEach((v) => v.classList.toggle('activa', v.id === 'vista-' + estado.vista));
    if (estado.vista === 'historial') pintarHistorial();
    setTimeout(() => mapa.invalidateSize(), 50);
  })
);

/* ---------- Pasajero: puntos ---------- */
function fijarPunto(tipo, pos, nombre) {
  estado[tipo] = { pos, nombre };
  $('#in-' + tipo).value = nombre;
  if (marcadores[tipo]) marcadores[tipo].setLatLng(pos);
  else {
    marcadores[tipo] = L.marker(pos, { icon: icono(tipo === 'origen' ? '🧍' : '🏁', tipo), draggable: true }).addTo(mapa);
    marcadores[tipo].on('dragend', (e) => {
      if (estado.viaje) return;
      const p = e.target.getLatLng();
      ponerConNombre(tipo, [p.lat, p.lng]);
    });
  }
  if (tipo === 'origen' && !estado.destino) estado.campoActivo = 'destino';
  actualizarRuta();
}
async function nombreDe(pos) {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${pos[0]}&lon=${pos[1]}&zoom=17&accept-language=es`;
    const d = await (await fetchTimeout(url, 5000)).json();
    return acortar(d.display_name);
  } catch {
    return null;
  }
}
async function ponerConNombre(tipo, pos) {
  fijarPunto(tipo, pos, `📌 ${pos[0].toFixed(5)}, ${pos[1].toFixed(5)}`);
  const n = await nombreDe(pos);
  if (n && estado[tipo] && estado[tipo].pos === pos) {
    estado[tipo].nombre = n;
    $('#in-' + tipo).value = n;
  }
}

mapa.on('click', (e) => {
  if (estado.vista !== 'pasajero' || estado.viaje) return;
  ponerConNombre(estado.campoActivo, [e.latlng.lat, e.latlng.lng]);
});

/* ---------- Pasajero: búsqueda ---------- */
let tBusq;
const limpiarSug = () => ($('#sugerencias').innerHTML = '');
['origen', 'destino'].forEach((tipo) => {
  const inp = $('#in-' + tipo);
  inp.addEventListener('focus', () => (estado.campoActivo = tipo));
  inp.addEventListener('input', () => {
    clearTimeout(tBusq);
    const q = inp.value.trim();
    if (q.length < 3) return limpiarSug();
    tBusq = setTimeout(() => buscar(q, tipo), 450);
  });
});
document.addEventListener('click', (e) => {
  if (!e.target.closest('.campos')) limpiarSug();
});
async function buscar(q, tipo) {
  const b = mapa.getBounds();
  const vb = [b.getWest(), b.getNorth(), b.getEast(), b.getSouth()].join(',');
  const ul = $('#sugerencias');
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&accept-language=es&viewbox=${vb}&q=${encodeURIComponent(q)}`;
    const d = await (await fetchTimeout(url)).json();
    ul.innerHTML = '';
    if (!d.length) {
      ul.innerHTML = '<li class="vacio">Sin resultados. Prueba tocando el mapa.</li>';
      return;
    }
    d.forEach((it) => {
      const li = document.createElement('li');
      li.textContent = acortar(it.display_name);
      li.onclick = () => {
        const pos = [+it.lat, +it.lon];
        fijarPunto(tipo, pos, acortar(it.display_name));
        limpiarSug();
        mapa.panTo(pos);
      };
      ul.appendChild(li);
    });
  } catch {
    toast('No se pudo buscar la dirección. Toca el mapa para marcarla.');
  }
}

$('#btn-ubicacion').onclick = () => {
  if (!navigator.geolocation) return toast('Tu navegador no permite ubicación.');
  toast('Buscando tu ubicación…');
  navigator.geolocation.getCurrentPosition(
    (p) => {
      const pos = [p.coords.latitude, p.coords.longitude];
      mapa.setView(pos, 15);
      ponerConNombre('origen', pos);
    },
    () => toast('No pude obtener tu ubicación. Marca la recogida en el mapa.'),
    { enableHighAccuracy: true, timeout: 10000 }
  );
};

/* ---------- Pasajero: ruta y vehículos ---------- */
let rutaSeq = 0;
async function actualizarRuta() {
  estado.ruta = null;
  pintarVehiculos();
  actualizarBoton();
  if (!estado.origen || !estado.destino) return;
  const seq = ++rutaSeq;
  const resumen = $('#resumen-ruta');
  resumen.classList.remove('oculto');
  resumen.textContent = '🛣️ Calculando ruta…';
  const ruta = await obtenerRuta(estado.origen.pos, estado.destino.pos);
  if (seq !== rutaSeq) return; // llegó una ruta vieja
  estado.ruta = ruta;
  if (lineaRuta) mapa.removeLayer(lineaRuta);
  lineaRuta = L.polyline(ruta.coords, { color: '#7c3aed', weight: 6, opacity: 0.85 }).addTo(mapa);
  mapa.fitBounds(lineaRuta.getBounds(), { padding: [60, 60] });
  resumen.innerHTML = `🛣️ <b>${ruta.km.toFixed(1)} km</b> · ⏱️ <b>${Math.max(1, Math.round(ruta.min))} min</b> en carro${ruta.real ? '' : ' <small>(aprox.)</small>'}`;
  pintarVehiculos();
  actualizarBoton();
}

function pintarVehiculos() {
  const cont = $('#lista-vehiculos');
  cont.innerHTML = '';
  VEHICULOS.forEach((v) => {
    const b = document.createElement('button');
    b.className = 'vehiculo' + (estado.vehiculo === v.id ? ' sel' : '');
    const precio = estado.ruta ? MONEDA.format(tarifa(v, estado.ruta)) : '—';
    const detalle = estado.ruta ? `${Math.max(1, Math.round(estado.ruta.min * v.factor))} min de viaje` : v.desc;
    b.innerHTML = `<span class="v-icono">${v.icono}</span>
      <span class="v-info"><b>${v.nombre}${v.etiqueta ? `<span class="etiqueta">${v.etiqueta}</span>` : ''}</b>
      <small>${v.cap ? '👤 ' + v.cap + ' · ' : ''}${detalle}</small></span>
      <span class="v-precio">${precio}</span>`;
    b.onclick = () => {
      estado.vehiculo = v.id;
      pintarVehiculos();
      actualizarBoton();
    };
    cont.appendChild(b);
  });
}

function actualizarBoton() {
  const btn = $('#btn-pedir');
  const v = VEH(estado.vehiculo);
  btn.disabled = true;
  if (estado.viaje) btn.textContent = 'Viaje en curso…';
  else if (!estado.origen || !estado.destino) btn.textContent = 'Elige recogida y destino';
  else if (!estado.ruta) btn.textContent = 'Calculando precio…';
  else {
    btn.disabled = false;
    btn.textContent = `Pedir ${v.nombre} · ${MONEDA.format(tarifa(v, estado.ruta))}`;
  }
}

$('#btn-reiniciar').onclick = () => {
  if (estado.viaje) return toast('Primero termina o cancela el viaje.');
  ['origen', 'destino'].forEach((t) => {
    if (marcadores[t]) mapa.removeLayer(marcadores[t]);
    marcadores[t] = null;
    estado[t] = null;
    $('#in-' + t).value = '';
  });
  if (lineaRuta) mapa.removeLayer(lineaRuta);
  lineaRuta = null;
  estado.campoActivo = 'origen';
  $('#resumen-ruta').classList.add('oculto');
  rutaSeq++;
  actualizarRuta();
};

/* ---------- Animación de un marcador sobre una ruta ---------- */
function animar(marker, coords, ms, onProg, onFin) {
  const acum = [0];
  for (let i = 1; i < coords.length; i++) acum.push(acum[i - 1] + haversine(coords[i - 1], coords[i]));
  const total = acum[acum.length - 1] || 1;
  let t0 = null, id, vivo = true;
  function paso(ts) {
    if (!vivo) return;
    if (t0 === null) t0 = ts;
    const p = Math.min(1, (ts - t0) / ms);
    const objetivo = p * total;
    let i = 1;
    while (i < acum.length - 1 && acum[i] < objetivo) i++;
    const a = coords[i - 1] || coords[0], b = coords[i] || coords[0];
    const seg = (acum[i] ?? 0) - acum[i - 1] || 1;
    const f = Math.min(1, Math.max(0, (objetivo - acum[i - 1]) / seg));
    marker.setLatLng([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
    if (onProg) onProg(p);
    if (p < 1) id = requestAnimationFrame(paso);
    else if (onFin) onFin();
  }
  id = requestAnimationFrame(paso);
  return () => {
    vivo = false;
    cancelAnimationFrame(id);
  };
}

/* ---------- Viaje del pasajero ---------- */
const tarjeta = (html) => {
  const t = $('#tarjeta-viaje');
  t.innerHTML = html;
  t.classList.remove('oculto');
};
const cerrarTarjeta = () => $('#tarjeta-viaje').classList.add('oculto');
const htmlConductor = (c, v) => `
  <div class="conductor">
    <div class="avatar">${esc(c.nombre[0])}</div>
    <div><b>${esc(c.nombre)}</b>
      <small>⭐ ${c.calif} · ${c.viajes} viajes</small>
      <small>${v.icono} ${esc(c.modelo)} · <span class="placa">${c.placa}</span></small>
    </div>
  </div>`;

$('#btn-pedir').onclick = () => {
  if (!estado.ruta || estado.viaje) return;
  const v = VEH(estado.vehiculo);
  const viaje = {
    id: Date.now(), v, origen: estado.origen, destino: estado.destino, ruta: estado.ruta,
    precio: tarifa(v, estado.ruta), pago: $('#sel-pago').value, fase: 'buscando', pararAnim: null, timers: [],
  };
  estado.viaje = viaje;
  actualizarBoton();
  tarjeta(`<div class="buscando"><div class="radar"></div>
    <h3>Buscando ${v.nombre.toLowerCase()} cerca de ti…</h3>
    <p>${v.icono} Conectando con conductores · ${MONEDA.format(viaje.precio)}</p>
    <div class="acciones"><button class="btn-sec" data-acc="cancelar">Cancelar</button></div></div>`);
  viaje.timers.push(setTimeout(() => asignarConductor(viaje), 2500 + Math.random() * 1500));
};

async function asignarConductor(viaje) {
  if (estado.viaje !== viaje) return;
  const v = viaje.v;
  const ang = Math.random() * Math.PI * 2, d = 0.007 + Math.random() * 0.006;
  const inicio = [viaje.origen.pos[0] + Math.sin(ang) * d, viaje.origen.pos[1] + Math.cos(ang) * d];
  viaje.conductor = {
    nombre: `${al(NOMBRES)} ${al(APELLIDOS)}`, modelo: al(MODELOS[v.id]), placa: placa(v.id),
    calif: (4.6 + Math.random() * 0.4).toFixed(1), viajes: 200 + Math.floor(Math.random() * 4000),
  };
  viaje.pin = digitos(4);
  viaje.fase = 'llegando';
  const acercamiento = await obtenerRuta(inicio, viaje.origen.pos);
  if (estado.viaje !== viaje) return;
  mConductor = L.marker(inicio, { icon: icono(v.icono, 'conductor'), zIndexOffset: 1000 }).addTo(mapa);
  lineaConductor = L.polyline(acercamiento.coords, { color: '#ec4899', weight: 4, dashArray: '6 8' }).addTo(mapa);
  mapa.fitBounds(L.latLngBounds([...acercamiento.coords, ...viaje.ruta.coords]), { padding: [60, 60] });
  const espera = Math.max(1, Math.round(acercamiento.min * v.factor));
  tarjeta(`<h3>🎉 ¡${esc(viaje.conductor.nombre.split(' ')[0])} va por ti!</h3>
    <p id="eta">Llega en ${espera} min</p>
    ${htmlConductor(viaje.conductor, v)}
    <p>Dile este PIN al subir: <span class="pin">${viaje.pin}</span></p>
    <div class="barra-progreso"><div id="prog"></div></div>
    <div class="acciones">
      <button class="btn-sec" data-acc="llamar">📞 Llamar</button>
      <button class="btn-sec" data-acc="cancelar">Cancelar</button>
    </div>`);
  viaje.pararAnim = animar(mConductor, acercamiento.coords, 9000, (p) => {
    const prog = $('#prog'), eta = $('#eta');
    if (prog) prog.style.width = p * 100 + '%';
    if (eta) eta.textContent = p < 1 ? `Llega en ${Math.max(1, Math.ceil(espera * (1 - p)))} min` : 'Llegó';
  }, () => conductorLlego(viaje));
}

function conductorLlego(viaje) {
  if (estado.viaje !== viaje) return;
  viaje.fase = 'esperando';
  if (lineaConductor) mapa.removeLayer(lineaConductor);
  lineaConductor = null;
  tarjeta(`<h3>📍 Tu ${viaje.v.nombre.toLowerCase()} llegó</h3>
    ${htmlConductor(viaje.conductor, viaje.v)}
    <p>PIN de seguridad: <span class="pin">${viaje.pin}</span></p>
    <div class="acciones">
      <button class="btn-ok" data-acc="iniciar">Ya me subí ✅</button>
      <button class="btn-sec" data-acc="cancelar">Cancelar</button>
    </div>`);
  viaje.timers.push(setTimeout(() => iniciarViaje(viaje), 6000));
}

function iniciarViaje(viaje) {
  if (estado.viaje !== viaje || viaje.fase !== 'esperando') return;
  viaje.fase = 'en_viaje';
  const v = viaje.v;
  const duracion = Math.max(1, Math.round(viaje.ruta.min * v.factor));
  if (marcadores.origen) marcadores.origen.setOpacity(0.4);
  tarjeta(`<h3>🛣️ En camino a tu destino</h3>
    <p id="eta">Llegas en ${duracion} min · ${esc(acortar(viaje.destino.nombre))}</p>
    ${htmlConductor(viaje.conductor, v)}
    <div class="barra-progreso"><div id="prog"></div></div>
    <div class="acciones"><button class="btn-sec" data-acc="compartir">🔗 Compartir viaje</button>
    <button class="btn-no" data-acc="sos">🆘 SOS</button></div>`);
  const ms = Math.min(25000, Math.max(10000, viaje.ruta.km * 1500));
  viaje.pararAnim = animar(mConductor, viaje.ruta.coords, ms, (p) => {
    const prog = $('#prog'), eta = $('#eta');
    if (prog) prog.style.width = p * 100 + '%';
    if (eta) eta.textContent = `Llegas en ${Math.max(1, Math.ceil(duracion * (1 - p)))} min · ${acortar(viaje.destino.nombre)}`;
    if (Math.random() < 0.03) mapa.panTo(mConductor.getLatLng(), { animate: true });
  }, () => finalizarViaje(viaje));
}

function finalizarViaje(viaje) {
  if (estado.viaje !== viaje) return;
  viaje.fase = 'finalizado';
  viaje.calificacion = 5;
  guardarHistorial(viaje);
  tarjeta(`<div class="buscando"><h3>🏁 ¡Llegaste!</h3>
    <div class="total">${MONEDA.format(viaje.precio)}</div>
    <p>${esc(viaje.pago)} · ${viaje.ruta.km.toFixed(1)} km</p>
    <p style="margin-top:.6rem">¿Cómo te fue con ${esc(viaje.conductor.nombre.split(' ')[0])}?</p>
    <div class="estrellas">${[1, 2, 3, 4, 5].map((n) => `<button class="on" data-acc="estrella" data-n="${n}">⭐</button>`).join('')}</div>
    <div class="acciones"><button class="btn-principal" data-acc="listo">Listo</button></div></div>`);
}

function terminarViaje() {
  const viaje = estado.viaje;
  if (viaje) {
    viaje.timers.forEach(clearTimeout);
    if (viaje.pararAnim) viaje.pararAnim();
  }
  if (mConductor) mapa.removeLayer(mConductor);
  if (lineaConductor) mapa.removeLayer(lineaConductor);
  mConductor = lineaConductor = null;
  if (marcadores.origen) marcadores.origen.setOpacity(1);
  estado.viaje = null;
  cerrarTarjeta();
  actualizarBoton();
}

$('#tarjeta-viaje').addEventListener('click', (e) => {
  const b = e.target.closest('[data-acc]');
  if (!b) return;
  const viaje = estado.viaje;
  switch (b.dataset.acc) {
    case 'cancelar':
      terminarViaje();
      toast('Viaje cancelado.');
      break;
    case 'iniciar':
      iniciarViaje(viaje);
      break;
    case 'llamar':
      toast(`📞 Llamando a ${viaje.conductor.nombre}… (demo)`);
      break;
    case 'compartir':
      navigator.clipboard?.writeText(`Voy en PIB Master con ${viaje.conductor.nombre}, placa ${viaje.conductor.placa}.`);
      toast('Datos del viaje copiados para compartir 🔗');
      break;
    case 'sos':
      toast('🆘 Alerta enviada a tus contactos de emergencia (demo).');
      break;
    case 'estrella': {
      const n = +b.dataset.n;
      viaje.calificacion = n;
      document.querySelectorAll('.estrellas button').forEach((x) => x.classList.toggle('on', +x.dataset.n <= n));
      actualizarCalificacion(viaje.id, n);
      break;
    }
    case 'listo':
      terminarViaje();
      toast('¡Gracias por viajar con PIB Master! 💜');
      break;
  }
});

/* ---------- Historial ---------- */
const CLAVE = 'pib_master_historial';
const leerHistorial = () => {
  try {
    return JSON.parse(localStorage.getItem(CLAVE)) || [];
  } catch {
    return [];
  }
};
const escribirHistorial = (h) => {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(h.slice(0, 50)));
  } catch {}
};
function guardarHistorial(viaje) {
  const h = leerHistorial();
  h.unshift({
    id: viaje.id, fecha: new Date().toISOString(), vehiculo: viaje.v.id, origen: viaje.origen.nombre,
    destino: viaje.destino.nombre, km: +viaje.ruta.km.toFixed(1), precio: viaje.precio, pago: viaje.pago,
    conductor: viaje.conductor.nombre, placa: viaje.conductor.placa, calificacion: viaje.calificacion,
  });
  escribirHistorial(h);
}
function actualizarCalificacion(id, n) {
  const h = leerHistorial();
  const v = h.find((x) => x.id === id);
  if (v) {
    v.calificacion = n;
    escribirHistorial(h);
  }
}
function pintarHistorial() {
  const h = leerHistorial();
  const cont = $('#lista-historial');
  if (!h.length) {
    cont.innerHTML = '<p class="vacio">Aún no tienes viajes. ¡Pide el primero! 🚀</p>';
    return;
  }
  cont.innerHTML = h.map((x) => {
    const v = VEH(x.vehiculo);
    const f = new Date(x.fecha).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' });
    return `<div class="viaje-hist"><span class="v-icono">${v.icono}</span><div>
      <b>${v.nombre}</b> · <b class="precio">${MONEDA.format(x.precio)}</b>
      <small>🟢 ${esc(x.origen)}</small><small>🏁 ${esc(x.destino)}</small>
      <small>${f} · ${x.km} km · ${esc(x.conductor)} · ${'⭐'.repeat(x.calificacion || 5)}</small></div></div>`;
  }).join('');
}
$('#btn-borrar-historial').onclick = () => {
  if (!confirm('¿Borrar todos tus viajes?')) return;
  escribirHistorial([]);
  pintarHistorial();
};

/* ---------- Modo conductor (simulado) ---------- */
const cond = { online: false, ganancias: 0, viajes: 0, timer: null, intervalo: null, actual: null };
$('#sel-veh-cond').innerHTML = VEHICULOS.map((v) => `<option value="${v.id}">${v.icono} ${v.nombre}</option>`).join('');

function pintarStats() {
  $('#st-ganancias').textContent = MONEDA.format(cond.ganancias);
  $('#st-viajes').textContent = cond.viajes;
  $('#st-estado').textContent = !cond.online ? 'Desconectado' : cond.actual ? 'En viaje' : 'Disponible';
}
$('#btn-conectar').onclick = () => {
  cond.online = !cond.online;
  const btn = $('#btn-conectar');
  btn.textContent = cond.online ? '🔴 Desconectarme' : '🟢 Conectarme';
  btn.classList.toggle('apagar', cond.online);
  clearTimeout(cond.timer);
  clearInterval(cond.intervalo);
  if (cond.online) {
    $('#solicitudes').innerHTML = '<div class="buscando"><div class="radar"></div><p>Esperando solicitudes…</p></div>';
    programarSolicitud();
    toast('Estás en línea 🟢');
  } else {
    cond.actual = null;
    capaConductorModo.clearLayers();
    $('#solicitudes').innerHTML = '<p class="vacio">Conéctate para empezar a recibir viajes.</p>';
  }
  pintarStats();
};
function programarSolicitud() {
  clearTimeout(cond.timer);
  if (cond.online) cond.timer = setTimeout(nuevaSolicitud, 2500 + Math.random() * 3500);
}
const puntoCerca = (c, r) => [c[0] + (Math.random() - 0.5) * r, c[1] + (Math.random() - 0.5) * r];

function nuevaSolicitud() {
  if (!cond.online || cond.actual) return;
  const c = mapa.getCenter();
  const a = puntoCerca([c.lat, c.lng], 0.04), b = puntoCerca([c.lat, c.lng], 0.08);
  const km = haversine(a, b) * 1.35;
  const v = VEH($('#sel-veh-cond').value);
  const ruta = { km, min: (km / 25) * 60 };
  const sol = { a, b, km, v, precio: tarifa(v, ruta), pasajero: `${al(NOMBRES)} ${al(APELLIDOS)[0]}.`, calif: (4.5 + Math.random() * 0.5).toFixed(1) };
  let restante = 15;
  capaConductorModo.clearLayers();
  L.marker(a, { icon: icono('🧍', 'origen') }).addTo(capaConductorModo);
  L.marker(b, { icon: icono('🏁', 'destino') }).addTo(capaConductorModo);
  L.polyline([a, b], { color: '#f97316', weight: 4, dashArray: '6 8' }).addTo(capaConductorModo);
  $('#solicitudes').innerHTML = `<div class="solicitud">
    <p><b>Nueva solicitud ${v.icono}</b> · <span id="cuenta">${restante}s</span></p>
    <div class="precio">${MONEDA.format(Math.round(sol.precio * 0.8))}</div>
    <p>👤 ${esc(sol.pasajero)} · ⭐ ${sol.calif}</p>
    <p>🛣️ ${km.toFixed(1)} km · ⏱️ ${Math.max(1, Math.round(ruta.min * v.factor))} min</p>
    <div class="acciones"><button class="btn-ok" id="sol-ok">Aceptar</button><button class="btn-no" id="sol-no">Rechazar</button></div>
  </div>`;
  const descartar = (msg) => {
    clearInterval(cond.intervalo);
    capaConductorModo.clearLayers();
    $('#solicitudes').innerHTML = '<div class="buscando"><div class="radar"></div><p>Esperando solicitudes…</p></div>';
    if (msg) toast(msg);
    programarSolicitud();
  };
  clearInterval(cond.intervalo);
  cond.intervalo = setInterval(() => {
    restante--;
    const el = $('#cuenta');
    if (el) el.textContent = restante + 's';
    if (restante <= 0) descartar('La solicitud expiró.');
  }, 1000);
  $('#sol-no').onclick = () => descartar('Solicitud rechazada.');
  $('#sol-ok').onclick = () => {
    clearInterval(cond.intervalo);
    cond.actual = sol;
    pintarStats();
    mapa.fitBounds(L.latLngBounds([a, b]), { padding: [60, 60] });
    const m = L.marker(a, { icon: icono(v.icono, 'conductor') }).addTo(capaConductorModo);
    $('#solicitudes').innerHTML = `<div class="solicitud"><p><b>Viaje en curso</b> con ${esc(sol.pasajero)}</p>
      <div class="barra-progreso"><div id="prog-cond"></div></div></div>`;
    animar(m, [a, b], 7000, (p) => {
      const pr = $('#prog-cond');
      if (pr) pr.style.width = p * 100 + '%';
    }, () => {
      if (cond.actual !== sol) return;
      const gano = Math.round(sol.precio * 0.8);
      cond.ganancias += gano;
      cond.viajes++;
      cond.actual = null;
      pintarStats();
      toast(`✅ Viaje completado: +${MONEDA.format(gano)}`);
      descartar();
    });
  };
}

/* ---------- Inicio ---------- */
pintarVehiculos();
actualizarBoton();
pintarStats();
