import {
  MARKER_TIME_COLORS,
  NIGHT_MARKER_COLOR,
  UNKNOWN_MARKER_COLOR,
} from '../photos/_photoMarkerColors';

export function CaptureTimeLegend() {
  return (
    <div
      className="fixed bottom-36 left-20 z-10 w-64 rounded-xl border border-white/20 bg-slate-950/95 p-3 text-xs text-white shadow-xl sm:bottom-20"
      role="group"
      aria-label="Photo marker capture time legend"
    >
      <p className="mb-2 font-medium">Time between sunrise and sunset</p>
      <div
        className="h-2 rounded-full"
        style={{
          backgroundImage: `linear-gradient(to right, ${MARKER_TIME_COLORS.join(', ')})`,
        }}
        aria-hidden="true"
      />
      <div className="mt-1 flex justify-between text-slate-200">
        <span>Sunrise</span>
        <span>Midpoint</span>
        <span>Sunset</span>
      </div>
      <div className="mt-2 flex gap-4 text-slate-200">
        <span className="flex items-center gap-1">
          <span
            className="h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: NIGHT_MARKER_COLOR }}
          />
          Outside range
        </span>
        <span className="flex items-center gap-1">
          <span
            className="h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: UNKNOWN_MARKER_COLOR }}
          />
          Unavailable
        </span>
      </div>
    </div>
  );
}
