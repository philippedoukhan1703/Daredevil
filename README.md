# Daredevil Smart, page web

Page pour téléphone (iPhone et Android) : nomme en direct les objets et les proches vus par la caméra, lit un texte à voix haute.
**Prototype.** Ne remplace ni la canne ni le chien, et ne dit jamais si on peut passer ou traverser.

Tout le calcul se fait dans le téléphone. Aucune image n'est envoyée ni gardée.

- `index.html`, `app.js` : l'écran
- `regles.js` : quoi dire et quand (mêmes règles que l'appli Android)
- `demande.js` : comprend « cherche une chaise », « où est Marie »...
- `distance.js` : distance estimée, en pas
- `texte.js` : lecture du texte sur les objets
- `moteur.js` : les modèles
- `sw.js` : marche sans Internet après la première visite
- `test/` : `node test/regles.mjs && node test/demande.mjs && node test/distance.mjs && node test/texte.mjs`
