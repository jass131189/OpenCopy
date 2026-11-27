import {useCallback, useEffect, useRef, useState} from 'react';
import {
  CollisionPolicy,
  CollisionResolutionAction,
  ConflictPrompt,
  EngineState,
  HashAlgorithm,
  HistoryEntry,
  QueueItem,
  ThroughputSample,
  TransferMode,
  TransferPreferences,
} from '../types/transfer';
import {playCompletionChime} from '../utils/audio';
import {computeBlobHash, generateChecksumManifest, StreamingCRC32} from '../utils/hash';
import {generateSampleBatch} from '../utils/sampleBatch';
import {
  findUniqueTargetPath,
  inspectTargetFile,
  openTargetWriter,
  supportsFileSystemAccess,
  triggerFileDownload,
} from '../utils/storage';

const PREFS_KEY = 'opencopy_prefs_v2';
const HISTORY_KEY = 'opencopy_history_v1';

const DEFAULT_PREFS: TransferPreferences = {
  algorithm: 'SHA-256',
  verifyAfterTransfer: true,
  bufferSizeBytes: 16 * 1024 * 1024, // 16 MB max-throughput buffer
  speedLimitMbps: 0, // 0 = Always run at maximum receiver speed
  collisionPolicy: 'ask',
  playCompletionChime: true,
  preserveFolderStructure: true,
  theme: 'light',
};

function loadPreferences(): TransferPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    return {...DEFAULT_PREFS, ...JSON.parse(raw)};
  } catch {
    return DEFAULT_PREFS;
  }
}

function loadHistory(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function useTransferEngine() {
  const [preferences, setPreferences] = useState<TransferPreferences>(loadPreferences);
  const [history, setHistory] = useState<HistoryEntry[]>(loadHistory);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [mode, setMode] = useState<TransferMode>('copy');
  const [engineState, setEngineState] = useState<EngineState>('idle');
  const [destinationHandle, setDestinationHandle] = useState<FileSystemDirectoryHandle | null>(
    null
  );
  const [destinationLabel, setDestinationLabel] = useState<string>('Browser OPFS Vault');
  const [throughputHistory, setThroughputHistory] = useState<ThroughputSample[]>([]);
  const [currentSpeedBps, setCurrentSpeedBps] = useState<number>(0);
  const [peakSpeedBps, setPeakSpeedBps] = useState<number>(0);
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const [conflictPrompt, setConflictPrompt] = useState<ConflictPrompt | null>(null);
  const [vaultRevision, setVaultRevision] = useState<number>(0);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const queueRef = useRef<QueueItem[]>(queue);
  queueRef.current = queue;

  const prefsRef = useRef<TransferPreferences>(preferences);
  prefsRef.current = preferences;

  const modeRef = useRef<TransferMode>(mode);
  modeRef.current = mode;

  const destHandleRef = useRef<FileSystemDirectoryHandle | null>(destinationHandle);
  destHandleRef.current = destinationHandle;

  const destLabelRef = useRef<string>(destinationLabel);
  destLabelRef.current = destinationLabel;

  const isRunningRef = useRef<boolean>(false);
  const isPausedRef = useRef<boolean>(false);
  const pauseResolversRef = useRef<Array<() => void>>([]);
  const activeAbortRef = useRef<AbortController | null>(null);
  const stopRequestedRef = useRef<boolean>(false);
  const sessionOverridePolicyRef = useRef<CollisionPolicy | null>(null);
  const startTimeRef = useRef<number>(0);
  const bytesWindowRef = useRef<Array<{t: number; bytes: number}>>([]);

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (preferences.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(preferences));
    } catch {
      // ignore
    }
  }, [preferences]);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, 50)));
    } catch {
      // ignore
    }
  }, [history]);

  // Live elapsed timer & throughput sampler while running
  useEffect(() => {
    if (engineState !== 'running') return;
    const interval = setInterval(() => {
      const now = Date.now();
      setElapsedMs(now - startTimeRef.current);

      // Compute rolling 1-second speed
      const cutoff = now - 1000;
      bytesWindowRef.current = bytesWindowRef.current.filter((s) => s.t >= cutoff);
      const recentBytes = bytesWindowRef.current.reduce((acc, s) => acc + s.bytes, 0);
      const speed = recentBytes; // bytes in last 1000ms

      setCurrentSpeedBps(speed);
      setPeakSpeedBps((prev) => Math.max(prev, speed));
      setThroughputHistory((prev) => {
        const next = [...prev, {timestamp: now, speedBps: speed}];
        return next.length > 60 ? next.slice(next.length - 60) : next;
      });
    }, 250);

    return () => clearInterval(interval);
  }, [engineState]);

  const updatePreferences = useCallback((patch: Partial<TransferPreferences>) => {
    setPreferences((prev) => ({...prev, ...patch}));
  }, []);

  const updateItem = useCallback((id: string, patch: Partial<QueueItem>) => {
    setQueue((prev) => prev.map((item) => (item.id === id ? {...item, ...patch} : item)));
  }, []);

  const addFiles = useCallback(
    (
      entries: Array<{file: File; relativePath?: string; expectedHash?: string; fromSampleBatch?: boolean}>
    ) => {
      const algo = prefsRef.current.algorithm;
      const preserveStructure = prefsRef.current.preserveFolderStructure;

      const newItems: QueueItem[] = entries.map(({file, relativePath, expectedHash, fromSampleBatch}) => {
        const cleanRel =
          relativePath?.replace(/^\/+/, '') ||
          (file as File & {webkitRelativePath?: string}).webkitRelativePath ||
          file.name;
        const targetPath = preserveStructure ? cleanRel : file.name;
        const targetName = targetPath.split('/').pop() || file.name;

        return {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
          file,
          name: file.name,
          relativePath: cleanRel,
          targetName,
          targetPath,
          size: file.size,
          lastModified: file.lastModified,
          status: 'queued',
          bytesTransferred: 0,
          progress: 0,
          speedBps: 0,
          hashAlgorithm: algo,
          expectedHash,
          fromSampleBatch,
        };
      });

      setQueue((prev) => [...prev, ...newItems]);
      if (engineState === 'completed') {
        setEngineState('idle');
      }
    },
    [engineState]
  );

  const loadSampleFiles = useCallback(() => {
    const samples = generateSampleBatch();
    addFiles(samples.map((s) => ({...s, fromSampleBatch: true})));
  }, [addFiles]);

  const pickDestinationFolder = useCallback(async () => {
    if (!supportsFileSystemAccess()) {
      return {
        ok: false,
        message: 'Local folder picking requires Chrome/Edge desktop outside restricted iframes. Using OPFS Vault instead.',
      };
    }
    try {
      // @ts-expect-error - showDirectoryPicker DOM types
      const handle: FileSystemDirectoryHandle = await window.showDirectoryPicker({
        mode: 'readwrite',
      });
      setDestinationHandle(handle);
      setDestinationLabel(`Local: ${handle.name}`);
      setVaultRevision((r) => r + 1);
      return {ok: true, name: handle.name};
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return {ok: false, cancelled: true};
      }
      return {
        ok: false,
        message:
          'Browser security sandbox prevented native folder picker. Files will transfer to the verified OPFS Vault where you can inspect or download them.',
      };
    }
  }, []);

  const resetDestinationToVault = useCallback(() => {
    setDestinationHandle(null);
    setDestinationLabel('Browser OPFS Vault');
    setVaultRevision((r) => r + 1);
  }, []);

  const waitIfPaused = useCallback(async () => {
    if (!isPausedRef.current) return;
    await new Promise<void>((resolve) => {
      pauseResolversRef.current.push(resolve);
    });
  }, []);

  const askUserConflict = useCallback(
    (
      item: QueueItem,
      existingSize: number,
      existingModified: number
    ): Promise<{action: CollisionResolutionAction; applyToAll: boolean}> => {
      return new Promise((resolve) => {
        setConflictPrompt({
          itemId: item.id,
          fileName: item.targetName,
          relativePath: item.targetPath,
          sourceSize: item.size,
          sourceModified: item.lastModified,
          existingSize,
          existingModified,
          resolve: (action, applyToAll) => {
            setConflictPrompt(null);
            resolve({action, applyToAll});
          },
        });
      });
    },
    []
  );

  const processQueueLoop = useCallback(async () => {
    if (isRunningRef.current) return;
    isRunningRef.current = true;
    stopRequestedRef.current = false;
    isPausedRef.current = false;
    sessionOverridePolicyRef.current = null;
    startTimeRef.current = Date.now();
    bytesWindowRef.current = [];

    setEngineState('running');
    setPeakSpeedBps(0);
    setThroughputHistory([]);

    const batchStartTime = Date.now();

    try {
      while (!stopRequestedRef.current) {
        await waitIfPaused();
        if (stopRequestedRef.current) break;

        const nextItem = queueRef.current.find((q) => q.status === 'queued');
        if (!nextItem) break;

        const currentPrefs = prefsRef.current;
        const currentMode = modeRef.current;
        const activeAlgo: HashAlgorithm = currentPrefs.algorithm;
        const itemStart = Date.now();
        const abortController = new AbortController();
        activeAbortRef.current = abortController;

        updateItem(nextItem.id, {
          status: currentMode === 'verify' ? 'verifying' : 'copying',
          hashAlgorithm: activeAlgo,
          errorMessage: undefined,
          bytesTransferred: 0,
          progress: 0,
        });

        try {
          if (currentMode === 'verify') {
            // Verify-only mode: compute hash of source file and compare against expectedHash (if any)
            let lastBytes = 0;
            const computed = await computeBlobHash(
              nextItem.file,
              activeAlgo,
              (bytesDone) => {
                const delta = bytesDone - lastBytes;
                lastBytes = bytesDone;
                if (delta > 0) {
                  bytesWindowRef.current.push({t: Date.now(), bytes: delta});
                }
                const pct = nextItem.size > 0 ? Math.round((bytesDone / nextItem.size) * 100) : 100;
                updateItem(nextItem.id, {
                  bytesTransferred: bytesDone,
                  progress: pct,
                });
              },
              abortController.signal
            );

            const matchesExpected = nextItem.expectedHash
              ? computed.toLowerCase() === nextItem.expectedHash.toLowerCase()
              : true;

            if (!matchesExpected) {
              updateItem(nextItem.id, {
                status: 'error',
                sourceHash: computed,
                verified: false,
                progress: 100,
                durationMs: Date.now() - itemStart,
                errorMessage: `Hash mismatch (expected ${nextItem.expectedHash?.slice(0, 12)}…, got ${computed.slice(0, 12)}…)`,
              });
            } else {
              updateItem(nextItem.id, {
                status: 'verified',
                sourceHash: computed,
                targetHash: computed,
                verified: true,
                bytesTransferred: nextItem.size,
                progress: 100,
                durationMs: Date.now() - itemStart,
              });
            }
            continue;
          }

          // Copy or Move Mode: check destination collision
          let resolvedTargetPath = currentPrefs.preserveFolderStructure
            ? nextItem.relativePath
            : nextItem.name;

          const existingInfo = await inspectTargetFile(
            destHandleRef.current,
            resolvedTargetPath,
            true
          );

          if (existingInfo.exists) {
            const effectivePolicy = sessionOverridePolicyRef.current ?? currentPrefs.collisionPolicy;
            let action: CollisionResolutionAction = 'overwrite';

            if (effectivePolicy === 'skip') {
              action = 'skip';
            } else if (effectivePolicy === 'rename') {
              action = 'rename';
            } else if (effectivePolicy === 'overwrite') {
              action = 'overwrite';
            } else if (effectivePolicy === 'overwrite_newer') {
              action = nextItem.lastModified > existingInfo.lastModified ? 'overwrite' : 'skip';
            } else if (effectivePolicy === 'overwrite_diff_size') {
              action = nextItem.size !== existingInfo.size ? 'overwrite' : 'skip';
            } else if (effectivePolicy === 'ask') {
              const promptResult = await askUserConflict(
                nextItem,
                existingInfo.size,
                existingInfo.lastModified
              );
              action = promptResult.action;
              if (promptResult.applyToAll) {
                sessionOverridePolicyRef.current = action;
              }
            }

            if (action === 'skip') {
              updateItem(nextItem.id, {
                status: 'skipped',
                progress: 0,
                durationMs: Date.now() - itemStart,
              });
              continue;
            } else if (action === 'rename') {
              resolvedTargetPath = await findUniqueTargetPath(
                destHandleRef.current,
                resolvedTargetPath,
                true
              );
              updateItem(nextItem.id, {
                targetPath: resolvedTargetPath,
                targetName: resolvedTargetPath.split('/').pop() || nextItem.name,
              });
            }
          }

          // Open TargetWriter and stream chunks with double-buffered read-ahead at max receiver speed
          const writer = await openTargetWriter(destHandleRef.current, resolvedTargetPath, true);
          const chunkSize = Math.max(256 * 1024, currentPrefs.bufferSizeBytes);
          const crc = activeAlgo === 'CRC32' ? new StreamingCRC32() : null;

          let offset = 0;
          let abortedOrSkipped = false;
          let lastUiUpdate = 0;

          // Pre-fetch first chunk
          let pendingRead: Promise<ArrayBuffer> | null =
            nextItem.file.size > 0
              ? nextItem.file.slice(0, Math.min(chunkSize, nextItem.file.size)).arrayBuffer()
              : null;

          try {
            while (pendingRead !== null) {
              if (abortController.signal.aborted || stopRequestedRef.current) {
                abortedOrSkipped = true;
                break;
              }

              if (isPausedRef.current) {
                updateItem(nextItem.id, {status: 'paused'});
                await waitIfPaused();
                if (abortController.signal.aborted || stopRequestedRef.current) {
                  abortedOrSkipped = true;
                  break;
                }
                updateItem(nextItem.id, {status: 'copying'});
              }

              const chunkStart = performance.now();
              const arrayBuf = await pendingRead;
              const bytesInChunk = arrayBuf.byteLength;
              offset += bytesInChunk;

              // Start reading next chunk concurrently while writing current chunk to receiver
              if (offset < nextItem.file.size && prefsRef.current.speedLimitMbps === 0) {
                const nextEnd = Math.min(offset + chunkSize, nextItem.file.size);
                pendingRead = nextItem.file.slice(offset, nextEnd).arrayBuffer();
              } else {
                pendingRead = null;
              }

              if (crc) crc.update(new Uint8Array(arrayBuf));
              await writer.writeChunk(arrayBuf);

              // Queue next chunk if not prefetched (e.g. throttled mode)
              if (pendingRead === null && offset < nextItem.file.size) {
                const nextEnd = Math.min(offset + chunkSize, nextItem.file.size);
                pendingRead = nextItem.file.slice(offset, nextEnd).arrayBuffer();
              }

              bytesWindowRef.current.push({t: Date.now(), bytes: bytesInChunk});

              // Only throttle when user explicitly sets a bandwidth cap; otherwise run at full receiver speed
              const limitMbps = prefsRef.current.speedLimitMbps;
              if (limitMbps > 0) {
                const targetMs = (bytesInChunk / (limitMbps * 1024 * 1024)) * 1000;
                const elapsedChunkMs = performance.now() - chunkStart;
                if (targetMs > elapsedChunkMs) {
                  await new Promise((r) => setTimeout(r, targetMs - elapsedChunkMs));
                }
              }

              const nowPerf = performance.now();
              if (nowPerf - lastUiUpdate >= 50 || offset >= nextItem.file.size) {
                lastUiUpdate = nowPerf;
                const pct =
                  nextItem.file.size > 0
                    ? Math.min(100, Math.round((offset / nextItem.file.size) * 100))
                    : 100;
                const elapsedSec = Math.max(0.05, (Date.now() - itemStart) / 1000);
                updateItem(nextItem.id, {
                  bytesTransferred: offset,
                  progress: pct,
                  speedBps: offset / elapsedSec,
                });
              }
            }

            if (abortedOrSkipped) {
              await writer.abort();
              if (stopRequestedRef.current) {
                updateItem(nextItem.id, {status: 'queued', bytesTransferred: 0, progress: 0});
              } else {
                updateItem(nextItem.id, {status: 'skipped', bytesTransferred: 0, progress: 0});
              }
              continue;
            }

            await writer.close();

            // Compute source hash (either accumulated CRC32 or Web Crypto digest)
            const sourceHash = crc
              ? crc.digestHex()
              : await computeBlobHash(nextItem.file, activeAlgo, undefined, abortController.signal);

            if (currentPrefs.verifyAfterTransfer) {
              updateItem(nextItem.id, {
                status: 'verifying',
                sourceHash,
                progress: 100,
              });

              const writtenBlob = await writer.readBackBlob();
              const targetHash = await computeBlobHash(
                writtenBlob,
                activeAlgo,
                undefined,
                abortController.signal
              );

              if (targetHash !== sourceHash) {
                updateItem(nextItem.id, {
                  status: 'error',
                  sourceHash,
                  targetHash,
                  verified: false,
                  durationMs: Date.now() - itemStart,
                  errorMessage: `Post-write verification failed (${sourceHash.slice(0, 8)} ≠ ${targetHash.slice(0, 8)})`,
                });
              } else {
                updateItem(nextItem.id, {
                  status: 'verified',
                  sourceHash,
                  targetHash,
                  verified: true,
                  bytesTransferred: nextItem.size,
                  progress: 100,
                  durationMs: Date.now() - itemStart,
                });
              }
            } else {
              updateItem(nextItem.id, {
                status: 'completed',
                sourceHash,
                verified: false,
                bytesTransferred: nextItem.size,
                progress: 100,
                durationMs: Date.now() - itemStart,
              });
            }

            setVaultRevision((r) => r + 1);
          } catch (innerErr) {
            await writer.abort();
            throw innerErr;
          }
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            updateItem(nextItem.id, {
              status: stopRequestedRef.current ? 'queued' : 'skipped',
              bytesTransferred: 0,
              progress: 0,
            });
          } else {
            updateItem(nextItem.id, {
              status: 'error',
              durationMs: Date.now() - itemStart,
              errorMessage: err instanceof Error ? err.message : 'Transfer failed',
            });
          }
        } finally {
          activeAbortRef.current = null;
        }
      }
    } finally {
      isRunningRef.current = false;
      isPausedRef.current = false;
      setCurrentSpeedBps(0);

      const finalQueue = queueRef.current;
      const totalDuration = Date.now() - batchStartTime;
      const hasRemainingQueued = finalQueue.some((i) => i.status === 'queued');

      if (!hasRemainingQueued && finalQueue.length > 0 && !stopRequestedRef.current) {
        setEngineState('completed');

        const completedFiles = finalQueue.filter(
          (i) => i.status === 'completed' || i.status === 'verified'
        );
        const verifiedFiles = finalQueue.filter((i) => i.status === 'verified');
        const skippedFiles = finalQueue.filter((i) => i.status === 'skipped');
        const failedFiles = finalQueue.filter((i) => i.status === 'error');
        const transferredBytes = completedFiles.reduce((acc, i) => acc + i.size, 0);

        if (prefsRef.current.playCompletionChime) {
          playCompletionChime(failedFiles.length > 0);
        }

        const entry: HistoryEntry = {
          id: `batch-${Date.now()}`,
          timestamp: Date.now(),
          mode: modeRef.current,
          destinationLabel:
            modeRef.current === 'verify' ? 'Source Integrity Check' : destLabelRef.current,
          algorithm: prefsRef.current.algorithm,
          totalFiles: finalQueue.length,
          completedFiles: completedFiles.length,
          verifiedFiles: verifiedFiles.length,
          skippedFiles: skippedFiles.length,
          failedFiles: failedFiles.length,
          totalBytes: transferredBytes,
          durationMs: totalDuration,
          averageSpeedBps:
            totalDuration > 0 ? (transferredBytes / totalDuration) * 1000 : transferredBytes,
          files: finalQueue.map((f) => ({
            name: f.targetName,
            relativePath: f.targetPath,
            size: f.size,
            status: f.status,
            sourceHash: f.sourceHash,
            targetHash: f.targetHash,
            verified: f.verified,
            errorMessage: f.errorMessage,
          })),
        };

        setHistory((prev) => [entry, ...prev].slice(0, 50));
      } else {
        setEngineState('idle');
      }
    }
  }, [askUserConflict, updateItem, waitIfPaused]);

  const startTransfer = useCallback(() => {
    const hasQueued = queueRef.current.some((q) => q.status === 'queued');
    if (!hasQueued) return;
    if (isRunningRef.current && isPausedRef.current) {
      isPausedRef.current = false;
      setEngineState('running');
      pauseResolversRef.current.forEach((r) => r());
      pauseResolversRef.current = [];
      return;
    }
    void processQueueLoop();
  }, [processQueueLoop]);

  const pauseTransfer = useCallback(() => {
    if (!isRunningRef.current) return;
    isPausedRef.current = true;
    setEngineState('paused');
    setCurrentSpeedBps(0);
  }, []);

  const resumeTransfer = useCallback(() => {
    if (!isRunningRef.current || !isPausedRef.current) return;
    isPausedRef.current = false;
    setEngineState('running');
    pauseResolversRef.current.forEach((r) => r());
    pauseResolversRef.current = [];
  }, []);

  const stopTransfer = useCallback(() => {
    stopRequestedRef.current = true;
    isPausedRef.current = false;
    pauseResolversRef.current.forEach((r) => r());
    pauseResolversRef.current = [];
    activeAbortRef.current?.abort();
    setEngineState('idle');
    setCurrentSpeedBps(0);
  }, []);

  const skipActiveFile = useCallback(() => {
    if (!isRunningRef.current) return;
    if (isPausedRef.current) {
      isPausedRef.current = false;
      setEngineState('running');
      pauseResolversRef.current.forEach((r) => r());
      pauseResolversRef.current = [];
    }
    activeAbortRef.current?.abort();
  }, []);

  const retryFailed = useCallback(() => {
    setQueue((prev) =>
      prev.map((item) =>
        item.status === 'error' || item.status === 'skipped'
          ? {
              ...item,
              status: 'queued',
              bytesTransferred: 0,
              progress: 0,
              errorMessage: undefined,
            }
          : item
      )
    );
    setTimeout(() => {
      if (!isRunningRef.current) {
        void processQueueLoop();
      }
    }, 50);
  }, [processQueueLoop]);

  const removeItems = useCallback((ids: string[]) => {
    const idSet = new Set(ids);
    setQueue((prev) =>
      prev.filter((item) => {
        if (!idSet.has(item.id)) return true;
        return item.status === 'copying' || item.status === 'verifying';
      })
    );
    setSelectedIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.delete(id));
      return next;
    });
  }, []);

  const clearCompleted = useCallback(() => {
    setQueue((prev) =>
      prev.filter(
        (item) =>
          item.status !== 'completed' && item.status !== 'verified' && item.status !== 'skipped'
      )
    );
  }, []);

  const clearAllQueue = useCallback(() => {
    if (isRunningRef.current) {
      stopTransfer();
    }
    setQueue([]);
    setSelectedIds(new Set());
    setThroughputHistory([]);
    setElapsedMs(0);
    setPeakSpeedBps(0);
    setEngineState('idle');
  }, [stopTransfer]);

  const moveQueueItem = useCallback((id: string, direction: 'up' | 'down' | 'top') => {
    setQueue((prev) => {
      const idx = prev.findIndex((i) => i.id === id);
      if (idx === -1) return prev;
      const item = prev[idx];
      if (item.status !== 'queued') return prev;

      const copy = [...prev];
      if (direction === 'top') {
        const firstQueuedIdx = copy.findIndex((i) => i.status === 'queued');
        if (firstQueuedIdx === -1 || firstQueuedIdx === idx) return prev;
        copy.splice(idx, 1);
        copy.splice(firstQueuedIdx, 0, item);
        return copy;
      }

      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= copy.length) return prev;
      if (copy[targetIdx].status !== 'queued') return prev;
      copy[idx] = copy[targetIdx];
      copy[targetIdx] = item;
      return copy;
    });
  }, []);

  const exportManifest = useCallback(
    (format: 'sha256' | 'sfv' | 'csv' | 'json') => {
      const items = queueRef.current;
      if (items.length === 0) return;

      if (format === 'sha256' || format === 'sfv') {
        const algo: HashAlgorithm = format === 'sfv' ? 'CRC32' : preferences.algorithm;
        const content = generateChecksumManifest(
          items.map((i) => ({
            relativePath: i.targetPath,
            hash: i.targetHash || i.sourceHash,
          })),
          algo
        );
        const ext = format === 'sfv' ? 'sfv' : algo.toLowerCase().replace('-', '');
        triggerFileDownload(
          new Blob([content], {type: 'text/plain;charset=utf-8'}),
          `opencopy-checksums.${ext}`
        );
        return;
      }

      if (format === 'csv') {
        const headers = ['File', 'Relative Path', 'Size (Bytes)', 'Status', 'Algorithm', 'Source Hash', 'Target Hash', 'Verified', 'Error'];
        const rows = items.map((i) =>
          [
            `"${i.targetName.replace(/"/g, '""')}"`,
            `"${i.targetPath.replace(/"/g, '""')}"`,
            i.size,
            i.status,
            i.hashAlgorithm,
            i.sourceHash || '',
            i.targetHash || '',
            i.verified ? 'true' : 'false',
            `"${(i.errorMessage || '').replace(/"/g, '""')}"`,
          ].join(',')
        );
        const csv = [headers.join(','), ...rows].join('\n');
        triggerFileDownload(new Blob([csv], {type: 'text/csv;charset=utf-8'}), 'opencopy-report.csv');
        return;
      }

      const json = JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          mode,
          destination: destinationLabel,
          items: items.map((i) => ({
            name: i.targetName,
            relativePath: i.targetPath,
            size: i.size,
            status: i.status,
            algorithm: i.hashAlgorithm,
            sourceHash: i.sourceHash,
            targetHash: i.targetHash,
            verified: i.verified,
            durationMs: i.durationMs,
            errorMessage: i.errorMessage,
          })),
        },
        null,
        2
      );
      triggerFileDownload(
        new Blob([json], {type: 'application/json;charset=utf-8'}),
        'opencopy-report.json'
      );
    },
    [destinationLabel, mode, preferences.algorithm]
  );

  const clearHistory = useCallback(() => {
    setHistory([]);
  }, []);

  return {
    preferences,
    updatePreferences,
    queue,
    mode,
    setMode,
    engineState,
    destinationHandle,
    destinationLabel,
    pickDestinationFolder,
    resetDestinationToVault,
    throughputHistory,
    currentSpeedBps,
    peakSpeedBps,
    elapsedMs,
    conflictPrompt,
    vaultRevision,
    selectedIds,
    setSelectedIds,
    addFiles,
    loadSampleFiles,
    startTransfer,
    pauseTransfer,
    resumeTransfer,
    stopTransfer,
    skipActiveFile,
    retryFailed,
    removeItems,
    clearCompleted,
    clearAllQueue,
    moveQueueItem,
    exportManifest,
    history,
    clearHistory,
  };
}
