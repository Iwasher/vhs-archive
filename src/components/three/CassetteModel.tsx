import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { TextZoomZone, VhsEntry } from '../../types/vhs';
import { useVhsSlotTexture } from '../../utils/textureCache';
import { getCassetteBackPbr, getCassetteFrontPbr } from '../../utils/proceduralPbr';

interface CassetteModelProps {
  entry: VhsEntry;
  spinReels?: boolean;
  interactiveZones?: boolean;
  textureTier?: 'shelf' | 'full';
  loadLabels?: boolean;
  detailLevel?: 'shelf' | 'full';
  onCassetteClick?: () => void;
  onTextZoneClick?: (zone: TextZoomZone) => void;
}

// External vertical-sleeve bounding dimensions (matched to VhsCaseModel hollow interior)
export const CASSETTE_W = 0.96;
export const CASSETTE_H = 1.79;
export const CASSETTE_D = 0.168;

// Native horizontal VHS cassette dimensions
const SHELL_W = CASSETTE_H; // 1.79
const SHELL_H = CASSETTE_W; // 0.96
const SHELL_D = CASSETTE_D; // 0.168

function makeRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const hw = w / 2;
  const hh = h / 2;
  const s = new THREE.Shape();
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

/**
 * Normalize planar front/back UVs of an ExtrudeGeometry strictly to 0..1 across its bounding box
 * so 2048x2048 diamond-knurled & chevron grip PBR maps align edge-to-edge accurately.
 */
function normalizeFrontBackUVs(geo: THREE.BufferGeometry): void {
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  if (!bb) return;
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const spanX = Math.max(0.0001, bb.max.x - bb.min.x);
  const spanY = Math.max(0.0001, bb.max.y - bb.min.y);
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) - bb.min.x) / spanX, (pos.getY(i) - bb.min.y) / spanY);
  }
  uv.needsUpdate = true;
}

/**
 * Iconic D-shaped VHS viewing window hole with rounded inner corners & curved outer arc.
 */
function makeDWindowPath(side: 'left' | 'right'): THREE.Path {
  const innerX = side === 'left' ? -0.35 : 0.35;
  const outerX = side === 'left' ? -0.825 : 0.825;
  const topY = 0.265;
  const botY = -0.205;
  const corner = 0.036;

  const p = new THREE.Path();
  if (side === 'left') {
    p.moveTo(innerX, botY + corner);
    p.quadraticCurveTo(innerX, botY, innerX - corner, botY);
    p.lineTo(-0.69, botY);
    p.bezierCurveTo(outerX + 0.015, botY + 0.05, outerX + 0.015, topY - 0.05, -0.69, topY);
    p.lineTo(innerX - corner, topY);
    p.quadraticCurveTo(innerX, topY, innerX, topY - corner);
    p.lineTo(innerX, botY + corner);
  } else {
    p.moveTo(innerX, botY + corner);
    p.lineTo(innerX, topY - corner);
    p.quadraticCurveTo(innerX, topY, innerX + corner, topY);
    p.lineTo(0.69, topY);
    p.bezierCurveTo(outerX - 0.015, topY - 0.05, outerX - 0.015, botY + 0.05, 0.69, botY);
    p.lineTo(innerX + corner, botY);
    p.quadraticCurveTo(innerX, botY, innerX, botY + corner);
  }
  return p;
}

/**
 * Top taupe dust-flap printed face texture: "[↑] This side faces forward    Do not touch the tape inside"
 */
function makeDustFlapTextTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1536;
  c.height = 144;
  const ctx = c.getContext('2d')!;
  // Warm-grey / taupe plastic tone (#4a443b) with subtle molded bevel sheen
  ctx.fillStyle = '#4a443b';
  ctx.fillRect(0, 0, c.width, c.height);

  const g = ctx.createLinearGradient(0, 0, 0, c.height);
  g.addColorStop(0, 'rgba(255,250,240,0.14)');
  g.addColorStop(0.28, 'rgba(255,250,240,0.03)');
  g.addColorStop(0.75, 'rgba(0,0,0,0.08)');
  g.addColorStop(1, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, c.width, c.height);

  // Subtle recessed border frame around crisp white printed instruction
  ctx.fillStyle = 'rgba(248, 245, 238, 0.92)';
  ctx.font = '600 34px Inter, Arial, sans-serif';
  ctx.textBaseline = 'middle';

  // Boxed upward arrow icon [↑]
  ctx.strokeStyle = 'rgba(248, 245, 238, 0.92)';
  ctx.lineWidth = 4;
  ctx.strokeRect(110, 42, 60, 60);
  ctx.beginPath();
  ctx.moveTo(140, 88);
  ctx.lineTo(140, 56);
  ctx.moveTo(126, 70);
  ctx.lineTo(140, 56);
  ctx.lineTo(154, 70);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillText('This side faces forward', 196, 73);
  ctx.textAlign = 'right';
  ctx.fillText('Do not touch the tape inside', c.width - 110, 73);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

/**
 * Detailed multi-layered concentric magnetic oxide tape roll + white spoked/slotted hub.
 */
const SpoolAssembly: React.FC<{
  position: [number, number, number];
  tapeRadius: number;
  spinReels: boolean;
  direction: number;
}> = ({ position, tapeRadius, spinReels, direction }) => {
  const spinRef = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    if (spinReels && spinRef.current) {
      spinRef.current.rotation.y += delta * 1.45 * direction;
    }
  });

  const teeth = useMemo(() => Array.from({ length: 12 }, (_, i) => (i / 12) * Math.PI * 2), []);
  const slots = useMemo(() => Array.from({ length: 6 }, (_, i) => (i / 6) * Math.PI * 2), []);

  return (
    <group position={position} rotation={[Math.PI / 2, 0, 0]}>
      <group ref={spinRef}>
        {/* Deepest base oxide coil */}
        <mesh>
          <cylinderGeometry args={[tapeRadius, tapeRadius, 0.036, 56]} />
          <meshStandardMaterial color="#181513" roughness={0.32} metalness={0.34} />
        </mesh>
        {/* Multi-layered concentric glossy/matte oxide winding rings */}
        {[0.88, 0.76, 0.64].map((ratio, idx) => {
          const rOuter = tapeRadius * ratio;
          const rInner = Math.max(0.146, rOuter - 0.018);
          if (rOuter <= rInner + 0.004) return null;
          return (
            <mesh
              key={`ring-${idx}`}
              position={[0, 0.019 + idx * 0.0005, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
            >
              <ringGeometry args={[rInner, rOuter, 56]} />
              <meshStandardMaterial
                color={idx % 2 === 0 ? '#2f2824' : '#201c1a'}
                roughness={idx % 2 === 0 ? 0.16 : 0.34}
                metalness={0.55}
                side={THREE.DoubleSide}
              />
            </mesh>
          );
        })}
        {/* Hub clear/dark flange collar */}
        <mesh position={[0, 0.0195, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.122, 0.148, 36]} />
          <meshStandardMaterial color="#4a4d52" roughness={0.22} metalness={0.42} side={THREE.DoubleSide} />
        </mesh>
        {/* Bright white/translucent ABS inner hub disc */}
        <mesh position={[0, 0.019, 0]}>
          <cylinderGeometry args={[0.122, 0.122, 0.01, 32]} />
          <meshStandardMaterial color="#dde0e4" roughness={0.34} metalness={0.04} />
        </mesh>
        {/* Recessed center spindle bore */}
        <mesh position={[0, 0.024, 0]}>
          <cylinderGeometry args={[0.056, 0.056, 0.009, 24]} />
          <meshStandardMaterial color="#8d939a" roughness={0.48} />
        </mesh>
        {/* 12 molded white drive teeth */}
        {teeth.map((angle, idx) => (
          <mesh
            key={`tooth-${idx}`}
            position={[Math.cos(angle) * 0.072, 0.0245, Math.sin(angle) * 0.072]}
            rotation={[0, -angle, 0]}
          >
            <boxGeometry args={[0.022, 0.008, 0.011]} />
            <meshStandardMaterial color="#eef1f4" roughness={0.3} />
          </mesh>
        ))}
        {/* 6 slotted white stiffening spokes */}
        {slots.map((angle, idx) => (
          <mesh
            key={`spoke-${idx}`}
            position={[Math.cos(angle) * 0.098, 0.024, Math.sin(angle) * 0.098]}
            rotation={[0, -angle, 0]}
          >
            <boxGeometry args={[0.036, 0.006, 0.01]} />
            <meshStandardMaterial color="#b7bcc2" roughness={0.42} />
          </mesh>
        ))}
      </group>
    </group>
  );
};

/**
 * Deeply recessed dark screw well containing a small metallic Phillips cross-head screw.
 */
const ScrewWell: React.FC<{ position: [number, number, number] }> = ({ position }) => (
  <group position={position}>
    {/* Outer chamfered dark bezel collar (torusGeometry natively lies in XY plane facing +Z!) */}
    <mesh position={[0, 0, 0.003]}>
      <torusGeometry args={[0.035, 0.007, 10, 24]} />
      <meshStandardMaterial color="#34363b" roughness={0.44} metalness={0.18} />
    </mesh>
    {/* Deep dark cylindrical well interior */}
    <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, -0.001]}>
      <cylinderGeometry args={[0.034, 0.03, 0.008, 22]} />
      <meshStandardMaterial color="#0b0c0e" roughness={0.92} />
    </mesh>
    {/* Metallic recessed Phillips screw head */}
    <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.004]}>
      <cylinderGeometry args={[0.02, 0.02, 0.006, 18]} />
      <meshStandardMaterial color="#a4a8b0" roughness={0.24} metalness={0.92} />
    </mesh>
    {/* Phillips cross-head slots */}
    <mesh position={[0, 0, 0.008]}>
      <boxGeometry args={[0.024, 0.0045, 0.003]} />
      <meshStandardMaterial color="#18191b" roughness={0.85} />
    </mesh>
    <mesh position={[0, 0, 0.008]}>
      <boxGeometry args={[0.0045, 0.024, 0.003]} />
      <meshStandardMaterial color="#18191b" roughness={0.85} />
    </mesh>
  </group>
);

/**
 * Deeply recessed rear white toothed drive gear with concentric rings & dark hollow center.
 */
const BackDriveGear: React.FC<{ position: [number, number, number] }> = ({ position }) => {
  const teeth = useMemo(() => Array.from({ length: 16 }, (_, i) => (i / 16) * Math.PI * 2), []);
  return (
    <group position={position}>
      {/* Deep recessed outer circular well bezel (torusGeometry natively lies in XY plane facing +Z!) */}
      <mesh position={[0, 0, 0.004]}>
        <torusGeometry args={[0.165, 0.013, 12, 40]} />
        <meshStandardMaterial color="#34363b" roughness={0.44} metalness={0.14} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, -0.002]}>
        <cylinderGeometry args={[0.162, 0.158, 0.01, 36]} />
        <meshStandardMaterial color="#0b0c0e" roughness={0.92} />
      </mesh>
      {/* White outer molded gear wheel flange */}
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.004]}>
        <cylinderGeometry args={[0.132, 0.132, 0.007, 36]} />
        <meshStandardMaterial color="#e0e2e5" roughness={0.36} metalness={0.04} />
      </mesh>
      {/* Concentric molded step ring (XY plane, NO Math.PI/2 rotation!) */}
      <mesh position={[0, 0, 0.008]}>
        <torusGeometry args={[0.098, 0.0055, 8, 36]} />
        <meshStandardMaterial color="#c2c6ca" roughness={0.44} />
      </mesh>
      {/* 16 molded inner gear teeth */}
      {teeth.map((a, i) => (
        <mesh
          key={`btooth-${i}`}
          position={[Math.cos(a) * 0.072, Math.sin(a) * 0.072, 0.0085]}
          rotation={[0, 0, a]}
        >
          <boxGeometry args={[0.024, 0.011, 0.007]} />
          <meshStandardMaterial color="#f0f2f4" roughness={0.3} />
        </mesh>
      ))}
      {/* Dark hollow center spindle opening */}
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.007]}>
        <cylinderGeometry args={[0.056, 0.056, 0.009, 24]} />
        <meshStandardMaterial color="#101114" roughness={0.92} />
      </mesh>
    </group>
  );
};

interface SharedCassetteGeos {
  bodyGeo: THREE.ExtrudeGeometry;
  frontMaskGeo: THREE.ExtrudeGeometry;
  dustFlapGeo: THREE.ExtrudeGeometry;
  glassLeftGeo: THREE.ShapeGeometry;
  glassRightGeo: THREE.ShapeGeometry;
  innerTrayGeo: THREE.ShapeGeometry;
  labelWellGeo: THREE.ExtrudeGeometry;
}

let sharedDustFlapTextTex: THREE.CanvasTexture | null = null;
let sharedCassetteGeos: SharedCassetteGeos | null = null;

function getSharedDustFlapTextTexture(): THREE.CanvasTexture {
  if (!sharedDustFlapTextTex) {
    sharedDustFlapTextTex = makeDustFlapTextTexture();
  }
  return sharedDustFlapTextTex;
}

function getSharedCassetteGeos(): SharedCassetteGeos {
  if (sharedCassetteGeos) return sharedCassetteGeos;

  const outerShape = makeRoundedRectShape(SHELL_W, SHELL_H - 0.04, 0.042);
  const body = new THREE.ExtrudeGeometry(outerShape, {
    depth: 0.118,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2,
    curveSegments: 16,
  });
  body.center();
  normalizeFrontBackUVs(body);

  // Front bezel plate with real smooth curved D-shaped panoramic reel window holes + normalized UVs!
  const maskShape = makeRoundedRectShape(SHELL_W - 0.01, 0.77, 0.032);
  maskShape.holes.push(makeDWindowPath('left'), makeDWindowPath('right'));
  const frontMask = new THREE.ExtrudeGeometry(maskShape, {
    depth: 0.036,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 2,
    curveSegments: 18,
  });
  normalizeFrontBackUVs(frontMask);
  frontMask.translate(0, -0.085, 0.052);

  // Separate beveled top dust flap in muted warm-grey/taupe plastic (#4a443b)
  const flapShape = makeRoundedRectShape(SHELL_W + 0.006, 0.145, 0.018);
  const flap = new THREE.ExtrudeGeometry(flapShape, {
    depth: SHELL_D + 0.006,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 2,
    curveSegments: 10,
  });
  flap.center();

  // Light-gray interior backing tray visible behind both curved D-windows
  const trayShape = makeRoundedRectShape(SHELL_W - 0.14, 0.56, 0.04);
  const innerTray = new THREE.ShapeGeometry(trayShape, 14);

  // Rounded recessed label well collar between windows
  const wellOuter = makeRoundedRectShape(0.668, 0.425, 0.022);
  const wellHole = makeRoundedRectShape(0.635, 0.39, 0.016);
  wellOuter.holes.push(wellHole);
  const labelWell = new THREE.ExtrudeGeometry(wellOuter, {
    depth: 0.008,
    bevelEnabled: true,
    bevelThickness: 0.002,
    bevelSize: 0.002,
    bevelSegments: 1,
  });

  const makeGlass = (side: 'left' | 'right') => {
    const p = makeDWindowPath(side);
    const pts = p.getPoints(24);
    const s = new THREE.Shape(pts);
    return new THREE.ShapeGeometry(s, 16);
  };

  sharedCassetteGeos = {
    bodyGeo: body,
    frontMaskGeo: frontMask,
    dustFlapGeo: flap,
    glassLeftGeo: makeGlass('left'),
    glassRightGeo: makeGlass('right'),
    innerTrayGeo: innerTray,
    labelWellGeo: labelWell,
  };
  return sharedCassetteGeos;
}

/**
 * Overhauled layered 3D VHS Cassette with procedural PBR maps:
 * - Shelf peek mode ('shelf'): renders lightweight outer housing + taupe dust flap + edge labels cleanly
 * - Full inspection mode ('full'): full D-shaped recessed windows, magnetic tape rolls, spoked hubs, clear glazing,
 *   sticker well, chevron back grip, 5 Phillips screw wells, and 2 toothed drive gears.
 */
export const CassetteModel: React.FC<CassetteModelProps> = React.memo(({
  entry,
  spinReels = false,
  interactiveZones = false,
  textureTier = 'full',
  loadLabels = true,
  detailLevel = 'full',
  onCassetteClick,
  onTextZoneClick,
}) => {
  const isFullDetail = detailLevel === 'full';
  const faceLabelTex = useVhsSlotTexture(entry, 'cassetteLabel', 0.72, textureTier, isFullDetail && loadLabels);
  const spineLabelTex = useVhsSlotTexture(entry, 'cassetteSpine', 0.72, textureTier, isFullDetail && loadLabels);

  const dustFlapTextTex = useMemo(() => getSharedDustFlapTextTexture(), []);
  const frontPbr = useMemo(() => getCassetteFrontPbr(8), []);
  const backPbr = useMemo(() => (isFullDetail ? getCassetteBackPbr(8) : null), [isFullDetail]);

  const { bodyGeo, frontMaskGeo, dustFlapGeo, glassLeftGeo, glassRightGeo, innerTrayGeo, labelWellGeo } =
    useMemo(() => getSharedCassetteGeos(), []);

  const frontShellMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        map: frontPbr.map,
        roughnessMap: frontPbr.roughnessMap,
        normalMap: frontPbr.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughness: 0.32,
        metalness: 0.08,
        clearcoat: 0.42,
        clearcoatRoughness: 0.24,
      }),
    [frontPbr]
  );

  const backShellMat = useMemo(
    () =>
      backPbr
        ? new THREE.MeshPhysicalMaterial({
            map: backPbr.map,
            roughnessMap: backPbr.roughnessMap,
            normalMap: backPbr.normalMap,
            normalScale: new THREE.Vector2(0.85, 0.85),
            roughness: 0.34,
            metalness: 0.08,
            clearcoat: 0.36,
            clearcoatRoughness: 0.28,
          })
        : null,
    [backPbr]
  );

  const bodyEdgeMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#202124',
        roughness: 0.32,
        metalness: 0.08,
        clearcoat: 0.42,
        clearcoatRoughness: 0.24,
      }),
    []
  );

  // Warm-grey / taupe dust flap material (#4a443b) matching reference
  const taupeFlapMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#4a443b',
        roughness: 0.48,
        metalness: 0.08,
        clearcoat: 0.24,
        clearcoatRoughness: 0.36,
      }),
    []
  );

  const glassMat = useMemo(
    () =>
      isFullDetail
        ? new THREE.MeshPhysicalMaterial({
            color: '#eaf0f7',
            transparent: true,
            opacity: 0.14,
            roughness: 0.08,
            metalness: 0.02,
            clearcoat: 1.0,
            clearcoatRoughness: 0.05,
            reflectivity: 0.98,
            depthWrite: false,
          })
        : null,
    [isFullDetail]
  );

  useEffect(() => {
    return () => {
      frontShellMat.dispose();
      backShellMat?.dispose();
      bodyEdgeMat.dispose();
      taupeFlapMat.dispose();
      glassMat?.dispose();
    };
  }, [frontShellMat, backShellMat, bodyEdgeMat, taupeFlapMat, glassMat]);

  return (
    <group
      name={`cassette-${entry.id}`}
      // Wrap native horizontal cassette +90° Z so it seats vertically inside the VHS sleeve by default
      rotation={[0, 0, Math.PI / 2]}
      onClick={(e) => {
        if (onCassetteClick) {
          e.stopPropagation();
          onCassetteClick();
        }
      }}
      onPointerOver={(e) => {
        if (onCassetteClick) {
          e.stopPropagation();
          document.body.style.cursor = 'pointer';
        }
      }}
      onPointerOut={() => {
        if (onCassetteClick) {
          document.body.style.cursor = 'default';
        }
      }}
    >
      {/* Main beveled dark molded ABS core housing (spans z: -0.088 .. +0.046) */}
      <mesh geometry={bodyGeo} material={bodyEdgeMat} castShadow receiveShadow position={[0, -0.01, -0.021]} />

      {isFullDetail && (
        <>
          {/* Light-gray molded interior backing tray visible behind BOTH D-windows */}
          <mesh geometry={innerTrayGeo} position={[0, -0.055, 0.048]}>
            <meshStandardMaterial color="#b4b9c0" roughness={0.62} metalness={0.04} />
          </mesh>

          {/* Multi-layered concentric dark magnetic tape rolls + white spoked/slotted hubs */}
          <SpoolAssembly
            position={[-0.45, -0.055, 0.064]}
            tapeRadius={0.295}
            spinReels={spinReels}
            direction={1}
          />
          <SpoolAssembly
            position={[0.45, -0.055, 0.064]}
            tapeRadius={0.175}
            spinReels={spinReels}
            direction={0.85}
          />

          {/* Thin angled clear leader tape guide frame inside right window */}
          <mesh position={[0.68, 0.045, 0.068]} rotation={[0, 0, -0.42]}>
            <boxGeometry args={[0.14, 0.09, 0.008]} />
            <meshPhysicalMaterial
              color="#d9dfe6"
              transparent
              opacity={0.38}
              roughness={0.12}
              metalness={0.0}
            />
          </mesh>
        </>
      )}

      {/* Front beveled diamond-knurled ABS faceplate with real D-shaped window cutouts */}
      <mesh geometry={frontMaskGeo} material={frontShellMat} castShadow receiveShadow />

      {isFullDetail && glassMat && (
        <>
          {/* Clear acrylic panoramic window panes (roughness 0.08, clearcoat 1.0) */}
          <mesh geometry={glassLeftGeo} material={glassMat} position={[0, -0.085, 0.095]} />
          <mesh geometry={glassRightGeo} material={glassMat} position={[0, -0.085, 0.095]} />
        </>
      )}

      {/* Separate beveled top dust flap in warm-grey/taupe (#4a443b) with shoulder notches & crisp white text */}
      <group position={[0, SHELL_H / 2 - 0.09, 0.004]}>
        <mesh geometry={dustFlapGeo} material={taupeFlapMat} castShadow receiveShadow />
        {/* Dark shadow hinge seam separating taupe dust flap from lower black shell */}
        <mesh position={[0, -0.075, 0.092]}>
          <boxGeometry args={[SHELL_W, 0.012, 0.012]} />
          <meshStandardMaterial color="#0d0d0f" roughness={0.86} />
        </mesh>
        {/* Crisp white printed instruction strip */}
        <mesh position={[0, 0.004, 0.096]}>
          <planeGeometry args={[SHELL_W - 0.06, 0.116]} />
          <meshStandardMaterial map={dustFlapTextTex} roughness={0.48} metalness={0.06} />
        </mesh>
        {/* Subtle pale silver-white center guide tab above arrow */}
        <mesh position={[0, 0.078, 0.03]}>
          <boxGeometry args={[0.086, 0.02, 0.062]} />
          <meshStandardMaterial color="#d2d5da" roughness={0.36} metalness={0.32} />
        </mesh>
        {/* Molded side shoulder notch pins */}
        {[-1, 1].map((side) => (
          <mesh
            key={`flap-notch-${side}`}
            position={[side * (SHELL_W / 2 - 0.018), -0.08, 0]}
            rotation={[0, 0, Math.PI / 2]}
          >
            <cylinderGeometry args={[0.02, 0.02, 0.048, 12]} />
            <meshStandardMaterial color="#18191b" roughness={0.62} />
          </mesh>
        ))}
      </group>

      {isFullDetail && (
        <>
          {/* Recessed rounded label well + matte paper sticker label (roughness: 0.65) */}
          <group position={[0, -0.055, 0.098]}>
            <mesh geometry={labelWellGeo} position={[0, 0, -0.001]}>
              <meshStandardMaterial color="#18191c" roughness={0.6} metalness={0.08} />
            </mesh>
            <mesh position={[0, 0, 0.001]}>
              <planeGeometry args={[0.635, 0.39]} />
              <meshStandardMaterial color="#111214" roughness={0.9} />
            </mesh>
            <mesh
              position={[0, 0, 0.004]}
              onClick={(e) => {
                if (interactiveZones && onTextZoneClick) {
                  e.stopPropagation();
                  onTextZoneClick('cassetteLabel');
                }
              }}
              onPointerOver={(e) => {
                if (interactiveZones && onTextZoneClick) {
                  e.stopPropagation();
                  document.body.style.cursor = 'zoom-in';
                }
              }}
              onPointerOut={() => {
                if (interactiveZones) document.body.style.cursor = 'default';
              }}
            >
              <planeGeometry args={[0.618, 0.372]} />
              <meshStandardMaterial map={faceLabelTex} roughness={0.65} metalness={0.0} color="#ffffff" />
            </mesh>
          </group>

          {/* Bottom exposed spine / edge sticker label (faces viewer +Z when inserted inside Sharp VC-779E!) */}
          <group position={[0, -SHELL_H / 2 + 0.001, 0]}>
            <mesh
              position={[0, -0.002, 0]}
              rotation={[Math.PI / 2, 0, 0]}
              onClick={(e) => {
                if (interactiveZones && onTextZoneClick) {
                  e.stopPropagation();
                  onTextZoneClick('cassetteEdge');
                }
              }}
              onPointerOver={(e) => {
                if (interactiveZones && onTextZoneClick) {
                  e.stopPropagation();
                  document.body.style.cursor = 'zoom-in';
                }
              }}
              onPointerOut={() => {
                if (interactiveZones) document.body.style.cursor = 'default';
              }}
            >
              <planeGeometry args={[SHELL_W - 0.34, SHELL_D - 0.044]} />
              <meshStandardMaterial map={spineLabelTex} roughness={0.65} metalness={0.0} color="#ffffff" />
            </mesh>
            {[-0.8, -0.76, -0.72, 0.72, 0.76, 0.8].map((rx, idx) => (
              <mesh key={`grip-${idx}`} position={[rx, -0.003, 0]}>
                <boxGeometry args={[0.014, 0.008, SHELL_D - 0.04]} />
                <meshStandardMaterial color="#16171a" roughness={0.78} />
              </mesh>
            ))}
          </group>

          {/* ======================== OVERHAULED BACK SHELL (-Z) ======================== */}
          {backShellMat && (
            <group position={[0, 0, -0.091]} rotation={[0, Math.PI, 0]}>
              {/* Molded back panel with diagonal/chevron grip ribs, seam groove & MADE IN JAPAN */}
              <mesh position={[0, -0.01, 0]} material={backShellMat} receiveShadow>
                <planeGeometry args={[SHELL_W - 0.03, SHELL_H - 0.05]} />
              </mesh>

              {/* Recessed asymmetric mechanical cutouts along top edge (loading slots & lock notches) */}
              {[
                { x: -0.62, y: 0.37, w: 0.24, h: 0.055 },
                { x: -0.28, y: 0.365, w: 0.14, h: 0.045 },
                { x: 0.22, y: 0.365, w: 0.16, h: 0.048 },
                { x: 0.56, y: 0.37, w: 0.26, h: 0.055 },
                { x: 0.78, y: 0.33, w: 0.09, h: 0.08 },
              ].map((cut, idx) => (
                <group key={`cut-${idx}`} position={[cut.x, cut.y, 0.002]}>
                  <mesh>
                    <boxGeometry args={[cut.w, cut.h, 0.008]} />
                    <meshStandardMaterial color="#0b0c0e" roughness={0.92} />
                  </mesh>
                </group>
              ))}

              {/* Recessed center optical sensor hole + vertical molded slot beneath it */}
              <group position={[0, 0.055, 0.003]}>
                <mesh position={[0, 0, 0.003]}>
                  <torusGeometry args={[0.042, 0.0065, 10, 24]} />
                  <meshStandardMaterial color="#34363b" roughness={0.44} />
                </mesh>
                <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, -0.001]}>
                  <cylinderGeometry args={[0.038, 0.035, 0.008, 20]} />
                  <meshStandardMaterial color="#090a0c" roughness={0.94} />
                </mesh>
                {/* Vertical molded slot below optical sensor */}
                <mesh position={[0, -0.14, -0.001]}>
                  <boxGeometry args={[0.036, 0.17, 0.008]} />
                  <meshStandardMaterial color="#0d0e10" roughness={0.92} />
                </mesh>
              </group>

              {/* 2 deeply recessed white toothed drive gears with concentric rings & dark hollow centers */}
              <BackDriveGear position={[-0.45, -0.035, 0.004]} />
              <BackDriveGear position={[0.45, -0.035, 0.004]} />

              {/* 5 deeply recessed dark screw wells with small metallic Phillips cross-head screws */}
              {[
                [-0.78, 0.34],
                [0.78, 0.34],
                [-0.78, -0.36],
                [0.78, -0.36],
                [0.0, -0.22],
              ].map(([sx, sy], i) => (
                <ScrewWell key={`well-${i}`} position={[sx, sy, 0.004]} />
              ))}
            </group>
          )}
        </>
      )}
    </group>
  );
});
CassetteModel.displayName = 'CassetteModel';
