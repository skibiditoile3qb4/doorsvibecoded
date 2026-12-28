import * as THREE from 'three';
import { FloorMode, RoomTemplateId } from '../types/game';
import { rnd } from './Rng';

export interface RoomBlueprint {
  doorIndex: number; // The room number entered; its main exit door displays (doorIndex + 1)
  exitDoorNumber: number;
  template: RoomTemplateId;
  label: string;
  isDark: boolean;
  isLocked: boolean;
  hasDupe: boolean;
  dupeFakeNumber?: number;
  hasLeverGate: boolean;
  isHaltRoom: boolean;
  isSeekChase: boolean;
  seekStage: number;
  worldOrigin: THREE.Vector3;
  worldYaw: number;
  exitLocalX: number;
  exitWorldPos: THREE.Vector3;
  exitWorldYaw: number;
  surface: 'wood' | 'tile' | 'wet' | 'metal';
  length: number;
  width: number;
  turnDelta: number;
  rainIntensity: number;
}

const ORDINARY_TEMPLATES: RoomTemplateId[] = [
  'long_hall',
  'turn_left',
  'turn_right',
  'bedroom',
  'twin_dupe',
  'locked_salon',
  'bathroom',
  'storage',
  'dining',
  'library_corridor',
  'dark_hall',
  'basement',
];

export class RoomGenerator {
  private lastTemplate: RoomTemplateId | null = null;
  private haltTriggeredCount = 0;

  public reset(): void {
    this.lastTemplate = null;
    this.haltTriggeredCount = 0;
  }

  /** Room footprints are deliberately large so parties of up to 8 can fit comfortably. */
  public getTemplateDimensions(template: RoomTemplateId): {
    length: number;
    width: number;
    turnDelta: number;
    surface: 'wood' | 'tile' | 'wet' | 'metal';
    label: string;
  } {
    switch (template) {
      case 'reception':
        return { length: 22, width: 18, turnDelta: 0, surface: 'wood', label: 'The Foyer' };
      case 'long_hall':
        return { length: 28, width: 10, turnDelta: 0, surface: 'wood', label: 'Hollow Corridor' };
      case 'turn_left':
        return { length: 14, width: 6, turnDelta: Math.PI / 2, surface: 'wood', label: 'West Wing Bend' };
      case 'turn_right':
        return { length: 14, width: 6, turnDelta: -Math.PI / 2, surface: 'wood', label: 'East Wing Bend' };
      case 'bedroom':
        return { length: 20, width: 14, turnDelta: 0, surface: 'wood', label: 'Guest Suite' };
      case 'twin_dupe':
        return { length: 20, width: 13, turnDelta: 0, surface: 'wood', label: 'Twin Doors Hall' };
      case 'locked_salon':
        return { length: 22, width: 15, turnDelta: 0, surface: 'wood', label: 'Locked Parlor' };
      case 'bathroom':
        return { length: 16, width: 11, turnDelta: 0, surface: 'tile', label: 'Washroom' };
      case 'storage':
        return { length: 20, width: 13, turnDelta: 0, surface: 'wood', label: 'Linen & Storage' };
      case 'dining':
        return { length: 24, width: 16, turnDelta: 0, surface: 'wood', label: 'Banquet Hall' };
      case 'library_corridor':
        return { length: 24, width: 12, turnDelta: 0, surface: 'wood', label: 'Reading Passage' };
      case 'dark_hall':
        return { length: 26, width: 10, turnDelta: 0, surface: 'wood', label: 'Blackout Corridor' };
      case 'basement':
        return { length: 22, width: 12, turnDelta: 0, surface: 'metal', label: 'Boiler Basement' };
      case 'courtyard':
        return { length: 24, width: 18, turnDelta: 0, surface: 'wet', label: 'The Courtyard' };
      case 'seek_corridor':
        return { length: 22, width: 7, turnDelta: 0, surface: 'wood', label: 'Chase Corridor' };
      case 'library_boss':
        return { length: 30, width: 22, turnDelta: 0, surface: 'wood', label: 'The Archive' };
      case 'tallow_shop':
        return { length: 18, width: 12, turnDelta: 0, surface: 'wood', label: "Mr. Tallow's Sundries" };
      case 'greenhouse':
        return { length: 20, width: 14, turnDelta: 0, surface: 'wet', label: 'The Conservatory' };
      case 'door100_electrical':
        return { length: 32, width: 22, turnDelta: 0, surface: 'metal', label: 'The Dynamo Room' };
      case 'mines_tunnel':
        return { length: 22, width: 9, turnDelta: 0, surface: 'metal', label: 'The Deepworks' };
    }
  }

  public selectTemplateForDoor(doorIndex: number, floorMode: FloorMode): {
    template: RoomTemplateId;
    seekStage: number;
    isHalt: boolean;
  } {
    if (floorMode === 'mines_preview') {
      if (doorIndex === 100) return { template: 'reception', seekStage: 0, isHalt: false };
      return { template: 'mines_tunnel', seekStage: 0, isHalt: false };
    }

    if (doorIndex === 0) return { template: 'reception', seekStage: 0, isHalt: false };

    if (floorMode === 'library_practice' && doorIndex === 48) {
      return { template: 'long_hall', seekStage: 0, isHalt: false };
    }
    if (floorMode === 'greenhouse_practice' && doorIndex === 88) {
      return { template: 'long_hall', seekStage: 0, isHalt: false };
    }
    if (floorMode === 'door100_practice' && doorIndex === 98) {
      return { template: 'long_hall', seekStage: 0, isHalt: false };
    }

    if (doorIndex === 49) return { template: 'library_boss', seekStage: 0, isHalt: false };
    if (doorIndex === 50) return { template: 'long_hall', seekStage: 0, isHalt: false };
    if (doorIndex === 51) return { template: 'tallow_shop', seekStage: 0, isHalt: false };

    if (doorIndex === 42) return { template: 'courtyard', seekStage: 0, isHalt: false };

    if (doorIndex >= 34 && doorIndex <= 37) {
      return { template: 'seek_corridor', seekStage: doorIndex - 33, isHalt: false };
    }
    if (doorIndex >= 74 && doorIndex <= 77) {
      return { template: 'seek_corridor', seekStage: doorIndex - 73, isHalt: false };
    }

    if (doorIndex >= 89 && doorIndex <= 98) {
      return { template: 'greenhouse', seekStage: 0, isHalt: false };
    }

    if (doorIndex === 99) {
      return { template: 'door100_electrical', seekStage: 0, isHalt: false };
    }

    const canHalt =
      doorIndex > 12 &&
      doorIndex < 86 &&
      doorIndex !== 33 &&
      doorIndex !== 48 &&
      doorIndex !== 73 &&
      this.haltTriggeredCount < 2;
    if (canHalt && rnd() < 0.065) {
      this.haltTriggeredCount++;
      return { template: 'long_hall', seekStage: 0, isHalt: true };
    }

    const pool = ORDINARY_TEMPLATES.filter((t) => {
      if (t === this.lastTemplate) return false;
      if (t === 'dark_hall' && doorIndex < 4) return false;
      if ((t === 'basement' || t === 'locked_salon' || t === 'twin_dupe') && doorIndex < 2) return false;
      if (
        (t === 'turn_left' || t === 'turn_right') &&
        (doorIndex === 33 || doorIndex === 48 || doorIndex === 73 || doorIndex === 88)
      ) {
        return false;
      }
      return true;
    });

    const picked = pool[Math.floor(rnd() * pool.length)] || 'long_hall';
    this.lastTemplate = picked;
    return { template: picked, seekStage: 0, isHalt: false };
  }

  public createBlueprint(
    doorIndex: number,
    floorMode: FloorMode,
    anchorPos: THREE.Vector3,
    anchorYaw: number
  ): RoomBlueprint {
    const { template, seekStage, isHalt } = this.selectTemplateForDoor(doorIndex, floorMode);
    const dims = this.getTemplateDimensions(template);
    const exitDoorNumber = doorIndex + 1;

    const isGreenhouse = template === 'greenhouse';
    const isDark =
      template === 'dark_hall' ||
      isGreenhouse ||
      template === 'door100_electrical' ||
      template === 'mines_tunnel' ||
      (doorIndex > 6 &&
        !isHalt &&
        template !== 'courtyard' &&
        template !== 'tallow_shop' &&
        template !== 'library_boss' &&
        rnd() < 0.14);

    const isLocked =
      template === 'reception' ||
      template === 'locked_salon' ||
      (template === 'bedroom' && doorIndex > 4 && rnd() < 0.25);

    const hasDupe = template === 'twin_dupe' || (isGreenhouse && doorIndex > 90 && rnd() < 0.35);

    const offset = rnd() < 0.5 ? 1 : -1;
    const dupeFakeNumber = hasDupe ? Math.max(1, exitDoorNumber + (rnd() < 0.5 ? offset : 2)) : undefined;

    const hasLeverGate = template === 'basement';

    let exitLocalX = 0;
    if (dims.turnDelta === 0) {
      if (seekStage === 2 || seekStage === 3) {
        exitLocalX = rnd() < 0.5 ? -1.6 : 1.6;
      } else if (hasDupe) {
        exitLocalX = rnd() < 0.5 ? -2.4 : 2.4;
      }
    }

    let localExit: THREE.Vector3;
    if (dims.turnDelta > 0.1) {
      localExit = new THREE.Vector3(-7, 0, -7);
    } else if (dims.turnDelta < -0.1) {
      localExit = new THREE.Vector3(7, 0, -7);
    } else {
      localExit = new THREE.Vector3(exitLocalX, 0, -dims.length);
    }

    const rotatedExit = localExit.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), anchorYaw);
    const exitWorldPos = anchorPos.clone().add(rotatedExit);
    const exitWorldYaw = anchorYaw + dims.turnDelta;

    return {
      doorIndex,
      exitDoorNumber,
      template,
      label: isHalt ? 'Warped Corridor' : dims.label,
      isDark,
      isLocked,
      hasDupe,
      dupeFakeNumber,
      hasLeverGate,
      isHaltRoom: isHalt,
      isSeekChase: seekStage > 0,
      seekStage,
      worldOrigin: anchorPos.clone(),
      worldYaw: anchorYaw,
      exitLocalX,
      exitWorldPos,
      exitWorldYaw,
      surface: dims.surface,
      length: dims.length,
      width: dims.width,
      turnDelta: dims.turnDelta,
      rainIntensity: template === 'courtyard' ? 0.85 : isGreenhouse ? 1.0 : 0,
    };
  }
}
