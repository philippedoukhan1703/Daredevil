// Comprend une demande dite ou écrite : « cherche une chaise », « où est Marie », « seulement les visages », « tout ».
// Règles pures, sans micro ni écran : testées sur PC.
import { FR, importance, cote } from './regles.js';
import { suite, nombrePas } from './distance.js';

export const plat = t => ' ' + t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, ' ').trim() + ' ';

const VEHICULES = Object.keys(FR).filter(e => importance(e) === 4);
// Mots en plus des noms français de chaque objet (pluriels compris)
const MOTS = {
  'voitures? autos? automobiles?': ['car'], 'vehicules?': VEHICULES, 'bus autobus autocars?': ['bus'], 'camions? camionnettes?': ['truck'], 'motos? scooters?': ['motorcycle'],
  'velos? bicyclettes? cyclistes?': ['bicycle'], 'trains? trams? tramways?': ['train'], 'personnes? gens quelqu un|qqn hommes? femmes? enfants? monde|pietons?': ['person'],
  'chiens?': ['dog'], 'chats?': ['cat'], 'animal animaux': ['dog', 'cat'], 'feux? feux? tricolores?': ['traffic light'], 'panneaux? stop': ['stop sign'], 'bancs?': ['bench'],
  'chaises? fauteuils?': ['chair', 'couch'], 'canapes? sofas?': ['couch'], 'm asseoir|sieges? asseoir places? assises?': ['chair', 'couch', 'bench'], 'tables?': ['dining table'], 'lits?': ['bed'],
  'toilettes? wc': ['toilet'], 'plantes?': ['potted plant'], 'lavabos? eviers?': ['sink'], 'refrigerateurs? frigos?': ['refrigerator'], 'ecrans? teles? televisions? televiseurs?': ['tv'],
  'ordinateurs? ordis?': ['laptop'], 'sacs? sac a dos': ['backpack'], 'valises?': ['suitcase'], 'parapluies?': ['umbrella'], 'bouteilles?': ['bottle'], 'tasses? mugs?': ['cup'], 'telephones? portables?': ['cell phone'],
  'bornes?': ['fire hydrant'],
};
const LEXIQUE = Object.entries(MOTS).flatMap(([k, e]) => k.split(/[ |]/).filter(m => !['quelqu', 'un', 'm', 'a', 'dos', 'sac', 'stop', 'tricolores?', 'assises?', 'places?'].includes(m)).map(m => [new RegExp(` ${m} `, 'g'), e]));
LEXIQUE.push([/ quelqu un /g, ['person']], [/ sac a dos /g, ['backpack']], [/ places? assises? /g, ['chair', 'couch', 'bench']]);
// Ce que le modèle ne connaît pas : le dire vaut mieux que chercher en vain.
const IMPOSSIBLE = [[/ portes? /, 'une porte'], [/ escaliers? | marches? /, 'un escalier'], [/ passages? pietons? /, 'un passage piéton'], [/ trottoirs? /, 'un trottoir'], [/ poteaux? /, 'un poteau'], [/ poubelles? /, 'une poubelle'],
  [/ cles? | clefs? /, 'des clés'], [/ lunettes /, 'des lunettes'], [/ cannes? /, 'une canne'], [/ fenetres? /, 'une fenêtre'], [/ trous? /, 'un trou'], [/ ascenseurs? /, 'un ascenseur'], [/ murs? /, 'un mur'], [/ arbres? /, 'un arbre']];

function trouve(t, noms) {
  const e = new Set(), n = new Set(); let visages = false, reste = t.replace(/ /g, '  ');
  for (const nom of noms) { const m = plat(nom).trim().replace(/ /g, '  '); if (reste.includes(` ${m} `)) { n.add(nom); reste = reste.replaceAll(` ${m} `, '  '); } }
  if (/ proches | famille /.test(reste)) noms.forEach(x => n.add(x));
  if (/ visages? | tetes? /.test(reste)) visages = true;
  reste = reste.replace(/ +/g, ' ').replace(/ /g, '  ');
  for (const [r, x] of LEXIQUE) { const q = new RegExp(r.source.slice(1, -1).replace(/ /g, ' +'), 'g'); if (new RegExp(`(^| )(${q.source})( |$)`).test(reste)) x.forEach(k => e.add(k)); }
  return { etiquettes: e, noms: n, visages, vide: !e.size && !n.size && !visages };
}

const NON = / (arrete|arreter|eteins|eteindre|coupe|couper|ferme|fermer|desactive|enleve|sans|stoppe|stop) /, OUI = / (demarre|demarrer|allume|allumer|lance|ouvre|ouvrir|active|activer|remets|mets|met) /;
/** Les boutons de la page, à la voix. Rend { type: 'action', faire, ... } ou null. */
function commande(texte, t, noms) {
  const a = (faire, plus) => ({ type: 'action', faire, ...plus });
  if (/^ (oui|ok|d accord|confirme|je confirme|vas y)( .*)?$/.test(t)) return a('oui');
  if (/^ (non|annule|annuler)( .*)?$/.test(t)) return a('non');
  if (/ (repete|redis|repeter) /.test(t)) return a('repete');
  if (/ (aide|aide moi|que puis je dire|quelles commandes) /.test(t)) return a('aide');
  if (/ (camera|video) /.test(t)) { if (NON.test(t)) return a('camera', { v: false }); if (OUI.test(t)) return a('camera', { v: true }); }
  if (/ (objectif|grand angle) /.test(t)) return a('objectif');
  // Le prénom est repris du texte d'origine, avec ses accents
  const e = /(?:^|\s)(?:enregistre|enregistrer|ajoute|ajouter)(?:\s+|[.?!]*$)(?:le visage de\s+|le proche\s+|un proche\s*|mon proche\s+)?(.*)$/i.exec(texte.trim());
  if (e) { const nom = e[1].replace(/[.?!,]+$/, '').replace(/^(?:un|une|le|la|mon|ma)\s+(?:visage|personne|proche)$/i, '').trim(); return a('enregistre', { nom: nom && nom[0].toUpperCase() + nom.slice(1) }); }
  if (/ (efface|effacer|supprime|supprimer) /.test(t)) { const nom = noms.find(n => t.includes(plat(n))); return a('efface', { nom: nom || '' }); }
  if (/ (reglages?|regler|parametres?) /.test(t)) return a('onglet', { v: 2 });
  if (/ (ouvre|va|onglet|page) .*proches /.test(t)) return a('onglet', { v: 1 });
  if (/ (accueil|retour|reviens) /.test(t)) return a('onglet', { v: 0 });
  const b = / (active|activer|desactive|desactiver) .*(objets?|visages?) /.exec(t);
  if (b) return a('bouton', { cle: b[2].startsWith('o') ? 'objets' : 'visages', v: b[1].startsWith('a') });
  if (/ (etalonne|etalonner|calibre|calibrer) /.test(t)) return a('etalonne');
  if (/ distances? /.test(t) || / en (pas|metres?) /.test(t)) return a('distance', { v: / metres? /.test(t) ? 'metres' : NON.test(t) ? 'non' : 'pas' });
  if (/ (en heures?|horaires?|horloge) /.test(t)) return a('direction', { v: true });
  if (/ gauche .*droite /.test(t)) return a('direction', { v: false });
  if (/ (bips?|sons?) /.test(t) && (NON.test(t) || OUI.test(t))) return a('bips', { v: !NON.test(t) });
  if (/ (teste|tester|essaie) /.test(t)) return a('essai');
  return null;
}

/** Rend { type, ... } : cherche, sans, tout, lire, quoi, stop, impossible ou inconnu. noms = proches enregistrés. */
export function comprendre(texte, noms = []) {
  const t = plat(texte);
  const c0 = commande(texte, t, noms);
  if (c0) return c0;
  if (/ (lis|lire|lit|lecture|ecrit|ecrite|etiquette|quelle marque) /.test(t)) {
    if (/ (arrete|arreter|stop|fini|termine) /.test(t)) return { type: 'finLire' };
    // « lis la bouteille » : on vise cet objet, s'il est reconnu
    return { type: 'lire', ...trouve(t, []) };
  }
  if (/ (qui est|qui c est|c est qui|qui sont|qui y a t il|il y a qui|y a qui|qui vois tu|tu vois qui|est ce qui|qui est ce|combien de personnes?|reconnais tu quelqu un) /.test(t)) return { type: 'qui' };
  const non = / (sans|ignore|ignorer|sauf|oublie|ne (dis|annonce|nomme) plus|pas) /.exec(t);
  if (non) {
    const c = trouve(' ' + t.slice(non.index + non[0].length), noms);
    if (!c.vide) return { type: 'sans', ...c, refuse: [...c.etiquettes].some(x => importance(x) === 4) };
  }
  if (/ (qu est ce que|qu est ce qu|que vois tu|tu vois quoi|decris|qu y a t il|il y a quoi) /.test(t) && trouve(t, noms).vide) return { type: 'quoi' };
  // « piétons » veut dire des personnes, sauf dans « passage piéton »
  for (const [r, nom] of IMPOSSIBLE) if (r.test(t)) return { type: 'impossible', nom };
  const c = trouve(t, noms);
  if (!c.vide) return { type: 'cherche', ...c };
  if (/ (tout|tous|toutes|normal|filtres?|fin de la recherche|arrete de chercher|annule) /.test(t)) return { type: 'tout' };
  if (/ (stop|arrete|silence|tais toi) /.test(t)) return { type: 'stop' };
  return { type: 'inconnu' };
}

export const enMots = c => {
  const m = [...c.noms], e = c.etiquettes;
  if (VEHICULES.every(v => e.has(v))) m.push('véhicules', ...[...e].filter(x => !VEHICULES.includes(x)).map(x => FR[x])); else m.push(...[...e].map(x => FR[x]));
  if (c.visages) m.push('visages');
  return m.length > 1 ? m.slice(0, -1).join(', ') + ' ou ' + m.at(-1) : m[0];
};

/** Réponse à « qui est là ? » : proches d'abord, puis inconnus, puis personnes sans visage visible. */
export function quiEstLa(vus) {
  const m = vus.filter(v => v.visage && v.nom && v.nomSur).map(v => `je crois que c'est ${v.nom}, ${cote(v.angle)}${suite(v.metres)}`);
  const dedans = (p, v) => { const x = (v.boite.g + v.boite.d) / 2, y = (v.boite.h + v.boite.b) / 2; return x >= p.boite.g && x <= p.boite.d && y >= p.boite.h && y <= p.boite.b; };
  const visages = vus.filter(v => v.visage), inconnus = visages.filter(v => !(v.nom && v.nomSur)), sans = vus.filter(p => !p.visage && p.etiquette === 'person' && !visages.some(v => dedans(p, v)));
  const compte = (l, un, des) => { if (l.length) m.push(`${l.length === 1 ? un : l.length + ' ' + des}, ${[...new Set(l.map(v => cote(v.angle)))].join(' et ')}${l.length === 1 ? suite(l[0].metres) : ''}`); };
  compte(inconnus, 'une personne que je ne connais pas', 'personnes que je ne connais pas'); compte(sans, 'une personne dont je ne vois pas le visage', 'personnes dont je ne vois pas le visage');
  const r = m.join('. Et ');
  return r ? r[0].toUpperCase() + r.slice(1) : 'Je ne vois aucun visage. Quelqu\'un peut être là, de dos';
}

/** L'objet correspond-il à la demande ? Les véhicules passent toujours : un filtre ne doit pas cacher un danger. */
export const vise = (f, o) => o.visage ? (f.visages || (!!o.nom && f.noms.has(o.nom))) : f.etiquettes.has(o.etiquette);
export function filtre(f, tout) {
  if (!f) return tout;
  if (f.type === 'sans') return tout.filter(o => (!o.visage && importance(o.etiquette) === 4) || !vise(f, o));
  return tout.filter(o => (!o.visage && importance(o.etiquette) === 4) || vise(f, o));
}

/** Annonces pendant une recherche : trouvé, changement de côté, perdu, rappel. */
export class Recherche {
  constructor(f, t) { this.f = f; this.vues = 0; this.dit = -1e9; this.vu = -1e9; this.coteDit = ''; this.angleDit = 0; this.pasDits = 0; this.la = false; this.rappel = t; }
  /** Rend { texte?, cible? } ; cible sert au bip de direction. */
  suit(t, tout) {
    const c = tout.filter(o => vise(this.f, o) && (!o.visage || !this.f.noms.size || !o.nom || o.nomSur || this.f.visages))
      .sort((a, b) => (b.boite.b - b.boite.h) * (b.boite.d - b.boite.g) - (a.boite.b - a.boite.h) * (a.boite.d - a.boite.g))[0];
    if (!c) {
      this.vues = 0;
      if (this.la && t - this.vu > 4000) { this.la = false; this.coteDit = ''; this.rappel = t; return { texte: 'Je ne vois plus : ' + enMots(this.f) }; }
      if (!this.la && t - this.rappel > 15000) { this.rappel = t; return { texte: 'Je cherche toujours : ' + enMots(this.f) + '. Tourne lentement.' }; }
      return {};
    }
    this.vues++; this.vu = t;
    if (this.vues < 2) return {};
    const n = c.metres ? nombrePas(c.metres) : 0, approche = n && this.pasDits && Math.abs(n - this.pasDits) >= 2;      // on redit la distance quand elle change
    const ou = cote(c.angle), attend = approche ? 2500 : ou !== this.coteDit && Math.abs(c.angle - this.angleDit) > 6 ? 1200 : 8000;   // pas d'hésitation entre deux heures voisines
    if (this.la && t - this.dit < attend) return { cible: c };
    this.la = true; this.dit = t; this.coteDit = ou; this.angleDit = c.angle; this.pasDits = n;
    return { cible: c, texte: `${c.visage ? (c.nom && c.nomSur ? 'Je crois que c\'est ' + c.nom + ',' : 'visage') : FR[c.etiquette]} ${ou}${suite(c.metres)}` };
  }
}
