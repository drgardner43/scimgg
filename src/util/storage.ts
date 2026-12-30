/**
 * Preferences persist in localStorage, not cookies, which ride every request and can overflow
 * request headers.
 */

import { log } from './Logger';

const isBrowser = typeof window !== 'undefined' && typeof document !== 'undefined';

/**
 * Every stored key starts with one of these, which is how an export finds the app's own keys: a
 * localhost origin is shared with whatever else runs on that port. Typed, so a key under a new
 * prefix does not compile until it is listed here.
 */
const SETTING_KEY_PREFIXES = ['osrs-', 'inferno-', 'colosseum-', 'practice-'] as const;
export type SettingKey = `${(typeof SETTING_KEY_PREFIXES)[number]}${string}`;

/** Describes this device, not the player's preferences, so it never moves to another one. */
export const DEVICE_MODE_STORAGE_KEY = 'osrs-yama-device-mode';

/** Whether an export carries this key and an import replaces it. */
export function isTransferableKey(key: string): key is SettingKey {
  return key !== DEVICE_MODE_STORAGE_KEY && SETTING_KEY_PREFIXES.some((prefix) => key.startsWith(prefix));
}

/** Set once imported settings are stored: the page still holds the old ones and must not save them back. */
let _awaitingReload = false;

export function isAwaitingReload(): boolean {
  return _awaitingReload;
}

/** The UI harness namespace prevents same-origin runs from overwriting developer settings. */
let _namespace = '';

export function setStorageNamespace(namespace: string): void {
  _namespace = namespace;
}

/** Namespaced persistence must disable cross-window sync; broadcasts would overwrite a real app tab. */
export function isStorageNamespaced(): boolean {
  return _namespace !== '';
}

function namespaced(key: string): string {
  return _namespace ? `${_namespace}${key}` : key;
}

export function loadSetting<T>(key: SettingKey): T | null {
  if (!isBrowser) return null;

  try {
    const stored = localStorage.getItem(namespaced(key));
    if (stored !== null) {
      try {
        return JSON.parse(stored) as T;
      } catch {
        localStorage.removeItem(namespaced(key));
      }
    }
  } catch {
    // localStorage access can throw in sandboxed contexts.
  }

  return null;
}

export function saveSetting<T>(key: SettingKey, value: T): boolean {
  if (!isBrowser || _awaitingReload) return false;
  try {
    const json = JSON.stringify(value);
    if (json === undefined) return false;

    try {
      localStorage.setItem(namespaced(key), json);
    } catch (err) {
      log.warn('Storage', `Failed to persist "${key}" to localStorage`, err);
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

export function deleteSetting(key: SettingKey): void {
  if (!isBrowser || _awaitingReload) return;
  try {
    localStorage.removeItem(namespaced(key));
  } catch {}
}

/** Every transferable setting's raw JSON, by key without the namespace. */
function readRawSettings(): Map<SettingKey, string> {
  const raw = new Map<SettingKey, string>();
  for (let i = 0; i < localStorage.length; i++) {
    const stored = localStorage.key(i);
    if (stored === null || !stored.startsWith(_namespace)) continue;
    const key = stored.slice(_namespace.length);
    const json = isTransferableKey(key) ? localStorage.getItem(stored) : null;
    if (json !== null) raw.set(key as SettingKey, json);
  }
  return raw;
}

function writeRawSettings(raw: ReadonlyMap<SettingKey, string>): void {
  for (const key of readRawSettings().keys()) localStorage.removeItem(namespaced(key));
  for (const [key, json] of raw) localStorage.setItem(namespaced(key), json);
}

export function loadAllSettings(): Record<string, unknown> {
  const settings: Record<string, unknown> = {};
  if (!isBrowser) return settings;
  try {
    for (const [key, json] of readRawSettings()) {
      try {
        settings[key] = JSON.parse(json);
      } catch {
        // Corrupt: `loadSetting` reads it as absent too.
      }
    }
  } catch {
    // localStorage access can throw in sandboxed contexts.
  }
  return settings;
}

/**
 * Makes `settings` all the transferable settings stored: a key it lacks goes back to its default. All or
 * nothing, so a full localStorage leaves the old settings in place and returns false. After a
 * success nothing more is saved from this page, and the caller must reload it.
 */
export function replaceAllSettings(settings: Readonly<Record<string, unknown>>): boolean {
  if (!isBrowser || _awaitingReload) return false;
  try {
    const next = new Map<SettingKey, string>();
    for (const [key, value] of Object.entries(settings)) {
      if (isTransferableKey(key)) next.set(key, JSON.stringify(value));
    }
    const previous = readRawSettings();
    try {
      writeRawSettings(next);
    } catch (err) {
      log.warn('Storage', 'Failed to store imported settings', err);
      writeRawSettings(previous);
      return false;
    }
    _awaitingReload = true;
    return true;
  } catch {
    return false;
  }
}
