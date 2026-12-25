// Les modèles de reconnaissance. Tout tourne dans le téléphone : aucune image ne sort d'ici.
import { decodeYunet, alignement, normalise, SuiviVisages } from './regles.js';
import { cadresTexte, alphabet, dechiffre, enLignes } from './texte.js';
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

// ---------------- texte sur les objets (PP-OCRv6) ----------------
let trouveTexte = null, lisTexte = null, abc = null;
export async function chargeTexte() {
  abc ??= alphabet(await (await fetch(new URL('./modeles/texte_lettres.txt', import.meta.url))).text());
  trouveTexte ??= await session('texte_detection.onnx'); lisTexte ??= await session('texte_lecture.onnx');
}
const plan = toile(32, 32), px = plan.getContext('2d', { willReadFrequently: true }), bande = toile(48, 48), bx = bande.getContext('2d', { willReadFrequently: true });
function normal(ctx, l, h, moy, ect) {
  const p = ctx.getImageData(0, 0, l, h).data, k = l * h, f = new Float32Array(3 * k);
  for (let i = 0, j = 0; i < k; i++, j += 4) { f[i] = (p[j + 2] / 255 - moy[0]) / ect[0]; f[k + i] = (p[j + 1] / 255 - moy[1]) / ect[1]; f[2 * k + i] = (p[j] / 255 - moy[2]) / ect[2]; }
  return new ort.Tensor('float32', f, [1, 3, h, l]);
}
async function lisBande(image, c, sens) {
  const e = 48 / c.h, l = Math.max(48, Math.min(1280, Math.ceil(c.l * e)));
  bande.width = l; bx.imageSmoothingQuality = 'high';
  bx.setTransform(l / c.l, 0, 0, e, l / 2, 24); bx.rotate(-sens); bx.translate(-c.x, -c.y); bx.drawImage(image, 0, 0);
  const o = (await lisTexte.run({ [lisTexte.inputNames[0]]: normal(bx, l, 48, [.5, .5, .5], [.5, .5, .5]) }))[lisTexte.outputNames[0]];
  return { ...dechiffre(o.data, o.dims[1], o.dims[2], abc), sens };
}
/** Lit tout le texte de l'image. zone (0 à 1) : seulement cet objet. Rend { lignes, cadres, flous, coupe }. */
export async function lire(image, zone = null) {
  const z = zone ? { x: Math.max(0, zone.g * image.width), y: Math.max(0, zone.h * image.height), d: Math.min(1, zone.d) * image.width, b: Math.min(1, zone.b) * image.height } : { x: 0, y: 0, d: image.width, b: image.height };
  const W = z.d - z.x, H = z.b - z.y, e = Math.min(2, 960 / Math.max(W, H)), l = Math.max(32, Math.round(W * e / 32) * 32), h = Math.max(32, Math.round(H * e / 32) * 32);
  plan.width = l; plan.height = h; px.imageSmoothingQuality = 'high'; px.drawImage(image, z.x, z.y, W, H, 0, 0, l, h);
  const s = (await trouveTexte.run({ [trouveTexte.inputNames[0]]: normal(px, l, h, [.485, .456, .406], [.229, .224, .225]) }))[trouveTexte.outputNames[0]];
  const kx = W / l, ky = H / h, cadres = cadresTexte(s.data, l, h).map(c => ({ ...c, x: z.x + c.x * kx, y: z.y + c.y * ky, l: c.l * kx, h: c.h * ky }))
    .sort((a, b) => b.l * b.h - a.l * a.h).slice(0, 24);
  const lus = []; let envers = 0;
  for (const c of cadres) {
    // Texte couché : deux sens possibles. À l'envers : on réessaie si la lecture est mauvaise.
    let m = await lisBande(image, c, c.a + envers);
    if (m.sur < 0.85 || (Math.abs(c.a) > 1.2 && !lus.length)) { const n = await lisBande(image, c, c.a + (envers ? 0 : Math.PI)); if (n.sur * Math.min(6, n.texte.length) > m.sur * Math.min(6, m.texte.length)) { m = n; if (n.sur > 0.85 && n.texte.length > 3) envers = envers ? 0 : Math.PI; } }
    lus.push({ ...c, ...m });
  }
  const bord = c => { const dx = (Math.abs(Math.cos(c.a)) * c.l + Math.abs(Math.sin(c.a)) * c.h) / 2, dy = (Math.abs(Math.sin(c.a)) * c.l + Math.abs(Math.cos(c.a)) * c.h) / 2; return c.x - dx < 6 ? 'gauche' : c.x + dx > image.width - 6 ? 'droite' : c.y - dy < 6 ? 'haut' : c.y + dy > image.height - 6 ? 'bas' : null; };
  return { lignes: enLignes(lus), cadres: lus, flous: lus.length > 0 && lus.filter(m => m.sur < 0.7).length > lus.length / 2, coupe: cadres.map(bord).find(Boolean) || null };
}
