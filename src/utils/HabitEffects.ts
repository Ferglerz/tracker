import { Habit } from '@utils/TypesAndProps';

export interface AppliedHabitEffect {
  habitId: string;
  habitName: string;
  unit?: string;
  type: Habit.Type;
  delta: number;
  newQuantity: number;
}

export interface ApplyHabitChangeResult {
  habits: Habit.Habit[];
  updatedSource: Habit.Habit;
  actualDelta: number;
  affected: AppliedHabitEffect[];
}

/**
 * Normalizes floating-point quantities to at most 4 decimal places
 * so increments like 0.1 + 0.2 do not drift into 0.30000000000000004.
 */
export function roundQuantity(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const rounded = Math.round(value * 10000) / 10000;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function formatQuantity(value: number): string {
  return String(roundQuantity(value));
}

export function sanitizeEffects(
  effects: Habit.Effect[] | undefined,
  selfId?: string,
): Habit.Effect[] {
  if (!Array.isArray(effects) || effects.length === 0) return [];

  const byTarget = new Map<string, Habit.Effect>();
  for (const effect of effects) {
    if (!effect || typeof effect.targetHabitId !== 'string') continue;
    const targetHabitId = effect.targetHabitId.trim();
    if (!targetHabitId || targetHabitId === selfId) continue;
    const amount = roundQuantity(effect.amount);
    if (!Number.isFinite(amount) || amount === 0) continue;
    byTarget.set(targetHabitId, { targetHabitId, amount });
  }

  return Array.from(byTarget.values());
}

/**
 * Returns target habit IDs from `proposedEffects` that would create a cycle
 * back to `sourceId` through existing links.
 */
export function findCycleTargets(
  sourceId: string | undefined,
  proposedEffects: Habit.Effect[],
  allHabits: ReadonlyArray<Pick<Habit.Habit, 'id' | 'effects'>>,
): string[] {
  if (!sourceId) return [];

  const adjacency = new Map<string, string[]>();
  for (const habit of allHabits) {
    adjacency.set(
      habit.id,
      (habit.effects ?? []).map(effect => effect.targetHabitId),
    );
  }

  const reachesSource = (startId: string): boolean => {
    const visited = new Set<string>();
    const stack = [startId];
    while (stack.length > 0) {
      const current = stack.pop()!;
      if (current === sourceId) return true;
      if (visited.has(current)) continue;
      visited.add(current);
      const nextTargets = adjacency.get(current);
      if (nextTargets) {
        for (const next of nextTargets) {
          if (!visited.has(next)) stack.push(next);
        }
      }
    }
    return false;
  };

  const cycleTargets: string[] = [];
  for (const effect of proposedEffects) {
    if (effect.targetHabitId === sourceId || reachesSource(effect.targetHabitId)) {
      cycleTargets.push(effect.targetHabitId);
    }
  }
  return cycleTargets;
}

export function stripDeletedHabitFromEffects(
  habits: Habit.Habit[],
  deletedHabitId: string,
): Habit.Habit[] {
  return habits.map(habit => {
    if (!habit.effects || habit.effects.length === 0) return habit;
    const filtered = habit.effects.filter(
      effect => effect.targetHabitId !== deletedHabitId,
    );
    if (filtered.length === habit.effects.length) return habit;
    return {
      ...habit,
      effects: filtered.length > 0 ? filtered : undefined,
    };
  });
}

function normalizeHabitQuantity(type: Habit.Type, value: number): number {
  if (type === 'checkbox') {
    return value > 0 ? 1 : 0;
  }
  return Math.max(0, roundQuantity(value));
}

/**
 * Pure write-time propagation engine.
 * Sets `sourceHabitId`'s quantity on `dateString` to `nextQuantity` (optionally
 * overriding that date's goal), then propagates the resulting actual delta
 * across linked habits using BFS with a visited set to guarantee termination
 * even if cyclic links exist.
 */
export function applyHabitChangeWithEffects(
  habits: Habit.Habit[],
  sourceHabitId: string,
  dateString: string,
  nextQuantity: number,
  today: string,
  goalOverride?: number,
): ApplyHabitChangeResult {
  const sourceIndex = habits.findIndex(h => h.id === sourceHabitId);
  if (sourceIndex === -1) {
    throw new Error('Habit not found in storage');
  }

  const nextHabits = habits.slice();
  const sourceHabit = nextHabits[sourceIndex];
  const sourceHistory = sourceHabit.history ?? {};
  const sourceEntry = sourceHistory[dateString];
  const oldSourceQty = sourceEntry?.quantity ?? 0;
  const clampedSourceQty = normalizeHabitQuantity(sourceHabit.type, nextQuantity);
  const actualDelta = roundQuantity(clampedSourceQty - oldSourceQty);
  const resolvedGoal = goalOverride !== undefined
    ? goalOverride
    : (sourceEntry?.goal ?? sourceHabit.goal ?? 0);

  const nowMs = Date.now();
  const updatedSource: Habit.Habit = {
    ...sourceHabit,
    quantity: dateString === today ? clampedSourceQty : (sourceHabit.quantity ?? 0),
    history: {
      ...sourceHistory,
      [dateString]: {
        quantity: clampedSourceQty,
        goal: resolvedGoal,
        note: sourceEntry?.note,
        updatedAt: nowMs,
      },
    },
  };
  nextHabits[sourceIndex] = updatedSource;

  if (actualDelta === 0) {
    return {
      habits: nextHabits,
      updatedSource,
      actualDelta: 0,
      affected: [],
    };
  }

  const indexById = new Map<string, number>();
  nextHabits.forEach((habit, index) => indexById.set(habit.id, index));

  const visited = new Set<string>([sourceHabitId]);
  const queue: Array<{ habitId: string; delta: number; newSourceQty: number }> = [
    { habitId: sourceHabitId, delta: actualDelta, newSourceQty: clampedSourceQty },
  ];
  const affected: AppliedHabitEffect[] = [];

  while (queue.length > 0) {
    const current = queue.shift()!;
    const currentIndex = indexById.get(current.habitId);
    if (currentIndex === undefined) continue;
    const currentHabit = nextHabits[currentIndex];
    const effects = currentHabit.effects;
    if (!effects || effects.length === 0) continue;

    for (const effect of effects) {
      if (!Number.isFinite(effect.amount) || effect.amount === 0) continue;
      if (visited.has(effect.targetHabitId)) continue;

      const targetIndex = indexById.get(effect.targetHabitId);
      if (targetIndex === undefined) continue;

      visited.add(effect.targetHabitId);

      const targetHabit = nextHabits[targetIndex];
      const targetHistory = targetHabit.history ?? {};
      const targetEntry = targetHistory[dateString];
      const targetOldQty = targetEntry?.quantity ?? 0;
      const rawTargetDelta = roundQuantity(current.delta * effect.amount);
      if (rawTargetDelta === 0) continue;

      let targetNewQty: number;
      if (targetHabit.type === 'checkbox') {
        if (rawTargetDelta > 0) {
          targetNewQty = 1;
        } else {
          // Only uncheck target if source dropped to 0 or the link is an inverse/negative rule
          targetNewQty = (current.newSourceQty <= 0 || effect.amount < 0) ? 0 : targetOldQty;
        }
      } else {
        targetNewQty = Math.max(0, roundQuantity(targetOldQty + rawTargetDelta));
      }

      const targetActualDelta = roundQuantity(targetNewQty - targetOldQty);
      if (targetActualDelta === 0) continue;

      const updatedTarget: Habit.Habit = {
        ...targetHabit,
        quantity: dateString === today ? targetNewQty : (targetHabit.quantity ?? 0),
        history: {
          ...targetHistory,
          [dateString]: {
            quantity: targetNewQty,
            goal: targetEntry?.goal ?? targetHabit.goal ?? 0,
            note: targetEntry?.note,
            updatedAt: nowMs,
          },
        },
      };

      nextHabits[targetIndex] = updatedTarget;
      affected.push({
        habitId: updatedTarget.id,
        habitName: updatedTarget.name,
        unit: updatedTarget.unit,
        type: updatedTarget.type,
        delta: targetActualDelta,
        newQuantity: targetNewQty,
      });

      queue.push({
        habitId: updatedTarget.id,
        delta: targetActualDelta,
        newSourceQty: targetNewQty,
      });
    }
  }

  return {
    habits: nextHabits,
    updatedSource,
    actualDelta,
    affected,
  };
}

export function formatEffectSummary(
  sourceType: Habit.Type,
  sourceUnit: string | undefined,
  targetName: string,
  targetType: Habit.Type,
  targetUnit: string | undefined,
  amount: number,
): string {
  const normalized = roundQuantity(amount);
  const absAmount = Math.abs(normalized);
  const sign = normalized >= 0 ? '+' : '-';
  const unitSuffix = targetUnit ? ` ${targetUnit}` : '';

  if (targetType === 'checkbox') {
    const action = normalized >= 0 ? `checks off ${targetName}` : `unchecks ${targetName}`;
    return sourceType === 'checkbox'
      ? `Checking off ${action}`
      : `Logging ${action}`;
  }

  if (sourceType === 'checkbox') {
    const verb = normalized >= 0 ? 'adds' : 'subtracts';
    return `Checking off ${verb} ${sign}${absAmount}${unitSuffix} ${normalized >= 0 ? 'to' : 'from'} ${targetName}`;
  }

  const perLabel = sourceUnit ? `1 ${sourceUnit}` : '+1';
  return `Each ${perLabel} → ${sign}${absAmount}${unitSuffix} ${targetName}`;
}
