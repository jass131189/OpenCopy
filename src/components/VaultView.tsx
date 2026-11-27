import {Download, FolderCheck, RefreshCw, ShieldCheck, Trash2} from 'lucide-react';
import {useCallback, useEffect, useState} from 'react';
import {HashAlgorithm, VaultFileRecord} from '../types/transfer';
import {computeBlobHash, formatBytes} from '../utils/hash';
import {
  clearOpfsVault,
  deleteVaultFile,
  listVaultFiles,
  readVaultFile,
  triggerFileDownload,
} from '../utils/storage';

interface VaultViewProps {
  destinationHandle: FileSystemDirectoryHandle | null;
  destinationLabel: string;
  vaultRevision: number;
  algorithm: HashAlgorithm;
}

export function VaultView({
  destinationHandle,
  destinationLabel,
  vaultRevision,
  algorithm,
}: VaultViewProps) {
  const [records, setRecords] = useState<VaultFileRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [hashingPath, setHashingPath] = useState<string | null>(null);

  const loadFiles = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listVaultFiles(destinationHandle);
      setRecords(list);
    } finally {
      setLoading(false);
    }
  }, [destinationHandle]);

  useEffect(() => {
    void loadFiles();
  }, [loadFiles, vaultRevision]);

  const handleDownload = async (record: VaultFileRecord) => {
    const blob = await readVaultFile(destinationHandle, record.path);
    if (blob) {
      triggerFileDownload(blob, record.name);
    }
  };

  const handleComputeHash = async (record: VaultFileRecord) => {
    setHashingPath(record.path);
    try {
      const blob = await readVaultFile(destinationHandle, record.path);
      if (!blob) return;
      const hash = await computeBlobHash(blob, algorithm);
      setRecords((prev) =>
        prev.map((r) =>
          r.path === record.path ? {...r, hash, hashAlgorithm: algorithm} : r
        )
      );
    } finally {
      setHashingPath(null);
    }
  };

  const handleDelete = async (record: VaultFileRecord) => {
    const ok = await deleteVaultFile(destinationHandle, record.path);
    if (ok) {
      setRecords((prev) => prev.filter((r) => r.path !== record.path));
    }
  };

  const handleClearVault = async () => {
    await clearOpfsVault();
    await loadFiles();
  };

  const totalBytes = records.reduce((acc, r) => acc + r.size, 0);

  return (
    <div className="flex flex-1 flex-col gap-5 p-4 lg:p-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Destination Explorer · {destinationLabel}
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Inspect verified files written to your target directory or Origin Private File System
            (OPFS) vault.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="mr-2 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
            {records.length} files · {formatBytes(totalBytes)}
          </span>
          <button
            type="button"
            onClick={() => void loadFiles()}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </button>

          {!destinationHandle && records.length > 0 && (
            <button
              type="button"
              onClick={handleClearVault}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-100 whitespace-nowrap shrink-0 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Empty OPFS Vault</span>
            </button>
          )}
        </div>
      </section>

      <section className="flex flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <div className="divide-y divide-slate-100 p-4 dark:divide-slate-800">
            {[1, 2, 3, 4].map((row) => (
              <div key={row} className="flex h-11 items-center justify-between gap-4 py-2">
                <div className="h-4 w-56 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
                <div className="h-4 w-24 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
              </div>
            ))}
          </div>
        ) : records.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
            <FolderCheck className="h-10 w-10 text-slate-300 dark:text-slate-700" />
            <h3 className="mt-3 font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Destination is empty
            </h3>
            <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
              Files copied or moved in the Transfer Queue will appear here for inspection,
              checksum verification, or local download.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
                  <th className="px-4 py-2.5">Target Path</th>
                  <th className="w-28 px-3 py-2.5 text-right">Size</th>
                  <th className="w-44 px-3 py-2.5">Modified</th>
                  <th className="px-3 py-2.5">On-Disk Digest</th>
                  <th className="w-36 px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {records.map((rec) => (
                  <tr
                    key={rec.path}
                    className="h-11 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <td className="max-w-xs truncate px-4 py-2 font-mono text-xs text-slate-900 dark:text-slate-100">
                      {rec.path}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400">
                      {formatBytes(rec.size)}
                    </td>
                    <td className="px-3 py-2 text-xs text-slate-500 dark:text-slate-400">
                      {new Date(rec.lastModified).toLocaleString()}
                    </td>
                    <td className="px-3 py-2 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                      {rec.hash ? (
                        <span className="block max-w-[200px] truncate" title={rec.hash}>
                          {rec.hashAlgorithm}: {rec.hash}
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={hashingPath === rec.path}
                          onClick={() => void handleComputeHash(rec)}
                          className="inline-flex items-center gap-1 text-xs font-sans font-medium text-blue-600 hover:underline dark:text-blue-400"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                          <span>
                            {hashingPath === rec.path
                              ? 'Hashing...'
                              : `Verify ${algorithm}`}
                          </span>
                        </button>
                      )}
                    </td>
                    <td className="px-4 py-2 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          title="Download file"
                          onClick={() => void handleDownload(rec)}
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Delete from destination"
                          onClick={() => void handleDelete(rec)}
                          className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
