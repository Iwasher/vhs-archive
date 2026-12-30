import React, { useMemo } from 'react';
import * as THREE from 'three';
import { getWalnutPbr } from '../../utils/proceduralPbr';
import type { VhsEntry } from '../../types/vhs';
import { getVhsSlotTexture } from '../../utils/textureCache';

interface WalnutAlcoveProps {
  mode: 'wave' | 'shelf' | 'focus' | 'vcr';
  entries?: VhsEntry[];
  wearLevel?: number;
}

/**
 * Photorealistic dark walnut wood alcove shelf & VCR console backdrop matching
 * all 4 visual target images. Uses tileable Sobel normal + roughness PBR maps.
 */
export const WalnutAlcove: React.FC<WalnutAlcoveProps> = ({
  mode,
  entries = [],
  wearLevel = 0.72,
}) => {
  const walnutBack = useMemo(() => getWalnutPbr(3, 1.5, 8), []);
  const walnutPlank = useMemo(() => getWalnutPbr(4, 1, 8), []);
  const walnutSide = useMemo(() => getWalnutPbr(1, 2, 8), []);
  const woodNormalScale = useMemo(() => new THREE.Vector2(0.45, 0.45), []);

  // Small decorative background VHS spines recessed softly on the shelf in VCR & Focus views
  const bgSpines = useMemo(() => entries.slice(0, 4), [entries]);

  if (mode === 'vcr') {
    return (
      <group name="walnut-vcr-console">
        {/* Walnut media console tabletop directly beneath the Sharp VC-779E feet */}
        <mesh position={[0, -1.29, 0.25]} receiveShadow>
          <boxGeometry args={[6.8, 0.14, 3.2]} />
          <meshStandardMaterial
            map={walnutPlank.map}
            roughnessMap={walnutPlank.roughnessMap}
            normalMap={walnutPlank.normalMap}
            normalScale={woodNormalScale}
            roughness={0.58}
            metalness={0.04}
          />
        </mesh>
        {/* Dark recessed console front bevel edge */}
        <mesh position={[0, -1.42, 1.72]}>
          <boxGeometry args={[6.8, 0.16, 0.18]} />
          <meshStandardMaterial color="#160f0a" roughness={0.62} />
        </mesh>

        {/* Warm dark walnut rear bookshelf behind the VCR */}
        <mesh position={[0, 0.65, -2.2]} receiveShadow>
          <planeGeometry args={[12, 6.2]} />
          <meshStandardMaterial
            map={walnutBack.map}
            roughnessMap={walnutBack.roughnessMap}
            normalMap={walnutBack.normalMap}
            roughness={0.72}
            metalness={0.02}
            color="#5c4638"
          />
        </mesh>

        {/* Rear upper shelf divider holding subtle VHS spines */}
        <mesh position={[0, -0.32, -1.65]}>
          <boxGeometry args={[7.2, 0.14, 1.0]} />
          <meshStandardMaterial
            map={walnutPlank.map}
            roughnessMap={walnutPlank.roughnessMap}
            normalMap={walnutPlank.normalMap}
            roughness={0.64}
          />
        </mesh>
        <mesh position={[0, 1.85, -1.65]}>
          <boxGeometry args={[7.2, 0.16, 1.0]} />
          <meshStandardMaterial
            map={walnutPlank.map}
            roughnessMap={walnutPlank.roughnessMap}
            normalMap={walnutPlank.normalMap}
            roughness={0.64}
          />
        </mesh>

        {/* Side vertical walnut bookend walls */}
        <mesh position={[-3.25, 0.6, -1.65]}>
          <boxGeometry args={[0.22, 4.6, 1.15]} />
          <meshStandardMaterial
            map={walnutSide.map}
            roughnessMap={walnutSide.roughnessMap}
            normalMap={walnutSide.normalMap}
            roughness={0.68}
          />
        </mesh>
        <mesh position={[3.25, 0.6, -1.65]}>
          <boxGeometry args={[0.22, 4.6, 1.15]} />
          <meshStandardMaterial
            map={walnutSide.map}
            roughnessMap={walnutSide.roughnessMap}
            normalMap={walnutSide.normalMap}
            roughness={0.68}
          />
        </mesh>

        {/* Softly lit upright VHS spines resting on the rear shelf */}
        {bgSpines.map((e, i) => {
          const spineTex = getVhsSlotTexture(e, 'spine', wearLevel);
          const xPos = i === 0 ? -1.45 : 0.85 + (i - 1) * 0.44;
          return (
            <group key={e.id} position={[xPos, 0.68, -1.65]}>
              <mesh>
                <boxGeometry args={[0.24, 1.84, 1.02]} />
                <meshStandardMaterial color="#1a1715" roughness={0.82} />
              </mesh>
              <mesh position={[0, 0, 0.515]}>
                <planeGeometry args={[0.24, 1.84]} />
                <meshStandardMaterial map={spineTex} color="#a89e92" roughness={0.8} />
              </mesh>
            </group>
          );
        })}
      </group>
    );
  }

  if (mode === 'focus') {
    return (
      <group name="focus-dark-backdrop">
        {/* Matte warm-black studio wall behind open clamshell / cassette */}
        <mesh position={[-1.4, 0, -1.55]} receiveShadow>
          <planeGeometry args={[14, 9]} />
          <meshStandardMaterial color="#151413" roughness={0.82} metalness={0.08} />
        </mesh>
        {/* Subtle recessed dark walnut bookshelf flank visible on the right edge (target image 3) */}
        <group position={[4.6, 0, -1.65]}>
          <mesh position={[0, 0, -0.45]}>
            <planeGeometry args={[4.2, 6.2]} />
            <meshStandardMaterial
              map={walnutBack.map}
              roughnessMap={walnutBack.roughnessMap}
              normalMap={walnutBack.normalMap}
              roughness={0.76}
              color="#473528"
            />
          </mesh>
          <mesh position={[-1.65, 0, 0]}>
            <boxGeometry args={[0.16, 6.2, 1.1]} />
            <meshStandardMaterial
              map={walnutSide.map}
              roughnessMap={walnutSide.roughnessMap}
              normalMap={walnutSide.normalMap}
              roughness={0.68}
            />
          </mesh>
          <mesh position={[0, -0.95, 0]}>
            <boxGeometry args={[3.4, 0.12, 1.0]} />
            <meshStandardMaterial
              map={walnutPlank.map}
              roughnessMap={walnutPlank.roughnessMap}
              normalMap={walnutPlank.normalMap}
              roughness={0.64}
            />
          </mesh>
          <mesh position={[0, 1.12, 0]}>
            <boxGeometry args={[3.4, 0.12, 1.0]} />
            <meshStandardMaterial
              map={walnutPlank.map}
              roughnessMap={walnutPlank.roughnessMap}
              normalMap={walnutPlank.normalMap}
              roughness={0.64}
            />
          </mesh>
          {bgSpines.map((e, i) => {
            const spineTex = getVhsSlotTexture(e, 'spine', wearLevel);
            return (
              <group key={e.id} position={[-1.12 + i * 0.42, 0.04, 0.05]}>
                <mesh>
                  <boxGeometry args={[0.25, 1.86, 0.96]} />
                  <meshStandardMaterial color="#181513" roughness={0.85} />
                </mesh>
                <mesh position={[0, 0, 0.485]}>
                  <planeGeometry args={[0.25, 1.86]} />
                  <meshStandardMaterial map={spineTex} color="#9c9386" roughness={0.82} />
                </mesh>
              </group>
            );
          })}
        </group>
      </group>
    );
  }

  // Browse Mode ('wave' and 'shelf') — Warm tungsten-lit dark walnut shelf alcove
  const shelfY = mode === 'shelf' ? -1.04 : -1.52;
  const backZ = mode === 'shelf' ? -1.42 : -2.65;

  return (
    <group name="walnut-shelf-alcove">
      {/* Rear warm dark walnut wood panel */}
      <mesh position={[0, 0.35, backZ]} receiveShadow>
        <planeGeometry args={[18, 7.6]} />
        <meshStandardMaterial
          map={walnutBack.map}
          roughnessMap={walnutBack.roughnessMap}
          normalMap={walnutBack.normalMap}
          roughness={0.74}
          metalness={0.02}
          color="#6b4e38"
        />
      </mesh>

      {/* Bottom walnut shelf plank */}
      <mesh position={[0, shelfY, backZ + 1.45]} receiveShadow>
        <boxGeometry args={[18, 0.18, 3.8]} />
        <meshStandardMaterial
          map={walnutPlank.map}
          roughnessMap={walnutPlank.roughnessMap}
          normalMap={walnutPlank.normalMap}
          roughness={0.58}
          metalness={0.04}
          color="#765740"
        />
      </mesh>

      {/* Upper overhang soffit */}
      <mesh position={[0, 2.25, backZ + 1.35]}>
        <boxGeometry args={[18, 0.24, 3.4]} />
        <meshStandardMaterial
          map={walnutPlank.map}
          roughnessMap={walnutPlank.roughnessMap}
          normalMap={walnutPlank.normalMap}
          roughness={0.65}
          color="#3b2a1e"
        />
      </mesh>

      {/* Left & Right framing alcove sides */}
      <mesh position={[-5.95, 0.45, backZ + 1.4]}>
        <boxGeometry args={[0.38, 6.2, 3.5]} />
        <meshStandardMaterial
          map={walnutSide.map}
          roughnessMap={walnutSide.roughnessMap}
          normalMap={walnutSide.normalMap}
          roughness={0.7}
          color="#3b291d"
        />
      </mesh>
      <mesh position={[5.95, 0.45, backZ + 1.4]}>
        <boxGeometry args={[0.38, 6.2, 3.5]} />
        <meshStandardMaterial
          map={walnutSide.map}
          roughnessMap={walnutSide.roughnessMap}
          normalMap={walnutSide.normalMap}
          roughness={0.7}
          color="#3b291d"
        />
      </mesh>
    </group>
  );
};
