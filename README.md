# Project FE — Roguelike tactique inspiré de Fire Emblem

Prototype de combat tactique sur grille (TypeScript + Phaser 3 + Vite), première brique
d'un roguelike à la PokéRogue avec les mécaniques de Fire Emblem.

## Lancer le jeu

```bash
npm install
npm run dev     # → http://localhost:5173
```

## Contrôles

- **Clic gauche** sur une unité bleue : la sélectionner (portée de déplacement en bleu, d'attaque en rouge)
- **Clic gauche** sur une case bleue : s'y déplacer
- Après déplacement : **clic sur un ennemi encadré** pour attaquer, clic ailleurs pour attendre
- **Clic droit** : annuler la sélection / le déplacement
- Survoler un ennemi ciblable affiche la **prévision de combat**

## La boucle roguelike

1. **Écran titre** — profil (runs jouées/gagnées), reprendre ou abandonner une run
2. **Casernement** — choisis 5 personnages parmi 8 (stats, classes, armes différentes)
3. **Carte de la run** — 6 étages de nœuds générés aléatoirement : ⚔ Combat, ☠ Élite, 🏕 Repos (+50 % PV), 👑 Boss final
4. **Combats** — **4 cartes** (rivière, village, lac + salle du trône pour le boss) tirées au sort, ennemis générés et renforcés selon l'étage ; les PV, objets et **morts (permadeath)** persistent entre les combats
5. **Récompenses** — après chaque victoire, choix d'un bonus d'équipe (stats, soins, objets)

## Sauvegarde

Sauvegarde **locale** (localStorage du navigateur) : profil + run en cours,
restaurée au rechargement de la page. Tout passe par l'interface
[SaveStorage](./src/save/storage.ts) : pour ajouter des comptes utilisateur plus
tard, il suffira d'implémenter la même interface côté API (backend Node +
SQLite/Postgres) sans toucher au code du jeu.

## Mécaniques tactiques

- Grille avec terrains (plaine, forêt, montagne, route, pont, eau, maisons, villages) : coût de déplacement, bonus d'évitement et de défense
- Carte de bataille : rendu GBA « Overworld 12 » (FE-Repo, voir [CREDITS.md](./CREDITS.md)) avec rivière, pont-goulot et villages
- Portée de déplacement (Dijkstra) et portée d'arme (épées/lances/haches à 1, arcs à 2)
- **Triangle des armes** : épée > hache > lance > épée (±1 dégât, ±15 précision)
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

1. **Montée de niveau** des unités pendant la run (gains de stats aléatoires à la FE)
2. **Recrutement** d'unités en cours de route (le « catch » de PokéRogue)
3. **Objets/reliques** de run qui modifient les règles
4. **Méta-progression** : déblocage de personnages du casernement entre les runs
5. **Plus de cartes** (le pack en contient 76) et nœuds événement/boutique
6. **Backend + comptes** : implémenter `SaveStorage` côté serveur (Node + SQLite)
7. Animations walk/combat, portraits, sons
