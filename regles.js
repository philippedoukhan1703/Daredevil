// Règles pures : les mêmes que l'appli Android 0.3. Aucun accès à l'écran ni à la caméra : testées sur PC.
import { suite } from './distance.js';
export const FR = {
  car: 'voiture', bus: 'bus', truck: 'camion', motorcycle: 'moto', bicycle: 'vélo', train: 'train', person: 'personne', dog: 'chien', cat: 'chat',
  'traffic light': 'feu de circulation', 'stop sign': 'panneau stop', 'fire hydrant': 'borne incendie', bench: 'banc', chair: 'chaise', couch: 'canapé',
  'dining table': 'table', bed: 'lit', toilet: 'toilettes', 'potted plant': 'plante', sink: 'lavabo', refrigerator: 'réfrigérateur', tv: 'écran', laptop: 'ordinateur',
  backpack: 'sac à dos', suitcase: 'valise', umbrella: 'parapluie', bottle: 'bouteille', cup: 'tasse', 'cell phone': 'téléphone',
};
const VEHICULES = new Set(['car', 'bus', 'truck', 'motorcycle', 'bicycle', 'train']);
export const importance = e => VEHICULES.has(e) ? 4 : e === 'person' || e === 'dog' ? 1 : 0;

const RAD = Math.PI / 180;
/** Position x dans l'image (0 à 1) -> angle en degrés, gauche +. */
export const angle = (x, champ) => Math.atan((0.5 - x) * 2 * Math.tan(champ / 2 * RAD)) / RAD;
// Direction en heures, comme sur une horloge : midi = droit devant le téléphone, 30 degrés par heure.
let horaire = true;
export const directionHoraire = v => { horaire = v; };
export const heure = a => ((Math.round(-a / 30) % 12) + 12) % 12 || 12;
const enHeures = a => { const h = heure(a); return h === 12 ? 'à midi' : h === 1 ? 'à 1 heure' : `à ${h} heures`; };
export const cote = a => horaire ? enHeures(a) : a > 12 ? 'à gauche' : a < -12 ? 'à droite' : 'devant';

// ---------------- visages ----------------
// OpenCV conseille 0,363 pour SFace. Plus sévère ici : un mauvais nom est pire que pas de nom.
export const SEUIL = 0.45, ECART = 0.06;
export const normalise = v => { let n = 0; for (const x of v) n += x * x; n = Math.sqrt(n) || 1; return Float32Array.from(v, x => x / n); };
export const cosinus = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
const note = (p, e) => { const m = p.empreintes.map(x => cosinus(x, e)).sort((a, b) => b - a).slice(0, 3); return m.reduce((a, b) => a + b, 0) / m.length; };
export function qui(personnes, e) {
  const n = personnes.filter(p => p.empreintes.length).map(p => ({ nom: p.nom, note: note(p, e) })).sort((a, b) => b.note - a.note);
  if (!n.length || n[0].note < SEUIL || (n[1] && n[0].note - n[1].note < ECART)) return null;
  return n[0];
}
/** Un nom ne va qu'à un seul visage : le plus ressemblant. */
export function attribue(personnes, empreintes) {
  const q = empreintes.map(e => e ? qui(personnes, e) : null);
  return q.map((a, i) => a && !q.some((b, j) => b && j !== i && b.nom === a.nom && (b.note > a.note || (b.note === a.note && j < i))) ? a.nom : null);
}
/** Un nom n'est sûr qu'après 3 images de suite. */
export class SuiviNoms {
  #v = new Map();
  maj(noms) { const s = new Set(noms); for (const k of this.#v.keys()) if (!s.has(k)) this.#v.delete(k); for (const n of s) this.#v.set(n, (this.#v.get(n) || 0) + 1); }
  sur(n) { return (this.#v.get(n) || 0) >= 3; }
}
/** Enregistrement d'un proche : 8 vues d'un seul et même visage. */
export class Enrolement {
  static VUES = 8;
  constructor(nom, t) { this.nom = nom; this.debut = t; this.empreintes = []; this.derniere = -1e9; this.consigne = 'Place le visage au centre'; }
  get fini() { return this.empreintes.length >= Enrolement.VUES; }
  depasse(t) { return t - this.debut > 60000; }
  ajoute(t, nb, e, largeur) {
    if (nb === 0) this.consigne = 'Je ne vois pas de visage';
    else if (nb > 1) this.consigne = 'Une seule personne à la fois';
    else if (largeur < 0.18 || !e) this.consigne = 'Approche-toi un peu';
    else if (this.empreintes.length && cosinus(this.empreintes[0], e) < 0.30) this.consigne = 'Ce visage a changé, reviens de face';
    else if (t - this.derniere >= 500) {
      this.derniere = t; this.empreintes.push(e);
      const n = this.empreintes.length;
      this.consigne = n < 3 ? 'Reste de face' : n < 6 ? 'Tourne un peu la tête' : 'Encore un peu';
    }
  }
}
export const propre = nom => nom.replace(/\s+/g, ' ').trim().slice(0, 30);

// ---------------- quoi annoncer ----------------
const contient = (b, x, y) => x >= b.g && x <= b.d && y >= b.h && y <= b.b;
/** Vu dans 3 images de suite, pas répété avant 8 s (30 s pour un proche), une phrase toutes les 1,5 s au plus. */
export class Annonceur {
  #vues = new Map(); #dit = new Map(); #derniere = -1e5;
  raz() { this.#vues.clear(); this.#dit.clear(); }
  /** Ces proches viennent d'être nommés autrement : inutile de les redire. */
  dejaDit(t, noms) { for (const n of noms) this.#dit.set('nom|' + n, t); this.#derniere = t; }
  choisir(t, tout) {
    const proches = tout.filter(o => o.visage && o.nom);
    // « Marie devant » remplace « personne devant »
    const reste = tout.filter(o => !o.visage && o.etiquette in FR && o.score >= 0.5 &&
      !(o.etiquette === 'person' && proches.some(v => contient(o.boite, (v.boite.g + v.boite.d) / 2, (v.boite.h + v.boite.b) / 2))));
    const groupes = new Map();
    for (const o of reste) { const k = o.etiquette + '|' + cote(o.angle); groupes.set(k, [...(groupes.get(k) || []), o]); }
    for (const k of this.#vues.keys()) if (!groupes.has(k)) this.#vues.delete(k);
    for (const k of groupes.keys()) this.#vues.set(k, (this.#vues.get(k) || 0) + 1);
    if (t - this.#derniere < 1500) return null;
    if (!reste.some(o => importance(o.etiquette) === 4)) {
      const v = proches.find(p => p.nomSur && t - (this.#dit.get('nom|' + p.nom) ?? -1e9) >= 30000);
      if (v) { this.#dit.set('nom|' + v.nom, t); this.#derniere = t; return { texte: `Je crois que c'est ${v.nom}, ${cote(v.angle)}${suite(v.metres)}`, angle: v.angle }; }
    }
    const poids = ([k, g]) => importance(g[0].etiquette) * 10 + Math.max(...g.map(o => o.boite.b - o.boite.h));
    const c = [...groupes].filter(([k]) => this.#vues.get(k) >= 3 && t - (this.#dit.get(k) ?? -1e9) >= 8000).sort((a, b) => poids(b) - poids(a))[0];
    if (!c) return null;
    const [k, g] = c; this.#dit.set(k, t); this.#derniere = t;
    const nom = FR[g[0].etiquette], ou = k.split('|')[1];
    return { texte: g.length === 1 ? `${nom} ${ou}${suite(g[0].metres)}` : `plusieurs, ${nom}, ${ou}`, angle: g[0].angle };
  }
}

export const recouvre = (a, b) => { const l = Math.min(a.d, b.d) - Math.max(a.g, b.g), h = Math.min(a.b, b.b) - Math.max(a.h, b.h), i = Math.max(0, l) * Math.max(0, h); return i / ((a.d - a.g) * (a.b - a.h) + (b.d - b.g) * (b.b - b.h) - i); };
/** Garde l'empreinte d'un visage qu'on suit, pour ne pas la recalculer à chaque image. */
export class SuiviVisages {
  #l = [];
  /** Rend l'empreinte gardée si le visage est au même endroit, déjà vu 3 fois, et récente. */
  connue(t, boite) { const x = this.#l.filter(v => t - v.vu < 700).sort((a, b) => recouvre(b.boite, boite) - recouvre(a.boite, boite))[0]; return x && recouvre(x.boite, boite) > 0.45 && x.n >= 3 && t - x.fait < 2000 ? x.empreinte : null; }
  maj(t, visages) {
    this.#l = visages.filter(v => v.empreinte).map(v => {
      const x = this.#l.find(p => t - p.vu < 700 && recouvre(p.boite, v.boite) > 0.45);
      return { boite: v.boite, empreinte: v.empreinte, vu: t, fait: v.neuve ? t : x?.fait ?? t, n: (x?.n || 0) + 1 };
    });
  }
}

// ---------------- géométrie des visages ----------------
// Points attendus par SFace dans une vignette de 112 x 112 : yeux, nez, coins de la bouche
const MODELE = [[38.2946, 51.6963], [73.5318, 51.5014], [56.0252, 71.7366], [41.5493, 92.3655], [70.7299, 92.2041]];
/** Rotation + échelle + déplacement (moindres carrés) qui amène les 5 points à leur place : [a, b, c, d, e, f] pour un canvas. */
export function alignement(p) {
  const n = 5; let mx = 0, my = 0, ux = 0, uy = 0;
  for (let i = 0; i < n; i++) { mx += p[i][0] / n; my += p[i][1] / n; ux += MODELE[i][0] / n; uy += MODELE[i][1] / n; }
  let c = 0, s = 0, v = 0;
  for (let i = 0; i < n; i++) {
    const x = p[i][0] - mx, y = p[i][1] - my, X = MODELE[i][0] - ux, Y = MODELE[i][1] - uy;
    c += x * X + y * Y; s += x * Y - y * X; v += x * x + y * y;
  }
  const a = c / v, b = s / v;
  return [a, b, -b, a, ux - a * mx + b * my, uy - b * mx - a * my];
}
/** Sorties de YuNet (image de L x H, multiples de 32) -> visages en pixels de cette image, les plus grands d'abord. */
export function decodeYunet(s, L = 640, H = 640, seuil = 0.8) {
  const r = [];
  for (const pas of [8, 16, 32]) {
    const c = L / pas, cls = s['cls_' + pas], obj = s['obj_' + pas], bb = s['bbox_' + pas], kp = s['kps_' + pas];
    for (let i = 0; i < c * H / pas; i++) {
      const score = Math.sqrt(Math.min(1, Math.max(0, cls[i])) * Math.min(1, Math.max(0, obj[i])));
      if (score < seuil) continue;
      const X = i % c, Y = Math.floor(i / c), cx = (X + bb[4 * i]) * pas, cy = (Y + bb[4 * i + 1]) * pas, w = Math.exp(bb[4 * i + 2]) * pas, h = Math.exp(bb[4 * i + 3]) * pas;
      r.push({ x: cx - w / 2, y: cy - h / 2, w, h, score, points: [0, 1, 2, 3, 4].map(k => [(X + kp[10 * i + 2 * k]) * pas, (Y + kp[10 * i + 2 * k + 1]) * pas]) });
    }
  }
  r.sort((a, b) => b.score - a.score);
  const garde = [];
  for (const f of r) {
    if (garde.every(g => {
      const l = Math.min(f.x + f.w, g.x + g.w) - Math.max(f.x, g.x), h = Math.min(f.y + f.h, g.y + g.h) - Math.max(f.y, g.y);
      const i = Math.max(0, l) * Math.max(0, h); return i / (f.w * f.h + g.w * g.h - i) < 0.3;
    })) garde.push(f);
  }
  return garde.sort((a, b) => b.w * b.h - a.w * a.h);
}
