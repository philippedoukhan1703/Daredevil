// Distance estimée d'après la taille habituelle des objets. Une aide pour TROUVER, jamais pour éviter un obstacle.
// Règles pures : testées sur PC.
import { recouvre } from './regles.js';

// Hauteur habituelle en mètres. Absents exprès : véhicules et feux (cela pousserait à traverser), et tout ce dont la taille varie trop.
const HAUTEUR = { person: 1.68, chair: 0.9, couch: 0.85, bench: 0.85, toilet: 0.75, refrigerator: 1.7, 'fire hydrant': 0.8, 'stop sign': 0.8, suitcase: 0.65, backpack: 0.48, bottle: 0.27, cup: 0.1, 'cell phone': 0.15 };
const VISAGE = 0.185;

/** Distance en mètres, ou null si on ne peut pas savoir. champ : largeur vue en degrés ; ratio : hauteur / largeur de l'image. */
export function distance(o, champ, ratio) {
  const b = o.boite, h = (b.b - b.h) * ratio, l = b.d - b.g, focale = 0.5 / Math.tan(champ * Math.PI / 360);
  if (h <= 0 || b.h < 0.012 || b.b > 0.988) return null;                       // coupé en haut ou en bas : trompeur
  if (o.visage) return VISAGE * focale / h;
  if (!(o.etiquette in HAUTEUR) || b.g < 0.012 || b.d > 0.988) return null;
  if (o.etiquette === 'person' && l / h > 0.6) return null;                     // assis, penché ou à moitié caché
  if (/cell phone|bottle/.test(o.etiquette) && l > h) return null;              // couché
  return HAUTEUR[o.etiquette] * focale / h;
}

/** Ajoute o.metres à chaque objet : médiane des 5 dernières mesures du même objet. Une personne prend la distance de son visage. */
export class Metreur {
  #l = [];
  mesure(t, vus, champ, ratio, facteur = 1) {
    const neuf = [];
    for (const o of vus) {
      const p = this.#l.filter(x => x.cle === o.etiquette && t - x.t < 1200).sort((a, b) => recouvre(b.boite, o.boite) - recouvre(a.boite, o.boite))[0];
      const h = p && recouvre(p.boite, o.boite) > 0.3 ? p.h : [], d = distance(o, champ, ratio);
      const s = (d ? [...h, d * facteur] : h.slice(1)).slice(-5);
      neuf.push({ cle: o.etiquette, boite: o.boite, t, h: s });
      o.metres = d && s.length >= 3 ? [...s].sort((a, b) => a - b)[s.length >> 1] : null;
    }
    this.#l = neuf;
    for (const o of vus) if (!o.visage && o.etiquette === 'person') {
      const v = vus.find(v => v.visage && v.metres && (v.boite.g + v.boite.d) / 2 > o.boite.g && (v.boite.g + v.boite.d) / 2 < o.boite.d && v.boite.h >= o.boite.h - .05 && v.boite.b < o.boite.b);
      if (v) o.metres = v.metres;
    }
  }
}

let unite = 'pas', pas = 0.65;
/** u : 'pas', 'metres' ou 'non'. p : longueur d'un pas en mètres. */
export const reglerDistance = (u, p) => { unite = u; pas = p; };
export const nombrePas = m => Math.max(1, Math.round(m / pas));
/** « environ 4 pas », ou chaîne vide si inconnue. */
export function enPas(m) {
  if (!m || unite === 'non') return '';
  if (m < 0.8) return 'tout près';
  if (m > 12) return 'loin';
  if (unite === 'metres') return m < 1.25 ? 'environ 1 mètre' : m < 1.75 ? 'environ 1 mètre et demi' : `environ ${Math.round(m)} mètres`;
  const n = nombrePas(m);
  return `environ ${n > 10 ? Math.round(n / 5) * 5 : n} pas`;
}
export const suite = m => { const d = enPas(m); return d ? ', ' + d : ''; };
/** Bip de recherche, en ms : plus on est près, plus il est rapide. */
export const cadenceBip = m => m ? Math.round(Math.min(900, Math.max(160, 100 + m * 130))) : 700;
