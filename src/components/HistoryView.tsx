import {ChevronDown, ChevronRight, Download, History, Trash2} from 'lucide-react';
import {useState} from 'react';
import {HistoryEntry} from '../types/transfer';
import {formatBytes, formatDuration, formatSpeed} from '../utils/hash';
import {triggerFileDownload} from '../utils/storage';

interface HistoryViewProps {
  history: HistoryEntry[];
  onClearHistory: () => void;
}

export function HistoryView({history, onClearHistory}: HistoryViewProps) {
  const [expandedId, setExpandedId] = useState<string | null>(history[0]?.id ?? null);

  const exportEntry = (entry: HistoryEntry) => {
    triggerFileDownload(
      new Blob([JSON.stringify(entry, null, 2)], {type: 'application/json;charset=utf-8'}),
      `opencopy-batch-${entry.id}.json`
    );
  };

  return (
    <div className="flex flex-1 flex-col gap-5 p-4 lg:p-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Transfer Audit History
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Completed transfer batches, verification summaries, and average throughput records.
          </p>
        </div>

        {history.length > 0 && (
          <button
            type="button"
            onClick={onClearHistory}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-red-600 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:text-red-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear History</span>
          </button>
        )}
      </section>

      <section className="flex flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {history.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
            <History className="h-10 w-10 text-slate-300 dark:text-slate-700" />
            <h3 className="mt-3 font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              No completed transfers yet
            </h3>
            <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
              Once a queue finishes copying or verifying, a full cryptographic audit log is saved
              here automatically.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {history.map((entry) => {
              const isOpen = expandedId === entry.id;
              return (
                <div key={entry.id} className="bg-white dark:bg-slate-900">
                  <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isOpen ? null : entry.id)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      {isOpen ? (
                        <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                      ) : (
                        <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-900 dark:text-slate-100">
                          <span className="capitalize">{entry.mode} Batch</span>
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                            ·
                          </span>
                          <span className="truncate text-slate-600 dark:text-slate-400">
                            {entry.destinationLabel}
                          </span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span>{new Date(entry.timestamp).toLocaleString()}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {entry.completedFiles}/{entry.totalFiles} files
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatBytes(entry.totalBytes)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatSpeed(entry.averageSpeedBps)} avg
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatDuration(entry.durationMs)}
                          </span>
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-3">
                      <span
                        className={`font-mono text-xs font-medium ${
                          entry.failedFiles > 0
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {entry.failedFiles > 0
                          ? `${entry.failedFiles} failed`
                          : `${entry.verifiedFiles} verified`}
                      </span>
                      <button
                        type="button"
                        onClick={() => exportEntry(entry)}
                        title="Download JSON report"
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>JSON</span>
                      </button>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="border-t border-slate-100 bg-slate-50/70 px-5 py-3 dark:border-slate-800 dark:bg-slate-950/40">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                              <th className="py-1.5 pr-3 font-medium">File</th>
                              <th className="w-24 py-1.5 px-3 text-right font-medium">Size</th>
                              <th className="w-24 py-1.5 px-3 font-medium">Status</th>
                              <th className="py-1.5 pl-3 font-medium">
                                Checksum ({entry.algorithm})
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/60">
                            {entry.files.map((f, idx) => (
                              <tr key={`${entry.id}-${idx}`}>
                                <td className="max-w-xs truncate py-1.5 pr-3 font-mono text-slate-800 dark:text-slate-200">
                                  {f.relativePath}
                                </td>
                                <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                                  {formatBytes(f.size)}
                                </td>
                                <td className="py-1.5 px-3 capitalize text-slate-700 dark:text-slate-300">
                                  {f.status}
                                </td>
                                <td className="max-w-sm truncate py-1.5 pl-3 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                  {f.targetHash || f.sourceHash || f.errorMessage || '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
