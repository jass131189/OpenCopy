import {CollisionPolicy, HashAlgorithm, TransferPreferences} from '../types/transfer';

interface PreferencesViewProps {
  preferences: TransferPreferences;
  onUpdatePreferences: (patch: Partial<TransferPreferences>) => void;
}

export function PreferencesView({preferences, onUpdatePreferences}: PreferencesViewProps) {
  return (
    <div className="flex flex-1 flex-col gap-5 p-4 lg:p-6">
      <section className="max-w-3xl rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
          Transfer Engine Preferences
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Configure buffering, bandwidth throttling, integrity verification, and interface theme.
          Settings persist automatically in local browser storage.
        </p>

        <div className="mt-6 divide-y divide-slate-200 dark:divide-slate-800">
          {/* Buffer Chunk Size */}
          <div className="flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-center">
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Stream Buffer Size
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Smaller chunks give finer pause/resume granularity; larger chunks maximize raw I/O.
              </div>
            </div>
            <select
              value={preferences.bufferSizeBytes}
              onChange={(e) =>
                onUpdatePreferences({bufferSizeBytes: Number(e.target.value)})
              }
              className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value={1024 * 1024}>1 MB</option>
              <option value={4 * 1024 * 1024}>4 MB</option>
              <option value={16 * 1024 * 1024}>16 MB (Max Throughput Default)</option>
              <option value={32 * 1024 * 1024}>32 MB</option>
              <option value={64 * 1024 * 1024}>64 MB</option>
            </select>
          </div>

          {/* Speed Limit */}
          <div className="flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-center">
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Throughput Bandwidth Limit
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Defaults to maximum unthrottled receiver capacity. Set a cap only to limit I/O.
              </div>
            </div>
            <select
              value={preferences.speedLimitMbps}
              onChange={(e) =>
                onUpdatePreferences({speedLimitMbps: Number(e.target.value)})
              }
              className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value={0}>Max Speed (Unlimited)</option>
              <option value={50}>50 MB/s</option>
              <option value={10}>10 MB/s</option>
              <option value={4}>4 MB/s</option>
              <option value={2}>2 MB/s</option>
            </select>
          </div>

          {/* Default Hash Algorithm */}
          <div className="flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-center">
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Default Hash Algorithm
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                CRC32 matches TeraCopy SFV speed; SHA-256 provides cryptographic collision resistance.
              </div>
            </div>
            <select
              value={preferences.algorithm}
              onChange={(e) =>
                onUpdatePreferences({algorithm: e.target.value as HashAlgorithm})
              }
              className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="SHA-256">SHA-256</option>
              <option value="CRC32">CRC32</option>
              <option value="SHA-1">SHA-1</option>
              <option value="SHA-512">SHA-512</option>
            </select>
          </div>

          {/* Collision Policy */}
          <div className="flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-center">
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Default File Conflict Policy
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Action taken when a file with the same path already exists in the destination.
              </div>
            </div>
            <select
              value={preferences.collisionPolicy}
              onChange={(e) =>
                onUpdatePreferences({collisionPolicy: e.target.value as CollisionPolicy})
              }
              className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="ask">Ask Each Time</option>
              <option value="overwrite">Overwrite All</option>
              <option value="overwrite_newer">Overwrite if Newer</option>
              <option value="overwrite_diff_size">Overwrite if Different Size</option>
              <option value="rename">Auto-Rename</option>
              <option value="skip">Skip Existing</option>
            </select>
          </div>

          {/* Toggles */}
          <div className="flex items-center justify-between gap-4 py-4">
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Post-Write Read-Back Verification
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Re-reads every written destination file and confirms digest equality.
              </div>
            </div>
            <input
              type="checkbox"
              checked={preferences.verifyAfterTransfer}
              onChange={(e) =>
                onUpdatePreferences({verifyAfterTransfer: e.target.checked})
              }
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            />
          </div>

          <div className="flex items-center justify-between gap-4 py-4">
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Preserve Folder Structure
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Recreate nested relative subdirectories inside the destination target.
              </div>
            </div>
            <input
              type="checkbox"
              checked={preferences.preserveFolderStructure}
              onChange={(e) =>
                onUpdatePreferences({preserveFolderStructure: e.target.checked})
              }
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            />
          </div>

          <div className="flex items-center justify-between gap-4 py-4">
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Completion Audio Chime
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Play a subtle harmonic tone when a batch completes or encounters errors.
              </div>
            </div>
            <input
              type="checkbox"
              checked={preferences.playCompletionChime}
              onChange={(e) =>
                onUpdatePreferences({playCompletionChime: e.target.checked})
              }
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            />
          </div>

          {/* Theme */}
          <div className="flex flex-col justify-between gap-3 pt-4 sm:flex-row sm:items-center">
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Interface Theme
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Switch between high-contrast daylight and low-glare dark workspace surfaces.
              </div>
            </div>
            <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              {(['light', 'dark'] as const).map((themeOption) => (
                <button
                  key={themeOption}
                  type="button"
                  onClick={() => onUpdatePreferences({theme: themeOption})}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                    preferences.theme === themeOption
                      ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-900 dark:text-slate-50'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {themeOption}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
