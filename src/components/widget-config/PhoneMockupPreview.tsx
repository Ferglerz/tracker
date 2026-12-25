import React, { useMemo } from 'react';
import { HabitEntity } from '@utils/HabitEntity';
import type { TabKey, WidgetSpace } from '@utils/widgetDropLogic';
import { DroppableSlot, OccupiedWidgetSlot } from './WidgetSlotComponents';

const mockPhoneFrameStyle: React.CSSProperties = {
  border: '12px solid #1c1c1e',
  borderRadius: '42px',
  background: '#000000',
  width: '290px',
  height: '520px',
  margin: '12px auto 20px',
  position: 'relative',
  boxShadow: '0 20px 40px rgba(0, 0, 0, 0.35), inset 0 0 4px rgba(255,255,255,0.15)',
  boxSizing: 'border-box',
  overflow: 'hidden',
};

const mockScreenStyle = (activeTab: TabKey): React.CSSProperties => ({
  width: '100%',
  height: '100%',
  borderRadius: '30px',
  background: activeTab === 'lock'
    ? 'linear-gradient(135deg, #1f2041 0%, #4b3f72 50%, #119da4 100%)'
    : 'linear-gradient(135deg, #0f172a 0%, #1e293b 60%, #334155 100%)',
  position: 'relative',
  display: 'flex',
  flexDirection: 'column',
  boxSizing: 'border-box',
  padding: '0px 12px 12px',
  userSelect: 'none',
});

const statusBarStyle: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  padding: '8px 12px 2px',
  color: '#ffffff',
  width: '100%',
  boxSizing: 'border-box',
  zIndex: 10,
};

const homeIndicatorStyle: React.CSSProperties = {
  position: 'absolute',
  bottom: '6px',
  left: '50%',
  transform: 'translateX(-50%)',
  width: '100px',
  height: '4px',
  borderRadius: '2px',
  background: 'rgba(255, 255, 255, 0.4)',
  pointerEvents: 'none',
  zIndex: 10,
};

const lockScreenContentStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  flex: 1,
  paddingTop: '20px',
  color: '#ffffff',
  position: 'relative',
};

const lockScreenDateStyle: React.CSSProperties = {
  fontSize: '0.62rem',
  fontWeight: 500,
  letterSpacing: '0.08em',
  textTransform: 'uppercase',
  opacity: 0.9,
  marginBottom: '2px',
};

const lockScreenTimeStyle: React.CSSProperties = {
  fontSize: '3.3rem',
  fontWeight: 200,
  fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  lineHeight: 1,
  marginBottom: '16px',
  opacity: 0.95,
};

const lockWidgetTrayStyle: React.CSSProperties = {
  width: '100%',
  background: 'rgba(255, 255, 255, 0.08)',
  backdropFilter: 'blur(16px)',
  WebkitBackdropFilter: 'blur(16px)',
  borderRadius: '16px',
  border: '1px solid rgba(255, 255, 255, 0.1)',
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  padding: '8px 10px',
  minHeight: '94px',
  boxSizing: 'border-box',
};

const lockWidgetStyle: React.CSSProperties = {
  width: '47%',
  display: 'flex',
  flexDirection: 'column',
  gap: '4px',
};

const lockWidgetTitleStyle: React.CSSProperties = {
  fontSize: '0.5rem',
  fontWeight: 700,
  letterSpacing: '0.05em',
  opacity: 0.55,
  textAlign: 'center',
  textTransform: 'uppercase',
  color: '#ffffff',
};

const lockWidgetGridStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: '4px',
};

const lockDividerStyle: React.CSSProperties = {
  width: '1px',
  height: '52px',
  background: 'rgba(255, 255, 255, 0.15)',
};

const lockScreenBottomInfoStyle: React.CSSProperties = {
  position: 'absolute',
  bottom: '22px',
  fontSize: '0.62rem',
  opacity: 0.55,
  letterSpacing: '0.02em',
  textAlign: 'center',
  width: '100%',
};

const homeScreenContentStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  flex: 1,
  paddingTop: '8px',
  justifyContent: 'space-between',
};

const homeGridStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(4, 1fr)',
  gap: '8px 10px',
  width: '100%',
  boxSizing: 'border-box',
};

const homeWidgetCardBase: React.CSSProperties = {
  gridRow: 'span 2',
  background: 'rgba(28, 28, 30, 0.85)',
  backdropFilter: 'blur(16px)',
  WebkitBackdropFilter: 'blur(16px)',
  borderRadius: '18px',
  border: '1px solid rgba(255, 255, 255, 0.07)',
  boxShadow: '0 6px 16px rgba(0,0,0,0.3)',
  padding: '8px',
  display: 'flex',
  flexDirection: 'column',
  height: '246px',
  boxSizing: 'border-box',
};

const homeWidgetSmallStyle: React.CSSProperties = {
  ...homeWidgetCardBase,
  gridColumn: 'span 2',
};

const homeWidgetMediumStyle: React.CSSProperties = {
  ...homeWidgetCardBase,
  gridColumn: 'span 4',
};

const homeWidgetTitleStyle: React.CSSProperties = {
  fontSize: '0.55rem',
  fontWeight: 'bold',
  opacity: 0.6,
  color: '#ffffff',
  marginBottom: '6px',
  paddingLeft: '2px',
};

const smallGridStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateRows: 'repeat(4, 1fr)',
  gap: '4px',
  flex: 1,
};

const mediumGridStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(2, 1fr)',
  gridTemplateRows: 'repeat(4, 1fr)',
  gridAutoFlow: 'row',
  gap: '4px 8px',
  flex: 1,
};

const dockStyle: React.CSSProperties = {
  background: 'rgba(255, 255, 255, 0.15)',
  backdropFilter: 'blur(20px)',
  WebkitBackdropFilter: 'blur(20px)',
  borderRadius: '18px',
  display: 'flex',
  justifyContent: 'space-around',
  alignItems: 'center',
  padding: '8px 10px',
  height: '52px',
  width: '100%',
  boxSizing: 'border-box',
  marginBottom: '8px',
  boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
};

const MockAppIcon: React.FC<{
  name: string;
  icon: string;
  bg: string;
  inDock?: boolean;
}> = ({ name, icon, bg, inDock = false }) => (
  <div
    style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      width: '100%',
      height: inDock ? 'auto' : '54px',
    }}
  >
    <div
      style={{
        width: inDock ? '38px' : '36px',
        height: inDock ? '38px' : '36px',
        borderRadius: '9px',
        background: bg,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: '1.25rem',
        boxShadow: '0 2px 5px rgba(0,0,0,0.15)',
      }}
    >
      {icon}
    </div>
    {name && (
      <span
        style={{
          fontSize: '0.45rem',
          color: '#ffffff',
          marginTop: '2.5px',
          fontWeight: 600,
          textAlign: 'center',
          maxWidth: '44px',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {name}
      </span>
    )}
  </div>
);

interface PhoneMockupPreviewProps {
  activeTab: TabKey;
  widgetSpaces: WidgetSpace[];
  habitById: Map<string, HabitEntity>;
  isDragging: boolean;
}

export const PhoneMockupPreview: React.FC<PhoneMockupPreviewProps> = ({
  activeTab,
  widgetSpaces,
  habitById,
  isDragging,
}) => {
  const spaceById = useMemo(() => {
    const map = new Map<string, WidgetSpace>();
    widgetSpaces.forEach(space => map.set(space.id, space));
    return map;
  }, [widgetSpaces]);

  const renderSpaceSlot = (spaceId: string, isLock = false) => {
    const space = spaceById.get(spaceId);
    if (!space) return null;

    const assignedHabit = space.isOccupied && space.habitId
      ? habitById.get(space.habitId)
      : undefined;

    return (
      <div key={space.id} id={space.id} style={{ width: '100%', height: isLock ? '32px' : '44px' }}>
        {assignedHabit ? (
          <OccupiedWidgetSlot spaceId={space.id} habit={assignedHabit} isLock={isLock} />
        ) : (
          <DroppableSlot id={space.id} isHighlighted={isDragging} isLock={isLock} />
        )}
      </div>
    );
  };

  const renderSlotGroup = (prefix: string, count: number, isLock = false) =>
    Array.from({ length: count }, (_, idx) => renderSpaceSlot(`${prefix}-${idx + 1}`, isLock));

  return (
    <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={mockPhoneFrameStyle}>
        <div style={mockScreenStyle(activeTab)}>
          <div style={statusBarStyle}>
            <span style={{ fontSize: '0.62rem', fontWeight: 600 }}>9:41</span>
            <div style={{ display: 'flex', gap: '3px', alignItems: 'center' }}>
              <span style={{ fontSize: '0.62rem' }}>📶</span>
              <span style={{ fontSize: '0.62rem' }}>🔋</span>
            </div>
          </div>

          {activeTab === 'lock' && (
            <div style={lockScreenContentStyle}>
              <div style={lockScreenDateStyle}>Friday, June 5</div>
              <div style={lockScreenTimeStyle}>09:41</div>

              <div style={lockWidgetTrayStyle}>
                <div style={lockWidgetStyle}>
                  <div style={lockWidgetTitleStyle}>Widget 1</div>
                  <div style={lockWidgetGridStyle}>
                    {renderSlotGroup('lock1', 2, true)}
                  </div>
                </div>
                <div style={lockDividerStyle} />
                <div style={lockWidgetStyle}>
                  <div style={lockWidgetTitleStyle}>Widget 2</div>
                  <div style={lockWidgetGridStyle}>
                    {renderSlotGroup('lock2', 2, true)}
                  </div>
                </div>
              </div>

              <div style={lockScreenBottomInfoStyle}>
                Drag widgets back to pool to remove
              </div>
            </div>
          )}

          {activeTab === 'home' && (
            <div style={homeScreenContentStyle}>
              <div style={homeGridStyle}>
                <div style={homeWidgetSmallStyle}>
                  <span style={homeWidgetTitleStyle}>Habits Small I</span>
                  <div style={smallGridStyle}>
                    {renderSlotGroup('small1', 4)}
                  </div>
                </div>

                <MockAppIcon name="Safari" icon="🧭" bg="linear-gradient(to bottom, #00c6ff, #0072ff)" />
                <MockAppIcon name="Photos" icon="🌸" bg="#ffffff" />
                <MockAppIcon name="Mail" icon="✉️" bg="linear-gradient(to bottom, #2980b9, #2c3e50)" />

                <div style={homeWidgetMediumStyle}>
                  <span style={homeWidgetTitleStyle}>Habits Medium I</span>
                  <div style={mediumGridStyle}>
                    {renderSlotGroup('medium1', 8)}
                  </div>
                </div>

                <div style={homeWidgetSmallStyle}>
                  <span style={homeWidgetTitleStyle}>Habits Small II</span>
                  <div style={smallGridStyle}>
                    {renderSlotGroup('small2', 4)}
                  </div>
                </div>

                <MockAppIcon name="Music" icon="🎵" bg="linear-gradient(to bottom, #ff5e62, #ff9966)" />
                <MockAppIcon name="Settings" icon="⚙️" bg="#8e8e93" />

                <div style={homeWidgetMediumStyle}>
                  <span style={homeWidgetTitleStyle}>Habits Medium II</span>
                  <div style={mediumGridStyle}>
                    {renderSlotGroup('medium2', 8)}
                  </div>
                </div>
              </div>

              <div style={dockStyle}>
                <MockAppIcon name="" icon="📞" bg="linear-gradient(to bottom, #a8ff78, #78ffd6)" inDock />
                <MockAppIcon name="" icon="💬" bg="linear-gradient(to bottom, #11998e, #38ef7d)" inDock />
                <MockAppIcon name="" icon="🎵" bg="linear-gradient(to bottom, #ff5e62, #ff9966)" inDock />
                <MockAppIcon name="" icon="🏋️‍♂️" bg="linear-gradient(to bottom, #f12711, #f5af19)" inDock />
              </div>
            </div>
          )}

          <div style={homeIndicatorStyle} />
        </div>
      </div>
    </div>
  );
};
