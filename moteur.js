// Les modèles de reconnaissance. Tout tourne dans le téléphone : aucune image ne sort d'ici.
import { decodeYunet, alignement, normalise, SuiviVisages } from './regles.js';
const RAPIDE = 320;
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
export async function chargeVisages() { detecteur ??= await session('visage_detection_v2.onnx'); }
/** 19 Mo : chargé seulement s'il y a un proche à reconnaître ou à enregistrer. */
export async function chargeEmpreintes() { empreinteur ??= await session('visage_empreinte_v2.onnx'); }
export const empreintesPretes = () => !!empreinteur;

export function voirObjets(image) {
  return objets.detect(image).detections.map(d => {
    const b = d.boundingBox, c = d.categories[0];
    return { etiquette: c.categoryName, score: c.score, visage: false, boite: { g: b.originX / image.width, h: b.originY / image.height, d: (b.originX + b.width) / image.width, b: (b.originY + b.height) / image.height } };
  });
}

const petite = toile(32, 32), cx = petite.getContext('2d', { willReadFrequently: true });
const vignette = toile(112, 112), vx = vignette.getContext('2d', { willReadFrequently: true });
function tenseur(ctx, l, h, ordre) {
  const p = ctx.getImageData(0, 0, l, h).data, k = l * h, f = new Float32Array(3 * k), [r, v, b] = ordre;
  for (let i = 0, j = 0; i < k; i++, j += 4) { f[i] = p[j + r]; f[k + i] = p[j + v]; f[2 * k + i] = p[j + b]; }
  return new ort.Tensor('float32', f, [1, 3, h, l]);
}
/** Cherche les visages dans une image réduite à « grand » pixels sur son grand côté. */
async function detecte(image, grand) {
  const e = grand / Math.max(image.width, image.height), l = Math.ceil(image.width * e / 32) * 32, h = Math.ceil(image.height * e / 32) * 32;
  if (petite.width !== l || petite.height !== h) { petite.width = l; petite.height = h; } else { cx.fillStyle = '#000'; cx.fillRect(0, 0, l, h); }
  cx.drawImage(image, 0, 0, image.width * e, image.height * e);
  const s = await detecteur.run({ [detecteur.inputNames[0]]: tenseur(cx, l, h, [2, 1, 0]) });     // YuNet veut bleu, vert, rouge
  const brut = {}; for (const k of detecteur.outputNames) brut[k] = s[k].data;
  return decodeYunet(brut, l, h).map(f => ({ x: f.x / e, y: f.y / e, w: f.w / e, h: f.h / e, score: f.score, points: f.points.map(p => [p[0] / e, p[1] / e]) }));
}
const suivi = new SuiviVisages(); let vide = 0;
/** max : nombre de visages dont on calcule l'empreinte. toujours : sans réutiliser les empreintes (enregistrement). */
export async function voirVisages(image, max, toujours = false) {
  // Petite image d'abord : 3 à 4 fois plus rapide. Grande image si rien n'est vu (une fois sur trois) ou si le visage est petit.
  let v = await detecte(image, RAPIDE);
  const petit = v.length && v[0].w * RAPIDE / Math.max(image.width, image.height) < 28;
  if ((!v.length && vide++ % 3 === 0) || petit) { const g = await detecte(image, 640); if (g.length >= v.length) v = g; }
  if (v.length) vide = 0;
  const t = performance.now(), r = [];
  for (const f of v) {
    const boite = { g: f.x / image.width, h: f.y / image.height, d: (f.x + f.w) / image.width, b: (f.y + f.h) / image.height };
    let empreinte = null, neuve = false;
    if (empreinteur && r.length < max && f.w >= 36) {
      empreinte = toujours ? null : suivi.connue(t, boite);
      if (!empreinte) {
        vx.setTransform(1, 0, 0, 1, 0, 0); vx.fillStyle = '#000'; vx.fillRect(0, 0, 112, 112);
        vx.setTransform(...alignement(f.points)); vx.imageSmoothingQuality = 'high'; vx.drawImage(image, 0, 0);
        const o = await empreinteur.run({ [empreinteur.inputNames[0]]: tenseur(vx, 112, 112, [0, 1, 2]) });
        empreinte = normalise(o[empreinteur.outputNames[0]].data); neuve = true;
      }
    }
    r.push({ visage: true, etiquette: 'face', score: f.score, empreinte, neuve, boite });
  }
  suivi.maj(t, r);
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
