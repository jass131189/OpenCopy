import {
  ArrowLeftRight,
  FolderCheck,
  History,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import {AppView, EngineState} from '../types/transfer';

interface SidebarProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  queueCount: number;
  verifiedCount: number;
  historyCount: number;
  engineState: EngineState;
  destinationLabel: string;
}

const NAV_ITEMS: Array<{
  id: AppView;
  label: string;
  icon: typeof ArrowLeftRight;
}> = [
  {id: 'queue', label: 'Transfer Queue', icon: ArrowLeftRight},
  {id: 'verifier', label: 'Checksum Verifier', icon: ShieldCheck},
  {id: 'vault', label: 'Destination Vault', icon: FolderCheck},
  {id: 'history', label: 'Transfer History', icon: History},
  {id: 'preferences', label: 'Preferences', icon: SlidersHorizontal},
];

export function Sidebar({
  activeView,
  onSelectView,
  queueCount,
  verifiedCount,
  historyCount,
  engineState,
  destinationLabel,
}: SidebarProps) {
  return (
    <aside className="flex w-full shrink-0 flex-col border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:w-64 lg:border-b-0 lg:border-r">
      {/* Brand Wordmark */}
      <div className="flex h-14 items-center justify-between border-b border-slate-200 px-5 dark:border-slate-800">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0">
          OpenCopy
        </span>
        <span className="text-xs font-medium text-slate-400 dark:text-slate-500 whitespace-nowrap shrink-0">
          MIT License
        </span>
      </div>

      {/* Navigation Links */}
      <nav className="flex flex-row gap-1 overflow-x-auto p-3 lg:flex-1 lg:flex-col lg:overflow-visible">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          let countLabel: string | null = null;
          if (item.id === 'queue' && queueCount > 0) countLabel = String(queueCount);
          if (item.id === 'history' && historyCount > 0) countLabel = String(historyCount);

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              className={`group flex min-h-10 items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                isActive
                  ? 'bg-slate-100 text-slate-950 dark:bg-slate-800 dark:text-slate-50'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive
                      ? 'text-blue-600 dark:text-blue-400'
                      : 'text-slate-400 group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300'
                  }`}
                />
                <span>{item.label}</span>
              </span>
              {countLabel && (
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  {countLabel}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Quiet Workspace Summary Footer */}
      <div className="hidden border-t border-slate-200 px-5 py-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400 lg:block">
        <div className="flex items-center justify-between">
          <span>Target</span>
          <span className="max-w-[130px] truncate font-medium text-slate-700 dark:text-slate-300">
            {destinationLabel}
          </span>
        </div>
        <div className="mt-2 flex items-center justify-between">
          <span>Engine</span>
          <span className="font-mono capitalize text-slate-700 dark:text-slate-300">
            {engineState}
          </span>
        </div>
        <div className="mt-2 flex items-center justify-between">
          <span>Verified</span>
          <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
            {verifiedCount} / {queueCount}
          </span>
        </div>
        <div className="mt-3 border-t border-slate-100 pt-3 text-[11px] text-slate-400 dark:border-slate-800 dark:text-slate-500">
          Space: Pause or resume · Del: Remove selected
        </div>
      </div>
    </aside>
  );
}
