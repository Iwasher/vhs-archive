import React from 'react';
import { Environment, Lightformer } from '@react-three/drei';

export type LightingSceneMode = 'shelf' | 'focus' | 'vcr';

interface StudioLightingProps {
  mode: LightingSceneMode;
  vcrPlaying?: boolean;
}

/**
 * Controlled OLED-black studio lighting rig with baked PMREM Environment:
 * - Pure #000000 background stays untouched while subtle ~0.45-intensity softbox PMREM
 *   environment reflections pick out brushed aluminum, beveled edges, and acrylic glass!
 * - Tight, restrained red VFD/LED point lights with zero foggy faceplate wash.
 */
export const StudioLighting: React.FC<StudioLightingProps> = ({
  mode,
  vcrPlaying = false,
}) => {
  const isVcr = mode === 'vcr';
  const isFocus = mode === 'focus';

  return (
    <>
      <ambientLight intensity={isFocus ? 0.34 : isVcr ? 0.32 : 0.28} color="#f0e8dc" />

      {/* Crisp overhead studio softbox key */}
      <directionalLight
        position={isFocus ? [2.2, 4.4, 4.2] : isVcr ? [1.2, 3.8, 3.8] : [0.8, 4.4, 4.2]}
        intensity={isFocus ? 1.95 : isVcr ? 1.65 : 1.85}
        color="#fff0dc"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-near={0.5}
        shadow-camera-far={16}
        shadow-camera-left={-6.5}
        shadow-camera-right={6.5}
        shadow-camera-top={4.5}
        shadow-camera-bottom={-4.5}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
        shadow-radius={3}
      />

      {/* Cool-neutral left rim separating dark gunmetal/ABS silhouettes from pure #000000 */}
      <directionalLight
        position={[-5.2, 3.0, -1.6]}
        intensity={isFocus ? 1.45 : isVcr ? 1.35 : 1.25}
        color="#d8e5fb"
      />

      {/* Warm grazing edge kicker from upper-right */}
      <directionalLight
        position={[4.8, 1.6, 1.0]}
        intensity={isFocus ? 1.3 : 1.05}
        color="#ffe1bd"
      />

      {/* Gentle under-fill catching back-shell chevron ribs, screw wells & VCR bottom markings */}
      <directionalLight position={[0, -2.6, 4.4]} intensity={0.62} color="#f2e6d6" />

      {/* Mode-specific tight accent lights */}
      {mode === 'shelf' && (
        <pointLight
          position={[0, 1.6, -0.45]}
          intensity={10.5}
          distance={7.5}
          decay={2}
          color="#ffcf96"
        />
      )}

      {mode === 'focus' && (
        <>
          <pointLight
            position={[-0.2, 0.5, 2.8]}
            intensity={3.4}
            distance={6.0}
            decay={2}
            color="#fff0dc"
          />
          <pointLight
            position={[0.4, -0.3, -2.8]}
            intensity={3.8}
            distance={6.0}
            decay={2}
            color="#e4ecfa"
          />
        </>
      )}

      {mode === 'vcr' && (
        <>
          {/* Soft front key highlighting brushed anodized aluminum & raised button bevels */}
          <pointLight
            position={[-0.4, 1.4, 2.2]}
            intensity={5.4}
            distance={7.2}
            decay={2}
            color="#ffead2"
          />
          {/* Subtle top/rear rim separating chamfered top housing from #000000 */}
          <pointLight
            position={[0.6, 1.3, -1.2]}
            intensity={4.2}
            distance={6.8}
            decay={2}
            color="#dce6f8"
          />
          {/* Tight restrained red VFD spill (zero foggy halo!) */}
          <pointLight
            position={[1.44, -0.57, 0.94]}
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

      {/* Controlled low-intensity studio softbox PMREM Environment (~0.45) so dark metals & acrylic catch crisp highlights */}
      <Environment resolution={256} frames={1} environmentIntensity={0.46}>
        {/* Overhead softbox */}
        <Lightformer
          form="rect"
          intensity={3.6}
          color="#fff4e6"
          scale={[12, 2.0, 1]}
          position={[0, 5.2, 3.0]}
          rotation={[-Math.PI / 2.4, 0, 0]}
        />
        {/* Warm right specular strip */}
        <Lightformer
          form="rect"
          intensity={2.8}
          color="#ffe0ba"
          scale={[1.8, 9, 1]}
          position={[6.2, 1.1, 2.8]}
          rotation={[0, -Math.PI / 2.25, 0.14]}
        />
        {/* Cool left rim strip */}
        <Lightformer
          form="rect"
          intensity={2.6}
          color="#d2e2ff"
          scale={[1.8, 9, 1]}
          position={[-6.2, 1.1, -1.6]}
          rotation={[0, Math.PI / 2.1, -0.1]}
        />
        {/* Crisp front highlight bar (catches cassette acrylic windows & VCR smoked VFD glass!) */}
        <Lightformer
          form="rect"
          intensity={2.4}
          color="#ffffff"
          scale={[7, 0.85, 1]}
          position={[1.0, 2.2, 6.2]}
          rotation={[0, Math.PI, 0]}
        />
        {/* Soft lower bounce catching bevels & bottom trim */}
        <Lightformer
          form="rect"
          intensity={1.1}
          color="#d8d4ce"
          scale={[14, 3.0, 1]}
          position={[0, -4.4, 2.2]}
          rotation={[Math.PI / 2.1, 0, 0]}
        />
      </Environment>
    </>
  );
};
