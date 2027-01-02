import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import gsap from 'gsap';
import * as THREE from 'three';
import type { TextZoomZone, VhsEntry } from '../../types/vhs';
import { setRendererAnisotropy } from '../../utils/textureCache';
import { playShelfTick } from '../../utils/soundFx';
import { CD_CASE_D, CD_CASE_H, CD_CASE_W, CdJewelCaseModel } from './CdJewelCaseModel';
import { StudioLighting, type LightingSceneMode } from './StudioLighting';
import { VcrModel } from './VcrModel';
import { CASE_D, CASE_H, CASE_W, VhsCaseModel } from './VhsCaseModel';

export type VcrPhase = 'idle' | 'eject' | 'align' | 'insert' | 'playing';
export type CdFocusView = 'corner' | 'case';

export interface ArchiveStageProps {
  entries: VhsEntry[];
  activeIndex: number;
  wearLevel: number;
  /** Wheel & drag scroll velocity multiplier (0.25x to 3.0x, default 1.0x) */
  scrollSpeed?: number;
  /** Disable shelf navigation/auto-scroll when overlays/modals or Focus Mode are active */
  edgeScrollDisabled?: boolean;
  /** null = Browse Shelf mode, string = Focus Mode on that entry ID */
  focusedId: string | null;
  /** 0 = closed, 1 = open flap/lid, 2 = box exited & bare tape/disc centered */
  focusStep: 0 | 1 | 2;
  /** Active text zoom zone (null = centered Focus view) */
  zoomZone: TextZoomZone | null;
  /** VCR insert-to-play choreography phase */
  vcrPhase: VcrPhase;
  /** CD Focus presentation mode: spinning CD in bottom-right corner over music video vs centered 360° jewel case */
  cdFocusView?: CdFocusView;
  /** True while CD music video / spin motor is running */
  cdPlaying?: boolean;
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
  onToggleCdInspectView?: () => void;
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

// CD Corner Spin & 360° Jewel Case inspection framing
const CD_CORNER_CAM: [number, number, number] = [0, 0, 5.45];
const CD_CASE_CAM_CLOSED: [number, number, number] = [0.08, 0.06, 3.85];
const CD_CASE_CAM_OPEN: [number, number, number] = [0.0, 0.05, 4.35];
const CD_CASE_TARGET_OPEN: [number, number, number] = [-0.24, 0, 0];
const CD_BARE_DISC_CAM: [number, number, number] = [0.06, 0.04, 2.75];

// Sharp VC-779E playback stage showcase framing (centered)
const VCR_CAM: [number, number, number] = [0.16, 0.28, 5.55];
const VCR_TARGET: [number, number, number] = [0, -0.58, 0.18];

// Shelf render window on each side of active item (29 items max even on ultrawide 32:9 monitors)
const SHELF_WINDOW_RADIUS = 14;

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
  discLabel: { pos: [0.0, 0.0, 1.9], target: [0, 0, 0] },
};

const CD_TEXT_ZONE_VIEWS: Partial<
  Record<TextZoomZone, { pos: [number, number, number]; target: [number, number, number] }>
> = {
  frontTitle: { pos: [-0.4, 0.0, 2.25], target: [-0.55, 0, 0] },
  backSynopsis: { pos: [0.0, 0.0, -2.25], target: [0, 0, 0] },
  spineText: { pos: [-2.2, 0.02, 0.25], target: [-0.68, 0, 0] },
  discLabel: { pos: [0.04, 0.02, 1.88], target: [0, 0, 0] },
};

interface RowItemProps {
  entry: VhsEntry;
  index: number;
  isActive: boolean;
  loadPriority: number;
  isHiddenAsHero: boolean;
  focusedId: string | null;
  scrollRef: React.MutableRefObject<number>;
  canHoverVisualRef: React.MutableRefObject<() => boolean>;
  wearLevel: number;
  onDirectSelect: (index: number, enterFocusIfActive: boolean) => void;
  onHoverSelect: (index: number) => void;
  onAnchorProject?: (worldPos: THREE.Vector3) => void;
}

const RowItem: React.FC<RowItemProps> = memo(
  ({
    entry,
    index,
    isActive,
    loadPriority,
    isHiddenAsHero,
    focusedId,
    scrollRef,
    canHoverVisualRef,
    wearLevel,
    onDirectSelect,
    onHoverSelect,
    onAnchorProject,
  }) => {
    const groupRef = useRef<THREE.Group>(null);
    const tmpVec = useRef(new THREE.Vector3());
    const [hovered, setHovered] = useState(false);
    const isCd = entry.mediaType === 'cd';

    useFrame((_, rawDelta) => {
      const delta = Math.min(rawDelta, 0.05);
      const g = groupRef.current;
      if (!g) return;

      const diff = index - scrollRef.current;
      const absDiff = Math.abs(diff);
      const focus = THREE.MathUtils.clamp(1 - absDiff / 0.75, 0, 1);
      const easedFocus = focus * focus * (3 - 2 * focus);
      const inFocusMode = Boolean(focusedId);

      // Upright Shelf layout tuned cleanly for both VHS sleeves and sleek CD jewel cases
      const pitch = isCd ? 0.31 : 0.46;
      const pushOut =
        diff === 0
          ? 0
          : Math.sign(diff) *
            (inFocusMode ? 1.15 : isCd ? 1.02 : 0.88) *
            THREE.MathUtils.clamp(absDiff / 0.65, 0, 1);
      const targetX = diff * pitch + pushOut;
      const targetY = easedFocus * 0.08;
      const targetZ = easedFocus * (isCd ? 1.08 : 0.94);

      const targetRotY = THREE.MathUtils.lerp(Math.PI / 2, isCd ? 0.16 : 0.12, easedFocus);
      const targetRotZ = THREE.MathUtils.lerp(0, 0.015, easedFocus);
      const scaleTarget = THREE.MathUtils.lerp(isCd ? 0.96 : 0.95, isCd ? 1.14 : 1.07, easedFocus);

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
        tmpVec.current.set(
          (isCd ? CD_CASE_W : CASE_W) * 0.44,
          (isCd ? CD_CASE_H : CASE_H) * 0.40,
          (isCd ? CD_CASE_D : CASE_D) * 0.55
        );
        g.localToWorld(tmpVec.current);
        onAnchorProject(tmpVec.current);
      }
    });

    if (isHiddenAsHero) return null;

    const shouldDim = Boolean(focusedId) || !isActive;

    return (
      <group
        ref={groupRef}
        position={[index * (isCd ? 0.31 : 0.46) + (index === 0 ? 0 : Math.sign(index) * (isCd ? 1.02 : 0.88)), 0, 0]}
        onPointerOver={(e) => {
          if (focusedId) return;
          e.stopPropagation();
          if (canHoverVisualRef.current()) {
            setHovered(true);
            document.body.style.cursor = 'pointer';
          }
          onHoverSelect(index);
        }}
        onPointerOut={(e) => {
          if (focusedId) return;
          e.stopPropagation();
          setHovered(false);
          document.body.style.cursor = 'default';
        }}
      >
        {isCd ? (
          <CdJewelCaseModel
            entry={entry}
            wearLevel={wearLevel}
            dimmed={shouldDim}
            useGsap={true}
            textureTier={hovered || isActive ? 'full' : 'shelf'}
            loadDetails={hovered || isActive}
            loadPriority={loadPriority}
            onSelect={() => {
              if (focusedId) return;
              onDirectSelect(index, isActive);
            }}
          />
        ) : (
          <VhsCaseModel
            entry={entry}
            wearLevel={wearLevel}
            dimmed={shouldDim}
            shelfPeek={!focusedId && isActive && entry.caseStyle === 'slipcase' ? 0.45 : 0}
            useGsap={true}
            textureTier={hovered || isActive ? 'full' : 'shelf'}
            loadDetails={hovered}
            loadPriority={loadPriority}
            cassetteDetail={!focusedId && isActive && entry.caseStyle === 'slipcase' ? 'shelf' : 'none'}
            onSelect={() => {
              if (focusedId) return;
              onDirectSelect(index, isActive);
            }}
          />
        )}
        {/* Pure-black shadow receiver right beneath each item so grounded contact shadows stay OLED-clean */}
        <mesh
          position={[0, -(isCd ? CD_CASE_H : CASE_H) / 2 - 0.008, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
        >
          <planeGeometry args={[(isCd ? CD_CASE_W : CASE_W) + 0.14, (isCd ? CD_CASE_D : CASE_D) + 0.14]} />
          <shadowMaterial transparent opacity={0.45} />
        </mesh>
      </group>
    );
  }
);
RowItem.displayName = 'RowItem';

interface InnerStageProps extends ArchiveStageProps {
  targetScrollRef: React.MutableRefObject<number>;
  scrollRef: React.MutableRefObject<number>;
  lastReportedIdxRef: React.MutableRefObject<number>;
  isDraggingRef: React.MutableRefObject<boolean>;
  edgeDirRef: React.MutableRefObject<-1 | 0 | 1>;
  edgeDepthRef: React.MutableRefObject<number>;
  canHoverVisualRef: React.MutableRefObject<() => boolean>;
  onReportActiveIndex: (idx: number, playTick?: boolean) => void;
  onDirectSelect: (index: number, enterFocusIfActive: boolean) => void;
  onHoverSelect: (index: number) => void;
  onLockHover: (ms: number) => void;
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
  cdFocusView = 'corner',
  cdPlaying = true,
  calloutAnchorRef,
  onCaseClick,
  onCassetteClick,
  onTextZoneClick,
  onEjectVcr,
  onToggleCdInspectView,
  targetScrollRef,
  scrollRef,
  lastReportedIdxRef,
  isDraggingRef,
  edgeDirRef,
  edgeDepthRef,
  canHoverVisualRef,
  onReportActiveIndex,
  onDirectSelect,
  onHoverSelect,
  onLockHover,
}) => {
  const { camera, gl, size } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const bgGroupRef = useRef<THREE.Group>(null);
  const heroGroupRef = useRef<THREE.Group>(null);
  const camTween = useRef<gsap.core.Tween | null>(null);
  const tgtTween = useRef<gsap.core.Tween | null>(null);
  const viewOffsetXRef = useRef(0);
  const viewOffsetYRef = useRef(0);
  const wasEdgeScrollingRef = useRef(false);
  const cdCaseCalloutVec = useMemo(() => new THREE.Vector3(), []);

  const focusedEntry = focusedId ? entries.find((e) => e.id === focusedId) || null : null;
  const isCdFocus = focusedEntry?.mediaType === 'cd';
  const isCdCornerMode = isCdFocus && cdFocusView === 'corner';

  useEffect(() => {
    setRendererAnisotropy(gl);
  }, [gl]);

  // Transparent clear only while focused on a CD (letting the background Music Video render behind the CD / translucent case); strict opaque #000000 everywhere else
  useEffect(() => {
    gl.setClearColor('#000000', isCdFocus ? 0 : 1);
  }, [gl, isCdFocus]);

  // Clean up frustum view offset on unmount
  useEffect(() => {
    return () => {
      if (camera instanceof THREE.PerspectiveCamera) {
        camera.clearViewOffset();
        camera.updateProjectionMatrix();
      }
    };
  }, [camera]);

  // Camera choreography: Browse Shelf -> CD Corner Spin / 360° Jewel Case -> VHS Focus Box -> Sharp VC-779E
  useEffect(() => {
    camTween.current?.kill();
    tgtTween.current?.kill();

    let pos: [number, number, number] = DEFAULT_BROWSE_CAM;
    let target: [number, number, number] = DEFAULT_BROWSE_TARGET;

    if (focusedEntry) {
      if (isCdFocus) {
        if (cdFocusView === 'corner') {
          pos = [...CD_CORNER_CAM];
          target = [0, 0, 0];
        } else if (zoomZone && (CD_TEXT_ZONE_VIEWS[zoomZone] || TEXT_ZONE_VIEWS[zoomZone])) {
          const zView = CD_TEXT_ZONE_VIEWS[zoomZone] || TEXT_ZONE_VIEWS[zoomZone]!;
          pos = [...zView.pos];
          target = [...zView.target];
        } else if (focusStep === 2) {
          pos = [...CD_BARE_DISC_CAM];
          target = [0, 0, 0];
        } else if (focusStep === 1) {
          pos = [...CD_CASE_CAM_OPEN];
          target = [...CD_CASE_TARGET_OPEN];
        } else {
          pos = [...CD_CASE_CAM_CLOSED];
          target = [0, 0, 0];
        }
      } else if (vcrPhase !== 'idle') {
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
      duration: focusedEntry ? 0.72 : 0.72,
      ease: 'power3.inOut',
    });

    if (controlsRef.current) {
      tgtTween.current = gsap.to(controlsRef.current.target, {
        x: target[0],
        y: target[1],
        z: target[2],
        duration: focusedEntry ? 0.72 : 0.72,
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
  }, [focusedEntry, isCdFocus, cdFocusView, focusStep, zoomZone, vcrPhase, camera]);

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

  const handleAnchorProject = useCallback(
    (worldPos: THREE.Vector3) => {
      const el = calloutAnchorRef.current;
      if (!el || focusedEntry) return;
      const projected = worldPos.clone().project(camera);
      const sx = (projected.x * 0.5 + 0.5) * size.width;
      const sy = (-projected.y * 0.5 + 0.5) * size.height;
      el.style.transform = `translate3d(${Math.round(sx)}px, ${Math.round(sy)}px, 0)`;
      el.style.opacity = '1';
    },
    [calloutAnchorRef, camera, focusedEntry, size.height, size.width]
  );

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);

    // Smooth frustum principal-point shift:
    // - VHS Focus: shift tape left-of-center opposite right-hand video player
    // - CD Corner Focus: dock spinning disc cleanly into the bottom-right corner over music video
    // - CD 360° Case Inspect: center cleanly at (0, 0)
    if (camera instanceof THREE.PerspectiveCamera) {
      let targetOffsetX = 0;
      let targetOffsetY = 0;
      if (isCdCornerMode) {
        targetOffsetX = -(size.width >= 900 ? size.width * 0.345 : size.width * 0.285);
        targetOffsetY = -(size.height >= 640 ? size.height * 0.245 : size.height * 0.22);
      } else if (focusedEntry && !isCdFocus && vcrPhase === 'idle' && !zoomZone && size.width >= 900) {
        targetOffsetX = size.width * 0.175;
      }

      const prevX = viewOffsetXRef.current;
      const prevY = viewOffsetYRef.current;
      const rate = 1 - Math.exp(-7.5 * delta);
      const nextX = THREE.MathUtils.lerp(prevX, targetOffsetX, rate);
      const nextY = THREE.MathUtils.lerp(prevY, targetOffsetY, rate);
      viewOffsetXRef.current = Math.abs(nextX - targetOffsetX) < 0.4 ? targetOffsetX : nextX;
      viewOffsetYRef.current = Math.abs(nextY - targetOffsetY) < 0.4 ? targetOffsetY : nextY;

      if (
        Math.abs(viewOffsetXRef.current - prevX) > 0.05 ||
        Math.abs(viewOffsetYRef.current - prevY) > 0.05
      ) {
        if (Math.abs(viewOffsetXRef.current) < 0.5 && Math.abs(viewOffsetYRef.current) < 0.5) {
          camera.clearViewOffset();
        } else {
          camera.setViewOffset(
            size.width,
            size.height,
            viewOffsetXRef.current,
            viewOffsetYRef.current,
            size.width,
            size.height
          );
        }
        camera.updateProjectionMatrix();
      }
    }

    // Project callout anchor dot onto upper-right edge of 3D CD Jewel Case during 360° Case inspection
    if (isCdFocus && cdFocusView === 'case' && !zoomZone && heroGroupRef.current && calloutAnchorRef.current) {
      cdCaseCalloutVec.set(CD_CASE_W * 0.34, CD_CASE_H * 0.26, 0.04);
      heroGroupRef.current.localToWorld(cdCaseCalloutVec);
      cdCaseCalloutVec.project(camera);
      const sx = (cdCaseCalloutVec.x * 0.5 + 0.5) * size.width;
      const sy = (-cdCaseCalloutVec.y * 0.5 + 0.5) * size.height;
      calloutAnchorRef.current.style.transform = `translate3d(${Math.round(sx)}px, ${Math.round(sy)}px, 0)`;
      calloutAnchorRef.current.style.opacity = '1';
    }

    if (focusedEntry) {
      wasEdgeScrollingRef.current = false;
      return;
    }

    const maxIdx = Math.max(0, entries.length - 1);

    if (
      edgeDirRef.current !== 0 &&
      !edgeScrollDisabled &&
      !isDraggingRef.current &&
      entries.length > 1
    ) {
      const speedMult = THREE.MathUtils.clamp(scrollSpeed ?? 1.0, 0.25, 3.0);
      const d = THREE.MathUtils.clamp(edgeDepthRef.current, 0, 1);
      // Gentle near 15% edge threshold, smoothly faster toward screen boundaries
      const itemsPerSec = (0.45 + 3.1 * (d * d)) * speedMult;
      targetScrollRef.current = THREE.MathUtils.clamp(
        targetScrollRef.current + edgeDirRef.current * itemsPerSec * delta,
        0,
        maxIdx
      );
      onLockHover(520);
      wasEdgeScrollingRef.current = true;
    } else if (wasEdgeScrollingRef.current) {
      wasEdgeScrollingRef.current = false;
      const snapped = THREE.MathUtils.clamp(Math.round(targetScrollRef.current), 0, maxIdx);
      targetScrollRef.current = snapped;
      onLockHover(420);
      if (snapped !== lastReportedIdxRef.current && entries.length > 0) {
        onReportActiveIndex(snapped, true);
      }
    }

    targetScrollRef.current = THREE.MathUtils.clamp(targetScrollRef.current, -0.2, maxIdx + 0.2);

    const trackRate = isDraggingRef.current ? 18.0 : 9.2;
    scrollRef.current = THREE.MathUtils.lerp(
      scrollRef.current,
      targetScrollRef.current,
      1 - Math.exp(-trackRate * delta)
    );

    const rounded = THREE.MathUtils.clamp(Math.round(scrollRef.current), 0, maxIdx);
    if (rounded !== lastReportedIdxRef.current && entries.length > 0) {
      onReportActiveIndex(rounded, true);
    }

    camera.lookAt(
      DEFAULT_BROWSE_TARGET[0],
      DEFAULT_BROWSE_TARGET[1],
      DEFAULT_BROWSE_TARGET[2]
    );
  });

  const cancelCamTweens = () => {
    camTween.current?.kill();
    tgtTween.current?.kill();
  };

  const sceneMode: LightingSceneMode = focusedEntry
    ? vcrPhase !== 'idle'
      ? 'vcr'
      : 'focus'
    : 'shelf';

  // Virtualized shelf slice: keep only items within viewport reach mounted for consistent high FPS on 100+ libraries
  const visibleWindowEntries = useMemo(() => {
    const start = Math.max(0, activeIndex - SHELF_WINDOW_RADIUS);
    const end = Math.min(entries.length - 1, activeIndex + SHELF_WINDOW_RADIUS);
    const slice: Array<{ entry: VhsEntry; idx: number }> = [];
    for (let i = start; i <= end; i++) {
      slice.push({ entry: entries[i], idx: i });
    }
    return slice;
  }, [entries, activeIndex]);

  return (
    <>
      <StudioLighting mode={sceneMode} vcrPlaying={vcrPhase === 'playing'} />

      <group ref={bgGroupRef} visible={!focusedEntry}>
        {visibleWindowEntries.map(({ entry, idx }) => {
          const isActive = idx === activeIndex;
          const dist = Math.abs(idx - activeIndex);
          const loadPriority = isActive ? 12 : dist <= 5 ? 6 - dist : 0;
          return (
            <RowItem
              key={entry.id}
              entry={entry}
              index={idx}
              isActive={isActive}
              loadPriority={loadPriority}
              isHiddenAsHero={focusedEntry?.id === entry.id}
              focusedId={focusedId}
              scrollRef={scrollRef}
              canHoverVisualRef={canHoverVisualRef}
              wearLevel={wearLevel}
              onDirectSelect={onDirectSelect}
              onHoverSelect={onHoverSelect}
              onAnchorProject={handleAnchorProject}
            />
          );
        })}
      </group>

      {focusedEntry && (
        <group ref={heroGroupRef}>
          {isCdFocus ? (
            <CdJewelCaseModel
              entry={focusedEntry}
              wearLevel={wearLevel}
              bareDiscOnly={cdFocusView === 'corner'}
              openProgress={focusStep >= 1 ? 1 : 0}
              discExtract={focusStep === 2 ? 1 : 0}
              spinDisc={
                cdFocusView === 'corner'
                  ? Boolean(cdPlaying)
                  : focusStep === 2 || (focusStep >= 1 && Boolean(cdPlaying))
              }
              useGsap={true}
              interactiveFocus={cdFocusView === 'case'}
              textureTier="full"
              loadDetails={true}
              onCaseClick={onCaseClick}
              onDiscClick={cdFocusView === 'corner' ? onToggleCdInspectView : onCassetteClick}
              onTextZoneClick={onTextZoneClick}
            />
          ) : (
            <>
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
                cassetteDetail="full"
                onCaseClick={onCaseClick}
                onCassetteClick={onCassetteClick}
                onTextZoneClick={onTextZoneClick}
              />

              {vcrPhase !== 'idle' && (
                <VcrModel
                  visible={true}
                  doorOpen={vcrPhase === 'align' || vcrPhase === 'insert'}
                  playing={vcrPhase === 'playing'}
                  onEjectClick={onEjectVcr}
                />
              )}
            </>
          )}
        </group>
      )}

      <OrbitControls
        ref={controlsRef}
        enabled={Boolean(focusedEntry) && vcrPhase === 'idle' && !isCdCornerMode}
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
  const lastReportedIdxRef = useRef(props.activeIndex);
  const wheelSnapTimer = useRef<number | null>(null);

  // Unified mouse/wheel/drag cooldown & gesture isolation refs
  const hoverLockedUntilRef = useRef(0);
  const lastPointerMoveTimeRef = useRef(0);
  const lastPointerPosRef = useRef<{ x: number; y: number } | null>(null);
  const suppressClickUntilRef = useRef(0);

  // Click-and-drag scrubbing state
  const isDragCandidateRef = useRef(false);
  const isDraggingRef = useRef(false);
  const dragStartXRef = useRef(0);
  const dragLastXRef = useRef(0);
  const dragDistanceRef = useRef(0);

  // Outer-15% edge hover auto-scroll refs
  const edgeDirRef = useRef<-1 | 0 | 1>(0);
  const edgeDepthRef = useRef(0);
  const [hoveredEdge, setHoveredEdge] = useState<'left' | 'right' | null>(null);

  const [docHidden, setDocHidden] = useState(
    () => typeof document !== 'undefined' && document.visibilityState === 'hidden'
  );

  // Fresh latest props refs so active window drag listeners never go stale
  const entriesLengthRef = useRef(props.entries.length);
  entriesLengthRef.current = props.entries.length;
  const scrollSpeedRef = useRef(props.scrollSpeed ?? 1.0);
  scrollSpeedRef.current = props.scrollSpeed ?? 1.0;
  const onActiveIndexChangeRef = useRef(props.onActiveIndexChange);
  onActiveIndexChangeRef.current = props.onActiveIndexChange;
  const entriesRef = useRef(props.entries);
  entriesRef.current = props.entries;
  const onEnterFocusRef = useRef(props.onEnterFocus);
  onEnterFocusRef.current = props.onEnterFocus;
  const disabledRef = useRef(Boolean(props.focusedId || props.edgeScrollDisabled));
  disabledRef.current = Boolean(props.focusedId || props.edgeScrollDisabled);

  const maxDpr =
    typeof window !== 'undefined' && window.screen?.width >= 3000 ? 2 : 1.5;

  const lockHover = useCallback((durationMs: number) => {
    const until = performance.now() + durationMs;
    if (until > hoverLockedUntilRef.current) {
      hoverLockedUntilRef.current = until;
    }
  }, []);

  const reportActiveIndex = useCallback((idx: number, playTick = true) => {
    const maxIdx = Math.max(0, entriesLengthRef.current - 1);
    const clamped = THREE.MathUtils.clamp(idx, 0, maxIdx);
    if (clamped !== lastReportedIdxRef.current) {
      lastReportedIdxRef.current = clamped;
      if (playTick) playShelfTick();
      onActiveIndexChangeRef.current(clamped);
    }
  }, []);

  const canHoverVisualRef = useRef<() => boolean>(() => false);
  canHoverVisualRef.current = () =>
    !disabledRef.current &&
    !isDraggingRef.current &&
    !isDragCandidateRef.current &&
    edgeDirRef.current === 0 &&
    performance.now() >= hoverLockedUntilRef.current;

  // Synchronize external index changes (keyboard arrows, year scrubber, category switch, Add VHS)
  // without stomping active wheel/drag momentum initiated from inside ArchiveStage
  useEffect(() => {
    const maxIdx = Math.max(0, props.entries.length - 1);
    const clamped = THREE.MathUtils.clamp(props.activeIndex, 0, maxIdx);
    if (clamped !== lastReportedIdxRef.current) {
      lastReportedIdxRef.current = clamped;
      targetScrollRef.current = clamped;
      lockHover(560);
    }
  }, [props.activeIndex, props.entries.length, lockHover]);

  useEffect(() => {
    if (props.focusedId || props.edgeScrollDisabled || props.entries.length <= 1) {
      edgeDirRef.current = 0;
      edgeDepthRef.current = 0;
      isDragCandidateRef.current = false;
      isDraggingRef.current = false;
      document.body.style.cursor = 'default';
      setHoveredEdge((prev) => (prev === null ? prev : null));
    }
  }, [props.focusedId, props.edgeScrollDisabled, props.entries.length]);

  useEffect(() => {
    const resetAllNav = () => {
      edgeDirRef.current = 0;
      edgeDepthRef.current = 0;
      isDragCandidateRef.current = false;
      isDraggingRef.current = false;
      document.body.style.cursor = 'default';
      setHoveredEdge((prev) => (prev === null ? prev : null));
    };
    const handleVis = () => {
      const hidden = document.visibilityState === 'hidden';
      setDocHidden(hidden);
      if (hidden) resetAllNav();
    };
    document.addEventListener('visibilitychange', handleVis);
    window.addEventListener('blur', resetAllNav);
    return () => {
      document.removeEventListener('visibilitychange', handleVis);
      window.removeEventListener('blur', resetAllNav);
      if (wheelSnapTimer.current) window.clearTimeout(wheelSnapTimer.current);
      document.body.style.cursor = 'default';
    };
  }, []);

  // Unified click-and-drag scrubbing across window so dragging past edges stays fluid
  useEffect(() => {
    const handleWindowMove = (ev: PointerEvent) => {
      if (!isDragCandidateRef.current) return;
      if (disabledRef.current || entriesLengthRef.current <= 1) {
        isDragCandidateRef.current = false;
        isDraggingRef.current = false;
        document.body.style.cursor = 'default';
        return;
      }

      const dx = ev.clientX - dragLastXRef.current;
      dragLastXRef.current = ev.clientX;
      const totalMove = Math.abs(ev.clientX - dragStartXRef.current);
      if (totalMove > dragDistanceRef.current) {
        dragDistanceRef.current = totalMove;
      }

      if (!isDraggingRef.current && dragDistanceRef.current > 5) {
        isDraggingRef.current = true;
        document.body.style.cursor = 'grabbing';
        edgeDirRef.current = 0;
        edgeDepthRef.current = 0;
        setHoveredEdge((prev) => (prev === null ? prev : null));
        if (wheelSnapTimer.current) {
          window.clearTimeout(wheelSnapTimer.current);
          wheelSnapTimer.current = null;
        }
      }

      if (isDraggingRef.current) {
        const now = performance.now();
        lockHover(600);
        const maxIdx = Math.max(0, entriesLengthRef.current - 1);
        const width = containerRef.current?.clientWidth || window.innerWidth || 1280;
        const speedMult = THREE.MathUtils.clamp(scrollSpeedRef.current, 0.25, 3.0);
        const pxPerTape = Math.max(85, Math.min(160, width * 0.11)) / Math.sqrt(speedMult);

        targetScrollRef.current = THREE.MathUtils.clamp(
          targetScrollRef.current - dx / pxPerTape,
          -0.2,
          maxIdx + 0.2
        );

        const nextIdx = THREE.MathUtils.clamp(Math.round(targetScrollRef.current), 0, maxIdx);
        reportActiveIndex(nextIdx, true);
        void now;
      }
    };

    const handleWindowUp = () => {
      if (!isDragCandidateRef.current && !isDraggingRef.current) return;
      const didScrub = isDraggingRef.current || dragDistanceRef.current > 6;
      isDragCandidateRef.current = false;
      isDraggingRef.current = false;
      dragDistanceRef.current = 0;
      document.body.style.cursor = 'default';

      if (didScrub) {
        const now = performance.now();
        suppressClickUntilRef.current = now + 220;
        lockHover(600);
        const maxIdx = Math.max(0, entriesLengthRef.current - 1);
        const snapped = THREE.MathUtils.clamp(Math.round(targetScrollRef.current), 0, maxIdx);
        targetScrollRef.current = snapped;
        reportActiveIndex(snapped, false);
      }
    };

    window.addEventListener('pointermove', handleWindowMove, { passive: true });
    window.addEventListener('pointerup', handleWindowUp);
    window.addEventListener('pointercancel', handleWindowUp);
    return () => {
      window.removeEventListener('pointermove', handleWindowMove);
      window.removeEventListener('pointerup', handleWindowUp);
      window.removeEventListener('pointercancel', handleWindowUp);
    };
  }, [lockHover, reportActiveIndex]);

  const handleDirectSelect = useCallback(
    (index: number, enterFocusIfActive: boolean) => {
      if (performance.now() < suppressClickUntilRef.current) return;
      const entry = entriesRef.current[index];
      if (!entry) return;

      if (enterFocusIfActive) {
        onEnterFocusRef.current(entry);
      } else {
        lockHover(560);
        targetScrollRef.current = index;
        reportActiveIndex(index, true);
      }
    },
    [lockHover, reportActiveIndex]
  );

  const handleHoverSelect = useCallback(
    (index: number) => {
      const now = performance.now();
      if (
        disabledRef.current ||
        isDraggingRef.current ||
        isDragCandidateRef.current ||
        edgeDirRef.current !== 0 ||
        now < hoverLockedUntilRef.current ||
        now - lastPointerMoveTimeRef.current > 260 ||
        Math.abs(targetScrollRef.current - scrollRef.current) > 0.16
      ) {
        return;
      }
      if (index === lastReportedIdxRef.current) return;
      // Short hysteresis lock prevents adjacent neighbor ping-pong as hovered tape glides forward
      lockHover(260);
      targetScrollRef.current = index;
      reportActiveIndex(index, true);
    },
    [lockHover, reportActiveIndex]
  );

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const prevPos = lastPointerPosRef.current;
    const movedDist = prevPos
      ? Math.hypot(e.clientX - prevPos.x, e.clientY - prevPos.y)
      : 10;
    if (movedDist >= 2) {
      lastPointerPosRef.current = { x: e.clientX, y: e.clientY };
      lastPointerMoveTimeRef.current = performance.now();
    }

    if (
      props.focusedId ||
      props.edgeScrollDisabled ||
      props.entries.length <= 1 ||
      isDraggingRef.current ||
      isDragCandidateRef.current ||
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
      lockHover(520);
      setHoveredEdge((prev) => (prev === 'left' ? prev : 'left'));
    } else if (relX > 0.85 && relX <= 1) {
      edgeDirRef.current = 1;
      edgeDepthRef.current = THREE.MathUtils.clamp((relX - 0.85) / 0.15, 0, 1);
      lockHover(520);
      setHoveredEdge((prev) => (prev === 'right' ? prev : 'right'));
    } else if (edgeDirRef.current !== 0) {
      edgeDirRef.current = 0;
      edgeDepthRef.current = 0;
      lockHover(420);
      setHoveredEdge((prev) => (prev === null ? prev : null));
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (props.focusedId || props.edgeScrollDisabled || props.entries.length === 0) return;
    if (e.target instanceof Element && e.target.closest('[data-scroll-isolated]')) return;

    lockHover(560);
    const speed = THREE.MathUtils.clamp(props.scrollSpeed ?? 1.0, 0.25, 3.0);
    const rawDelta = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    const step = THREE.MathUtils.clamp((rawDelta / 180) * speed, -2.5, 2.5);
    const maxIdx = Math.max(0, props.entries.length - 1);
    targetScrollRef.current = THREE.MathUtils.clamp(targetScrollRef.current + step, -0.15, maxIdx + 0.15);

    const immediateIdx = THREE.MathUtils.clamp(Math.round(targetScrollRef.current), 0, maxIdx);
    reportActiveIndex(immediateIdx, true);

    if (wheelSnapTimer.current) window.clearTimeout(wheelSnapTimer.current);
    wheelSnapTimer.current = window.setTimeout(() => {
      const snapped = THREE.MathUtils.clamp(Math.round(targetScrollRef.current), 0, maxIdx);
      targetScrollRef.current = snapped;
      lockHover(360);
      reportActiveIndex(snapped, true);
    }, 130);
  };

  const focusedIsCd = Boolean(
    props.focusedId && props.entries.find((e) => e.id === props.focusedId)?.mediaType === 'cd'
  );

  return (
    <div
      ref={containerRef}
      className={[
        'relative z-10 h-full w-full touch-none select-none',
        focusedIsCd ? 'bg-transparent' : 'bg-[#000000]',
      ].join(' ')}
      onWheel={handleWheel}
      onPointerMove={handlePointerMove}
      onPointerDown={(e) => {
        if (e.button !== 0 || props.focusedId || props.edgeScrollDisabled || props.entries.length <= 1) {
          return;
        }
        if (
          e.target instanceof Element &&
          e.target.closest('button, a, input, select, textarea, [data-scroll-isolated]')
        ) {
          return;
        }
        isDragCandidateRef.current = true;
        isDraggingRef.current = false;
        dragStartXRef.current = e.clientX;
        dragLastXRef.current = e.clientX;
        dragDistanceRef.current = 0;
        edgeDirRef.current = 0;
        edgeDepthRef.current = 0;
        setHoveredEdge(null);
      }}
      onPointerLeave={() => {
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
          alpha: true,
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
          lastReportedIdxRef={lastReportedIdxRef}
          isDraggingRef={isDraggingRef}
          edgeDirRef={edgeDirRef}
          edgeDepthRef={edgeDepthRef}
          canHoverVisualRef={canHoverVisualRef}
          onReportActiveIndex={reportActiveIndex}
          onDirectSelect={handleDirectSelect}
          onHoverSelect={handleHoverSelect}
          onLockHover={lockHover}
        />
      </Canvas>
    </div>
  );
};
