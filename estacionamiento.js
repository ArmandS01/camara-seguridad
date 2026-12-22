// Modo estacionamiento: cuenta los autos y motos que cruzan una línea en el sentido de entrada
// y los manda a PD Park (directo de teléfono a teléfono con PeerJS, sin nube).
// PD Park responde si cada entrada tuvo boleto; si no, aquí se puede avisar por Telegram.
// Usa lo que ya tiene la página principal: la cámara (stream/video), la IA (modelo COCO-SSD),
// el peer de PeerJS (iniciarPeer) y los avisos de Telegram (avisar).

const PARK_KEY = 'camara-park';
const CLASES_PARK = { car: 'auto', truck: 'auto', bus: 'auto', motorcycle: 'moto' };
const park = {
  clave: '', cola: [], hoy: { fecha: '', auto: 0, moto: 0, sin: 0 }, avisados: [], estados: {},
  conns: new Set(), pistas: [], sigId: 1, corriendo: false, fotos: new Map(), pendientes: []
};

function parkGuardar() {
  try {
    // Solo las 30 entradas más nuevas guardan foto: así no se llena el almacenamiento si PD Park pasa días sin conectarse
    const cola = park.cola.slice(-300).map((e, i, a) => (i < a.length - 30 ? { ...e, foto: '' } : e));
    const ids = Object.keys(park.estados).slice(-300);
    localStorage.setItem(PARK_KEY, JSON.stringify({ clave: park.clave, cola, hoy: park.hoy, avisados: park.avisados.slice(-200), estados: Object.fromEntries(ids.map(i => [i, park.estados[i]])) }));
  } catch {
    try { localStorage.setItem(PARK_KEY, JSON.stringify({ clave: park.clave, cola: park.cola.map(e => ({ ...e, foto: '' })), hoy: park.hoy, avisados: [] })); } catch {}
  }
}
function parkCargar() {
  try {
    const d = JSON.parse(localStorage.getItem(PARK_KEY)) || {};
    park.clave = /^[a-z0-9]{12,40}$/.test(d.clave || '') ? d.clave : idAleatorio(16);
    park.cola = Array.isArray(d.cola) ? d.cola : [];
    park.hoy = d.hoy || park.hoy;
    park.avisados = Array.isArray(d.avisados) ? d.avisados : [];
    park.estados = d.estados && typeof d.estados === 'object' ? d.estados : {};
  } catch { park.clave = idAleatorio(16); }
  parkGuardar();
}
function parkFecha() { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
function parkHoy() { if (park.hoy.fecha !== parkFecha()) park.hoy = { fecha: parkFecha(), auto: 0, moto: 0, sin: 0 }; return park.hoy; }
// Lo que va en el QR (PD Park lo escanea en Ajustes › Cámara de entrada)
function parkCodigo() { return `PDPCAM|${$('camId').value}|${park.clave}`; }

function parkPintar() {
  const on = $('parkOn').checked, h = parkHoy(), n = park.conns.size;
  $('parkCuenta').textContent = on || h.auto || h.moto
    ? `Hoy: ${h.auto} auto${h.auto === 1 ? '' : 's'} · ${h.moto} moto${h.moto === 1 ? '' : 's'}${h.sin ? ` · ${h.sin} sin boleto` : ''}${park.cola.length ? ` · ${park.cola.length} por enviar a PD Park` : ''}`
    : '';
  let t;
  if (!on) t = 'Modo estacionamiento desactivado.';
  else if (!stream) t = 'Enciende la cámara para empezar a contar.';
  else if (!modelo) t = iaFallo ? 'No se pudo cargar la IA: sin ella no se pueden contar vehículos. Revisa el internet y recarga la página.' : 'Cargando la IA…';
  else t = 'Contando. ' + (n ? `PD Park conectado${n > 1 ? ` (${n} teléfonos)` : ''}.` : 'PD Park no está conectado: las entradas se guardan y se envían cuando se conecte.');
  $('parkEstado').textContent = t;
  $('parkEstado').style.color = on && (iaFallo || (stream && modelo && !n)) ? 'var(--alert)' : '';
  const h2 = $('parkEje').value === 'h';
  $('parkDir').options[0].text = h2 ? 'Entran hacia abajo ↓' : 'Entran hacia la derecha →';
  $('parkDir').options[1].text = h2 ? 'Entran hacia arriba ↑' : 'Entran hacia la izquierda ←';
  parkDibujar();
}

// ---- Línea de conteo sobre el video ----
function parkDibujar() {
  const c = $('parkCapa'), g = c.getContext('2d');
  const r = c.getBoundingClientRect();
  c.width = Math.round(r.width * devicePixelRatio); c.height = Math.round(r.height * devicePixelRatio);
  g.clearRect(0, 0, c.width, c.height);
  if (!$('parkOn').checked || !video.videoWidth) return;
  // El video se ve recortado (object-fit: cover): se calcula dónde cae cada punto de la imagen
  const k = Math.max(c.width / video.videoWidth, c.height / video.videoHeight);
  const ox = (c.width - video.videoWidth * k) / 2, oy = (c.height - video.videoHeight * k) / 2;
  const P = (x, y) => [ox + x * video.videoWidth * k, oy + y * video.videoHeight * k];
  const pos = +$('parkPos').value / 100, h = $('parkEje').value === 'h', dir = +$('parkDir').value;
  g.lineWidth = 3 * devicePixelRatio; g.strokeStyle = '#facc15'; g.fillStyle = '#facc15'; g.setLineDash([12 * devicePixelRatio, 8 * devicePixelRatio]);
  g.beginPath();
  if (h) { g.moveTo(...P(0, pos)); g.lineTo(...P(1, pos)); } else { g.moveTo(...P(pos, 0)); g.lineTo(...P(pos, 1)); }
  g.stroke(); g.setLineDash([]);
  // Flecha del sentido de entrada
  const [ax, ay] = h ? P(0.5, pos) : P(pos, 0.5), L = 26 * devicePixelRatio, dx = h ? 0 : dir, dy = h ? dir : 0;
  g.beginPath(); g.moveTo(ax - dx * L, ay - dy * L); g.lineTo(ax + dx * L, ay + dy * L); g.stroke();
  g.beginPath(); g.moveTo(ax + dx * L + dy * 8 * devicePixelRatio, ay + dy * L + dx * 8 * devicePixelRatio);
  g.lineTo(ax + dx * (L + 12 * devicePixelRatio), ay + dy * (L + 12 * devicePixelRatio));
  g.lineTo(ax + dx * L - dy * 8 * devicePixelRatio, ay + dy * L - dx * 8 * devicePixelRatio); g.fill();
  // Vehículos que se están siguiendo
  g.lineWidth = 2 * devicePixelRatio; g.font = `${13 * devicePixelRatio}px system-ui`;
  for (const p of park.pistas) {
    const [x1, y1] = P(p.caja[0], p.caja[1]), [x2, y2] = P(p.caja[0] + p.caja[2], p.caja[1] + p.caja[3]);
    g.strokeStyle = p.contado ? '#22c55e' : '#3b82f6'; g.strokeRect(x1, y1, x2 - x1, y2 - y1);
    const pl = p.placas ? placaGanadora(p.placas) : null;
    g.fillStyle = g.strokeStyle; g.fillText(parkTipo(p) + (pl && pl.texto ? ' ' + pl.texto + (pl.seguro ? '' : '?') : '') + (p.contado ? ' ✓' : ''), x1 + 3, y1 < 34 * devicePixelRatio ? y1 + 16 * devicePixelRatio : y1 - 4);
  }
}
addEventListener('resize', () => parkDibujar());

// ---- Seguimiento: cada vehículo se sigue de una imagen a la siguiente y se cuenta al cruzar la línea ----
function parkTipo(p) { return p.votos.moto > p.votos.auto ? 'moto' : 'auto'; }
function parkPaso(dets) {
  const ahora = Date.now(), vw = video.videoWidth, vh = video.videoHeight;
  const pos = +$('parkPos').value / 100, h = $('parkEje').value === 'h', dir = +$('parkDir').value;
  const nuevos = dets.map(d => {
    const [x, y, w, hh] = d.bbox;
    return { tipo: CLASES_PARK[d.class], cx: (x + w / 2) / vw, cy: (y + hh / 2) / vh, caja: [x / vw, y / vh, w / vw, hh / vh], score: d.score };
  });
  // Se une cada detección con la pista más cercana (la distancia permitida crece con el tamaño del vehículo)
  const libres = new Set(park.pistas);
  const pares = [];
  for (const n of nuevos) for (const p of park.pistas) {
    const dist = Math.hypot(n.cx - p.cx, n.cy - p.cy), lim = Math.max(0.12, 0.8 * Math.hypot(p.caja[2], p.caja[3]));
    if (dist < lim) pares.push({ n, p, dist });
  }
  pares.sort((a, b) => a.dist - b.dist);
  const usados = new Set();
  for (const { n, p, dist } of pares) {
    if (usados.has(n) || !libres.has(p)) continue;
    usados.add(n); libres.delete(p);
    const antes = h ? p.cy : p.cx, ahoraP = h ? n.cy : n.cx;
    Object.assign(p, { cx: n.cx, cy: n.cy, caja: n.caja, visto: ahora });
    p.votos[n.tipo] += n.score;
    // Cruce de la línea en el sentido de entrada
    if (!p.contado && (dir > 0 ? antes < pos && ahoraP >= pos : antes > pos && ahoraP <= pos)) { p.contado = true; parkEntrada(p); }
    void dist;
  }
  for (const n of nuevos) if (!usados.has(n))
    park.pistas.push({ id: park.sigId++, cx: n.cx, cy: n.cy, caja: n.caja, visto: ahora, contado: false, votos: { auto: 0, moto: 0, [n.tipo]: n.score } });
  park.pistas = park.pistas.filter(p => ahora - p.visto < 2000);
}
async function parkCiclo() {
  if (park.corriendo) return;
  park.corriendo = true;
  try {
    while ($('parkOn').checked) {
      const t0 = Date.now();
      if (stream && modelo && video.readyState >= 2 && !analizandoIA && document.visibilityState === 'visible') {
        try {
          const det = await modelo.detect(fuenteIA(), 20, 0.35);
          parkPaso(det.filter(d => CLASES_PARK[d.class] && d.score >= 0.4));
          await parkLeerPlaca();
        } catch (e) { log('Error de la IA (estacionamiento): ' + e.message); await esperar(2000); }
        parkPendientes();
        parkDibujar();
      } else if (!park.pistas.length) await esperar(600);
      await esperar(Math.max(60, 350 - (Date.now() - t0)));
    }
  } finally {
    for (const x of park.pendientes) parkEntradaFin(x.p, x.at, x.foto);   // lo que esperaba su placa se manda igual
    park.pendientes = []; park.corriendo = false; park.pistas = []; parkDibujar();
  }
}

// Foto pequeña del vehículo que entró (con su recuadro), para PD Park y Telegram
function parkFoto(p) {
  const c = document.createElement('canvas'), k = Math.min(1, 480 / video.videoWidth);
  c.width = Math.round(video.videoWidth * k); c.height = Math.round(video.videoHeight * k);
  const g = c.getContext('2d');
  g.filter = filtroLuz(); g.drawImage(video, 0, 0, c.width, c.height); g.filter = 'none';
  g.lineWidth = 3; g.strokeStyle = '#facc15';
  g.strokeRect(p.caja[0] * c.width, p.caja[1] * c.height, p.caja[2] * c.width, p.caja[3] * c.height);
  g.font = '14px monospace'; g.fillStyle = '#fff'; g.shadowColor = '#000'; g.shadowBlur = 3;
  g.fillText(new Date().toLocaleString(), 8, 20);
  return c.toDataURL('image/jpeg', 0.6);
}
// ---- Placas: mientras se sigue un vehículo se lee su placa varias veces y se vota ----
function parkPlacaOn() { return $('parkPlaca').checked && typeof placaListo === 'function'; }
async function parkLeerPlaca() {
  if (!parkPlacaOn() || !placaListo()) return;
  // Primero los que ya cruzaron y esperan su placa; después el vehículo más grande (más cerca) sin placa segura
  const cand = park.pendientes.map(x => x.p).filter(p => Date.now() - p.visto < 700)
    .concat(park.pistas.filter(p => !p.contado && Date.now() - p.visto < 700 && !placaGanadora(p.placas).seguro).sort((a, b) => b.caja[2] * b.caja[3] - a.caja[2] * a.caja[3]));
  const p = cand[0]; if (!p) return;
  const r = await placaLeerVehiculo(video, p.caja);
  p.placas = p.placas || {}; placaVotar(p.placas, r);
}
function parkPendientes() {
  const ahora = Date.now();
  park.pendientes = park.pendientes.filter(x => {
    if (!placaGanadora(x.p.placas).seguro && ahora - x.at < 3000) return true;
    parkEntradaFin(x.p, x.at, x.foto); return false;
  });
}
function parkEntrada(p) {
  let foto = ''; try { foto = parkFoto(p); } catch {}
  // Si todavía no hay una placa segura, se espera hasta 3 s (el vehículo sigue a la vista) antes de mandar la entrada
  if (parkPlacaOn() && placaListo() && !placaGanadora(p.placas).seguro) { park.pendientes.push({ p, at: Date.now(), foto }); return; }
  parkEntradaFin(p, Date.now(), foto);
}
function parkEntradaFin(p, at, foto) {
  const tipo = parkTipo(p), h = parkHoy(), g = placaGanadora(p.placas), placa = g.puntos >= 0.85 ? g.texto : '';
  h[tipo]++;
  const e = { id: 'e' + at.toString(36) + idAleatorio(4), tipo, at, foto };
  if (placa) e.placa = placa;
  park.fotos.set(e.id, { foto, tipo, at, placa });
  if (park.fotos.size > 40) park.fotos.delete(park.fotos.keys().next().value);
  park.cola.push(e); parkGuardar();
  log(`Entró ${tipo === 'moto' ? 'una moto' : 'un auto'}${placa ? ' con placa ' + placa : parkPlacaOn() ? ' (sin leer la placa)' : ''} (hoy: ${h.auto} auto${h.auto === 1 ? '' : 's'}, ${h.moto} moto${h.moto === 1 ? '' : 's'})`);
  parkEnviarCola();
  parkPintar();
}
function parkEnviarCola(solo) {
  for (const conn of solo ? [solo] : park.conns)
    if (conn.open) for (const e of park.cola) try { conn.send({ t: 'entrada', e }); } catch {}
}

// ---- Conexión con PD Park (llega por el mismo peer del visor en directo) ----
function atenderPark(conn) {
  conn.on('open', () => {
    if (!$('parkOn').checked) { setTimeout(() => conn.close(), 300); return; }   // PD Park reintentará solo
    if (conn.metadata?.clave !== park.clave) {
      log('PD Park rechazado: su clave no coincide (vuelve a escanear el QR de vinculación)');
      try { conn.send({ t: 'hola', ok: false, msg: 'La clave de la cámara cambió.' }); } catch {}
      setTimeout(() => conn.close(), 1000);
      return;
    }
    park.conns.add(conn);
    conn.send({ t: 'hola', ok: true, nombre: 'Cámara de entrada' });
    log('PD Park conectado');
    parkEnviarCola(conn);
    parkPintar();
  });
  conn.on('data', d => {
    if (!d || !park.conns.has(conn)) return;
    if (d.t === 'ping') { try { conn.send({ t: 'pong' }); } catch {} return; }
    if (d.t === 'ack') {
      const n = park.cola.length;
      park.cola = park.cola.filter(e => e.id !== d.id);
      if (park.cola.length !== n) { parkGuardar(); parkPintar(); }
    } else if (d.t === 'resultado') parkResultado(d);
  });
  conn.on('close', () => { if (park.conns.delete(conn)) { log('PD Park desconectado'); parkPintar(); } });
  conn.on('error', () => {});
}
async function parkResultado(d) {
  const id = String(d.id || ''), estado = String(d.estado || '');
  // PD Park puede corregir un resultado: «sin boleto» y después «registrado» (tarde) o «falsa alarma»
  if (!id || park.estados[id] === estado) return;
  const antes = park.estados[id];
  park.estados[id] = estado;
  const h = parkHoy();
  if (antes === 'sin_registro') h.sin = Math.max(0, h.sin - 1);
  if (estado === 'falsa') log('PD Park: falsa alarma');
  else if (estado === 'registrado' && antes === 'sin_registro') log('PD Park: la entrada se registró tarde');
  if (estado === 'sin_registro') {
    h.sin++;
    log('PD Park: una entrada no se registró');
    if (!park.avisados.includes(id) && $('parkTg').checked && tgListo()) {
      park.avisados.push(id);
      const f = park.fotos.get(id);
      let blob = null;
      try { if (f?.foto) blob = await (await fetch(f.foto)).blob(); } catch {}
      const quien = (f ? (f.tipo === 'moto' ? 'Una moto' : 'Un auto') : 'Un vehículo') + (f?.placa || d.placa ? ' con placa ' + String(f?.placa || d.placa).slice(0, 12) : '');
      const cuando = f ? ' a las ' + new Date(f.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
      avisar('🅿️ Vehículo sin boleto', `${quien} entró${cuando} y no se registró en PD Park.`, blob, false);
    }
  }
  parkGuardar(); parkPintar();
}

// ---- Ajustes ----
parkCargar();
for (const id of ['parkEje', 'parkPos', 'parkDir']) $(id).addEventListener('input', () => { park.pistas = []; parkPintar(); });
$('parkOn').addEventListener('change', () => {
  parkPintar();
  if ($('parkOn').checked) {
    if (!modelo && !cargandoModelo) { iaFallo = false; cargarModelo(); }
    if (!stream) encender();
    parkCiclo();
  }
});
async function parkPlacaPreparar() {
  const est = $('parkPlacaEstado');
  if (!$('parkPlaca').checked) { est.textContent = ''; return; }
  if (placaListo()) { est.textContent = 'Lector de placas listo.'; return; }
  est.textContent = 'Descargando el lector de placas…';
  const ok = await placaCargar();
  if (!$('parkPlaca').checked) return;
  est.textContent = ok ? 'Lector de placas listo.' : 'No se pudo cargar el lector de placas (' + placaIA.error + '). Se cuentan los vehículos sin placa; vuelve a marcar la casilla para reintentar.';
  if (ok) log('Lector de placas listo'); else log('Error al cargar el lector de placas: ' + placaIA.error);
}
$('parkPlaca').addEventListener('change', () => { if ($('parkPlaca').checked) parkPlacaPreparar(); else $('parkPlacaEstado').textContent = ''; });
$('btnParkCero').onclick = () => {
  if (!confirm('¿Poner en cero el conteo de hoy? Las entradas que faltan por enviar a PD Park se siguen enviando.')) return;
  park.hoy = { fecha: parkFecha(), auto: 0, moto: 0, sin: 0 }; parkGuardar(); parkPintar();
};
video.addEventListener('loadedmetadata', () => parkDibujar());
setInterval(parkPintar, 3000);
parkPintar();
if ($('parkOn').checked) {
  if (!stream) setTimeout(() => { if (!stream) encender(); }, 800);
  parkCiclo();
}
if ($('parkPlaca').checked) parkPlacaPreparar();
