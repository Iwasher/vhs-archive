import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { ContactShadows, Environment, Lightformer } from '@react-three/drei';
import * as THREE from 'three';
import type { AlcoveSceneMode } from './WalnutAlcove';

interface StudioLightingProps {
  mode: AlcoveSceneMode;
  vcrPlaying?: boolean;
}

/**
 * Tiny floating warm dust motes catching tungsten shelf light (zero addons, single draw call).
 */
const DustParticles: React.FC<{ count?: number }> = ({ count = 88 }) => {
  const pointsRef = useRef<THREE.Points>(null);

  const geometry = useMemo(() => {
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      // Deterministic lightweight distribution across upper-right & mid shelf volume
      const s1 = Math.sin(i * 12.9898) * 43758.5453;
      const s2 = Math.sin(i * 78.233) * 43758.5453;
      const s3 = Math.sin(i * 39.425) * 43758.5453;
      const rx = s1 - Math.floor(s1);
      const ry = s2 - Math.floor(s2);
      const rz = s3 - Math.floor(s3);
      positions[i * 3] = (rx - 0.35) * 8.2;
      positions[i * 3 + 1] = (ry - 0.38) * 3.8;
      positions[i * 3 + 2] = -2.2 + rz * 3.6;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return geo;
  }, [count]);

  useFrame(({ clock }) => {
    if (!pointsRef.current) return;
    const t = clock.getElapsedTime();
    pointsRef.current.position.y = Math.sin(t * 0.24) * 0.08;
    pointsRef.current.position.x = Math.cos(t * 0.16) * 0.06;
  });

  return (
    <points ref={pointsRef} geometry={geometry}>
      <pointsMaterial
        color="#ffe2b5"
        size={0.022}
        transparent
        opacity={0.28}
        depthWrite={false}
        sizeAttenuation
      />
    </points>
  );
};

/**
 * Photorealistic warm tungsten retro lighting rig with ZERO post-processing addons:
 * - Warm directional tungsten key casting soft PCF shadows onto walnut wood
 * - Grazing amber shelf/alcove point lights matching all 4 visual target images
 * - Subtle cool-neutral edge rim light separating dark molded plastic & spines from deep shadows
 * - Localized red VFD pointLight spill onto the Sharp VC-779E faceplate & champagne-gold trim
 * - 1-frame baked PMREM Lightformer strips for realistic clearcoat/acrylic reflections
 */
export const StudioLighting: React.FC<StudioLightingProps> = ({
  mode,
  vcrPlaying = false,
}) => {
  const isVcr = mode === 'vcr';
  const isFocus = mode === 'focus';
  const isShelf = mode === 'shelf';

  const envIntensity = isVcr ? 0.92 : isFocus ? 1.02 : isShelf ? 0.88 : 0.96;

  return (
    <>
      <ambientLight intensity={isFocus ? 0.24 : 0.2} color="#e8ceb0" />

      {/* Warm tungsten overhead lamp key light with crisp soft shadows */}
      <directionalLight
        position={isShelf ? [0.6, 4.4, 3.8] : isVcr ? [1.2, 3.8, 3.6] : [2.8, 4.8, 4.4]}
        intensity={isFocus ? 2.15 : isShelf ? 2.05 : 1.95}
        color="#ffdfb3"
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

      {/* Cool-neutral left edge rim light giving dark cardboard & plastic clean separation */}
      <directionalLight
        position={[-5.2, 2.8, -1.8]}
        intensity={isFocus ? 1.45 : 1.25}
        color="#d4e1f7"
      />

      {/* Warm grazing rim kicker from upper-right */}
      <directionalLight
        position={[4.8, 1.4, 0.8]}
        intensity={isFocus ? 1.25 : 0.95}
        color="#ffd29a"
      />

      {/* Low soft warm bounce illuminating worn bottom scuffs & molded front bevels */}
      <directionalLight position={[0, -2.4, 4.2]} intensity={0.48} color="#f5cfa0" />

      {/* Mode-specific tungsten alcove / bookshelf wash pools */}
      {mode === 'wave' && (
        <>
          <pointLight
            position={[-0.8, -0.35, -2.85]}
            intensity={6.4}
            distance={11.5}
            decay={2}
            color="#ffb56b"
          />
          <pointLight
            position={[2.2, 1.35, -1.25]}
            intensity={6.2}
            distance={10.5}
            decay={2}
            color="#ffd199"
          />
          <DustParticles count={92} />
        </>
      )}

      {mode === 'shelf' && (
        <>
          <pointLight
            position={[0, 1.62, -0.55]}
            intensity={12.5}
            distance={7.8}
            decay={2}
            color="#ffbb70"
          />
          <ContactShadows
            position={[0, -0.892, -0.35]}
            opacity={0.72}
            scale={10}
            blur={1.8}
            far={1.8}
            frames={1}
            color="#100804"
          />
        </>
      )}

      {mode === 'focus' && (
        <>
          {/* Soft warm tungsten glow illuminating the right-hand walnut bookcase prop */}
          <pointLight
            position={[3.05, 0.95, -0.85]}
            intensity={6.5}
            distance={6.2}
            decay={2}
            color="#ffbe76"
          />
          <pointLight
            position={[-0.2, 0.5, 2.6]}
            intensity={3.6}
            distance={6.0}
            decay={2}
            color="#ffe0be"
          />
        </>
      )}

      {mode === 'vcr' && (
        <>
          {/* Soft warm lamp illuminating VCR top vents & walnut console front bevel */}
          <pointLight
            position={[-0.4, 1.38, 1.65]}
            intensity={8.4}
            distance={7.5}
            decay={2}
            color="#ffd4a3"
          />
          {/* Rear bookshelf ambient glow pool behind Sharp VC-779E */}
          <pointLight
            position={[0.6, 1.15, -1.0]}
            intensity={8.2}
            distance={7.2}
            decay={2}
            color="#ffba72"
          />
          {/* Localized warm-red VFD spill onto brushed dark metal & champagne-gold trim! */}
          <pointLight
            position={[1.42, -0.54, 1.05]}
            intensity={vcrPlaying ? 3.2 : 1.75}
            distance={2.3}
            decay={2}
            color="#ff3d2b"
          />
          {/* Tiny warm-red OPERATE LED glow spill on lower-left pod */}
          <pointLight
            position={[-1.82, -0.84, 0.98]}
            intensity={0.45}
            distance={0.9}
            decay={2}
            color="#ff3526"
          />
          <ContactShadows
            position={[0, -1.284, 0.25]}
            opacity={0.78}
            scale={6.4}
            blur={1.7}
            far={1.5}
            frames={1}
            color="#0b0502"
          />
          <DustParticles count={54} />
        </>
      )}

      {/* Baked 1-frame warm PMREM studio reflections for glossy clearcoat, acrylic & brushed metal */}
      <Environment resolution={256} frames={1} environmentIntensity={envIntensity}>
        {/* Warm overhead tungsten strip */}
        <Lightformer
          form="rect"
          intensity={3.4}
          color="#ffe2bd"
          scale={[12, 1.6, 1]}
          position={[0, 5.2, 3.0]}
          rotation={[-Math.PI / 2.6, 0, 0]}
        />
        {/* Warm amber diagonal right specular panel */}
        <Lightformer
          form="rect"
          intensity={2.9}
          color="#ffc98a"
          scale={[1.8, 9, 1]}
          position={[6.2, 1.0, 2.8]}
          rotation={[0, -Math.PI / 2.25, 0.16]}
        />
        {/* Neutral-cool left rim strip */}
        <Lightformer
          form="rect"
          intensity={2.3}
          color="#cedfff"
          scale={[1.6, 9, 1]}
          position={[-6.2, 1.1, -1.6]}
          rotation={[0, Math.PI / 2.1, -0.1]}
        />
        {/* Crisp front specular bar (catches glossy cassette windows & VCR smoked door!) */}
        <Lightformer
          form="rect"
          intensity={2.1}
          color="#fff1dd"
          scale={[6.5, 0.75, 1]}
          position={[1.2, 2.3, 6.4]}
          rotation={[0, Math.PI, 0]}
        />
        {/* Warm walnut floor bounce */}
        <Lightformer
          form="rect"
          intensity={0.95}
          color="#6e4a2e"
          scale={[14, 3.2, 1]}
          position={[0, -4.4, 2.0]}
          rotation={[Math.PI / 2.1, 0, 0]}
        />
      </Environment>
    </>
  );
};
