import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Habit } from './TypesAndProps';

const { handleHabitData } = vi.hoisted(() => ({ handleHabitData: vi.fn() }));
vi.mock('./Storage', () => ({
  HabitStorageWrapper: {
    handleHabitData,
    refreshWidgets: vi.fn(),
  },
}));

import { HabitEntity } from './HabitEntity';

const makeHabit = (overrides: Partial<Habit.Habit> = {}): Habit.Habit => ({
  id: 'habit-1',
  name: 'Read',
  type: 'quantity',
  goal: 10,
  bgColor: '#fff',
  quantity: 0,
  history: {},
  ...overrides,
});

describe('HabitEntity', () => {
  beforeEach(() => handleHabitData.mockReset());

  it('whitelists updates and uses fresh stored history', async () => {
    const stored = makeHabit({
      history: { '2026-08-13': { quantity: 4, goal: 10, note: 'fresh' } },
    });
    const data = { habits: [stored] };
    handleHabitData.mockResolvedValueOnce(data).mockResolvedValueOnce(data);
    const entity = new HabitEntity(makeHabit());

    await entity.update({
      dateString: '2026-08-13',
      quantity: 5,
      widget: { assignments: [{ type: 'small1', order: 1 }] },
      history: {
        '2026-08-13': { quantity: 5, goal: 10, note: undefined },
      },
    });

    expect(data.habits[0]).not.toHaveProperty('dateString');
    expect(data.habits[0]).not.toHaveProperty('widget');
    expect(data.habits[0].widgets?.assignments).toHaveLength(1);
    expect(data.habits[0].history['2026-08-13'].note).toBe('fresh');
  });

  it('returns and emits the entity that was actually stored', async () => {
    const data: Habit.Data = { habits: [] };
    handleHabitData.mockResolvedValueOnce(data).mockResolvedValueOnce(data);
    const emissions: Habit.Habit[][] = [];
    const subscription = HabitEntity.getHabits$().subscribe(value => emissions.push(value));

    const created = await HabitEntity.create(makeHabit({ id: '', listOrder: undefined }));

    expect(created.id).not.toBe('');
    expect(created.id).toBe(data.habits[0].id);
    expect(emissions.at(-1)?.[0].id).toBe(created.id);
    subscription.unsubscribe();
  });

  it('propagates linked-habit effects on increment and cleans up links on delete', async () => {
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
    });
    const data: Habit.Data = { habits: [coffee, water] };
    let savedData: Habit.Data | undefined;
    handleHabitData.mockImplementation(async (action: string, payload?: Habit.Data) => {
      if (action === 'load') return savedData ?? data;
      savedData = payload;
      return payload;
    });

    const entity = new HabitEntity(coffee);
    const affected = await entity.increment(1, '2026-08-13');

    expect(affected).toHaveLength(1);
    expect(affected[0]).toMatchObject({ habitId: 'water', delta: 8, newQuantity: 8 });
    expect(savedData?.habits.find(h => h.id === 'water')?.history['2026-08-13'].quantity).toBe(8);

    await HabitEntity.delete('water');
    expect(savedData?.habits).toHaveLength(1);
    expect(savedData?.habits[0].effects).toBeUndefined();
  });

  it('rolls back optimistic state when persistence fails', async () => {
    const stored = makeHabit({ id: 'read', quantity: 2, history: { '2026-08-13': { quantity: 2, goal: 10 } } });
    const data: Habit.Data = { habits: [stored] };
    handleHabitData
      .mockResolvedValueOnce(data)
      .mockRejectedValueOnce(new Error('disk full'));

    const emissions: Habit.Habit[][] = [];
    const sub = HabitEntity.getHabits$().subscribe(v => emissions.push(v));
    const entity = new HabitEntity(stored);

    await expect(entity.setValueForDate(5, '2026-08-13')).rejects.toThrow('disk full');
    expect(emissions.at(-1)?.[0].history['2026-08-13'].quantity).toBe(2);
    expect(entity.history['2026-08-13'].quantity).toBe(2);
    sub.unsubscribe();
  });

  it('preserves past historical goals when editing a habit default goal', async () => {
    const existing = makeHabit({
      id: 'water',
      goal: 8,
      history: {
        '2025-01-01': { quantity: 8, goal: 8 },
      },
    });
    const data: Habit.Data = { habits: [existing] };
    handleHabitData.mockResolvedValueOnce(data).mockResolvedValueOnce(data);

    await HabitEntity.create({ ...existing, goal: 12 });
    expect(data.habits[0].goal).toBe(12);
    expect(data.habits[0].history['2025-01-01'].goal).toBe(8);
  });

  it('updates listOrder using id-order pairs', async () => {
    const a = makeHabit({ id: 'a', listOrder: 1 });
    const b = makeHabit({ id: 'b', listOrder: 2 });
    let saved: Habit.Data | undefined;
    handleHabitData.mockImplementation(async (action: string, payload?: Habit.Data) => {
      if (action === 'load') return { habits: [a, b] };
      saved = payload;
      return payload;
    });

    await HabitEntity.updateListOrder([
      { id: 'b', listOrder: 1 },
      { id: 'a', listOrder: 2 },
    ]);

    expect(saved?.habits.find(h => h.id === 'b')?.listOrder).toBe(1);
    expect(saved?.habits.find(h => h.id === 'a')?.listOrder).toBe(2);
  });
});
