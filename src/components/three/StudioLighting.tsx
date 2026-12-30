import React from 'react';
import { ContactShadows, Environment, Lightformer } from '@react-three/drei';

interface StudioLightingProps {
  mode: 'shelf' | 'inspect';
}

export const StudioLighting: React.FC<StudioLightingProps> = ({ mode }) => {
  return (
    <>
      <ambientLight intensity={mode === 'inspect' ? 0.34 : 0.42} color="#f5f1e8" />

      {/* Primary overhead studio softbox key light */}
      <directionalLight
        position={[3.6, 5.2, 5.8]}
        intensity={mode === 'inspect' ? 1.55 : 1.35}
        color="#fff6ea"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.025}
      />

      {/* Cool rim light for crisp silhouette separation on matte dark backdrop */}
      <directionalLight
        position={[-4.5, 2.8, -4.2]}
        intensity={mode === 'inspect' ? 1.15 : 0.85}
        color="#cfe0ff"
      />

      {/* Warm lower fill to read fine print on spines & bottom labels */}
      <directionalLight
        position={[0.5, -2.5, 4.0]}
        intensity={0.42}
        color="#f7e6d2"
      />

      {/* Procedural studio softbox HDRI environment (zero external files needed) */}
      <Environment resolution={256} frames={1} environmentIntensity={mode === 'inspect' ? 0.72 : 0.52}>
        <Lightformer
          form="rect"
          intensity={2.2}
          color="#fff7ec"
          scale={[8, 4, 1]}
          position={[0, 5, 4]}
          rotation={[-Math.PI / 3, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={1.8}
          color="#ffffff"
          scale={[3, 8, 1]}
          position={[6, 1, 3]}
          rotation={[0, -Math.PI / 2.4, 0]}
        />
        <Lightformer
          form="rect"
          intensity={1.1}
          color="#b9d4ff"
          scale={[3, 7, 1]}
          position={[-6, 1.5, -2]}
          rotation={[0, Math.PI / 2.2, 0]}
        />
        <Lightformer
          form="ring"
          intensity={0.9}
          color="#f7ece0"
          scale={[5, 5, 1]}
          position={[0, -4, 1]}
          rotation={[-Math.PI / 2, 0, 0]}
        />
      </Environment>

      {/* Soft grounded studio shadow catcher */}
      <ContactShadows
        position={[0, mode === 'inspect' ? -1.16 : -1.14, 0]}
        opacity={mode === 'inspect' ? 0.52 : 0.44}
        scale={mode === 'inspect' ? 7.5 : 14}
        blur={2.4}
        far={4.2}
        color="#050505"
      />
    </>
  );
};
