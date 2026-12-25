import { describe, expect, it } from 'vitest';
import type { Habit } from './TypesAndProps';
import {
  applyHabitChangeWithEffects,
  findCycleTargets,
  formatEffectSummary,
  roundQuantity,
  sanitizeEffects,
  stripDeletedHabitFromEffects,
} from './HabitEffects';

const makeHabit = (overrides: Partial<Habit.Habit> = {}): Habit.Habit => ({
  id: 'h1',
  name: 'Habit',
  type: 'quantity',
  goal: 10,
  bgColor: '#657c9a',
  quantity: 0,
  history: {},
  ...overrides,
});

describe('HabitEffects', () => {
  it('propagates coffee cup increments and decrements to water on the same date', () => {
    const coffee = makeHabit({
      id: 'coffee',
      name: 'Coffee',
      unit: 'cups',
      goal: 3,
      effects: [{ targetHabitId: 'water', amount: 8 }],
    });
    const water = makeHabit({
      id: 'water',
      name: 'Water',
      unit: 'oz',
      goal: 64,
      quantity: 16,
      history: { '2026-08-13': { quantity: 16, goal: 64, note: 'morning' } },
    });

    // +1 cup coffee -> +8 oz water
    const afterAdd = applyHabitChangeWithEffects(
      [coffee, water],
      'coffee',
      '2026-08-13',
      1,
      '2026-08-13',
    );
    expect(afterAdd.habits[0].quantity).toBe(1);
    expect(afterAdd.habits[1].quantity).toBe(24);
    expect(afterAdd.habits[1].history['2026-08-13']).toEqual({
      quantity: 24,
      goal: 64,
      note: 'morning',
      updatedAt: expect.any(Number),
    });
    expect(afterAdd.affected).toEqual([
      {
        habitId: 'water',
        habitName: 'Water',
        unit: 'oz',
        type: 'quantity',
        delta: 8,
        newQuantity: 24,
      },
    ]);

    // -1 cup coffee -> -8 oz water
    const afterUndo = applyHabitChangeWithEffects(
      afterAdd.habits,
      'coffee',
      '2026-08-13',
      0,
      '2026-08-13',
    );
    expect(afterUndo.habits[0].quantity).toBe(0);
    expect(afterUndo.habits[1].quantity).toBe(16);

    // Attempting to decrement coffee below 0 must NOT subtract from water
    const afterZeroClamp = applyHabitChangeWithEffects(
      afterUndo.habits,
      'coffee',
      '2026-08-13',
      -1,
      '2026-08-13',
    );
    expect(afterZeroClamp.actualDelta).toBe(0);
    expect(afterZeroClamp.affected).toEqual([]);
    expect(afterZeroClamp.habits[1].quantity).toBe(16);
  });

  it('handles fractional multipliers without floating-point drift', () => {
    const espresso = makeHabit({
      id: 'espresso',
      name: 'Espresso',
      unit: 'shots',
      effects: [{ targetHabitId: 'water', amount: 0.1 }],
    });
    const water = makeHabit({
      id: 'water',
      name: 'Water',
      unit: 'L',
      quantity: 0.2,
      history: { '2026-08-13': { quantity: 0.2, goal: 2 } },
    });

    const result = applyHabitChangeWithEffects(
      [espresso, water],
      'espresso',
      '2026-08-13',
      1,
      '2026-08-13',
    );
    expect(result.habits[1].quantity).toBe(0.3);
    expect(roundQuantity(0.1 + 0.2)).toBe(0.3);
  });

  it('supports negative effects and clamps target at zero', () => {
    const coffee = makeHabit({
      id: 'coffee',
      name: 'Coffee',
      effects: [{ targetHabitId: 'water', amount: -8 }],
    });
    const water = makeHabit({
      id: 'water',
      name: 'Water',
      quantity: 4,
      history: { '2026-08-13': { quantity: 4, goal: 64 } },
    });

    const result = applyHabitChangeWithEffects(
      [coffee, water],
      'coffee',
      '2026-08-13',
      1,
      '2026-08-13',
    );
    expect(result.habits[1].quantity).toBe(0);
    expect(result.affected[0].delta).toBe(-4);
  });

  it('supports checkbox source to quantity target and quantity source to checkbox target', () => {
    const workout = makeHabit({
      id: 'workout',
      name: 'Gym',
      type: 'checkbox',
      goal: 1,
      effects: [{ targetHabitId: 'active-min', amount: 45 }],
    });
    const activeMin = makeHabit({
      id: 'active-min',
      name: 'Active Minutes',
      unit: 'min',
      goal: 30,
      effects: [{ targetHabitId: 'moved-today', amount: 1 }],
    });
    const movedToday = makeHabit({
      id: 'moved-today',
      name: 'Moved Today',
      type: 'checkbox',
      goal: 1,
    });

    // Checking Gym -> +45 min Active Minutes -> checks Moved Today (transitive chain!)
    const checked = applyHabitChangeWithEffects(
      [workout, activeMin, movedToday],
      'workout',
      '2026-08-13',
      1,
      '2026-08-13',
    );
    expect(checked.habits[1].quantity).toBe(45);
    expect(checked.habits[2].quantity).toBe(1);
    expect(checked.affected.map(a => a.habitId)).toEqual(['active-min', 'moved-today']);

    // Decrementing Active Minutes from 45 -> 30 keeps Moved Today checked
    const partialDec = applyHabitChangeWithEffects(
      checked.habits,
      'active-min',
      '2026-08-13',
      30,
      '2026-08-13',
    );
    expect(partialDec.habits[2].quantity).toBe(1);

    // Unchecking Gym from 1 -> 0 subtracts 45 min (clamped to 0) -> unchecks Moved Today
    const unchecked = applyHabitChangeWithEffects(
      checked.habits,
      'workout',
      '2026-08-13',
      0,
      '2026-08-13',
    );
    expect(unchecked.habits[1].quantity).toBe(0);
    expect(unchecked.habits[2].quantity).toBe(0);
  });

  it('terminates safely on cyclic links without double-applying', () => {
    const a = makeHabit({
      id: 'a',
      name: 'A',
      effects: [{ targetHabitId: 'b', amount: 2 }],
    });
    const b = makeHabit({
      id: 'b',
      name: 'B',
      effects: [{ targetHabitId: 'a', amount: 3 }],
    });

    const result = applyHabitChangeWithEffects([a, b], 'a', '2026-08-13', 1, '2026-08-13');
    expect(result.habits[0].quantity).toBe(1);
    expect(result.habits[1].quantity).toBe(2);
    expect(findCycleTargets('a', [{ targetHabitId: 'b', amount: 2 }], [a, b])).toEqual(['b']);
  });

  it('updates past dates in history without altering today quantity', () => {
    const coffee = makeHabit({
      id: 'coffee',
      name: 'Coffee',
      quantity: 2,
      history: { '2026-08-13': { quantity: 2, goal: 3 } },
      effects: [{ targetHabitId: 'water', amount: 8 }],
    });
    const water = makeHabit({
      id: 'water',
      name: 'Water',
      quantity: 32,
      history: { '2026-08-13': { quantity: 32, goal: 64 } },
    });

    const result = applyHabitChangeWithEffects(
      [coffee, water],
      'coffee',
      '2026-08-12',
      1,
      '2026-08-13',
    );
    expect(result.habits[0].quantity).toBe(2);
    expect(result.habits[1].quantity).toBe(32);
    expect(result.habits[1].history['2026-08-12'].quantity).toBe(8);
  });

  it('sanitizes invalid/self/zero effects and strips deleted habits', () => {
    expect(
      sanitizeEffects(
        [
          { targetHabitId: 'self', amount: 5 },
          { targetHabitId: 'zero', amount: 0 },
          { targetHabitId: 'water', amount: 8 },
          { targetHabitId: 'water', amount: 10 },
        ],
        'self',
      ),
    ).toEqual([{ targetHabitId: 'water', amount: 10 }]);

    const cleaned = stripDeletedHabitFromEffects(
      [makeHabit({ id: 'coffee', effects: [{ targetHabitId: 'water', amount: 8 }] })],
      'water',
    );
    expect(cleaned[0].effects).toBeUndefined();
  });

  it('formats readable effect summaries', () => {
    expect(formatEffectSummary('quantity', 'cup', 'Water', 'quantity', 'oz', 8))
      .toBe('Each 1 cup → +8 oz Water');
    expect(formatEffectSummary('checkbox', undefined, 'Exercise', 'quantity', 'min', 30))
      .toBe('Checking off adds +30 min to Exercise');
  });
});
