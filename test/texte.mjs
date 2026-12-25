import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cadresTexte, alphabet, dechiffre, enLignes, Lecture, parleDeDose } from '../texte.js';
const L = 200, H = 120, p = new Float32Array(L * H), a = .3;
for (let y = 0; y < H; y++) for (let x = 0; x < L; x++) { const u = (x - 100) * Math.cos(a) + (y - 60) * Math.sin(a), v = (y - 60) * Math.cos(a) - (x - 100) * Math.sin(a); if (Math.abs(u) < 60 && Math.abs(v) < 6) p[y * L + x] = .9; }
const [r] = cadresTexte(p, L, H); assert.ok(Math.abs(r.a - a) < .04 && Math.abs(r.x - 100) < 1.5 && Math.abs(r.y - 60) < 1.5 && r.l > 125 && r.h > 20 && r.h < 34, JSON.stringify(r)); assert.equal(cadresTexte(new Float32Array(L * H), L, H).length, 0);
const abc = alphabet(readFileSync(new URL('../modeles/texte_lettres.txt', import.meta.url), 'utf8')); assert.equal(abc.l.length, 6906); for (const c of 'aZéèêëàâîïôùûüçœÉÈÀÇŒ€°9%«') assert.ok(abc.permis.some(i => abc.l[i] === c), c); assert.ok(!abc.permis.some(i => /\p{Script=Han}/u.test(abc.l[i])));
const mot = ['L', 'L', '', 'a', 'i', '', 'i', 't'], s = new Float32Array(mot.length * 6906); mot.forEach((c, i) => s[i * 6906 + abc.l.indexOf(c)] = .9); assert.equal(dechiffre(s, mot.length, 6906, abc).texte, 'Laiit');
const m = (texte, x, y, h = 20, sur = .95, sens = 0) => ({ texte, x, y, h, l: 100, sur, sens });
assert.deepEqual(enLignes([m('fin', 300, 100), m('bonjour', 100, 104), m('haut', 100, 20), m('??', 5, 5), m('flou', 100, 60, 20, .4)]).map(l => l.texte), ['haut', 'bonjour fin']);
assert.deepEqual(enLignes([m('deux', 500, 50, 20, .95, Math.PI), m('un', 500, 90, 20, .95, Math.PI)]).map(l => l.texte), ['un', 'deux']);        // à l'envers
const k = new Lecture(), l = (...t) => t.map(x => ({ texte: x, h: 20 })), d = (...t) => k.ajoute(l(...t)).map(x => x.texte);
assert.deepEqual(d('Lait demi-écrémé'), []); assert.deepEqual(d('Lait demi-écréme', '1 litre'), ['Lait demi-écréme']); assert.deepEqual(d('Lait demi écrémé', '1 litre'), ['1 litre']); assert.deepEqual(d('Lait demi-écrémé', '1 litre'), []); assert.ok(!k.rien);
const g = new Lecture(), q = [{ texte: 'petit mot', h: 10 }, { texte: 'MARQUE', h: 40 }, { texte: 'autre chose', h: 11 }]; g.ajoute(q); assert.equal(g.ajoute(q)[0].texte, 'MARQUE');
assert.ok(parleDeDose('Doliprane 500 mg') && parleDeDose('2 comprimés') && !parleDeDose('Rosé 2024')); console.log('texte : tout passe');
