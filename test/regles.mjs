import assert from 'node:assert/strict';
import { SuiviVisages, directionHoraire, heure, angle, cote, qui, attribue, cosinus, normalise, SuiviNoms, Enrolement, Annonceur, propre, alignement } from '../regles.js';
assert.deepEqual([0, 14, 16, 30, 44, -14, -16, -30, 90, -90, 180, -180, 60].map(heure), [12, 12, 11, 11, 11, 12, 1, 1, 9, 3, 6, 6, 10]);
assert.deepEqual([0, 25, -25].map(cote), ['à midi', 'à 11 heures', 'à 1 heure']);
directionHoraire(false);
let g = 7; const al = () => { g = (g * 16807) % 2147483647; return g / 2147483647; }, gau = () => Math.sqrt(-2 * Math.log(al())) * Math.cos(6.283185 * al());
const vec = () => normalise(Array.from({ length: 128 }, gau)), pres = (v, b) => normalise(Array.from(v, x => x + b * gau()));
assert.ok(Math.abs(angle(0, 60) - 30) < .01 && Math.abs(angle(1, 60) + 30) < .01);
assert.deepEqual([20, 0, -20].map(cote), ['à gauche', 'devant', 'à droite']);
const a = vec(), b = vec(), gens = [{ nom: 'A', empreintes: Array.from({ length: 8 }, () => pres(a, .05)) }, { nom: 'B', empreintes: Array.from({ length: 8 }, () => pres(b, .05)) }];
assert.equal(qui(gens, pres(a, .05)).nom, 'A'); for (let i = 0; i < 500; i++) assert.equal(qui(gens, vec()), null);
assert.equal(qui([{ nom: 'A', empreintes: [a] }, { nom: 'Jumeau', empreintes: [pres(a, .005)] }], a), null); assert.equal(qui([], a), null);
assert.deepEqual(attribue(gens, [pres(a, .06), a, null, b]).filter(Boolean).sort(), ['A', 'B']);
const e = new Enrolement('A', 0);
e.ajoute(0, 2, a, .4); e.ajoute(600, 1, a, .1); e.ajoute(1200, 0, null, 0); assert.equal(e.empreintes.length, 0);
e.ajoute(2000, 1, a, .4); e.ajoute(2100, 1, a, .4); e.ajoute(3000, 1, b, .4); assert.equal(e.empreintes.length, 1);
for (let i = 1; i < 8; i++) e.ajoute(3000 + 600 * i, 1, pres(a, .03), .4); assert.ok(e.fini && e.depasse(61000));
const s = new SuiviNoms(); s.maj(['A']); s.maj(['A']); assert.ok(!s.sur('A')); s.maj(['A']); assert.ok(s.sur('A')); s.maj([]); assert.ok(!s.sur('A'));
const o = (etiquette, score, ang, h) => ({ etiquette, score, angle: ang, visage: false, boite: { g: 0, h: 0, d: .5, b: h } });
let n = new Annonceur(); const sc = [o('person', .9, 0, .9), o('car', .8, 30, .3), o('zebra', .9, 0, 1)], dit = t => n.choisir(t, sc)?.texte ?? null;
assert.deepEqual([0, 250, 500, 1000, 2100, 4000, 8600].map(dit), [null, null, 'voiture à gauche', null, 'personne devant', null, 'voiture à gauche']);
n = new Annonceur(); const m = sur => [o('person', .9, 20, 1), { visage: true, etiquette: 'face', nom: 'Marie', nomSur: sur, angle: 20, score: .9, boite: { g: .2, h: .1, d: .3, b: .3 } }];
assert.equal(n.choisir(0, m(false)), null); assert.equal(n.choisir(300, m(true)).texte, 'Je crois que c\'est Marie, à gauche'); assert.equal(n.choisir(9000, m(true)), null); assert.ok(n.choisir(31000, m(true)));
assert.equal(propre('  Anne\t Marie\n'), 'Anne Marie');
const [A, B, C, D, E, F] = alignement([[38.2946, 51.6963], [73.5318, 51.5014], [56.0252, 71.7366], [41.5493, 92.3655], [70.7299, 92.2041]].map(([x, y]) => [-2 * y + 300, 2 * x + 50]));   // tourné d'un quart, deux fois plus grand
const [x, y] = [-2 * 60 + 300, 2 * 40 + 50]; assert.ok(Math.abs(A * x + C * y + E - 40) < .01 && Math.abs(B * x + D * y + F - 60) < .01);
const sv = new SuiviVisages(), bo = x => ({ g: x, h: .1, d: x + .2, b: .4 }), w = (x, e, neuve) => ({ boite: bo(x), empreinte: e, neuve });
for (let i = 0; i < 3; i++) { assert.equal(sv.connue(i * 100, bo(.1)), null); sv.maj(i * 100, [w(.1, a, true)]); }
assert.equal(sv.connue(300, bo(.12)), a); assert.equal(sv.connue(300, bo(.5)), null); assert.equal(sv.connue(1000, bo(.1)), null);      // bougé, ou perdu de vue
for (let i = 3; i < 30; i++) sv.maj(i * 100, [w(.1, a, false)]); assert.equal(sv.connue(2950, bo(.1)), null);                             // revérifié toutes les 2 s
assert.ok(cosinus(a, a) > .999); console.log('règles : tout passe');
