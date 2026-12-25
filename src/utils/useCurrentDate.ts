import { useState, useEffect } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { BehaviorSubject } from 'rxjs';
import { getTodayString } from './Utilities';

const currentDateSubject = new BehaviorSubject<string>(getTodayString());

let activeSubscribers = 0;
let intervalId: ReturnType<typeof setInterval> | null = null;
let appListenerHandle: Promise<{ remove: () => Promise<void> }> | null = null;

const syncToday = () => {
  const today = getTodayString();
  if (today !== currentDateSubject.value) {
    currentDateSubject.next(today);
  }
};

const retainDateListener = () => {
  activeSubscribers += 1;
  if (activeSubscribers > 1) return;

  syncToday();
  appListenerHandle = CapacitorApp.addListener('appStateChange', ({ isActive }) => {
    if (isActive) {
      syncToday();
    }
  });

  // Fallback check every minute to handle midnight rollover while app is active
  intervalId = setInterval(syncToday, 60000);
};

const releaseDateListener = () => {
  activeSubscribers = Math.max(0, activeSubscribers - 1);
  if (activeSubscribers > 0) return;

  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
  if (appListenerHandle) {
    const handle = appListenerHandle;
    appListenerHandle = null;
    void handle.then(listener => listener.remove()).catch(() => undefined);
  }
};

export function useCurrentDate() {
  const [currentDate, setCurrentDate] = useState(currentDateSubject.value);

  useEffect(() => {
    retainDateListener();
    const sub = currentDateSubject.subscribe(val => {
      setCurrentDate(val);
    });
    return () => {
      sub.unsubscribe();
      releaseDateListener();
    };
  }, []);

  return currentDate;
}
