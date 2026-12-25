import assert from 'node:assert/strict';
import { distance, Metreur, enPas, reglerDistance, cadenceBip } from '../distance.js';
import { Annonceur } from '../regles.js';
import { comprendre, Recherche, quiEstLa } from '../demande.js';
const C = 54, RA = 4 / 3, f = .5 / Math.tan(27 * Math.PI / 180);
// Objet de hauteur H à d mètres, tel que la caméra le verrait
const o = (etiquette, H, d, l = .15, visage = false) => { const h = H * f / d / RA; return { etiquette, visage, score: .9, angle: 0, boite: { g: .4, d: .4 + l, h: .5 - h / 2, b: .5 + h / 2 } }; };
const pres = (a, b) => assert.ok(Math.abs(a - b) < .01, `${a} au lieu de ${b}`);
for (const d of [2, 4, 8]) { pres(distance(o('chair', .9, d), C, RA), d); pres(distance(o('person', 1.68, d, .1), C, RA), d); pres(distance(o('face', .185, d, .05, true), C, RA), d); }
assert.equal(distance(o('car', 1.5, 5), C, RA), null); assert.equal(distance(o('traffic light', .9, 5), C, RA), null); assert.equal(distance(o('person', 1.68, 1), C, RA), null); assert.equal(distance(o('person', 1.68, 6, .4), C, RA), null);
const c = o('chair', .9, 4); c.boite.g = 0; assert.equal(distance(c, C, RA), null);
const m = new Metreur(); let x; for (const [i, d] of [4, 4.1, 9, 3.9, 4].entries()) { x = o('chair', .9, d === 9 ? 4.6 : d); m.mesure(i * 100, [x], C, RA); if (i < 2) assert.equal(x.metres, null); } pres(x.metres, 4);   // une mesure folle ne compte pas
const m2 = new Metreur(); let p, v; for (let i = 0; i < 4; i++) { p = o('person', 1.68, 6, .2); v = o('face', .185, 3, .05, true); v.boite.g = .47; v.boite.d = .52; m2.mesure(i * 100, [p, v], C, RA); } pres(p.metres, v.metres);
assert.deepEqual([null, .5, 1.3, 2.6, 5, 9, 20].map(enPas), ['', 'tout près', 'environ 2 pas', 'environ 4 pas', 'environ 8 pas', 'environ 15 pas', 'loin']);
reglerDistance('metres', .65); assert.deepEqual([1.1, 1.5, 3.2].map(enPas), ['environ 1 mètre', 'environ 1 mètre et demi', 'environ 3 mètres']); reglerDistance('non', .65); assert.equal(enPas(3), ''); reglerDistance('pas', .65);
assert.ok(cadenceBip(.5) < cadenceBip(2) && cadenceBip(2) < cadenceBip(5));
const ch = d => [{ ...o('chair', .9, d), metres: d }], r = new Recherche(comprendre('cherche une chaise'), 0); r.suit(0, ch(5)); assert.equal(r.suit(100, ch(5)).texte, 'chaise à midi, environ 8 pas');
assert.equal(r.suit(1500, ch(3.4)).texte, undefined); assert.equal(r.suit(2700, ch(3.2)).texte, 'chaise à midi, environ 5 pas'); assert.equal(r.suit(5400, ch(3)).texte, undefined);
const a = new Annonceur(); a.choisir(0, ch(2.6)); a.choisir(100, ch(2.6)); assert.equal(a.choisir(200, ch(2.6)).texte, 'chaise à midi, environ 4 pas');
assert.equal(quiEstLa([{ visage: true, nom: 'Marie', nomSur: true, angle: 30, metres: 2, boite: v.boite }]), 'Je crois que c\'est Marie, à 11 heures, environ 3 pas');
console.log('distance : tout passe');
