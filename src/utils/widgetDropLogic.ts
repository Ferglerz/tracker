import { CONSTANTS } from '@utils/Constants';
import { HabitEntity } from '@utils/HabitEntity';
import type { Habit } from '@utils/TypesAndProps';

export const HABITS_POOL_ID = 'habits-pool';

export type TabKey = 'lock' | 'home';

export interface WidgetSpace {
  id: string;
  type: string;
  order: number;
  isOccupied: boolean;
  habitId?: string;
}

export interface WidgetSectionDef {
  title: string;
  spaces: number;
  type: string;
}

export interface DropComputeResult {
  nextSpaces: WidgetSpace[];
  batch: { habitId: string; widgets: Habit.Widgets }[];
}

export const createEmptySpaces = (section: WidgetSectionDef): WidgetSpace[] =>
  Array.from({ length: section.spaces }, (_, index) => ({
    id: `${section.type}-${index + 1}`,
    type: section.type,
    order: index + 1,
    isOccupied: false,
  }));

export function getWidgetSpaces(habits: HabitEntity[]): WidgetSpace[] {
  const spaces = CONSTANTS.WIDGET_SECTIONS.flatMap(section => createEmptySpaces(section));

  const habitAssignments: Record<string, string> = {};
  habits.forEach(habit => {
    habit.widgetAssignment?.assignments?.forEach(assignment => {
      const spaceId = `${assignment.type}-${assignment.order}`;
      if (!habitAssignments[spaceId]) {
        habitAssignments[spaceId] = habit.id;
      }
    });
  });

  return spaces.map(space => {
    if (habitAssignments[space.id]) {
      return {
        ...space,
        isOccupied: true,
        habitId: habitAssignments[space.id],
      };
    }
    return space;
  });
}

export function getAssignedIds(widgetSpaces: WidgetSpace[], activeTab: TabKey): Set<string> {
  const assigned = new Set<string>();
  widgetSpaces.forEach(space => {
    if (space.isOccupied && space.habitId) {
      if (activeTab === 'lock' && space.type.startsWith('lock')) {
        assigned.add(space.habitId);
      }
      if (
        activeTab === 'home' &&
        (space.type.startsWith('small') || space.type.startsWith('medium'))
      ) {
        assigned.add(space.habitId);
      }
    }
  });
  return assigned;
}

export function parseSlotId(spaceId: string): { type: string; order: number } | null {
  const i = spaceId.lastIndexOf('-');
  if (i <= 0) return null;
  const type = spaceId.slice(0, i);
  const order = parseInt(spaceId.slice(i + 1), 10);
  if (!type || Number.isNaN(order)) return null;
  return { type, order };
}

export function removeAssignmentSlot(
  assignments: Habit.WidgetsAssignment[],
  type: string,
  order: number,
): Habit.WidgetsAssignment[] {
  return assignments.filter(a => !(a.type === type && a.order === order));
}

function replaceAssignmentType(
  assignments: Habit.WidgetsAssignment[],
  type: string,
  order: number,
): Habit.WidgetsAssignment[] {
  return [
    ...assignments.filter(assignment => assignment.type !== type),
    { type, order },
  ];
}

export function habitWidgetsOrEmpty(h: HabitEntity): Habit.Widgets {
  return h.widgetAssignment ?? { assignments: [] };
}

export function computeDrop(
  prevSpaces: WidgetSpace[],
  habitById: Map<string, HabitEntity>,
  habitId: string,
  targetId: string,
  activeSpaceId?: string,
): DropComputeResult {
  const habit = habitById.get(habitId);
  if (!habit) return { nextSpaces: prevSpaces, batch: [] };

  if (targetId === HABITS_POOL_ID) {
    const sourceSpace = activeSpaceId ? prevSpaces.find(s => s.id === activeSpaceId) : undefined;
    if (!sourceSpace) return { nextSpaces: prevSpaces, batch: [] };

    const newAssignments = removeAssignmentSlot(
      habitWidgetsOrEmpty(habit).assignments,
      sourceSpace.type,
      sourceSpace.order,
    );
    const nextSpaces = prevSpaces.map(s =>
      s.id === sourceSpace.id ? { ...s, isOccupied: false, habitId: undefined } : s,
    );
    return {
      nextSpaces,
      batch: [{ habitId, widgets: { assignments: newAssignments } }],
    };
  }

  const slot = parseSlotId(targetId);
  if (!slot) return { nextSpaces: prevSpaces, batch: [] };

  const targetSpace = prevSpaces.find(s => s.id === targetId);
  if (!targetSpace) return { nextSpaces: prevSpaces, batch: [] };

  const displacedId = targetSpace.isOccupied ? targetSpace.habitId : undefined;
  if (displacedId === habitId && activeSpaceId === targetId) {
    return { nextSpaces: prevSpaces, batch: [] };
  }

  const sourceSpace = activeSpaceId ? prevSpaces.find(s => s.id === activeSpaceId) : undefined;

  let nextSpaces = prevSpaces.map(s => ({ ...s }));
  const batch: { habitId: string; widgets: Habit.Widgets }[] = [];

  const existingForType = prevSpaces.find(
    s => s.habitId === habitId && s.isOccupied && s.type === slot.type,
  );

  if (displacedId === habitId) {
    let assignments = replaceAssignmentType(
      habitWidgetsOrEmpty(habit).assignments,
      slot.type,
      slot.order,
    );
    if (sourceSpace && sourceSpace.type !== slot.type) {
      assignments = removeAssignmentSlot(assignments, sourceSpace.type, sourceSpace.order);
    }
    nextSpaces = nextSpaces.map(space => {
      if (space.id === targetId) return { ...space, isOccupied: true, habitId };
      if (
        space.habitId === habitId &&
        (space.type === slot.type || space.id === sourceSpace?.id)
      ) {
        return { ...space, isOccupied: false, habitId: undefined };
      }
      return space;
    });
    return { nextSpaces, batch: [{ habitId, widgets: { assignments } }] };
  }

  if (displacedId) {
    const displaced = habitById.get(displacedId);
    if (!displaced) return { nextSpaces: prevSpaces, batch: [] };

    let draggedAssignments = replaceAssignmentType(
      habitWidgetsOrEmpty(habit).assignments,
      slot.type,
      slot.order,
    );
    if (sourceSpace && sourceSpace.type !== slot.type) {
      draggedAssignments = removeAssignmentSlot(
        draggedAssignments,
        sourceSpace.type,
        sourceSpace.order,
      );
    }

    let displacedAssignments = removeAssignmentSlot(
      habitWidgetsOrEmpty(displaced).assignments,
      slot.type,
      slot.order,
    );
    if (sourceSpace) {
      displacedAssignments = replaceAssignmentType(
        displacedAssignments,
        sourceSpace.type,
        sourceSpace.order,
      );
    }

    for (let i = 0; i < nextSpaces.length; i++) {
      if (nextSpaces[i].id === targetId) {
        nextSpaces[i] = { ...nextSpaces[i], isOccupied: true, habitId };
      } else if (sourceSpace && nextSpaces[i].id === sourceSpace.id) {
        nextSpaces[i] = {
          ...nextSpaces[i],
          isOccupied: true,
          habitId: displacedId,
        };
      } else if (
        existingForType &&
        existingForType.id !== targetId &&
        existingForType.id !== sourceSpace?.id &&
        nextSpaces[i].id === existingForType.id
      ) {
        nextSpaces[i] = { ...nextSpaces[i], isOccupied: false, habitId: undefined };
      }
    }

    batch.push({ habitId, widgets: { assignments: draggedAssignments } });
    batch.push({ habitId: displacedId, widgets: { assignments: displacedAssignments } });
    return { nextSpaces, batch };
  }

  let draggedAssignments = [...habitWidgetsOrEmpty(habit).assignments];

  if (existingForType) {
    draggedAssignments = replaceAssignmentType(
      draggedAssignments,
      slot.type,
      slot.order,
    );
    for (let i = 0; i < nextSpaces.length; i++) {
      if (nextSpaces[i].id === targetId) {
        nextSpaces[i] = { ...nextSpaces[i], isOccupied: true, habitId };
      } else if (
        nextSpaces[i].habitId === habitId &&
        nextSpaces[i].type === slot.type
      ) {
        nextSpaces[i] = { ...nextSpaces[i], isOccupied: false, habitId: undefined };
      }
    }
    batch.push({ habitId, widgets: { assignments: draggedAssignments } });
    return { nextSpaces, batch };
  }

  draggedAssignments = removeAssignmentSlot(draggedAssignments, slot.type, slot.order);
  if (sourceSpace) {
    draggedAssignments = removeAssignmentSlot(
      draggedAssignments,
      sourceSpace.type,
      sourceSpace.order,
    );
  }
  draggedAssignments.push({ type: slot.type, order: slot.order });

  for (let i = 0; i < nextSpaces.length; i++) {
    if (nextSpaces[i].id === targetId) {
      nextSpaces[i] = { ...nextSpaces[i], isOccupied: true, habitId };
    } else if (sourceSpace && nextSpaces[i].id === sourceSpace.id) {
      nextSpaces[i] = { ...nextSpaces[i], isOccupied: false, habitId: undefined };
    }
  }

  batch.push({ habitId, widgets: { assignments: draggedAssignments } });
  return { nextSpaces, batch };
}
