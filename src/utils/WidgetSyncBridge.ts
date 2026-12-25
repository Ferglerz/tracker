import { registerPlugin } from '@capacitor/core';

export interface WidgetSyncOptions {
  key: string;
  group: string;
  value?: string;
}

export interface WidgetSyncPlugin {
  getItem(options: { key: string; group: string }): Promise<{ results: string | null }>;
  setItem(options: { key: string; value: string; group: string }): Promise<{ results: boolean }>;
  removeItem(options: { key: string; group: string }): Promise<{ results: boolean }>;
  reloadAllTimelines(): Promise<{ results: boolean }>;
  reloadTimelines(options: { ofKind: string }): Promise<{ results: boolean }>;
}

export const WidgetSync = registerPlugin<WidgetSyncPlugin>('WidgetSync');
