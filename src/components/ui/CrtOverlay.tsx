import React from 'react';

interface CrtOverlayProps {
  enabled: boolean;
  onToggle: () => void;
}

/**
 * Unobtrusive corner CRT ON/OFF toggle switch.
 * Visual CRT scanlines, phosphor aperture glow, and chromatic aberration
 * now run directly inside the merged GPU GLSL EffectComposer pass.
 */
export const CrtOverlay: React.FC<CrtOverlayProps> = ({ enabled, onToggle }) => {
  return (
    <button
      id="btn-toggle-crt"
      type="button"
      onClick={onToggle}
      aria-pressed={enabled}
      title={enabled ? 'Disable retro CRT shader' : 'Enable retro CRT shader'}
      className={[
        'fixed right-6 top-[60px] z-[80] flex items-center gap-2 border px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.18em] backdrop-blur-sm transition-all duration-200 sm:right-8',
        enabled
          ? 'border-[#ff6a45]/60 bg-black/80 text-white shadow-[0_0_14px_rgba(255,95,56,0.28)]'
          : 'border-white/18 bg-black/70 text-white/45 hover:border-white/45 hover:text-white/80',
      ].join(' ')}
    >
      <span
        className={[
          'h-1.5 w-1.5 rounded-full transition-all',
          enabled
            ? 'bg-[#ff4a2e] shadow-[0_0_7px_rgba(255,74,46,0.95)]'
            : 'bg-white/25',
        ].join(' ')}
      />
      <span>CRT {enabled ? 'ON' : 'OFF'}</span>
    </button>
  );
};
