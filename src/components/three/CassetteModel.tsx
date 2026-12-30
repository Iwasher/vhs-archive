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

export const CASSETTE_W = 0.96;
export const CASSETTE_H = 1.79;
export const CASSETTE_D = 0.168;

const SpoolAssembly: React.FC<{
  position: [number, number, number];
  tapeRadius: number;
  spinReels: boolean;
  direction: number;
}> = ({ position, tapeRadius, spinReels, direction }) => {
  const spinRef = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    if (spinReels && spinRef.current) {
      spinRef.current.rotation.y += delta * 1.4 * direction;
    }
  });

  const teeth = useMemo(() => Array.from({ length: 12 }, (_, i) => (i / 12) * Math.PI * 2), []);

  return (
    <group position={position} rotation={[Math.PI / 2, 0, 0]}>
      <group ref={spinRef}>
        <mesh>
          <cylinderGeometry args={[tapeRadius, tapeRadius, 0.01, 40]} />
          <meshStandardMaterial color="#251d18" roughness={0.3} metalness={0.38} />
        </mesh>
        <mesh position={[0, 0.0056, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.148, tapeRadius - 0.006, 40]} />
          <meshStandardMaterial
            color="#403126"
            roughness={0.18}
            metalness={0.54}
            side={THREE.DoubleSide}
          />
        </mesh>
        <mesh position={[0, 0.006, 0]}>
          <cylinderGeometry args={[0.146, 0.146, 0.006, 32]} />
          <meshStandardMaterial color="#ede9e0" roughness={0.34} metalness={0.05} />
        </mesh>
        <mesh position={[0, 0.0085, 0]}>
          <cylinderGeometry args={[0.072, 0.072, 0.005, 24]} />
          <meshStandardMaterial color="#1f1f22" roughness={0.56} />
        </mesh>
        {teeth.map((angle, idx) => (
          <mesh
            key={idx}
            position={[Math.cos(angle) * 0.052, 0.011, Math.sin(angle) * 0.052]}
            rotation={[0, -angle, 0]}
          >
            <boxGeometry args={[0.017, 0.005, 0.013]} />
            <meshStandardMaterial color="#f5f1e8" roughness={0.36} />
          </mesh>
        ))}
        {[0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].map((angle, idx) => (
          <mesh
            key={`rib-${idx}`}
            position={[Math.cos(angle) * 0.11, 0.0095, Math.sin(angle) * 0.11]}
            rotation={[0, -angle, 0]}
          >
            <boxGeometry args={[0.042, 0.004, 0.012]} />
            <meshStandardMaterial color="#c9c1b4" roughness={0.44} />
          </mesh>
        ))}
      </group>
    </group>
  );
};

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

  const plasticPbr = useMemo(() => getMoldedPlasticPbr(2, 3, 8), []);

  const shellMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#252423',
        roughness: 0.56,
        roughnessMap: plasticPbr.roughnessMap,
        normalMap: plasticPbr.normalMap,
        normalScale: new THREE.Vector2(0.22, 0.22),
        metalness: 0.12,
        clearcoat: 0.18,
        clearcoatRoughness: 0.42,
      }),
    [plasticPbr]
  );

  const flapMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#302f2e',
        roughness: 0.46,
        roughnessMap: plasticPbr.roughnessMap,
        normalMap: plasticPbr.normalMap,
        normalScale: new THREE.Vector2(0.18, 0.18),
        metalness: 0.15,
        clearcoat: 0.24,
        clearcoatRoughness: 0.36,
      }),
    [plasticPbr]
  );

  const screwMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#7a797d',
        roughness: 0.28,
        metalness: 0.88,
      }),
    []
  );

  const windowY1 = 0.47;
  const windowY2 = -0.47;
  const windowX = 0.03;

  return (
    <group
      name={`cassette-${entry.id}`}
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
      {/* Main aged matte ABS housing shell */}
      <mesh material={shellMat} castShadow receiveShadow>
        <boxGeometry args={[CASSETTE_W - 0.06, CASSETTE_H, CASSETTE_D]} />
      </mesh>

      {/* Textured outer shoulder grip ribbing matching molded ABS VHS reference */}
      {[-0.84, -0.80, -0.76, -0.72, 0.72, 0.76, 0.80, 0.84].map((ry, i) => (
        <mesh key={`front-rib-${i}`} position={[0.04, ry, CASSETTE_D / 2 + 0.002]}>
          <boxGeometry args={[CASSETTE_W - 0.22, 0.012, 0.006]} />
          <meshStandardMaterial color="#181716" roughness={0.68} metalness={0.08} />
        </mesh>
      ))}

      {/* Short end edge grips */}
      {[-0.86, 0.86].map((yPos, i) => (
        <mesh key={i} position={[0, yPos, 0]} material={flapMat}>
          <boxGeometry args={[CASSETTE_W - 0.04, 0.08, CASSETTE_D + 0.004]} />
        </mesh>
      ))}

      {/* Hinged magnetic tape flap along -X */}
      <mesh position={[-(CASSETTE_W / 2 - 0.02), 0, 0]} material={flapMat}>
        <boxGeometry args={[0.075, CASSETTE_H - 0.04, CASSETTE_D + 0.008]} />
      </mesh>
      {[-0.78, 0.78].map((yPos, i) => (
        <mesh
          key={i}
          position={[-(CASSETTE_W / 2 - 0.04), yPos, CASSETTE_D / 2 + 0.006]}
          rotation={[Math.PI / 2, 0, 0]}
        >
          <cylinderGeometry args={[0.012, 0.012, 0.014, 12]} />
          <primitive object={screwMat} attach="material" />
        </mesh>
      ))}

      {/* Printed cassette spine / edge label along +X exposed edge */}
      <mesh
        position={[CASSETTE_W / 2 - 0.029, 0, 0]}
        rotation={[0, Math.PI / 2, -Math.PI / 2]}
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
        <planeGeometry args={[CASSETTE_H - 0.24, CASSETTE_D - 0.045]} />
        <meshStandardMaterial map={spineLabelTex} roughness={0.78} metalness={0.0} color="#ffffff" />
      </mesh>

      {/* Grip ridges beside +X edge label */}
      {[-0.78, -0.74, -0.7, 0.7, 0.74, 0.78].map((yPos, idx) => (
        <mesh key={idx} position={[CASSETTE_W / 2 - 0.028, yPos, 0]}>
          <boxGeometry args={[0.008, 0.016, CASSETTE_D - 0.04]} />
          <meshStandardMaterial color="#101012" roughness={0.8} />
        </mesh>
      ))}

      {/* Recessed transparent viewing chambers (+Z) */}
      {[windowY1, windowY2].map((wy, idx) => (
        <group key={idx} position={[windowX, wy, 0]}>
          <mesh position={[0, 0, CASSETTE_D / 2 + 0.002]}>
            <planeGeometry args={[0.58, 0.58]} />
            <meshStandardMaterial color="#0b0b0d" roughness={0.95} />
          </mesh>
          <SpoolAssembly
            position={[0, 0, CASSETTE_D / 2 + 0.007]}
            tapeRadius={idx === 0 ? 0.25 : 0.195}
            spinReels={spinReels}
            direction={idx === 0 ? 1 : 0.78}
          />
          <mesh position={[0, 0.295, CASSETTE_D / 2 + 0.011]} material={shellMat}>
            <boxGeometry args={[0.62, 0.036, 0.022]} />
          </mesh>
          <mesh position={[0, -0.295, CASSETTE_D / 2 + 0.011]} material={shellMat}>
            <boxGeometry args={[0.62, 0.036, 0.022]} />
          </mesh>
          <mesh position={[-0.295, 0, CASSETTE_D / 2 + 0.011]} material={shellMat}>
            <boxGeometry args={[0.034, 0.62, 0.022]} />
          </mesh>
          <mesh position={[0.295, 0, CASSETTE_D / 2 + 0.011]} material={shellMat}>
            <boxGeometry args={[0.034, 0.62, 0.022]} />
          </mesh>
          <mesh position={[0, 0, CASSETTE_D / 2 + 0.021]}>
            <planeGeometry args={[0.56, 0.56]} />
            <meshPhysicalMaterial
              color="#e6eef7"
              transparent
              opacity={0.16}
              roughness={0.04}
              metalness={0.02}
              clearcoat={1.0}
              clearcoatRoughness={0.05}
              reflectivity={0.96}
              depthWrite={false}
            />
          </mesh>
        </group>
      ))}

      {/* Center Front Face Adhesive Sticker Label (+Z) with click-to-zoom hit zone */}
      <group position={[windowX, 0, CASSETTE_D / 2 + 0.003]}>
        <mesh position={[0, 0, -0.001]}>
          <planeGeometry args={[0.74, 0.31]} />
          <meshStandardMaterial color="#121213" roughness={0.9} />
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
          <planeGeometry args={[0.71, 0.28]} />
          <meshStandardMaterial map={faceLabelTex} roughness={0.82} metalness={0.0} color="#ffffff" />
        </mesh>
      </group>

      {/* Authentic back-side structural seam & molded screws (-Z) */}
      <group position={[0, 0, -(CASSETTE_D / 2 + 0.003)]} rotation={[0, Math.PI, 0]}>
        <mesh position={[0.03, 0, 0]}>
          <planeGeometry args={[0.62, 1.56]} />
          <meshStandardMaterial color="#1a1a1d" roughness={0.78} />
        </mesh>
        {[windowY1, windowY2].map((wy, i) => (
          <group key={i} position={[-0.03, wy, 0.002]}>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.135, 0.135, 0.008, 24]} />
              <meshStandardMaterial color="#0d0d0e" roughness={0.9} />
            </mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.002]}>
              <cylinderGeometry args={[0.055, 0.055, 0.01, 16]} />
              <meshStandardMaterial color="#ded9cf" roughness={0.45} />
            </mesh>
          </group>
        ))}
        {[
          [-0.36, 0.78],
          [0.36, 0.78],
          [-0.36, -0.78],
          [0.36, -0.78],
          [0.02, 0.0],
        ].map(([sx, sy], i) => (
          <mesh key={i} position={[sx, sy, 0.003]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.024, 0.024, 0.008, 12]} />
            <primitive object={screwMat} attach="material" />
          </mesh>
        ))}
      </group>
    </group>
  );
};
