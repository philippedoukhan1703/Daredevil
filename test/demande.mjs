import assert from 'node:assert/strict';
import { quiEstLa, comprendre, enMots, filtre, Recherche } from '../demande.js';
import { directionHoraire } from '../regles.js';
const N = ['Marie', 'Jean Paul', 'Zoé'], c = t => comprendre(t, N), e = t => [...(c(t).etiquettes || [])].sort().join(), n = t => [...(c(t).noms || [])].join();
for (const [t, r] of [['Cherche une chaise', 'chair,couch'], ['où est la voiture ?', 'car'], ['trouve les toilettes', 'toilet'], ['Seulement les personnes', 'person'], ['est-ce qu\'il y a quelqu\'un', 'person'],
  ['je veux m\'asseoir', 'bench,chair,couch'], ['cherche le feu', 'traffic light'], ['un sac à dos et une bouteille', 'backpack,bottle'], ['trouve une place assise', 'bench,chair,couch'], ['montre le canapé', 'couch'], ['Cherche le frigo', 'refrigerator'], ['les piétons', 'person'], ['mon téléphone', 'cell phone']]) { assert.equal(c(t).type, 'cherche', t); assert.equal(e(t), r, t); }
assert.equal(e('uniquement les véhicules').split(',').length, 6);
assert.equal(n('Où est Marie ?'), 'Marie'); assert.equal(n('cherche jean-paul et zoe'), 'Jean Paul,Zoé'); assert.equal(n('mes proches').split(',').length, 3); assert.ok(c('juste les visages').visages);
assert.equal(e('Marie sur une chaise'), 'chair,couch');
for (const [t, r] of [['tout', 'tout'], ['annonce tout', 'tout'], ['arrête de chercher', 'tout'], ['enlève le filtre', 'tout'], ['lis le texte', 'lire'], ['que vois-tu', 'quoi'], ['qu\'est-ce qu\'il y a devant', 'quoi'], ['stop', 'stop'], ['cherche la porte', 'impossible'], ['où est le passage piéton', 'impossible'], ['cherche un éléphant', 'inconnu'], ['', 'inconnu'], ['cherche Paul', 'inconnu']]) assert.equal(c(t).type, r, t);
assert.equal(c('sans les chaises').type, 'sans'); assert.ok(!c('sans les chaises').refuse); assert.ok(c('ignore les voitures').refuse);
assert.equal(enMots(c('cherche Marie ou un banc')), 'Marie ou banc'); assert.equal(enMots(c('les véhicules')), 'véhicules');
const o = (etiquette, angle = 0) => ({ etiquette, angle, score: .8, visage: false, boite: { g: .4, h: .4, d: .6, b: .6 } }), v = (nom, sur = true) => ({ visage: true, etiquette: 'face', nom, nomSur: sur, angle: 0, boite: { g: 0, h: 0, d: .1, b: .1 } });
const scene = [o('chair'), o('car'), o('person'), v('Marie'), v(null)], noms = l => l.map(x => x.nom || x.etiquette).join();
assert.equal(noms(filtre(c('chaise'), scene)), 'chair,car'); assert.equal(noms(filtre(c('Marie'), scene)), 'car,Marie'); assert.equal(noms(filtre(c('visages'), scene)), 'car,Marie,face');
assert.equal(noms(filtre(c('sans les chaises'), scene)), 'car,person,Marie,face'); assert.equal(noms(filtre(c('ignore les voitures'), scene)), noms(scene)); assert.equal(filtre(null, scene), scene);
const h = new Recherche(c('chaise'), 0); h.suit(0, [o('chair', 20)]); assert.equal(h.suit(100, [o('chair', 20)]).texte, 'chaise à 11 heures');
assert.equal(h.suit(2000, [o('chair', 14)]).texte, undefined); assert.equal(h.suit(3000, [o('chair', 5)]).texte, 'chaise à midi'); directionHoraire(false);
const r = new Recherche(c('chaise'), 0), s = (t, l) => r.suit(t, l).texte;
assert.equal(s(100, []), undefined); assert.equal(s(200, [o('chair', 30)]), undefined); assert.equal(s(400, [o('chair', 30)]), 'chaise à gauche'); assert.equal(s(800, [o('chair', 0)]), undefined);
assert.equal(s(1700, [o('chair', 0)]), 'chaise devant'); assert.equal(s(3000, []), undefined); assert.match(s(5800, []), /ne vois plus/); assert.equal(s(9000, []), undefined); assert.match(s(21000, []), /toujours/);
const m = new Recherche(c('Marie'), 0); m.suit(0, [v('Marie', false)]); assert.equal(m.suit(100, [v('Marie', false)]).texte, undefined); m.suit(200, [v('Marie')]); assert.equal(m.suit(300, [v('Marie')]).texte, 'Je crois que c\'est Marie, devant');
for (const [t, faire, x] of [['Démarre la caméra', 'camera', true], ['allume la caméra', 'camera', true], ['Arrête la caméra', 'camera', false], ['coupe la vidéo', 'camera', false], ['change d\'objectif', 'objectif'], ['oui', 'oui'], ['Oui elle est d\'accord', 'oui'], ['non', 'non'], ['annule', 'non'],
  ['ouvre les réglages', 'onglet', 2], ['ouvre les proches', 'onglet', 1], ['retour', 'onglet', 0], ['direction en heures', 'direction', true], ['direction gauche droite', 'direction', false], ['coupe les bips', 'bips', false], ['remets les bips', 'bips', true], ['désactive les visages', 'bouton', false], ['active les objets', 'bouton', true], ['distance en pas', 'distance', 'pas'], ['en mètres', 'distance', 'metres'], ['coupe la distance', 'distance', 'non'], ['étalonne la distance', 'etalonne'], ['répète', 'repete'], ['aide', 'aide'], ['enregistre', 'enregistre'], ['efface Paul', 'efface']]) { const q = c(t); assert.equal(q.type, 'action', t); assert.equal(q.faire, faire, t); if (x !== undefined) assert.equal(q.v, x, t); }
assert.equal(c('enregistre Léa').nom, 'Léa'); assert.equal(c('Enregistre le visage de marie-claire.').nom, 'Marie-claire'); assert.equal(c('enregistre un proche').nom, ''); assert.equal(c('efface jean paul').nom, 'Jean Paul'); assert.equal(c('efface Paul').nom, '');
assert.equal(n('mes proches').split(',').length, 3); assert.equal(c('stop').type, 'stop');
for (const t of ['Qui est là ?', 'qui est devant moi', 'c\'est qui', 'il y a qui ?', 'qui vois-tu', 'combien de personnes']) assert.equal(c(t).type, 'qui', t);
const p = (g, d, a) => ({ ...o('person', a), boite: { g, d, h: 0, b: 1 } }), vi = (x, a, nom, sur) => ({ visage: true, etiquette: 'face', nom, nomSur: sur, angle: a, boite: { g: x, d: x + .05, h: .1, b: .2 } });
assert.equal(quiEstLa([]), 'Je ne vois aucun visage. Quelqu\'un peut être là, de dos'); assert.equal(quiEstLa([p(0, .5, 20), vi(.2, 20, 'Marie', true)]), 'Je crois que c\'est Marie, à gauche');
assert.equal(quiEstLa([p(0, .4, 20), vi(.2, 20, 'Marie', false), p(.6, 1, -20)]), 'Une personne que je ne connais pas, à gauche. Et une personne dont je ne vois pas le visage, à droite');
assert.equal(quiEstLa([vi(.1, 20), vi(.8, -20)]), '2 personnes que je ne connais pas, à gauche et à droite');
for (const [t, x] of [['lis', ''], ['lis la bouteille', 'bottle'], ['qu\'est-ce qui est écrit sur la tasse', 'cup'], ['lis l\'étiquette', '']]) { assert.equal(c(t).type, 'lire', t); assert.equal(e(t), x, t); }
assert.equal(c('arrête de lire').type, 'finLire');
console.log('demandes : tout passe');
