import { BOSS_MAP_ID, mapById, randomBattleMapId } from '../data/maps';
import type { MapDef } from '../data/maps';
import { generateBattleMap } from '../data/generatedMap';
import type { RunNode, RunState } from './run';

/** Choisit une fois la carte d'un nœud, sans changer les runs ou combats sauvegardés. */
export function prepareBattleMap(run: RunState, node: RunNode): MapDef {
  const snapshot = run.battle;
  if (snapshot && (snapshot.nodeId !== node.id || (node.mapId && snapshot.mapId !== node.mapId))) {
    throw new Error('La sauvegarde du combat ne correspond pas au nœud en cours.');
  }
  if (node.generatedMap) {
    if (node.mapId !== node.generatedMap.id || (snapshot && snapshot.mapId !== node.generatedMap.id)) {
      throw new Error('La carte générée sauvegardée ne correspond pas au combat.');
    }
    return node.generatedMap;
  }
  if (snapshot) return mapById(snapshot.mapId);
  if (run.generatedMaps) {
    if (node.mapId) throw new Error('La carte générée du combat est manquante.');
    node.generatedMap = generateBattleMap(`generated-${node.id}`, node.type === 'boss');
    node.mapId = node.generatedMap.id;
    return node.generatedMap;
  }
  const mapId = node.type === 'boss' ? BOSS_MAP_ID : node.mapId ?? randomBattleMapId();
  if (node.type !== 'boss') node.mapId = mapId;
  return mapById(mapId);
}
