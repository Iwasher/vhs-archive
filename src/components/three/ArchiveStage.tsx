import React, { useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import gsap from 'gsap';
import * as THREE from 'three';
import type { ShelfViewMode, TextZoomZone, VhsEntry } from '../../types/vhs';
import { setRendererAnisotropy } from '../../utils/textureCache';
import { StudioLighting } from './StudioLighting';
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
  /** 0 = closed, 1 = top flap/lid open + peek, 2 = cassette slid straight UP out the top */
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
}

// Zoomed-in Browse camera so cases feel bold & crisp
const DEFAULT_BROWSE_CAM: [number, number, number] = [0, 0.22, 4.95];
const DEFAULT_BROWSE_TARGET: [number, number, number] = [0, -0.02, 0];

// Strictly dead-centered Focus Mode framing (rotates cleanly around origin [0, 0, 0]!)
const FOCUS_CAM_CLOSED: [number, number, number] = [0.22, 0.10, 3.72];
const FOCUS_TARGET_CLOSED: [number, number, number] = [0, 0, 0];

// Dead-centered framing when cassette slides UP out of the top opening (+Y)
const FOCUS_CAM_OPEN_TOP: [number, number, number] = [0.28, 1.04, 5.55];
const FOCUS_TARGET_OPEN_TOP: [number, number, number] = [0, 0.96, 0];

// VCR playback showcase framing
const VCR_CAM: [number, number, number] = [0.35, 0.45, 5.35];
const VCR_TARGET: [number, number, number] = [-0.22, -0.35, 0.25];

// Exact camera framing per readable text hit-zone relative to centered hero VHS
const TEXT_ZONE_VIEWS: Record<
  TextZoomZone,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  frontTitle: { pos: [0.05, 0.72, 1.85], target: [0, 0.68, 0.12] },
  frontCredits: { pos: [0.05, -0.7, 1.82], target: [0, -0.68, 0.12] },
  backSynopsis: { pos: [0.0, 0.05, -2.05], target: [0, 0.02, -0.12] },
  backCredits: { pos: [0.0, -0.62, -1.92], target: [0, -0.62, -0.12] },
  spineText: { pos: [-2.18, 0.02, 0.22], target: [-0.52, 0.0, 0] },
  cassetteLabel: { pos: [0.05, 2.0, 1.72], target: [0, 1.98, 0.15] },
  cassetteEdge: { pos: [1.55, 2.0, 0.42], target: [0.46, 1.98, 0.06] },
};

// Zero-clipping spacing derived from tilted bounding width of 1.04 × 1.88 × 0.25 VHS box
const WAVE_SPACING = 1.42;

interface RowItemProps {
  entry: VhsEntry;
  index: number;
  isActive: boolean;
  isHovered: boolean;
  anyHovered: boolean;
  isHiddenAsHero: boolean;
  focusedId: string | null;
  viewMode: ShelfViewMode;
  scrollRef: React.MutableRefObject<number>;
  mouseRef: React.MutableRefObject<{ x: number; y: number }>;
  wearLevel: number;
  enableParallax: boolean;
  onHoverChange: (index: number | null) => void;
  onSelect: (index: number, isCentered: boolean) => void;
  onAnchorProject?: (worldPos: THREE.Vector3) => void;
}

const RowItem: React.FC<RowItemProps> = ({
  entry,
  index,
  isActive,
  isHovered,
  anyHovered,
  isHiddenAsHero,
  focusedId,
  viewMode,
  scrollRef,
  mouseRef,
  wearLevel,
  enableParallax,
  onHoverChange,
  onSelect,
  onAnchorProject,
}) => {
  const groupRef = useRef<THREE.Group>(null);
  const tmpVec = useRef(new THREE.Vector3());

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const g = groupRef.current;
    if (!g) return;

    const diff = index - scrollRef.current;
    const absDiff = Math.abs(diff);
    const focus = THREE.MathUtils.clamp(1 - absDiff / 0.85, 0, 1);
    const easedFocus = focus * focus * (3 - 2 * focus);
    const inFocusMode = Boolean(focusedId);

    const pullOut = !inFocusMode && isHovered ? 0.68 : 0;
    const pullLift = !inFocusMode && isHovered ? 0.16 : 0;

    let targetX = 0;
    let targetY = 0;
    let targetZ = 0;
    let targetRotX = 0;
    let targetRotY = 0;
    let targetRotZ = 0;
    let scaleTarget = 1;

    if (viewMode === 'wave') {
      // Zero-clipping sweeping 3D perspective carousel: each tape clears adjacent boxes cleanly!
      const clearancePush =
        inFocusMode && absDiff > 0.1
          ? Math.sign(diff) * 0.42
          : absDiff > 0.2
            ? Math.sign(diff) * 0.22 * easedFocus
            : 0;

      targetX = diff * WAVE_SPACING + clearancePush;
      targetY = -diff * 0.18 + Math.sin(diff * 0.42) * 0.08 + easedFocus * 0.16 + pullLift;
      targetZ = -absDiff * 0.46 + easedFocus * 0.88 + pullOut;

      // Active/hovered VHS slides straight off the angled shelf toward the viewer
      const baseRotY = -0.50;
      const heroRotY = isHovered && !inFocusMode ? -0.14 : -0.22;
      targetRotY = THREE.MathUtils.lerp(baseRotY, heroRotY, Math.max(easedFocus, isHovered ? 0.85 : 0));
      targetRotX = -0.07 + easedFocus * 0.04 + (isHovered ? 0.03 : 0);
      targetRotZ = THREE.MathUtils.lerp(0.14, 0.06, Math.max(easedFocus, isHovered ? 0.8 : 0));
      scaleTarget = THREE.MathUtils.lerp(0.86, 1.04, easedFocus) + (isHovered && !inFocusMode ? 0.04 : 0);
    } else {
      // Classic upright Shelf row with generous non-clipping clearance
      const pushOut =
        diff === 0
          ? 0
          : Math.sign(diff) * (inFocusMode ? 1.25 : 0.96) * THREE.MathUtils.clamp(absDiff / 0.72, 0, 1);
      targetX = diff * 0.56 + pushOut;
      targetY = easedFocus * 0.06 + pullLift;
      targetZ = easedFocus * 0.92 + pullOut;

      targetRotY = THREE.MathUtils.lerp(Math.PI / 2, 0.12, Math.max(easedFocus, isHovered ? 0.9 : 0));
      targetRotX = 0;
      targetRotZ = THREE.MathUtils.lerp(0, 0.024, easedFocus);
      scaleTarget = THREE.MathUtils.lerp(0.95, 1.07, easedFocus);
    }

    if (enableParallax && !inFocusMode) {
      targetRotX += mouseRef.current.y * 0.045 * (0.35 + easedFocus * 0.65);
      targetRotY += mouseRef.current.x * 0.085 * (0.35 + easedFocus * 0.65);
    }

    const smooth = 1 - Math.exp(-8.5 * delta);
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

  if (isHiddenAsHero) {
    return null;
  }

  // Darken background tapes when in Focus Mode OR when hovering over another tape!
  const shouldDim = Boolean(focusedId) || (anyHovered && !isHovered);

  return (
    <group
      ref={groupRef}
      position={[index * WAVE_SPACING, -index * 0.18, -Math.abs(index) * 0.46]}
      onPointerOver={(e) => {
        if (focusedId) return;
        e.stopPropagation();
        onHoverChange(index);
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={(e) => {
        if (focusedId) return;
        e.stopPropagation();
        onHoverChange(null);
        document.body.style.cursor = 'default';
      }}
    >
      <VhsCaseModel
        entry={entry}
        wearLevel={wearLevel}
        dimmed={shouldDim}
        shelfPeek={
          !focusedId && (isHovered || (viewMode === 'shelf' && isActive)) && entry.caseStyle === 'slipcase'
            ? 0.55
            : 0
        }
        useGsap={true}
        onSelect={() => {
          if (focusedId) return;
          onSelect(index, Math.abs(index - scrollRef.current) < 0.48);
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
  targetScrollRef,
  scrollRef,
  mouseRef,
  isDraggingRef,
}) => {
  const { camera, gl, size } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const bgGroupRef = useRef<THREE.Group>(null);
  const heroGroupRef = useRef<THREE.Group>(null);
  const lastReportedIdx = useRef(activeIndex);
  const camTween = useRef<gsap.core.Tween | null>(null);
  const tgtTween = useRef<gsap.core.Tween | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const focusedEntry = focusedId ? entries.find((e) => e.id === focusedId) || null : null;

  useEffect(() => {
    setRendererAnisotropy(gl);
  }, [gl]);

  useEffect(() => {
    targetScrollRef.current = activeIndex;
    lastReportedIdx.current = activeIndex;
  }, [activeIndex, targetScrollRef]);

  useEffect(() => {
    if (focusedEntry) setHoveredIdx(null);
  }, [focusedEntry]);

  // Smoothly pull background shelf back when entering Focus Mode
  useEffect(() => {
    if (!bgGroupRef.current) return;
    gsap.to(bgGroupRef.current.position, {
      z: focusedEntry ? -3.0 : 0,
      y: focusedEntry ? 0.16 : 0,
      duration: 0.82,
      ease: 'power3.inOut',
      overwrite: 'auto',
    });
    gsap.to(bgGroupRef.current.scale, {
      x: focusedEntry ? 0.84 : 1,
      y: focusedEntry ? 0.84 : 1,
      z: focusedEntry ? 0.84 : 1,
      duration: 0.82,
      ease: 'power3.inOut',
      overwrite: 'auto',
    });
  }, [focusedEntry]);

  // Smooth centered Focus Mode & VCR & text zoom camera choreography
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
        if ((zoomZone === 'cassetteLabel' || zoomZone === 'cassetteEdge') && focusStep < 2) {
          pos = [0.05, 0.2, 2.35];
          target = [0, 0.15, 0.1];
        }
      } else if (focusStep === 2) {
        pos = [...FOCUS_CAM_OPEN_TOP];
        target = [...FOCUS_TARGET_OPEN_TOP];
      } else if (focusStep === 1 && focusedEntry.caseStyle === 'rigid_box') {
        pos = [0.24, 0.92, 5.15];
        target = [0, 0.72, 0];
      } else if (focusStep === 1 && focusedEntry.caseStyle === 'clamshell') {
        pos = [0.12, 0.12, 4.75];
        target = [-0.28, 0, 0];
      } else {
        pos = [...FOCUS_CAM_CLOSED];
        target = [...FOCUS_TARGET_CLOSED];
      }
    }

    camTween.current = gsap.to(camera.position, {
      x: pos[0],
      y: pos[1],
      z: pos[2],
      duration: focusedEntry ? 0.78 : 0.76,
      ease: 'power3.inOut',
    });

    if (controlsRef.current) {
      tgtTween.current = gsap.to(controlsRef.current.target, {
        x: target[0],
        y: target[1],
        z: target[2],
        duration: focusedEntry ? 0.78 : 0.76,
        ease: 'power3.inOut',
        onUpdate: () => controlsRef.current?.update(),
      });
    }

    return () => {
      camTween.current?.kill();
      tgtTween.current?.kill();
    };
  }, [focusedEntry, focusStep, zoomZone, vcrPhase, camera]);

  // Smooth hero arrival straight to center [0,0,0]
  useEffect(() => {
    if (!focusedEntry || !heroGroupRef.current) return;
    gsap.fromTo(
      heroGroupRef.current.position,
      { z: -0.95, y: -0.08 },
      { z: 0, y: 0, duration: 0.72, ease: 'power3.out' }
    );
    gsap.fromTo(
      heroGroupRef.current.rotation,
      { y: viewMode === 'wave' ? -0.35 : 0.25 },
      { y: 0, duration: 0.78, ease: 'power3.out' }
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
    targetScrollRef.current = THREE.MathUtils.clamp(targetScrollRef.current, -0.2, maxIdx + 0.2);

    const damping = isDraggingRef.current ? 16 : 7.2;
    scrollRef.current = THREE.MathUtils.lerp(
      scrollRef.current,
      targetScrollRef.current,
      1 - Math.exp(-damping * delta)
    );

    const rounded = THREE.MathUtils.clamp(Math.round(scrollRef.current), 0, maxIdx);
    if (rounded !== lastReportedIdx.current && entries.length > 0) {
      lastReportedIdx.current = rounded;
      onActiveIndexChange(rounded);
    }

    if (bgGroupRef.current) {
      const targetRx = enableParallax ? mouseRef.current.y * 0.022 : 0;
      const targetRy = enableParallax ? mouseRef.current.x * 0.03 : 0;
      const smooth = 1 - Math.exp(-5 * delta);
      bgGroupRef.current.rotation.x = THREE.MathUtils.lerp(bgGroupRef.current.rotation.x, targetRx, smooth);
      bgGroupRef.current.rotation.y = THREE.MathUtils.lerp(bgGroupRef.current.rotation.y, targetRy, smooth);
    }
  });

  const handleSelectRowItem = (index: number, isCentered: boolean) => {
    if (isDraggingRef.current) return;
    if (isCentered && entries[index]) {
      onEnterFocus(entries[index]);
    } else {
      targetScrollRef.current = index;
      lastReportedIdx.current = index;
      onActiveIndexChange(index);
    }
  };

  const cancelCamTweens = () => {
    camTween.current?.kill();
    tgtTween.current?.kill();
  };

  return (
    <>
      <color attach="background" args={['#000000']} />

      <StudioLighting focused={Boolean(focusedEntry)} dimAmbient={hoveredIdx !== null} />

      {/* Background Wave/Shelf Row */}
      <group ref={bgGroupRef}>
        {entries.map((entry, idx) => (
          <RowItem
            key={entry.id}
            entry={entry}
            index={idx}
            isActive={idx === activeIndex}
            isHovered={hoveredIdx === idx}
            anyHovered={hoveredIdx !== null}
            isHiddenAsHero={focusedEntry?.id === entry.id}
            focusedId={focusedId}
            viewMode={viewMode}
            scrollRef={scrollRef}
            mouseRef={mouseRef}
            wearLevel={wearLevel}
            enableParallax={enableParallax}
            onHoverChange={setHoveredIdx}
            onSelect={handleSelectRowItem}
            onAnchorProject={handleAnchorProject}
          />
        ))}
      </group>

      {/* Active Centered Focus VHS + 3D VCR Deck */}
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
          />
        </group>
      )}

      {/* Lightweight glossy OLED floor sheen reflecting under the carousel */}
      <mesh position={[0, -1.32, -1.1]} rotation={[-Math.PI / 2, 0, 0]} visible={!focusedEntry}>
        <planeGeometry args={[30, 12]} />
        <meshStandardMaterial color="#020203" roughness={0.18} metalness={0.68} transparent opacity={0.48} />
      </mesh>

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
  const dragStartRef = useRef({ x: 0, scroll: 0, moved: false });
  const wheelSnapTimer = useRef<number | null>(null);

  useEffect(() => {
    const clamped = Math.max(0, Math.min(props.entries.length - 1, props.activeIndex));
    targetScrollRef.current = clamped;
  }, [props.activeIndex, props.entries.length]);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (props.focusedId || props.entries.length === 0) return;
    const rawDelta = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    const step = THREE.MathUtils.clamp(rawDelta / 220, -1.35, 1.35);
    const maxIdx = Math.max(0, props.entries.length - 1);
    targetScrollRef.current = THREE.MathUtils.clamp(targetScrollRef.current + step, 0, maxIdx);

    if (wheelSnapTimer.current) window.clearTimeout(wheelSnapTimer.current);
    wheelSnapTimer.current = window.setTimeout(() => {
      targetScrollRef.current = THREE.MathUtils.clamp(Math.round(targetScrollRef.current), 0, maxIdx);
    }, 180);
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
      if (Math.abs(dx) > 8) {
        isDraggingRef.current = true;
        dragStartRef.current.moved = true;
        const maxIdx = Math.max(0, props.entries.length - 1);
        targetScrollRef.current = THREE.MathUtils.clamp(
          dragStartRef.current.scroll - dx / 185,
          0,
          maxIdx
        );
      }
    }
  };

  const handlePointerUp = () => {
    if (!props.focusedId && dragStartRef.current.moved && props.entries.length > 0) {
      const maxIdx = Math.max(0, props.entries.length - 1);
      targetScrollRef.current = THREE.MathUtils.clamp(Math.round(targetScrollRef.current), 0, maxIdx);
      window.setTimeout(() => {
        isDraggingRef.current = false;
      }, 40);
    } else {
      isDraggingRef.current = false;
    }
    dragStartRef.current.moved = false;
  };

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full touch-none bg-[#000000]"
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
        dpr={[1, 2]}
        camera={{ position: DEFAULT_BROWSE_CAM, fov: 36, near: 0.08, far: 45 }}
        gl={{
          antialias: true,
          alpha: false,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.12,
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
        />
      </Canvas>
    </div>
  );
};
