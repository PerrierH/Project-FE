# Project FE — Roguelike tactique inspiré de Fire Emblem

Prototype de combat tactique sur grille (TypeScript + Phaser 3 + Vite), première brique
d'un roguelike à la PokéRogue avec les mécaniques de Fire Emblem.

## Lancer le jeu

Prérequis : **Node.js 22.18+** (SQLite et exécution TypeScript natifs).

```bash
npm install
npm run dev     # API + jeu → http://localhost:5173
```

Le serveur API écoute uniquement sur `127.0.0.1:3001`. Vite relaie `/api` :
utiliser **http://localhost:5173** pour les comptes (origine autorisée par défaut).
`npm run dev:client` et `npm run dev:server` permettent de les lancer séparément.
Les variables optionnelles figurent dans [.env.example](./.env.example) ; copier
ce fichier en `.env` si nécessaire. Le build du jeu (`npm run build`) ne lance
pas l'API ; `npm run preview` ne configure pas son proxy.

## Comptes et base de données

- Inscription et connexion par **e-mail + mot de passe** (12 à 128 caractères à l'inscription).
- Mots de passe hachés avec **scrypt et sel aléatoire**, sessions opaques stockées
  sous forme de hash en base, cookies `HttpOnly`, `SameSite=Strict`, expiration après 7 jours.
- Profil et run, combat compris, séparés pour chaque compte dans SQLite :
  `data/project-fe.sqlite` (créé automatiquement, exclu de Git).
- Les scènes gardent une sauvegarde synchrone grâce à un **brouillon local par compte**,
  envoyé en arrière-plan à l'API. La barre du haut indique explicitement les envois
  en attente, erreurs ou conflits ; le jeu est mis en pause en cas d'erreur.
  Le brouillon est conservé après rechargement et repris après reconnexion.
- Les révisions empêchent d'écraser silencieusement une sauvegarde plus récente.
  En cas de conflit, choisir explicitement serveur ou navigateur. Un seul onglet
  peut jouer avec un même compte sur ce navigateur.
- **Jouer en local sans compte** conserve le fonctionnement précédent. Le bouton
  **Importer ma sauvegarde locale** copie cette progression vers le compte après
  confirmation, sans effacer l'originale. L'éditeur de cartes reste indépendant.
- Tests API/SQLite : `npm run test:server`. TypeScript client + serveur :
  `npm run typecheck`.

Cette première version est destinée au **développement local** : pas encore de
vérification d'e-mail ni d'envoi de lien de réinitialisation de mot de passe.
Avant une ouverture publique : hébergement HTTPS, `NODE_ENV=production` pour
les cookies `Secure`, origine exacte via `APP_ORIGIN`, proxy `/api`, sauvegardes
de la base et service d'e-mails. Ne pas exposer directement le serveur Vite.
Pour sauvegarder la base locale, arrêter l'API puis copier le dossier `data/`.

## Contrôles

### Éditeur de terrains (développement)

Avec `npm run dev`, ouvrir [l'éditeur](http://localhost:5173/map-editor.html).
Choisir une carte et un terrain, puis cliquer les cases pour les peindre.
L'éditeur propose une annulation, un retour au pattern source et la sauvegarde
automatique des brouillons dans le navigateur, séparée des sauvegardes du jeu.
Copier le pattern ou exporter les six cartes en JSON pour reporter les corrections
dans les `layout` de [maps.ts](./src/data/maps.ts) : les brouillons ne modifient pas
directement le jeu. Les liens `breakOpens` des obstacles cassables restent à configurer dans le code.

### En jeu

- **Clic gauche** sur une unité bleue : la sélectionner (portée de déplacement en bleu, d'attaque en rouge)
- **Clic gauche** sur une case bleue : s'y déplacer
- Après déplacement : **clic sur un ennemi encadré** pour attaquer, clic ailleurs pour attendre
- **Clic droit** : annuler la sélection / le déplacement
- Survoler un ennemi ciblable affiche la **prévision de combat**

## La boucle roguelike

1. **Écran titre** — profil (runs jouées/gagnées), reprendre ou abandonner une run
2. **Casernement** — choisis 5 personnages parmi 8 (stats, classes, armes différentes)
3. **Carte de la run** — 6 étages de nœuds générés aléatoirement : ⚔ Combat, ☠ Élite, 🏕 Repos (+50 % PV), 🛒 Boutique, ❓ Événement, 🤝 Recrue, 👑 Boss final
4. **Combats** — **4 cartes** (rivière, village, lac + salle du trône pour le boss) tirées au sort, ennemis générés et renforcés selon l'étage ; les PV, objets, niveaux et **morts (permadeath)** persistent entre les combats
5. **Récompenses** — après chaque victoire : de l'**or** et le choix d'un bonus d'équipe (stats, soins, objets)

## Progression

- **XP et niveaux** : chaque combat rapporte de l'XP (plus si l'ennemi est plus haut niveau, bonus pour un kill) ; 100 XP = 1 niveau (max 20). Les stats montent au hasard selon les **croissances de la classe** (`growths` dans [gamedata.ts](./src/data/gamedata.ts), logique dans [leveling.ts](./src/core/leveling.ts))
- **Boutique** : dépense l'or en objets de soin, bonus de stats permanents ou parchemins d'XP ([shop.ts](./src/data/shop.ts))
- **Événements** : dilemmes à choix (fontaine, coffre piégé, maître d'armes, autel) dans [events.ts](./src/data/events.ts)
- **Promotion** : au niveau 10, un personnage peut utiliser un **🎖 Sceau de maître** (boutique 120 or, ou garanti en battant une unité d'élite) depuis le menu d'unité en combat ou le roster de la carte (« ⭐ Promouvoir », sprite de classe avancée) : classe avancée (ex. Lord → Great Lord), bonus de stats, arme améliorée, niveau remis à 1, ★ en combat. Données dans `PROMOTIONS` / `WEAPON_UPGRADES` de [gamedata.ts](./src/data/gamedata.ts)
- **Reliques** : battre une élite offre le choix entre 2 reliques passives pour toute la run (Force, Défense, Chance, Compétence, XP, or, soin par tour, soin après combat), définies dans `RELICS` de [run.ts](./src/run/run.ts)
- **Équilibrage** : `npx tsx tools/sim.ts [N]` simule N runs complètes avec un bot (≈ 40 % de victoires visées)
- **Recrutement** : un voyageur (parmi les persos non choisis) rejoint l'équipe à un niveau proche de la moyenne ; équipe limitée à 5, il faut alors remplacer un membre

## Sauvegarde

Profil et run en cours sont restaurés au rechargement : **localStorage en mode
invité**, **SQLite via l'API en mode compte**, avec brouillon local persistant
avant synchronisation. Tout passe par l'interface [SaveStorage](./src/save/storage.ts).

Le combat en cours est sauvegardé automatiquement : carte et ennemis tirés au sort,
positions, PV, objets, XP/niveaux, promotions, actions utilisées, tour/phase et terrains
modifiés (murs brisés et passages ouverts). « Continuer la run » reprend ce combat,
y compris le menu d'un déplacement encore annulable. Pendant une animation d'attaque,
le résultat et l'XP sont déjà enregistrés ; les ennemis ayant agi ne rejouent pas leur
action. Un déplacement interrompu avant l'ouverture du menu reprend à son point de
départ. Les anciennes sauvegardes sans état de combat repartent une dernière fois
du début du combat, puis bénéficient de la sauvegarde automatique.

## Mécaniques tactiques

- Grille avec terrains (plaine, forêt, montagne, route, pont, eau, maisons, villages) : coût de déplacement, bonus d'évitement et de défense
- Carte de bataille : rendu GBA « Overworld 12 » (FE-Repo, voir [CREDITS.md](./CREDITS.md)) avec rivière, pont-goulot et villages
- Portée de déplacement (Dijkstra) et portée d'arme (épées/lances/haches à 1, arcs à 2)
- **Triangle des armes** : épée > hache > lance > épée (±1 dégât, ±15 précision)
- **Efficacité** : toutes les lances contre les montures terrestres, toutes les haches contre les armures et tous les arcs contre les volants triplent la puissance de l'arme (pas les dégâts totaux). Valable aussi pour les ennemis et les ripostes ; indiqué dans la prévision de combat.
- Combat complet : précision, critiques (×3), **contre-attaques**, **doubles** (vitesse +4)
- Phases joueur/ennemi, IA ennemie (cherche la meilleure cible, sinon avance)
- Permadeath, victoire (tous les ennemis vaincus) / défaite (le Lord meurt)

## Architecture

```
src/
  core/        Logique pure, sans Phaser (testable)
    types.ts   Types du domaine (Unit, Weapon, Terrain…)
    grid.ts    Carte, Dijkstra, portées, pathfinding
    combat.ts  Triangle des armes, prévision, résolution
    ai.ts      Décision de l'IA ennemie
  data/        Contenu data-driven (classes, armes, niveau de test)
  scenes/      Rendu et interactions Phaser
```

Les unités utilisent des map sprites GBA communautaires du
[FE-Repo](https://github.com/Klokinator/FE-Repo) avec palette-swap rouge pour les
ennemis (voir [CREDITS.md](./CREDITS.md)).

## Roadmap (prochaines étapes)

1. **Objets/reliques** de run qui modifient les règles
2. **Méta-progression** : déblocage de personnages du casernement entre les runs
3. **Plus de cartes** (le pack en contient 76) et plus d'événements
4. **Backend + comptes** : implémenter `SaveStorage` côté serveur (Node + SQLite)
5. Animations de marche pour les classes promues (le reste est fait : lord, cavalier, fighter, archer, myrmidon, soldier, brigand), animations de combat, portraits, sons
