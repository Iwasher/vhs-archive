import React from 'react';
import { Environment, Lightformer } from '@react-three/drei';

interface StudioLightingProps {
  focused: boolean;
  dimAmbient?: boolean;
}

/**
 * Lightweight OLED-black studio lighting rig engineered for crisp reflections on every VHS box:
 * - Zero heavy post-processing (no SSAO, no multi-pass bloom, no real-time raytracing)
 * - 1-frame baked PMREM Lightformer strips producing glossy moving highlights as boxes rotate/slide
 */
export const StudioLighting: React.FC<StudioLightingProps> = ({ focused, dimAmbient = false }) => {
  const ambientLevel = focused ? 0.36 : dimAmbient ? 0.22 : 0.44;
  const envLevel = focused ? 1.05 : dimAmbient ? 0.72 : 1.15;

  return (
    <>
      <ambientLight intensity={ambientLevel} color="#f5f1e8" />

      {/* Overhead studio softbox key */}
      <directionalLight
        position={[3.6, 5.6, 5.8]}
        intensity={focused ? 1.95 : 1.85}
        color="#fff8ee"
      />

      {/* Strong cool left rim light separating case edges from #000000 */}
      <directionalLight
        position={[-4.8, 3.4, -3.2]}
        intensity={focused ? 1.75 : 1.65}
        color="#dce9ff"
      />

      {/* Crisp right edge specular kicker */}
      <directionalLight
        position={[5.2, 1.2, -2.4]}
        intensity={focused ? 1.15 : 1.4}
        color="#f6e7d4"
      />

      {/* Subtle warm under-fill catching worn bottom scuffs & VCR front bevels */}
      <directionalLight
        position={[0, -3.0, 4.2]}
        intensity={0.62}
        color="#efe4d4"
      />

      {/* Baked 1-frame PMREM reflection strips for sharp clearcoat highlights on every case */}
      <Environment resolution={256} frames={1} environmentIntensity={envLevel}>
        {/* Primary overhead strip */}
        <Lightformer
          form="rect"
          intensity={3.6}
          color="#ffffff"
          scale={[12, 1.4, 1]}
          position={[0, 5.2, 3.2]}
          rotation={[-Math.PI / 2.6, 0, 0]}
        />
        {/* Diagonal right specular strip (glints across angled wave cases!) */}
        <Lightformer
          form="rect"
          intensity={3.2}
          color="#fff4e4"
          scale={[1.4, 10, 1]}
          position={[6.0, 0.8, 3.0]}
          rotation={[0, -Math.PI / 2.25, 0.18]}
        />
        {/* Cool left studio strip */}
        <Lightformer
          form="rect"
          intensity={2.8}
          color="#c8ddff"
          scale={[1.5, 10, 1]}
          position={[-6.0, 1.1, -1.6]}
          rotation={[0, Math.PI / 2.1, -0.12]}
        />
        {/* Tight front rim bar */}
        <Lightformer
          form="rect"
          intensity={2.1}
          color="#f4f2ec"
          scale={[6, 0.7, 1]}
          position={[1.5, 2.2, 6.5]}
          rotation={[0, Math.PI, 0]}
        />
        {/* Subtle low reflection bounce */}
        <Lightformer
          form="rect"
          intensity={0.85}
          color="#ded8cd"
          scale={[14, 2.4, 1]}
          position={[0, -4.5, 2.5]}
          rotation={[Math.PI / 2.2, 0, 0]}
        />
      </Environment>
    </>
  );
};
