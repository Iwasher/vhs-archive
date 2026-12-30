import React, { useMemo } from 'react';
import * as THREE from 'three';
import type { VhsEntry } from '../../types/vhs';
import { getAoGradientTexture, getWalnutPbr } from '../../utils/proceduralPbr';
import { getVhsSlotTexture } from '../../utils/textureCache';

export type AlcoveSceneMode = 'wave' | 'shelf' | 'focus' | 'vcr';

interface WalnutAlcoveProps {
  mode: AlcoveSceneMode;
  entries: VhsEntry[];
  wearLevel: number;
}

const SpineBookProps: React.FC<{
  entries: VhsEntry[];
  position: [number, number, number];
  scale?: number;
  wearLevel: number;
  count?: number;
}> = ({ entries, position, scale = 0.86, wearLevel, count = 4 }) => {
  const slice = useMemo(() => entries.slice(0, count), [entries, count]);
  const texList = useMemo(
    () => slice.map((e) => getVhsSlotTexture(e, 'spine', wearLevel)),
    [slice, wearLevel]
  );

  const spacing = 0.34 * scale;

  return (
    <group position={position}>
      {slice.map((entry, idx) => (
        <group
          key={`prop-${entry.id}`}
          position={[(idx - (slice.length - 1) / 2) * spacing, 0.94 * scale, -idx * 0.01]}
          rotation={[0, 0.14 - idx * 0.02, 0]}
        >
          {/* Solid dark slipcase body */}
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.25 * scale, 1.88 * scale, 1.04 * scale]} />
            <meshStandardMaterial color="#181412" roughness={0.82} metalness={0.04} />
          </mesh>
          {/* Crisp spine texture facing camera */}
          <mesh position={[0, 0, 0.522 * scale]}>
            <planeGeometry args={[0.25 * scale, 1.88 * scale]} />
            <meshPhysicalMaterial
              map={texList[idx]}
              color="#c8b9a6"
              roughness={0.68}
              clearcoat={0.28}
              clearcoatRoughness={0.35}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
};

/**
 * Pure Three.js warm dark walnut wood alcove, shelving planks, studio backdrop & media console
 * matching all 4 photorealistic target images with zero external downloads or post-processing addons.
 */
export const WalnutAlcove: React.FC<WalnutAlcoveProps> = ({ mode, entries, wearLevel }) => {
  const wallWalnut = useMemo(() => getWalnutPbr(2.6, 1.8, 8), []);
  const shelfWalnut = useMemo(() => getWalnutPbr(3.2, 1.1, 8), []);
  const consoleWalnut = useMemo(() => getWalnutPbr(2.2, 1.0, 8), []);
  const aoTex = useMemo(() => getAoGradientTexture(), []);

  if (mode === 'wave') {
    return (
      <group name="walnut-alcove-wave">
        {/* Recessed dark matte walnut back panel catching soft warm tungsten falloff */}
        <mesh position={[0, -0.02, -3.95]} receiveShadow>
          <planeGeometry args={[22, 9.2]} />
          <meshStandardMaterial
            map={wallWalnut.map}
            roughnessMap={wallWalnut.roughnessMap}
            normalMap={wallWalnut.normalMap}
            normalScale={new THREE.Vector2(0.24, 0.24)}
            color="#7a563b"
            roughness={0.92}
            metalness={0.02}
          />
        </mesh>

        {/* Bottom thick satin-matte walnut shelf plank */}
        <mesh position={[0, -1.86, -1.1]} receiveShadow castShadow>
          <boxGeometry args={[22, 0.22, 6.2]} />
          <meshPhysicalMaterial
            map={shelfWalnut.map}
            roughnessMap={shelfWalnut.roughnessMap}
            normalMap={shelfWalnut.normalMap}
            normalScale={new THREE.Vector2(0.22, 0.22)}
            color="#66462e"
            roughness={0.82}
            metalness={0.02}
            clearcoat={0.06}
            clearcoatRoughness={0.68}
          />
        </mesh>

        {/* Top walnut soffit overhang beam */}
        <mesh position={[0, 2.52, -1.1]} receiveShadow>
          <boxGeometry args={[22, 0.26, 6.2]} />
          <meshStandardMaterial
            map={shelfWalnut.map}
            normalMap={shelfWalnut.normalMap}
            normalScale={new THREE.Vector2(0.25, 0.25)}
            color="#4d3423"
            roughness={0.8}
          />
        </mesh>

        {/* Wide deep side framing walls (plenty of clearance for diagonal wave tapes!) */}
        <mesh position={[-7.6, 0.2, -1.1]} rotation={[0, Math.PI / 2, 0]} receiveShadow>
          <planeGeometry args={[6.6, 7.2]} />
          <meshStandardMaterial
            map={wallWalnut.map}
            normalMap={wallWalnut.normalMap}
            normalScale={new THREE.Vector2(0.25, 0.25)}
            color="#3e291b"
            roughness={0.85}
          />
        </mesh>
        <mesh position={[7.6, 0.2, -1.1]} rotation={[0, -Math.PI / 2, 0]} receiveShadow>
          <planeGeometry args={[6.6, 7.2]} />
          <meshStandardMaterial
            map={wallWalnut.map}
            normalMap={wallWalnut.normalMap}
            normalScale={new THREE.Vector2(0.25, 0.25)}
            color="#362317"
            roughness={0.85}
          />
        </mesh>

        {/* Zero-cost soft crevice AO strips along top soffit & bottom back seam */}
        <mesh position={[0, -1.48, -3.92]}>
          <planeGeometry args={[22, 0.56]} />
          <meshBasicMaterial
            map={aoTex}
            transparent
            opacity={0.72}
            depthWrite={false}
          />
        </mesh>
        <mesh position={[0, 2.12, -3.92]} rotation={[0, 0, Math.PI]}>
          <planeGeometry args={[22, 0.62]} />
          <meshBasicMaterial
            map={aoTex}
            transparent
            opacity={0.82}
            depthWrite={false}
          />
        </mesh>
      </group>
    );
  }

  if (mode === 'shelf') {
    return (
      <group name="walnut-alcove-shelf">
        {/* Closer warm walnut back panel with vertical grain catching overhead tungsten wash */}
        <mesh position={[0, 0.12, -1.48]} rotation={[0, 0, Math.PI / 2]} receiveShadow>
          <planeGeometry args={[6.6, 15.0]} />
          <meshStandardMaterial
            map={wallWalnut.map}
            roughnessMap={wallWalnut.roughnessMap}
            normalMap={wallWalnut.normalMap}
            normalScale={new THREE.Vector2(0.32, 0.32)}
            color="#bc8a62"
            roughness={0.78}
            metalness={0.04}
          />
        </mesh>

        {/* Grounding walnut shelf plank right underneath flanking upright VHS spines (top at y = -0.90!) */}
        <mesh position={[0, -1.0, -0.35]} receiveShadow castShadow>
          <boxGeometry args={[15.0, 0.2, 2.65]} />
          <meshPhysicalMaterial
            map={shelfWalnut.map}
            roughnessMap={shelfWalnut.roughnessMap}
            normalMap={shelfWalnut.normalMap}
            normalScale={new THREE.Vector2(0.28, 0.28)}
            color="#8a6041"
            roughness={0.66}
            metalness={0.04}
            clearcoat={0.14}
            clearcoatRoughness={0.55}
          />
        </mesh>

        {/* Top walnut shelf soffit overhang */}
        <mesh position={[0, 1.98, -0.35]} receiveShadow>
          <boxGeometry args={[14.5, 0.24, 2.6]} />
          <meshStandardMaterial
            map={shelfWalnut.map}
            normalMap={shelfWalnut.normalMap}
            color="#4a3121"
            roughness={0.76}
          />
        </mesh>

        {/* Dark espresso side alcove panels */}
        <mesh position={[-4.55, 0.4, -0.35]} rotation={[0, Math.PI / 2, 0]} receiveShadow>
          <planeGeometry args={[3.2, 4.8]} />
          <meshStandardMaterial
            map={wallWalnut.map}
            normalMap={wallWalnut.normalMap}
            color="#3f2a1c"
            roughness={0.82}
          />
        </mesh>
        <mesh position={[4.55, 0.4, -0.35]} rotation={[0, -Math.PI / 2, 0]} receiveShadow>
          <planeGeometry args={[3.2, 4.8]} />
          <meshStandardMaterial
            map={wallWalnut.map}
            normalMap={wallWalnut.normalMap}
            color="#382519"
            roughness={0.82}
          />
        </mesh>

        {/* Zero-cost soft crevice AO seams where back wall meets plank & soffit */}
        <mesh position={[0, -0.76, -1.44]}>
          <planeGeometry args={[14.5, 0.34]} />
          <meshBasicMaterial map={aoTex} transparent opacity={0.68} depthWrite={false} />
        </mesh>
        <mesh position={[0, 1.66, -1.44]} rotation={[0, 0, Math.PI]}>
          <planeGeometry args={[14.5, 0.44]} />
          <meshBasicMaterial map={aoTex} transparent opacity={0.75} depthWrite={false} />
        </mesh>
      </group>
    );
  }

  if (mode === 'focus') {
    return (
      <group name="walnut-alcove-focus">
        {/* Matte warm charcoal studio wall behind centered VHS/clamshell (matches Reference Image 3!) */}
        <mesh position={[-0.7, 0.0, -1.55]} receiveShadow>
          <planeGeometry args={[7.4, 7.6]} />
          <meshStandardMaterial
            color="#201e1c"
            roughness={0.92}
            metalness={0.04}
          />
        </mesh>

        {/* Vertical divider lip separating dark studio panel from right-hand walnut bookcase */}
        <mesh position={[1.48, 0.0, -1.25]} receiveShadow>
          <boxGeometry args={[0.14, 7.6, 1.1]} />
          <meshStandardMaterial
            map={wallWalnut.map}
            normalMap={wallWalnut.normalMap}
            color="#4a3122"
            roughness={0.72}
          />
        </mesh>

        {/* Right-edge softly lit walnut bookshelf backdrop */}
        <mesh position={[3.35, 0.0, -2.05]} receiveShadow>
          <planeGeometry args={[4.2, 7.6]} />
          <meshStandardMaterial
            map={wallWalnut.map}
            roughnessMap={wallWalnut.roughnessMap}
            normalMap={wallWalnut.normalMap}
            color="#5c3d29"
            roughness={0.78}
          />
        </mesh>

        {/* Middle & upper walnut shelves inside right bookcase */}
        <mesh position={[3.18, -0.78, -1.45]} receiveShadow castShadow>
          <boxGeometry args={[3.5, 0.14, 1.45]} />
          <meshPhysicalMaterial
            map={shelfWalnut.map}
            normalMap={shelfWalnut.normalMap}
            color="#6e4b34"
            roughness={0.56}
            clearcoat={0.18}
          />
        </mesh>
        <mesh position={[3.18, 1.05, -1.45]} receiveShadow castShadow>
          <boxGeometry args={[3.5, 0.14, 1.45]} />
          <meshPhysicalMaterial
            map={shelfWalnut.map}
            normalMap={shelfWalnut.normalMap}
            color="#66452f"
            roughness={0.58}
            clearcoat={0.18}
          />
        </mesh>

        {/* Softly lit upright VHS spines resting on right bookcase shelf */}
        <SpineBookProps
          entries={entries}
          position={[2.55, -0.71, -1.48]}
          scale={0.76}
          wearLevel={wearLevel}
          count={4}
        />

        {/* Subtle warm brass lamp base sitting on upper shelf edge (Reference Image 3 detail!) */}
        <group position={[2.82, 1.12, -1.4]}>
          <mesh>
            <cylinderGeometry args={[0.32, 0.36, 0.08, 28]} />
            <meshStandardMaterial color="#8f7447" roughness={0.28} metalness={0.9} />
          </mesh>
          <mesh position={[0, 0.42, 0]}>
            <cylinderGeometry args={[0.028, 0.036, 0.8, 14]} />
            <meshStandardMaterial color="#8a6e42" roughness={0.32} metalness={0.88} />
          </mesh>
        </group>
      </group>
    );
  }

  // mode === 'vcr' — Sharp VC-779E resting flush on dark walnut media console (feet bottom at y = -1.29!)
  return (
    <group name="walnut-alcove-vcr">
      {/* Dark walnut media console tabletop flush beneath VCR feet */}
      <mesh position={[0, -1.41, 0.1]} receiveShadow castShadow>
        <boxGeometry args={[5.55, 0.24, 3.05]} />
        <meshPhysicalMaterial
          map={consoleWalnut.map}
          roughnessMap={consoleWalnut.roughnessMap}
          normalMap={consoleWalnut.normalMap}
          normalScale={new THREE.Vector2(0.28, 0.28)}
          color="#a6724c"
          roughness={0.62}
          metalness={0.04}
          clearcoat={0.18}
          clearcoatRoughness={0.48}
        />
      </mesh>
      {/* Console lower shadow cabinet apron */}
      <mesh position={[0, -2.18, 0.0]}>
        <boxGeometry args={[5.2, 1.32, 2.7]} />
        <meshStandardMaterial color="#18100b" roughness={0.88} />
      </mesh>

      {/* Rear recessed walnut bookcase backdrop */}
      <mesh position={[0, 0.72, -2.18]} receiveShadow>
        <planeGeometry args={[6.8, 5.2]} />
        <meshStandardMaterial
          map={wallWalnut.map}
          roughnessMap={wallWalnut.roughnessMap}
          normalMap={wallWalnut.normalMap}
          normalScale={new THREE.Vector2(0.26, 0.26)}
          color="#7d563c"
          roughness={0.82}
        />
      </mesh>

      {/* Bookcase shelf plank directly behind VCR holding upright VHS spines */}
      <mesh position={[0, -0.45, -1.45]} receiveShadow>
        <boxGeometry args={[6.6, 0.14, 1.55]} />
        <meshStandardMaterial
          map={shelfWalnut.map}
          normalMap={shelfWalnut.normalMap}
          normalScale={new THREE.Vector2(0.24, 0.24)}
          color="#734e35"
          roughness={0.72}
        />
      </mesh>
      {/* Upper bookcase shelf ledge */}
      <mesh position={[0, 1.62, -1.45]} receiveShadow>
        <boxGeometry args={[6.6, 0.14, 1.55]} />
        <meshStandardMaterial
          map={shelfWalnut.map}
          normalMap={shelfWalnut.normalMap}
          normalScale={new THREE.Vector2(0.24, 0.24)}
          color="#523725"
          roughness={0.76}
        />
      </mesh>

      {/* Side dark walnut bookcase uprights */}
      <mesh position={[-2.95, 0.4, -1.45]} receiveShadow>
        <boxGeometry args={[0.26, 5.8, 1.65]} />
        <meshStandardMaterial
          map={wallWalnut.map}
          normalMap={wallWalnut.normalMap}
          normalScale={new THREE.Vector2(0.24, 0.24)}
          color="#4c3323"
          roughness={0.78}
        />
      </mesh>
      <mesh position={[2.95, 0.4, -1.45]} receiveShadow>
        <boxGeometry args={[0.26, 5.8, 1.65]} />
        <meshStandardMaterial
          map={wallWalnut.map}
          normalMap={wallWalnut.normalMap}
          normalScale={new THREE.Vector2(0.24, 0.24)}
          color="#4c3323"
          roughness={0.78}
        />
      </mesh>

      {/* Far flanking cabinet silhouettes framing edges in deep espresso shadow */}
      <mesh position={[-4.55, 0.2, -0.5]}>
        <boxGeometry args={[1.6, 6.2, 2.2]} />
        <meshStandardMaterial color="#1f140d" roughness={0.88} />
      </mesh>
      <mesh position={[4.55, 0.2, -0.5]}>
        <boxGeometry args={[1.6, 6.2, 2.2]} />
        <meshStandardMaterial color="#1b120b" roughness={0.88} />
      </mesh>

      {/* Upright VHS spines resting softly in background behind Sharp VC-779E (no duplicates!) */}
      <SpineBookProps
        entries={entries}
        position={[1.38, -0.38, -1.48]}
        scale={0.82}
        wearLevel={wearLevel}
        count={4}
      />
      {entries.length > 4 && (
        <SpineBookProps
          entries={[entries[entries.length - 1]]}
          position={[-0.95, -0.38, -1.48]}
          scale={0.82}
          wearLevel={wearLevel}
          count={1}
        />
      )}
    </group>
  );
};
