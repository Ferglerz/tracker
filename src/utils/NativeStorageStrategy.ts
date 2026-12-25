// NativeStorageStrategy.ts
import { StorageStrategy } from '@utils/TypesAndProps';
import { WidgetSync } from '@utils/WidgetSyncBridge';

export class NativeStorageStrategy implements StorageStrategy {
  private group: string;

  constructor(group: string) {
    this.group = group;
  }

  async save(key: string, value: unknown): Promise<void> {
    try {
      await WidgetSync.setItem({
        key,
        value: JSON.stringify(value),
        group: this.group,
      });
    } catch (error) {
      console.error('Failed to save to native storage:', error);
      throw error;
    }
  }

  async load(key: string): Promise<unknown | null> {
    try {
      const result = await WidgetSync.getItem({
        key,
        group: this.group,
      });

      if (result && typeof result.results === 'string' && result.results.length > 0) {
        return JSON.parse(result.results);
      }
      return null;
    } catch (error) {
      // Defensive fallback if an older native bridge rejects on missing keys.
      if (error instanceof Error && /could not get item/i.test(error.message)) {
        return null;
      }
      console.error('Native storage load error:', error);
      throw error;
    }
  }

  async clear(key: string): Promise<void> {
    await WidgetSync.removeItem({
      key,
      group: this.group,
    });
  }
}