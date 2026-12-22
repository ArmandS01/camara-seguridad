// Lectura de placas en el teléfono (sin nube): un detector de placas (YOLOv9 de open-image-models) busca la placa
// dentro del recuadro del vehículo y un lector (fast-plate-ocr, modelo «global») lee sus letras.
// Ambos modelos son libres (licencia MIT, ver modelos/LICENCIA.txt) y corren con onnxruntime-web.
// La primera vez se descargan unos 26 MB (motor + modelos); después quedan guardados en el navegador.

const ORT_VER = '1.31.1';
const ORT_CDN = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VER}/dist/`;
const PLACA_ALFABETO = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_';
const placaIA = { det: null, ocr: null, cargando: null, error: '', ocupado: false };

function placaCargarScript(src) {
  return new Promise((ok, mal) => {
    const s = document.createElement('script'); s.src = src; s.crossOrigin = 'anonymous';
    s.onload = ok; s.onerror = () => mal(new Error('no se pudo descargar ' + src)); document.head.appendChild(s);
  });
}
function placaListo() { return !!(placaIA.det && placaIA.ocr); }
function placaCargar() {
  if (placaListo()) return Promise.resolve(true);
  if (placaIA.cargando) return placaIA.cargando;
  placaIA.error = '';
  placaIA.cargando = (async () => {
    if (!window.ort) await placaCargarScript(ORT_CDN + 'ort.wasm.min.js');
    ort.env.wasm.wasmPaths = ORT_CDN;
    ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
    const op = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
    placaIA.det = await ort.InferenceSession.create('modelos/placas-detector.onnx', op);
    placaIA.ocr = await ort.InferenceSession.create('modelos/placas-lector.onnx', op);
    return true;
  })().catch(e => { placaIA.error = e.message || String(e); placaIA.det = placaIA.ocr = null; return false; })
    .finally(() => { placaIA.cargando = null; });
  return placaIA.cargando;
}

// Lee la placa de una imagen (canvas). Devuelve {texto, conf, caja} o null.
async function placaLeerImagen(src) {
  const W = src.width, H = src.height, T = 384;
  // 1) Detector: imagen cuadrada de 384 con bordes grises (letterbox), RGB/255 en planos
  const r = Math.min(T / W, T / H), nw = Math.round(W * r), nh = Math.round(H * r), px = (T - nw) / 2, py = (T - nh) / 2;
  const c = document.createElement('canvas'); c.width = T; c.height = T;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = 'rgb(114,114,114)'; g.fillRect(0, 0, T, T);
  g.drawImage(src, 0, 0, W, H, px, py, nw, nh);
  const d = g.getImageData(0, 0, T, T).data, n = T * T, f = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) { f[i] = d[i * 4] / 255; f[n + i] = d[i * 4 + 1] / 255; f[2 * n + i] = d[i * 4 + 2] / 255; }
  const sd = await placaIA.det.run({ [placaIA.det.inputNames[0]]: new ort.Tensor('float32', f, [1, 3, T, T]) });
  const o = sd[placaIA.det.outputNames[0]], k = o.dims[1] || 7, filas = o.data.length / k;
  let mejor = null;
  for (let i = 0; i < filas; i++) {
    const s = o.data[i * k + 6];
    if (s >= 0.25 && (!mejor || s > mejor.s)) mejor = { s, x1: o.data[i * k + 1], y1: o.data[i * k + 2], x2: o.data[i * k + 3], y2: o.data[i * k + 4] };
  }
  if (!mejor) return null;
  const x1 = Math.max(0, (mejor.x1 - px) / r), y1 = Math.max(0, (mejor.y1 - py) / r);
  const x2 = Math.min(W, (mejor.x2 - px) / r), y2 = Math.min(H, (mejor.y2 - py) / r);
  if (x2 - x1 < 8 || y2 - y1 < 4) return null;
  // 2) Lector: la placa estirada a 128×64, RGB en bytes
  const p = document.createElement('canvas'); p.width = 128; p.height = 64;
  const gp = p.getContext('2d', { willReadFrequently: true });
  gp.drawImage(src, x1, y1, x2 - x1, y2 - y1, 0, 0, 128, 64);
  const lect = await placaLeerRecorte(p);
  return lect ? { ...lect, caja: [x1 / W, y1 / H, (x2 - x1) / W, (y2 - y1) / H], det: mejor.s } : null;
}
// Lee las letras de un recorte de placa ya listo (canvas de 128×64)
async function placaLeerRecorte(p) {
  const d = p.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, 128, 64).data, u = new Uint8Array(128 * 64 * 3);
  for (let i = 0, j = 0; i < d.length; i += 4) { u[j++] = d[i]; u[j++] = d[i + 1]; u[j++] = d[i + 2]; }
  const so = await placaIA.ocr.run({ [placaIA.ocr.inputNames[0]]: new ort.Tensor('uint8', u, [1, 64, 128, 3]) });
  const nom = placaIA.ocr.outputNames.includes('plate') ? 'plate' : placaIA.ocr.outputNames[0];
  const o = so[nom], slots = o.dims[1], A = o.dims[2];
  let texto = '', suma = 0, cuantos = 0;
  for (let s = 0; s < slots; s++) {
    let m = 0;
    for (let a = 1; a < A; a++) if (o.data[s * A + a] > o.data[s * A + m]) m = a;
    const ch = PLACA_ALFABETO[m] || '_';
    if (ch !== '_') { texto += ch; suma += o.data[s * A + m]; cuantos++; }
  }
  if (!cuantos) return null;
  return { texto, conf: suma / cuantos };
}
// ¿Parece una placa? 5 a 8 caracteres con letras y números
function placaValida(t) { return /^[A-Z0-9]{5,8}$/.test(t) && /\d/.test(t) && /[A-Z]/.test(t); }

// Lee la placa dentro del recuadro de un vehículo (caja en fracciones del cuadro del video)
async function placaLeerVehiculo(fuente, caja) {
  if (!placaListo() || placaIA.ocupado) return null;
  placaIA.ocupado = true;
  try {
    const vw = fuente.videoWidth || fuente.width, vh = fuente.videoHeight || fuente.height;
    const m = 0.04, x = Math.max(0, (caja[0] - m) * vw), y = Math.max(0, (caja[1] - m) * vh);
    const w = Math.min(vw - x, (caja[2] + 2 * m) * vw), h = Math.min(vh - y, (caja[3] + 2 * m) * vh);
    if (w < 40 || h < 30) return null;
    const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h);
    const g = c.getContext('2d'); if (typeof filtroLuz === 'function') g.filter = filtroLuz();
    g.drawImage(fuente, x, y, w, h, 0, 0, c.width, c.height);
    const r = await placaLeerImagen(c);
    return r && placaValida(r.texto) ? r : null;
  } finally { placaIA.ocupado = false; }
}
// Votación: cada lectura suma su confianza; gana la placa con más puntos
function placaVotar(votos, r) { if (r && r.conf >= 0.5) votos[r.texto] = (votos[r.texto] || 0) + r.conf; }
function placaGanadora(votos) {
  let mejor = '', pm = 0, total = 0;
  for (const [t, v] of Object.entries(votos || {})) { total += v; if (v > pm) { pm = v; mejor = t; } }
  return { texto: mejor, puntos: pm, seguro: pm >= 1.6 || (pm >= 0.85 && pm >= 0.7 * total) };
}
