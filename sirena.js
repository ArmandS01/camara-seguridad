// ---- Sirena por radio (433 MHz) o de cable, a través del puente ESP32 ----
// La página manda órdenes firmadas (HMAC-SHA256) a un servidor MQTT público por WebSocket seguro.
// El puente (carpeta sirena/) solo obedece órdenes con la firma de la clave del código de vinculación,
// con hora reciente y un número de orden que no se repite.
const SIR = {
  broker: 'wss://broker.hivemq.com:8884/mqtt',
  ws: null, conectado: false, buf: new Uint8Array(0), ping: null, reintento: null, espera: 2000,
  puente: null,          // último estado publicado por el puente: { ok, hora, sonar, callar, rele, sonando, visto }
  sonandoHasta: 0, pendiente: null, pintar: null,
};

function sirAleatorio(n, letras) {
  const a = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(a, b => letras[b % letras.length]).join('');
}
function sirNuevoCodigo() {
  return 'SIR1-' + sirAleatorio(16, 'abcdefghijklmnopqrstuvwxyz0123456789') + '-' +
    sirAleatorio(32, 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789');
}
function sirCodigo() {
  const m = /^SIR1-([a-z0-9]{16})-([A-Za-z0-9]{32})$/.exec($('sirCodigo').value.trim());
  return m ? { tema: m[1], clave: m[2] } : null;
}
function sirActiva() { return $('sirenaOn').checked && !!sirCodigo(); }

// --- MQTT 3.1.1 mínimo (CONNECT, SUBSCRIBE, PUBLISH QoS 0, PING) ---
const sirTxt = s => new TextEncoder().encode(s);
function sirLargo(n) { const o = []; do { let b = n % 128; n = Math.floor(n / 128); if (n) b |= 128; o.push(b); } while (n); return o; }
function sirCadena(s) { const b = sirTxt(s); return [b.length >> 8, b.length & 255, ...b]; }
function sirPaquete(tipo, cuerpo) { return new Uint8Array([tipo, ...sirLargo(cuerpo.length), ...cuerpo]); }
function sirMandarPaquete(p) { if (SIR.ws && SIR.ws.readyState === 1) { SIR.ws.send(p); return true; } return false; }
function sirPublicar(tema, texto) {
  return sirMandarPaquete(sirPaquete(0x30, [...sirCadena(tema), ...sirTxt(texto)]));
}

function sirConectar() {
  clearTimeout(SIR.reintento); SIR.reintento = null;
  sirCerrar();
  const cod = sirCodigo();
  if (!$('sirenaOn').checked || !cod) return sirPintar();
  let ws;
  try { ws = new WebSocket(SIR.broker, 'mqtt'); } catch { return sirReintentar(); }
  ws.binaryType = 'arraybuffer';
  SIR.ws = ws; SIR.buf = new Uint8Array(0);
  ws.onopen = () => {
    const id = 'cam-' + sirAleatorio(12, 'abcdefghijklmnopqrstuvwxyz0123456789');
    ws.send(sirPaquete(0x10, [...sirCadena('MQTT'), 4, 0x02, 0, 60, ...sirCadena(id)]));
  };
  ws.onmessage = e => {
    const a = new Uint8Array(e.data), b = new Uint8Array(SIR.buf.length + a.length);
    b.set(SIR.buf); b.set(a, SIR.buf.length); SIR.buf = b;
    sirLeer(cod);
  };
  ws.onclose = () => { if (SIR.ws !== ws) return; SIR.conectado = false; clearInterval(SIR.ping); sirPintar(); sirReintentar(); };
  ws.onerror = () => {};
  sirPintar();
}
function sirLeer(cod) {
  for (;;) {
    const b = SIR.buf; if (b.length < 2) return;
    let largo = 0, mult = 1, i = 1;
    for (;;) { if (i >= b.length) return; const x = b[i++]; largo += (x & 127) * mult; mult *= 128; if (!(x & 128)) break; if (i > 4) return sirCerrar(); }
    if (b.length < i + largo) return;
    const tipo = b[0] >> 4, cuerpo = b.subarray(i, i + largo);
    SIR.buf = b.slice(i + largo);
    if (tipo === 2) {   // CONNACK
      if (cuerpo[1] !== 0) { log('Sirena: el servidor rechazó la conexión'); return sirCerrar(); }
      SIR.conectado = true; SIR.espera = 2000;
      sirMandarPaquete(sirPaquete(0x82, [0, 1, ...sirCadena(`pdcam/${cod.tema}/e`), 0]));
      clearInterval(SIR.ping); SIR.ping = setInterval(() => sirMandarPaquete(new Uint8Array([0xC0, 0])), 30000);
      const p = SIR.pendiente; SIR.pendiente = null;
      if (p && Date.now() - p.at < 20000) sirOrden(p.c, p.s);
      sirPintar();
    } else if (tipo === 3) {   // PUBLISH: estado del puente
      const lt = (cuerpo[0] << 8) | cuerpo[1], qos = (b[0] >> 1) & 3;
      const texto = new TextDecoder().decode(cuerpo.subarray(2 + lt + (qos ? 2 : 0)));
      sirEstadoPuente(texto);
    }
  }
}
function sirEstadoPuente(texto) {
  const p = texto.split('|');
  if (p[0] === 'listo') SIR.puente = { ok: true, hora: +p[1] || 0, sonar: p[2] === '1', callar: p[3] === '1', rele: p[4] === '1', sonando: p[5] === '1', visto: Date.now() };
  else if (p[0] === 'fuera') SIR.puente = { ok: false, visto: Date.now() };
  sirPintar();
}
function sirCerrar() {
  clearInterval(SIR.ping);
  const ws = SIR.ws; SIR.ws = null; SIR.conectado = false;
  if (ws) { try { ws.onclose = null; ws.close(); } catch {} }
}
function sirReintentar() {
  if (!sirActiva() || SIR.reintento) return;
  SIR.reintento = setTimeout(() => { SIR.reintento = null; sirConectar(); }, SIR.espera);
  SIR.espera = Math.min(SIR.espera * 2, 60000);
}

// --- Órdenes firmadas: «accion|segundos|hora|numero|firma» ---
let sirUltimoNum = 0;
async function sirFirmar(texto, clave) {
  const k = await crypto.subtle.importKey('raw', sirTxt(clave), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const f = new Uint8Array(await crypto.subtle.sign('HMAC', k, sirTxt(texto)));
  return Array.from(f, x => x.toString(16).padStart(2, '0')).join('');
}
async function sirOrden(c, s = 0) {
  const cod = sirCodigo();
  if (!$('sirenaOn').checked || !cod) return false;
  if (!SIR.conectado) { SIR.pendiente = { c, s, at: Date.now() }; sirConectar(); return false; }
  const n = Math.max(Date.now(), sirUltimoNum + 1); sirUltimoNum = n;
  const base = `${c}|${s}|${Math.floor(Date.now() / 1000)}|${n}`;
  return sirPublicar(`pdcam/${cod.tema}/c`, base + '|' + await sirFirmar(base, cod.clave));
}

// Llamadas desde la cámara
function sirenaDisparo() {
  if (!$('sirenaOn').checked || !armada) return;
  const dur = +$('sirDur').value || 30;
  if (Date.now() < SIR.sonandoHasta - 5000) return;   // ya está sonando
  SIR.sonandoHasta = Date.now() + dur * 1000;
  log(`Sirena: sonar ${dur} s`);
  sirOrden('on', dur);
}
function sirenaApagar(motivo) {
  if (!$('sirenaOn').checked) return;
  if (SIR.sonandoHasta > Date.now() || motivo === 'orden') log('Sirena apagada' + (motivo === 'orden' ? ' a distancia' : ''));
  SIR.sonandoHasta = 0;
  sirOrden('off', 0);
}

// --- Pantalla ---
function sirPintar() {
  const e = $('sirEstado'); if (!e) return;
  let t, mal = false;
  if (!$('sirenaOn').checked) t = 'Sirena desactivada.';
  else if (!sirCodigo()) { t = 'Toca «Nuevo código» y pásalo al puente de la sirena.'; mal = true; }
  else if (!SIR.conectado) t = 'Conectando con el servidor de la sirena…';
  else if (!SIR.puente) t = 'Conectado. Todavía no hay noticias del puente: revisa que esté encendido y con el mismo código.';
  else if (!SIR.puente.ok) { t = 'El puente de la sirena está desconectado (sin Wi-Fi o apagado).'; mal = true; }
  else {
    const hace = Math.round((Date.now() / 1000 - SIR.puente.hora));
    const que = [SIR.puente.sonar && 'radio 433 MHz', SIR.puente.rele && 'relevador'].filter(Boolean).join(' y ');
    t = 'Puente listo' + (que ? ` (${que})` : '') + (SIR.puente.sonando ? ' · SONANDO' : '') +
      (hace > 150 ? ` · última señal hace ${Math.round(hace / 60)} min` : '') + '.';
    if (!que) { t = 'El puente está conectado pero no tiene sirena: aprende el botón del control o activa el relevador.'; mal = true; }
    else if (hace > 300) mal = true;
  }
  e.textContent = t; e.style.color = mal ? 'var(--alert)' : '';
}

{
  if (!sirCodigo() && $('sirenaOn').checked) $('sirCodigo').value = sirNuevoCodigo();
  $('sirenaOn').addEventListener('change', () => {
    if ($('sirenaOn').checked && !sirCodigo()) $('sirCodigo').value = sirNuevoCodigo();
    guardarCfg(); SIR.puente = null; sirConectar();
  });
  $('sirDur').addEventListener('change', guardarCfg);
  $('btnSirNuevo').onclick = () => {
    if (sirCodigo() && !confirm('Con un código nuevo el puente deja de obedecer hasta que le pongas el nuevo. ¿Continuar?')) return;
    $('sirCodigo').value = sirNuevoCodigo(); guardarCfg(); SIR.puente = null; sirConectar();
  };
  $('btnSirCopiar').onclick = async () => {
    try { await navigator.clipboard.writeText($('sirCodigo').value); $('btnSirCopiar').textContent = 'Copiado'; }
    catch { $('sirCodigo').type = 'text'; $('sirCodigo').select(); }
    setTimeout(() => { $('btnSirCopiar').textContent = 'Copiar'; }, 2000);
  };
  $('btnSirVer').onclick = () => {
    const c = $('sirCodigo'); c.type = c.type === 'password' ? 'text' : 'password';
    $('btnSirVer').textContent = c.type === 'password' ? 'Ver' : 'Ocultar';
  };
  $('btnSirProbar').onclick = async () => {
    if (!sirActiva()) return sirPintar();
    log('Sirena: prueba de 3 segundos');
    if (!await sirOrden('prueba', 3)) log('Sirena: la prueba se mandará al conectar');
  };
  $('btnSirCallar').onclick = () => sirenaApagar('orden');
  setInterval(sirPintar, 10000);
  sirConectar();
}
