import React, { useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import gsap from 'gsap';
import * as THREE from 'three';
import type { ShelfViewMode, TextZoomZone, VhsEntry } from '../../types/vhs';
import { setRendererAnisotropy } from '../../utils/textureCache';
import { StudioLighting } from './StudioLighting';
import { WalnutAlcove, type AlcoveSceneMode } from './WalnutAlcove';
import { VcrModel } from './VcrModel';
import { CASE_D, CASE_H, CASE_W, VhsCaseModel } from './VhsCaseModel';

export type VcrPhase = 'idle' | 'eject' | 'align' | 'insert' | 'playing';

export interface ArchiveStageProps {
  entries: VhsEntry[];
  activeIndex: number;
  viewMode: ShelfViewMode;
  wearLevel: number;
  enableParallax: boolean;
  /** null = Browse carousel mode, string = Focus Mode on that entry ID */
  focusedId: string | null;
  /** 0 = closed, 1 = top flap/lid open + peek, 2 = box exited completely & bare tape centered */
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

// Zoomed-in Browse camera matching tight flowing wave curve
const DEFAULT_BROWSE_CAM: [number, number, number] = [0, 0.22, 5.15];
const DEFAULT_BROWSE_TARGET: [number, number, number] = [0, -0.04, 0];

// Strictly dead-centered Focus Mode framing (full top+bottom margin at 1280x720)
const FOCUS_CAM_CLOSED: [number, number, number] = [0.22, 0.10, 4.35];
const FOCUS_TARGET_CLOSED: [number, number, number] = [0, 0, 0];

// Camera locks smoothly straight onto the bare VHS cassette centered at [0, 0, 0]
const FOCUS_CAM_BARE_TAPE: [number, number, number] = [0.2, 0.04, 4.36];
const FOCUS_TARGET_BARE_TAPE: [number, number, number] = [0, 0, 0];

// Sharp VC-779E playback stage showcase framing
const VCR_CAM: [number, number, number] = [0.16, 0.28, 5.55];
const VCR_TARGET: [number, number, number] = [0, -0.58, 0.18];

// Text zoom views updated for centered bare tape at [0,0,0]
const TEXT_ZONE_VIEWS: Record<
  TextZoomZone,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  frontTitle: { pos: [0.05, 0.72, 1.85], target: [0, 0.68, 0.12] },
  frontCredits: { pos: [0.05, -0.7, 1.82], target: [0, -0.68, 0.12] },
  backSynopsis: { pos: [0.0, 0.05, -2.05], target: [0, 0.02, -0.12] },
  backCredits: { pos: [0.0, -0.62, -1.92], target: [0, -0.62, -0.12] },
  spineText: { pos: [-2.18, 0.02, 0.22], target: [-0.52, 0.0, 0] },
  cassetteLabel: { pos: [0.04, 0.02, 1.65], target: [0, 0, 0.1] },
  cassetteEdge: { pos: [1.55, 0.02, 0.42], target: [0.46, 0, 0.02] },
};

// Cohesive sweeping wave pitch with clean clearance so angled boxes never clip each other
const WAVE_SPACING = 0.88;

interface RowItemProps {
  entry: VhsEntry;
  index: number;
  activeIndex: number;
  isHiddenAsHero: boolean;
  focusedId: string | null;
  viewMode: ShelfViewMode;
  scrollRef: React.MutableRefObject<number>;
  mouseRef: React.MutableRefObject<{ x: number; y: number }>;
  isInteractingRef: React.MutableRefObject<boolean>;
  wearLevel: number;
  enableParallax: boolean;
  onUnifiedSelect: (index: number, enterFocusIfActive: boolean) => void;
  onHoverIntent: (index: number) => void;
  onAnchorProject?: (worldPos: THREE.Vector3) => void;
}

const RowItem: React.FC<RowItemProps> = ({
  entry,
  index,
  activeIndex,
  isHiddenAsHero,
  focusedId,
  viewMode,
  scrollRef,
  mouseRef,
  isInteractingRef,
  wearLevel,
  enableParallax,
  onUnifiedSelect,
  onHoverIntent,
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

    let targetX = 0;
    let targetY = 0;
    let targetZ = 0;
    let targetRotX = 0;
    let targetRotY = 0;
    let targetRotZ = 0;
    let scaleTarget = 1;

    if (viewMode === 'wave') {
      // Tight, flowing S-curve wave formation with stepped Z depth so overlapping angled cases never clip
      const neighborClear =
        inFocusMode && absDiff > 0.08
          ? Math.sign(diff) * 0.48
          : absDiff > 0.25
            ? Math.sign(diff) * 0.24 * easedFocus
            : 0;

      targetX = diff * WAVE_SPACING + neighborClear;
      targetY = -diff * 0.2 + Math.sin(diff * 0.72) * 0.2 + easedFocus * 0.16;
      // Clean stepped front-to-back Z depth ensures zero clipping between flanking angled boxes
      targetZ = -diff * 0.14 - absDiff * 0.44 + easedFocus * 1.1;

      const baseRotY = -0.52;
      const heroRotY = -0.18;
      targetRotY = THREE.MathUtils.lerp(baseRotY, heroRotY, easedFocus);
      targetRotX = -0.07 + easedFocus * 0.04;
      targetRotZ = THREE.MathUtils.lerp(0.14, 0.03, easedFocus);
      scaleTarget = THREE.MathUtils.lerp(0.84, 1.04, easedFocus);
    } else {
      // Classic tight upright Shelf row
      const pushOut =
        diff === 0
          ? 0
          : Math.sign(diff) * (inFocusMode ? 1.15 : 0.88) * THREE.MathUtils.clamp(absDiff / 0.65, 0, 1);
      targetX = diff * 0.46 + pushOut;
      targetY = easedFocus * 0.08;
      targetZ = easedFocus * 0.94;

      targetRotY = THREE.MathUtils.lerp(Math.PI / 2, 0.12, easedFocus);
      targetRotX = 0;
      targetRotZ = THREE.MathUtils.lerp(0, 0.02, easedFocus);
      scaleTarget = THREE.MathUtils.lerp(0.95, 1.07, easedFocus);
    }

    if (enableParallax && !inFocusMode) {
      targetRotX += mouseRef.current.y * 0.04 * (0.35 + easedFocus * 0.65);
      targetRotY += mouseRef.current.x * 0.075 * (0.35 + easedFocus * 0.65);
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

  // Single unified dimming rule: darken every non-active tape!
  const shouldDim = Boolean(focusedId) || !isActive;

  return (
    <group
      ref={groupRef}
      position={[index * WAVE_SPACING, -index * 0.22, -Math.abs(index) * 0.34]}
      onPointerOver={(e) => {
        if (focusedId || isInteractingRef.current) return;
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
        // Gently bring hovered tape into unified activeIndex ONLY when idle (never hijacks drag/wheel momentum!)
        onHoverIntent(index);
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
        shelfPeek={
          !focusedId && viewMode === 'shelf' && isActive && entry.caseStyle === 'slipcase'
            ? 0.45
            : 0
        }
        useGsap={true}
        onSelect={() => {
          if (focusedId) return;
          onUnifiedSelect(index, isActive);
        }}
      />
    </group>
  );
};

interface InnerStageProps extends ArchiveStageProps {
  targetScrollRef: React.MutableRefObject<number>;
  scrollRef: React.MutableRefObject<number>;
  mouseRef: React.MutableRefObject<{ x: number; y: number }>;
  isDraggingRef: React.MutableRefObject<boolean>;
  isInteractingRef: React.MutableRefObject<boolean>;
}

const InnerStage: React.FC<InnerStageProps> = ({
  entries,
  activeIndex,
  viewMode,
  wearLevel,
  enableParallax,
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
  isDraggingRef,
  isInteractingRef,
}) => {
  const { camera, gl, size } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const bgGroupRef = useRef<THREE.Group>(null);
  const heroGroupRef = useRef<THREE.Group>(null);
  const lastReportedIdx = useRef(activeIndex);
  const camTween = useRef<gsap.core.Tween | null>(null);
  const tgtTween = useRef<gsap.core.Tween | null>(null);

  const focusedEntry = focusedId ? entries.find((e) => e.id === focusedId) || null : null;

  useEffect(() => {
    setRendererAnisotropy(gl);
  }, [gl]);

  // Keep continuous scroll target 100% synchronized with external activeIndex updates
  useEffect(() => {
    if (!isDraggingRef.current && !isInteractingRef.current) {
      targetScrollRef.current = activeIndex;
    }
    lastReportedIdx.current = activeIndex;
  }, [activeIndex, targetScrollRef, isDraggingRef, isInteractingRef]);

  // Pull background shelf smoothly outward & back during Focus Mode
  useEffect(() => {
    if (!bgGroupRef.current) return;
    gsap.to(bgGroupRef.current.position, {
      z: focusedEntry ? -3.2 : 0,
      y: focusedEntry ? 0.14 : 0,
      duration: 0.8,
      ease: 'power3.inOut',
      overwrite: 'auto',
    });
    gsap.to(bgGroupRef.current.scale, {
      x: focusedEntry ? 0.82 : 1,
      y: focusedEntry ? 0.82 : 1,
      z: focusedEntry ? 0.82 : 1,
      duration: 0.8,
      ease: 'power3.inOut',
      overwrite: 'auto',
    });
  }, [focusedEntry]);

  // Camera choreography: Browse -> Focus Box -> Bare Centered Tape -> Sharp VC-779E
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

    camTween.current = gsap.to(camera.position, {
      x: pos[0],
      y: pos[1],
      z: pos[2],
      duration: focusedEntry ? 0.78 : 0.74,
      ease: 'power3.inOut',
    });

    if (controlsRef.current) {
      tgtTween.current = gsap.to(controlsRef.current.target, {
        x: target[0],
        y: target[1],
        z: target[2],
        duration: focusedEntry ? 0.78 : 0.74,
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
      { y: viewMode === 'wave' ? -0.32 : 0.22 },
      { y: 0, duration: 0.75, ease: 'power3.out' }
    );
  }, [focusedEntry, viewMode]);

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

    const damping = isDraggingRef.current ? 18 : 8.0;
    scrollRef.current = THREE.MathUtils.lerp(
      scrollRef.current,
      targetScrollRef.current,
      1 - Math.exp(-damping * delta)
    );

    // Sync unified activeIndex state smoothly whenever wheel/drag crosses nearest tape
    const rounded = THREE.MathUtils.clamp(Math.round(scrollRef.current), 0, maxIdx);
    if (rounded !== lastReportedIdx.current && entries.length > 0) {
      lastReportedIdx.current = rounded;
      onActiveIndexChange(rounded);
    }

    if (bgGroupRef.current) {
      const targetRx = enableParallax ? mouseRef.current.y * 0.02 : 0;
      const targetRy = enableParallax ? mouseRef.current.x * 0.026 : 0;
      const smooth = 1 - Math.exp(-5 * delta);
      bgGroupRef.current.rotation.x = THREE.MathUtils.lerp(bgGroupRef.current.rotation.x, targetRx, smooth);
      bgGroupRef.current.rotation.y = THREE.MathUtils.lerp(bgGroupRef.current.rotation.y, targetRy, smooth);
    }
  });

  const handleUnifiedSelect = (index: number, enterFocusIfActive: boolean) => {
    if (isDraggingRef.current) return;
    if (enterFocusIfActive && entries[index]) {
      onEnterFocus(entries[index]);
    } else {
      targetScrollRef.current = index;
      lastReportedIdx.current = index;
      onActiveIndexChange(index);
    }
  };

  const handleHoverIntent = (index: number) => {
    if (isInteractingRef.current || isDraggingRef.current) return;
    if (index !== activeIndex) {
      targetScrollRef.current = index;
      lastReportedIdx.current = index;
      onActiveIndexChange(index);
    }
  };

  const cancelCamTweens = () => {
    camTween.current?.kill();
    tgtTween.current?.kill();
  };

  const sceneMode: AlcoveSceneMode = focusedEntry
    ? vcrPhase !== 'idle'
      ? 'vcr'
      : 'focus'
    : viewMode;

  return (
    <>
      <color attach="background" args={['#090604']} />
      <fog attach="fog" args={['#090604', 7.2, 16.5]} />

      <StudioLighting mode={sceneMode} vcrPlaying={vcrPhase === 'playing'} />

      <WalnutAlcove mode={sceneMode} entries={entries} wearLevel={wearLevel} />

      <group ref={bgGroupRef} visible={!focusedEntry || vcrPhase === 'idle'}>
        {entries.map((entry, idx) => (
          <RowItem
            key={entry.id}
            entry={entry}
            index={idx}
            activeIndex={activeIndex}
            isHiddenAsHero={focusedEntry?.id === entry.id}
            focusedId={focusedId}
            viewMode={viewMode}
            scrollRef={scrollRef}
            mouseRef={mouseRef}
            isInteractingRef={isInteractingRef}
            wearLevel={wearLevel}
            enableParallax={enableParallax}
            onUnifiedSelect={handleUnifiedSelect}
            onHoverIntent={handleHoverIntent}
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
  const isDraggingRef = useRef(false);
  const isInteractingRef = useRef(false);
  const dragStartRef = useRef({ x: 0, scroll: 0, moved: false });
  const wheelSnapTimer = useRef<number | null>(null);
  const interactCooldownTimer = useRef<number | null>(null);

  const lockInteractionBriefly = (ms = 260) => {
    isInteractingRef.current = true;
    if (interactCooldownTimer.current) window.clearTimeout(interactCooldownTimer.current);
    interactCooldownTimer.current = window.setTimeout(() => {
      isInteractingRef.current = false;
    }, ms);
  };

  useEffect(() => {
    const clamped = Math.max(0, Math.min(props.entries.length - 1, props.activeIndex));
    if (!isDraggingRef.current && !isInteractingRef.current) {
      targetScrollRef.current = clamped;
    }
  }, [props.activeIndex, props.entries.length]);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (props.focusedId || props.entries.length === 0) return;
    lockInteractionBriefly(340);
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

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (props.focusedId || e.button !== 0) return;
    dragStartRef.current = {
      x: e.clientX,
      scroll: targetScrollRef.current,
      moved: false,
    };
    isDraggingRef.current = false;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (rect) {
      mouseRef.current = {
        x: ((e.clientX - rect.left) / rect.width) * 2 - 1,
        y: ((e.clientY - rect.top) / rect.height) * 2 - 1,
      };
    }
    if (!props.focusedId && e.buttons === 1 && props.entries.length > 0) {
      const dx = e.clientX - dragStartRef.current.x;
      if (Math.abs(dx) > 6) {
        isDraggingRef.current = true;
        dragStartRef.current.moved = true;
        lockInteractionBriefly(320);
        const maxIdx = Math.max(0, props.entries.length - 1);
        targetScrollRef.current = THREE.MathUtils.clamp(
          dragStartRef.current.scroll - dx / 150,
          0,
          maxIdx
        );
      }
    }
  };

  const handlePointerUp = () => {
    if (!props.focusedId && dragStartRef.current.moved && props.entries.length > 0) {
      const maxIdx = Math.max(0, props.entries.length - 1);
      const snapped = THREE.MathUtils.clamp(Math.round(targetScrollRef.current), 0, maxIdx);
      targetScrollRef.current = snapped;
      props.onActiveIndexChange(snapped);
      window.setTimeout(() => {
        isDraggingRef.current = false;
      }, 60);
    } else {
      isDraggingRef.current = false;
    }
    dragStartRef.current.moved = false;
  };

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full touch-none bg-[#090604]"
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={() => {
        mouseRef.current = { x: 0, y: 0 };
        handlePointerUp();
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
          isDraggingRef={isDraggingRef}
          isInteractingRef={isInteractingRef}
        />
      </Canvas>
    </div>
  );
};
