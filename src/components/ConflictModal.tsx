import {AlertTriangle} from 'lucide-react';
import {useState} from 'react';
import {CollisionResolutionAction, ConflictPrompt} from '../types/transfer';
import {formatBytes} from '../utils/hash';

interface ConflictModalProps {
  conflict: ConflictPrompt;
}

export function ConflictModal({conflict}: ConflictModalProps) {
  const [applyToAll, setApplyToAll] = useState(false);

  const handleAction = (action: CollisionResolutionAction) => {
    conflict.resolve(action, applyToAll);
  };

  const sourceDate = new Date(conflict.sourceModified).toLocaleString();
  const existingDate = new Date(conflict.existingModified).toLocaleString();
  const isSourceNewer = conflict.sourceModified > conflict.existingModified;
  const isSameSize = conflict.sourceSize === conflict.existingSize;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="conflict-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-600 dark:border-amber-900/50 dark:bg-amber-950/50 dark:text-amber-400">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2
              id="conflict-title"
              className="font-display text-base font-semibold text-slate-900 dark:text-slate-50"
            >
              Destination File Already Exists
            </h2>
            <p className="mt-1 truncate font-mono text-xs text-slate-600 dark:text-slate-400">
              {conflict.relativePath}
            </p>
          </div>
        </div>

        {/* Comparison Grid */}
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Source File
            </div>
            <div className="mt-2 font-mono text-sm font-medium tabular-nums text-slate-900 dark:text-slate-100">
              {formatBytes(conflict.sourceSize)}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{sourceDate}</div>
            {isSourceNewer && (
              <div className="mt-2 text-xs font-medium text-blue-600 dark:text-blue-400">
                Newer timestamp
              </div>
            )}
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Existing Target
            </div>
            <div className="mt-2 font-mono text-sm font-medium tabular-nums text-slate-900 dark:text-slate-100">
              {formatBytes(conflict.existingSize)}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{existingDate}</div>
            {isSameSize && (
              <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Identical byte size
              </div>
            )}
          </div>
        </div>

        <label className="mt-4 flex cursor-pointer items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300">
          <input
            type="checkbox"
            checked={applyToAll}
            onChange={(e) => setApplyToAll(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
          />
          <span>Apply this choice to all remaining conflicts in this batch</span>
        </label>

        <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={() => handleAction('skip')}
            className="min-h-10 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Skip File
          </button>
          <button
            type="button"
            onClick={() => handleAction('rename')}
            className="min-h-10 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Keep Both (Rename)
          </button>
          <button
            type="button"
            onClick={() => handleAction('overwrite')}
            className="min-h-10 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            Overwrite Target
          </button>
        </div>
      </div>
    </div>
  );
}
