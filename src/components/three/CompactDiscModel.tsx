import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { TextZoomZone, VhsEntry } from '../../types/vhs';
import { getCdDiscPbr } from '../../utils/proceduralPbr';
import { useVhsSlotTexture } from '../../utils/textureCache';

export const CD_RADIUS = 0.56;
export const CD_HOLE_RADIUS = 0.082;
export const CD_PRINT_INNER_R = CD_RADIUS * (0.168 / 0.488);
export const CD_THICKNESS = 0.013;
const DISC_NORMAL_SCALE = new THREE.Vector2(0.08, 0.08);

let sharedDiscGeos: {
  printFace: THREE.RingGeometry;
  dataBack: THREE.RingGeometry;
  polyBase: THREE.RingGeometry;
  outerRim: THREE.CylinderGeometry;
  innerHoleWall: THREE.CylinderGeometry;
  stackingRing: THREE.TorusGeometry;
  hubMirrorBand: THREE.RingGeometry;
} | null = null;

function getSharedDiscGeos() {
  if (sharedDiscGeos) return sharedDiscGeos;
  sharedDiscGeos = {
    printFace: new THREE.RingGeometry(CD_PRINT_INNER_R, CD_RADIUS - 0.002, 72, 1),
    dataBack: new THREE.RingGeometry(CD_PRINT_INNER_R, CD_RADIUS - 0.002, 72, 1),
    polyBase: new THREE.RingGeometry(CD_HOLE_RADIUS, CD_RADIUS, 64, 1),
    outerRim: new THREE.CylinderGeometry(CD_RADIUS, CD_RADIUS, CD_THICKNESS, 64, 1, true),
    innerHoleWall: new THREE.CylinderGeometry(
      CD_HOLE_RADIUS,
      CD_HOLE_RADIUS,
      CD_THICKNESS + 0.001,
      36,
      1,
      true
    ),
    stackingRing: new THREE.TorusGeometry(CD_HOLE_RADIUS + 0.068, 0.0055, 10, 48),
    hubMirrorBand: new THREE.RingGeometry(CD_HOLE_RADIUS + 0.095, CD_PRINT_INNER_R + 0.004, 48, 1),
  };
  sharedDiscGeos.outerRim.rotateX(Math.PI / 2);
  sharedDiscGeos.innerHoleWall.rotateX(Math.PI / 2);
  return sharedDiscGeos;
}

interface CompactDiscModelProps {
  entry: VhsEntry;
  spinning?: boolean;
  spinSpeed?: number;
  floating?: boolean;
  interactiveFocus?: boolean;
  textureTier?: 'shelf' | 'full';
  loadDetails?: boolean;
  onDiscClick?: () => void;
  onTextZoneClick?: (zone: TextZoomZone) => void;
}

export const CompactDiscModel: React.FC<CompactDiscModelProps> = React.memo(
  ({
    entry,
    spinning = false,
    spinSpeed = 1.45,
    floating = false,
    interactiveFocus = false,
    textureTier = 'full',
    loadDetails = true,
    onDiscClick,
    onTextZoneClick,
  }) => {
    const spinGroupRef = useRef<THREE.Group>(null);
    const spinVelocityRef = useRef(spinning ? spinSpeed : 0);
    const floatPhaseRef = useRef(0);

    const geos = useMemo(() => getSharedDiscGeos(), []);
    const discPbr = useMemo(() => getCdDiscPbr(8), []);
    const discTex = useVhsSlotTexture(
      entry,
      'cassetteLabel',
      0.2,
      textureTier,
      loadDetails,
      loadDetails ? 10 : 0
    );

    const polyMat = useMemo(
      () =>
        new THREE.MeshPhysicalMaterial({
          color: '#dce4ec',
          transparent: true,
          opacity: 0.34,
          roughness: 0.09,
          metalness: 0.08,
          clearcoat: 1.0,
          clearcoatRoughness: 0.05,
          iridescence: 0.35,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      []
    );

    const rimChromeMat = useMemo(
      () =>
        new THREE.MeshPhysicalMaterial({
          color: '#cad2da',
          roughness: 0.14,
          metalness: 0.85,
          clearcoat: 1.0,
          transparent: true,
          opacity: 0.82,
          side: THREE.DoubleSide,
        }),
      []
    );

    const dataSideMat = useMemo(
      () =>
        new THREE.MeshPhysicalMaterial({
          color: '#dfe6ee',
          roughness: 0.14,
          roughnessMap: discPbr.roughnessMap,
          normalMap: discPbr.normalMap,
          normalScale: new THREE.Vector2(0.18, 0.18),
          metalness: 0.92,
          clearcoat: 1.0,
          clearcoatRoughness: 0.05,
          iridescence: 1.0,
          iridescenceIOR: 1.48,
          iridescenceThicknessRange: [200, 580],
          envMapIntensity: 1.45,
        }),
      [discPbr]
    );

    const hubMirrorMat = useMemo(
      () =>
        new THREE.MeshPhysicalMaterial({
          color: '#cdd5de',
          metalness: 0.9,
          roughness: 0.12,
          clearcoat: 1.0,
          iridescence: 0.5,
          side: THREE.DoubleSide,
        }),
      []
    );

    useEffect(() => {
      return () => {
        polyMat.dispose();
        rimChromeMat.dispose();
        dataSideMat.dispose();
        hubMirrorMat.dispose();
      };
    }, [polyMat, rimChromeMat, dataSideMat, hubMirrorMat]);

    useFrame((_, rawDelta) => {
      const delta = Math.min(rawDelta, 0.05);
      const targetVel = spinning ? spinSpeed : 0;
      spinVelocityRef.current = THREE.MathUtils.lerp(
        spinVelocityRef.current,
        targetVel,
        1 - Math.exp(-5.5 * delta)
      );

      const g = spinGroupRef.current;
      if (!g) return;
      if (Math.abs(spinVelocityRef.current) > 0.002) {
        g.rotation.z -= spinVelocityRef.current * delta;
      }
      if (floating) {
        floatPhaseRef.current += delta * 1.45;
        g.position.y = Math.sin(floatPhaseRef.current) * 0.016;
      } else if (g.position.y !== 0) {
        g.position.y = THREE.MathUtils.lerp(g.position.y, 0, 1 - Math.exp(-8 * delta));
      }
    });

    const handleClick = (e: { stopPropagation: () => void }) => {
      e.stopPropagation();
      if (interactiveFocus && onTextZoneClick) {
        onTextZoneClick('discLabel');
      } else if (onDiscClick) {
        onDiscClick();
      }
    };

    return (
      <group ref={spinGroupRef} onClick={handleClick}>
        {/* Translucent polycarbonate inner core & clamping ring */}
        <mesh geometry={geos.polyBase} material={polyMat} castShadow receiveShadow />
        <mesh geometry={geos.outerRim} material={rimChromeMat} />
        <mesh geometry={geos.innerHoleWall} material={rimChromeMat} />
        <mesh
          geometry={geos.stackingRing}
          material={polyMat}
          position={[0, 0, CD_THICKNESS * 0.45]}
        />
        <mesh
          geometry={geos.hubMirrorBand}
          material={hubMirrorMat}
          position={[0, 0, CD_THICKNESS * 0.42]}
        />

        {/* Front Printed Silkscreen Disc Artwork (+Z) */}
        <mesh
          geometry={geos.printFace}
          position={[0, 0, CD_THICKNESS * 0.52]}
          castShadow
          receiveShadow
        >
          <meshPhysicalMaterial
            map={discTex}
            roughness={0.22}
            roughnessMap={discPbr.roughnessMap}
            normalMap={discPbr.normalMap}
            normalScale={DISC_NORMAL_SCALE}
            metalness={0.32}
            clearcoat={1.0}
            clearcoatRoughness={0.05}
            iridescence={0.46}
            iridescenceIOR={1.42}
            iridescenceThicknessRange={[180, 520]}
            transparent
            alphaTest={0.02}
            envMapIntensity={1.2}
          />
        </mesh>

        {/* Underside Laser Optical Diffraction Data Layer (-Z) */}
        <mesh
          geometry={geos.dataBack}
          material={dataSideMat}
          position={[0, 0, -CD_THICKNESS * 0.52]}
          rotation={[0, Math.PI, 0]}
          castShadow
          receiveShadow
        />
      </group>
    );
  }
);
CompactDiscModel.displayName = 'CompactDiscModel';
