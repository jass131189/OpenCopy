import {Moon, Sun} from 'lucide-react';
import {useEffect, useState} from 'react';
import {ConflictModal} from './components/ConflictModal';
import {HistoryView} from './components/HistoryView';
import {OfflineIndicator, PWAInstallButton} from './components/PWAInstallButton';
import {PreferencesView} from './components/PreferencesView';
import {QueueView} from './components/QueueView';
import {Sidebar} from './components/Sidebar';
import {VaultView} from './components/VaultView';
import {VerifierView} from './components/VerifierView';
import {useTransferEngine} from './hooks/useTransferEngine';
import {AppView} from './types/transfer';

interface DesktopExternalFile {
  name: string;
  relativePath: string;
  size: number;
  lastModified: number;
  data: ArrayBuffer;
}

declare global {
  interface Window {
    openCopyDesktop?: {
      isDesktop: boolean;
      pickFolder: () => Promise<string | null>;
      onExternalFiles: (cb: (files: DesktopExternalFile[]) => void) => () => void;
    };
  }
}

const VIEW_TITLES: Record<AppView, string> = {
  queue: 'Transfer Queue',
  verifier: 'Checksum Verifier',
  vault: 'Destination Vault',
  history: 'Transfer History',
  preferences: 'Preferences',
};

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('queue');
  const engine = useTransferEngine();

  const verifiedCount = engine.queue.filter((i) => i.status === 'verified').length;

  // Accept files passed via Windows Explorer context menu / CLI in Electron desktop mode
  useEffect(() => {
    const desktop = window.openCopyDesktop;
    if (!desktop?.onExternalFiles) return;
    return desktop.onExternalFiles((incoming) => {
      const converted = incoming.map((f) => ({
        file: new File([f.data], f.name, {lastModified: f.lastModified}),
        relativePath: f.relativePath,
      }));
      if (converted.length > 0) {
        engine.addFiles(converted);
        setActiveView('queue');
      }
    });
  }, [engine.addFiles]);

  // Global keyboard shortcuts (Space = Pause/Resume, Delete = Remove selected)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.code === 'Space' && activeView === 'queue') {
        if (engine.engineState === 'running') {
          e.preventDefault();
          engine.pauseTransfer();
        } else if (engine.engineState === 'paused') {
          e.preventDefault();
          engine.resumeTransfer();
        }
      } else if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        activeView === 'queue' &&
        engine.selectedIds.size > 0
      ) {
        e.preventDefault();
        engine.removeItems(Array.from(engine.selectedIds));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeView, engine]);

  const toggleTheme = () => {
    engine.updatePreferences({
      theme: engine.preferences.theme === 'dark' ? 'light' : 'dark',
    });
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 lg:flex-row">
      <Sidebar
        activeView={activeView}
        onSelectView={setActiveView}
        queueCount={engine.queue.length}
        verifiedCount={verifiedCount}
        historyCount={engine.history.length}
        engineState={engine.engineState}
        destinationLabel={engine.destinationLabel}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Workspace Header */}
        <header className="flex h-14 items-center justify-between gap-8 border-b border-slate-200 bg-white px-4 dark:border-slate-800 dark:bg-slate-900 lg:px-6">
          <div className="flex items-center gap-2 text-sm whitespace-nowrap shrink-0">
            <span className="text-slate-400 dark:text-slate-500">Workspace</span>
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
              /
            </span>
            <h1 className="font-display font-semibold text-slate-900 dark:text-slate-50">
              {VIEW_TITLES[activeView]}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton />

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${engine.preferences.theme === 'dark' ? 'light' : 'dark'} theme`}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              {engine.preferences.theme === 'dark' ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            {activeView !== 'queue' && (
              <button
                type="button"
                onClick={() => setActiveView('queue')}
                className="inline-flex min-h-9 items-center rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
              >
                Open Queue
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex flex-1 flex-col">
          {activeView === 'queue' && (
            <QueueView
              queue={engine.queue}
              mode={engine.mode}
              onSetMode={engine.setMode}
              engineState={engine.engineState}
              preferences={engine.preferences}
              onUpdatePreferences={engine.updatePreferences}
              destinationLabel={engine.destinationLabel}
              hasLocalFolder={Boolean(engine.destinationHandle)}
              onPickDestinationFolder={engine.pickDestinationFolder}
              onResetDestinationToVault={engine.resetDestinationToVault}
              throughputHistory={engine.throughputHistory}
              currentSpeedBps={engine.currentSpeedBps}
              peakSpeedBps={engine.peakSpeedBps}
              elapsedMs={engine.elapsedMs}
              selectedIds={engine.selectedIds}
              onSetSelectedIds={engine.setSelectedIds}
              onAddFiles={engine.addFiles}
              onLoadSampleFiles={engine.loadSampleFiles}
              onStartTransfer={engine.startTransfer}
              onPauseTransfer={engine.pauseTransfer}
              onResumeTransfer={engine.resumeTransfer}
              onStopTransfer={engine.stopTransfer}
              onSkipActiveFile={engine.skipActiveFile}
              onRetryFailed={engine.retryFailed}
              onRemoveItems={engine.removeItems}
              onClearCompleted={engine.clearCompleted}
              onClearAllQueue={engine.clearAllQueue}
              onMoveQueueItem={engine.moveQueueItem}
              onExportManifest={engine.exportManifest}
            />
          )}

          {activeView === 'verifier' && (
            <VerifierView defaultAlgorithm={engine.preferences.algorithm} />
          )}

          {activeView === 'vault' && (
            <VaultView
              destinationHandle={engine.destinationHandle}
              destinationLabel={engine.destinationLabel}
              vaultRevision={engine.vaultRevision}
              algorithm={engine.preferences.algorithm}
            />
          )}

          {activeView === 'history' && (
            <HistoryView history={engine.history} onClearHistory={engine.clearHistory} />
          )}

          {activeView === 'preferences' && (
            <PreferencesView
              preferences={engine.preferences}
              onUpdatePreferences={engine.updatePreferences}
            />
          )}
        </main>
      </div>

      {engine.conflictPrompt && <ConflictModal conflict={engine.conflictPrompt} />}
      <OfflineIndicator />
    </div>
  );
}
