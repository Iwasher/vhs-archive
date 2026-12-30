import React, { useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import gsap from 'gsap';
import * as THREE from 'three';
import type { ShelfViewMode, TextZoomZone, VhsEntry } from '../../types/vhs';
import { setRendererAnisotropy } from '../../utils/textureCache';
import { StudioLighting } from './StudioLighting';
import { CASE_D, CASE_H, CASE_W, VhsCaseModel } from './VhsCaseModel';

export interface ArchiveStageProps {
  entries: VhsEntry[];
  activeIndex: number;
  viewMode: ShelfViewMode;
  wearLevel: number;
  enableParallax: boolean;
  /** null = Browse carousel mode, string = Focus Mode on that entry ID */
  focusedId: string | null;
  /** 0 = closed, 1 = lid/flap/clamshell open, 2 = cassette extracted side-by-side */
  focusStep: 0 | 1 | 2;
  /** Active text zoom zone (null = default asymmetric Focus view) */
  zoomZone: TextZoomZone | null;
  /** Play eject animation before opening local file */
  isPlaying: boolean;
  /** Callback updating projected screen coords for the floating leader-line callout */
  calloutAnchorRef: React.MutableRefObject<HTMLDivElement | null>;
  onActiveIndexChange: (index: number) => void;
  onEnterFocus: (entry: VhsEntry) => void;
  onCaseClick: () => void;
  onCassetteClick: () => void;
  onTextZoneClick: (zone: TextZoomZone) => void;
  onEmptyClick: () => void;
  onRightClickStepBack: () => void;
}

const DEFAULT_BROWSE_CAM: [number, number, number] = [0, 0.28, 5.85];
const DEFAULT_BROWSE_TARGET: [number, number, number] = [0, -0.05, 0];

// Asymmetric Focus Mode framing: VHS sits naturally left-of-center, leaving pure #000000 right side for Logo Decal
const FOCUS_CAM_CLOSED: [number, number, number] = [0.68, 0.16, 4.15];
const FOCUS_TARGET_CLOSED: [number, number, number] = [0.78, 0.0, 0];

const FOCUS_CAM_OPEN_PAIR: [number, number, number] = [0.85, 0.18, 5.05];
const FOCUS_TARGET_OPEN_PAIR: [number, number, number] = [0.95, 0.0, 0];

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
  cassetteLabel: { pos: [1.18, 0.02, 1.72], target: [1.05, 0.0, 0.24] },
  cassetteEdge: { pos: [2.42, 0.02, 0.58], target: [1.45, 0.0, 0.2] },
};

interface RowItemProps {
  entry: VhsEntry;
  index: number;
  isActive: boolean;
  isHiddenAsHero: boolean;
  focusedId: string | null;
  viewMode: ShelfViewMode;
  scrollRef: React.MutableRefObject<number>;
  mouseRef: React.MutableRefObject<{ x: number; y: number }>;
  wearLevel: number;
  enableParallax: boolean;
  onSelect: (index: number, isCentered: boolean) => void;
  onAnchorProject?: (worldPos: THREE.Vector3) => void;
}

const RowItem: React.FC<RowItemProps> = ({
  entry,
  index,
  isActive,
  isHiddenAsHero,
  focusedId,
  viewMode,
  scrollRef,
  mouseRef,
  wearLevel,
  enableParallax,
  onSelect,
  onAnchorProject,
}) => {
  const groupRef = useRef<THREE.Group>(null);
  const hoverRef = useRef(false);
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

    let targetX = 0;
    let targetY = 0;
    let targetZ = 0;
    let targetRotX = 0;
    let targetRotY = 0;
    let targetRotZ = 0;
    let scaleTarget = 1;

    if (viewMode === 'wave') {
      // Dramatic sweeping angled 3D perspective carousel matching Reference Image 2 (DISC™ Wave)
      const clearancePush = inFocusMode && Math.abs(diff) > 0.1 ? Math.sign(diff) * 0.34 : 0;
      targetX = diff * 0.88 + clearancePush;
      targetY = -diff * 0.24 + Math.sin(diff * 0.42) * 0.14 + easedFocus * 0.12;
      targetZ = -Math.abs(diff) * 0.38 + easedFocus * 0.68 + (hoverRef.current && !inFocusMode ? 0.18 : 0);

      targetRotY = THREE.MathUtils.lerp(-0.62, -0.34, easedFocus);
      targetRotX = -0.10 + easedFocus * 0.04;
      targetRotZ = THREE.MathUtils.lerp(0.24, 0.14, easedFocus);
      scaleTarget = THREE.MathUtils.lerp(0.88, 1.06, easedFocus);
    } else {
      // Classic upright Shelf row mode
      const pushOut =
        diff === 0 ? 0 : Math.sign(diff) * (inFocusMode ? 1.15 : 0.92) * THREE.MathUtils.clamp(absDiff / 0.72, 0, 1);
      targetX = diff * 0.50 + pushOut;
      targetY = easedFocus * 0.04 + (hoverRef.current && !inFocusMode ? 0.08 : 0);
      targetZ = easedFocus * 0.86 + (hoverRef.current && !inFocusMode ? 0.14 : 0);

      targetRotY = THREE.MathUtils.lerp(Math.PI / 2, 0.14, easedFocus);
      targetRotX = 0;
      targetRotZ = THREE.MathUtils.lerp(0, 0.032, easedFocus);
      scaleTarget = THREE.MathUtils.lerp(0.95, 1.07, easedFocus);
    }

    if (enableParallax && !inFocusMode) {
      targetRotX += mouseRef.current.y * 0.055 * (0.35 + easedFocus * 0.65);
      targetRotY += mouseRef.current.x * 0.10 * (0.35 + easedFocus * 0.65);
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

    // Project active case upper-right anchor point for floating callout leader line
    if (isActive && !inFocusMode && onAnchorProject) {
      tmpVec.current.set(CASE_W * 0.42, CASE_H * 0.42, CASE_D * 0.55);
      g.localToWorld(tmpVec.current);
      onAnchorProject(tmpVec.current);
    }
  });

  if (isHiddenAsHero) {
    return null;
  }

  return (
    <group
      ref={groupRef}
      position={[index * 0.88, -index * 0.24, -Math.abs(index) * 0.38]}
      onPointerOver={(e) => {
        if (focusedId) return;
        e.stopPropagation();
        hoverRef.current = true;
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        hoverRef.current = false;
        if (!focusedId) document.body.style.cursor = 'default';
      }}
    >
      <VhsCaseModel
        entry={entry}
        wearLevel={wearLevel}
        dimmed={Boolean(focusedId)}
        shelfPeek={!focusedId && viewMode === 'shelf' && isActive && entry.caseStyle === 'slipcase' ? 1 : 0}
        useGsap={true}
        onSelect={() => {
          if (focusedId) return;
          onSelect(index, Math.abs(index - scrollRef.current) < 0.45);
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
  isPlaying,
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

  const focusedEntry = focusedId ? entries.find((e) => e.id === focusedId) || null : null;

  useEffect(() => {
    setRendererAnisotropy(gl);
  }, [gl]);

  useEffect(() => {
    targetScrollRef.current = activeIndex;
    lastReportedIdx.current = activeIndex;
  }, [activeIndex, targetScrollRef]);

  // Smoothly pull background carousel back when entering Focus Mode (minimal disruption!)
  useEffect(() => {
    if (!bgGroupRef.current) return;
    gsap.to(bgGroupRef.current.position, {
      z: focusedEntry ? -2.8 : 0,
      y: focusedEntry ? 0.15 : 0,
      duration: 0.85,
      ease: 'power3.inOut',
      overwrite: 'auto',
    });
    gsap.to(bgGroupRef.current.scale, {
      x: focusedEntry ? 0.86 : 1,
      y: focusedEntry ? 0.86 : 1,
      z: focusedEntry ? 0.86 : 1,
      duration: 0.85,
      ease: 'power3.inOut',
      overwrite: 'auto',
    });
  }, [focusedEntry]);

  // Smooth asymmetric Focus camera glide & text zoom transitions
  useEffect(() => {
    camTween.current?.kill();
    tgtTween.current?.kill();

    let pos: [number, number, number] = DEFAULT_BROWSE_CAM;
    let target: [number, number, number] = DEFAULT_BROWSE_TARGET;

    if (focusedEntry) {
      if (zoomZone && TEXT_ZONE_VIEWS[zoomZone]) {
        pos = [...TEXT_ZONE_VIEWS[zoomZone].pos];
        target = [...TEXT_ZONE_VIEWS[zoomZone].target];
        // Adjust slightly if tape is extracted for cassette close-up
        if (zoomZone === 'cassetteLabel' && focusStep < 2) {
          pos = [0.1, 0.02, 2.35];
          target = [0, 0, 0.1];
        }
      } else if (focusStep === 2) {
        pos = [...FOCUS_CAM_OPEN_PAIR];
        target = [...FOCUS_TARGET_OPEN_PAIR];
      } else if (focusStep === 1 && focusedEntry.caseStyle === 'rigid_box') {
        pos = [0.76, 0.92, 5.45];
        target = [0.82, 0.65, 0];
      } else if (focusStep === 1 && focusedEntry.caseStyle === 'clamshell') {
        pos = [0.22, 0.16, 4.95];
        target = [0.28, 0.0, 0];
      } else {
        pos = [...FOCUS_CAM_CLOSED];
        target = [...FOCUS_TARGET_CLOSED];
      }
    }

    camTween.current = gsap.to(camera.position, {
      x: pos[0],
      y: pos[1],
      z: pos[2],
      duration: focusedEntry ? 0.82 : 0.78,
      ease: 'power3.inOut',
    });

    if (controlsRef.current) {
      tgtTween.current = gsap.to(controlsRef.current.target, {
        x: target[0],
        y: target[1],
        z: target[2],
        duration: focusedEntry ? 0.82 : 0.78,
        ease: 'power3.inOut',
        onUpdate: () => controlsRef.current?.update(),
      });
    }

    return () => {
      camTween.current?.kill();
      tgtTween.current?.kill();
    };
  }, [focusedEntry, focusStep, zoomZone, camera]);

  // Subtle hero pop-in entrance when entering Focus Mode
  useEffect(() => {
    if (!focusedEntry || !heroGroupRef.current) return;
    gsap.fromTo(
      heroGroupRef.current.position,
      { z: -0.9, y: -0.1 },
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
      const targetRx = enableParallax ? mouseRef.current.y * 0.024 : 0;
      const targetRy = enableParallax ? mouseRef.current.x * 0.032 : 0;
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
      {/* Pure OLED black void */}
      <color attach="background" args={['#000000']} />

      <StudioLighting focused={Boolean(focusedEntry)} />

      {/* Background Wave/Shelf Row (remains mounted & subtly recedes/dims during Focus Mode!) */}
      <group ref={bgGroupRef}>
        {entries.map((entry, idx) => (
          <RowItem
            key={entry.id}
            entry={entry}
            index={idx}
            isActive={idx === activeIndex}
            isHiddenAsHero={focusedEntry?.id === entry.id}
            focusedId={focusedId}
            viewMode={viewMode}
            scrollRef={scrollRef}
            mouseRef={mouseRef}
            wearLevel={wearLevel}
            enableParallax={enableParallax}
            onSelect={handleSelectRowItem}
            onAnchorProject={handleAnchorProject}
          />
        ))}
      </group>

      {/* Active Hero Focus Stage (centered at origin so 360° orbit feels effortless; camera offsets right!) */}
      {focusedEntry && (
        <group ref={heroGroupRef}>
          <VhsCaseModel
            entry={focusedEntry}
            wearLevel={wearLevel}
            openProgress={focusStep >= 1 ? 1 : 0}
            tapeExtract={focusStep === 2 ? 1 : 0}
            isPlaying={isPlaying}
            spinReels={isPlaying || focusStep === 2}
            useGsap={true}
            interactiveFocus={true}
            onCaseClick={onCaseClick}
            onCassetteClick={onCassetteClick}
            onTextZoneClick={onTextZoneClick}
          />
        </group>
      )}

      {/* Ultra-lightweight glossy dark floor sheen catching subtle reflections under the wave */}
      <mesh position={[0, -1.36, -1.2]} rotation={[-Math.PI / 2, 0, 0]} visible={!focusedEntry}>
        <planeGeometry args={[28, 12]} />
        <meshStandardMaterial color="#020203" roughness={0.22} metalness={0.6} transparent opacity={0.45} />
      </mesh>

      <OrbitControls
        ref={controlsRef}
        enabled={Boolean(focusedEntry)}
        enableDamping
        dampingFactor={0.07}
        enablePan={false}
        minDistance={1.15}
        maxDistance={8.5}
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
