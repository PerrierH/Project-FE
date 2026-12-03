# Crédits graphiques

Map sprites issus du [FE-Repo](https://github.com/Klokinator/FE-Repo) (Fire Emblem
Resource Repository), un dépôt communautaire de ressources libres d'utilisation
pour les projets Fire Emblem. Merci aux auteurs :

| Fichier | Sprite d'origine | Auteur(s) |
|---|---|---|
| `lord-stand.png` | Lord (M) Roy T1 | Yerek |
| `cavalier-stand.png` | Cavalier (M) Lance | SALVAGED |
| `fighter-stand.png` | Fighter (M) Revamped Axe | Alusq |
| `archer-stand.png` | Archer (M) Improved v2 | Der, topazlight |
| `myrmidon-stand.png` | Myrmidon (M) Shorthaired Sword | Sephie |
| `soldier-stand.png` | Soldier (M) Alt Lance | Alusq |
| `brigand-stand.png` | Brigand (M) Improved +Clothing | Flasuban |
| `greatlord-stand.png` | Great Lord (M) Ephraim Infantry | Topazlight |
| `hero-stand.png` | Hero (M) Brown Shield Sword | Pikmin |
| `wyvern-stand.png` | Wyvern Rider (M) Lance | Flasuban |
| `mage`, `sage`, `cleric`, `bishop` (`-stand.png`, `-walk.png`) | Mage (F) {IS}, Sage (F) Vanilla {IS}, Cleric (F) Serra {IS}, Bishop (F) Serra {IS} | Intelligent Systems (rips) |
| `paladin`, `warrior`, `sniper`, `swordmaster`, `general`, `berserker`, `thief` (`-stand.png`) | classes avancées / voleur (suffixe {IS}) | Intelligent Systems (rips) |

Les variantes `*-enemy.png` sont recolorées (rouge) à partir de ces sprites.

## Cartes

Cartes du **Crap a Snap Pack v3.1** par **Aura Wolf** (rendus FE8, dossier
`Maps/` du FE-Repo). Les grilles de terrain du jeu
([maps.ts](src/data/maps.ts)) sont des transcriptions manuelles de ces images :

- `map-ow12.png` — « Overworld 12 » (la rivière)
- `map-town5.png` — « Town 5 » (le village)
- `map-ow20.png` — « Overworld 20 » (le lac)
- `map-ow3.png` — « Overworld 3 » (la plaine)
- `map-ow11.png` — « Overworld 11 » (les remparts)
- `map-castle5.png` — « Castle 5 » (la salle du trône, carte du boss)

Les fichiers `*-walk.png` (déplacements animés : gauche, bas, haut, 4 images chacun)
proviennent des mêmes auteurs. `tools/prep-walk.ps1` les rend transparents et génère
les variantes `*-walk-enemy.png`.

Usage privé / non commercial. Si le projet est publié un jour, vérifier les
conditions de chaque auteur dans les README du FE-Repo et les créditer.
