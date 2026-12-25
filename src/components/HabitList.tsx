import React, { useMemo } from 'react';
import { IonReorderGroup } from '@ionic/react';
import { HabitEntity } from '@utils/HabitEntity';
import { AppliedHabitEffect, formatQuantity } from '@utils/HabitEffects';
import HabitItem from '@components/HabitItem';

interface Props {
  habits: HabitEntity[];
  onEdit: (habit: HabitEntity) => void;
  onDelete: (habit: HabitEntity) => void;
  openCalendarId: string | null;
  onToggleCalendar: (habitId: string) => void;
  onReorder?: (event: CustomEvent) => Promise<void>;
  onEffectsApplied?: (affected: AppliedHabitEffect[]) => void;
}

const HabitList: React.FC<Props> = ({
  habits,
  onEdit,
  onDelete,
  openCalendarId,
  onToggleCalendar,
  onReorder,
  onEffectsApplied,
}) => {
  const sortedHabits = useMemo(
    () => [...habits].sort((a, b) => (a.listOrder || 0) - (b.listOrder || 0)),
    [habits],
  );

  const linkedSummaryById = useMemo(() => {
    const byId = new Map<string, HabitEntity>();
    habits.forEach(h => byId.set(h.id, h));

    const summaries = new Map<string, string>();
    for (const habit of habits) {
      if (habit.effects.length === 0) continue;
      const parts = habit.effects
        .map(effect => {
          const target = byId.get(effect.targetHabitId);
          if (!target) return null;
          if (target.type === 'checkbox') {
            return `${effect.amount >= 0 ? '✓' : '✕'} ${target.name}`;
          }
          const sign = effect.amount >= 0 ? '+' : '-';
          const unit = target.unit ? ` ${target.unit}` : '';
          return `${sign}${formatQuantity(Math.abs(effect.amount))}${unit} ${target.name}`;
        })
        .filter((part): part is string => part !== null);

      if (parts.length > 0) {
        summaries.set(habit.id, parts.join(' • '));
      }
    }
    return summaries;
  }, [habits]);

  return (
    <IonReorderGroup disabled={false} onIonItemReorder={onReorder}>
      {sortedHabits.map(habit => (
        <HabitItem
          key={habit.id}
          habit={habit}
          onEdit={onEdit}
          onDelete={onDelete}
          isCalendarOpen={openCalendarId === habit.id}
          onToggleCalendar={onToggleCalendar}
          onEffectsApplied={onEffectsApplied}
          linkedSummary={linkedSummaryById.get(habit.id)}
        />
      ))}
    </IonReorderGroup>
  );
};

export default React.memo(HabitList);