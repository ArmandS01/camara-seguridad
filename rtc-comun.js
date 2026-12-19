// Utilidades compartidas por la cámara (index.html) y el visor en directo (ver.html).
// El video va directo de un teléfono a otro (WebRTC); ntfy solo se usa para que se encuentren.

const ICE_SERVERS = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];

function idAleatorio() {
  return [...crypto.getRandomValues(new Uint8Array(8))].map(x => x.toString(16).padStart(2, '0')).join('');
}

// Comprime la descripción de la sesión para que quepa en un mensaje de ntfy (máx. 4 KB)
async function empaquetar(sdp) {
  if (!window.CompressionStream) return 'p:' + sdp;
  const datos = new Uint8Array(await new Response(new Blob([sdp]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  let bin = '';
  for (const x of datos) bin += String.fromCharCode(x);
  return 'z:' + btoa(bin);
}
async function desempaquetar(txt) {
  if (txt.startsWith('p:')) return txt.slice(2);
  const datos = Uint8Array.from(atob(txt.slice(2)), c => c.charCodeAt(0));
  return new Response(new Blob([datos]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
}

// Espera a reunir las rutas de conexión (sin enviar mensajes extra), con un tiempo máximo
function esperarICE(pc, ms = 4000) {
  return new Promise(ok => {
    if (pc.iceGatheringState === 'complete') return ok();
    const t = setTimeout(ok, ms);
    pc.addEventListener('icegatheringstatechange', () => {
      if (pc.iceGatheringState === 'complete') { clearTimeout(t); ok(); }
    });
  });
}

// ntfy convierte en archivo adjunto los mensajes de más de 4 KB: en ese caso se descarga
async function textoMensaje(m) {
  if (m.attachment && !(m.attachment.type || '').startsWith('image/')) {
    const r = await fetch(m.attachment.url);
    return r.text();
  }
  return m.message || '';
}

// Publica un objeto (y opcionalmente una foto) en un canal de ntfy
async function publicarNtfy(url, obj, foto) {
  let res;
  if (foto) {
    const q = new URLSearchParams({ message: JSON.stringify(obj), filename: 'vista.jpg' });
    res = await fetch(url + '?' + q, { method: 'PUT', body: foto });
  } else {
    res = await fetch(url, { method: 'PUT', body: JSON.stringify(obj) });
  }
  if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + (await res.text().catch(() => '')).slice(0, 120));
}
