import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileCheck2,
  FilePlus2,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import React, {useRef, useState} from 'react';
import {HashAlgorithm} from '../types/transfer';
import {
  computeBlobHash,
  detectAlgorithmFromHash,
  formatBytes,
  generateChecksumManifest,
  parseChecksumManifest,
} from '../utils/hash';
import {triggerFileDownload} from '../utils/storage';

interface VerifierFile {
  id: string;
  file: File;
  algorithm: HashAlgorithm;
  computedHash?: string;
  expectedHash?: string;
  status: 'pending' | 'hashing' | 'match' | 'mismatch' | 'computed';
  durationMs?: number;
}

interface VerifierViewProps {
  defaultAlgorithm: HashAlgorithm;
}

export function VerifierView({defaultAlgorithm}: VerifierViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const manifestInputRef = useRef<HTMLInputElement>(null);

  const [algorithm, setAlgorithm] = useState<HashAlgorithm>(defaultAlgorithm);
  const [files, setFiles] = useState<VerifierFile[]>([]);
  const [manifestMap, setManifestMap] = useState<Map<string, string>>(new Map());
  const [manualExpectedHash, setManualExpectedHash] = useState('');
  const [isHashing, setIsHashing] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleAddFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files;
    if (!list || list.length === 0) return;

    const next: VerifierFile[] = Array.from(list).map((file) => {
      const expected =
        manifestMap.get(file.name) ||
        (list.length === 1 && manualExpectedHash.trim()
          ? manualExpectedHash.trim().toLowerCase()
          : undefined);
      return {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        algorithm,
        expectedHash: expected,
        status: 'pending',
      };
    });

    setFiles((prev) => [...prev, ...next]);
    e.target.value = '';
  };

  const handleLoadManifest = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseChecksumManifest(text);
    setManifestMap(parsed);

    // Apply expected hashes to existing files if names match
    setFiles((prev) =>
      prev.map((item) => {
        const expected = parsed.get(item.file.name);
        if (!expected) return item;
        const status = item.computedHash
          ? item.computedHash.toLowerCase() === expected.toLowerCase()
            ? 'match'
            : 'mismatch'
          : item.status;
        return {...item, expectedHash: expected, status};
      })
    );
    e.target.value = '';
  };

  const applyManualExpected = (value: string) => {
    setManualExpectedHash(value);
    const detected = detectAlgorithmFromHash(value);
    if (detected) setAlgorithm(detected);

    if (files.length === 1) {
      const clean = value.trim().toLowerCase();
      setFiles((prev) =>
        prev.map((item) => {
          const expectedHash = clean || undefined;
          let status = item.status;
          if (item.computedHash) {
            status = expectedHash
              ? item.computedHash.toLowerCase() === expectedHash
                ? 'match'
                : 'mismatch'
              : 'computed';
          }
          return {...item, expectedHash, status};
        })
      );
    }
  };

  const runVerification = async () => {
    if (files.length === 0 || isHashing) return;
    setIsHashing(true);

    try {
      for (const entry of files) {
        setFiles((prev) =>
          prev.map((f) => (f.id === entry.id ? {...f, status: 'hashing', algorithm} : f))
        );
        const start = performance.now();
        const hash = await computeBlobHash(entry.file, algorithm);
        const durationMs = Math.round(performance.now() - start);

        const expected =
          entry.expectedHash ||
          manifestMap.get(entry.file.name) ||
          (files.length === 1 && manualExpectedHash.trim()
            ? manualExpectedHash.trim().toLowerCase()
            : undefined);

        const status = expected
          ? hash.toLowerCase() === expected.toLowerCase()
            ? 'match'
            : 'mismatch'
          : 'computed';

        setFiles((prev) =>
          prev.map((f) =>
            f.id === entry.id
              ? {
                  ...f,
                  algorithm,
                  computedHash: hash,
                  expectedHash: expected,
                  status,
                  durationMs,
                }
              : f
          )
        );
      }
    } finally {
      setIsHashing(false);
    }
  };

  const handleExport = () => {
    const content = generateChecksumManifest(
      files.map((f) => ({relativePath: f.file.name, hash: f.computedHash})),
      algorithm
    );
    const ext = algorithm === 'CRC32' ? 'sfv' : algorithm.toLowerCase().replace('-', '');
    triggerFileDownload(
      new Blob([content], {type: 'text/plain;charset=utf-8'}),
      `verified-checksums.${ext}`
    );
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore
    }
  };

  return (
    <div className="flex flex-1 flex-col gap-5 p-4 lg:p-6">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        onChange={handleAddFiles}
        className="hidden"
      />
      <input
        ref={manifestInputRef}
        type="file"
        accept=".sha256,.sha1,.sha512,.sfv,.txt,.md5"
        onChange={handleLoadManifest}
        className="hidden"
      />

      {/* Configuration Bar */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-[260px] flex-1">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Cryptographic Checksum Verifier
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Compute CRC32 or SHA digests locally in-browser and validate files against an
              expected hash or checksum manifest (.sha256, .sfv).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={algorithm}
              disabled={isHashing}
              onChange={(e) => setAlgorithm(e.target.value as HashAlgorithm)}
              className="h-10 rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="SHA-256">SHA-256</option>
              <option value="CRC32">CRC32</option>
              <option value="SHA-1">SHA-1</option>
              <option value="SHA-512">SHA-512</option>
            </select>

            <button
              type="button"
              onClick={() => manifestInputRef.current?.click()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <FileCheck2 className="h-4 w-4" />
              <span>
                {manifestMap.size > 0
                  ? `Manifest Loaded (${manifestMap.size})`
                  : 'Load .sha256 / .sfv'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <FilePlus2 className="h-4 w-4" />
              <span>Add Files</span>
            </button>

            <button
              type="button"
              disabled={files.length === 0 || isHashing}
              onClick={runVerification}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0 disabled:opacity-45"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>{isHashing ? 'Computing...' : 'Compute & Verify'}</span>
            </button>
          </div>
        </div>

        {/* Single-File Expected Hash Paste Input */}
        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
          <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
            Expected Hash (optional for single-file comparison)
          </label>
          <input
            type="text"
            value={manualExpectedHash}
            onChange={(e) => applyManualExpected(e.target.value)}
            placeholder="Paste expected SHA-256, SHA-1, SHA-512, or CRC32 hex digest..."
            className="h-9 min-w-[260px] flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          {files.some((f) => f.computedHash) && (
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Manifest</span>
            </button>
          )}
        </div>
      </section>

      {/* Results Table */}
      <section className="flex flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {files.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
            <ShieldCheck className="h-10 w-10 text-slate-300 dark:text-slate-700" />
            <h3 className="mt-3 font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              No files selected for verification
            </h3>
            <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
              Add one or more local files to calculate their cryptographic hashes or compare them
              against a manifest file.
            </p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-5 inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700"
            >
              <FilePlus2 className="h-4 w-4" />
              <span>Select Files to Hash</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
                  <th className="px-4 py-2.5">File Name</th>
                  <th className="w-28 px-3 py-2.5 text-right">Size</th>
                  <th className="w-32 px-3 py-2.5">Verification</th>
                  <th className="px-3 py-2.5">Computed Digest</th>
                  <th className="w-24 px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {files.map((item) => (
                  <tr key={item.id} className="h-11 hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="max-w-xs truncate px-4 py-2 font-medium text-slate-900 dark:text-slate-100">
                      {item.file.name}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400">
                      {formatBytes(item.file.size)}
                    </td>
                    <td className="px-3 py-2 text-xs">
                      {item.status === 'match' && (
                        <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Match</span>
                        </span>
                      )}
                      {item.status === 'mismatch' && (
                        <span className="inline-flex items-center gap-1.5 font-medium text-red-600 dark:text-red-400">
                          <AlertCircle className="h-3.5 w-3.5" />
                          <span>Mismatch</span>
                        </span>
                      )}
                      {item.status === 'computed' && (
                        <span className="text-slate-700 dark:text-slate-300">
                          Computed ({item.durationMs}ms)
                        </span>
                      )}
                      {item.status === 'hashing' && (
                        <span className="text-blue-600 dark:text-blue-400">Hashing...</span>
                      )}
                      {item.status === 'pending' && (
                        <span className="text-slate-400 dark:text-slate-500">Pending</span>
                      )}
                    </td>
                    <td className="px-3 py-2 font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                      {item.computedHash ? (
                        <div className="flex items-center gap-2">
                          <span className="max-w-md truncate" title={item.computedHash}>
                            {item.computedHash}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopy(item.id, item.computedHash!)}
                            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                          >
                            {copiedId === item.id ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          setFiles((prev) => prev.filter((f) => f.id !== item.id))
                        }
                        className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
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
