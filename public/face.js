// Reconhecimento facial da NOVA (face-api, roda 100% no computador).
// Gera um "descritor" de 128 números do rosto; a comparação com o cadastro é feita pelo app.
let faceapi;

let ready = null;
function load() {
  return ready ||= (async () => {
    faceapi = await import('./vendor/face-api.esm.js');
    await faceapi.tf.ready();
    const base = './vendor/face-models';
    await Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri(base),
      faceapi.nets.faceLandmark68Net.loadFromUri(base),
      faceapi.nets.faceRecognitionNet.loadFromUri(base),
    ]);
  })().catch(e => { ready = null; throw e; });
}
const opts = () => new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.45 });

// abertura dos olhos (eye aspect ratio) para detectar piscada
function ear(eye) {
  const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  return (d(eye[1], eye[5]) + d(eye[2], eye[4])) / (2 * d(eye[0], eye[3]));
}

let stream = null;
async function openCam(video) {
  stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: 'user' }, audio: false });
  video.srcObject = stream; await video.play();
}
function closeCam() { if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; } }

function draw(canvas, video, det, color) {
  const ctx = canvas.getContext('2d');
  if (canvas.width !== video.videoWidth) canvas.width = video.videoWidth;
  if (canvas.height !== video.videoHeight) canvas.height = video.videoHeight;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!det) return;
  ctx.fillStyle = color;
  for (const p of det.landmarks.positions) ctx.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
}

/**
 * Lê o rosto e devolve um descritor (média de algumas leituras com os olhos abertos).
 * A piscada (prova de vida) é OPCIONAL e vem desligada: requireBlink = true volta a exigir.
 * onStatus(texto) mostra o andamento. Resolve com Float32Array ou null (cancelado/tempo esgotado).
 */
async function scan({ video, canvas, onStatus, requireBlink = false, timeoutMs = 25000, signal }) {
  onStatus && onStatus('Carregando reconhecimento facial…');
  await load();
  if (signal?.aborted) return null;
  await openCam(video);
  const t0 = Date.now();
  let baseline = 0, closed = false, blinked = !requireBlink, last = null;
  try {
    while (Date.now() - t0 < timeoutMs) {
      if (signal && signal.aborted) return null;
      const det = await faceapi.detectSingleFace(video, opts()).withFaceLandmarks().withFaceDescriptor();
      if (!det) { draw(canvas, video, null); onStatus && onStatus('Procurando seu rosto…'); await new Promise(r => setTimeout(r, 120)); continue; }
      const e = (ear(det.landmarks.getLeftEye()) + ear(det.landmarks.getRightEye())) / 2;
      baseline = Math.max(baseline * 0.995, e);
      if (!blinked) {   // só roda com requireBlink = true
        if (e < baseline * 0.72) closed = true;
        else if (closed && e > baseline * 0.85) blinked = true;
      }
      draw(canvas, video, det, blinked ? 'rgba(77,255,176,.95)' : 'rgba(123,231,255,.9)');
      if (blinked && e > baseline * 0.85) {
        // depois da piscada, junta algumas leituras com os olhos abertos e tira a média (bem mais estável que uma foto só)
        const amostras = [Array.from(det.descriptor)];
        const t1 = Date.now();
        while (amostras.length < 5 && Date.now() - t1 < 1800) {
          onStatus && onStatus('Confirmando identidade…');
          const d2 = await faceapi.detectSingleFace(video, opts()).withFaceLandmarks().withFaceDescriptor();
          if (d2) {
            const e2 = (ear(d2.landmarks.getLeftEye()) + ear(d2.landmarks.getRightEye())) / 2;
            draw(canvas, video, d2, 'rgba(77,255,176,.95)');
            if (e2 > baseline * 0.85) amostras.push(Array.from(d2.descriptor));
          }
        }
        const mean = new Float32Array(128);
        for (const a of amostras) for (let i = 0; i < 128; i++) mean[i] += a[i] / amostras.length;
        last = mean; last.amostras = amostras;
        break;
      }
      onStatus && onStatus(requireBlink ? 'Rosto encontrado. Agora pisque devagar.' : 'Rosto encontrado. Olhe para a câmera, de olhos abertos.');
    }
  } finally { closeCam(); }
  return last;
}

/** Captura várias amostras do rosto para cadastro (sem exigir piscada). */
async function enroll({ video, canvas, onStatus, samples = 15 }) {
  onStatus && onStatus('Carregando reconhecimento facial…');
  await load();
  await openCam(video);
  const out = [];
  const t0 = Date.now();
  try {
    while (out.length < samples && Date.now() - t0 < 40000) {
      const det = await faceapi.detectSingleFace(video, opts()).withFaceLandmarks().withFaceDescriptor();
      draw(canvas, video, det, 'rgba(123,231,255,.9)');
      if (det && det.detection.score >= 0.6) {
        out.push(Array.from(det.descriptor));
        onStatus && onStatus(`Capturando ${out.length}/${samples}… vire a cabeça devagar para os lados, para cima e para baixo.`);
        await new Promise(r => setTimeout(r, 450));
      } else {
        onStatus && onStatus('Procurando seu rosto… fique de frente, com boa luz.');
        await new Promise(r => setTimeout(r, 150));
      }
    }
  } finally { closeCam(); }
  return out.length >= 3 ? out : null;
}

window.FaceAuth = { load, scan, enroll, stop: closeCam };
window.dispatchEvent(new Event('faceauth-ready'));
