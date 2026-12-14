import { DealStrategy } from '@/types';

export interface StrategySwitchValues {
  numberOfUnits: number;
  floorAreaSqm: number;
  monthlyRent: number;
  targetExitPrice: number;
}

export interface StrategySwitchSnapshots {
  nonDevSnapshot: StrategySwitchValues | null;
  devSnapshot: StrategySwitchValues | null;
}

export interface StrategySwitchResolution {
  changed: boolean;
  nextValues: StrategySwitchValues;
  nextSnapshots: StrategySwitchSnapshots;
}

/**
 * Pure strategy-switch state isolation helper for `/analyzer`.
 * Prevents multi-unit Development scheme values (units, floor area, gross rent, GDV)
 * from bleeding into Rental / Flip / BRRRR when toggling strategies, while preserving
 * each mode's values across round-trip switches.
 */
export function resolveStrategySwitchValues(
  prevStrategy: DealStrategy,
  nextStrategy: DealStrategy,
  current: StrategySwitchValues,
  purchasePrice: number,
  snapshots: StrategySwitchSnapshots
): StrategySwitchResolution {
  if (prevStrategy === nextStrategy) {
    return {
      changed: false,
      nextValues: current,
      nextSnapshots: snapshots,
    };
  }

  // Entering Development from Rental / Flip / BRRRR
  if (prevStrategy !== 'Development' && nextStrategy === 'Development') {
    const nextNonDevSnapshot: StrategySwitchValues = { ...current };

    if (snapshots.devSnapshot) {
      return {
        changed: true,
        nextValues: { ...snapshots.devSnapshot },
        nextSnapshots: {
          nonDevSnapshot: nextNonDevSnapshot,
          devSnapshot: snapshots.devSnapshot,
        },
      };
    }

    const nextUnits = current.numberOfUnits < 2 ? 6 : current.numberOfUnits;
    const nextArea =
      current.floorAreaSqm / nextUnits < 24 ? nextUnits * 65 : current.floorAreaSqm;
    const nextExit =
      current.targetExitPrice <= purchasePrice * 1.4
        ? Math.max(current.targetExitPrice, nextUnits * 1_395_000)
        : current.targetExitPrice;
    const nextRent =
      current.monthlyRent < nextUnits * 6_500 ? nextUnits * 9_500 : current.monthlyRent;

    return {
      changed: true,
      nextValues: {
        numberOfUnits: nextUnits,
        floorAreaSqm: nextArea,
        monthlyRent: nextRent,
        targetExitPrice: nextExit,
      },
      nextSnapshots: {
        nonDevSnapshot: nextNonDevSnapshot,
        devSnapshot: snapshots.devSnapshot,
      },
    };
  }

  // Leaving Development for Rental / Flip / BRRRR
  if (prevStrategy === 'Development' && nextStrategy !== 'Development') {
    const nextDevSnapshot: StrategySwitchValues = { ...current };

    if (snapshots.nonDevSnapshot) {
      return {
        changed: true,
        nextValues: { ...snapshots.nonDevSnapshot },
        nextSnapshots: {
          nonDevSnapshot: snapshots.nonDevSnapshot,
          devSnapshot: nextDevSnapshot,
        },
      };
    }

    return {
      changed: false,
      nextValues: current,
      nextSnapshots: {
        nonDevSnapshot: null,
        devSnapshot: nextDevSnapshot,
      },
    };
  }

  // Switching among Rental / Flip / BRRRR
  return {
    changed: false,
    nextValues: current,
    nextSnapshots: snapshots,
  };
}
