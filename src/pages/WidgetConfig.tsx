//WidgetConfig.tsx
import React, { useCallback, useMemo, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  IonPage,
  IonHeader,
  IonToolbar,
  IonTitle,
  IonContent,
  IonButtons,
  IonBackButton,
  IonIcon,
  IonLabel,
  IonSegment,
  IonSegmentButton,
  IonButton,
  useIonToast,
} from '@ionic/react';
import { lockClosed, apps } from 'ionicons/icons';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { HabitEntity } from '@utils/HabitEntity';
import { useHabits } from '@utils/useHabits';
import { CONSTANTS } from '@utils/Constants';
import {
  computeDrop,
  getAssignedIds,
  getWidgetSpaces,
  HABITS_POOL_ID,
  habitWidgetsOrEmpty,
  parseSlotId,
  removeAssignmentSlot,
  type DropComputeResult,
  type TabKey,
} from '@utils/widgetDropLogic';
import { HabitBadgeVisual, HabitsPool } from '@components/widget-config/WidgetSlotComponents';
import { PhoneMockupPreview } from '@components/widget-config/PhoneMockupPreview';

export {
  computeDrop,
  HABITS_POOL_ID,
  habitWidgetsOrEmpty,
  parseSlotId,
  removeAssignmentSlot,
  type DropComputeResult,
};

const WidgetConfig: React.FC = () => {
  const { habits } = useHabits();
  const [present] = useIonToast();
  const [activeTab, setActiveTab] = useState<TabKey>('lock');
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [activeSpaceId, setActiveSpaceId] = useState<string | undefined>(undefined);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(KeyboardSensor),
    useSensor(TouchSensor, {
      activationConstraint: {
        delay: CONSTANTS.UI.LONG_PRESS_DELAY,
        tolerance: 6,
      },
    }),
  );

  const habitById = useMemo(() => {
    const map = new Map<string, HabitEntity>();
    habits.forEach(h => map.set(h.id, h));
    return map;
  }, [habits]);

  const widgetSpaces = useMemo(() => getWidgetSpaces(habits), [habits]);

  const assignedIds = useMemo(
    () => getAssignedIds(widgetSpaces, activeTab),
    [widgetSpaces, activeTab],
  );

  const poolHabits = useMemo(
    () => habits.filter(h => !assignedIds.has(h.id)),
    [habits, assignedIds],
  );

  const handleDragEnd = useCallback(
    async (event: DragEndEvent) => {
      const { over } = event;
      const habitId = activeDragId;
      const sourceSpaceId = activeSpaceId;

      setActiveDragId(null);
      setActiveSpaceId(undefined);

      void Haptics.impact({ style: ImpactStyle.Light }).catch(() => undefined);

      if (!habitId || !over) return;

      const targetId = String(over.id);
      const { batch } = computeDrop(widgetSpaces, habitById, habitId, targetId, sourceSpaceId);
      if (batch.length === 0) return;

      try {
        await HabitEntity.applyWidgetAssignmentBatch(batch);
      } catch {
        present({
          message: 'Failed to save widget assignment.',
          duration: 2500,
          position: 'top',
          color: 'danger',
        });
      }
    },
    [widgetSpaces, habitById, activeDragId, activeSpaceId, present],
  );

  const activeHabit = activeDragId ? habitById.get(activeDragId) : undefined;

  if (habits.length === 0) {
    return (
      <IonPage>
        <IonHeader>
          <IonToolbar>
            <IonButtons slot="start">
              <IonBackButton defaultHref="/home" />
            </IonButtons>
            <IonTitle className="ion-text-center">Widget Configuration</IonTitle>
          </IonToolbar>
        </IonHeader>
        <IonContent>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '80%', padding: '24px', textAlign: 'center' }}>
            <IonIcon icon={apps} style={{ fontSize: '4rem', color: 'var(--ion-color-medium)', marginBottom: '16px' }} />
            <h2 style={{ fontWeight: 'bold' }}>No Habits Found</h2>
            <p style={{ color: 'var(--ion-color-medium)', maxWidth: '280px', margin: '8px 0 24px', fontSize: '0.95rem', lineHeight: '1.4' }}>
              You need to create at least one habit before configuring widgets.
            </p>
            <IonButton routerLink="/home" expand="block" style={{ width: '200px' }}>
              Go Back & Create Habit
            </IonButton>
          </div>
        </IonContent>
      </IonPage>
    );
  }

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton defaultHref="/home" />
          </IonButtons>
          <IonTitle className="ion-text-center">Widget Configuration</IonTitle>
        </IonToolbar>
      </IonHeader>

      <IonContent>
        <DndContext
          sensors={sensors}
          onDragStart={({ active }) => {
            const habitId = active.data.current?.habitId as string | undefined;
            if (habitId) setActiveDragId(habitId);
            const spaceId = active.data.current?.spaceId as string | undefined;
            setActiveSpaceId(spaceId);
            void Haptics.impact({ style: ImpactStyle.Light }).catch(() => undefined);
          }}
          onDragCancel={() => {
            setActiveDragId(null);
            setActiveSpaceId(undefined);
          }}
          onDragEnd={handleDragEnd}
        >
          <div className="ion-padding" style={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
            <IonSegment
              value={activeTab}
              style={{
                marginBottom: '12px',
                '--color-checked': 'var(--ion-color-dark, #121212)',
                '--indicator-color': '#ffffff',
              }}
              onIonChange={e => {
                const v = e.detail.value as TabKey;
                if (v === 'lock' || v === 'home') setActiveTab(v);
              }}
            >
              <IonSegmentButton value="lock">
                <IonIcon icon={lockClosed} />
                <IonLabel>Lock Screen</IonLabel>
              </IonSegmentButton>
              <IonSegmentButton value="home">
                <IonIcon icon={apps} />
                <IonLabel>Homescreen</IonLabel>
              </IonSegmentButton>
            </IonSegment>

            <p
              style={{
                padding: '0 16px',
                margin: '0 0 12px',
                fontSize: '0.82rem',
                color: 'var(--ion-color-medium)',
                textAlign: 'center',
                lineHeight: '1.35',
              }}
            >
              {activeTab === 'lock'
                ? 'Set default Lock Screen slots below, or long-press any widget on iOS → Edit Widget to customize individual widgets.'
                : 'Set default Home Screen slots below, or long-press any widget on iOS → Edit Widget to pick habits for unlimited widgets.'}
            </p>

            <HabitsPool habits={poolHabits} />

            <PhoneMockupPreview
              activeTab={activeTab}
              widgetSpaces={widgetSpaces}
              habitById={habitById}
              isDragging={activeDragId !== null}
            />
          </div>

          <DragOverlay dropAnimation={null}>
            {activeHabit ? (
              <div style={{ width: 110, height: 60 }}>
                <HabitBadgeVisual habit={activeHabit} />
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      </IonContent>
    </IonPage>
  );
};

export default WidgetConfig;
