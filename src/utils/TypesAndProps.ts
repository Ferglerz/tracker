import type { HabitEntity } from './HabitEntity';

export namespace Habit {
  export type Type = 'checkbox' | 'quantity';

  export interface HistoryEntry {
    quantity: number;
    goal: number;
    note?: string;
    updatedAt?: number;
  }

  export interface Effect {
    targetHabitId: string;
    amount: number;
  }

  export interface Habit {
    id: string;
    name: string;
    type: Type;
    unit?: string;
    goal: number;
    bgColor: string;
    icon?: string;
    quantity: number;
    history: {
      [date: string]: HistoryEntry;
    };
    listOrder?: number;
    widgets?: Widgets;
    frequency?: 'daily' | 'weekly' | 'monthly';
    effects?: Effect[];
  }

  export interface Data {
    habits: Habit[];
    schemaVersion?: number;
    revision?: number;
  }

  export interface WidgetsAssignment {
    type: string;
    order: number;
  }

  export interface Widgets {
    assignments: WidgetsAssignment[];
  }
}

export interface AppSettings {
  historyGrid?: boolean;
  reminderEnabled?: boolean;
  reminderTime?: string;
}

export interface InteractionControlsProps {
  habit: HabitEntity;
  handleValueChange: (value: number, date: string) => void | Promise<void>;
  selectedDate: string;
}

export interface HistoryGridProps {
  data: Array<{ date: string; value: [number, number] }>;
  color: string;
  type: Habit.Type;
  baseSize?: number;
  gap?: number;
  rowPadding?: number;
  cellsPerRow?: number;
  hideGrid?: boolean;
}

export interface StorageStrategy {
  save(key: string, value: unknown): Promise<void>;
  load(key: string): Promise<unknown | null>;
  clear(key: string): Promise<void>;
}

export interface IconCategoryItem {
  name: string;
  icon: string;
  tags: string;
}

export interface IconCategory {
  name: string;
  icons: IconCategoryItem[];
}
