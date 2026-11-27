export type TransferMode = 'copy' | 'move' | 'verify';

export type HashAlgorithm = 'CRC32' | 'SHA-256' | 'SHA-1' | 'SHA-512';

export type CollisionPolicy =
  | 'ask'
  | 'overwrite'
  | 'overwrite_newer'
  | 'overwrite_diff_size'
  | 'rename'
  | 'skip';

export type CollisionResolutionAction = 'overwrite' | 'rename' | 'skip';

export type ItemStatus =
  | 'queued'
  | 'copying'
  | 'verifying'
  | 'verified'
  | 'completed'
  | 'skipped'
  | 'error'
  | 'paused';

export type EngineState = 'idle' | 'running' | 'paused' | 'completed';

export type AppView = 'queue' | 'verifier' | 'vault' | 'history' | 'preferences';

export type DestinationType = 'local_folder' | 'opfs_vault' | 'zip_export';

export interface QueueItem {
  id: string;
  file: File;
  name: string;
  relativePath: string;
  targetName: string;
  targetPath: string;
  size: number;
  lastModified: number;
  status: ItemStatus;
  bytesTransferred: number;
  progress: number; // 0-100
  speedBps: number;
  sourceHash?: string;
  targetHash?: string;
  expectedHash?: string;
  hashAlgorithm: HashAlgorithm;
  verified?: boolean;
  errorMessage?: string;
  durationMs?: number;
  fromSampleBatch?: boolean;
}

export interface ThroughputSample {
  timestamp: number;
  speedBps: number;
}

export interface ConflictPrompt {
  itemId: string;
  fileName: string;
  relativePath: string;
  sourceSize: number;
  sourceModified: number;
  existingSize: number;
  existingModified: number;
  resolve: (action: CollisionResolutionAction, applyToAll: boolean) => void;
}

export interface TransferPreferences {
  algorithm: HashAlgorithm;
  verifyAfterTransfer: boolean;
  bufferSizeBytes: number; // e.g. 262144, 1048576, 4194304, 16777216
  speedLimitMbps: number; // 0 = unlimited
  collisionPolicy: CollisionPolicy;
  playCompletionChime: boolean;
  preserveFolderStructure: boolean;
  theme: 'light' | 'dark';
}

export interface HistoryEntry {
  id: string;
  timestamp: number;
  mode: TransferMode;
  destinationLabel: string;
  algorithm: HashAlgorithm;
  totalFiles: number;
  completedFiles: number;
  verifiedFiles: number;
  skippedFiles: number;
  failedFiles: number;
  totalBytes: number;
  durationMs: number;
  averageSpeedBps: number;
  files: Array<{
    name: string;
    relativePath: string;
    size: number;
    status: ItemStatus;
    sourceHash?: string;
    targetHash?: string;
    verified?: boolean;
    errorMessage?: string;
  }>;
}

export interface VaultFileRecord {
  path: string;
  name: string;
  size: number;
  lastModified: number;
  source: 'opfs' | 'local_folder' | 'memory';
  hash?: string;
  hashAlgorithm?: HashAlgorithm;
}
