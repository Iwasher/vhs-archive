import React from 'react';

interface CrtOverlayProps {
  enabled: boolean;
  onToggle: () => void;
}

/**
 * Lightweight full-viewport retro CRT visual overlay + persistent corner toggle switch.
 * All visual layers are strictly pointer-events: none and GPU-composited for smooth 60fps.
 */
export const CrtOverlay: React.FC<CrtOverlayProps> = ({ enabled, onToggle }) => {
  return (
    <>
      {/* Subtle always-on warm-dark atmospheric vignette matching reference depth (pointer-events: none) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[15]"
        style={{
          background:
            'radial-gradient(ellipse 84% 80% at 50% 48%, rgba(0,0,0,0) 46%, rgba(8,4,2,0.52) 84%, rgba(3,2,1,0.86) 100%)',
        }}
      />

      {/* Full-viewport CRT visual layers (pointer-events: none) */}
      <div
        aria-hidden="true"
        className={[
          'pointer-events-none fixed inset-0 z-[70] overflow-hidden transition-opacity duration-300',
          enabled ? 'opacity-100' : 'opacity-0',
        ].join(' ')}
      >
        {/* Horizontal scanlines */}
        <div className="crt-scanlines pointer-events-none absolute inset-0" />
        {/* Faint RGB phosphor grille / subtle chromatic texture */}
        <div className="crt-rgb-grille pointer-events-none absolute inset-0" />
        {/* Gentle curved tube vignette & soft phosphor edge glow */}
        <div className="crt-vignette pointer-events-none absolute inset-0" />
        {/* Very faint animated analog static grain */}
        <div className="crt-noise pointer-events-none absolute -inset-[10%]" />
      </div>

      {/* Unobtrusive retro hardware-style CRT On/Off toggle switch */}
      <button
        id="btn-toggle-crt"
        type="button"
        onClick={onToggle}
        aria-pressed={enabled}
        title={enabled ? 'Disable retro CRT overlay' : 'Enable retro CRT overlay'}
        className={[
          'fixed right-6 top-[60px] z-[80] flex items-center gap-2 border px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.18em] backdrop-blur-sm transition-all duration-200 sm:right-8',
          enabled
            ? 'border-[#ff4438]/55 bg-black/80 text-white shadow-[0_0_12px_rgba(255,68,56,0.2)]'
            : 'border-white/18 bg-black/70 text-white/45 hover:border-white/45 hover:text-white/80',
        ].join(' ')}
      >
        <span
          className={[
            'h-1.5 w-1.5 rounded-full transition-all',
            enabled
              ? 'bg-[#ff3b30] shadow-[0_0_6px_rgba(255,59,48,0.95)]'
              : 'bg-white/25',
          ].join(' ')}
        />
        <span>CRT {enabled ? 'ON' : 'OFF'}</span>
      </button>
    </>
  );
};
