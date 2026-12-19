// Utilidades compartidas por la cámara (index.html) y el visor en directo (ver.html).
// El video va directo de un teléfono a otro (WebRTC). PeerJS (servicio público y gratuito)
// solo se usa para que los dos teléfonos se encuentren.

const PEERJS_SRC = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js';

function idAleatorio(n = 16) {
  const a = 'abcdefghijkmnpqrstuvwxyz23456789';
  return [...crypto.getRandomValues(new Uint8Array(n))].map(x => a[x % a.length]).join('');
}

function cargarPeerJS() {
  if (window.Peer) return Promise.resolve();
  return new Promise((ok, mal) => {
    const s = document.createElement('script');
    s.src = PEERJS_SRC;
    s.onload = ok;
    s.onerror = () => mal(new Error('no se pudo descargar PeerJS'));
    document.head.append(s);
  });
}

// Opciones de PeerJS (por defecto, su servidor público). Se pueden cambiar para pruebas.
function opcionesPeer() {
  return { debug: 1, ...(window.PEER_OPCIONES || {}) };
}
