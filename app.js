import { directionHoraire, FR, angle, cote, importance, attribue, SuiviNoms, Enrolement, Annonceur, propre } from './regles.js';
import { comprendre, quiEstLa, enMots, filtre, Recherche } from './demande.js';
import { Metreur, reglerDistance, enPas, suite, cadenceBip, distance } from './distance.js';
import { Lecture, parleDeDose } from './texte.js';
import * as M from './moteur.js';
const $ = i => document.getElementById(i);

// ---------------- mémoire du téléphone ----------------
const lireMem = (k, d) => { try { return JSON.parse(localStorage.getItem('dd_' + k)) ?? d; } catch { return d; } };
const garde = (k, v) => { try { localStorage.setItem('dd_' + k, JSON.stringify(v)); return true; } catch { return false; } };
let proches = lireMem('proches', []).map(p => ({ nom: p.nom, empreintes: p.empreintes.map(e => Float32Array.from(e)) }));
const gardeProches = () => garde('proches', proches.map(p => ({ nom: p.nom, empreintes: p.empreintes.map(e => Array.from(e, x => +x.toFixed(5))) })));
const R = Object.assign({ objets: true, visages: true, voix: 'appli', sons: true, horaire: true, distance: 'pas', pas: 65, facteur: 1 }, lireMem('reglages', {}));

// ---------------- voix et son 3D ----------------
let audio = null;
const voixFr = () => speechSynthesis.getVoices().find(v => v.lang.startsWith('fr') && v.localService) || null;
/** À appeler dans un toucher : iPhone refuse le son sinon. */
function debloque() {
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state !== 'running') audio.resume();
    if (R.voix === 'appli' && !speechSynthesis.speaking) speechSynthesis.speak(new SpeechSynthesisUtterance(' '));
  } catch { /* pas de son : le texte reste */ }
}
let dernier = '';
function dire(texte, coupe = false) {
  if (texte !== dernier) dernier = texte;
  $('etat').textContent = texte;
  if (R.voix !== 'appli') { $('lecteur').textContent = ''; setTimeout(() => $('lecteur').textContent = texte, 60); return; }
  if (!('speechSynthesis' in window)) return;
  if (coupe) speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(texte); u.lang = 'fr-FR'; u.rate = 1.15; const v = voixFr(); if (v) u.voice = v;
  speechSynthesis.speak(u);
}
/** Petit bip placé du bon côté, juste avant le nom. angle : gauche +. */
function bip(a, face = false) {
  if (!R.sons || !audio || audio.state !== 'running') return;
  const t = audio.currentTime, o = audio.createOscillator(), g = audio.createGain(), p = new PannerNode(audio, { panningModel: 'HRTF', positionX: -Math.sin(a * 2 * Math.PI / 180), positionY: 0, positionZ: -Math.cos(a * 2 * Math.PI / 180) });
  o.frequency.value = face ? 1320 : 880; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.35, t + .01); g.gain.exponentialRampToValueAtTime(.001, t + .16);
  o.connect(g).connect(p).connect(audio.destination); o.start(t); o.stop(t + .18);
}

// ---------------- caméra ----------------
const video = $('video'), cadres = $('cadres'), dessin = cadres.getContext('2d'), image = document.createElement('canvas'), ix = image.getContext('2d', { willReadFrequently: true });
let flux = null, tour = 0, lectureEnCours = false, champ = 54, objectifs = [], objectif = -1, veille = null, enrolement = null, panne = {}, f = null, recherche = null, dernierBip = 0, ecouteur = null, derniersVus = [], images = 0, veutQui = false;
const metreur = new Metreur(); let champVu = 54, ratioVu = 4 / 3;
const annonceur = new Annonceur(), suivi = new SuiviNoms();
const pause = ms => new Promise(r => setTimeout(r, ms));

async function ouvre(id) {
  flux?.getTracks().forEach(p => p.stop());
  flux = await navigator.mediaDevices.getUserMedia({ audio: false, video: { ...(id ? { deviceId: { exact: id } } : { facingMode: { ideal: 'environment' } }), width: { ideal: 1280 }, height: { ideal: 960 } } });
  video.srcObject = flux; await video.play();
  flux.getVideoTracks()[0].addEventListener('ended', () => { if (tour && !ecouteur) { arrete(); dire('La caméra s\'est arrêtée', true); } });
  const nom = flux.getVideoTracks()[0].label;
  // Petit côté de l'image, téléphone debout. Valeurs approchées : le téléphone ne les donne pas à une page web.
  champ = /ultra/i.test(nom) ? 88 : /t[ée]l[ée]/i.test(nom) ? 22 : 54;
  return nom;
}
async function demarre() {
  if (!navigator.mediaDevices?.getUserMedia) { dire('Ce navigateur ne donne pas la caméra. Ouvre la page dans Safari ou Chrome.'); return; }
  const moi = ++tour;
  $('marche').disabled = true; dire('Autorise la caméra');
  try { await ouvre(); } catch (e) {
    if (moi === tour) tour = 0;
    $('marche').disabled = false;
    dire(e.name === 'NotAllowedError' ? 'Caméra refusée. Autorise-la dans les réglages de Safari pour ce site.' : 'Caméra impossible à ouvrir'); return;
  }
  $('marche').disabled = false; $('marche').textContent = 'Arrêter la caméra'; $('lire').disabled = false; $('vue').hidden = false; $('marche').className = '';
  veilleActive(); listeObjectifs(); majNom();
  dire('Caméra en marche. Je charge la reconnaissance.');
  annonceur.raz();
  await charge('objets', M.chargeObjets, 'Reconnaissance des objets impossible sur ce téléphone');
  await charge('visages', M.chargeVisages, 'Reconnaissance des visages impossible sur ce téléphone');
  if (proches.length) await charge('empreintes', M.chargeEmpreintes, 'Je ne pourrai pas nommer tes proches');
  if (moi !== tour) return;
  if (!panne.objets || !panne.visages) dire('Prêt');
  boucle(moi);
}
const fini = {};
async function charge(k, f, message) {
  if (fini[k]) return true;
  try { await f(); fini[k] = true; panne[k] = false; return true; } catch (e) { console.warn(k, e); panne[k] = true; dire(message); return false; }
}
function arrete() {
  tour = 0; finLecture?.(); enrolement = null; ecouteur?.abort(); poseFiltre(null); $('marche').className = 'p'; derniersVus = []; flux?.getTracks().forEach(p => p.stop()); flux = null; video.srcObject = null; veille?.release?.().catch(() => {}); veille = null;
  $('vue').hidden = true; $('marche').textContent = 'Démarrer la caméra'; $('lire').disabled = true; $('mesure').textContent = ''; majEnrolement(); majNom();
}
async function veilleActive() { try { veille = await navigator.wakeLock?.request('screen'); } catch { /* sans verrou, régler l'écran à la main */ } }
async function listeObjectifs() {
  objectifs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput' && !/front|avant|facetime/i.test(d.label));
  $('bCam').hidden = objectifs.length < 2;
}
const nomObjectif = n => /ultra/i.test(n) ? 'ultra grand-angle' : /t[ée]l[ée]/i.test(n) ? 'téléobjectif' : /dual|triple|double/i.test(n) ? 'automatique' : 'normal';

async function boucle(moi) {
  let moyenne = 0, k = 0;
  while (moi === tour) {
    if (document.hidden || lectureEnCours || !video.videoWidth) { await pause(250); continue; }
    const t0 = performance.now(), L = video.videoWidth, H = video.videoHeight, e = Math.min(1, 960 / Math.max(L, H));
    image.width = Math.round(L * e); image.height = Math.round(H * e); ix.drawImage(video, 0, 0, image.width, image.height);
    const large = L <= H ? champ : 2 * Math.atan(Math.tan(champ * Math.PI / 360) * L / H) * 180 / Math.PI;
    let vus = [];
    try {
      const cherche = f?.type === 'cherche', veutVisages = cherche ? f.visages || f.noms.size > 0 || veutQui : R.visages || veutQui;   // une demande passe avant les boutons Objets et Visages
      if ((R.objets || cherche) && !veutQui && !enrolement && fini.objets) vus = M.voirObjets(image);
      if ((veutVisages || enrolement) && fini.visages) vus = vus.concat(await visages(performance.now()));
    } catch (x) { console.warn(x); await pause(800); }
    if (moi !== tour) return;
    for (const v of vus) v.angle = angle((v.boite.g + v.boite.d) / 2, large);
    champVu = large; ratioVu = H / L; metreur.mesure(performance.now(), vus, large, H / L, R.facteur);
    derniersVus = vus; images++; vus = enrolement ? vus : veutQui ? vus : filtre(f, vus);
    dessine(vus);
    if (!enrolement && !ecouteur && !veutQui) {       // « qui est là ? » suspend toutes les annonces d'objets
      const t = performance.now(), libre = !(R.voix === 'appli' && speechSynthesis.speaking);
      if (recherche) {
        const r = recherche.suit(t, vus);
        // Bip de recherche : aigu quand la cible est en face, rapide quand elle est proche
        if (r.cible && t - dernierBip > cadenceBip(r.cible.metres)) { dernierBip = t; bip(r.cible.angle, Math.abs(r.cible.angle) < 10); }
        if (r.texte) dire(r.texte, !!r.cible);
      }
      // Pendant une recherche, seuls les véhicules sont encore annoncés à côté.
      const a = libre && annonceur.choisir(t, recherche ? vus.filter(o => !o.visage && importance(o.etiquette) === 4 && !f.etiquettes.has(o.etiquette)) : vus);
      if (a) { bip(a.angle); await pause(140); dire(a.texte); }
    }
    const ms = performance.now() - t0; if (k++ > 1) moyenne = moyenne ? moyenne * .8 + ms * .2 : ms;
    if (moyenne) $('mesure').textContent = `Analyse : ${Math.round(moyenne)} ms par image`;
    await pause(veutQui || enrolement ? 15 : Math.max(60, ms * .4));          // laisse respirer le téléphone
  }
}
async function visages(t) {
  const r = await M.voirVisages(image, 3, !!enrolement);
  if (enrolement) {
    enrolement.ajoute(t, r.length, r[0]?.empreinte, r[0] ? r[0].boite.d - r[0].boite.g : 0);
    const e = enrolement;
    if (e.fini || e.depasse(t)) {
      enrolement = null;
      if (e.fini) {
        proches = proches.filter(p => p.nom !== e.nom).concat({ nom: e.nom, empreintes: e.empreintes });
        dire(gardeProches() ? `${e.nom} est enregistré` : `${e.nom} est reconnu, mais ce navigateur refuse de le garder en mémoire`, true); listeProches();
      } else dire('Enregistrement raté. Mets-toi à la lumière et recommence.', true);
      majEnrolement();
    }
  }
  const noms = attribue(proches, r.map(v => v.empreinte));
  suivi.maj(noms.filter(Boolean));
  r.forEach((v, i) => { v.nom = noms[i]; v.nomSur = !!noms[i] && suivi.sur(noms[i]); });
  return r;
}

const nomme = v => v.visage ? (v.nom ? v.nom + (v.nomSur ? '' : ' ?') : 'visage inconnu') : FR[v.etiquette];
let consigneDite = '';
function dessine(vus) {
  const r = cadres.getBoundingClientRect(), d = Math.min(3, devicePixelRatio || 1);
  cadres.width = r.width * d; cadres.height = r.height * d; dessin.setTransform(d, 0, 0, d, 0, 0); dessin.clearRect(0, 0, r.width, r.height);
  const e = Math.min(r.width / video.videoWidth, r.height / video.videoHeight), l = video.videoWidth * e, h = video.videoHeight * e, ox = (r.width - l) / 2, oy = (r.height - h) / 2;
  dessin.font = '700 16px system-ui'; dessin.lineWidth = 4;
  const b01 = x => Math.min(1, Math.max(0, x)), mots = [];
  for (const v of vus) {
    const n = nomme(v); if (!n) continue;
    mots.push(`${v.visage && !v.nomSur ? 'visage inconnu' : n} ${cote(v.angle)}${suite(v.metres)}`);
    const c = v.visage ? (v.nom ? '#9be7c4' : '#ffffff') : '#ffd400', x = ox + b01(v.boite.g) * l, y = oy + b01(v.boite.h) * h, w = ox + b01(v.boite.d) * l - x, k = oy + b01(v.boite.b) * h - y;
    dessin.strokeStyle = dessin.fillStyle = c; dessin.strokeRect(x, y, w, k);
    const di = enPas(v.metres).replace('environ ', ''), t = (v.visage ? n : `${n} ${Math.round(v.score * 100)} %`) + (di ? ' · ' + di : ''), tl = dessin.measureText(t).width + 12, tx = Math.max(0, Math.min(x - 2, r.width - tl)), ty = Math.max(0, y - 26);
    dessin.fillRect(tx, ty, tl, 26); dessin.fillStyle = '#000'; dessin.fillText(t, tx + 6, ty + 19);
  }
  const phrase = mots.join(', ') || 'rien de reconnu';
  cadres.setAttribute('aria-label', 'Image en direct : ' + phrase);
  $('bas').textContent = enrolement ? `${enrolement.nom} : ${enrolement.empreintes.length} sur ${Enrolement.VUES}. ${enrolement.consigne}` : veutQui ? `Je cherche les visages. ${phrase}` : f ? `${f.type === 'sans' ? 'Sans' : 'Je cherche'} : ${enMots(f)}. ${phrase}` : phrase;
  if (enrolement && !ecouteur && enrolement.consigne !== consigneDite && !speechSynthesis.speaking) { consigneDite = enrolement.consigne; dire(consigneDite); }
}

// ---------------- demandes à la voix ----------------
function poseFiltre(n) {
  f = n; recherche = n?.type === 'cherche' ? new Recherche(n, performance.now()) : null; annonceur.raz();
  $('toutDire').hidden = !n;
}
let attente = null;      // question en cours : « es-tu sûr ? »
const demandeOui = (texte, faire) => { attente = { faire, fin: performance.now() + 60000 }; dire(texte + ' Touche Parler et dis oui ou non.', true); };
async function action(c) {
  const v = c.v;
  switch (c.faire) {
    case 'oui': if (attente && performance.now() < attente.fin) { const q = attente; attente = null; await q.faire(); } else dire('Je n\'ai rien demandé', true); break;
    case 'non': if (enrolement) $('annule').click(); else if (f && !attente) $('toutDire').click(); else dire('Annulé', true); attente = null; break;
    case 'repete': dire(dernier || 'Rien à répéter', true); break;
    case 'aide': dire('Tu peux dire : cherche une chaise. Où est, suivi d\'un prénom. Que vois-tu. Lis le texte. Démarre ou arrête la caméra. Enregistre, suivi d\'un prénom. Tout. Répète.', true); break;
    case 'camera': if (v === !!tour) dire(v ? 'La caméra marche déjà' : 'La caméra est déjà arrêtée', true); else if (v) await demarre(); else { arrete(); dire('Caméra arrêtée', true); } break;
    case 'objectif': if (!tour) dire('Démarre d\'abord la caméra', true); else if (objectifs.length < 2) dire('Il n\'y a qu\'un objectif', true); else $('bCam').click(); break;
    case 'onglet': onglet(v); scrollTo(0, 0); dire(['Voir', 'Proches', 'Régler'][v], true); break;
    case 'direction': if (R.horaire !== v) $('bDir').click(); dire(v ? 'Direction en heures' : 'Direction gauche, droite', true); break;
    case 'distance': R.distance = v; majDist(); garde('reglages', R); dire({ pas: 'Distance en pas', metres: 'Distance en mètres', non: 'Distance coupée' }[v], true); break;
    case 'etalonne': $('bEta').click(); break;
    case 'bips': if (R.sons !== v) $('bSon').click(); dire(v ? 'Bips remis' : 'Bips coupés', true); break;
    case 'bouton': if (R[c.cle] !== v) $(c.cle === 'objets' ? 'bObj' : 'bVis').click(); dire(`${c.cle === 'objets' ? 'Objets' : 'Visages'} ${v ? 'activés' : 'désactivés'}`, true); break;
    case 'essai': $('essai').click(); break;
    case 'enregistre': {
      const nom = propre(c.nom || ''); onglet(1);
      if (!nom) { dire('Dis enregistre, suivi du prénom', true); break; }
      demandeOui(`J'enregistre ${nom}. ${proches.some(p => p.nom === nom) ? 'Cela remplace l\'ancien enregistrement. ' : ''}Cette personne est-elle d'accord ?`, () => { $('nom').value = nom; majNom(); $('enr').click(); }); break;
    }
    case 'efface': if (!c.nom) dire('Je ne connais pas ce proche', true); else demandeOui(`J'efface ${c.nom} ?`, () => { proches = proches.filter(p => p.nom !== c.nom); gardeProches(); listeProches(); dire(`${c.nom} est effacé`, true); }); break;
  }
}
async function demande(textes) {
  const noms = proches.map(p => p.nom), essais = textes.map(t => comprendre(t, noms));
  const c = essais.find(x => x.type !== 'inconnu') || essais[0] || { type: 'inconnu' };
  if (c.type === 'action') return action(c);
  attente = null;
  if (lectureEnCours && !/lire|stop/i.test(c.type)) { finLecture?.(); while (lectureEnCours) await pause(50); }
  if (!tour && /^(cherche|sans|quoi|qui|lire)$/.test(c.type)) { await demarre(); if (!tour) return; if (/quoi/.test(c.type)) await pause(1500); }   // la demande allume la caméra
  if (/^(cherche|sans|lire)$/.test(c.type)) onglet(0);
  if (c.type === 'cherche') { poseFiltre(c); dire(`Je cherche : ${enMots(c)}. Tourne lentement.`, true); }
  else if (c.type === 'sans') {
    if (c.refuse) dire('Je continue d\'annoncer les véhicules, pour ta sécurité', true);
    else { poseFiltre(c); dire(`D'accord, sans : ${enMots(c)}`, true); }
  }
  else if (c.type === 'tout') { poseFiltre(null); dire('J\'annonce tout', true); }
  else if (c.type === 'lire') lecture(c.etiquettes?.size ? c.etiquettes : null);
  else if (c.type === 'finLire') { finLecture?.(); dire('Lecture arrêtée', true); }
  else if (c.type === 'qui') {
    if (veutQui) return;
    // Mode visages : s'arrête dès que les visages sont sûrs, au plus tard après 8 s, puis revient à ce qui était en cours.
    const moi = tour, debut = images, fin = performance.now() + 8000; let suite = 0, n = images;
    veutQui = true; dire('Je cherche les visages. Tourne lentement.', true);
    while (tour === moi && performance.now() < fin) {
      await pause(50);
      if (images === n) continue;
      n = images;
      const v = derniersVus.filter(x => x.visage); suite = v.length ? suite + 1 : 0;
      if (suite >= 6 || (suite >= 4 && v.every(x => x.nomSur))) break;      // un inconnu a droit à 6 images avant d'être dit inconnu
    }
    veutQui = false;
    if (tour !== moi) return;
    annonceur.dejaDit(performance.now(), derniersVus.filter(v => v.nomSur).map(v => v.nom));
    dire((!fini.visages ? 'Je ne peux pas voir les visages sur ce téléphone' : images === debut ? 'Je n\'ai pas réussi à regarder' : quiEstLa(derniersVus)) + (f ? `. Je reprends : ${f.type === 'sans' ? 'sans ' : ''}${enMots(f)}` : '. Je reprends les objets'), true);
  }
  else if (c.type === 'quoi') { const m = [...new Set(derniersVus.filter(p => p.visage || p.etiquette !== 'person' || !derniersVus.some(v => v.nomSur && v.boite.g >= p.boite.g - .02 && v.boite.d <= p.boite.d + .02)).map(v => { const n = v.visage ? (v.nomSur ? v.nom : null) : FR[v.etiquette]; return n && `${n} ${cote(v.angle)}${suite(v.metres)}`; }).filter(Boolean))]; dire(m.length ? 'Je vois : ' + m.join(', ') : 'Je ne reconnais rien', true); }
  else if (c.type === 'stop') { finLecture?.(); if ('speechSynthesis' in window) speechSynthesis.cancel(); }
  else if (c.type === 'impossible') dire(`Je ne sais pas encore reconnaître ${c.nom}`, true);
  else dire(textes[0] ? `Je ne sais pas chercher : ${textes[0].slice(0, 60)}` : 'Je n\'ai pas entendu', true);
}
const finEcoute = () => { ecouteur = null; $('parler').textContent = 'Parler'; $('parler').classList.remove('on'); };
function ecoute() {
  if (ecouteur) { ecouteur.stop(); return; }
  debloque(); if ('speechSynthesis' in window) speechSynthesis.cancel();
  const S = window.SpeechRecognition || window.webkitSpeechRecognition;
  const secours = () => { onglet(0); dire('La voix ne marche pas ici. Écris ta demande, ou touche le micro du clavier.', true); $('dem').focus(); };
  if (!S) return secours();
  const r = new S(); let recu = null, refus = false;
  r.lang = 'fr-FR'; r.interimResults = false; r.continuous = false; r.maxAlternatives = 5;
  r.onresult = e => { recu = Array.from(e.results[0], x => x.transcript); };
  r.onerror = e => { if (/not-allowed|service|language|audio-capture/.test(e.error)) refus = true; else if (e.error === 'network') refus = true; };
  r.onend = async () => {
    clearTimeout(garde8); finEcoute();
    // Sur iPhone, le micro peut couper le son et figer l'image : on relance les deux.
    audio?.resume?.(); if (tour) { video.play().catch(() => {}); if (flux?.getVideoTracks()[0]?.readyState === 'ended') { try { await ouvre(); } catch { arrete(); return; } } }
    if (recu) demande(recu); else if (refus) secours(); else dire('Je n\'ai pas entendu');
  };
  const garde8 = setTimeout(() => r.stop(), 8000);
  try { ecouteur = r; r.start(); $('parler').textContent = 'J\'écoute…'; $('parler').classList.add('on'); $('etat').textContent = 'J\'écoute'; navigator.vibrate?.(60); } catch { clearTimeout(garde8); finEcoute(); secours(); }
}
$('parler').onclick = ecoute; $('vue').onclick = ecoute;
$('toutDire').onclick = () => { poseFiltre(null); dire('J\'annonce tout', true); };
$('ecrit').onsubmit = e => { e.preventDefault(); const t = $('dem').value.trim(); if (!t) return; debloque(); $('dem').blur(); $('dem').value = ''; demande([t]); scrollTo(0, 0); };

// ---------------- boutons ----------------
$('marche').onclick = () => { debloque(); if (tour) { arrete(); dire('Caméra arrêtée', true); } else demarre(); };
let finLecture = null;
/** Lit un objet qu'on tourne devant la caméra : chaque ligne n'est dite qu'une fois. cible : étiquettes d'un objet à viser. */
async function lecture(cible = null) {
  if (!flux) return;
  finLecture?.(); while (lectureEnCours) await pause(50);
  let continuer = true; finLecture = () => { continuer = false; };
  debloque(); lectureEnCours = true; $('lire').textContent = 'Arrêter de lire'; $('lire').classList.add('p');
  const moi = tour, L = new Lecture(), debut = performance.now(); let derniere = debut, conseil = debut, dose = false, torche = false, viseDit = false;
  const parle = () => R.voix === 'appli' && speechSynthesis.speaking;
  dire(cible ? `Je lis : ${[...cible].map(x => FR[x])[0]}. Tiens l'objet à 30 centimètres.` : 'Je lis. Tiens l\'objet à 30 centimètres.', true);
  const piste = () => flux?.getVideoTracks()[0];
  try {
    if (!fini.texte) { await M.chargeTexte(); fini.texte = true; }
    while (continuer && moi === tour) {
      const t = performance.now(), c = document.createElement('canvas'); c.width = video.videoWidth; c.height = video.videoHeight;
      if (!c.width || document.hidden || ecouteur) { await pause(200); derniere = conseil = performance.now(); continue; }
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(video, 0, 0);
      let zone = null;
      if (cible && fini.objets) {
        const o = M.voirObjets(c).filter(v => cible.has(v.etiquette)).sort((a, b) => (b.boite.d - b.boite.g) * (b.boite.b - b.boite.h) - (a.boite.d - a.boite.g) * (a.boite.b - a.boite.h))[0];
        if (o) { const mx = (o.boite.d - o.boite.g) * .08, my = (o.boite.b - o.boite.h) * .05; zone = { g: o.boite.g - mx, d: o.boite.d + mx, h: o.boite.h - my, b: o.boite.b + my }; }
        else if (!viseDit && t - debut > 4000) { viseDit = true; cible = null; if (L.rien) dire('Je ne trouve pas cet objet. Je lis tout ce que je vois.'); }
      }
      const r = await M.lire(c, zone);
      if (!continuer || moi !== tour) break;
      dessineTexte(r.cadres);
      const neuves = L.ajoute(r.lignes);
      if (neuves.length) {
        derniere = conseil = performance.now();
        dire(neuves.map(l => l.texte.replace(/[.\s]+$/, '')).join('. ').slice(0, 700), false);
        if (!dose && neuves.some(l => parleDeDose(l.texte))) { dose = true; dire('Fais vérifier la dose par quelqu\'un avant de prendre un médicament.'); }
      } else if (parle()) derniere = conseil = performance.now();
      else if (performance.now() - derniere > 14000) { dire(L.rien ? 'Aucun texte trouvé. J\'arrête la lecture.' : 'Plus rien de nouveau. J\'arrête la lecture.'); break; }
      else if (performance.now() - conseil > 4500) {
        conseil = performance.now();
        const p = document.createElement('canvas'); p.width = p.height = 16; const q = p.getContext('2d'); q.drawImage(c, 0, 0, 16, 16); const d = q.getImageData(0, 0, 16, 16).data; let lum = 0; for (let i = 0; i < d.length; i += 4) lum += d[i] * .3 + d[i + 1] * .6 + d[i + 2] * .1; lum /= 256;
        if (lum < 40 && !torche && piste()?.getCapabilities?.().torch) { torche = true; try { await piste().applyConstraints({ advanced: [{ torch: true }] }); dire('Il fait sombre, j\'allume la lampe'); } catch { /* pas de lampe */ } }
        else if (lum < 40) dire('Il fait trop sombre');
        else if (r.flous) dire('Le texte est flou. Éloigne un peu l\'objet et ne bouge plus.');
        else if (r.coupe) dire(`Le texte dépasse ${{ gauche: 'à gauche', droite: 'à droite', haut: 'en haut', bas: 'en bas' }[r.coupe]}. Éloigne un peu l'objet.`);
        else dire(L.rien ? 'Je ne vois pas de texte. Tourne doucement l\'objet.' : 'Tourne doucement l\'objet pour lire la suite');
      }
      await pause(60);
    }
  } catch (e) { console.warn(e); dire('Lecture impossible sur ce téléphone', true); }
  if (torche) try { await piste()?.applyConstraints({ advanced: [{ torch: false }] }); } catch { /* déjà fermée */ }
  lectureEnCours = false; finLecture = null; $('lire').textContent = 'Lire un texte'; $('lire').classList.remove('p');
}
/** Cadres du texte lu, penchés comme lui. */
function dessineTexte(l) {
  const r = cadres.getBoundingClientRect(), d = Math.min(3, devicePixelRatio || 1); cadres.width = r.width * d; cadres.height = r.height * d;
  const e = Math.min(r.width / video.videoWidth, r.height / video.videoHeight), ox = (r.width - video.videoWidth * e) / 2, oy = (r.height - video.videoHeight * e) / 2;
  for (const m of l) { dessin.setTransform(d, 0, 0, d, 0, 0); dessin.translate(ox + m.x * e, oy + m.y * e); dessin.rotate(m.a); dessin.lineWidth = 3; dessin.strokeStyle = m.sur >= .7 ? '#9be7c4' : '#ff8fa3'; dessin.strokeRect(-m.l * e / 2, -m.h * e / 2, m.l * e, m.h * e); }
  const t = l.filter(m => m.sur >= .7).length; $('bas').textContent = t ? `Lecture : ${t} ligne${t > 1 ? 's' : ''} en vue` : 'Lecture : pas encore de texte'; cadres.setAttribute('aria-label', $('bas').textContent);
}
$('lire').onclick = () => { if (lectureEnCours) { finLecture?.(); dire('Lecture arrêtée', true); } else lecture(); };
$('bCam').onclick = async () => {
  objectif = (objectif + 1) % objectifs.length;
  try { dire('Objectif ' + nomObjectif(await ouvre(objectifs[objectif].deviceId)), true); } catch { dire('Cet objectif ne s\'ouvre pas', true); try { await ouvre(); } catch { arrete(); } }
};
const bascule = (id, k, nom) => { const maj = () => { $(id).textContent = `${nom} : ${R[k] ? 'oui' : 'non'}`; $(id).setAttribute('aria-pressed', R[k]); }; $(id).onclick = () => { R[k] = !R[k]; garde('reglages', R); maj(); }; maj(); };
bascule('bObj', 'objets', 'Objets'); bascule('bVis', 'visages', 'Visages'); bascule('bSon', 'sons', 'Bip du côté de l\'objet');
const majDir = () => { directionHoraire(R.horaire); $('bDir').textContent = R.horaire ? 'Direction : en heures' : 'Direction : gauche, droite'; }; majDir();
$('bDir').onclick = () => { R.horaire = !R.horaire; garde('reglages', R); majDir(); annonceur.raz(); };
const majDist = () => { reglerDistance(R.distance, R.pas / 100); $('bDist').textContent = { pas: 'Distance : en pas', metres: 'Distance : en mètres', non: 'Distance : non' }[R.distance]; $('lePas').textContent = `Ton pas : ${R.pas} cm`; }; majDist();
$('bDist').onclick = () => { R.distance = { pas: 'metres', metres: 'non', non: 'pas' }[R.distance]; garde('reglages', R); majDist(); };
for (const [id, d] of [['pasM', -5], ['pasP', 5]]) $(id).onclick = () => { R.pas = Math.min(90, Math.max(40, R.pas + d)); garde('reglages', R); majDist(); dire(`${R.pas} centimètres`, true); };
// Étalonnage : une personne de face, à 2 mètres du téléphone.
$('bEta').onclick = async () => {
  debloque(); if (!tour) await demarre(); if (!tour) return;
  if (!fini.visages) { dire('Impossible sans la reconnaissance des visages', true); return; }
  dire('Mesure : une seule personne, de face, à 2 mètres exactement.', true);
  const moi = tour, m = [], fin = performance.now() + 15000; let n = images; veutQui = true;
  await pause(2500);
  while (tour === moi && m.length < 12 && performance.now() < fin) { await pause(40); if (images === n) continue; n = images; const v = derniersVus.filter(x => x.visage); if (v.length === 1) { const d = distance(v[0], champVu, ratioVu); if (d) m.push(d); } }
  veutQui = false; if (tour !== moi) return;
  if (m.length < 12) { dire('Je n\'ai pas vu un seul visage assez longtemps. Recommence.', true); return; }
  const x = 2 / m.sort((a, b) => a - b)[6];
  if (x < 0.6 || x > 1.7) { dire('Résultat étrange, je ne change rien. Vérifie les 2 mètres et recommence.', true); return; }
  R.facteur = +x.toFixed(3); garde('reglages', R); dire('Distance réglée', true);
};
const majVoix = () => $('bVoix').textContent = R.voix === 'appli' ? 'Voix : appli' : 'Voix : VoiceOver'; majVoix();
$('bVoix').onclick = () => { if (R.voix === 'appli') speechSynthesis?.cancel(); R.voix = R.voix === 'appli' ? 'lecteur' : 'appli'; garde('reglages', R); majVoix(); debloque(); };
$('essai').onclick = async () => { debloque(); await pause(80); for (const a of [40, 0, -40]) { bip(a); await pause(350); } dire('À gauche, devant, à droite. La voix marche.'); };

function listeProches() {
  $('proches').replaceChildren(...proches.map(p => {
    const li = document.createElement('li'), s = document.createElement('span'), b = document.createElement('button'); s.className = 'ok'; s.textContent = p.nom; b.textContent = 'Effacer ' + p.nom;
    b.onclick = () => { if (!b.dataset.sur) { b.dataset.sur = 1; b.textContent = 'Confirmer : effacer ' + p.nom; return; } proches = proches.filter(q => q !== p); gardeProches(); listeProches(); dire(`${p.nom} est effacé`); };
    li.append(s, b); return li;
  }));
  $('aucun').hidden = proches.length > 0;
}
function majNom() { const n = propre($('nom').value); $('enr').disabled = !n; $('enr').textContent = !n ? 'Écris d\'abord le prénom' : `${n} est d'accord, enregistrer`; }
const majEnrolement = () => { $('ajout').hidden = !!enrolement; $('annule').hidden = !enrolement; };
$('nom').oninput = majNom;
$('enr').onclick = async () => {
  debloque(); const nom = propre($('nom').value); if (!nom) return; $('nom').blur(); $('enr').disabled = true;
  if (!tour) await demarre();
  if (tour) dire('Je prépare la reconnaissance');
  const pret = tour && await charge('visages', M.chargeVisages, 'Reconnaissance des visages impossible sur ce téléphone') && await charge('empreintes', M.chargeEmpreintes, 'Je ne peux pas enregistrer de proche sur ce téléphone');
  if (pret && tour) { enrolement = new Enrolement(nom, performance.now()); consigneDite = ''; $('nom').value = ''; dire(`Tourne la caméra vers ${nom}. Une seule personne, de face.`, true); scrollTo(0, 0); }
  majEnrolement(); majNom();
};
$('annule').onclick = () => { enrolement = null; majEnrolement(); dire('Annulé', true); };

const onglet = n => [0, 1, 2].forEach(i => { $('s' + i).hidden = i !== n; $('t' + i).setAttribute('aria-selected', i === n); });
[0, 1, 2].forEach(i => $('t' + i).onclick = () => { onglet(i); scrollTo(0, 0); }); onglet(0); listeProches();

document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (tour && 'speechSynthesis' in window) speechSynthesis.cancel(); return; }
  if (tour) { veilleActive(); audio?.resume?.(); video.play().catch(() => {}); }
});
navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
