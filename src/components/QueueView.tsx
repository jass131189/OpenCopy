import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Copy,
  Download,
  File as FileIcon,
  FilePlus2,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Pause,
  Play,
  RotateCcw,
  Search,
  ShieldCheck,
  SkipForward,
  Square,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import React, {useMemo, useRef, useState} from 'react';
import {
  CollisionPolicy,
  EngineState,
  HashAlgorithm,
  QueueItem,
  ThroughputSample,
  TransferMode,
  TransferPreferences,
} from '../types/transfer';
import {formatBytes, formatDuration, formatSpeed} from '../utils/hash';
import {ThroughputChart} from './ThroughputChart';

interface QueueViewProps {
  queue: QueueItem[];
  mode: TransferMode;
  onSetMode: (mode: TransferMode) => void;
  engineState: EngineState;
  preferences: TransferPreferences;
  onUpdatePreferences: (patch: Partial<TransferPreferences>) => void;
  destinationLabel: string;
  hasLocalFolder: boolean;
  onPickDestinationFolder: () => Promise<{ok: boolean; message?: string; cancelled?: boolean}>;
  onResetDestinationToVault: () => void;
  throughputHistory: ThroughputSample[];
  currentSpeedBps: number;
  peakSpeedBps: number;
  elapsedMs: number;
  selectedIds: Set<string>;
  onSetSelectedIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  onAddFiles: (entries: Array<{file: File; relativePath?: string}>) => void;
  onLoadSampleFiles: () => void;
  onStartTransfer: () => void;
  onPauseTransfer: () => void;
  onResumeTransfer: () => void;
  onStopTransfer: () => void;
  onSkipActiveFile: () => void;
  onRetryFailed: () => void;
  onRemoveItems: (ids: string[]) => void;
  onClearCompleted: () => void;
  onClearAllQueue: () => void;
  onMoveQueueItem: (id: string, direction: 'up' | 'down' | 'top') => void;
  onExportManifest: (format: 'sha256' | 'sfv' | 'csv' | 'json') => void;
}

type FilterTab = 'all' | 'queued' | 'verified' | 'errors';

async function scanDataTransferItems(
  items: DataTransferItemList
): Promise<Array<{file: File; relativePath: string}>> {
  const collected: Array<{file: File; relativePath: string}> = [];

  async function traverseEntry(entry: FileSystemEntry, prefix: string): Promise<void> {
    if (entry.isFile) {
      const fileEntry = entry as FileSystemFileEntry;
      await new Promise<void>((resolve) => {
        fileEntry.file(
          (file) => {
            const rel = prefix ? `${prefix}/${file.name}` : file.name;
            collected.push({file, relativePath: rel});
            resolve();
          },
          () => resolve()
        );
      });
    } else if (entry.isDirectory) {
      const dirEntry = entry as FileSystemDirectoryEntry;
      const reader = dirEntry.createReader();
      const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;

      const readAllEntries = async (): Promise<FileSystemEntry[]> => {
        const all: FileSystemEntry[] = [];
        while (true) {
          const batch = await new Promise<FileSystemEntry[]>((resolve) => {
            reader.readEntries(
              (entries) => resolve(entries),
              () => resolve([])
            );
          });
          if (batch.length === 0) break;
          all.push(...batch);
        }
        return all;
      };

      const children = await readAllEntries();
      for (const child of children) {
        await traverseEntry(child, nextPrefix);
      }
    }
  }

  const entries: FileSystemEntry[] = [];
  for (let i = 0; i < items.length; i++) {
    const entry = items[i].webkitGetAsEntry?.();
    if (entry) entries.push(entry);
  }

  if (entries.length > 0) {
    for (const entry of entries) {
      await traverseEntry(entry, '');
    }
  }

  return collected;
}

export function QueueView({
  queue,
  mode,
  onSetMode,
  engineState,
  preferences,
  onUpdatePreferences,
  destinationLabel,
  hasLocalFolder,
  onPickDestinationFolder,
  onResetDestinationToVault,
  throughputHistory,
  currentSpeedBps,
  peakSpeedBps,
  elapsedMs,
  selectedIds,
  onSetSelectedIds,
  onAddFiles,
  onLoadSampleFiles,
  onStartTransfer,
  onPauseTransfer,
  onResumeTransfer,
  onStopTransfer,
  onSkipActiveFile,
  onRetryFailed,
  onRemoveItems,
  onClearCompleted,
  onClearAllQueue,
  onMoveQueueItem,
  onExportManifest,
}: QueueViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [folderNotice, setFolderNotice] = useState<string | null>(null);
  const [copiedHashId, setCopiedHashId] = useState<string | null>(null);

  const stats = useMemo(() => {
    let totalBytes = 0;
    let transferredBytes = 0;
    let queuedCount = 0;
    let completedCount = 0;
    let verifiedCount = 0;
    let errorCount = 0;
    let skippedCount = 0;

    for (const item of queue) {
      totalBytes += item.size;
      if (item.status === 'completed' || item.status === 'verified') {
        transferredBytes += item.size;
        completedCount++;
        if (item.status === 'verified') verifiedCount++;
      } else if (item.status === 'copying' || item.status === 'verifying' || item.status === 'paused') {
        transferredBytes += item.bytesTransferred;
      } else if (item.status === 'queued') {
        queuedCount++;
      } else if (item.status === 'error') {
        errorCount++;
      } else if (item.status === 'skipped') {
        skippedCount++;
      }
    }

    const overallProgress =
      totalBytes > 0 ? Math.min(100, Math.round((transferredBytes / totalBytes) * 100)) : 0;
    const remainingBytes = Math.max(0, totalBytes - transferredBytes);
    const etaMs =
      currentSpeedBps > 0 && remainingBytes > 0 ? (remainingBytes / currentSpeedBps) * 1000 : 0;

    return {
      totalBytes,
      transferredBytes,
      queuedCount,
      completedCount,
      verifiedCount,
      errorCount,
      skippedCount,
      overallProgress,
      etaMs,
    };
  }, [queue, currentSpeedBps]);

  const activeItem = useMemo(
    () =>
      queue.find(
        (q) => q.status === 'copying' || q.status === 'verifying' || q.status === 'paused'
      ) || null,
    [queue]
  );

  const filteredQueue = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return queue.filter((item) => {
      if (filterTab === 'queued' && item.status !== 'queued') return false;
      if (
        filterTab === 'verified' &&
        item.status !== 'verified' &&
        item.status !== 'completed'
      ) {
        return false;
      }
      if (filterTab === 'errors' && item.status !== 'error' && item.status !== 'skipped') {
        return false;
      }
      if (q) {
        return (
          item.targetName.toLowerCase().includes(q) ||
          item.relativePath.toLowerCase().includes(q) ||
          (item.sourceHash && item.sourceHash.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [queue, filterTab, searchQuery]);

  const handleFileSelection = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const entries = Array.from(files).map((file) => ({
      file,
      relativePath:
        (file as File & {webkitRelativePath?: string}).webkitRelativePath || file.name,
    }));
    onAddFiles(entries);
    e.target.value = '';
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);

    if (e.dataTransfer.items && e.dataTransfer.items.length > 0) {
      const scanned = await scanDataTransferItems(e.dataTransfer.items);
      if (scanned.length > 0) {
        onAddFiles(scanned);
        return;
      }
    }

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onAddFiles(
        Array.from(e.dataTransfer.files).map((file) => ({
          file,
          relativePath: file.name,
        }))
      );
    }
  };

  const handlePickFolder = async () => {
    setFolderNotice(null);
    const res = await onPickDestinationFolder();
    if (!res.ok && !res.cancelled && res.message) {
      setFolderNotice(res.message);
    }
  };

  const handleCopyHash = async (id: string, hash: string) => {
    try {
      await navigator.clipboard.writeText(hash);
      setCopiedHashId(id);
      setTimeout(() => setCopiedHashId(null), 1500);
    } catch {
      // ignore clipboard restriction
    }
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === filteredQueue.length && filteredQueue.length > 0) {
      onSetSelectedIds(new Set());
    } else {
      onSetSelectedIds(new Set(filteredQueue.map((i) => i.id)));
    }
  };

  const toggleSelectRow = (id: string) => {
    onSetSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const isRunning = engineState === 'running';
  const isPaused = engineState === 'paused';

  return (
    <div
      className="flex flex-1 flex-col gap-5 p-4 lg:p-6"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingOver(false);
      }}
      onDrop={handleDrop}
    >
      {/* Hidden native pickers */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        onChange={handleFileSelection}
        className="hidden"
      />
      <input
        ref={folderInputRef}
        type="file"
        webkitdirectory=""
        multiple
        onChange={handleFileSelection}
        className="hidden"
      />

      {/* Row 1: Operation Mode, Destination & Integrity Policy Bar */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {/* Operation Mode Segmented Control */}
          <div className="flex items-center gap-3">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Operation
            </span>
            <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              {(['copy', 'move', 'verify'] as TransferMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  disabled={isRunning || isPaused}
                  onClick={() => onSetMode(m)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${
                    mode === m
                      ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-900 dark:text-slate-50'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {m === 'verify' ? 'Verify Only' : m}
                </button>
              ))}
            </div>
          </div>

          {/* Destination Selector */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
              <HardDrive className="h-4 w-4 text-slate-400" />
              <span className="text-xs text-slate-500 dark:text-slate-400">Target:</span>
              <span className="font-medium text-slate-900 dark:text-slate-100">
                {destinationLabel}
              </span>
            </div>

            <button
              type="button"
              disabled={isRunning || isPaused || mode === 'verify'}
              onClick={handlePickFolder}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              <span>Select Local Folder</span>
            </button>

            {hasLocalFolder && (
              <button
                type="button"
                disabled={isRunning || isPaused}
                onClick={onResetDestinationToVault}
                className="inline-flex min-h-9 items-center rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 transition-colors hover:text-slate-900 whitespace-nowrap shrink-0 dark:text-slate-400 dark:hover:text-slate-100"
              >
                Use OPFS Vault
              </button>
            )}
          </div>

          {/* Inline Integrity & Collision Controls */}
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
              <span>Checksum</span>
              <select
                value={preferences.algorithm}
                disabled={isRunning || isPaused}
                onChange={(e) =>
                  onUpdatePreferences({algorithm: e.target.value as HashAlgorithm})
                }
                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="SHA-256">SHA-256</option>
                <option value="CRC32">CRC32</option>
                <option value="SHA-1">SHA-1</option>
                <option value="SHA-512">SHA-512</option>
              </select>
            </label>

            <label className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
              <span>On Conflict</span>
              <select
                value={preferences.collisionPolicy}
                disabled={mode === 'verify'}
                onChange={(e) =>
                  onUpdatePreferences({collisionPolicy: e.target.value as CollisionPolicy})
                }
                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="ask">Ask Each Time</option>
                <option value="overwrite">Overwrite All</option>
                <option value="overwrite_newer">Overwrite if Newer</option>
                <option value="overwrite_diff_size">Overwrite if Different Size</option>
                <option value="rename">Auto-Rename</option>
                <option value="skip">Skip Existing</option>
              </select>
            </label>

            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={preferences.verifyAfterTransfer}
                disabled={mode === 'verify'}
                onChange={(e) =>
                  onUpdatePreferences({verifyAfterTransfer: e.target.checked})
                }
                className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              <span>Verify after transfer</span>
            </label>
          </div>
        </div>

        {folderNotice && (
          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300">
            {folderNotice}
          </div>
        )}
      </section>

      {/* Row 2: Active Transfer Telemetry & Throughput Stream */}
      <section className="grid grid-cols-1 gap-5 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:grid-cols-12">
        {/* Left 7 cols: Progress bars, byte metrics, transport controls */}
        <div className="flex flex-col justify-between gap-4 lg:col-span-7">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {activeItem
                  ? `${activeItem.status === 'verifying' ? 'Verifying' : 'Transferring'} · ${activeItem.targetName}`
                  : engineState === 'completed'
                    ? 'Batch Transfer Complete'
                    : 'Ready to Transfer'}
              </div>
              <div className="mt-1 flex items-baseline gap-3 font-mono text-2xl font-semibold tabular-nums text-slate-950 dark:text-slate-50">
                <span>{stats.overallProgress}%</span>
                <span className="text-sm font-normal text-slate-500 dark:text-slate-400">
                  {formatBytes(stats.transferredBytes)} / {formatBytes(stats.totalBytes)}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400">
              <span>Elapsed {formatDuration(elapsedMs)}</span>
              <span aria-hidden="true">·</span>
              <span>ETA {stats.etaMs > 0 ? formatDuration(stats.etaMs) : '--:--'}</span>
            </div>
          </div>

          {/* Dual Precision Progress Bars */}
          <div className="space-y-2.5">
            <div>
              <div className="mb-1 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Total Queue Progress</span>
                <span className="font-mono tabular-nums">
                  {stats.completedCount} of {queue.length} files
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className="h-full bg-blue-600 transition-[width] duration-150 ease-out"
                  style={{width: `${stats.overallProgress}%`}}
                />
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="max-w-xs truncate">
                  {activeItem ? activeItem.relativePath : 'Current File'}
                </span>
                <span className="font-mono tabular-nums">
                  {activeItem ? `${activeItem.progress}%` : '0%'}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className={`h-full transition-[width] duration-100 ease-out ${
                    activeItem?.status === 'verifying'
                      ? 'bg-emerald-600'
                      : activeItem?.status === 'paused'
                        ? 'bg-amber-500'
                        : 'bg-slate-700 dark:bg-slate-300'
                  }`}
                  style={{width: `${activeItem ? activeItem.progress : 0}%`}}
                />
              </div>
            </div>
          </div>

          {/* Transport Action Buttons */}
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            {!isRunning && !isPaused ? (
              <button
                type="button"
                disabled={stats.queuedCount === 0}
                onClick={onStartTransfer}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Play className="h-4 w-4" />
                <span>
                  {mode === 'verify'
                    ? 'Verify Queue'
                    : mode === 'move'
                      ? 'Start Move'
                      : 'Start Copy'}
                </span>
              </button>
            ) : isPaused ? (
              <button
                type="button"
                onClick={onResumeTransfer}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
              >
                <Play className="h-4 w-4" />
                <span>Resume</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onPauseTransfer}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-amber-700 whitespace-nowrap shrink-0"
              >
                <Pause className="h-4 w-4" />
                <span>Pause</span>
              </button>
            )}

            {(isRunning || isPaused) && (
              <>
                <button
                  type="button"
                  onClick={onSkipActiveFile}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <SkipForward className="h-4 w-4" />
                  <span>Skip File</span>
                </button>
                <button
                  type="button"
                  onClick={onStopTransfer}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-red-600 transition-colors hover:bg-red-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-red-400 dark:hover:bg-red-950/30"
                >
                  <Square className="h-3.5 w-3.5" />
                  <span>Stop</span>
                </button>
              </>
            )}

            {stats.errorCount + stats.skippedCount > 0 && !isRunning && !isPaused && (
              <button
                type="button"
                onClick={onRetryFailed}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Retry Failed / Skipped</span>
              </button>
            )}

            <div className="ml-auto flex items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <FilePlus2 className="h-4 w-4" />
                <span>Add Files</span>
              </button>
              <button
                type="button"
                onClick={() => folderInputRef.current?.click()}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <FolderPlus className="h-4 w-4" />
                <span>Add Folder</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right 5 cols: Throughput Graph + Summary */}
        <div className="flex flex-col justify-between border-t border-slate-200 pt-4 dark:border-slate-800 lg:col-span-5 lg:border-t-0 lg:border-l lg:pl-5 lg:pt-0">
          <ThroughputChart
            samples={throughputHistory}
            currentSpeedBps={currentSpeedBps}
            peakSpeedBps={peakSpeedBps}
          />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono tabular-nums">
              Buffer {formatBytes(preferences.bufferSizeBytes, 0)}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Cap {preferences.speedLimitMbps > 0 ? `${preferences.speedLimitMbps} MB/s` : 'Unlimited'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Verified {stats.verifiedCount} / {queue.length}
            </span>
          </div>
        </div>
      </section>

      {/* Row 3: File Queue Table or Drop Empty State */}
      <section
        className={`relative flex flex-1 flex-col overflow-hidden rounded-xl border bg-white transition-colors dark:bg-slate-900 ${
          isDraggingOver
            ? 'border-blue-500 ring-2 ring-blue-500/20'
            : 'border-slate-200 dark:border-slate-800'
        }`}
      >
        {/* Table Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-3">
            {/* Filter Tabs */}
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              {(
                [
                  {id: 'all', label: `All (${queue.length})`},
                  {id: 'queued', label: `Queued (${stats.queuedCount})`},
                  {id: 'verified', label: `Done (${stats.completedCount})`},
                  {id: 'errors', label: `Issues (${stats.errorCount + stats.skippedCount})`},
                ] as Array<{id: FilterTab; label: string}>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterTab(tab.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    filterTab === tab.id
                      ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-900 dark:text-slate-50'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Live Search */}
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by name, path, or hash..."
                className="h-8 w-56 rounded-lg border border-slate-200 bg-slate-50 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:bg-slate-900"
              />
            </div>
          </div>

          {/* Queue Utility Actions */}
          <div className="flex flex-wrap items-center gap-2">
            {selectedIds.size > 0 && (
              <button
                type="button"
                onClick={() => onRemoveItems(Array.from(selectedIds))}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700 transition-colors hover:bg-red-100 whitespace-nowrap shrink-0 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Remove ({selectedIds.size})</span>
              </button>
            )}

            {queue.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => onExportManifest(preferences.algorithm === 'CRC32' ? 'sfv' : 'sha256')}
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export Checksums</span>
                </button>
                <button
                  type="button"
                  onClick={() => onExportManifest('csv')}
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export CSV</span>
                </button>
                <button
                  type="button"
                  onClick={onClearCompleted}
                  className="inline-flex min-h-8 items-center rounded-lg px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap shrink-0 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                >
                  Clear Done
                </button>
                <button
                  type="button"
                  onClick={onClearAllQueue}
                  className="inline-flex min-h-8 items-center rounded-lg px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-red-600 whitespace-nowrap shrink-0 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-red-400"
                >
                  Clear All
                </button>
              </>
            )}
          </div>
        </div>

        {/* Queue Content */}
        {queue.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
              <UploadCloud className="h-6 w-6" />
            </div>
            <h3 className="mt-4 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Drop files or folders here to build your transfer queue
            </h3>
            <p className="mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
              OpenCopy streams files in configurable buffers, detects target collisions, and
              verifies every byte using real CRC32 or SHA cryptographic digests.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
              >
                <FilePlus2 className="h-4 w-4" />
                <span>Select Files</span>
              </button>
              <button
                type="button"
                onClick={() => folderInputRef.current?.click()}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <FolderPlus className="h-4 w-4" />
                <span>Select Folder</span>
              </button>
              <button
                type="button"
                onClick={onLoadSampleFiles}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <span>Load Sample Batch (25 MB)</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
                  <th className="w-10 px-4 py-2.5">
                    <input
                      type="checkbox"
                      aria-label="Select all visible rows"
                      checked={
                        filteredQueue.length > 0 && selectedIds.size === filteredQueue.length
                      }
                      onChange={toggleSelectAll}
                      className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                    />
                  </th>
                  <th className="px-3 py-2.5">File &amp; Target Path</th>
                  <th className="w-28 px-3 py-2.5 text-right">Size</th>
                  <th className="w-36 px-3 py-2.5">Progress</th>
                  <th className="w-36 px-3 py-2.5">Status</th>
                  <th className="w-44 px-3 py-2.5">Digest ({preferences.algorithm})</th>
                  <th className="w-28 px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredQueue.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                    >
                      No queued files match the current filter.
                    </td>
                  </tr>
                ) : (
                  filteredQueue.map((item) => {
                    const displayHash = item.targetHash || item.sourceHash;
                    const isSelected = selectedIds.has(item.id);
                    const isActive =
                      item.status === 'copying' ||
                      item.status === 'verifying' ||
                      item.status === 'paused';

                    return (
                      <tr
                        key={item.id}
                        className={`h-11 transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40 ${
                          isActive ? 'bg-blue-50/40 dark:bg-blue-950/20' : ''
                        }`}
                      >
                        <td className="px-4 py-2">
                          <input
                            type="checkbox"
                            aria-label={`Select ${item.targetName}`}
                            checked={isSelected}
                            onChange={() => toggleSelectRow(item.id)}
                            className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                          />
                        </td>

                        <td className="max-w-xs px-3 py-2">
                          <div className="flex items-center gap-2.5">
                            <FileIcon className="h-4 w-4 shrink-0 text-slate-400" />
                            <div className="min-w-0">
                              <div
                                className="truncate font-medium text-slate-900 dark:text-slate-100"
                                title={item.targetPath}
                              >
                                {item.targetName}
                              </div>
                              {item.targetPath !== item.targetName && (
                                <div
                                  className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400"
                                  title={item.targetPath}
                                >
                                  {item.targetPath}
                                </div>
                              )}
                              {item.errorMessage && (
                                <div className="truncate text-[11px] text-red-600 dark:text-red-400">
                                  {item.errorMessage}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="px-3 py-2 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                          {formatBytes(item.size)}
                        </td>

                        <td className="px-3 py-2">
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                              <div
                                className={`h-full transition-[width] duration-100 ${
                                  item.status === 'error'
                                    ? 'bg-red-600'
                                    : item.status === 'verified' || item.status === 'completed'
                                      ? 'bg-emerald-600'
                                      : 'bg-blue-600'
                                }`}
                                style={{width: `${item.progress}%`}}
                              />
                            </div>
                            <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400">
                              {item.progress}%
                            </span>
                          </div>
                        </td>

                        <td className="px-3 py-2">
                          <StatusLabel status={item.status} />
                        </td>

                        <td className="px-3 py-2">
                          {displayHash ? (
                            <div className="flex items-center gap-1.5">
                              <span
                                className="max-w-[118px] truncate font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300"
                                title={displayHash}
                              >
                                {displayHash}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopyHash(item.id, displayHash)}
                                title="Copy full hash"
                                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                              >
                                {copiedHashId === item.id ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                          ) : (
                            <span className="font-mono text-xs text-slate-400 dark:text-slate-600">
                              Pending
                            </span>
                          )}
                        </td>

                        <td className="px-4 py-2 text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            {item.status === 'queued' && (
                              <>
                                <button
                                  type="button"
                                  title="Move up in queue"
                                  onClick={() => onMoveQueueItem(item.id, 'up')}
                                  className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                                >
                                  <ArrowUp className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  title="Move down in queue"
                                  onClick={() => onMoveQueueItem(item.id, 'down')}
                                  className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                                >
                                  <ArrowDown className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}
                            {!isActive && (
                              <button
                                type="button"
                                title="Remove from queue"
                                onClick={() => onRemoveItems([item.id])}
                                className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function StatusLabel({status}: {status: QueueItem['status']}) {
  switch (status) {
    case 'verified':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
          <span>Verified</span>
        </span>
      );
    case 'completed':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>Copied</span>
        </span>
      );
    case 'copying':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400">
          <span>Copying</span>
        </span>
      );
    case 'verifying':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400">
          <span>Verifying</span>
        </span>
      );
    case 'paused':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
          <Pause className="h-3.5 w-3.5 shrink-0" />
          <span>Paused</span>
        </span>
      );
    case 'skipped':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
          <span>Skipped</span>
        </span>
      );
    case 'error':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-600 dark:text-red-400">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>Error</span>
        </span>
      );
    case 'queued':
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          <span>Queued</span>
        </span>
      );
  }
}
