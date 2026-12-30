import React from 'react';
import { ContactShadows, Environment, Lightformer } from '@react-three/drei';

interface StudioLightingProps {
  mode: 'wave' | 'shelf' | 'focus' | 'vcr';
  dimAmbient?: boolean;
}

/**
 * Warm directional tungsten lighting rig matching all 4 target images:
 * - Warm tungsten lamp grazing down across the dark walnut wood alcove & VHS edges
 * - Subtle cool-neutral fill/rim separation along plastic bevels & brushed metal
 * - Baked 256px PMREM Lightformer strips + localized red LED spill in VCR mode
 */
export const StudioLighting: React.FC<StudioLightingProps> = ({
  mode,
  dimAmbient = false,
}) => {
  const isVcr = mode === 'vcr';
  const isFocus = mode === 'focus';
  const ambient = isFocus ? 0.24 : isVcr ? 0.26 : dimAmbient ? 0.22 : 0.3;

  return (
    <>
      <ambientLight intensity={ambient} color="#ffe9cc" />

      {/* Warm overhead tungsten gallery lamp key light */}
      <directionalLight
        position={[2.4, 5.2, 4.8]}
        intensity={isFocus ? 2.1 : isVcr ? 1.75 : 2.0}
        color="#ffdfb3"
      />

      {/* Grazing warm tungsten shelf wall pool behind tapes & VCR */}
      <pointLight
        position={[0, 1.55, isVcr ? -0.9 : isFocus ? -0.35 : -0.95]}
        intensity={isFocus ? 4.2 : isVcr ? 8.5 : 14.0}
        distance={8.5}
        decay={2}
        color="#ffb86c"
      />

      {/* Subtle warm lower bounce grazing bottom shelf plank & worn slipcase edges */}
      <pointLight
        position={[-1.2, -0.75, 2.2]}
        intensity={isVcr ? 2.2 : 1.6}
        distance={6.5}
        decay={2}
        color="#ffd2a1"
      />

      {/* Soft cool-white rim light separating plastic bevels & matte edges from deep shadows */}
      <directionalLight
        position={[-4.6, 2.8, -2.8]}
        intensity={isFocus ? 1.45 : 1.1}
        color="#d8e4ff"
      />

      {/* Localized warm-red VFD phosphor light spill onto Sharp VC-779E faceplate */}
      {isVcr && (
        <pointLight
          position={[1.38, -0.52, 1.25]}
          intensity={3.6}
          distance={2.1}
          decay={2}
          color="#ff4530"
        />
      )}

      {/* Baked 1-frame warm tungsten studio PMREM environment */}
      <Environment resolution={256} frames={1} environmentIntensity={isFocus ? 0.95 : 1.05}>
        <Lightformer
          form="rect"
          intensity={3.8}
          color="#ffe6c2"
          scale={[12, 1.6, 1]}
          position={[0, 5.2, 3.2]}
          rotation={[-Math.PI / 2.6, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={2.9}
          color="#ffd5a6"
          scale={[1.8, 9, 1]}
          position={[5.8, 0.9, 2.8]}
          rotation={[0, -Math.PI / 2.25, 0.16]}
        />
        <Lightformer
          form="rect"
          intensity={2.1}
          color="#c8dbff"
          scale={[1.6, 9, 1]}
          position={[-5.8, 1.1, -1.6]}
          rotation={[0, Math.PI / 2.1, -0.1]}
        />
        <Lightformer
          form="rect"
          intensity={1.3}
          color="#b88456"
          scale={[14, 2.5, 1]}
          position={[0, -4.2, 2.4]}
          rotation={[Math.PI / 2.2, 0, 0]}
        />
      </Environment>

      {/* Static grounded ContactShadows under Shelf tapes & Sharp VC-779E */}
      {mode === 'shelf' && (
        <ContactShadows
          position={[0, -0.94, 0]}
          opacity={0.72}
          scale={12}
          blur={1.9}
          far={2.8}
          color="#080402"
          frames={1}
        />
      )}
      {isVcr && (
        <ContactShadows
          position={[0, -1.21, 0.25]}
          opacity={0.78}
          scale={8}
          blur={1.8}
          far={2.0}
          color="#050302"
          frames={1}
        />
      )}
    </>
  );
};
