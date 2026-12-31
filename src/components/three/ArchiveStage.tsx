import React, { useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import gsap from 'gsap';
import * as THREE from 'three';
import type { TextZoomZone, VhsEntry } from '../../types/vhs';
import { setRendererAnisotropy } from '../../utils/textureCache';
import { StudioLighting, type LightingSceneMode } from './StudioLighting';
import { VcrModel } from './VcrModel';
import { CASE_D, CASE_H, CASE_W, VhsCaseModel } from './VhsCaseModel';

export type VcrPhase = 'idle' | 'eject' | 'align' | 'insert' | 'playing';

export interface ArchiveStageProps {
  entries: VhsEntry[];
  activeIndex: number;
  wearLevel: number;
  /** 0 = parallax completely off / static camera, 1 = full damped perspective tilt/shift */
  parallaxIntensity: number;
  /** null = Browse Shelf mode, string = Focus Mode on that entry ID */
  focusedId: string | null;
  /** 0 = closed, 1 = top flap/lid open + peek, 2 = box exited completely & bare horizontal tape centered */
  focusStep: 0 | 1 | 2;
  /** Active text zoom zone (null = centered Focus view) */
  zoomZone: TextZoomZone | null;
  /** VCR insert-to-play choreography phase */
  vcrPhase: VcrPhase;
  /** Callback updating projected screen coords for floating leader-line callout */
  calloutAnchorRef: React.MutableRefObject<HTMLDivElement | null>;
  onActiveIndexChange: (index: number) => void;
  onEnterFocus: (entry: VhsEntry) => void;
  onCaseClick: () => void;
  onCassetteClick: () => void;
  onTextZoneClick: (zone: TextZoomZone) => void;
  onEmptyClick: () => void;
  onRightClickStepBack: () => void;
  onEjectVcr?: () => void;
}

// Shelf-only Browse camera
const DEFAULT_BROWSE_CAM: [number, number, number] = [0, 0.22, 5.15];
const DEFAULT_BROWSE_TARGET: [number, number, number] = [0, -0.04, 0];

// Strictly dead-centered Focus Mode framing (full top+bottom margin at 1280x720)
const FOCUS_CAM_CLOSED: [number, number, number] = [0.22, 0.10, 4.35];
const FOCUS_TARGET_CLOSED: [number, number, number] = [0, 0, 0];

// Camera frames the horizontal bare VHS cassette dead-center matching the reference photo
const FOCUS_CAM_BARE_TAPE: [number, number, number] = [0.12, 0.08, 3.05];
const FOCUS_TARGET_BARE_TAPE: [number, number, number] = [0, 0, 0];

// Sharp VC-779E playback stage showcase framing
const VCR_CAM: [number, number, number] = [0.16, 0.28, 5.55];
const VCR_TARGET: [number, number, number] = [0, -0.58, 0.18];

// Text zoom views updated for centered horizontal bare tape at [0,0,0]
const TEXT_ZONE_VIEWS: Record<
  TextZoomZone,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  frontTitle: { pos: [0.05, 0.72, 1.85], target: [0, 0.68, 0.12] },
  frontCredits: { pos: [0.05, -0.7, 1.82], target: [0, -0.68, 0.12] },
  backSynopsis: { pos: [0.0, 0.05, -2.05], target: [0, 0.02, -0.12] },
  backCredits: { pos: [0.0, -0.62, -1.92], target: [0, -0.62, -0.12] },
  spineText: { pos: [-2.18, 0.02, 0.22], target: [-0.52, 0.0, 0] },
  cassetteLabel: { pos: [0.0, 0.0, 1.5], target: [0, -0.02, 0.08] },
  cassetteEdge: { pos: [0.0, -1.25, 0.85], target: [0, -0.45, 0] },
};

interface RowItemProps {
  entry: VhsEntry;
  index: number;
  activeIndex: number;
  isHiddenAsHero: boolean;
  focusedId: string | null;
  scrollRef: React.MutableRefObject<number>;
  mouseRef: React.MutableRefObject<{ x: number; y: number }>;
  wearLevel: number;
  parallaxIntensity: number;
  onDirectSelect: (index: number, enterFocusIfActive: boolean) => void;
  onAnchorProject?: (worldPos: THREE.Vector3) => void;
}

const RowItem: React.FC<RowItemProps> = ({
  entry,
  index,
  activeIndex,
  isHiddenAsHero,
  focusedId,
  scrollRef,
  mouseRef,
  wearLevel,
  parallaxIntensity,
  onDirectSelect,
  onAnchorProject,
}) => {
  const groupRef = useRef<THREE.Group>(null);
  const tmpVec = useRef(new THREE.Vector3());
  const isActive = index === activeIndex;

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const g = groupRef.current;
    if (!g) return;

    const diff = index - scrollRef.current;
    const absDiff = Math.abs(diff);
    const focus = THREE.MathUtils.clamp(1 - absDiff / 0.75, 0, 1);
    const easedFocus = focus * focus * (3 - 2 * focus);
    const inFocusMode = Boolean(focusedId);

    // Classic upright Shelf layout (permanently locked to Shelf-only format)
    const pushOut =
      diff === 0
        ? 0
        : Math.sign(diff) * (inFocusMode ? 1.15 : 0.88) * THREE.MathUtils.clamp(absDiff / 0.65, 0, 1);
    const targetX = diff * 0.46 + pushOut;
    const targetY = easedFocus * 0.08;
    const targetZ = easedFocus * 0.94;

    let targetRotY = THREE.MathUtils.lerp(Math.PI / 2, 0.12, easedFocus);
    let targetRotX = 0;
    const targetRotZ = THREE.MathUtils.lerp(0, 0.02, easedFocus);
    const scaleTarget = THREE.MathUtils.lerp(0.95, 1.07, easedFocus);

    // Subtle per-tape perspective tilt driven strictly by parallaxIntensity (0% = static)
    if (parallaxIntensity > 0.001 && !inFocusMode) {
      const pWeight = parallaxIntensity * (0.35 + easedFocus * 0.65);
      targetRotX += mouseRef.current.y * 0.085 * pWeight;
      targetRotY += mouseRef.current.x * 0.15 * pWeight;
    }

    const smooth = 1 - Math.exp(-9.0 * delta);
    g.position.x = THREE.MathUtils.lerp(g.position.x, targetX, smooth);
    g.position.y = THREE.MathUtils.lerp(g.position.y, targetY, smooth);
    g.position.z = THREE.MathUtils.lerp(g.position.z, targetZ, smooth);

    g.rotation.x = THREE.MathUtils.lerp(g.rotation.x, targetRotX, smooth);
    g.rotation.y = THREE.MathUtils.lerp(g.rotation.y, targetRotY, smooth);
    g.rotation.z = THREE.MathUtils.lerp(g.rotation.z, targetRotZ, smooth);

    const s = THREE.MathUtils.lerp(g.scale.x, scaleTarget, smooth);
    g.scale.setScalar(s);

    if (isActive && !inFocusMode && onAnchorProject) {
      tmpVec.current.set(CASE_W * 0.44, CASE_H * 0.40, CASE_D * 0.55);
      g.localToWorld(tmpVec.current);
      onAnchorProject(tmpVec.current);
    }
  });

  if (isHiddenAsHero) return null;

  const shouldDim = Boolean(focusedId) || !isActive;

  return (
    <group
      ref={groupRef}
      position={[index * 0.46 + (index === 0 ? 0 : Math.sign(index) * 0.88), 0, 0]}
      onPointerOver={(e) => {
        if (focusedId) return;
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={(e) => {
        if (focusedId) return;
        e.stopPropagation();
        document.body.style.cursor = 'default';
      }}
    >
      <VhsCaseModel
        entry={entry}
        wearLevel={wearLevel}
        dimmed={shouldDim}
        shelfPeek={!focusedId && isActive && entry.caseStyle === 'slipcase' ? 0.45 : 0}
        useGsap={true}
        onSelect={() => {
          if (focusedId) return;
          onDirectSelect(index, isActive);
        }}
      />
    </group>
  );
};

interface InnerStageProps extends ArchiveStageProps {
  targetScrollRef: React.MutableRefObject<number>;
  scrollRef: React.MutableRefObject<number>;
  mouseRef: React.MutableRefObject<{ x: number; y: number }>;
}

const InnerStage: React.FC<InnerStageProps> = ({
  entries,
  activeIndex,
  wearLevel,
  parallaxIntensity,
  focusedId,
  focusStep,
  zoomZone,
  vcrPhase,
  calloutAnchorRef,
  onActiveIndexChange,
  onEnterFocus,
  onCaseClick,
  onCassetteClick,
  onTextZoneClick,
  onEjectVcr,
  targetScrollRef,
  scrollRef,
  mouseRef,
}) => {
  const { camera, gl, size } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const bgGroupRef = useRef<THREE.Group>(null);
  const heroGroupRef = useRef<THREE.Group>(null);
  const lastReportedIdx = useRef(activeIndex);
  const camTween = useRef<gsap.core.Tween | null>(null);
  const tgtTween = useRef<gsap.core.Tween | null>(null);
  const isTransitioningCamRef = useRef(false);

  const focusedEntry = focusedId ? entries.find((e) => e.id === focusedId) || null : null;

  useEffect(() => {
    setRendererAnisotropy(gl);
  }, [gl]);

  useEffect(() => {
    targetScrollRef.current = activeIndex;
    lastReportedIdx.current = activeIndex;
  }, [activeIndex, targetScrollRef]);

  // Camera choreography: Browse Shelf -> Focus Box -> Bare Horizontal Cassette -> Sharp VC-779E
  useEffect(() => {
    camTween.current?.kill();
    tgtTween.current?.kill();

    let pos: [number, number, number] = DEFAULT_BROWSE_CAM;
    let target: [number, number, number] = DEFAULT_BROWSE_TARGET;

    if (focusedEntry) {
      if (vcrPhase !== 'idle') {
        pos = [...VCR_CAM];
        target = [...VCR_TARGET];
      } else if (zoomZone && TEXT_ZONE_VIEWS[zoomZone]) {
        pos = [...TEXT_ZONE_VIEWS[zoomZone].pos];
        target = [...TEXT_ZONE_VIEWS[zoomZone].target];
      } else if (focusStep === 2) {
        pos = [...FOCUS_CAM_BARE_TAPE];
        target = [...FOCUS_TARGET_BARE_TAPE];
      } else if (focusStep === 1 && focusedEntry.caseStyle === 'rigid_box') {
        pos = [0.24, 0.88, 5.45];
        target = [0, 0.58, 0];
      } else if (focusStep === 1 && focusedEntry.caseStyle === 'clamshell') {
        pos = [0.10, 0.08, 5.05];
        target = [-0.26, 0, 0];
      } else if (focusStep === 1) {
        pos = [0.20, 0.24, 5.15];
        target = [0, 0.18, 0];
      } else {
        pos = [...FOCUS_CAM_CLOSED];
        target = [...FOCUS_TARGET_CLOSED];
      }
    }

    isTransitioningCamRef.current = true;
    camTween.current = gsap.to(camera.position, {
      x: pos[0],
      y: pos[1],
      z: pos[2],
      duration: focusedEntry ? 0.78 : 0.72,
      ease: 'power3.inOut',
      onComplete: () => {
        isTransitioningCamRef.current = false;
      },
    });

    if (controlsRef.current) {
      tgtTween.current = gsap.to(controlsRef.current.target, {
        x: target[0],
        y: target[1],
        z: target[2],
        duration: focusedEntry ? 0.78 : 0.72,
        ease: 'power3.inOut',
        onUpdate: () => controlsRef.current?.update(),
      });
    }

    return () => {
      camTween.current?.kill();
      tgtTween.current?.kill();
    };
  }, [focusedEntry, focusStep, zoomZone, vcrPhase, camera]);

  // Smooth hero entrance straight to [0, 0, 0]
  useEffect(() => {
    if (!focusedEntry || !heroGroupRef.current) return;
    gsap.fromTo(
      heroGroupRef.current.position,
      { z: -0.95, y: -0.06 },
      { z: 0, y: 0, duration: 0.7, ease: 'power3.out' }
    );
    gsap.fromTo(
      heroGroupRef.current.rotation,
      { y: 0.22 },
      { y: 0, duration: 0.75, ease: 'power3.out' }
    );
  }, [focusedEntry]);

  const handleAnchorProject = (worldPos: THREE.Vector3) => {
    const el = calloutAnchorRef.current;
    if (!el || focusedEntry) return;
    const projected = worldPos.clone().project(camera);
    const sx = (projected.x * 0.5 + 0.5) * size.width;
    const sy = (-projected.y * 0.5 + 0.5) * size.height;
    el.style.transform = `translate3d(${Math.round(sx)}px, ${Math.round(sy)}px, 0)`;
    el.style.opacity = '1';
  };

  useFrame((_, rawDelta) => {
    if (focusedEntry) return;
    const delta = Math.min(rawDelta, 0.05);
    const maxIdx = Math.max(0, entries.length - 1);
    targetScrollRef.current = THREE.MathUtils.clamp(targetScrollRef.current, -0.15, maxIdx + 0.15);

    scrollRef.current = THREE.MathUtils.lerp(
      scrollRef.current,
      targetScrollRef.current,
      1 - Math.exp(-8.5 * delta)
    );

    const rounded = THREE.MathUtils.clamp(Math.round(scrollRef.current), 0, maxIdx);
    if (rounded !== lastReportedIdx.current && entries.length > 0) {
      lastReportedIdx.current = rounded;
      onActiveIndexChange(rounded);
    }

    const smooth = 1 - Math.exp(-5.5 * delta);
    // Damped 3D camera perspective parallax driven strictly by cursor coords * parallaxIntensity (0 = static)
    if (!isTransitioningCamRef.current) {
      const targetCamX = DEFAULT_BROWSE_CAM[0] + mouseRef.current.x * 0.62 * parallaxIntensity;
      const targetCamY = DEFAULT_BROWSE_CAM[1] - mouseRef.current.y * 0.36 * parallaxIntensity;
      camera.position.x = THREE.MathUtils.lerp(camera.position.x, targetCamX, smooth);
      camera.position.y = THREE.MathUtils.lerp(camera.position.y, targetCamY, smooth);
      camera.position.z = THREE.MathUtils.lerp(camera.position.z, DEFAULT_BROWSE_CAM[2], smooth);
      camera.lookAt(
        DEFAULT_BROWSE_TARGET[0] + mouseRef.current.x * 0.16 * parallaxIntensity,
        DEFAULT_BROWSE_TARGET[1] - mouseRef.current.y * 0.08 * parallaxIntensity,
        DEFAULT_BROWSE_TARGET[2]
      );
    }

    if (bgGroupRef.current) {
      const targetRx = mouseRef.current.y * 0.045 * parallaxIntensity;
      const targetRy = mouseRef.current.x * 0.06 * parallaxIntensity;
      bgGroupRef.current.rotation.x = THREE.MathUtils.lerp(bgGroupRef.current.rotation.x, targetRx, smooth);
      bgGroupRef.current.rotation.y = THREE.MathUtils.lerp(bgGroupRef.current.rotation.y, targetRy, smooth);
    }
  });

  const handleDirectSelect = (index: number, enterFocusIfActive: boolean) => {
    if (enterFocusIfActive && entries[index]) {
      onEnterFocus(entries[index]);
    } else {
      targetScrollRef.current = index;
      lastReportedIdx.current = index;
      onActiveIndexChange(index);
    }
  };

  const cancelCamTweens = () => {
    isTransitioningCamRef.current = false;
    camTween.current?.kill();
    tgtTween.current?.kill();
  };

  const sceneMode: LightingSceneMode = focusedEntry
    ? vcrPhase !== 'idle'
      ? 'vcr'
      : 'focus'
    : 'shelf';

  return (
    <>
      <color attach="background" args={['#000000']} />

      <StudioLighting mode={sceneMode} vcrPlaying={vcrPhase === 'playing'} />

      <group ref={bgGroupRef} visible={!focusedEntry}>
        {entries.map((entry, idx) => (
          <RowItem
            key={entry.id}
            entry={entry}
            index={idx}
            activeIndex={activeIndex}
            isHiddenAsHero={focusedEntry?.id === entry.id}
            focusedId={focusedId}
            scrollRef={scrollRef}
            mouseRef={mouseRef}
            wearLevel={wearLevel}
            parallaxIntensity={parallaxIntensity}
            onDirectSelect={handleDirectSelect}
            onAnchorProject={handleAnchorProject}
          />
        ))}
      </group>

      {focusedEntry && (
        <group ref={heroGroupRef}>
          <VhsCaseModel
            entry={focusedEntry}
            wearLevel={wearLevel}
            openProgress={focusStep >= 1 ? 1 : 0}
            tapeExtract={focusStep === 2 ? 1 : 0}
            vcrPhase={vcrPhase}
            spinReels={focusStep === 2 || vcrPhase === 'playing'}
            useGsap={true}
            interactiveFocus={true}
            onCaseClick={onCaseClick}
            onCassetteClick={onCassetteClick}
            onTextZoneClick={onTextZoneClick}
          />

          <VcrModel
            visible={vcrPhase !== 'idle'}
            doorOpen={vcrPhase === 'align' || vcrPhase === 'insert'}
            playing={vcrPhase === 'playing'}
            onEjectClick={onEjectVcr}
          />
        </group>
      )}

      <OrbitControls
        ref={controlsRef}
        enabled={Boolean(focusedEntry) && vcrPhase === 'idle'}
        enableDamping
        dampingFactor={0.07}
        enablePan={false}
        minDistance={1.15}
        maxDistance={9.0}
        rotateSpeed={0.85}
        zoomSpeed={0.95}
        onStart={cancelCamTweens}
      />
    </>
  );
};

export const ArchiveStage: React.FC<ArchiveStageProps> = (props) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const targetScrollRef = useRef(props.activeIndex);
  const scrollRef = useRef(props.activeIndex);
  const mouseRef = useRef({ x: 0, y: 0 });
  const wheelSnapTimer = useRef<number | null>(null);

  useEffect(() => {
    const clamped = Math.max(0, Math.min(props.entries.length - 1, props.activeIndex));
    targetScrollRef.current = clamped;
  }, [props.activeIndex, props.entries.length]);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (props.focusedId || props.entries.length === 0) return;
    const rawDelta = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    const step = THREE.MathUtils.clamp(rawDelta / 180, -1.25, 1.25);
    const maxIdx = Math.max(0, props.entries.length - 1);
    targetScrollRef.current = THREE.MathUtils.clamp(targetScrollRef.current + step, 0, maxIdx);

    if (wheelSnapTimer.current) window.clearTimeout(wheelSnapTimer.current);
    wheelSnapTimer.current = window.setTimeout(() => {
      const snapped = THREE.MathUtils.clamp(Math.round(targetScrollRef.current), 0, maxIdx);
      targetScrollRef.current = snapped;
      props.onActiveIndexChange(snapped);
    }, 150);
  };

  // Mouse movement strictly drives smooth damped 3D perspective parallax (NO drag scrubbing / hover-panning!)
  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    mouseRef.current = {
      x: ((e.clientX - rect.left) / rect.width) * 2 - 1,
      y: ((e.clientY - rect.top) / rect.height) * 2 - 1,
    };
  };

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full touch-none bg-[#000000]"
      onWheel={handleWheel}
      onPointerMove={handlePointerMove}
      onPointerLeave={() => {
        mouseRef.current = { x: 0, y: 0 };
      }}
      onContextMenu={(e) => {
        if (props.focusedId) {
          e.preventDefault();
          props.onRightClickStepBack();
        }
      }}
    >
      <Canvas
        shadows="soft"
        dpr={[1, 2]}
        camera={{ position: DEFAULT_BROWSE_CAM, fov: 36, near: 0.08, far: 45 }}
        gl={{
          antialias: true,
          alpha: false,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.06,
        }}
        onPointerMissed={() => {
          if (props.focusedId) props.onEmptyClick();
        }}
      >
        <InnerStage
          {...props}
          targetScrollRef={targetScrollRef}
          scrollRef={scrollRef}
          mouseRef={mouseRef}
        />
      </Canvas>
    </div>
  );
};
