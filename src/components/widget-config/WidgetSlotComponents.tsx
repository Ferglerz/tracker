import React from 'react';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import { IonIcon, IonItem } from '@ionic/react';
import { Squircle } from '@components/Squircle';
import { HabitEntity } from '@utils/HabitEntity';
import { adjustColor, getContrastText } from '@utils/Utilities';
import { formatQuantity } from '@utils/HabitEffects';
import { getIcon } from '@utils/iconUtils';
import { HABITS_POOL_ID } from '@utils/widgetDropLogic';

const WIDGET_ITEM_STYLE: Record<string, string> = {
  '--min-height': '60px',
  '--padding-start': '0',
  '--inner-padding-end': '0',
  '--background': 'transparent',
  '--background-hover': 'transparent',
  '--border-width': '0',
  overflow: 'visible',
};

const badgeContainerStyle: React.CSSProperties = {
  position: 'relative',
  width: '100%',
  height: '100%',
  userSelect: 'none',
  touchAction: 'none',
};

const badgeContentStyle: React.CSSProperties = {
  position: 'absolute',
  top: 0,
  left: 0,
  width: '100%',
  height: '100%',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  fontWeight: 'bold',
  fontSize: '0.9rem',
  padding: '6px',
  textAlign: 'center',
  boxSizing: 'border-box',
};

const poolContainerStyle: React.CSSProperties = {
  padding: '12px 16px',
  borderRadius: '18px',
  marginBottom: '16px',
  border: '1px solid var(--ion-card-border, rgba(255,255,255,0.06))',
  boxShadow: '0 4px 16px rgba(0,0,0,0.15)',
};

const poolScrollStyle: React.CSSProperties = {
  display: 'flex',
  gap: '12px',
  overflowX: 'auto',
  padding: '8px 4px',
  WebkitOverflowScrolling: 'touch',
};

const poolItemStyle: React.CSSProperties = {
  flex: '0 0 110px',
  height: '60px',
};

export const HabitBadgeVisual: React.FC<{
  habit: HabitEntity;
  dragging?: boolean;
  variant?: 'lock' | 'home';
}> = ({ habit, dragging, variant = 'home' }) => {
  const isLock = variant === 'lock';
  const contrastColor = getContrastText(habit.bgColor);

  return (
    <div
      style={{
        ...badgeContainerStyle,
        opacity: dragging ? 0.35 : 1,
        height: isLock ? '32px' : '60px',
      }}
    >
      {isLock ? (
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            borderRadius: '8px',
            background: 'rgba(255, 255, 255, 0.15)',
            border: '1px solid rgba(255, 255, 255, 0.25)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '4px 8px',
            boxSizing: 'border-box',
            color: '#ffffff',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', overflow: 'hidden', width: '70%' }}>
            {habit.icon && (
              <IonIcon
                style={{ fontSize: '0.85rem', color: '#ffffff', flexShrink: 0 }}
                icon={getIcon(habit.icon)}
              />
            )}
            <span style={{ fontSize: '0.65rem', fontWeight: 'bold', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {habit.name}
            </span>
          </div>
          <span style={{ fontSize: '0.65rem', fontWeight: 'bold', opacity: 0.9 }}>
            {habit.type === 'quantity' ? formatQuantity(habit.quantity) : (habit.quantity > 0 ? '✓' : '○')}
          </span>
        </div>
      ) : (
        <>
          <Squircle
            width="100%"
            height="100%"
            cornerRadius={16}
            fill={[adjustColor(habit.bgColor, { lighter: true }), habit.bgColor]}
            style={{ position: 'absolute', top: 0, left: 0 }}
          />
          <div style={{ ...badgeContentStyle, color: contrastColor }}>
            {habit.icon && (
              <IonIcon
                size="large"
                style={{ marginRight: '6px', color: contrastColor }}
                icon={getIcon(habit.icon)}
              />
            )}
            {habit.name.length > 10 ? (
              <span style={{ fontSize: '0.75rem', lineHeight: 1.1 }}>{habit.name}</span>
            ) : (
              <span>{habit.name}</span>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export const DraggableHabitBadge: React.FC<{ habit: HabitEntity }> = ({ habit }) => {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `pool-${habit.id}`,
    data: { habitId: habit.id },
  });

  return (
    <div
      ref={setNodeRef}
      id={`pool-${habit.id}`}
      {...listeners}
      {...attributes}
      aria-label={`Drag ${habit.name} to a widget slot`}
      style={{ width: '100%', height: '100%' }}
    >
      <HabitBadgeVisual habit={habit} dragging={isDragging} />
    </div>
  );
};

export const OccupiedWidgetSlot: React.FC<{
  spaceId: string;
  habit: HabitEntity;
  isLock?: boolean;
}> = ({ spaceId, habit, isLock }) => {
  const {
    attributes,
    listeners,
    setNodeRef: setDragRef,
    isDragging,
  } = useDraggable({
    id: `slot-${spaceId}-${habit.id}`,
    data: { habitId: habit.id, spaceId },
  });
  const { setNodeRef: setDropRef, isOver } = useDroppable({ id: spaceId });

  const setRefs = (el: HTMLDivElement | null) => {
    setDragRef(el);
    setDropRef(el);
  };

  const height = isLock ? '32px' : '60px';

  return (
    <div
      ref={setRefs}
      {...listeners}
      {...attributes}
      aria-label={`Move ${habit.name} or return it to available habits`}
      style={{ width: '100%', height }}
    >
      {isDragging ? (
        <div
          style={{
            position: 'relative',
            width: '100%',
            height,
            minHeight: height,
          }}
        >
          <Squircle
            width="100%"
            height="100%"
            cornerRadius={isLock ? 8 : 16}
            dashed={true}
            strokeWidth={isLock ? 1.5 : 2}
            stroke={isLock ? '#ffffff' : 'var(--ion-color-primary, #3880f4)'}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              height: '100%',
            }}
          />
        </div>
      ) : (
        <div
          style={{
            position: 'relative',
            minHeight: height,
            height,
            borderRadius: isLock ? 8 : 16,
            outline: isOver ? '2px solid var(--ion-color-primary, #3880f4)' : 'none',
            outlineOffset: 2,
          }}
        >
          <HabitBadgeVisual habit={habit} dragging={false} variant={isLock ? 'lock' : 'home'} />
        </div>
      )}
    </div>
  );
};

export const DroppableSlot: React.FC<{
  id: string;
  isHighlighted: boolean;
  isLock?: boolean;
}> = ({ id, isHighlighted, isLock }) => {
  const { setNodeRef, isOver } = useDroppable({ id });
  const height = isLock ? '32px' : '60px';

  return (
    <div
      ref={setNodeRef}
      style={{
        position: 'relative',
        width: '100%',
        height,
        minHeight: height,
      }}
    >
      <Squircle
        width="100%"
        height="100%"
        cornerRadius={isLock ? 8 : 16}
        dashed={true}
        strokeWidth={isLock ? 1.5 : 2}
        stroke={isOver || isHighlighted
          ? (isLock ? '#ffffff' : 'var(--ion-color-primary, #3880f4)')
          : (isLock ? 'rgba(255,255,255,0.25)' : 'var(--ion-color-step-300, #cccccc)')}
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: '100%',
          height: '100%',
          transition: 'stroke 0.2s ease',
        }}
      />
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: isLock ? 'rgba(255,255,255,0.4)' : 'var(--ion-color-medium, #888888)',
          fontSize: isLock ? '0.75rem' : '0.7rem',
          fontWeight: isLock ? 'normal' : 500,
        }}
      >
        {isLock ? '+' : 'Empty Slot'}
      </div>
    </div>
  );
};

export const HabitsPool: React.FC<{ habits: HabitEntity[] }> = ({ habits }) => {
  const { setNodeRef, isOver } = useDroppable({ id: HABITS_POOL_ID });

  return (
    <div
      ref={setNodeRef}
      style={{
        ...poolContainerStyle,
        backgroundColor: isOver
          ? 'rgba(var(--ion-color-primary-rgb, 56, 128, 244), 0.12)'
          : 'var(--ion-card-background, rgba(0,0,0,0.03))',
        borderColor: isOver
          ? 'var(--ion-color-primary, #3880f4)'
          : 'var(--ion-card-border, rgba(255,255,255,0.06))',
        transition: 'all 0.2s ease',
      }}
    >
      <h3 style={{ margin: '0 0 10px 4px', fontSize: '0.85rem', fontWeight: 700, opacity: 0.8 }}>
        Available Habits {habits.length > 0 && `(${habits.length})`}
      </h3>
      {habits.length === 0 ? (
        <div style={{ padding: '16px', textAlign: 'center', color: 'var(--ion-color-medium)', fontSize: '0.85rem' }}>
          All habits are assigned to widgets.
        </div>
      ) : (
        <div style={poolScrollStyle}>
          {habits.map(habit => (
            <div key={habit.id} style={poolItemStyle}>
              <IonItem style={WIDGET_ITEM_STYLE} lines="none">
                <DraggableHabitBadge habit={habit} />
              </IonItem>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
