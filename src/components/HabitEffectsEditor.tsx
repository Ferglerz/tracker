import React, { useMemo } from 'react';
import {
  IonButton,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonSelect,
  IonSelectOption,
} from '@ionic/react';
import { addOutline, linkOutline, trashOutline, warningOutline } from 'ionicons/icons';
import { Habit } from '@utils/TypesAndProps';
import { HabitEntity } from '@utils/HabitEntity';
import {
  findCycleTargets,
  formatEffectSummary,
  roundQuantity,
} from '@utils/HabitEffects';

interface HabitEffectsEditorProps {
  sourceHabitId?: string;
  sourceType: Habit.Type;
  sourceUnit?: string;
  accentColor: string;
  effects: Habit.Effect[];
  allHabits: HabitEntity[];
  onChange: (effects: Habit.Effect[]) => void;
}

export const HabitEffectsEditor: React.FC<HabitEffectsEditorProps> = ({
  sourceHabitId,
  sourceType,
  sourceUnit,
  accentColor,
  effects,
  allHabits,
  onChange,
}) => {
  const candidateHabits = useMemo(
    () => allHabits.filter(h => h.id !== sourceHabitId),
    [allHabits, sourceHabitId],
  );

  const habitById = useMemo(() => {
    const map = new Map<string, HabitEntity>();
    candidateHabits.forEach(h => map.set(h.id, h));
    return map;
  }, [candidateHabits]);

  const usedTargetIds = useMemo(
    () => new Set(effects.map(e => e.targetHabitId)),
    [effects],
  );

  const cycleTargets = useMemo(() => {
    const allData = allHabits.map(h => ({ id: h.id, effects: h.effects }));
    return new Set(findCycleTargets(sourceHabitId, effects, allData));
  }, [sourceHabitId, effects, allHabits]);

  const remainingCandidates = useMemo(
    () => candidateHabits.filter(h => !usedTargetIds.has(h.id)),
    [candidateHabits, usedTargetIds],
  );

  const handleAddEffect = () => {
    const nextTarget = remainingCandidates[0];
    if (!nextTarget) return;
    onChange([...effects, { targetHabitId: nextTarget.id, amount: 1 }]);
  };

  const handleRemoveEffect = (index: number) => {
    onChange(effects.filter((_, i) => i !== index));
  };

  const handleTargetChange = (index: number, newTargetId: string) => {
    const target = habitById.get(newTargetId);
    const updated = effects.map((effect, i) => {
      if (i !== index) return effect;
      const sign = effect.amount < 0 ? -1 : 1;
      const nextAmount = target?.type === 'checkbox' ? sign : (effect.amount || 1);
      return { targetHabitId: newTargetId, amount: nextAmount };
    });
    onChange(updated);
  };

  const handleSignToggle = (index: number) => {
    const updated = effects.map((effect, i) => {
      if (i !== index) return effect;
      const magnitude = Math.abs(effect.amount) || 1;
      return { ...effect, amount: effect.amount >= 0 ? -magnitude : magnitude };
    });
    onChange(updated);
  };

  const handleMagnitudeInput = (index: number, raw: string | null | undefined) => {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    const updated = effects.map((effect, i) => {
      if (i !== index) return effect;
      // If user explicitly types a negative number, respect it; otherwise preserve chosen sign.
      if (parsed < 0) {
        return { ...effect, amount: roundQuantity(parsed) };
      }
      const sign = effect.amount < 0 ? -1 : 1;
      return { ...effect, amount: roundQuantity(sign * Math.abs(parsed)) };
    });
    onChange(updated);
  };

  return (
    <div style={{ padding: '12px 16px 4px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
        <IonIcon icon={linkOutline} style={{ fontSize: '18px', color: accentColor }} />
        <span style={{ fontWeight: 600, fontSize: '0.95rem' }}>Linked Habits</span>
      </div>
      <p style={{ margin: '0 0 10px', fontSize: '0.8rem', color: 'var(--ion-color-medium)' }}>
        Automatically add to or subtract from other habits when this habit changes.
      </p>

      {candidateHabits.length === 0 ? (
        <p style={{ margin: '4px 0 8px', fontSize: '0.82rem', color: 'var(--ion-color-medium)', fontStyle: 'italic' }}>
          Create another habit first to link habits together.
        </p>
      ) : (
        <>
          {effects.map((effect, index) => {
            const target = habitById.get(effect.targetHabitId);
            const isNegative = effect.amount < 0;
            const isCycle = cycleTargets.has(effect.targetHabitId);
            const selectableTargets = candidateHabits.filter(
              h => h.id === effect.targetHabitId || !usedTargetIds.has(h.id),
            );

            return (
              <div
                key={`${effect.targetHabitId}-${index}`}
                style={{
                  border: '1px solid var(--ion-border-color, rgba(128,128,128,0.25))',
                  borderRadius: '10px',
                  padding: '8px 10px',
                  marginBottom: '10px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <IonItem
                    lines="none"
                    style={{
                      flex: 1,
                      '--padding-start': '0',
                      '--inner-padding-end': '0',
                      '--min-height': '36px',
                      '--background': 'transparent',
                    }}
                  >
                    <IonSelect
                      aria-label="Target habit"
                      interface="popover"
                      value={effect.targetHabitId}
                      onIonChange={e => {
                        if (typeof e.detail.value === 'string') {
                          handleTargetChange(index, e.detail.value);
                        }
                      }}
                    >
                      {selectableTargets.map(h => (
                        <IonSelectOption key={h.id} value={h.id}>
                          {h.name}{h.unit ? ` (${h.unit})` : ''}
                        </IonSelectOption>
                      ))}
                    </IonSelect>
                  </IonItem>

                  {target?.type === 'checkbox' ? (
                    <IonButton
                      size="small"
                      fill="outline"
                      onClick={() => handleSignToggle(index)}
                      style={{ '--color': accentColor, '--border-color': accentColor }}
                    >
                      {isNegative ? 'Uncheck' : 'Check off'}
                    </IonButton>
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <IonButton
                        size="small"
                        fill="outline"
                        aria-label={isNegative ? 'Switch effect to add' : 'Switch effect to subtract'}
                        onClick={() => handleSignToggle(index)}
                        style={{
                          minWidth: '32px',
                          '--color': isNegative ? 'var(--ion-color-danger)' : accentColor,
                          '--border-color': isNegative ? 'var(--ion-color-danger)' : accentColor,
                        }}
                      >
                        {isNegative ? '−' : '+'}
                      </IonButton>
                      <IonInput
                        aria-label="Effect amount"
                        type="number"
                        step="any"
                        min="0"
                        value={Math.abs(effect.amount)}
                        onIonInput={e => handleMagnitudeInput(index, e.detail.value)}
                        style={{
                          width: '68px',
                          textAlign: 'center',
                          border: '1px solid var(--ion-border-color, rgba(128,128,128,0.3))',
                          borderRadius: '6px',
                          '--padding-start': '6px',
                          '--padding-end': '6px',
                        }}
                      />
                      {target?.unit && (
                        <IonLabel style={{ fontSize: '0.8rem', color: 'var(--ion-color-medium)' }}>
                          {target.unit}
                        </IonLabel>
                      )}
                    </div>
                  )}

                  <IonButton
                    fill="clear"
                    color="danger"
                    size="small"
                    aria-label={`Remove link to ${target?.name ?? 'habit'}`}
                    onClick={() => handleRemoveEffect(index)}
                  >
                    <IonIcon slot="icon-only" icon={trashOutline} />
                  </IonButton>
                </div>

                {target && (
                  <div
                    style={{
                      fontSize: '0.78rem',
                      color: 'var(--ion-color-medium)',
                      marginTop: '4px',
                    }}
                  >
                    {formatEffectSummary(
                      sourceType,
                      sourceUnit,
                      target.name,
                      target.type,
                      target.unit,
                      effect.amount,
                    )}
                  </div>
                )}

                {isCycle && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      marginTop: '4px',
                      fontSize: '0.75rem',
                      color: 'var(--ion-color-warning-shade, #c27803)',
                    }}
                  >
                    <IonIcon icon={warningOutline} />
                    <span>Forms a loop; updates propagate once per habit to prevent infinite cycles.</span>
                  </div>
                )}
              </div>
            );
          })}

          {remainingCandidates.length > 0 && (
            <IonButton
              fill="outline"
              size="small"
              onClick={handleAddEffect}
              style={{
                '--color': accentColor,
                '--border-color': accentColor,
                marginTop: '2px',
              }}
            >
              <IonIcon slot="start" icon={addOutline} />
              Add Linked Habit
            </IonButton>
          )}
        </>
      )}
    </div>
  );
};
