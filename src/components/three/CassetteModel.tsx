import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { TextZoomZone, VhsEntry } from '../../types/vhs';
import { getVhsSlotTexture } from '../../utils/textureCache';
import { getMoldedPlasticPbr } from '../../utils/proceduralPbr';

interface CassetteModelProps {
  entry: VhsEntry;
  spinReels?: boolean;
  interactiveZones?: boolean;
  onCassetteClick?: () => void;
  onTextZoneClick?: (zone: TextZoomZone) => void;
}

// External vertical-sleeve bounding dimensions (matched to VhsCaseModel hollow interior)
export const CASSETTE_W = 0.96;
export const CASSETTE_H = 1.79;
export const CASSETTE_D = 0.168;

// Native horizontal VHS cassette dimensions (matching attached reference photo 1:1!)
const SHELL_W = CASSETTE_H; // 1.79 (left -> right across panoramic windows)
const SHELL_H = CASSETTE_W; // 0.96 (bottom spine -> top dust flap)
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
 * Iconic D-shaped VHS viewing window hole (straight vertical edge against center label, smooth curved outer arc).
 */
function makeDWindowPath(side: 'left' | 'right'): THREE.Path {
  const innerX = side === 'left' ? -0.35 : 0.35;
  const outerX = side === 'left' ? -0.825 : 0.825;
  const topY = 0.265;
  const botY = -0.205;
  const corner = 0.03;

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
 * Embossed dust-flap edge texture: "Insert this side into recorder ▲ Do not touch the tape inside"
 */
function makeDustFlapEmbossedTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#202022';
  ctx.fillRect(0, 0, c.width, c.height);

  // Subtle horizontal molded lip sheen
  const g = ctx.createLinearGradient(0, 0, 0, c.height);
  g.addColorStop(0, 'rgba(255,255,255,0.12)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.03)');
  g.addColorStop(0.7, 'rgba(0,0,0,0.08)');
  g.addColorStop(1, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, c.width, c.height);

  // Molded embossed lettering (dark engraved look with faint bevel highlight)
  const drawEmbossed = (text: string, x: number, align: CanvasTextAlign) => {
    ctx.font = '600 22px Inter, Arial, sans-serif';
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255,255,255,0.11)';
    ctx.fillText(text, x, 50);
    ctx.fillStyle = 'rgba(8,8,10,0.86)';
    ctx.fillText(text, x, 48);
  };

  drawEmbossed('Insert this side into recorder', 456, 'right');
  drawEmbossed('Do not touch the tape inside', 568, 'left');

  // Iconic raised center arrow ▲
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.beginPath();
  ctx.moveTo(512, 27);
  ctx.lineTo(532, 63);
  ctx.lineTo(492, 63);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#0d0d0f';
  ctx.beginPath();
  ctx.moveTo(512, 25);
  ctx.lineTo(530, 61);
  ctx.lineTo(494, 61);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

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

  return (
    <group position={position} rotation={[Math.PI / 2, 0, 0]}>
      <group ref={spinRef}>
        {/* Outer coiled dark magnetic oxide tape pancake */}
        <mesh>
          <cylinderGeometry args={[tapeRadius, tapeRadius, 0.036, 48]} />
          <meshStandardMaterial color="#181615" roughness={0.28} metalness={0.36} />
        </mesh>
        {/* Subtle concentric wound-tape sheen ring */}
        <mesh position={[0, 0.019, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.145, tapeRadius - 0.008, 48]} />
          <meshStandardMaterial
            color="#2b2623"
            roughness={0.18}
            metalness={0.55}
            side={THREE.DoubleSide}
          />
        </mesh>
        {/* Thin glossy inner dark hub flange rim */}
        <mesh position={[0, 0.0195, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.125, 0.148, 36]} />
          <meshStandardMaterial color="#42454a" roughness={0.22} metalness={0.45} side={THREE.DoubleSide} />
        </mesh>
        {/* Bright white/translucent ABS inner reel hub */}
        <mesh position={[0, 0.019, 0]}>
          <cylinderGeometry args={[0.124, 0.124, 0.01, 32]} />
          <meshStandardMaterial color="#d8dce0" roughness={0.34} metalness={0.04} />
        </mesh>
        {/* Dark center drive spindle opening */}
        <mesh position={[0, 0.024, 0]}>
          <cylinderGeometry args={[0.056, 0.056, 0.008, 24]} />
          <meshStandardMaterial color="#9ea4aa" roughness={0.46} />
        </mesh>
        {/* Molded drive gear teeth */}
        {teeth.map((angle, idx) => (
          <mesh
            key={idx}
            position={[Math.cos(angle) * 0.072, 0.024, Math.sin(angle) * 0.072]}
            rotation={[0, -angle, 0]}
          >
            <boxGeometry args={[0.022, 0.008, 0.012]} />
            <meshStandardMaterial color="#eceff2" roughness={0.32} />
          </mesh>
        ))}
        {/* Three radial stiffening spokes */}
        {[0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].map((angle, idx) => (
          <mesh
            key={`rib-${idx}`}
            position={[Math.cos(angle) * 0.095, 0.0235, Math.sin(angle) * 0.095]}
            rotation={[0, -angle, 0]}
          >
            <boxGeometry args={[0.05, 0.006, 0.011]} />
            <meshStandardMaterial color="#c0c4c8" roughness={0.42} />
          </mesh>
        ))}
      </group>
    </group>
  );
};

/**
 * Photorealistic VHS Cassette modeled directly from attached reference photo:
 * - Built in native horizontal orientation (+Y top hinged dust flap, -Y bottom spine label,
 *   -X full left supply reel, +X right nearly-empty take-up reel over light-gray backing tray)
 * - Wrapped in +90° Z rotation so it seats natively vertical inside slipcase/clamshell/rigid boxes,
 *   rotates flat horizontal to match the reference photo when unboxed, and inserts dust-flap-first
 *   (-Z) with spine label facing the viewer (+Z) inside the Sharp VC-779E VCR!
 */
export const CassetteModel: React.FC<CassetteModelProps> = ({
  entry,
  spinReels = false,
  interactiveZones = false,
  onCassetteClick,
  onTextZoneClick,
}) => {
  const faceLabelTex = useMemo(
    () => getVhsSlotTexture(entry, 'cassetteLabel'),
    [entry.id, entry.textures.cassetteLabel, entry.updatedAt, entry.title, entry.subtitle, entry.year, entry.palette.primary, entry.palette.accent]
  );

  const spineLabelTex = useMemo(
    () => getVhsSlotTexture(entry, 'cassetteSpine'),
    [entry.id, entry.textures.cassetteSpine, entry.updatedAt, entry.title, entry.year, entry.palette.primary, entry.palette.accent]
  );

  const embossedFlapTex = useMemo(() => makeDustFlapEmbossedTexture(), []);
  const plasticPbr = useMemo(() => getMoldedPlasticPbr(2, 2, 8), []);

  // Extruded beveled rounded-corner black ABS body + true D-shaped punched front faceplate!
  const { bodyGeo, frontMaskGeo, glassLeftGeo, glassRightGeo, innerTrayGeo } = useMemo(() => {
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

    // Front bezel plate with real smooth curved D-shaped panoramic reel window holes!
    const maskShape = makeRoundedRectShape(SHELL_W - 0.01, 0.77, 0.032);
    maskShape.holes.push(makeDWindowPath('left'), makeDWindowPath('right'));
    const frontMask = new THREE.ExtrudeGeometry(maskShape, {
      depth: 0.036,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.006,
      bevelSegments: 2,
      curveSegments: 20,
    });
    frontMask.translate(0, -0.085, 0.052);

    // Light-gray interior tray visible behind both curved D-windows
    const trayShape = makeRoundedRectShape(SHELL_W - 0.14, 0.56, 0.04);
    const innerTray = new THREE.ShapeGeometry(trayShape, 16);

    // Crystal-clear acrylic window panes conforming cleanly to each D-window shape
    const makeGlass = (side: 'left' | 'right') => {
      const p = makeDWindowPath(side);
      const pts = p.getPoints(28);
      const s = new THREE.Shape(pts);
      return new THREE.ShapeGeometry(s, 20);
    };

    return {
      bodyGeo: body,
      frontMaskGeo: frontMask,
      glassLeftGeo: makeGlass('left'),
      glassRightGeo: makeGlass('right'),
      innerTrayGeo: innerTray,
    };
  }, []);

  const shellMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#212224',
        roughness: 0.54,
        roughnessMap: plasticPbr.roughnessMap,
        normalMap: plasticPbr.normalMap,
        normalScale: new THREE.Vector2(0.18, 0.18),
        metalness: 0.1,
        clearcoat: 0.2,
        clearcoatRoughness: 0.42,
      }),
    [plasticPbr]
  );

  const flapMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#26272a',
        roughness: 0.42,
        roughnessMap: plasticPbr.roughnessMap,
        normalMap: plasticPbr.normalMap,
        normalScale: new THREE.Vector2(0.14, 0.14),
        metalness: 0.14,
        clearcoat: 0.34,
        clearcoatRoughness: 0.3,
      }),
    [plasticPbr]
  );

  const screwMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#888a90',
        roughness: 0.26,
        metalness: 0.9,
      }),
    []
  );

  const glassMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#e8eef5',
        transparent: true,
        opacity: 0.13,
        roughness: 0.04,
        metalness: 0.04,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        reflectivity: 0.98,
        depthWrite: false,
      }),
    []
  );

  return (
    <group
      name={`cassette-${entry.id}`}
      // Wrap native horizontal cassette +90° Z so it sits vertically inside the VHS sleeve by default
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
      {/* Main beveled matte-black molded ABS housing shell (spans z: -0.088 .. +0.046) */}
      <mesh geometry={bodyGeo} material={shellMat} castShadow receiveShadow position={[0, -0.01, -0.021]} />

      {/* Light-gray molded interior backing tray visible cleanly in front of bodyGeo behind BOTH D-windows */}
      <mesh geometry={innerTrayGeo} position={[0, -0.055, 0.048]}>
        <meshStandardMaterial color="#b4b9c0" roughness={0.62} metalness={0.04} />
      </mesh>

      {/* Left FULL supply reel + Right nearly-EMPTY take-up reel */}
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

      {/* Thin angled clear leader tape guide frame inside right window (subtle realism detail from photo) */}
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

      {/* Front beveled ABS faceplate with TRUE curved D-shaped panoramic reel window holes (z: +0.044 .. +0.096) */}
      <mesh geometry={frontMaskGeo} material={shellMat} castShadow receiveShadow />

      {/* Crystal-clear glossy acrylic panes across both D-windows */}
      <mesh geometry={glassLeftGeo} material={glassMat} position={[0, -0.085, 0.095]} />
      <mesh geometry={glassRightGeo} material={glassMat} position={[0, -0.085, 0.095]} />

      {/* Iconic stepped top hinged magnetic tape dust flap ("Insert this side into recorder ▲") */}
      <group position={[0, SHELL_H / 2 - 0.09, 0.004]}>
        {/* Hinged top lip housing */}
        <mesh material={flapMat} castShadow>
          <boxGeometry args={[SHELL_W + 0.004, 0.145, SHELL_D + 0.018]} />
        </mesh>
        {/* Subtle dark shadow hinge seam dividing lid from front face */}
        <mesh position={[0, -0.074, 0.093]}>
          <boxGeometry args={[SHELL_W, 0.012, 0.01]} />
          <meshStandardMaterial color="#0b0b0c" roughness={0.85} />
        </mesh>
        {/* Embossed front instruction strip on top dust flap */}
        <mesh position={[0, 0.006, 0.094]}>
          <planeGeometry args={[SHELL_W - 0.08, 0.105]} />
          <meshStandardMaterial map={embossedFlapTex} roughness={0.44} metalness={0.12} />
        </mesh>
        {/* Iconic tiny pale silver-white guide tab centered on top edge right above ▲ arrow */}
        <mesh position={[0, 0.078, 0.032]}>
          <boxGeometry args={[0.088, 0.022, 0.068]} />
          <meshStandardMaterial color="#d9dde2" roughness={0.34} metalness={0.35} />
        </mesh>
        {/* Side hinged shoulder pins / notched cutouts */}
        {[-1, 1].map((side) => (
          <mesh
            key={`flap-pin-${side}`}
            position={[side * (SHELL_W / 2 - 0.025), -0.08, 0]}
            rotation={[0, 0, Math.PI / 2]}
          >
            <cylinderGeometry args={[0.018, 0.018, 0.055, 12]} />
            <meshStandardMaterial color="#18191b" roughness={0.6} />
          </mesh>
        ))}
      </group>

      {/* Recessed center matte white/cream adhesive sticker label (upright horizontal between windows!) */}
      <group position={[0, -0.055, 0.102]}>
        <mesh position={[0, 0, -0.002]}>
          <planeGeometry args={[0.66, 0.42]} />
          <meshStandardMaterial color="#111214" roughness={0.9} />
        </mesh>
        <mesh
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
          <planeGeometry args={[0.625, 0.38]} />
          <meshStandardMaterial map={faceLabelTex} roughness={0.86} metalness={0.0} color="#ffffff" />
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
          <meshStandardMaterial map={spineLabelTex} roughness={0.82} metalness={0.0} color="#ffffff" />
        </mesh>
        {/* Subtle horizontal molded grip ridges flanking spine label */}
        {[-0.8, -0.76, -0.72, 0.72, 0.76, 0.8].map((rx, idx) => (
          <mesh key={`grip-${idx}`} position={[rx, -0.003, 0]}>
            <boxGeometry args={[0.014, 0.008, SHELL_D - 0.04]} />
            <meshStandardMaterial color="#101113" roughness={0.8} />
          </mesh>
        ))}
      </group>

      {/* Authentic back-side recessed drive hubs, center lock seam & 5 metal Phillips screws */}
      <group position={[0, 0, -0.091]} rotation={[0, Math.PI, 0]}>
        <mesh position={[0, -0.02, 0]}>
          <planeGeometry args={[SHELL_W - 0.24, SHELL_H - 0.24]} />
          <meshStandardMaterial color="#191a1c" roughness={0.76} />
        </mesh>
        {[-0.47, 0.47].map((hx, i) => (
          <group key={`hub-${i}`} position={[hx, -0.03, 0.003]}>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.145, 0.145, 0.008, 28]} />
              <meshStandardMaterial color="#0b0c0e" roughness={0.92} />
            </mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.003]}>
              <cylinderGeometry args={[0.06, 0.06, 0.01, 18]} />
              <meshStandardMaterial color="#dcdfe3" roughness={0.44} />
            </mesh>
          </group>
        ))}
        {[
          [-0.78, 0.34],
          [0.78, 0.34],
          [-0.78, -0.36],
          [0.78, -0.36],
          [0.0, -0.04],
        ].map(([sx, sy], i) => (
          <mesh key={`scr-${i}`} position={[sx, sy, 0.004]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.024, 0.024, 0.008, 12]} />
            <primitive object={screwMat} attach="material" />
          </mesh>
        ))}
      </group>
    </group>
  );
};
