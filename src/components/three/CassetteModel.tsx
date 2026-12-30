import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { VhsEntry } from '../../types/vhs';
import { getVhsSlotTexture } from '../../utils/textureCache';

interface CassetteModelProps {
  entry: VhsEntry;
  spinReels?: boolean;
  onClick?: (e: THREE.Event) => void;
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
        {/* Wound magnetic oxide tape pancake */}
        <mesh>
          <cylinderGeometry args={[tapeRadius, tapeRadius, 0.01, 40]} />
          <meshStandardMaterial color="#251d18" roughness={0.32} metalness={0.36} />
        </mesh>
        {/* Subtle concentric tape sheen ring lying flat on top of pancake */}
        <mesh position={[0, 0.0056, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.148, tapeRadius - 0.006, 40]} />
          <meshStandardMaterial
            color="#3d3028"
            roughness={0.22}
            metalness={0.48}
            side={THREE.DoubleSide}
          />
        </mesh>
        {/* White molded reel flange */}
        <mesh position={[0, 0.006, 0]}>
          <cylinderGeometry args={[0.146, 0.146, 0.006, 32]} />
          <meshStandardMaterial color="#ebe7de" roughness={0.36} metalness={0.04} />
        </mesh>
        {/* Dark recessed center drive hub */}
        <mesh position={[0, 0.0085, 0]}>
          <cylinderGeometry args={[0.072, 0.072, 0.005, 24]} />
          <meshStandardMaterial color="#1f1f22" roughness={0.58} />
        </mesh>
        {/* Gear teeth ring inside center hub */}
        {teeth.map((angle, idx) => (
          <mesh
            key={idx}
            position={[Math.cos(angle) * 0.052, 0.011, Math.sin(angle) * 0.052]}
            rotation={[0, -angle, 0]}
          >
            <boxGeometry args={[0.017, 0.005, 0.013]} />
            <meshStandardMaterial color="#f2eee6" roughness={0.4} />
          </mesh>
        ))}
        {/* Three classic molded flange ribs for clear spin motion */}
        {[0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].map((angle, idx) => (
          <mesh
            key={`rib-${idx}`}
            position={[Math.cos(angle) * 0.11, 0.0095, Math.sin(angle) * 0.11]}
            rotation={[0, -angle, 0]}
          >
            <boxGeometry args={[0.042, 0.004, 0.012]} />
            <meshStandardMaterial color="#c4bdb0" roughness={0.48} />
          </mesh>
        ))}
      </group>
    </group>
  );
};

export const CassetteModel: React.FC<CassetteModelProps> = ({
  entry,
  spinReels = false,
}) => {
  const faceLabelTex = useMemo(
    () => getVhsSlotTexture(entry, 'cassetteLabel'),
    [entry.id, entry.textures.cassetteLabel, entry.updatedAt, entry.title, entry.subtitle, entry.year, entry.palette.primary, entry.palette.accent]
  );

  const spineLabelTex = useMemo(
    () => getVhsSlotTexture(entry, 'cassetteSpine'),
    [entry.id, entry.textures.cassetteSpine, entry.updatedAt, entry.title, entry.year, entry.palette.primary, entry.palette.accent]
  );

  const shellMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#26262a',
        roughness: 0.56,
        metalness: 0.12,
      }),
    []
  );

  const flapMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#303036',
        roughness: 0.42,
        metalness: 0.14,
      }),
    []
  );

  const screwMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#5a5a5d',
        roughness: 0.35,
        metalness: 0.78,
      }),
    []
  );

  const windowY1 = 0.47;
  const windowY2 = -0.47;
  const windowX = 0.03;

  return (
    <group name={`cassette-${entry.id}`}>
      {/* Main matte black ABS housing shell */}
      <mesh material={shellMat} castShadow receiveShadow>
        <boxGeometry args={[CASSETTE_W - 0.06, CASSETTE_H, CASSETTE_D]} />
      </mesh>

      {/* Recessed matte edge grip strips on top/bottom short ends */}
      {[-0.86, 0.86].map((yPos, i) => (
        <mesh key={i} position={[0, yPos, 0]} material={flapMat} castShadow>
          <boxGeometry args={[CASSETTE_W - 0.04, 0.08, CASSETTE_D + 0.004]} />
        </mesh>
      ))}

      {/* Hinged magnetic tape protective lid flap along -X edge */}
      <mesh position={[-(CASSETTE_W / 2 - 0.02), 0, 0]} material={flapMat} castShadow>
        <boxGeometry args={[0.075, CASSETTE_H - 0.04, CASSETTE_D + 0.008]} />
      </mesh>
      {/* Subtle metallic flap pivot hinge pins */}
      {[-0.78, 0.78].map((yPos, i) => (
        <mesh key={i} position={[-(CASSETTE_W / 2 - 0.04), yPos, CASSETTE_D / 2 + 0.006]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.012, 0.012, 0.014, 12]} />
          <primitive object={screwMat} attach="material" />
        </mesh>
      ))}

      {/* Printed cassette spine / edge label along +X exposed edge */}
      <mesh position={[CASSETTE_W / 2 - 0.029, 0, 0]} rotation={[0, Math.PI / 2, -Math.PI / 2]}>
        <planeGeometry args={[CASSETTE_H - 0.24, CASSETTE_D - 0.045]} />
        <meshStandardMaterial
          map={spineLabelTex}
          roughness={0.78}
          metalness={0.0}
          color="#ffffff"
        />
      </mesh>

      {/* Grip ridges next to +X label edge */}
      {[-0.78, -0.74, -0.7, 0.7, 0.74, 0.78].map((yPos, idx) => (
        <mesh key={idx} position={[CASSETTE_W / 2 - 0.028, yPos, 0]}>
          <boxGeometry args={[0.008, 0.016, CASSETTE_D - 0.04]} />
          <meshStandardMaterial color="#101012" roughness={0.8} />
        </mesh>
      ))}

      {/* Recessed transparent viewing chambers (front +Z) */}
      {[windowY1, windowY2].map((wy, idx) => (
        <group key={idx} position={[windowX, wy, 0]}>
          {/* Dark recessed window chamber floor sitting just above ABS face */}
          <mesh position={[0, 0, CASSETTE_D / 2 + 0.002]}>
            <planeGeometry args={[0.58, 0.58]} />
            <meshStandardMaterial color="#0b0b0d" roughness={0.95} />
          </mesh>
          {/* Visible rotating white VHS spools + magnetic tape pancake */}
          <SpoolAssembly
            position={[0, 0, CASSETTE_D / 2 + 0.007]}
            tapeRadius={idx === 0 ? 0.25 : 0.195}
            spinReels={spinReels}
            direction={idx === 0 ? 1 : 0.78}
          />
          {/* Beveled molded plastic frame around each clear window */}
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
          {/* Clear glossy acrylic window pane */}
          <mesh position={[0, 0, CASSETTE_D / 2 + 0.021]}>
            <planeGeometry args={[0.56, 0.56]} />
            <meshPhysicalMaterial
              color="#dce6f2"
              transparent
              opacity={0.14}
              roughness={0.08}
              metalness={0.0}
              reflectivity={0.9}
              depthWrite={false}
            />
          </mesh>
        </group>
      ))}

      {/* Center Front Face Adhesive Sticker Label (+Z) */}
      <group position={[windowX, 0, CASSETTE_D / 2 + 0.003]}>
        {/* Slight recessed sticker bed */}
        <mesh position={[0, 0, -0.001]}>
          <planeGeometry args={[0.74, 0.31]} />
          <meshStandardMaterial color="#121213" roughness={0.9} />
        </mesh>
        <mesh>
          <planeGeometry args={[0.71, 0.28]} />
          <meshStandardMaterial
            map={faceLabelTex}
            roughness={0.82}
            metalness={0.0}
            color="#ffffff"
          />
        </mesh>
      </group>

      {/* Authentic back-side structural seam & molded screws (-Z) */}
      <group position={[0, 0, -(CASSETTE_D / 2 + 0.003)]} rotation={[0, Math.PI, 0]}>
        <mesh position={[0.03, 0, 0]}>
          <planeGeometry args={[0.62, 1.56]} />
          <meshStandardMaterial color="#171719" roughness={0.78} />
        </mesh>
        {/* Two recessed reel drive holes visible on the back */}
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
        {/* Five classic VHS casing screws */}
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
