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

Cette première version est destinée au **développement local** : il n'y a pas
encore de vérification d'e-mail à l'inscription.
Avant une ouverture publique : hébergement HTTPS, `NODE_ENV=production` pour
les cookies `Secure`, origine exacte via `APP_ORIGIN`, proxy `/api`, sauvegardes
de la base et configuration du service d'e-mails. Ne pas exposer directement le serveur Vite.
Pour sauvegarder la base locale, arrêter l'API puis copier le dossier `data/`.

### Mot de passe oublié

Configurer un service SMTP dans `.env` avec `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`
et, si nécessaire, `SMTP_USER` et `SMTP_PASSWORD` (les deux ensemble). Utiliser
le port TLS implicite 465 ou un serveur acceptant STARTTLS, généralement sur 587.
Ne pas partager ni versionner `.env`. `APP_ORIGIN` doit être l'origine exacte
utilisée par les joueurs : HTTPS, sauf en local (`http://localhost:5173` par
défaut). Redémarrer l'API après modification de la configuration.

Depuis **Mot de passe oublié ?**, saisir l'e-mail du compte puis ouvrir le lien
reçu sur l'appareil qui accède au jeu. Le lien expire après 30 minutes et ne
fonctionne qu'une fois ; changer le mot de passe déconnecte toutes les sessions
de ce compte sans modifier sa sauvegarde. La réponse ne confirme pas l'existence
du compte. Sans configuration SMTP, la demande indique que le service n'est pas
disponible ; en cas d'échec d'envoi, l'erreur est signalée dans les logs de l'API
sans exposer le lien. Vérifier aussi les courriers indésirables.

## Contrôles

### Back-office administrateur (développement local)

Créer d'abord un compte normal, puis lui attribuer le rôle depuis un terminal
sur la machine qui héberge la base :

```bash
npm run admin -- grant adresse@example.com
```

Recharger le jeu après ce changement. Le bouton **Administration** apparaît
dans la barre du compte ; il donne accès à la sandbox et à l'éditeur de cartes.
Pour retirer les droits : `npm run admin -- revoke adresse@example.com`.
La commande utilise la même variable `DATABASE_PATH` que le serveur ; elle ne
crée pas de compte. Les comptes existants restent joueurs lors de la migration.

Chaque ouverture des outils vérifie le compte et son rôle auprès de l'API :
une session absente ou un compte joueur est refusé. Les outils exécutent leurs
essais et brouillons **dans le navigateur**, sans écriture sur le serveur :
un utilisateur qui modifie lui-même son code client peut reproduire ces calculs
locaux, mais ne reçoit aucun droit sur l'API. Vite reste un serveur de
développement local, pas une protection pour un déploiement public.

Dans l'éditeur, choisir une carte et un terrain, puis cliquer les cases.
Les brouillons restent dans ce navigateur et ne modifient pas le jeu. Copier
le pattern ou exporter les six cartes pour reporter les corrections dans
[maps.ts](./src/data/maps.ts) ; les liens `breakOpens` restent à configurer
dans le code.

### En jeu

- **Clic gauche** sur une unité bleue : la sélectionner (portée de déplacement en bleu, d'attaque en rouge)
- **Clic gauche** sur une case bleue : s'y déplacer
- Après déplacement : **clic sur un ennemi encadré** pour attaquer, clic ailleurs pour attendre
- **Clic droit** : annuler la sélection / le déplacement
- Survoler un ennemi ciblable affiche la **prévision de combat**

### Sandbox

Depuis **Administration**, ouvrir la sandbox quand le jeu est au menu titre.
Elle ouvre une session temporaire séparée
de la run et du profil, en mode invité comme avec un compte. Elle est perdue
à la sortie ou au rechargement ; la progression normale n'est pas modifiée.
La sandbox propose une équipe modifiable de cinq unités au maximum, de l'or,
des sceaux et des personnages de niveau 10 pour tester les promotions.
Un personnage commence blessé pour essayer les soins.

Le terrain de test représente les forêts, montagnes, fort, murs, maisons, route,
pont et rivière en pixel art. Le mur cassable est entouré d'un repère orange ;
survoler une case indique son terrain et ses bonus. Il réunit des ennemis avec armes physiques, trois types
de magie, monture, armure et wyverne. Le bouton **Quitter le combat** abandonne
le combat de test et revient au menu sandbox. Une défaite réinitialise la
sandbox ; une victoire donne les récompenses d'élite.

Le bouton **Nouvelle carte générée** lance un combat sur une carte aléatoire :
rivière, vallée boisée ou village. **Forteresse générée** permet aussi de
tester le terrain du boss avec les ennemis de la sandbox, en combat élite.
Des passages relient les positions de départ des deux camps, y compris pour
les unités montées et en armure. Une nouvelle carte est créée à chaque
lancement ; la carte fixe reste disponible séparément. Comme le reste de la
sandbox, ces essais ne modifient pas la run normale et disparaissent au
rechargement.

Les cartes s'appuient sur plusieurs plans par thème, avec chemins, maisons
regroupées, reliefs ou salles de forteresse. Le plan peut être inversé et
certains décors et positions de départ changent. Il s'agit encore d'une
génération à partir de plans, pas de cartes entièrement libres.

Le menu donne aussi accès aux reliques (activation libre ou récompense
aléatoire), à la boutique, aux événements, au repos et au recrutement. Les achats,
recrutements et récompenses n'affectent que la sandbox. Le bouton
**Réinitialiser la sandbox** remet l'équipe et les ressources de départ.

## La boucle roguelike

1. **Écran titre** — profil (runs jouées/gagnées), reprendre ou abandonner une run
2. **Casernement** — choisis 5 personnages parmi 8 (stats, classes, armes différentes)
3. **Carte de la run** — 15 étages de nœuds générés aléatoirement, boss compris : ⚔ Combat, ☠ Élite, 🏕 Repos (+50 % PV), 🛒 Boutique, ❓ Événement, 🤝 Recrue, 👑 Boss final. Les boutons « Précédents » et « Suivants » permettent de parcourir la carte.
4. **Combats** — cartes générées sur les thèmes rivière, vallée boisée et village, puis forteresse pour le boss ; ennemis générés et renforcés selon l'étage ; les PV, objets, niveaux et **morts (permadeath)** persistent entre les combats
5. **Récompenses** — après chaque victoire : de l'**or** et le choix d'un bonus d'équipe (stats, soins, objets)

Chaque parcours propose une boutique facultative au 8e étage et ne permet jamais
deux repos consécutifs. Les embranchements proposent au moins deux types de
cases différents, sauf pour la dernière étape avant le boss. La difficulté est
adaptée aux runs plus longues : les ennemis se renforcent davantage en fin de
parcours et le boss est plus dangereux. Les anciennes runs gardent leurs cartes
et leur progression ; les ennemis d'un combat déjà sauvegardé ne changent pas.
Les nouvelles cartes restent un prototype.
Vérifier la génération : `npx tsx tools/checkrun.ts` et `npx tsx tools/checksandbox.ts`.
Les combats des nouvelles rencontres comptent 5 ennemis aux étages 1 à 6,
6 aux étages 7 à 12, 7 aux étages 13 et 14, puis le boss et 6 gardes.
Un combat déjà sauvegardé conserve ses ennemis jusqu'à sa fin.

## Progression

- **XP et niveaux** : chaque combat rapporte de l'XP (plus si l'ennemi est plus haut niveau, bonus pour un kill) ; 100 XP = 1 niveau (max 20). Les stats montent au hasard selon les **croissances de la classe** (`growths` dans [gamedata.ts](./src/data/gamedata.ts), logique dans [leveling.ts](./src/core/leveling.ts))
- **Boutique** : dépense l'or en objets de soin, bonus de stats permanents ou parchemins d'XP ([shop.ts](./src/data/shop.ts))
- **Événements** : dilemmes à choix (fontaine, coffre piégé, maître d'armes, autel) dans [events.ts](./src/data/events.ts)
- **Promotion** : au niveau 10, un personnage peut utiliser un **🎖 Sceau de maître** (boutique 120 or, ou garanti en battant une unité d'élite) depuis le menu d'unité en combat ou le roster de la carte (« ⭐ Promouvoir », sprite de classe avancée) : classe avancée (ex. Lord → Great Lord), bonus de stats, arme améliorée, niveau remis à 1, ★ en combat. Données dans `PROMOTIONS` / `WEAPON_UPGRADES` de [gamedata.ts](./src/data/gamedata.ts)
- **Reliques** : battre une élite offre le choix entre 2 reliques passives pour toute la run (Force, Défense, Chance, Compétence, XP, or, soin par tour, soin après combat), définies dans `RELICS` de [run.ts](./src/run/run.ts)
- **Équilibrage** : `npx tsx tools/sim.ts [N] [graine]` simule N nouvelles runs avec un bot ; la graine facultative rend les résultats reproductibles. À titre indicatif, deux séries de 600 runs sur les cartes générées donnent 49,5 % et 46,0 % de victoires (graines 73129 et 935711). Le bot choisit ses chemins et ses récompenses selon des règles simples ; les combats dépassant 50 tours sont comptés comme défaites et signalés séparément. Ce résultat ne garantit pas la difficulté pour les joueurs.
- **Recrutement** : un voyageur (parmi les persos non choisis) rejoint l'équipe à un niveau proche de la moyenne ; équipe limitée à 5, il faut alors remplacer un membre

## Sauvegarde

Profil et run en cours sont restaurés au rechargement : **localStorage en mode
invité**, **SQLite via l'API en mode compte**, avec brouillon local persistant
avant synchronisation. Tout passe par l'interface [SaveStorage](./src/save/storage.ts).

La définition complète de chaque carte générée est conservée dans la run.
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
- Cartes générées en pixel art pour les nouvelles runs ; les anciennes cartes fixes utilisent le rendu GBA « Overworld 12 » (FE-Repo, voir [CREDITS.md](./CREDITS.md))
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
