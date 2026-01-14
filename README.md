Polyfact – QE Gouv
==================

Objectif
--------
- Afficher les dernières **questions écrites** de l’Assemblée nationale et du Sénat dans une vue hebdomadaire unique.
- Permettre de filtrer par institution, auteur, circonscription, groupe/parti, rubrique/thème et ministère interrogé, puis ouvrir un modal “voir le détail” (texte question/réponse, rappel de la question côté Sénat quand présent).
- Garder le design “veille législative” (branding Polyfact, navigation hebdo, états de chargement).

Notebooks (extraction)
----------------------
- `notebook/an.ipynb` — prototype AN : trouve le dernier `QANR5L17QExxxxx`, construit l’URL PDF, parse le HTML/PDF pour titre, rubrique, auteur, circonscription, groupe, ministères, etc., et filtre uniquement les *questions écrites* (exclut les orales).
- `notebook/senat.ipynb` — prototype Sénat : lit le CSV, récupère la dernière “Date de publication JO”, charge les pages HTML, extrait titre, auteur (civilité + prénom + nom), ministères (transmission/réponse), statut, lien/contenu de rappel de la question, et filtre en *question écrite*.

Implémentation de l’app
-----------------------
- Stack : Vite + React + CSS (`src/App.jsx`, `src/index.css`).
- Sources de données :
  - AN : pages `/an/dyn/17/questions/recherche` (50 max/page) parsées via `src/api/fetchQuestions.js`, enrichies avec les métadonnées des pages détail.
  - Sénat : flux CSV + pages HTML parsées dans `src/api/fetchSenat.js` et `src/api/parseSenat.js`, rappel de la question inclus quand présent.
- Chargement hebdomadaire :
  - Curseur de pages AN (`fetchNextWeek`) qui collecte uniquement le jour de publication le plus récent ; les clics “Semaine précédente” chargent des pages supplémentaires (fenêtre limitée) avec un spinner à la place des cartes.
  - Les éléments Sénat sont filtrés sur la fenêtre de semaine affichée ; la date la plus récente par institution apparaît sous l’en-tête de semaine.
- UI / filtres :
  - Bascule d’institution (AN / Sénat) plein écran, sélectionnée par défaut ; aucune sélection = aucune carte.
  - Filtres groupés par institution ; cliquer sur le titre ouvre/ferme le bloc. Les multi-select se ferment en cliquant ailleurs.
  - Cartes regroupées verticalement par ministère interrogé ; chaque carte montre auteur + parti, rubrique (première lettre en capitale), titre, statut (fallback “Question sans réponse”), bouton “voir le détail” fixe.
  - Le modal affiche question, réponse, rappel de la question (Sénat), et les liens PDF/icône ; l’intitulé de réponse ignore le placeholder “Pas de ministere attribue” si absent.

Lancer en local
---------------
1) `npm install`  
2) `npm run dev` (http://localhost:5173)  
3) `npm run build` pour le bundle prod.

Déploiement
-----------
- Build statique dans `dist/`, compatible Netlify (`netlify.toml`). Le favicon provient de `/public/97849788.png` et le titre est “Polyfact - QE Gouv”.
