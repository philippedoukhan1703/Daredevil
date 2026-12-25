// Lire un texte sur un objet : règles pures (cadres, ordre, tri du charabia). Testées sur PC.

function enveloppe(p) {
  p.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const c = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), moitie = l => { const h = []; for (const q of l) { while (h.length > 1 && c(h.at(-2), h.at(-1), q) <= 0) h.pop(); h.push(q); } h.pop(); return h; };
  return [...moitie(p), ...moitie([...p].reverse())];
}
/** Plus petit rectangle penché autour des points : { x, y, l, h, a } ; a = inclinaison en radians, l >= h. */
function rectangle(points) {
  const e = enveloppe(points); let m = null;
  for (let i = 0; i < e.length; i++) {
    const [p, q] = [e[i], e[(i + 1) % e.length]], a = Math.atan2(q[1] - p[1], q[0] - p[0]), c = Math.cos(a), s = Math.sin(a);
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (const [x, y] of e) { const u = x * c + y * s, v = y * c - x * s; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const l = u1 - u0 + 1, h = v1 - v0 + 1;
    if (!m || l * h < m.l * m.h) { const u = (u0 + u1) / 2, v = (v0 + v1) / 2; m = { x: u * c - v * s, y: u * s + v * c, l, h, a }; }
  }
  if (!m) return null;
  if (m.h > m.l) m = { ...m, l: m.h, h: m.l, a: m.a + Math.PI / 2 };
  while (m.a > Math.PI / 2) m.a -= Math.PI; while (m.a <= -Math.PI / 2) m.a += Math.PI;
  return m;
}
/** Carte de probabilité du détecteur -> cadres penchés, élargis pour contenir les lettres entières. */
export function cadresTexte(p, L, H, seuil = 0.3, sur = 0.5, marge = 1.6) {
  const vu = new Uint8Array(L * H), pile = new Int32Array(L * H), r = [];
  for (let d = 0; d < L * H; d++) {
    if (vu[d] || p[d] < seuil) continue;
    let n = 0, k = 0, somme = 0; const bords = new Map(); pile[n++] = d; vu[d] = 1;
    while (n) {
      const i = pile[--n], x = i % L, y = (i - x) / L; k++; somme += p[i];
      const b = bords.get(y); if (!b) bords.set(y, [x, x]); else { if (x < b[0]) b[0] = x; if (x > b[1]) b[1] = x; }
      for (const [j, ok] of [[i - 1, x > 0], [i + 1, x < L - 1], [i - L, y > 0], [i + L, y < H - 1]]) if (ok && !vu[j] && p[j] >= seuil) { vu[j] = 1; pile[n++] = j; }
    }
    if (k < 24 || somme / k < sur) continue;
    const pts = []; for (const [y, [a, b]] of bords) { pts.push([a, y]); if (b > a) pts.push([b, y]); }
    const q = pts.length > 2 && rectangle(pts); if (!q || q.h < 3) continue;
    const e = q.l * q.h * marge / (2 * (q.l + q.h));
    r.push({ ...q, l: q.l + 2 * e, h: q.h + 2 * e });
  }
  return r;
}

const LATIN = /^[\x20-\x7EÀ-ÖØ-öø-ÿŒœ€°«»’–…²³½¼×]$/;
/** Liste des signes du modèle et de ceux qu'on garde (français, chiffres, ponctuation). */
export function alphabet(texte) {
  const l = ['', ...texte.replace(/\r/g, '').replace(/\n$/, '').split('\n'), ' '];
  return { l, permis: l.map((c, i) => i === 0 || LATIN.test(c) ? i : -1).filter(i => i >= 0) };
}
/** Sortie du lecteur -> { texte, sur }. */
export function dechiffre(p, pas, n, abc) {
  let texte = '', somme = 0, k = 0, avant = 0;
  for (let t = 0; t < pas; t++) {
    let m = 0, v = -1; for (const i of abc.permis) { const x = p[t * n + i]; if (x > v) { v = x; m = i; } }
    if (m && m !== avant) { texte += abc.l[m]; somme += v; k++; }
    avant = m;
  }
  return { texte: texte.trim(), sur: k ? somme / k : 0 };
}

/** Morceaux lus -> lignes dans l'ordre de lecture, selon l'inclinaison de l'objet. */
export function enLignes(morceaux) {
  const bons = morceaux.filter(m => m.sur >= 0.7 && /[\p{L}\p{N}]/u.test(m.texte) && !(m.sur < 0.85 && m.texte.length < 3));
  if (!bons.length) return [];
  const poids = [...bons].sort((a, b) => b.l * b.h - a.l * a.h)[0], c = Math.cos(poids.sens), s = Math.sin(poids.sens);
  const l = bons.map(m => ({ ...m, u: m.x * c + m.y * s, v: m.y * c - m.x * s })).sort((a, b) => a.v - b.v), r = [];
  for (const m of l) { const d = r.find(g => Math.abs(g.v - m.v) < 0.5 * Math.min(g.h, m.h)); if (d) d.m.push(m); else r.push({ v: m.v, h: m.h, m: [m] }); }
  return r.map(g => ({ h: g.h, texte: g.m.sort((a, b) => a.u - b.u).map(m => m.texte).join(' ') }));
}

const simple = t => t.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
function ressemble(a, b) {
  if (!a || !b) return 0;
  if (a.length > 3 && b.length > 3 && (a.includes(b) || b.includes(a))) return Math.min(a.length, b.length) / Math.max(a.length, b.length) > 0.5 ? 1 : 0.6;
  let p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const q = [i]; for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); p = q; }
  return 1 - p[b.length] / Math.max(a.length, b.length);
}
/** Lecture d'un objet qu'on tourne : ne dit une ligne qu'une fois, et seulement si deux images sont d'accord. */
export class Lecture {
  #dites = []; #vues = [];
  /** lignes : résultat d'une image. Rend les lignes nouvelles à dire. */
  ajoute(lignes) {
    const neuves = [];
    for (const l of lignes) {
      const s = simple(l.texte); if (!s || this.#dites.some(d => ressemble(d, s) > 0.65)) continue;
      const v = this.#vues.find(x => ressemble(x.s, s) > 0.65);
      if (!v) { this.#vues.push({ s, n: 1 }); continue; }
      v.n++; this.#dites.push(s); neuves.push(l);
    }
    if (this.#vues.length > 80) this.#vues.splice(0, 40);
    // Le plus gros texte d'abord : c'est en général le nom du produit
    if (neuves.length > 2) { const g = neuves.reduce((a, b) => b.h > a.h ? b : a), h = neuves.map(x => x.h).sort((a, b) => a - b)[neuves.length >> 1]; if (g.h > 1.35 * h) return [g, ...neuves.filter(x => x !== g)]; }
    return neuves;
  }
  get rien() { return !this.#dites.length; }
}
export const parleDeDose = t => /\b(\d+\s?(mg|µg|ml)\b|comprim|g[ée]lule|posologie|m[ée]dicament|sirop|dose)/i.test(t);
