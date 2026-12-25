// HabitForm.tsx
import React, { useState, useEffect, useMemo } from 'react';
import {
  IonModal,
  IonHeader,
  IonTitle,
  IonToolbar,
  IonContent,
  IonList,
  IonItem,
  IonLabel,
  IonButton,
  IonButtons,
  IonInput,
  IonSegment,
  IonSegmentButton,
  useIonToast,
} from '@ionic/react';
import { HabitEntity } from '@utils/HabitEntity';
import { Habit } from '@utils/TypesAndProps';
import { getTodayString } from '@utils/Utilities';
import { ColorPicker } from '@components/ColorPicker';
import { HabitTypeSelection } from '@components/HabitTypeSelection';
import { QuantityInputs } from '@components/QuantityInputs';
import { IconSelect } from '@components/IconSelect';
import { IconSelectButton } from '@components/IconSelectButton';
import { HabitEffectsEditor } from '@components/HabitEffectsEditor';
import { CONSTANTS } from '@utils/Constants';
import { sanitizeEffects } from '@utils/HabitEffects';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  editedHabit?: HabitEntity;
  allHabits?: HabitEntity[];
  title: string;
  onSave?: () => void;
}

const HabitForm: React.FC<Props> = ({
  isOpen,
  onClose,
  editedHabit,
  allHabits = [],
  title,
  onSave,
}) => {
  const [present] = useIonToast();
  const [name, setName] = useState('');
  const [type, setType] = useState<Habit.Type>('checkbox');
  const [frequency, setFrequency] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [unit, setUnit] = useState<string | undefined>();
  const [goal, setGoal] = useState<number>(1);
  const [color, setColor] = useState<typeof CONSTANTS.PRESET_COLORS[number]>(CONSTANTS.PRESET_COLORS[0]);
  const [icon, setIcon] = useState<string | undefined>();
  const [effects, setEffects] = useState<Habit.Effect[]>([]);
  const [showIconSelect, setShowIconSelect] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      // Reset form when opening
      if (editedHabit) {
        setName(editedHabit.name);
        setType(editedHabit.type);
        setFrequency(editedHabit.frequency || 'daily');
        setUnit(editedHabit.unit);
        setGoal(editedHabit.goal ?? 1);
        setColor(editedHabit.bgColor as typeof CONSTANTS.PRESET_COLORS[number]);
        setIcon(editedHabit.icon);
        setEffects(editedHabit.effects);
      } else {
        setName('');
        setType('checkbox');
        setFrequency('daily');
        setUnit(undefined);
        setGoal(1);
        setColor(CONSTANTS.PRESET_COLORS[0]);
        setIcon(undefined);
        setEffects([]);
      }
    }
  }, [isOpen, editedHabit]);

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!name.trim() || isSaving) return;

    setIsSaving(true);

    try {
      const today = getTodayString();
      const id = editedHabit?.id || `${Date.now()}-${Math.random().toString(36).substring(2, 11)}`;
      const cleanedEffects = sanitizeEffects(effects, id);
      const habitProps: Habit.Habit = {
        id,
        name: name.trim(),
        type,
        frequency,
        unit: type === 'quantity' ? unit : undefined,
        goal: type === 'quantity' ? goal : 1,
        bgColor: color,
        icon,
        listOrder: editedHabit?.listOrder,
        quantity: editedHabit?.history[today]?.quantity ?? 0,
        history: editedHabit?.history ?? {
          [today]: {
            quantity: 0,
            goal: type === 'quantity' ? goal ?? 0 : 0,
          },
        },
        widgets: editedHabit?.widgetAssignment,
        effects: cleanedEffects.length > 0 ? cleanedEffects : undefined,
      };

      await HabitEntity.create(habitProps);
      onSave?.();
      onClose();
    } catch (error) {
      console.error('Failed to save habit:', error);
      present({
        message: 'Failed to save habit',
        duration: 2000,
        position: 'bottom',
        color: 'danger',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const segmentButtonStyles = useMemo(() => ({
    '--indicator-color': color,
    '--indicator-color-checked': color,
    '--color-checked': color,
    '--color': 'black',
  } as React.CSSProperties), [color]);

  return (
    <IonModal isOpen={isOpen} onDidDismiss={onClose}>
      <IonHeader>
        <IonToolbar>
          <IonTitle>{title}</IonTitle>
          <IonButtons slot="start">
            <IonButton
              onClick={onClose}
              style={{
                '--color': 'var(--neutral-button)',
              }}
            >
              Cancel
            </IonButton>
          </IonButtons>
          <IonButtons slot="end">
            <IonButton
              strong
              onClick={() => handleSubmit()}
              disabled={isSaving || !name.trim()}
              style={{
                '--color': color,
              }}
            >
              {isSaving ? 'Saving...' : 'Save'}
            </IonButton>
          </IonButtons>
        </IonToolbar>
      </IonHeader>

      <IonContent className="ion-padding">
        <form onSubmit={handleSubmit}>
          <IonList>
            <HabitTypeSelection
              value={type}
              onTypeChange={setType}
              segmentButtonStyle={segmentButtonStyles}
            />
            <IonItem>
              <IonSegment
                value={frequency}
                onIonChange={e => setFrequency(e.detail.value as 'daily' | 'weekly' | 'monthly')}
                style={segmentButtonStyles}
              >
                <IonSegmentButton value="daily">
                  <IonLabel>Daily</IonLabel>
                </IonSegmentButton>
                <IonSegmentButton value="weekly">
                  <IonLabel>Weekly</IonLabel>
                </IonSegmentButton>
                <IonSegmentButton value="monthly">
                  <IonLabel>Monthly</IonLabel>
                </IonSegmentButton>
              </IonSegment>
            </IonItem>
            <IonItem>
              <div style={{ display: 'flex', alignItems: 'center', width: '100%' }}>
                <IconSelectButton
                  icon={icon}
                  onClick={() => setShowIconSelect(true)}
                />
                <div style={{ flex: 1 }}>
                  <IonLabel position="stacked">
                    <h1>Name</h1>
                  </IonLabel>
                  <IonInput
                    value={name}
                    onIonInput={(e) => setName(e.detail.value || '')}
                    placeholder="Enter habit name"
                    required
                  />
                </div>
              </div>
            </IonItem>

            {type === 'quantity' && (
              <QuantityInputs
                unit={unit}
                goal={goal}
                onUnitChange={setUnit}
                onGoalChange={setGoal}
              />
            )}

            <IonItem>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'center',
                  width: '100%',
                }}
              >
                <ColorPicker
                  colors={CONSTANTS.PRESET_COLORS}
                  selectedColor={color}
                  onColorSelect={setColor}
                />
              </div>
            </IonItem>

            <HabitEffectsEditor
              sourceHabitId={editedHabit?.id}
              sourceType={type}
              sourceUnit={unit}
              accentColor={color}
              effects={effects}
              allHabits={allHabits}
              onChange={setEffects}
            />
          </IonList>
          {/* Hidden submit button to enable enter key submission */}
          <button type="submit" style={{ display: 'none' }} />
        </form>
      </IonContent>

      <IconSelect
        isOpen={showIconSelect}
        onClose={() => setShowIconSelect(false)}
        onSelect={setIcon}
        currentIcon={icon}
      />
    </IonModal>
  );
};

export default React.memo(HabitForm);