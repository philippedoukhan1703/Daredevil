// Les modèles de reconnaissance. Tout tourne dans le téléphone : aucune image ne sort d'ici.
import { decodeYunet, alignement, normalise } from './regles.js';
const T = 640;
const toile = (l, h) => { const c = document.createElement('canvas'); c.width = l; c.height = h; return c; };

let objets = null, ort = null, detecteur = null, empreinteur = null;

export async function chargeObjets() {
  if (objets) return;
  const { ObjectDetector } = await import('./lib/mp/vision_bundle.mjs');
  const base = new URL('./lib/mp/', import.meta.url).href;
  objets = await ObjectDetector.createFromOptions(
    { wasmLoaderPath: base + 'vision_wasm_internal.js', wasmBinaryPath: base + 'vision_wasm_internal.wasm' },
    { baseOptions: { modelAssetPath: new URL('./modeles/efficientdet_lite0.tflite', import.meta.url).href, delegate: 'CPU' }, runningMode: 'IMAGE', maxResults: 8, scoreThreshold: 0.45 });
}
async function session(nom) {
  if (!ort) {
    ort = await import('./lib/ort/ort.wasm.min.mjs');
    ort.env.wasm.wasmPaths = new URL('./lib/ort/', import.meta.url).href;
    ort.env.wasm.numThreads = 1;       // GitHub Pages ne permet pas plusieurs fils
    ort.env.logLevel = 'error';
    ort.env.wasm.proxy = true;         // calcul à part : les boutons restent vifs
  }
  return ort.InferenceSession.create(new URL('./modeles/' + nom, import.meta.url).href, { executionProviders: ['wasm'], graphOptimizationLevel: 'all', logSeverityLevel: 3 });
}
export async function chargeVisages() { detecteur ??= await session('visage_detection.onnx'); }
/** 38 Mo : chargé seulement s'il y a un proche à reconnaître ou à enregistrer. */
export async function chargeEmpreintes() { empreinteur ??= await session('visage_empreinte.onnx'); }
export const empreintesPretes = () => !!empreinteur;

export function voirObjets(image) {
  return objets.detect(image).detections.map(d => {
    const b = d.boundingBox, c = d.categories[0];
    return { etiquette: c.categoryName, score: c.score, visage: false, boite: { g: b.originX / image.width, h: b.originY / image.height, d: (b.originX + b.width) / image.width, b: (b.originY + b.height) / image.height } };
  });
}

const carre = toile(T, T), cx = carre.getContext('2d', { willReadFrequently: true });
const vignette = toile(112, 112), vx = vignette.getContext('2d', { willReadFrequently: true });
function tenseur(ctx, n, ordre) {
  const p = ctx.getImageData(0, 0, n, n).data, f = new Float32Array(3 * n * n), k = n * n;
  for (let i = 0; i < k; i++) { f[i] = p[4 * i + ordre[0]]; f[k + i] = p[4 * i + ordre[1]]; f[2 * k + i] = p[4 * i + ordre[2]]; }
  return new ort.Tensor('float32', f, [1, 3, n, n]);
}
/** max : nombre de visages dont on calcule l'empreinte. */
export async function voirVisages(image, max) {
  const e = T / Math.max(image.width, image.height);
  cx.fillStyle = '#000'; cx.fillRect(0, 0, T, T); cx.drawImage(image, 0, 0, image.width * e, image.height * e);
  const s = await detecteur.run({ [detecteur.inputNames[0]]: tenseur(cx, T, [2, 1, 0]) });     // YuNet veut bleu, vert, rouge
  const brut = {}; for (const k of detecteur.outputNames) brut[k] = s[k].data;
  const r = [];
  for (const f of decodeYunet(brut, T)) {
    let empreinte = null;
    if (empreinteur && r.length < max && f.w / e >= 36) {
      vx.setTransform(1, 0, 0, 1, 0, 0); vx.fillStyle = '#000'; vx.fillRect(0, 0, 112, 112);
      vx.setTransform(...alignement(f.points.map(p => [p[0] / e, p[1] / e]))); vx.imageSmoothingQuality = 'high'; vx.drawImage(image, 0, 0);
      const o = await empreinteur.run({ [empreinteur.inputNames[0]]: tenseur(vx, 112, [0, 1, 2]) });
      empreinte = normalise(o[empreinteur.outputNames[0]].data);
    }
    const l = image.width * e, h = image.height * e;
    r.push({ visage: true, etiquette: 'face', score: f.score, empreinte, boite: { g: f.x / l, h: f.y / h, d: (f.x + f.w) / l, b: (f.y + f.h) / h } });
  }
  return r;
}

let lecteur = null;
export async function lire(image) {
  if (!lecteur) {
    const { default: T7 } = await import('./lib/ocr/tesseract.esm.min.js');
    const base = new URL('./lib/ocr', import.meta.url).href;
    lecteur = await T7.createWorker('fra', 1, { workerPath: base + '/worker.min.js', corePath: base, langPath: base, workerBlobURL: false });
  }
  const { data } = await lecteur.recognize(image, {}, { text: true, blocks: true });
  // Seulement les mots lus avec assurance : le décor d'une photo produit sinon du charabia
  const lignes = (data.blocks || []).flatMap(b => b.paragraphs).flatMap(p => p.lines)
    .map(l => l.words.filter(m => m.confidence >= 60 && /[\p{L}\p{N}]/u.test(m.text)).map(m => m.text).join(' ')).filter(l => /[\p{L}\p{N}]{2,}/u.test(l));
  return lignes.join('. ').trim();
}
