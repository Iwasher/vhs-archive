import React from 'react';
import { Environment, Lightformer } from '@react-three/drei';

interface StudioLightingProps {
  focused: boolean;
}

/**
 * Lightweight OLED-black studio lighting rig:
 * - Zero post-processing passes, zero fog wash, pure #000000 void
 * - Low-cost procedural PMREM Lightformers for crisp specular edge reflections
 * - Subtle rim light separating matte cardboard and glossy clamshell edges from black
 */
export const StudioLighting: React.FC<StudioLightingProps> = ({ focused }) => {
  return (
    <>
      <ambientLight intensity={focused ? 0.34 : 0.42} color="#f5f1e8" />

      {/* Crisp overhead studio softbox key */}
      <directionalLight
        position={[3.8, 5.4, 5.6]}
        intensity={focused ? 1.85 : 1.75}
        color="#fff8ee"
      />

      {/* Strong cool specular rim light along case silhouettes so edges pop off #000000 */}
      <directionalLight
        position={[-4.8, 3.2, -3.6]}
        intensity={focused ? 1.65 : 1.5}
        color="#dce8ff"
      />

      {/* Right-edge rim kicker for angled wave carousel highlights */}
      <directionalLight
        position={[5.2, 0.8, -2.5]}
        intensity={focused ? 0.95 : 1.25}
        color="#f5e6d2"
      />

      {/* Subtle warm lower bounce so bottom scuffs & glossy bevels read clearly */}
      <directionalLight
        position={[0, -3.2, 3.8]}
        intensity={0.55}
        color="#efe4d4"
      />

      {/* Lightweight baked 1-frame procedural softbox environment */}
      <Environment resolution={128} frames={1} environmentIntensity={focused ? 0.82 : 0.92}>
        <Lightformer
          form="rect"
          intensity={3.0}
          color="#ffffff"
          scale={[10, 2.2, 1]}
          position={[0, 5.5, 3.5]}
          rotation={[-Math.PI / 2.6, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={2.6}
          color="#fff4e6"
          scale={[2.2, 9, 1]}
          position={[6.2, 0.8, 2.8]}
          rotation={[0, -Math.PI / 2.2, 0]}
        />
        <Lightformer
          form="rect"
          intensity={2.2}
          color="#c8ddff"
          scale={[2.2, 9, 1]}
          position={[-6.2, 1.2, -1.8]}
          rotation={[0, Math.PI / 2.1, 0]}
        />
        <Lightformer
          form="rect"
          intensity={0.9}
          color="#d8d2c6"
          scale={[12, 3, 1]}
          position={[0, -4.5, 2.5]}
          rotation={[Math.PI / 2.2, 0, 0]}
        />
      </Environment>
    </>
  );
};
