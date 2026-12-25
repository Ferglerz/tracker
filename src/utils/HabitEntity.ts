import { getHabitStatus, getTodayString } from '@utils/Utilities';
import { Habit } from '@utils/TypesAndProps';
import { ParsedHabitData } from '@utils/ImportCSV';
import { HabitStorageWrapper } from '@utils/Storage';
import {
  AppliedHabitEffect,
  applyHabitChangeWithEffects,
  roundQuantity,
  sanitizeEffects,
  stripDeletedHabitFromEffects,
} from '@utils/HabitEffects';
import { BehaviorSubject } from 'rxjs';

export interface UpdateOptions {
  quantity?: number;
  goal?: number;
  history?: Record<string, Habit.HistoryEntry>;
  widget?: Habit.Widgets;
  listOrder?: number;
  dateString?: string;
  frequency?: 'daily' | 'weekly' | 'monthly';
  effects?: Habit.Effect[];
}

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const habitsSubject = new BehaviorSubject<Habit.Habit[]>([]);

export class HabitEntity {
  constructor(private props: Habit.Habit) {}

  get id() { return this.props.id; }
  get name() { return this.props.name; }
  get type() { return this.props.type; }
  get unit() { return this.props.unit; }
  get goal() { return this.props.goal; }
  get icon() { return this.props.icon; }
  get bgColor() { return this.props.bgColor; }
  get quantity() { return this.props.quantity; }
  get history() { return this.props.history; }
  get listOrder() { return this.props.listOrder; }
  get widgetAssignment() { return this.props.widgets; }
  get frequency() { return this.props.frequency || 'daily'; }
  get effects(): Habit.Effect[] { return this.props.effects ?? []; }

  toData(): Habit.Habit {
    return { ...this.props };
  }

  static emptyHistoryEntry(goal: number): Habit.HistoryEntry {
    return { quantity: 0, goal: goal ?? 0, note: undefined };
  }

  async update(updates: UpdateOptions, preloadedData?: Habit.Data): Promise<void> {
    const dateString = updates.dateString || getTodayString();
    const data = preloadedData ?? await HabitStorageWrapper.handleHabitData('load');
    const habitIndex = data.habits.findIndex(h => h.id === this.id);

    if (habitIndex === -1) throw new Error('Habit not found in storage');
    if (!DATE_KEY_PATTERN.test(dateString)) throw new Error('Invalid history date');

    const storedHabit = data.habits[habitIndex];
    const storedHistory = storedHabit.history ?? {};

    let updatedHistory = storedHistory;
    if (updates.history) {
      const requestedEntry = updates.history[dateString];
      if (!requestedEntry) throw new Error(`Missing history entry for ${dateString}`);
      const currentEntry = storedHistory[dateString] || HabitEntity.emptyHistoryEntry(storedHabit.goal);
      updatedHistory = {
        ...storedHistory,
        [dateString]: {
          quantity: requestedEntry.quantity ?? currentEntry.quantity,
          goal: requestedEntry.goal ?? currentEntry.goal,
          note: requestedEntry.note !== undefined ? requestedEntry.note : currentEntry.note,
          updatedAt: Date.now(),
        },
      };
    }

    const sanitizedEffects = updates.effects !== undefined
      ? sanitizeEffects(updates.effects, storedHabit.id)
      : storedHabit.effects;

    const updatedHabit: Habit.Habit = {
      ...storedHabit,
      ...(updates.quantity !== undefined ? { quantity: updates.quantity } : {}),
      ...(updates.goal !== undefined ? { goal: updates.goal } : {}),
      ...(updates.listOrder !== undefined ? { listOrder: updates.listOrder } : {}),
      ...(updates.frequency !== undefined ? { frequency: updates.frequency } : {}),
      history: updatedHistory,
      widgets: updates.widget !== undefined ? updates.widget : storedHabit.widgets,
      effects: sanitizedEffects && sanitizedEffects.length > 0 ? sanitizedEffects : undefined,
    };

    const previousProps = this.props;
    const previousHabits = data.habits.slice();
    data.habits[habitIndex] = updatedHabit;
    const emittedHabits = data.habits.slice();

    this.props = updatedHabit;
    habitsSubject.next(emittedHabits);

    try {
      await HabitStorageWrapper.handleHabitData('save', data);
    } catch (error) {
      if (habitsSubject.value === emittedHabits) {
        data.habits[habitIndex] = storedHabit;
        this.props = previousProps;
        habitsSubject.next(previousHabits);
      }
      throw error;
    }
  }

  private async commitValueChange(
    data: Habit.Data,
    dateString: string,
    targetQuantity: number,
    today: string,
    goalOverride?: number,
  ): Promise<AppliedHabitEffect[]> {
    if (!DATE_KEY_PATTERN.test(dateString)) throw new Error('Invalid history date');

    const existingHabit = data.habits.find(h => h.id === this.id);
    if (!existingHabit) throw new Error('Habit not found');
    const existingGoal = existingHabit.history?.[dateString]?.goal;

    const result = applyHabitChangeWithEffects(
      data.habits,
      this.id,
      dateString,
      targetQuantity,
      today,
      goalOverride,
    );

    // Avoid redundant storage writes if neither quantity nor goal changed.
    const goalChanged = goalOverride !== undefined && goalOverride !== existingGoal;
    if (result.actualDelta === 0 && !goalChanged) {
      return [];
    }

    const previousProps = this.props;
    const previousHabits = data.habits;
    const nextData: Habit.Data = { ...data, habits: result.habits };

    // Emit optimistically so UI reflects changes immediately instead of waiting on storage debounce.
    this.props = result.updatedSource;
    habitsSubject.next(result.habits);

    try {
      await HabitStorageWrapper.handleHabitData('save', nextData);
      return result.affected;
    } catch (error) {
      if (habitsSubject.value === result.habits) {
        this.props = previousProps;
        habitsSubject.next(previousHabits);
      }
      throw error;
    }
  }

  async setValueForDate(
    newQuantity: number,
    dateString?: string,
    goalOverride?: number,
  ): Promise<AppliedHabitEffect[]> {
    const today = getTodayString();
    const resolvedDate = dateString || today;
    const data = await HabitStorageWrapper.handleHabitData('load');
    return this.commitValueChange(data, resolvedDate, newQuantity, today, goalOverride);
  }

  async increment(amount = 1, dateString?: string): Promise<AppliedHabitEffect[]> {
    const today = getTodayString();
    const resolvedDate = dateString || today;

    // Load fresh data to avoid stale state
    const data = await HabitStorageWrapper.handleHabitData('load');
    const freshHabit = data.habits.find(h => h.id === this.id);
    if (!freshHabit) throw new Error('Habit not found');

    const currentQuantity = freshHabit.history?.[resolvedDate]?.quantity ?? 0;
    const nextQuantity = roundQuantity(currentQuantity + amount);

    return this.commitValueChange(data, resolvedDate, nextQuantity, today);
  }

  async updateWidgetAssignment(widget?: Habit.Widgets): Promise<void> {
    await this.update({ widget });
  }

  /** Single save after multiple widget assignment changes (avoids redundant loads/reloads). */
  static async applyWidgetAssignmentBatch(
    updates: { habitId: string; widgets: Habit.Widgets }[],
  ): Promise<void> {
    if (updates.length === 0) return;
    const data = await HabitStorageWrapper.handleHabitData('load');
    const nextHabits = data.habits.slice();
    const indexById = new Map<string, number>();
    nextHabits.forEach((h, i) => indexById.set(h.id, i));

    for (const { habitId, widgets } of updates) {
      const idx = indexById.get(habitId);
      if (idx === undefined) continue;
      nextHabits[idx] = { ...nextHabits[idx], widgets };
    }

    const previousHabits = data.habits;
    habitsSubject.next(nextHabits);
    try {
      await HabitStorageWrapper.handleHabitData('save', { ...data, habits: nextHabits });
    } catch (error) {
      if (habitsSubject.value === nextHabits) {
        habitsSubject.next(previousHabits);
      }
      throw error;
    }
  }

  static async loadAll(): Promise<HabitEntity[]> {
    await HabitStorageWrapper.refreshWidgets();
    const data = await HabitStorageWrapper.handleHabitData('load');
    const habits = data.habits.map(habitData => new HabitEntity(habitData));
    habitsSubject.next(data.habits);
    return habits;
  }

  static getHabits$() {
    return habitsSubject.asObservable();
  }

  static async create(props: Habit.Habit): Promise<HabitEntity> {
    const storage = await HabitStorageWrapper.handleHabitData('load');
    const existingIndex = storage.habits.findIndex(habit => habit.id === props.id);
    const id = props.id || `${Date.now()}-${Math.random().toString(36).substring(2, 10)}`;
    const sanitizedEffects = sanitizeEffects(props.effects, id);

    const storedProps: Habit.Habit = {
      ...props,
      id,
      history: { ...(props.history ?? {}) },
      effects: sanitizedEffects.length > 0 ? sanitizedEffects : undefined,
    };

    if (storedProps.listOrder === undefined) {
      storedProps.listOrder = Math.max(...storage.habits.map(h => h.listOrder || 0), 0) + 1;
    }

    if (existingIndex !== -1) {
      const existing = storage.habits[existingIndex];
      const today = getTodayString();
      // Preserve historical goals on past dates; only sync today's goal when default goal changes.
      if (storedProps.goal !== existing.goal && storedProps.history[today]) {
        storedProps.history[today] = {
          ...storedProps.history[today],
          goal: storedProps.goal ?? 0,
        };
      }
      storage.habits[existingIndex] = { ...existing, ...storedProps };
    } else {
      storage.habits.push(storedProps);
    }

    const emittedHabits = storage.habits.slice();
    habitsSubject.next(emittedHabits);
    await HabitStorageWrapper.handleHabitData('save', storage);

    const savedHabit = storage.habits.find(habit => habit.id === storedProps.id);
    if (!savedHabit) throw new Error('Created habit was not stored');
    return new HabitEntity(savedHabit);
  }

  static async updateListOrder(
    habits: ReadonlyArray<{ id: string; listOrder?: number }>,
  ): Promise<void> {
    const storage = await HabitStorageWrapper.handleHabitData('load');
    const orderById = new Map<string, number | undefined>();
    habits.forEach(habit => orderById.set(habit.id, habit.listOrder));

    const previousHabits = storage.habits;
    const nextHabits = storage.habits.map(habit => ({
      ...habit,
      listOrder: orderById.has(habit.id) ? (orderById.get(habit.id) ?? habit.listOrder) : habit.listOrder,
    }));

    habitsSubject.next(nextHabits);
    try {
      await HabitStorageWrapper.handleHabitData('save', { ...storage, habits: nextHabits });
    } catch (error) {
      if (habitsSubject.value === nextHabits) {
        habitsSubject.next(previousHabits);
      }
      throw error;
    }
  }

  static async mergeImportedData(importedData: ParsedHabitData[]): Promise<void> {
    const data = await HabitStorageWrapper.handleHabitData('load');
    const today = getTodayString();

    importedData.forEach(importedHabit => {
      let existingHabit = data.habits.find(h => h.name === importedHabit.name);

      if (!existingHabit) {
        existingHabit = {
          id: `${Date.now()}-${Math.random().toString(36).substring(2, 10)}`,
          name: importedHabit.name,
          type: importedHabit.type,
          unit: importedHabit.unit,
          goal: 1,
          bgColor: 'var(--ion-color-primary)', // Default color
          quantity: 0,
          history: {},
          listOrder: Math.max(...data.habits.map(h => h.listOrder || 0), 0) + 1,
          frequency: 'daily'
        };
        data.habits.push(existingHabit);
      }

      // Merge history
      importedHabit.values.forEach((val) => {
        // Always overwrite the quantity, keep existing goal if we have one
        const currentGoal = existingHabit!.history?.[val.date]?.goal || existingHabit!.goal;
        existingHabit!.history = existingHabit!.history ?? {};
        existingHabit!.history[val.date] = {
           quantity: val.value.quantity,
           goal: currentGoal,
           note: existingHabit!.history[val.date]?.note
        };
        if (val.date === today) {
          existingHabit!.quantity = val.value.quantity;
        }
      });
    });

    const emittedHabits = data.habits.slice();
    habitsSubject.next(emittedHabits);
    await HabitStorageWrapper.handleHabitData('save', data);
  }

  static async delete(id: string): Promise<void> {
    const data = await HabitStorageWrapper.handleHabitData('load');
    const remaining = data.habits.filter(h => h.id !== id);
    const updatedHabits = stripDeletedHabitFromEffects(remaining, id);

    const previousHabits = data.habits;
    habitsSubject.next(updatedHabits);
    try {
      await HabitStorageWrapper.handleHabitData('save', { ...data, habits: updatedHabits });
    } catch (error) {
      if (habitsSubject.value === updatedHabits) {
        habitsSubject.next(previousHabits);
      }
      throw error;
    }
  }

  getStatusForDate(dateString: string): 'complete' | 'partial' | 'none' {
    return getHabitStatus(this.history[dateString], this);
  }
}