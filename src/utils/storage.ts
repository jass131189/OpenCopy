import {VaultFileRecord} from '../types/transfer';

// Fallback in-memory verified storage when OPFS is restricted by browser sandbox
const memoryVault = new Map<string, {blob: Blob; lastModified: number}>();

export interface TargetFileInfo {
  exists: boolean;
  size: number;
  lastModified: number;
}

export function supportsFileSystemAccess(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
}

export async function getOpfsRoot(): Promise<FileSystemDirectoryHandle | null> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.getDirectory) {
      const root = await navigator.storage.getDirectory();
      return await root.getDirectoryHandle('opencopy-vault', {create: true});
    }
  } catch {
    return null;
  }
  return null;
}

function splitRelativePath(relativePath: string): {dirs: string[]; fileName: string} {
  const normalized = relativePath.replace(/^\/+/, '').replace(/\\/g, '/');
  const parts = normalized.split('/').filter(Boolean);
  const fileName = parts.pop() || 'unnamed_file';
  return {dirs: parts, fileName};
}

async function resolveDirectoryHandle(
  root: FileSystemDirectoryHandle,
  dirs: string[],
  create: boolean
): Promise<FileSystemDirectoryHandle | null> {
  let current = root;
  for (const dir of dirs) {
    try {
      current = await current.getDirectoryHandle(dir, {create});
    } catch {
      return null;
    }
  }
  return current;
}

export async function inspectTargetFile(
  rootHandle: FileSystemDirectoryHandle | null,
  relativePath: string,
  useOpfs: boolean
): Promise<TargetFileInfo> {
  const activeRoot = rootHandle || (useOpfs ? await getOpfsRoot() : null);

  if (activeRoot) {
    try {
      const {dirs, fileName} = splitRelativePath(relativePath);
      const dir = await resolveDirectoryHandle(activeRoot, dirs, false);
      if (!dir) return {exists: false, size: 0, lastModified: 0};
      const fileHandle = await dir.getFileHandle(fileName, {create: false});
      const file = await fileHandle.getFile();
      return {
        exists: true,
        size: file.size,
        lastModified: file.lastModified,
      };
    } catch {
      return {exists: false, size: 0, lastModified: 0};
    }
  }

  const mem = memoryVault.get(relativePath);
  if (mem) {
    return {
      exists: true,
      size: mem.blob.size,
      lastModified: mem.lastModified,
    };
  }
  return {exists: false, size: 0, lastModified: 0};
}

export async function findUniqueTargetPath(
  rootHandle: FileSystemDirectoryHandle | null,
  relativePath: string,
  useOpfs: boolean
): Promise<string> {
  const dotIndex = relativePath.lastIndexOf('.');
  const slashIndex = relativePath.lastIndexOf('/');
  const hasExt = dotIndex > slashIndex && dotIndex !== -1;
  const base = hasExt ? relativePath.slice(0, dotIndex) : relativePath;
  const ext = hasExt ? relativePath.slice(dotIndex) : '';

  let counter = 1;
  while (counter < 1000) {
    const candidate = `${base} (${counter})${ext}`;
    const info = await inspectTargetFile(rootHandle, candidate, useOpfs);
    if (!info.exists) return candidate;
    counter++;
  }
  return `${base} (${Date.now()})${ext}`;
}

export interface TargetWriter {
  writeChunk: (chunk: ArrayBuffer | Uint8Array) => Promise<void>;
  close: () => Promise<void>;
  abort: () => Promise<void>;
  readBackBlob: () => Promise<Blob>;
}

export async function openTargetWriter(
  rootHandle: FileSystemDirectoryHandle | null,
  relativePath: string,
  useOpfs: boolean
): Promise<TargetWriter> {
  const activeRoot = rootHandle || (useOpfs ? await getOpfsRoot() : null);

  if (activeRoot) {
    const {dirs, fileName} = splitRelativePath(relativePath);
    const dir = await resolveDirectoryHandle(activeRoot, dirs, true);
    if (!dir) {
      throw new Error(`Unable to create destination directory for ${relativePath}`);
    }
    const fileHandle = await dir.getFileHandle(fileName, {create: true});
    const writable = await fileHandle.createWritable();

    return {
      async writeChunk(chunk: ArrayBuffer | Uint8Array) {
        await writable.write(chunk as FileSystemWriteChunkType);
      },
      async close() {
        await writable.close();
      },
      async abort() {
        try {
          await writable.abort();
        } catch {
          // ignore
        }
      },
      async readBackBlob() {
        return await fileHandle.getFile();
      },
    };
  }

  // Verified in-memory vault fallback
  const chunks: BlobPart[] = [];
  return {
    async writeChunk(chunk: ArrayBuffer | Uint8Array) {
      chunks.push(chunk as BlobPart);
    },
    async close() {
      const blob = new Blob(chunks);
      memoryVault.set(relativePath, {blob, lastModified: Date.now()});
    },
    async abort() {
      chunks.length = 0;
    },
    async readBackBlob() {
      const entry = memoryVault.get(relativePath);
      if (!entry) throw new Error('Target file not found during verification');
      return entry.blob;
    },
  };
}

export async function listVaultFiles(
  rootHandle: FileSystemDirectoryHandle | null
): Promise<VaultFileRecord[]> {
  const records: VaultFileRecord[] = [];
  const activeRoot = rootHandle || (await getOpfsRoot());
  const source: 'opfs' | 'local_folder' | 'memory' = rootHandle
    ? 'local_folder'
    : activeRoot
      ? 'opfs'
      : 'memory';

  if (activeRoot) {
    async function walk(dir: FileSystemDirectoryHandle, prefix: string) {
      for await (const entry of dir.values()) {
        const entryPath = prefix ? `${prefix}/${entry.name}` : entry.name;
        if (entry.kind === 'file') {
          try {
            const file = await (entry as FileSystemFileHandle).getFile();
            records.push({
              path: entryPath,
              name: entry.name,
              size: file.size,
              lastModified: file.lastModified,
              source,
            });
          } catch {
            // Skip unreadable entry
          }
        } else if (entry.kind === 'directory') {
          await walk(entry as FileSystemDirectoryHandle, entryPath);
        }
      }
    }
    try {
      await walk(activeRoot, '');
    } catch {
      // ignore traversal error
    }
  } else {
    for (const [path, entry] of memoryVault.entries()) {
      const name = path.split('/').pop() || path;
      records.push({
        path,
        name,
        size: entry.blob.size,
        lastModified: entry.lastModified,
        source: 'memory',
      });
    }
  }

  return records.sort((a, b) => b.lastModified - a.lastModified);
}

export async function readVaultFile(
  rootHandle: FileSystemDirectoryHandle | null,
  relativePath: string
): Promise<File | Blob | null> {
  const activeRoot = rootHandle || (await getOpfsRoot());
  if (activeRoot) {
    try {
      const {dirs, fileName} = splitRelativePath(relativePath);
      const dir = await resolveDirectoryHandle(activeRoot, dirs, false);
      if (!dir) return null;
      const fh = await dir.getFileHandle(fileName, {create: false});
      return await fh.getFile();
    } catch {
      return null;
    }
  }
  return memoryVault.get(relativePath)?.blob ?? null;
}

export async function deleteVaultFile(
  rootHandle: FileSystemDirectoryHandle | null,
  relativePath: string
): Promise<boolean> {
  const activeRoot = rootHandle || (await getOpfsRoot());
  if (activeRoot) {
    try {
      const {dirs, fileName} = splitRelativePath(relativePath);
      const dir = await resolveDirectoryHandle(activeRoot, dirs, false);
      if (!dir) return false;
      await dir.removeEntry(fileName);
      return true;
    } catch {
      return false;
    }
  }
  return memoryVault.delete(relativePath);
}

export async function clearOpfsVault(): Promise<void> {
  const root = await getOpfsRoot();
  if (root) {
    try {
      for await (const entry of root.values()) {
        await root.removeEntry(entry.name, {recursive: true});
      }
    } catch {
      // ignore
    }
  }
  memoryVault.clear();
}

export function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
