import React from 'react';
import { Environment, Lightformer } from '@react-three/drei';

export type LightingSceneMode = 'shelf' | 'focus' | 'vcr';

interface StudioLightingProps {
  mode: LightingSceneMode;
  vcrPlaying?: boolean;
}

/**
 * Calibrated 3-point PBR studio lighting rig preserving pure OLED black (#000000) in empty space:
 * 1. Soft warm key DirectionalLight (2048x2048 PCFSoftShadowMap) from upper-front-left
 * 2. Subtle cool rim DirectionalLight from behind/right catching cardboard edges, spines & reels
 * 3. Low-intensity HemisphereLight + gentle ambient fill so shadow sides keep detail without washing blacks
 * + Controlled 0.42 PMREM softbox Environment for crisp metal & acrylic reflections.
 */
export const StudioLighting: React.FC<StudioLightingProps> = ({
  mode,
  vcrPlaying = false,
}) => {
  const isVcr = mode === 'vcr';
  const isFocus = mode === 'focus';

  return (
    <>
      {/* Low-intensity hemisphere & ambient fill preserving pure #000000 void */}
      <hemisphereLight args={['#d4e0f0', '#1f1712', isFocus ? 0.34 : 0.28]} />
      <ambientLight intensity={isFocus ? 0.16 : isVcr ? 0.18 : 0.14} color="#efe7dc" />

      {/* 1. Soft warm key DirectionalLight angled from upper-front-left with soft shadows */}
      <directionalLight
        position={isVcr ? [-2.8, 4.8, 4.4] : [-3.4, 5.2, 4.6]}
        intensity={isFocus ? 2.1 : isVcr ? 1.75 : 2.0}
        color="#ffe4c4"
        castShadow
        shadow-mapSize={isFocus || isVcr ? [1536, 1536] : [1024, 1024]}
        shadow-camera-near={0.5}
        shadow-camera-far={18}
        shadow-camera-left={-7}
        shadow-camera-right={7}
        shadow-camera-top={5}
        shadow-camera-bottom={-5}
        shadow-bias={-0.00035}
        shadow-normalBias={0.025}
        shadow-radius={3.0}
      />

      {/* 2. Subtle cool rim DirectionalLight from behind/side catching edges, spine creases & plastic reels */}
      <directionalLight
        position={[4.6, 2.8, -3.4]}
        intensity={isFocus ? 1.55 : isVcr ? 1.3 : 1.45}
        color="#c8ddff"
      />

      {/* Gentle back-left edge kicker separating dark molded shells from pure #000000 */}
      <directionalLight
        position={[-4.8, 1.8, -2.6]}
        intensity={isFocus ? 0.85 : 0.72}
        color="#dce6f8"
      />

      {/* Subtle warm under-fill retaining detail on cassette chevron ribs & VCR bottom silkscreen */}
      <directionalLight position={[0.4, -2.8, 4.2]} intensity={0.44} color="#efe2d2" />

      {/* Mode-specific restrained practical accents */}
      {mode === 'shelf' && (
        <pointLight
          position={[0, 1.6, -0.45]}
          intensity={9.2}
          distance={7.5}
          decay={2}
          color="#ffd09a"
        />
      )}

      {mode === 'focus' && (
        <>
          <pointLight
            position={[-0.6, 0.6, 2.8]}
            intensity={3.0}
            distance={6.0}
            decay={2}
            color="#fff0dc"
          />
          <pointLight
            position={[0.6, -0.2, -2.8]}
            intensity={3.4}
            distance={6.2}
            decay={2}
            color="#d8e6fc"
          />
        </>
      )}

      {mode === 'vcr' && (
        <>
          <pointLight
            position={[-0.4, 1.4, 2.2]}
            intensity={5.4}
            distance={7.2}
            decay={2}
            color="#ffead2"
          />
          <pointLight
            position={[0.6, 1.3, -1.2]}
            intensity={4.2}
            distance={6.8}
            decay={2}
            color="#dce6f8"
          />
          {/* Tight restrained red VFD spill (zero foggy halo!) */}
          <pointLight
            position={[1.48, -0.57, 0.94]}
            intensity={vcrPlaying ? 0.85 : 0.42}
            distance={1.25}
            decay={2}
            color="#ff4830"
          />
          {/* Tiny restrained OPERATE LED glint */}
          <pointLight
            position={[-1.82, -0.84, 0.92]}
            intensity={0.22}
            distance={0.6}
            decay={2}
            color="#ff422e"
          />
        </>
      )}

      {/* Controlled low-intensity studio softbox PMREM Environment so metals & acrylic catch crisp glare */}
      <Environment resolution={128} frames={1} environmentIntensity={0.44}>
        <Lightformer
          form="rect"
          intensity={3.6}
          color="#fff4e6"
          scale={[12, 2.0, 1]}
          position={[0, 5.2, 3.0]}
          rotation={[-Math.PI / 2.4, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={2.8}
          color="#ffe0ba"
          scale={[1.8, 9, 1]}
          position={[6.2, 1.1, 2.8]}
          rotation={[0, -Math.PI / 2.25, 0.14]}
        />
        <Lightformer
          form="rect"
          intensity={2.6}
          color="#d2e2ff"
          scale={[1.8, 9, 1]}
          position={[-6.2, 1.1, -1.6]}
          rotation={[0, Math.PI / 2.1, -0.1]}
        />
        <Lightformer
          form="rect"
          intensity={2.4}
          color="#ffffff"
          scale={[7, 0.85, 1]}
          position={[1.0, 2.2, 6.2]}
          rotation={[0, Math.PI, 0]}
        />
        <Lightformer
          form="rect"
          intensity={1.0}
          color="#d8d4ce"
          scale={[14, 3.0, 1]}
          position={[0, -4.4, 2.2]}
          rotation={[Math.PI / 2.1, 0, 0]}
        />
      </Environment>
    </>
  );
};
