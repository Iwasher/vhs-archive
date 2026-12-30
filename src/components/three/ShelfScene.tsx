import React, { useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { VhsEntry } from '../../types/vhs';
import { setRendererAnisotropy } from '../../utils/textureCache';
import { StudioLighting } from './StudioLighting';
import { VhsCaseModel } from './VhsCaseModel';

interface ShelfSceneProps {
  entries: VhsEntry[];
  activeIndex: number;
  wearLevel: number;
  enableParallax: boolean;
  onActiveIndexChange: (index: number) => void;
  onInspect: (entry: VhsEntry) => void;
}

const SPINE_SPACING = 0.50;
const HERO_GAP = 0.92;

interface ShelfItemProps {
  entry: VhsEntry;
  index: number;
  isActive: boolean;
  scrollRef: React.MutableRefObject<number>;
  mouseRef: React.MutableRefObject<{ x: number; y: number }>;
  wearLevel: number;
  enableParallax: boolean;
  totalCount: number;
  onClickItem: (index: number, isCentered: boolean) => void;
}

const ShelfItem: React.FC<ShelfItemProps> = ({
  entry,
  index,
  isActive,
  scrollRef,
  mouseRef,
  wearLevel,
  enableParallax,
  onClickItem,
}) => {
  const groupRef = useRef<THREE.Group>(null);
  const innerTiltRef = useRef<THREE.Group>(null);
  const peekRef = useRef(0);
  const hoverRef = useRef(false);

  // For ultra-smooth 60fps focus animation without React re-renders, we animate position/rotation in useFrame
  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const g = groupRef.current;
    if (!g) return;

    const diff = index - scrollRef.current;
    const absDiff = Math.abs(diff);

    // Smooth focus bell curve: 1 when dead-center, 0 when >= 1 tape away
    const focus = THREE.MathUtils.clamp(1 - absDiff / 0.85, 0, 1);
    const easedFocus = focus * focus * (3 - 2 * focus);

    // Dynamic horizontal spacing pushes adjacent spines cleanly away from the hero front cover
    const sign = diff === 0 ? 0 : Math.sign(diff);
    const pushOut = sign * HERO_GAP * THREE.MathUtils.clamp(absDiff / 0.72, 0, 1);
    const targetX = diff * SPINE_SPACING + pushOut;

    const hoverLift = hoverRef.current ? 0.08 * (1 - easedFocus * 0.5) : 0;
    const targetY = easedFocus * 0.04 + hoverLift;
    const targetZ = easedFocus * 0.86 + (hoverRef.current ? 0.14 : 0);

    // Rotate from spine-facing (PI/2) to heroic slight angled front-cover showcase (0.14 rad)
    const heroRotY = entry.caseStyle === 'slipcase' ? 0.14 : 0.18;
    const spineRotY = Math.PI / 2;
    const parallaxX = enableParallax ? mouseRef.current.y * 0.06 * (0.35 + easedFocus * 0.65) : 0;
    const parallaxY = enableParallax ? mouseRef.current.x * 0.12 * (0.35 + easedFocus * 0.65) : 0;

    const targetRotY = THREE.MathUtils.lerp(spineRotY, heroRotY, easedFocus) + parallaxY;
    const targetRotZ = THREE.MathUtils.lerp(0, 0.032, easedFocus);
    const targetRotX = parallaxX;

    const smooth = 1 - Math.exp(-10 * delta);
    g.position.x = THREE.MathUtils.lerp(g.position.x, targetX, smooth);
    g.position.y = THREE.MathUtils.lerp(g.position.y, targetY, smooth);
    g.position.z = THREE.MathUtils.lerp(g.position.z, targetZ, smooth);

    g.rotation.y = THREE.MathUtils.lerp(g.rotation.y, targetRotY, smooth);
    g.rotation.z = THREE.MathUtils.lerp(g.rotation.z, targetRotZ, smooth);
    g.rotation.x = THREE.MathUtils.lerp(g.rotation.x, targetRotX, smooth);

    const scaleTarget = THREE.MathUtils.lerp(0.95, 1.07, easedFocus);
    const s = THREE.MathUtils.lerp(g.scale.x, scaleTarget, smooth);
    g.scale.setScalar(s);

    peekRef.current = THREE.MathUtils.lerp(peekRef.current, easedFocus, smooth);
  });

  return (
    <group
      ref={groupRef}
      position={[index * SPINE_SPACING, 0, 0]}
      rotation={[0, Math.PI / 2, 0]}
      onPointerOver={(e) => {
        e.stopPropagation();
        hoverRef.current = true;
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        hoverRef.current = false;
        document.body.style.cursor = 'default';
      }}
    >
      <group ref={innerTiltRef}>
        <VhsCaseModel
          entry={entry}
          wearLevel={wearLevel}
          shelfPeek={isActive && entry.caseStyle === 'slipcase' ? 1 : 0}
          useGsap={true}
          onSelect={() => onClickItem(index, Math.abs(index - scrollRef.current) < 0.42)}
        />
      </group>
    </group>
  );
};

interface InnerShelfProps {
  entries: VhsEntry[];
  activeIndex: number;
  wearLevel: number;
  enableParallax: boolean;
  onActiveIndexChange: (index: number) => void;
  onInspect: (entry: VhsEntry) => void;
  targetScrollRef: React.MutableRefObject<number>;
  scrollRef: React.MutableRefObject<number>;
  mouseRef: React.MutableRefObject<{ x: number; y: number }>;
  isDraggingRef: React.MutableRefObject<boolean>;
}

const InnerShelf: React.FC<InnerShelfProps> = ({
  entries,
  activeIndex,
  wearLevel,
  enableParallax,
  onActiveIndexChange,
  onInspect,
  targetScrollRef,
  scrollRef,
  mouseRef,
  isDraggingRef,
}) => {
  const { gl } = useThree();
  const rigRef = useRef<THREE.Group>(null);
  const lastReportedIdx = useRef(activeIndex);

  useEffect(() => {
    setRendererAnisotropy(gl);
  }, [gl]);

  useEffect(() => {
    targetScrollRef.current = activeIndex;
    lastReportedIdx.current = activeIndex;
  }, [activeIndex, targetScrollRef]);

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const maxIdx = Math.max(0, entries.length - 1);
    targetScrollRef.current = THREE.MathUtils.clamp(targetScrollRef.current, -0.2, maxIdx + 0.2);

    // Smooth inertia damping
    const damping = isDraggingRef.current ? 16 : 7.5;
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

    // Subtle whole-shelf camera perspective parallax
    if (rigRef.current) {
      const targetRx = enableParallax ? mouseRef.current.y * 0.025 : 0;
      const targetRy = enableParallax ? mouseRef.current.x * 0.035 : 0;
      const smooth = 1 - Math.exp(-5 * delta);
      rigRef.current.rotation.x = THREE.MathUtils.lerp(rigRef.current.rotation.x, targetRx, smooth);
      rigRef.current.rotation.y = THREE.MathUtils.lerp(rigRef.current.rotation.y, targetRy, smooth);
    }
  });

  const handleClickItem = (index: number, isCentered: boolean) => {
    if (isDraggingRef.current) return;
    if (isCentered && entries[index]) {
      onInspect(entries[index]);
    } else {
      targetScrollRef.current = index;
      lastReportedIdx.current = index;
      onActiveIndexChange(index);
    }
  };

  return (
    <>
      <StudioLighting mode="shelf" />
      <group ref={rigRef} position={[0, -0.04, 0]}>
        {entries.map((entry, idx) => (
          <ShelfItem
            key={entry.id}
            entry={entry}
            index={idx}
            isActive={idx === activeIndex}
            scrollRef={scrollRef}
            mouseRef={mouseRef}
            wearLevel={wearLevel}
            enableParallax={enableParallax}
            totalCount={entries.length}
            onClickItem={handleClickItem}
          />
        ))}
      </group>
    </>
  );
};

export const ShelfScene: React.FC<ShelfSceneProps> = ({
  entries,
  activeIndex,
  wearLevel,
  enableParallax,
  onActiveIndexChange,
  onInspect,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const targetScrollRef = useRef(activeIndex);
  const scrollRef = useRef(activeIndex);
  const mouseRef = useRef({ x: 0, y: 0 });
  const isDraggingRef = useRef(false);
  const dragStartRef = useRef({ x: 0, scroll: 0, moved: false });
  const wheelSnapTimer = useRef<number | null>(null);

  useEffect(() => {
    const clamped = Math.max(0, Math.min(entries.length - 1, activeIndex));
    targetScrollRef.current = clamped;
  }, [activeIndex, entries.length]);

  // Smooth wheel vertical-to-horizontal scrolling with snap settle
  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (entries.length === 0) return;
    const rawDelta = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    const step = THREE.MathUtils.clamp(rawDelta / 220, -1.35, 1.35);
    const maxIdx = Math.max(0, entries.length - 1);
    targetScrollRef.current = THREE.MathUtils.clamp(targetScrollRef.current + step, 0, maxIdx);

    if (wheelSnapTimer.current) window.clearTimeout(wheelSnapTimer.current);
    wheelSnapTimer.current = window.setTimeout(() => {
      targetScrollRef.current = THREE.MathUtils.clamp(
        Math.round(targetScrollRef.current),
        0,
        maxIdx
      );
    }, 180);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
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
    if (e.buttons === 1 && entries.length > 0) {
      const dx = e.clientX - dragStartRef.current.x;
      if (Math.abs(dx) > 8) {
        isDraggingRef.current = true;
        dragStartRef.current.moved = true;
        const maxIdx = Math.max(0, entries.length - 1);
        targetScrollRef.current = THREE.MathUtils.clamp(
          dragStartRef.current.scroll - dx / 180,
          0,
          maxIdx
        );
      }
    }
  };

  const handlePointerUp = () => {
    if (dragStartRef.current.moved && entries.length > 0) {
      const maxIdx = Math.max(0, entries.length - 1);
      targetScrollRef.current = THREE.MathUtils.clamp(
        Math.round(targetScrollRef.current),
        0,
        maxIdx
      );
      window.setTimeout(() => {
        isDraggingRef.current = false;
      }, 40);
    } else {
      isDraggingRef.current = false;
    }
    dragStartRef.current.moved = false;
  };

  const handlePointerLeave = () => {
    mouseRef.current = { x: 0, y: 0 };
    handlePointerUp();
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full touch-none"
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerLeave}
    >
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [0, 0.08, 4.95], fov: 35, near: 0.1, far: 40 }}
        gl={{
          antialias: true,
          alpha: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.08,
        }}
      >
        <InnerShelf
          entries={entries}
          activeIndex={activeIndex}
          wearLevel={wearLevel}
          enableParallax={enableParallax}
          onActiveIndexChange={onActiveIndexChange}
          onInspect={onInspect}
          targetScrollRef={targetScrollRef}
          scrollRef={scrollRef}
          mouseRef={mouseRef}
          isDraggingRef={isDraggingRef}
        />
      </Canvas>
    </div>
  );
};
