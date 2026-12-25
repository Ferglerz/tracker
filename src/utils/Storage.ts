import { Capacitor } from '@capacitor/core';
import { Habit, StorageStrategy, AppSettings } from '@utils/TypesAndProps';
import { IonicStorageStrategy } from '@utils/IonicStorageStrategy';
import { NativeStorageStrategy } from '@utils/NativeStorageStrategy';
import { CONSTANTS } from '@utils/Constants';
import { sanitizeEffects } from '@utils/HabitEffects';
import { WidgetSync } from '@utils/WidgetSyncBridge';

const HABIT_SCHEMA_VERSION = 1;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const localTodayString = (): string => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

export function migrateHabitData(value: unknown): Habit.Data {
  if (value === null || value === undefined) {
    return { habits: [], schemaVersion: HABIT_SCHEMA_VERSION, revision: 0 };
  }
  if (!isRecord(value) || !Array.isArray(value.habits)) {
    throw new Error('Stored habit data has an invalid shape');
  }
  if (
    value.schemaVersion !== undefined &&
    typeof value.schemaVersion !== 'number'
  ) {
    throw new Error('Stored habit data schema version is invalid');
  }
  if (
    typeof value.schemaVersion === 'number' &&
    value.schemaVersion > HABIT_SCHEMA_VERSION
  ) {
    throw new Error(`Unsupported habit data schema version: ${value.schemaVersion}`);
  }
  if (value.revision !== undefined && typeof value.revision !== 'number') {
    throw new Error('Stored habit data revision is invalid');
  }

  const habits = value.habits.map((rawHabit, index) => {
    if (!isRecord(rawHabit)) {
      throw new Error(`Stored habit at index ${index} is invalid`);
    }
    if (
      typeof rawHabit.id !== 'string' ||
      typeof rawHabit.name !== 'string' ||
      (rawHabit.type !== 'checkbox' && rawHabit.type !== 'quantity')
    ) {
      throw new Error(`Stored habit at index ${index} is missing required fields`);
    }
    if (rawHabit.history !== undefined && !isRecord(rawHabit.history)) {
      throw new Error(`Stored history at index ${index} is invalid`);
    }
    if (rawHabit.goal !== undefined && typeof rawHabit.goal !== 'number') {
      throw new Error(`Stored goal at index ${index} is invalid`);
    }
    if (rawHabit.quantity !== undefined && typeof rawHabit.quantity !== 'number') {
      throw new Error(`Stored quantity at index ${index} is invalid`);
    }
    if (
      rawHabit.frequency !== undefined &&
      rawHabit.frequency !== 'daily' &&
      rawHabit.frequency !== 'weekly' &&
      rawHabit.frequency !== 'monthly'
    ) {
      throw new Error(`Stored frequency at index ${index} is invalid`);
    }
    if (rawHabit.effects !== undefined) {
      if (!Array.isArray(rawHabit.effects)) {
        throw new Error(`Stored effects at index ${index} are invalid`);
      }
      for (const rawEffect of rawHabit.effects) {
        if (
          !isRecord(rawEffect) ||
          typeof rawEffect.targetHabitId !== 'string' ||
          typeof rawEffect.amount !== 'number' ||
          !Number.isFinite(rawEffect.amount)
        ) {
          throw new Error(`Stored effects at index ${index} are invalid`);
        }
      }
    }

    const sanitizedEffects = rawHabit.effects !== undefined
      ? sanitizeEffects(rawHabit.effects as Habit.Effect[], rawHabit.id)
      : undefined;

    return {
      ...rawHabit,
      goal: typeof rawHabit.goal === 'number' ? rawHabit.goal : 1,
      quantity: typeof rawHabit.quantity === 'number' ? rawHabit.quantity : 0,
      bgColor: typeof rawHabit.bgColor === 'string'
        ? rawHabit.bgColor
        : 'var(--ion-color-primary)',
      history: rawHabit.history ?? {},
      frequency:
        rawHabit.frequency === 'weekly' || rawHabit.frequency === 'monthly'
          ? rawHabit.frequency
          : 'daily',
      ...(sanitizedEffects && sanitizedEffects.length > 0
        ? { effects: sanitizedEffects }
        : { effects: undefined }),
    } as Habit.Habit;
  });

  return {
    ...value,
    habits,
    schemaVersion: HABIT_SCHEMA_VERSION,
    revision: typeof value.revision === 'number' ? value.revision : 0,
  };
}

/**
 * Conflict-safe merge used when shared native storage advanced to a newer
 * revision (e.g. from a widget AppIntent tap) while the app held local edits.
 * Keeps per-date entries with the newer `updatedAt` timestamp and preserves
 * local notes that widgets never edit.
 */
export function mergeHabitData(
  local: Habit.Data,
  remote: Habit.Data,
  today: string = localTodayString(),
): Habit.Data {
  const remoteById = new Map<string, Habit.Habit>();
  for (const remoteHabit of remote.habits) {
    remoteById.set(remoteHabit.id, remoteHabit);
  }

  const mergedHabits = local.habits.map(localHabit => {
    const remoteHabit = remoteById.get(localHabit.id);
    if (!remoteHabit) return localHabit;

    const mergedHistory: Record<string, Habit.HistoryEntry> = { ...localHabit.history };
    const remoteHistory = remoteHabit.history ?? {};

    for (const [dateKey, remoteEntry] of Object.entries(remoteHistory)) {
      const localEntry = mergedHistory[dateKey];
      if (!localEntry) {
        mergedHistory[dateKey] = remoteEntry;
        continue;
      }

      const remoteTs = remoteEntry.updatedAt ?? 0;
      const localTs = localEntry.updatedAt ?? 0;

      if (remoteTs > localTs) {
        mergedHistory[dateKey] = {
          ...remoteEntry,
          note: remoteEntry.note !== undefined ? remoteEntry.note : localEntry.note,
        };
      }
    }

    const todayEntry = mergedHistory[today];
    return {
      ...localHabit,
      history: mergedHistory,
      quantity: todayEntry ? todayEntry.quantity : localHabit.quantity,
    };
  });

  return {
    ...local,
    habits: mergedHabits,
    schemaVersion: HABIT_SCHEMA_VERSION,
    revision: Math.max(local.revision ?? 0, remote.revision ?? 0),
  };
}

/**
 * Computes a stable fingerprint of widget-visible fields so note-only edits
 * do not unnecessarily consume iOS WidgetKit's daily timeline reload budget.
 */
export function computeWidgetFingerprint(data: Habit.Data): string {
  return JSON.stringify(
    data.habits.map(h => ({
      id: h.id,
      name: h.name,
      type: h.type,
      unit: h.unit,
      goal: h.goal,
      bgColor: h.bgColor,
      icon: h.icon,
      quantity: h.quantity,
      frequency: h.frequency,
      listOrder: h.listOrder,
      widgets: h.widgets,
      effects: h.effects,
      // Include history quantities/goals (excluding notes) so weekly/monthly totals refresh widgets.
      history: Object.entries(h.history ?? {})
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, entry]) => [date, entry.quantity, entry.goal]),
    })),
  );
}

export class HabitStorage {
  private static instance: HabitStorage;
  private storage: StorageStrategy;
  private isNativeIOS: boolean;

  private habitCache: Habit.Data | null = null;
  private settingsCache: AppSettings | null = null;
  private lastPersistedRevision = 0;
  private lastWidgetFingerprint: string | null = null;
  private saveDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private saveWaiters: Array<{
    resolve: () => void;
    reject: (error: Error) => void;
  }> = [];
  private readonly DEBOUNCE_MS = 300;

  private constructor() {
    this.isNativeIOS = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios';
    this.storage = this.isNativeIOS
      ? new NativeStorageStrategy(CONSTANTS.STORAGE.GROUP)
      : new IonicStorageStrategy();
  }

  private async handleStorageOperation<T>(
    operation: () => Promise<T>,
    errorMessage: string
  ): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      console.error(`${errorMessage}:`, error);
      if (error instanceof Error) {
        throw new Error(`${errorMessage}: ${error.message}`);
      }
      throw new Error(errorMessage);
    }
  }

  static getInstance(): HabitStorage {
    if (!this.instance) {
      this.instance = new HabitStorage();
    }
    return this.instance;
  }

  async save(data: Habit.Data): Promise<void> {
    return this.handleStorageOperation(
      async () => {
        const migratedData = migrateHabitData(data);
        this.habitCache = migratedData;
        await this.debouncedSave();
      },
      'Failed to save habit data'
    );
  }

  private debouncedSave(): Promise<void> {
    if (this.saveDebounceTimer) clearTimeout(this.saveDebounceTimer);
    const completion = new Promise<void>((resolve, reject) => {
      this.saveWaiters.push({ resolve, reject });
    });
    this.saveDebounceTimer = setTimeout(async () => {
      this.saveDebounceTimer = null;
      try {
        if (!this.habitCache) throw new Error('Habit cache was cleared before save');
        await this.persistHabitCache();
        this.settleSaveWaiters();
      } catch (error) {
        const storageError = error instanceof Error ? error : new Error('Debounced save failed');
        this.settleSaveWaiters(storageError);
      }
    }, this.DEBOUNCE_MS);
    return completion;
  }

  private async persistHabitCache(): Promise<void> {
    if (!this.habitCache) return;

    let payloadToSave = this.habitCache;

    // On iOS, check whether a widget mutated shared storage since our last sync.
    if (this.isNativeIOS) {
      const rawDisk = await this.storage.load(CONSTANTS.STORAGE.HABITS_KEY);
      if (rawDisk !== null && rawDisk !== undefined) {
        const diskData = migrateHabitData(rawDisk);
        if ((diskData.revision ?? 0) > this.lastPersistedRevision) {
          payloadToSave = mergeHabitData(payloadToSave, diskData);
        }
      }
    }

    const nextRevision = Math.max(payloadToSave.revision ?? 0, this.lastPersistedRevision) + 1;
    payloadToSave = { ...payloadToSave, revision: nextRevision };
    this.habitCache = payloadToSave;

    await this.storage.save(CONSTANTS.STORAGE.HABITS_KEY, payloadToSave);
    this.lastPersistedRevision = nextRevision;

    if (this.isNativeIOS) {
      const nextFingerprint = computeWidgetFingerprint(payloadToSave);
      if (nextFingerprint !== this.lastWidgetFingerprint) {
        this.lastWidgetFingerprint = nextFingerprint;
        await WidgetSync.reloadAllTimelines();
      }
    }
  }

  private settleSaveWaiters(error?: Error): void {
    const waiters = this.saveWaiters.splice(0);
    waiters.forEach(({ resolve, reject }) => {
      if (error) reject(error);
      else resolve();
    });
  }

  private cancelDebouncedSave(reason: string): void {
    if (this.saveDebounceTimer) {
      clearTimeout(this.saveDebounceTimer);
      this.saveDebounceTimer = null;
    }
    if (this.saveWaiters.length) {
      this.settleSaveWaiters(new Error(reason));
    }
  }

  async flushSave(): Promise<void> {
    if (this.saveDebounceTimer) {
      clearTimeout(this.saveDebounceTimer);
      this.saveDebounceTimer = null;
      try {
        await this.persistHabitCache();
        this.settleSaveWaiters();
      } catch (error) {
        const storageError = error instanceof Error ? error : new Error('Failed to flush save');
        this.settleSaveWaiters(storageError);
        throw storageError;
      }
    }
  }

  async load(): Promise<Habit.Data> {
    return this.handleStorageOperation(
      async () => {
        if (this.habitCache) return this.habitCache;
        const data = await this.storage.load(CONSTANTS.STORAGE.HABITS_KEY);
        const resolvedData = migrateHabitData(data);
        this.habitCache = resolvedData;
        this.lastPersistedRevision = resolvedData.revision ?? 0;
        this.lastWidgetFingerprint = computeWidgetFingerprint(resolvedData);
        return resolvedData;
      },
      'Failed to load habit data'
    );
  }

  async saveSettings(settings: AppSettings): Promise<void> {
    return this.handleStorageOperation(
      async () => {
        this.settingsCache = settings;
        await this.storage.save(CONSTANTS.STORAGE.SETTINGS_KEY, settings);
      },
      'Failed to save settings'
    );
  }

  async loadSettings(): Promise<AppSettings> {
    return this.handleStorageOperation(
      async () => {
        if (this.settingsCache) return this.settingsCache;
        const settings = await this.storage.load(CONSTANTS.STORAGE.SETTINGS_KEY);
        if (settings !== null && !isRecord(settings)) {
          throw new Error('Stored settings have an invalid shape');
        }
        const resolvedSettings: AppSettings = settings ?? {};
        this.settingsCache = resolvedSettings;
        return resolvedSettings;
      },
      'Failed to load settings'
    );
  }

  async refresh(): Promise<void> {
    return this.handleStorageOperation(
      async () => {
        // Foreground refresh treats shared native storage as authoritative.
        // Never flush stale in-memory state over changes made by a widget.
        this.cancelDebouncedSave('Pending save superseded by storage refresh');
        this.habitCache = null;
        const data = await this.storage.load(CONSTANTS.STORAGE.HABITS_KEY);
        const resolvedData = migrateHabitData(data);
        this.habitCache = resolvedData;
        this.lastPersistedRevision = resolvedData.revision ?? 0;
        this.lastWidgetFingerprint = computeWidgetFingerprint(resolvedData);
      },
      'Failed to refresh storage'
    );
  }

  async clear(): Promise<void> {
    return this.handleStorageOperation(
      async () => {
        this.cancelDebouncedSave('Pending save cancelled because storage was cleared');
        this.habitCache = null;
        this.lastPersistedRevision = 0;
        this.lastWidgetFingerprint = null;
        await this.storage.clear(CONSTANTS.STORAGE.HABITS_KEY);
        if (this.isNativeIOS) {
          await WidgetSync.reloadAllTimelines();
        }
      },
      'Failed to clear storage'
    );
  }
}

export const HabitStorageWrapper = {
  async handleHabitData(
    action: 'load' | 'save',
    data?: Habit.Data,
  ): Promise<Habit.Data> {
    const storage = HabitStorage.getInstance();

    switch (action) {
      case 'load':
        return storage.load();
      case 'save':
        if (!data) {
          throw new Error('No data provided for save operation');
        }
        await storage.save(data);
        return data;
      default:
        throw new Error(`Invalid storage action: ${action}`);
    }
  },

  async handleSettings(
    action: 'load' | 'save',
    settings?: AppSettings,
  ): Promise<AppSettings> {
    const storage = HabitStorage.getInstance();

    switch (action) {
      case 'load':
        return storage.loadSettings();
      case 'save':
        if (!settings) {
          throw new Error('No settings provided for save operation');
        }
        await storage.saveSettings(settings);
        return settings;
      default:
        throw new Error(`Invalid settings action: ${action}`);
    }
  },

  refreshWidgets: () => HabitStorage.getInstance().refresh(),
  removeWidgetData: () => HabitStorage.getInstance().clear(),
};

export const { handleHabitData, handleSettings, refreshWidgets, removeWidgetData } = HabitStorageWrapper;