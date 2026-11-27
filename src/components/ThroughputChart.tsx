import {ThroughputSample} from '../types/transfer';
import {formatSpeed} from '../utils/hash';

interface ThroughputChartProps {
  samples: ThroughputSample[];
  currentSpeedBps: number;
  peakSpeedBps: number;
}

export function ThroughputChart({
  samples,
  currentSpeedBps,
  peakSpeedBps,
}: ThroughputChartProps) {
  const width = 440;
  const height = 84;
  const paddingTop = 8;
  const paddingBottom = 6;
  const chartHeight = height - paddingTop - paddingBottom;

  const maxSpeed = Math.max(
    1024 * 1024, // 1 MB/s minimum scale
    peakSpeedBps * 1.15,
    ...samples.map((s) => s.speedBps)
  );

  const count = Math.max(samples.length, 2);
  const points =
    samples.length >= 2
      ? samples.map((sample, index) => {
          const x = (index / (count - 1)) * width;
          const y = paddingTop + chartHeight - (sample.speedBps / maxSpeed) * chartHeight;
          return {x, y};
        })
      : [
          {x: 0, y: paddingTop + chartHeight},
          {x: width, y: paddingTop + chartHeight},
        ];

  const linePath = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');

  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${height} L ${points[0].x.toFixed(1)} ${height} Z`;

  return (
    <div className="flex flex-col">
      <div className="mb-1.5 flex items-baseline justify-between text-xs text-slate-500 dark:text-slate-400">
        <span>Throughput Stream</span>
        <div className="flex items-center gap-3 font-mono tabular-nums">
          <span>Now {formatSpeed(currentSpeedBps)}</span>
          <span aria-hidden="true">·</span>
          <span>Peak {formatSpeed(peakSpeedBps)}</span>
        </div>
      </div>
      <div className="relative h-[84px] w-full overflow-hidden rounded-md border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          className="h-full w-full"
          role="img"
          aria-label="Live file transfer throughput chart"
        >
          <defs>
            <linearGradient id="opencopySpeedFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2563EB" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#2563EB" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Subtle horizontal guide lines */}
          <line
            x1="0"
            y1={paddingTop + chartHeight * 0.25}
            x2={width}
            y2={paddingTop + chartHeight * 0.25}
            stroke="currentColor"
            className="text-slate-200 dark:text-slate-800"
            strokeDasharray="3 3"
            strokeWidth="1"
          />
          <line
            x1="0"
            y1={paddingTop + chartHeight * 0.6}
            x2={width}
            y2={paddingTop + chartHeight * 0.6}
            stroke="currentColor"
            className="text-slate-200 dark:text-slate-800"
            strokeDasharray="3 3"
            strokeWidth="1"
          />

          <path d={areaPath} fill="url(#opencopySpeedFill)" />
          <path
            d={linePath}
            fill="none"
            stroke="#2563EB"
            strokeWidth="1.75"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </svg>
      </div>
    </div>
  );
}
