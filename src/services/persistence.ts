import type { Store } from '@tauri-apps/plugin-store';
import { isTauriRuntime, type PersistedSession } from './platform';

const SETTINGS_KEY = 'matter.settings.v1';
const SESSION_KEY = 'matter.session.v1';
const STORE_FILE = 'matter-preferences.json';

let storePromise: Promise<Store> | null = null;

async function getTauriStore() {
  if (!storePromise) {
    storePromise = import('@tauri-apps/plugin-store').then(({ load }) =>
      load(STORE_FILE, { autoSave: false, defaults: {} }),
    );
  }
  return storePromise;
}

export async function loadPersistedValue<T>(key: string): Promise<T | null> {
  if (isTauriRuntime()) {
    try {
      const store = await getTauriStore();
      const val = await store.get<T>(key);
      return val ?? null;
    } catch {
      return null;
    }
  }
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export async function savePersistedValue<T>(key: string, value: T): Promise<void> {
  if (isTauriRuntime()) {
    const store = await getTauriStore();
    await store.set(key, value);
    await store.save();
    return;
  }
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota errors in test environments
  }
}

export const persistence = {
  loadSettings<T>(): Promise<T | null> {
    return loadPersistedValue<T>(SETTINGS_KEY);
  },
  saveSettings<T>(settings: T): Promise<void> {
    return savePersistedValue(SETTINGS_KEY, settings);
  },
  loadSession(): Promise<PersistedSession | null> {
    return loadPersistedValue<PersistedSession>(SESSION_KEY);
  },
  saveSession(session: PersistedSession): Promise<void> {
    return savePersistedValue(SESSION_KEY, session);
  },
};
