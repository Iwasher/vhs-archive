import React, { useEffect, useRef } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import gsap from 'gsap';
import * as THREE from 'three';
import type { VhsEntry } from '../../types/vhs';
import { setRendererAnisotropy } from '../../utils/textureCache';
import { StudioLighting } from './StudioLighting';
import { VhsCaseModel } from './VhsCaseModel';

export type CameraPreset = 'front' | 'back' | 'spine' | 'cassette' | 'pair';

interface InspectionStageProps {
  entry: VhsEntry;
  wearLevel: number;
  isOpen: boolean;
  isTapeOut: boolean;
  isPlaying: boolean;
  preset: CameraPreset;
  presetTrigger: number;
}

const PRESET_VIEWS: Record<
  CameraPreset,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  front: { pos: [0.55, 0.14, 3.85], target: [0, 0, 0] },
  back: { pos: [-0.35, 0.12, -3.55], target: [0, 0, 0] },
  spine: { pos: [-2.65, 0.08, 0.65], target: [-0.35, 0, 0] },
  cassette: { pos: [0.95, 0.05, 2.38], target: [0.64, 0, 0.24] },
  pair: { pos: [0.22, 0.26, 4.75], target: [0.08, 0, 0] },
};

const StageContents: React.FC<InspectionStageProps> = ({
  entry,
  wearLevel,
  isOpen,
  isTapeOut,
  isPlaying,
  preset,
  presetTrigger,
}) => {
  const { camera, gl } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const activeTween = useRef<gsap.core.Tween | null>(null);
  const targetTween = useRef<gsap.core.Tween | null>(null);

  useEffect(() => {
    setRendererAnisotropy(gl);
  }, [gl]);

  // Smooth GSAP camera glide on preset trigger
  useEffect(() => {
    const view = PRESET_VIEWS[preset];
    // Adjust camera slightly wider when rigid box lid lifts upward
    let pos: [number, number, number] = [...view.pos];
    let target: [number, number, number] = [...view.target];

    if (preset === 'front' && isOpen && entry.caseStyle === 'rigid_box' && !isTapeOut) {
      pos = [0.68, 0.85, 5.45];
      target = [0, 0.72, 0];
    } else if (preset === 'front' && isOpen && entry.caseStyle === 'clamshell' && !isTapeOut) {
      pos = [0.15, 0.16, 4.55];
      target = [-0.42, 0, 0];
    } else if (preset === 'cassette' && !isTapeOut) {
      pos = [0.45, 0.04, 2.55];
      target = [0.15, 0, 0.12];
    }

    activeTween.current?.kill();
    targetTween.current?.kill();

    activeTween.current = gsap.to(camera.position, {
      x: pos[0],
      y: pos[1],
      z: pos[2],
      duration: 0.85,
      ease: 'power3.inOut',
    });

    if (controlsRef.current) {
      targetTween.current = gsap.to(controlsRef.current.target, {
        x: target[0],
        y: target[1],
        z: target[2],
        duration: 0.85,
        ease: 'power3.inOut',
        onUpdate: () => controlsRef.current?.update(),
      });
    }

    return () => {
      activeTween.current?.kill();
      targetTween.current?.kill();
    };
  }, [preset, presetTrigger, isOpen, isTapeOut, entry.caseStyle, camera]);

  // Stop camera tween immediately if user starts dragging or scrolling
  const cancelCameraTween = () => {
    activeTween.current?.kill();
    targetTween.current?.kill();
  };

  return (
    <>
      <StudioLighting mode="inspect" />

      <group position={[0, 0, 0]}>
        <VhsCaseModel
          entry={entry}
          wearLevel={wearLevel}
          openProgress={isOpen ? 1 : 0}
          tapeExtract={isTapeOut ? 1 : 0}
          isPlaying={isPlaying}
          spinReels={isPlaying || isTapeOut}
          useGsap={true}
        />
      </group>

      <OrbitControls
        ref={controlsRef}
        enableDamping
        dampingFactor={0.07}
        enablePan={false}
        minDistance={1.2}
        maxDistance={8.5}
        rotateSpeed={0.85}
        zoomSpeed={0.95}
        onStart={cancelCameraTween}
      />
    </>
  );
};

export const InspectionStage: React.FC<InspectionStageProps> = (props) => {
  return (
    <div className="relative w-full h-full">
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [0.55, 0.14, 3.85], fov: 36, near: 0.08, far: 45 }}
        gl={{
          antialias: true,
          alpha: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.12,
        }}
      >
        <StageContents {...props} />
      </Canvas>
    </div>
  );
};
