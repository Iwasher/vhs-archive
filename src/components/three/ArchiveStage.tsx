import React, { useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import gsap from 'gsap';
import * as THREE from 'three';
import type { TextZoomZone, VhsEntry } from '../../types/vhs';
import { setRendererAnisotropy } from '../../utils/textureCache';
import { playShelfTick } from '../../utils/soundFx';
import { StudioLighting, type LightingSceneMode } from './StudioLighting';
import { VcrModel } from './VcrModel';
import { CASE_D, CASE_H, CASE_W, VhsCaseModel } from './VhsCaseModel';

export type VcrPhase = 'idle' | 'eject' | 'align' | 'insert' | 'playing';

export interface ArchiveStageProps {
  entries: VhsEntry[];
  activeIndex: number;
  wearLevel: number;
  /** Wheel scroll velocity multiplier (0.25x to 3.0x, default 1.0x) */
  scrollSpeed?: number;
  /** Disable left/right mouse-edge auto-scroll when overlays/modals or Focus Mode are active */
  edgeScrollDisabled?: boolean;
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

// Shelf-only Browse camera (steady — zero mouse parallax)
const DEFAULT_BROWSE_CAM: [number, number, number] = [0, 0.22, 5.15];
const DEFAULT_BROWSE_TARGET: [number, number, number] = [0, -0.04, 0];

// Centered Focus Mode framing (shifted visually left via frustum viewOffset when right panel is visible)
const FOCUS_CAM_CLOSED: [number, number, number] = [0.22, 0.10, 4.45];
const FOCUS_TARGET_CLOSED: [number, number, number] = [0, 0, 0];

// Camera frames the horizontal bare VHS cassette dead-on around its center pivot
const FOCUS_CAM_BARE_TAPE: [number, number, number] = [0.12, 0.08, 3.15];
const FOCUS_TARGET_BARE_TAPE: [number, number, number] = [0, 0, 0];

// Sharp VC-779E playback stage showcase framing (centered)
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
  wearLevel: number;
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
  wearLevel,
  onDirectSelect,
  onAnchorProject,
}) => {
  const groupRef = useRef<THREE.Group>(null);
  const tmpVec = useRef(new THREE.Vector3());
  const [hovered, setHovered] = useState(false);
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

    // Classic upright Shelf layout (steady — zero mouse parallax)
    const pushOut =
      diff === 0
        ? 0
        : Math.sign(diff) * (inFocusMode ? 1.15 : 0.88) * THREE.MathUtils.clamp(absDiff / 0.65, 0, 1);
    const targetX = diff * 0.46 + pushOut;
    const targetY = easedFocus * 0.08;
    const targetZ = easedFocus * 0.94;

    const targetRotY = THREE.MathUtils.lerp(Math.PI / 2, 0.12, easedFocus);
    const targetRotZ = THREE.MathUtils.lerp(0, 0.02, easedFocus);
    const scaleTarget = THREE.MathUtils.lerp(0.95, 1.07, easedFocus);

    const smooth = 1 - Math.exp(-9.0 * delta);
    g.position.x = THREE.MathUtils.lerp(g.position.x, targetX, smooth);
    g.position.y = THREE.MathUtils.lerp(g.position.y, targetY, smooth);
    g.position.z = THREE.MathUtils.lerp(g.position.z, targetZ, smooth);

    g.rotation.x = THREE.MathUtils.lerp(g.rotation.x, 0, smooth);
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
  const distFromActive = Math.abs(index - activeIndex);
  const loadPriority = isActive ? 12 : Math.max(0, 6 - distFromActive);

  return (
    <group
      ref={groupRef}
      position={[index * 0.46 + (index === 0 ? 0 : Math.sign(index) * 0.88), 0, 0]}
      onPointerOver={(e) => {
        if (focusedId) return;
        e.stopPropagation();
        setHovered(true);
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={(e) => {
        if (focusedId) return;
        e.stopPropagation();
        setHovered(false);
        document.body.style.cursor = 'default';
      }}
    >
      <VhsCaseModel
        entry={entry}
        wearLevel={wearLevel}
        dimmed={shouldDim}
        shelfPeek={!focusedId && isActive && entry.caseStyle === 'slipcase' ? 0.45 : 0}
        useGsap={true}
        textureTier={hovered ? 'full' : 'shelf'}
        loadDetails={hovered}
        loadPriority={loadPriority}
        onSelect={() => {
          if (focusedId) return;
          onDirectSelect(index, isActive);
        }}
      />
      {/* Pure-black shadow receiver right beneath each tape so grounded contact shadows stay OLED-clean */}
      <mesh position={[0, -CASE_H / 2 - 0.008, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[CASE_W + 0.14, CASE_D + 0.14]} />
        <shadowMaterial transparent opacity={0.45} />
      </mesh>
    </group>
  );
};

interface InnerStageProps extends ArchiveStageProps {
  targetScrollRef: React.MutableRefObject<number>;
  scrollRef: React.MutableRefObject<number>;
  edgeDirRef: React.MutableRefObject<-1 | 0 | 1>;
  edgeDepthRef: React.MutableRefObject<number>;
}

const InnerStage: React.FC<InnerStageProps> = ({
  entries,
  activeIndex,
  wearLevel,
  scrollSpeed,
  edgeScrollDisabled,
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
  edgeDirRef,
  edgeDepthRef,
}) => {
  const { camera, gl, size } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const bgGroupRef = useRef<THREE.Group>(null);
  const heroGroupRef = useRef<THREE.Group>(null);
  const lastReportedIdx = useRef(activeIndex);
  const camTween = useRef<gsap.core.Tween | null>(null);
  const tgtTween = useRef<gsap.core.Tween | null>(null);
  const viewOffsetXRef = useRef(0);
  const wasEdgeScrollingRef = useRef(false);

  const focusedEntry = focusedId ? entries.find((e) => e.id === focusedId) || null : null;

  useEffect(() => {
    setRendererAnisotropy(gl);
  }, [gl]);

  useEffect(() => {
    targetScrollRef.current = activeIndex;
    lastReportedIdx.current = activeIndex;
  }, [activeIndex, targetScrollRef]);

  // Clean up frustum view offset on unmount
  useEffect(() => {
    return () => {
      if (camera instanceof THREE.PerspectiveCamera) {
        camera.clearViewOffset();
        camera.updateProjectionMatrix();
      }
    };
  }, [camera]);

  // Camera choreography: Browse Shelf -> Focus Box (left-shifted via frustum offset) -> Bare Cassette -> Sharp VC-779E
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
      duration: focusedEntry ? 0.78 : 0.72,
      ease: 'power3.inOut',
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
    } else if (!focusedEntry) {
      camera.lookAt(target[0], target[1], target[2]);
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
    const delta = Math.min(rawDelta, 0.05);

    // Smooth frustum principal-point shift so focused VHS sits left-of-center opposite the video player
    // while OrbitControls rotates 100% around the object's exact center axis!
    if (camera instanceof THREE.PerspectiveCamera) {
      const wantRightColumnOffset =
        Boolean(focusedEntry) && vcrPhase === 'idle' && !zoomZone && size.width >= 900;
      const targetOffsetX = wantRightColumnOffset ? size.width * 0.175 : 0;
      const prevOffset = viewOffsetXRef.current;
      const nextOffset = THREE.MathUtils.lerp(
        prevOffset,
        targetOffsetX,
        1 - Math.exp(-7.5 * delta)
      );
      viewOffsetXRef.current = Math.abs(nextOffset - targetOffsetX) < 0.4 ? targetOffsetX : nextOffset;

      if (Math.abs(viewOffsetXRef.current - prevOffset) > 0.05) {
        if (Math.abs(viewOffsetXRef.current) < 0.5) {
          camera.clearViewOffset();
        } else {
          camera.setViewOffset(
            size.width,
            size.height,
            viewOffsetXRef.current,
            0,
            size.width,
            size.height
          );
        }
        camera.updateProjectionMatrix();
      }
    }

    if (focusedEntry) {
      wasEdgeScrollingRef.current = false;
      return;
    }

    const maxIdx = Math.max(0, entries.length - 1);

    if (edgeDirRef.current !== 0 && !edgeScrollDisabled && entries.length > 1) {
      const speedMult = THREE.MathUtils.clamp(scrollSpeed ?? 1.0, 0.25, 3.0);
      const d = THREE.MathUtils.clamp(edgeDepthRef.current, 0, 1);
      // Gentle near 15% edge threshold, smoothly faster toward screen boundaries
      const itemsPerSec = (0.45 + 3.1 * (d * d)) * speedMult;
      targetScrollRef.current = THREE.MathUtils.clamp(
        targetScrollRef.current + edgeDirRef.current * itemsPerSec * delta,
        0,
        maxIdx
      );
      wasEdgeScrollingRef.current = true;
    } else if (wasEdgeScrollingRef.current) {
      wasEdgeScrollingRef.current = false;
      const snapped = THREE.MathUtils.clamp(Math.round(targetScrollRef.current), 0, maxIdx);
      targetScrollRef.current = snapped;
      if (snapped !== lastReportedIdx.current && entries.length > 0) {
        lastReportedIdx.current = snapped;
        playShelfTick();
        onActiveIndexChange(snapped);
      }
    }

    targetScrollRef.current = THREE.MathUtils.clamp(targetScrollRef.current, -0.15, maxIdx + 0.15);

    scrollRef.current = THREE.MathUtils.lerp(
      scrollRef.current,
      targetScrollRef.current,
      1 - Math.exp(-8.5 * delta)
    );

    const rounded = THREE.MathUtils.clamp(Math.round(scrollRef.current), 0, maxIdx);
    if (rounded !== lastReportedIdx.current && entries.length > 0) {
      lastReportedIdx.current = rounded;
      playShelfTick();
      onActiveIndexChange(rounded);
    }

    camera.lookAt(
      DEFAULT_BROWSE_TARGET[0],
      DEFAULT_BROWSE_TARGET[1],
      DEFAULT_BROWSE_TARGET[2]
    );
  });

  const handleDirectSelect = (index: number, enterFocusIfActive: boolean) => {
    if (enterFocusIfActive && entries[index]) {
      onEnterFocus(entries[index]);
    } else {
      targetScrollRef.current = index;
      lastReportedIdx.current = index;
      playShelfTick();
      onActiveIndexChange(index);
    }
  };

  const cancelCamTweens = () => {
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
            wearLevel={wearLevel}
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
            textureTier="full"
            loadDetails={true}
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
  const wheelSnapTimer = useRef<number | null>(null);
  const edgeDirRef = useRef<-1 | 0 | 1>(0);
  const edgeDepthRef = useRef(0);
  const isDraggingRef = useRef(false);
  const [hoveredEdge, setHoveredEdge] = useState<'left' | 'right' | null>(null);
  const [docHidden, setDocHidden] = useState(
    () => typeof document !== 'undefined' && document.visibilityState === 'hidden'
  );

  const maxDpr =
    typeof window !== 'undefined' && window.screen?.width >= 3000 ? 2 : 1.5;

  useEffect(() => {
    const clamped = Math.max(0, Math.min(props.entries.length - 1, props.activeIndex));
    targetScrollRef.current = clamped;
  }, [props.activeIndex, props.entries.length]);

  useEffect(() => {
    if (props.focusedId || props.edgeScrollDisabled || props.entries.length <= 1) {
      edgeDirRef.current = 0;
      edgeDepthRef.current = 0;
      setHoveredEdge((prev) => (prev === null ? prev : null));
    }
  }, [props.focusedId, props.edgeScrollDisabled, props.entries.length]);

  useEffect(() => {
    const resetEdge = () => {
      edgeDirRef.current = 0;
      edgeDepthRef.current = 0;
      isDraggingRef.current = false;
      setHoveredEdge((prev) => (prev === null ? prev : null));
    };
    const handleVis = () => {
      const hidden = document.visibilityState === 'hidden';
      setDocHidden(hidden);
      if (hidden) resetEdge();
    };
    const handlePointerUp = () => {
      isDraggingRef.current = false;
    };
    document.addEventListener('visibilitychange', handleVis);
    window.addEventListener('blur', resetEdge);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      document.removeEventListener('visibilitychange', handleVis);
      window.removeEventListener('blur', resetEdge);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (
      props.focusedId ||
      props.edgeScrollDisabled ||
      props.entries.length <= 1 ||
      isDraggingRef.current ||
      e.buttons !== 0
    ) {
      if (edgeDirRef.current !== 0) {
        edgeDirRef.current = 0;
        edgeDepthRef.current = 0;
        setHoveredEdge((prev) => (prev === null ? prev : null));
      }
      return;
    }

    if (
      e.target instanceof Element &&
      e.target.closest('button, a, input, select, textarea, [data-scroll-isolated]')
    ) {
      if (edgeDirRef.current !== 0) {
        edgeDirRef.current = 0;
        edgeDepthRef.current = 0;
        setHoveredEdge((prev) => (prev === null ? prev : null));
      }
      return;
    }

    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const relX = (e.clientX - rect.left) / rect.width;

    if (relX >= 0 && relX < 0.15) {
      edgeDirRef.current = -1;
      edgeDepthRef.current = THREE.MathUtils.clamp((0.15 - relX) / 0.15, 0, 1);
      setHoveredEdge((prev) => (prev === 'left' ? prev : 'left'));
    } else if (relX > 0.85 && relX <= 1) {
      edgeDirRef.current = 1;
      edgeDepthRef.current = THREE.MathUtils.clamp((relX - 0.85) / 0.15, 0, 1);
      setHoveredEdge((prev) => (prev === 'right' ? prev : 'right'));
    } else if (edgeDirRef.current !== 0) {
      edgeDirRef.current = 0;
      edgeDepthRef.current = 0;
      setHoveredEdge((prev) => (prev === null ? prev : null));
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (props.focusedId || props.edgeScrollDisabled || props.entries.length === 0) return;
    if (e.target instanceof Element && e.target.closest('[data-scroll-isolated]')) return;
    const speed = THREE.MathUtils.clamp(props.scrollSpeed ?? 1.0, 0.25, 3.0);
    const rawDelta = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    const step = THREE.MathUtils.clamp((rawDelta / 180) * speed, -2.5, 2.5);
    const maxIdx = Math.max(0, props.entries.length - 1);
    targetScrollRef.current = THREE.MathUtils.clamp(targetScrollRef.current + step, 0, maxIdx);

    if (wheelSnapTimer.current) window.clearTimeout(wheelSnapTimer.current);
    wheelSnapTimer.current = window.setTimeout(() => {
      const snapped = THREE.MathUtils.clamp(Math.round(targetScrollRef.current), 0, maxIdx);
      targetScrollRef.current = snapped;
      props.onActiveIndexChange(snapped);
    }, 150);
  };

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full touch-none bg-[#000000]"
      onWheel={handleWheel}
      onPointerMove={handlePointerMove}
      onPointerDown={(e) => {
        if (e.button === 0) {
          isDraggingRef.current = true;
          edgeDirRef.current = 0;
          edgeDepthRef.current = 0;
          setHoveredEdge(null);
        }
      }}
      onPointerLeave={() => {
        isDraggingRef.current = false;
        edgeDirRef.current = 0;
        edgeDepthRef.current = 0;
        setHoveredEdge(null);
      }}
      onContextMenu={(e) => {
        if (props.focusedId) {
          e.preventDefault();
          props.onRightClickStepBack();
        }
      }}
    >
      {/* Ultra-subtle non-blocking feathered glow only while actively hovering outer 15% edge zones */}
      {!props.focusedId && !props.edgeScrollDisabled && hoveredEdge === 'left' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 z-10 w-[10vw] transition-opacity duration-300"
          style={{
            background:
              'linear-gradient(to right, rgba(245, 166, 74, 0.085), rgba(245, 166, 74, 0.015) 55%, transparent 100%)',
          }}
        />
      )}
      {!props.focusedId && !props.edgeScrollDisabled && hoveredEdge === 'right' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 z-10 w-[10vw] transition-opacity duration-300"
          style={{
            background:
              'linear-gradient(to left, rgba(245, 166, 74, 0.085), rgba(245, 166, 74, 0.015) 55%, transparent 100%)',
          }}
        />
      )}

      <Canvas
        shadows="soft"
        frameloop={docHidden ? 'never' : 'always'}
        dpr={[1, maxDpr]}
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
          edgeDirRef={edgeDirRef}
          edgeDepthRef={edgeDepthRef}
        />
      </Canvas>
    </div>
  );
};
