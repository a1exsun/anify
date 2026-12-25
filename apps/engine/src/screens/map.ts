// src/screens/map.ts — Map/travel screen (three-tier: universe → world → area)

import { ScreenFSM } from './base.ts';
import type { ActionResult, GameContext } from '../interfaces.ts';
import type { Realm, Region } from '../types/world-metadata.ts';
import { resolveWorldDefaultAreaId } from '../app/world/resolveWorldDefaultArea.ts';

class MapScreenFSM extends ScreenFSM {
  readonly name = 'map';
  readonly description = 'Read-only universe / realm / region / location map';
  readonly actions = ['worlds', 'realms', 'regions', 'show', 'info'];
  readonly webRoute = "MapPanel — openPanel('map')";

  protected readonly actionMap: Record<string, string> = {
    worlds: 'handleWorlds',
    realms: 'handleRealms',
    regions: 'handleRegions',
    show: 'handleShow',
    info: 'handleInfo',
  };

  handleWorlds(ctx: GameContext): ActionResult {
    return showWorlds(ctx);
  }

  handleRealms(ctx: GameContext): ActionResult {
    return showRealms(ctx);
  }

  handleRegions(ctx: GameContext, args: string[]): ActionResult {
    return showRegions(ctx, args[0]);
  }

  handleShow(ctx: GameContext, args: string[]): ActionResult {
    return showMap(ctx, args[0]);
  }

  handleInfo(ctx: GameContext, args: string[]): ActionResult {
    return showInfo(ctx, args[0]);
  }
}

export const mapScreen = new MapScreenFSM();

function getCurrentRealm(ctx: GameContext): Realm | undefined {
  const realms = ctx.world.realms;
  if (!realms) return undefined;
  const currentAreaId = ctx.save.currentAreaId ?? resolveWorldDefaultAreaId(ctx.world);
  const currentArea = ctx.world.areas.find((a) => a.id === currentAreaId);
  if (!currentArea?.realmId) return undefined;
  return realms.find((r) => r.id === currentArea.realmId);
}

function getRealmAreas(ctx: GameContext, realmId: string) {
  return ctx.world.areas.filter((a) => a.realmId === realmId);
}

function getAllRegions(ctx: GameContext): Region[] {
  return ctx.world.regions ?? [];
}

function getCurrentRegion(ctx: GameContext): Region | undefined {
  const currentAreaId = ctx.save.currentAreaId ?? resolveWorldDefaultAreaId(ctx.world);
  const area = ctx.world.areas.find((entry) => entry.id === currentAreaId);
  if (!area) return undefined;
  const regions = getAllRegions(ctx);
  return regions.find((region) => region.id === area.regionId);
}

function getRegionAreas(ctx: GameContext, regionId: string) {
  const regions = getAllRegions(ctx);
  const region = regions.find((entry) => entry.id === regionId);
  if (!region) return [];
  return ctx.world.areas.filter((area) => area.regionId === regionId);
}

function showMapHierarchy(ctx: GameContext): ActionResult {
  const { save } = ctx;
  const currentAreaId = save.currentAreaId ?? resolveWorldDefaultAreaId(ctx.world);
  const currentArea = ctx.world.areas.find((entry) => entry.id === currentAreaId);
  const currentRealm = getCurrentRealm(ctx);
  const currentRegion = getCurrentRegion(ctx);
  const realms = ctx.world.realms ?? [];
  const regions = getAllRegions(ctx);

  const lines: string[] = ['=== Multi-Layer Map ===', ''];

  lines.push('Universe:', `  ${ctx.worldId}: ${ctx.world.world.name} [CURRENT]`);

  lines.push('');
  lines.push(`Current: ${ctx.world.world.name} / ${currentRealm?.name ?? 'N/A'} / ${currentRegion?.name ?? 'N/A'} / ${currentArea?.name ?? currentAreaId}`);
  lines.push('');

  if (realms.length === 0) {
    lines.push('Locations:');
    for (const area of ctx.world.areas) {
      const isCurrent = area.id === currentAreaId;
      const visited = save.visitedAreas.includes(area.id);
      const marker = isCurrent ? ' [HERE]' : '';
      const status = visited ? '' : ' (unexplored)';
      const locked = !area.unlocked ? ' [LOCKED]' : '';
      lines.push(`  ${area.id}: ${area.name} (${area.type}, danger: ${area.dangerLevel})${marker}${status}${locked}`);
    }
    lines.push('', 'Use "map.info <areaId>" for details.');
    return { success: true, message: lines.join('\n'), stateChanged: false };
  }

  lines.push('Realms / Regions / Locations:');
  for (const realm of realms) {
    const realmIsHere = realm.id === currentRealm?.id;
    const realmHereMarker = realmIsHere ? ' [HERE]' : '';
    const realmLocked = realm.accessible ? '' : ' [LOCKED]';
    lines.push(`  ◆ ${realm.name} ${realm.icon}${realmHereMarker}${realmLocked}`);

    if (!realm.accessible) {
      lines.push(`    Requirements: ${realm.requirements.join(', ') || 'unknown'}`);
      continue;
    }

    const realmRegions = regions.filter((region) => region.realmId === realm.id);
    if (realmRegions.length === 0) {
      lines.push('    (No regions configured)');
      continue;
    }

    for (const region of realmRegions) {
      const regionIsHere = region.id === currentRegion?.id;
      const regionHereMarker = regionIsHere ? ' [HERE]' : '';
      const regionLocked = region.unlocked === false ? ' [LOCKED]' : '';
      lines.push(`    - ${region.id}: ${region.name}${regionHereMarker}${regionLocked}`);

      const areas = getRegionAreas(ctx, region.id);
      for (const area of areas) {
        const isCurrent = area.id === currentAreaId;
        const visited = save.visitedAreas.includes(area.id);
        const marker = isCurrent ? ' [HERE]' : '';
        const status = visited ? '' : ' (unexplored)';
        const locked = !area.unlocked ? ' [LOCKED]' : '';
        lines.push(`      · ${area.id}: ${area.name} (${area.type}, danger: ${area.dangerLevel})${marker}${status}${locked}`);
      }
    }
  }

  lines.push('', 'Use "map.show <realmId|regionId>" for a focused map or "map.info <id>" for details.');
  return { success: true, message: lines.join('\n'), stateChanged: false };
}

function showWorlds(ctx: GameContext): ActionResult {
  return showMapHierarchy(ctx);
}

function showRealms(ctx: GameContext): ActionResult {
  const realms = ctx.world.realms;
  if (!realms || realms.length === 0) {
    return { success: true, message: 'No realms in this world. Use "map.show" to view areas.', stateChanged: false };
  }

  const currentRealm = getCurrentRealm(ctx);
  const allRegions = getAllRegions(ctx);
  const lines = [`=== ${ctx.world.world.name} World Map ===`, ''];

  for (const realm of realms) {
    const isHere = currentRealm?.id === realm.id;
    if (realm.accessible) {
      const regionCount = allRegions.filter((region) => region.realmId === realm.id).length;
      const areaCount = getRealmAreas(ctx, realm.id).length;
      const hereMarker = isHere ? ' [HERE]' : '';
      const areaLabel = areaCount === 1 ? '1 location' : `${areaCount} locations`;
      const regionLabel = regionCount === 1 ? '1 region' : `${regionCount} regions`;
      lines.push(`  \u25C6 ${realm.name} ${realm.icon}${hereMarker} \u2014 ${regionLabel}, ${areaLabel}`);
    } else {
      const reqText = realm.requirements[0] ?? '\u5C1A\u672A\u5F00\u653E';
      lines.push(`  \u25C7 ${realm.name} ${realm.icon} [???] \u2014 ${reqText}`);
    }
  }

  lines.push('', 'Use "map.regions <realmId>" to view regions.');

  return { success: true, message: lines.join('\n'), stateChanged: false };
}

function showRegions(ctx: GameContext, realmIdArg?: string): ActionResult {
  const realms = ctx.world.realms;
  if (!realms || realms.length === 0) {
    return { success: false, message: 'World metadata invalid: realms are required.', stateChanged: false };
  }
  const currentRealmId = getCurrentRealm(ctx)?.id;
  const targetRealmId = realmIdArg ?? currentRealmId;
  if (!targetRealmId) {
    return { success: false, message: 'Current area is not bound to any realm.', stateChanged: false };
  }
  const realm = realms.find((entry) => entry.id === targetRealmId);
  if (!realm) {
    return { success: false, message: `Realm "${targetRealmId}" not found.`, stateChanged: false };
  }
  if (!realm.accessible) {
    return { success: false, message: `Realm "${realm.name}" is not accessible. ${realm.requirements[0] ?? ''}`, stateChanged: false };
  }

  const regions = getAllRegions(ctx).filter((region) => region.realmId === realm.id);
  const lines = [`=== ${realm.name} Region Map ===`, ''];
  for (const region of regions) {
    const areaCount = getRegionAreas(ctx, region.id).length;
    const label = areaCount === 1 ? '1 location' : `${areaCount} locations`;
    const locked = region.unlocked === false ? ' [LOCKED]' : '';
    lines.push(`  ${region.id}: ${region.name}${locked} — ${label}`);
  }
  lines.push('', 'Use "map.show <regionId>" to view locations, "map.info <regionId>" for details.');
  return { success: true, message: lines.join('\n'), stateChanged: false };
}

function showMap(ctx: GameContext, regionOrRealmIdArg?: string): ActionResult {
  if (!regionOrRealmIdArg) {
    return showMapHierarchy(ctx);
  }

  const { save } = ctx;
  const currentId = save.currentAreaId ?? resolveWorldDefaultAreaId(ctx.world);
  const regions = getAllRegions(ctx);
  const realms = ctx.world.realms ?? [];

  const targetRegionId = regionOrRealmIdArg;

  const matchedRealm = realms.find((realm) => realm.id === targetRegionId);
  if (matchedRealm) {
    return showRegions(ctx, matchedRealm.id);
  }

  const region = regions.find((entry) => entry.id === targetRegionId);
  if (!region) {
    const available = regions.map((entry) => entry.id).join(', ');
    return { success: false, message: `Region "${targetRegionId}" not found. Available: ${available}`, stateChanged: false };
  }

  if (region.unlocked === false) {
    return { success: false, message: `Region "${region.name}" is locked. ${region.requirements[0] ?? ''}`, stateChanged: false };
  }

  const areas = getRegionAreas(ctx, region.id);
  const lines = [`=== ${region.name} Location Map ===`, ''];
  for (const area of areas) {
    const isCurrent = area.id === currentId;
    const visited = save.visitedAreas.includes(area.id);
    const marker = isCurrent ? ' [HERE]' : '';
    const status = visited ? '' : ' (unexplored)';
    const locked = !area.unlocked ? ' [LOCKED]' : '';
    lines.push(`  ${area.id}: ${area.name} (${area.type}, danger: ${area.dangerLevel})${marker}${status}${locked}`);
  }
  lines.push('', 'Use "map.info <areaId>" for details.');
  return { success: true, message: lines.join('\n'), stateChanged: false };
}

function showInfo(ctx: GameContext, id: string | undefined): ActionResult {
  if (!id) {
    return { success: false, message: 'Usage: map.info <areaId|regionId|realmId>', stateChanged: false };
  }

  const realms = ctx.world.realms;
  if (realms) {
    const realm = realms.find((r) => r.id === id);
    if (realm) {
      return showRealmInfo(ctx, realm);
    }
  }

  const regions = getAllRegions(ctx);
  const region = regions.find((entry) => entry.id === id);
  if (region) {
    return showRegionInfo(ctx, region);
  }

  const area = ctx.world.areas.find((a) => a.id === id);
  if (!area) {
    return { success: false, message: `"${id}" not found as area, region, or realm.`, stateChanged: false };
  }

  const lines = [
    `=== ${area.name} ===`,
    `Type: ${area.type}  Danger: ${area.dangerLevel}${area.levelRange ? `  Levels: ${area.levelRange}` : ''}`,
    `Connected: ${area.connectedAreas.join(', ') || 'none'}`,
    `Unlocked: ${area.unlocked ? 'yes' : 'no'}`,
  ];

  if (area.realmId) {
    const realm = realms?.find((r) => r.id === area.realmId);
    if (realm) {
      lines.push(`Realm: ${realm.name}`);
    }
  }

  return { success: true, message: lines.join('\n'), stateChanged: false };
}

function showRealmInfo(ctx: GameContext, realm: Realm): ActionResult {
  const regions = getAllRegions(ctx).filter((entry) => entry.realmId === realm.id);
  const regionNames = regions.map((entry) => entry.name).join(', ') || 'none';

  const lines = [
    `=== ${realm.name} ${realm.icon} ===`,
    realm.description,
    `Accessible: ${realm.accessible ? 'yes' : 'no'}`,
  ];

  if (realm.accessible) {
    lines.push(`Regions: ${regionNames}`);
    if (realm.defaultAreaId) {
      lines.push(`Default location: ${realm.defaultAreaId}`);
    }
    if (realm.connectedRealms.length > 0) {
      lines.push(`Connected realms: ${realm.connectedRealms.join(', ')}`);
    }
  } else {
    lines.push(`Requirements: ${realm.requirements.join(', ') || 'unknown'}`);
  }

  return { success: true, message: lines.join('\n'), stateChanged: false };
}

function showRegionInfo(ctx: GameContext, region: Region): ActionResult {
  const areas = getRegionAreas(ctx, region.id);
  const locationNames = areas.map((area) => area.name).join(', ') || 'none';
  const lines = [
    `=== ${region.name} ===`,
    region.description ?? 'No description.',
    `Realm: ${region.realmId}`,
    `Unlocked: ${region.unlocked ? 'yes' : 'no'}`,
    `Locations: ${locationNames}`,
  ];
  if (region.defaultAreaId) {
    lines.push(`Default location: ${region.defaultAreaId}`);
  }
  if (region.requirements.length > 0) {
    lines.push(`Requirements: ${region.requirements.join(', ')}`);
  }
  return { success: true, message: lines.join('\n'), stateChanged: false };
}
