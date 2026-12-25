// Home.tsx
import React, { useState, useCallback, useEffect, useRef } from 'react';
import { useHistory, useLocation } from 'react-router-dom';
import {
  IonContent,
  IonHeader,
  IonPage,
  IonAlert,
  useIonToast,
} from '@ionic/react';
import { HabitEntity } from '@utils/HabitEntity';
import { AppliedHabitEffect, formatQuantity } from '@utils/HabitEffects';
import HabitForm from '@components/HabitForm';
import HabitList from '@components/HabitList';
import { TopToolbar } from '@components/TopToolbar';
import { useHabits } from '@utils/useHabits';
import { HabitCSVService } from '@utils/ImportCSV';

const EmptyState: React.FC = () => (
  <div className="ion-padding ion-text-center" style={{ marginTop: '2rem' }}>
    Add a new habit to track with the + button, top right.
  </div>
);

const Home: React.FC = () => {
  const { habits } = useHabits();
  const [present, dismiss] = useIonToast();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<HabitEntity | undefined>();
  const [habitToDelete, setHabitToDelete] = useState<HabitEntity | null>(null);
  const [openCalendarId, setOpenCalendarId] = useState<string | null>(null);
  const location = useLocation();
  const history = useHistory();
  const handledDeepLink = useRef<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const openHabitId = params.get('openHabit');
    if (!openHabitId) {
      handledDeepLink.current = null;
      return;
    }
    if (handledDeepLink.current === openHabitId) return;

    handledDeepLink.current = openHabitId;
    let cancelled = false;
    const clearDeepLinkParam = () => {
      params.delete('openHabit');
      history.replace({
        pathname: location.pathname,
        search: params.toString() ? `?${params.toString()}` : '',
      });
    };

    void HabitEntity.loadAll().then((loadedHabits) => {
      if (cancelled) return;
      if (loadedHabits.some((habit) => habit.id === openHabitId)) {
        setOpenCalendarId(openHabitId);
      } else {
        present({
          message: 'Habit from link was not found.',
          duration: 2500,
          position: 'top',
          color: 'warning',
        });
      }

      clearDeepLinkParam();
    }).catch(() => {
      if (!cancelled) {
        present({
          message: 'Failed to open habit from link.',
          duration: 2500,
          position: 'top',
          color: 'danger',
        });
        clearDeepLinkParam();
      }
    });

    return () => {
      cancelled = true;
    };
  }, [history, location.pathname, location.search, present]);

  const handleHabitForm = useCallback((isOpen: boolean, habit?: HabitEntity) => {
    setIsMenuOpen(isOpen);
    setEditingHabit(isOpen ? habit : undefined);
  }, []);

  const handleEditHabit = useCallback((habit: HabitEntity) => {
    handleHabitForm(true, habit);
  }, [handleHabitForm]);

  const handleRequestDelete = useCallback((habit: HabitEntity) => {
    setHabitToDelete(habit);
  }, []);

  const handleNewHabit = useCallback(() => {
    handleHabitForm(true);
  }, [handleHabitForm]);

  const handleCloseForm = useCallback(() => {
    handleHabitForm(false);
  }, [handleHabitForm]);

  const handleDeleteHabit = useCallback(async () => {
    if (!habitToDelete) return;

    try {
      await HabitEntity.delete(habitToDelete.id);
      setHabitToDelete(null);
      present({
        message: 'Habit deleted successfully',
        duration: 2000,
        position: 'bottom',
      });
    } catch {
      present({
        message: 'Failed to delete habit',
        duration: 2000,
        position: 'bottom',
        color: 'danger',
      });
    }
  }, [habitToDelete, present]);

  const handleExport = useCallback(async () => {
    try {
      await HabitCSVService.exportHabits(habits);
      present({
        message: 'Export completed successfully',
        duration: 2000,
        position: 'bottom',
      });
    } catch (error) {
      present({
        message: 'Failed to export habit data',
        duration: 2000,
        position: 'bottom',
        color: 'danger',
      });
      throw error;
    }
  }, [habits, present]);

  const handleImport = useCallback(async (file: File) => {
    try {
      const parsedData = await HabitCSVService.parseCSVFile(file);
      await HabitEntity.mergeImportedData(parsedData);
      present({
        message: 'Import completed successfully',
        duration: 2000,
        position: 'bottom',
      });
    } catch (error) {
      present({
        message: 'Failed to import habit data',
        duration: 2000,
        position: 'bottom',
        color: 'danger',
      });
      throw error;
    }
  }, [present]);

  const handleToggleCalendar = useCallback((habitId: string) => {
    setOpenCalendarId(current => current === habitId ? null : habitId);
  }, []);

  const handleEffectsApplied = useCallback((affected: AppliedHabitEffect[]) => {
    if (affected.length === 0) return;
    const summary = affected
      .map(item => {
        if (item.type === 'checkbox') {
          return `${item.habitName} (${item.newQuantity > 0 ? 'checked' : 'unchecked'})`;
        }
        const sign = item.delta >= 0 ? '+' : '-';
        const unit = item.unit ? ` ${item.unit}` : '';
        return `${item.habitName} (${sign}${formatQuantity(Math.abs(item.delta))}${unit})`;
      })
      .join(', ');

    void dismiss().catch(() => undefined).finally(() => {
      present({
        message: `Updated ${summary}`,
        duration: 1800,
        position: 'bottom',
      });
    });
  }, [dismiss, present]);

  const handleReorder = useCallback(async (event: CustomEvent) => {
    const { from, to } = event.detail;
    const sortedHabits = [...habits].sort((a, b) => (a.listOrder || 0) - (b.listOrder || 0));
    const [movedItem] = sortedHabits.splice(from, 1);
    sortedHabits.splice(to, 0, movedItem);

    const updatedOrders = sortedHabits.map((habit, index) => ({
      id: habit.id,
      listOrder: index + 1,
    }));

    try {
      await HabitEntity.updateListOrder(updatedOrders);
      event.detail.complete();
    } catch {
      present({
        message: 'Failed to update habit order',
        duration: 2000,
        position: 'bottom',
        color: 'danger',
      });
      event.detail.complete(false);
    }
  }, [habits, present]);

  return (
    <IonPage>
      <IonHeader>
        <TopToolbar
          onExport={handleExport}
          onImport={handleImport}
          hasHabits={habits.length > 0}
          onNewHabit={handleNewHabit}
        />
      </IonHeader>
      <IonContent>
        {habits.length === 0 ? (
          <EmptyState />
        ) : (
          <HabitList
            habits={habits}
            onEdit={handleEditHabit}
            onDelete={handleRequestDelete}
            openCalendarId={openCalendarId}
            onToggleCalendar={handleToggleCalendar}
            onReorder={handleReorder}
            onEffectsApplied={handleEffectsApplied}
          />
        )}

        <HabitForm
          isOpen={isMenuOpen}
          title={editingHabit ? "Edit Habit" : "New Habit"}
          editedHabit={editingHabit}
          allHabits={habits}
          onClose={handleCloseForm}
        />

        <IonAlert
          isOpen={!!habitToDelete}
          onDidDismiss={() => setHabitToDelete(null)}
          header="Delete Habit"
          message={`Are you sure you want to delete "${habitToDelete?.name}"? This action cannot be undone.`}
          buttons={[
            { text: 'Cancel', role: 'cancel', handler: () => setHabitToDelete(null) },
            { text: 'Delete', role: 'destructive', handler: handleDeleteHabit }
          ]}
        />
      </IonContent>
    </IonPage>
  );
};
export default Home;