import { useRef, useState } from 'react';
import { settingsSearchId } from '../settingsSearch/ids';
import { copyToClipboard } from '../util/clipboard';
import { exportSettings, parseSettingsExport, type SettingsExport, settingsFileName } from '../util/settingsTransfer';
import { isAwaitingReload, replaceAllSettings } from '../util/storage';
import { readFromClipboard } from '../util/tilePackIO';
import { OsrsButton } from './ui/OsrsButton';
import './SettingsTransfer.css';

interface Status {
  readonly text: string;
  readonly failed?: boolean;
}

function downloadText(text: string, fileName: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Later, since some browsers start the download after the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Announced only while there is something to report. */
function StatusLine({ status, idle }: { status: Status | null; idle: string }) {
  return (
    <div
      className={`settings-hint${status?.failed ? ' settings-transfer__failure' : ''}`}
      role={status ? 'status' : undefined}
    >
      {status?.text ?? idle}
    </div>
  );
}

const reloadPage = () => window.location.reload();

/** The Import & Export section of Settings. An import replaces everything, so it asks first. */
export function SettingsTransfer({ reload = reloadPage }: { reload?: () => void }) {
  const [exportStatus, setExportStatus] = useState<Status | null>(null);
  const [importStatus, setImportStatus] = useState<Status | null>(null);
  const [pending, setPending] = useState<SettingsExport | null>(null);
  const [imported, setImported] = useState(isAwaitingReload);
  const fileRef = useRef<HTMLInputElement>(null);

  const copy = async () => {
    const copied = await copyToClipboard(exportSettings());
    setExportStatus(copied ? { text: 'Copied.' } : { text: 'Could not copy. Save a file instead.', failed: true });
  };
  const saveFile = () => {
    downloadText(exportSettings(), settingsFileName());
    setExportStatus({ text: 'File saved.' });
  };

  const offer = (text: string, source: string) => {
    const parsed = parseSettingsExport(text);
    setPending(parsed);
    setImportStatus(parsed ? null : { text: `${source} has no Scim.GG settings.`, failed: true });
  };
  const paste = async () => {
    const text = await readFromClipboard();
    if (text === null) {
      setImportStatus({ text: 'Could not read the clipboard. Choose a file instead.', failed: true });
      return;
    }
    offer(text, 'The clipboard');
  };
  const readFile = async (file: File) => {
    try {
      offer(await file.text(), 'That file');
    } catch {
      setImportStatus({ text: 'Could not read that file.', failed: true });
    }
  };
  const apply = () => {
    if (!pending) return;
    if (replaceAllSettings(pending.settings)) {
      // Mid-fight the browser asks before it reloads, and the player can choose to stay.
      setImported(true);
      reload();
      return;
    }
    setPending(null);
    setImportStatus({ text: 'Could not store the settings. Nothing was changed.', failed: true });
  };

  return (
    <div className="settings-transfer">
      <div
        className="control-group"
        data-search-id={settingsSearchId('Import & Export', 'Export settings and plugins')}
      >
        <div className="group-title">Export settings and plugins</div>
        <div className="settings-transfer__actions">
          <OsrsButton onClick={() => void copy()}>Copy</OsrsButton>
          <OsrsButton onClick={saveFile}>Save file</OsrsButton>
        </div>
        <StatusLine
          status={exportStatus}
          idle="Everything: settings, plugins, keybinds, layout, gear sets, markers and lesson progress."
        />
      </div>
      <div
        className="control-group control-group--no-border"
        data-search-id={settingsSearchId('Import & Export', 'Import settings and plugins')}
      >
        <div className="group-title">Import settings and plugins</div>
        {imported ? (
          <>
            <OsrsButton variant="primary" onClick={reload}>
              Reload
            </OsrsButton>
            <div className="settings-hint" role="status">
              Settings and plugins imported. Reload to use them. Changes made before that are not saved.
            </div>
          </>
        ) : pending ? (
          <>
            <div className="settings-hint settings-transfer__warning" role="alert">
              This overwrites everything in this browser: all your settings, plugins, keybinds, layout, gear sets,
              markers and lesson progress. It cannot be undone, so export them first if you want to keep them.
            </div>
            <div className="settings-transfer__actions">
              <OsrsButton variant="primary" onClick={apply}>
                Replace
              </OsrsButton>
              <OsrsButton onClick={() => setPending(null)}>Cancel</OsrsButton>
            </div>
            <div className="settings-hint" role="status">
              {pending.exportedAt && <>Exported {pending.exportedAt.toLocaleString()}. </>}
              The page reloads afterwards. Close other Scim.GG windows first.
            </div>
          </>
        ) : (
          <>
            <div className="settings-transfer__actions">
              <OsrsButton onClick={() => void paste()}>Paste</OsrsButton>
              <OsrsButton onClick={() => fileRef.current?.click()}>Choose file</OsrsButton>
            </div>
            <StatusLine status={importStatus} idle="Overwrites everything. Asks first." />
          </>
        )}
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          hidden
          aria-label="Settings file"
          onChange={(event) => {
            const file = event.target.files?.[0];
            // Cleared, so choosing the same file again is a change too.
            event.target.value = '';
            if (file) void readFile(file);
          }}
        />
      </div>
    </div>
  );
}
