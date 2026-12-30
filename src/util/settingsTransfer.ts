/**
 * All of a browser's saved settings as one JSON text, to move them to another device or domain.
 * The stored values go in as they are: each owner already normalizes what it loads, from any build,
 * so a file from an older or newer version is read like an old or new localStorage.
 */
import { isTransferableKey, loadAllSettings } from './storage';

const FORMAT = 'scimgg-settings';
/** Bumped only when this envelope changes, never for the settings inside it. */
const VERSION = 1;

export interface SettingsExport {
  /** When it was exported, or null if the file does not say. */
  readonly exportedAt: Date | null;
  readonly settings: Readonly<Record<string, unknown>>;
}

export function exportSettings(now = new Date()): string {
  return JSON.stringify(
    { format: FORMAT, version: VERSION, exportedAt: now.toISOString(), settings: loadAllSettings() },
    null,
    2,
  );
}

export function settingsFileName(now = new Date()): string {
  return `scimgg-settings-${now.toISOString().slice(0, 10)}.json`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** An export's settings, only the keys that transfer kept, or null when `text` is not an export this build reads. */
export function parseSettingsExport(text: string): SettingsExport | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(parsed) || parsed.format !== FORMAT || parsed.version !== VERSION || !isRecord(parsed.settings)) {
    return null;
  }
  const exportedAt = typeof parsed.exportedAt === 'string' ? new Date(parsed.exportedAt) : null;
  return {
    exportedAt: exportedAt && !Number.isNaN(exportedAt.getTime()) ? exportedAt : null,
    settings: Object.fromEntries(Object.entries(parsed.settings).filter(([key]) => isTransferableKey(key))),
  };
}
