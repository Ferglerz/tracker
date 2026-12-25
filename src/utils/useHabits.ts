import { useState, useEffect, useCallback, useRef } from 'react';
import { HabitEntity } from '@utils/HabitEntity';
import { Habit } from '@utils/TypesAndProps';
import { useCurrentDate } from '@utils/useCurrentDate';

interface UseHabitsResult {
  habits: HabitEntity[];
  refreshHabits: () => Promise<void>;
}

let hasPerformedInitialLoad = false;

export function useHabits(): UseHabitsResult {
  const [habits, setHabits] = useState<HabitEntity[]>([]);
  const currentDate = useCurrentDate();
  const previousDateRef = useRef(currentDate);

  const refreshHabits = useCallback(async () => {
    try {
      await HabitEntity.loadAll();
    } catch (error) {
      console.error('Failed to refresh habits:', error);
    }
  }, []);

  // Refresh once when the local calendar date rolls past midnight.
  useEffect(() => {
    if (previousDateRef.current !== currentDate) {
      previousDateRef.current = currentDate;
      void refreshHabits();
    }
  }, [currentDate, refreshHabits]);

  useEffect(() => {
    const subscription = HabitEntity.getHabits$().subscribe(
      (newHabits: Habit.Habit[]) => {
        setHabits(newHabits.map(habit => new HabitEntity(habit)));
      },
    );

    if (!hasPerformedInitialLoad) {
      hasPerformedInitialLoad = true;
      void refreshHabits();
    }

    return () => {
      subscription.unsubscribe();
    };
  }, [refreshHabits]);

  return { habits, refreshHabits };
}