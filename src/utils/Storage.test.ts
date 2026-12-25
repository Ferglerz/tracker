import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const widgetSyncMocks = vi.hoisted(() => ({
  getItem: vi.fn(),
  setItem: vi.fn(),
  removeItem: vi.fn(),
  reloadAllTimelines: vi.fn(),
  reloadTimelines: vi.fn(),
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => false, getPlatform: () => 'web' },
  registerPlugin: () => widgetSyncMocks,
}));

import {
  computeWidgetFingerprint,
  HabitStorage,
  mergeHabitData,
  migrateHabitData,
} from './Storage';
import { NativeStorageStrategy } from './NativeStorageStrategy';
import type { Habit, StorageStrategy } from './TypesAndProps';

const habit = (name: string, overrides: Partial<Habit.Habit> = {}): Habit.Habit => ({
  id: name,
  name,
  type: 'checkbox',
  goal: 1,
  bgColor: '#fff',
  quantity: 0,
  history: {},
  ...overrides,
});

function makeStorage(strategy: StorageStrategy, isNativeIOS = false): HabitStorage {
  const storage = Object.create(HabitStorage.prototype) as HabitStorage;
  Object.assign(storage, {
    storage: strategy,
    isNativeIOS,
    habitCache: null,
    settingsCache: null,
    lastPersistedRevision: 0,
    lastWidgetFingerprint: null,
    saveDebounceTimer: null,
    saveWaiters: [],
    DEBOUNCE_MS: 300,
  });
  return storage;
}

describe('HabitStorage', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Object.values(widgetSyncMocks).forEach(mock => mock.mockReset());
    widgetSyncMocks.reloadAllTimelines.mockResolvedValue({ results: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('migrates legacy data without dropping unknown fields', () => {
    const migrated = migrateHabitData({
      habits: [{ id: 'a', name: 'A', type: 'checkbox', legacy: 'kept' }],
      legacyRoot: true,
    });

    expect(migrated.schemaVersion).toBe(1);
    expect(migrated.revision).toBe(0);
    expect(migrated.habits[0]).toMatchObject({
      id: 'a',
      history: {},
      quantity: 0,
      frequency: 'daily',
      legacy: 'kept',
    });
    expect((migrated as unknown as Record<string, unknown>).legacyRoot).toBe(true);
  });

  it('rejects unsupported future schemas', () => {
    expect(() => migrateHabitData({ habits: [], schemaVersion: 2 }))
      .toThrow('Unsupported habit data schema version');
  });

  it('validates and sanitizes habit effects during migration', () => {
    const migrated = migrateHabitData({
      habits: [
        {
          id: 'coffee',
          name: 'Coffee',
          type: 'quantity',
          effects: [
            { targetHabitId: 'water', amount: 8 },
            { targetHabitId: 'coffee', amount: 1 },
            { targetHabitId: 'ignored', amount: 0 },
          ],
        },
      ],
    });
    expect(migrated.habits[0].effects).toEqual([{ targetHabitId: 'water', amount: 8 }]);

    expect(() =>
      migrateHabitData({
        habits: [{ id: 'coffee', name: 'Coffee', type: 'quantity', effects: 'bad' }],
      }),
    ).toThrow('Stored effects at index 0 are invalid');
  });

  it('discards pending stale cache during foreground refresh', async () => {
    const strategy: StorageStrategy = {
      save: vi.fn().mockResolvedValue(undefined),
      load: vi.fn().mockResolvedValue({ habits: [habit('widget')], revision: 2 }),
      clear: vi.fn().mockResolvedValue(undefined),
    };
    const storage = makeStorage(strategy);
    const pendingSave = storage.save({ habits: [habit('stale')] });
    const rejectedSave = expect(pendingSave).rejects.toThrow('superseded by storage refresh');
    await Promise.resolve();
    await storage.refresh();

    await rejectedSave;
    expect(strategy.save).not.toHaveBeenCalled();
    expect((await storage.load()).habits[0].name).toBe('widget');
  });

  it('surfaces debounced persistence failures and clears timer', async () => {
    const strategy: StorageStrategy = {
      save: vi.fn().mockRejectedValue(new Error('disk full')),
      load: vi.fn().mockResolvedValue(null),
      clear: vi.fn().mockResolvedValue(undefined),
    };
    const storage = makeStorage(strategy);
    const saving = storage.save({ habits: [habit('a')] });
    const rejectedSave = expect(saving).rejects.toThrow('Failed to save habit data: disk full');
    await Promise.resolve();
    await vi.runAllTimersAsync();

    await rejectedSave;
    expect((storage as unknown as { saveDebounceTimer: unknown }).saveDebounceTimer).toBeNull();
  });

  it('merges newer widget updates instead of clobbering on concurrent iOS saves', async () => {
    const today = '2026-08-13';
    const localData: Habit.Data = {
      revision: 1,
      habits: [
        habit('water', {
          type: 'quantity',
          goal: 8,
          quantity: 2,
          history: {
            [today]: { quantity: 2, goal: 8, note: 'morning log', updatedAt: 1000 },
          },
        }),
        habit('read', {
          type: 'checkbox',
          quantity: 1,
          history: {
            [today]: { quantity: 1, goal: 1, updatedAt: 3000 },
          },
        }),
      ],
    };
    const remoteWidgetData: Habit.Data = {
      revision: 2,
      habits: [
        habit('water', {
          type: 'quantity',
          goal: 8,
          quantity: 5,
          history: {
            [today]: { quantity: 5, goal: 8, updatedAt: 2500 },
          },
        }),
        habit('read', {
          type: 'checkbox',
          quantity: 0,
          history: {
            [today]: { quantity: 0, goal: 1, updatedAt: 500 },
          },
        }),
      ],
    };

    const merged = mergeHabitData(localData, remoteWidgetData, today);
    expect(merged.revision).toBe(2);
    // Remote widget tap on water was newer -> wins quantity, preserves local note!
    expect(merged.habits[0].quantity).toBe(5);
    expect(merged.habits[0].history[today]).toMatchObject({
      quantity: 5,
      note: 'morning log',
      updatedAt: 2500,
    });
    // Local edit on read was newer -> preserved!
    expect(merged.habits[1].quantity).toBe(1);
    expect(merged.habits[1].history[today].quantity).toBe(1);
  });

  it('skips iOS reloadAllTimelines on note-only edits to preserve widget budget', async () => {
    const initial: Habit.Data = {
      revision: 1,
      habits: [
        habit('water', {
          type: 'quantity',
          goal: 8,
          quantity: 3,
          history: { '2026-08-13': { quantity: 3, goal: 8, note: '' } },
        }),
      ],
    };
    let disk: unknown = initial;
    const strategy: StorageStrategy = {
      load: vi.fn().mockImplementation(async () => disk),
      save: vi.fn().mockImplementation(async (_k, val) => { disk = val; }),
      clear: vi.fn().mockResolvedValue(undefined),
    };
    const storage = makeStorage(strategy, true);
    await storage.load();

    // Note-only edit produces identical widget fingerprint -> no timeline reload
    const noteOnly: Habit.Data = {
      ...initial,
      habits: [
        {
          ...initial.habits[0],
          history: { '2026-08-13': { quantity: 3, goal: 8, note: 'felt great!' } },
        },
      ],
    };
    expect(computeWidgetFingerprint(initial)).toBe(computeWidgetFingerprint(noteOnly));

    const save1 = storage.save(noteOnly);
    await vi.runAllTimersAsync();
    await save1;
    expect(widgetSyncMocks.reloadAllTimelines).not.toHaveBeenCalled();

    // Quantity change triggers timeline reload
    const qtyChange: Habit.Data = {
      ...noteOnly,
      habits: [
        {
          ...noteOnly.habits[0],
          quantity: 4,
          history: { '2026-08-13': { quantity: 4, goal: 8, note: 'felt great!' } },
        },
      ],
    };
    const save2 = storage.save(qtyChange);
    await vi.runAllTimersAsync();
    await save2;
    expect(widgetSyncMocks.reloadAllTimelines).toHaveBeenCalledTimes(1);
  });
});

describe('NativeStorageStrategy', () => {
  beforeEach(() => {
    Object.values(widgetSyncMocks).forEach(mock => mock.mockReset());
  });

  it('returns null cleanly on missing keys instead of rejecting fresh installs', async () => {
    const native = new NativeStorageStrategy('group.io.ionic.tracker');

    widgetSyncMocks.getItem.mockResolvedValueOnce({ results: null });
    await expect(native.load('habitData')).resolves.toBeNull();

    widgetSyncMocks.getItem.mockRejectedValueOnce(new Error('Could not get item'));
    await expect(native.load('settings')).resolves.toBeNull();
  });
});
