import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import gsap from 'gsap';
import * as THREE from 'three';
import type { TextZoomZone, VhsEntry } from '../../types/vhs';
import { getJewelHingePbr, getMoldedPlasticPbr } from '../../utils/proceduralPbr';
import { useVhsSlotTexture } from '../../utils/textureCache';
import { CompactDiscModel } from './CompactDiscModel';

export const CD_CASE_W = 1.46;
export const CD_CASE_H = 1.26;
export const CD_CASE_D = 0.125;
const HINGE_W = 0.115;
const DOOR_W = CD_CASE_W - HINGE_W;
const DISC_OFFSET_X = HINGE_W * 0.5 - 0.005;
const TRAY_NORMAL_SCALE = new THREE.Vector2(0.14, 0.14);
const HINGE_NORMAL_SCALE = new THREE.Vector2(0.25, 0.25);

interface CdJewelCaseModelProps {
  entry: VhsEntry;
  wearLevel?: number;
  /** 0 = closed case, 1 = clear front lid swung open to reveal disc inside tray */
  openProgress?: number;
  /** 0 = disc seated inside tray, 1 = jewel case exited offscreen & bare CD centered */
  discExtract?: number;
  /** Render ONLY bare floating CompactDisc (used in Corner Spin Focus Mode over music video) */
  bareDiscOnly?: boolean;
  /** Spin the Compact Disc motor */
  spinDisc?: boolean;
  /** Smoothly darken toward near-black when inactive on shelf */
  dimmed?: boolean;
  /** Enable direct text/cover/disc zoom click zones in 360° Inspect Mode */
  interactiveFocus?: boolean;
  textureTier?: 'shelf' | 'full';
  loadDetails?: boolean;
  loadPriority?: number;
  useGsap?: boolean;
  onSelect?: () => void;
  onCaseClick?: () => void;
  onDiscClick?: () => void;
  onTextZoneClick?: (zone: TextZoomZone) => void;
}

const ROSETTE_POSITIONS: [number, number][] = [
  [DISC_OFFSET_X - 0.49, 0.45],
  [DISC_OFFSET_X + 0.49, 0.45],
  [DISC_OFFSET_X - 0.49, -0.45],
  [DISC_OFFSET_X + 0.49, -0.45],
];

const HUB_SPOKE_ANGLES = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => (i * Math.PI) / 4);

export const CdJewelCaseModel: React.FC<CdJewelCaseModelProps> = React.memo(
  ({
    entry,
    wearLevel = 0.5,
    openProgress = 0,
    discExtract = 0,
    bareDiscOnly = false,
    spinDisc = false,
    dimmed = false,
    interactiveFocus = false,
    textureTier = 'full',
    loadDetails = true,
    loadPriority = 0,
    useGsap = true,
    onSelect,
    onCaseClick,
    onDiscClick,
    onTextZoneClick,
  }) => {
    const hingeRef = useRef<THREE.Group>(null);
    const caseShellRef = useRef<THREE.Group>(null);
    const discGroupRef = useRef<THREE.Group>(null);
    const artMatsRef = useRef<THREE.MeshPhysicalMaterial[]>([]);
    const currentTint = useRef(new THREE.Color('#ffffff'));
    const targetTintColor = useMemo(() => new THREE.Color(), []);
    const tintSettledRef = useRef(true);
    const prevExitedRef = useRef(false);

    const frontTex = useVhsSlotTexture(entry, 'frontCover', wearLevel, textureTier, !bareDiscOnly, loadPriority);
    const backTex = useVhsSlotTexture(entry, 'backCover', wearLevel, textureTier, !bareDiscOnly && loadDetails);
    const spineTex = useVhsSlotTexture(entry, 'spine', wearLevel, textureTier, !bareDiscOnly, loadPriority);

    const plasticPbr = useMemo(() => getMoldedPlasticPbr(2, 2, 8), []);
    const hingePbr = useMemo(() => getJewelHingePbr(8), []);

    const registerArtMat = (el: THREE.MeshPhysicalMaterial | null) => {
      if (el && !artMatsRef.current.includes(el)) {
        artMatsRef.current.push(el);
        el.color.copy(currentTint.current);
      }
    };

    useEffect(() => {
      artMatsRef.current = [];
    }, [bareDiscOnly]);

    useEffect(() => {
      tintSettledRef.current = false;
    }, [dimmed]);

    useFrame((_, rawDelta) => {
      if (tintSettledRef.current || bareDiscOnly) return;
      const delta = Math.min(rawDelta, 0.05);
      targetTintColor.set(dimmed ? '#5a5a5e' : '#ffffff');
      const alpha = 1 - Math.exp(-8 * delta);
      currentTint.current.lerp(targetTintColor, alpha);
      if (
        Math.abs(currentTint.current.r - targetTintColor.r) < 0.002 &&
        Math.abs(currentTint.current.g - targetTintColor.g) < 0.002 &&
        Math.abs(currentTint.current.b - targetTintColor.b) < 0.002
      ) {
        currentTint.current.copy(targetTintColor);
        tintSettledRef.current = true;
      }
      for (const mat of artMatsRef.current) {
        mat.color.copy(currentTint.current);
      }
    });

    // GSAP lid swing + disc extraction / case exit choreography
    useEffect(() => {
      if (bareDiscOnly) return;
      const dur = useGsap ? 0.65 : 0;

      if (hingeRef.current) {
        const targetRotY = -Math.PI * 0.92 * openProgress;
        if (useGsap) {
          gsap.to(hingeRef.current.rotation, {
            y: targetRotY,
            duration: dur,
            ease: 'power3.inOut',
            overwrite: 'auto',
          });
        } else {
          hingeRef.current.rotation.y = targetRotY;
        }
      }

      const discX = THREE.MathUtils.lerp(DISC_OFFSET_X, 0, discExtract);
      const discZ = THREE.MathUtils.lerp(0.012, 0.0, discExtract);
      if (discGroupRef.current) {
        if (useGsap) {
          gsap.to(discGroupRef.current.position, {
            x: discX,
            y: 0,
            z: discZ,
            duration: 0.68,
            ease: 'power3.inOut',
            overwrite: 'auto',
          });
        } else {
          discGroupRef.current.position.set(discX, 0, discZ);
        }
      }

      const boxShouldExit = discExtract > 0.5;
      if (caseShellRef.current) {
        const targetX = boxShouldExit ? -7.2 : 0;
        const targetZ = boxShouldExit ? -2.2 : 0;
        const targetRotY = boxShouldExit ? -0.34 : 0;
        const targetScale = boxShouldExit ? 0.78 : 1;

        if (useGsap) {
          if (boxShouldExit) {
            caseShellRef.current.visible = true;
            gsap.to(caseShellRef.current.position, {
              x: targetX,
              z: targetZ,
              duration: 0.68,
              ease: 'power3.in',
              overwrite: 'auto',
              onComplete: () => {
                if (caseShellRef.current && prevExitedRef.current) {
                  caseShellRef.current.visible = false;
                }
              },
            });
            gsap.to(caseShellRef.current.rotation, {
              y: targetRotY,
              duration: 0.68,
              ease: 'power3.in',
              overwrite: 'auto',
            });
            gsap.to(caseShellRef.current.scale, {
              x: targetScale,
              y: targetScale,
              z: targetScale,
              duration: 0.68,
              ease: 'power3.in',
              overwrite: 'auto',
            });
          } else {
            caseShellRef.current.visible = true;
            gsap.to(caseShellRef.current.position, {
              x: 0,
              y: 0,
              z: 0,
              duration: 0.66,
              ease: 'power3.out',
              overwrite: 'auto',
            });
            gsap.to(caseShellRef.current.rotation, {
              x: 0,
              y: 0,
              z: 0,
              duration: 0.66,
              ease: 'power3.out',
              overwrite: 'auto',
            });
            gsap.to(caseShellRef.current.scale, {
              x: 1,
              y: 1,
              z: 1,
              duration: 0.66,
              ease: 'power3.out',
              overwrite: 'auto',
            });
          }
        } else {
          caseShellRef.current.visible = !boxShouldExit;
          caseShellRef.current.position.set(targetX, 0, targetZ);
          caseShellRef.current.rotation.set(0, targetRotY, 0);
          caseShellRef.current.scale.setScalar(targetScale);
        }
        prevExitedRef.current = boxShouldExit;
      }
    }, [openProgress, discExtract, bareDiscOnly, useGsap]);

    if (bareDiscOnly) {
      // Bare CD spinning smoothly in the corner over the music video (tilted cleanly to catch iridescent studio glare)
      return (
        <group rotation={[0.20, -0.28, 0.04]} scale={1.08}>
          <CompactDiscModel
            entry={entry}
            spinning={spinDisc}
            spinSpeed={1.38}
            floating={spinDisc}
            textureTier={textureTier}
            loadDetails={true}
            onDiscClick={onDiscClick}
          />
        </group>
      );
    }

    const trayTone = entry.cdTrayTone || 'dark';
    const trayColor =
      trayTone === 'clear'
        ? dimmed
          ? '#4b5058'
          : '#c8d1da'
        : trayTone === 'white'
          ? dimmed
            ? '#6c6b66'
            : '#dfddd7'
          : dimmed
            ? '#0a0b0e'
            : '#16181c';
    const trayOpacity = trayTone === 'clear' ? 0.34 : 0.94;

    const handleFrontClick = (e: { stopPropagation: () => void }) => {
      e.stopPropagation();
      if (discExtract > 0.5) return;
      if (!interactiveFocus) {
        onSelect?.();
        return;
      }
      if (openProgress > 0.5 && onTextZoneClick) {
        onTextZoneClick('frontTitle');
      } else {
        onCaseClick?.();
      }
    };

    const handleBackClick = (e: { stopPropagation: () => void }) => {
      e.stopPropagation();
      if (discExtract > 0.5) return;
      if (interactiveFocus && onTextZoneClick) {
        onTextZoneClick('backSynopsis');
      } else {
        onSelect?.();
      }
    };

    const handleSpineClick = (e: { stopPropagation: () => void }) => {
      e.stopPropagation();
      if (discExtract > 0.5) return;
      if (interactiveFocus && onTextZoneClick) {
        onTextZoneClick('spineText');
      } else {
        onSelect?.();
      }
    };

    return (
      <group>
        {/* ================= JEWEL CASE BODY & CLEAR HINGED LID ================= */}
        <group ref={caseShellRef}>
          {/* Smoked / Clear Polystyrene Tray Backing */}
          <mesh
            position={[DISC_OFFSET_X, 0, -0.024]}
            castShadow
            receiveShadow
            onClick={handleFrontClick}
          >
            <boxGeometry args={[DOOR_W - 0.02, CD_CASE_H - 0.025, 0.018]} />
            <meshPhysicalMaterial
              color={trayColor}
              transparent
              opacity={trayOpacity}
              roughness={0.34}
              roughnessMap={plasticPbr.roughnessMap}
              normalMap={plasticPbr.normalMap}
              normalScale={TRAY_NORMAL_SCALE}
              metalness={0.08}
              clearcoat={0.75}
              clearcoatRoughness={0.18}
            />
          </mesh>

          {/* Back Tray Inlay Card (-Z) */}
          <mesh position={[DISC_OFFSET_X, 0, -CD_CASE_D / 2 + 0.016]} rotation={[0, Math.PI, 0]} onClick={handleBackClick}>
            <planeGeometry args={[DOOR_W - 0.04, CD_CASE_H - 0.04]} />
            <meshPhysicalMaterial
              ref={registerArtMat}
              map={backTex}
              roughness={0.62}
              metalness={0.02}
              clearcoat={0.22}
            />
          </mesh>

          {/* Clear Polystyrene Outer Back Acrylic Shell */}
          <mesh position={[0, 0, -CD_CASE_D / 2 + 0.006]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[CD_CASE_W - 0.01, CD_CASE_H - 0.01]} />
            <meshPhysicalMaterial
              color="#eef3f8"
              transparent
              opacity={0.22}
              roughness={0.07}
              clearcoat={1.0}
              clearcoatRoughness={0.04}
              reflectivity={1.0}
              depthWrite={false}
            />
          </mesh>

          {/* Four Molded Circular Corner Retention Rings */}
          {ROSETTE_POSITIONS.map(([rx, ry], idx) => (
            <mesh key={idx} position={[rx, ry, -0.011]}>
              <ringGeometry args={[0.105, 0.132, 32]} />
              <meshPhysicalMaterial
                color={trayTone === 'dark' ? '#25282e' : '#b7bec6'}
                roughness={0.22}
                metalness={0.15}
                clearcoat={0.9}
              />
            </mesh>
          ))}

          {/* Molded Central Clamping Hub Rosette & 8 Radial Teeth */}
          <group position={[DISC_OFFSET_X, 0, -0.006]}>
            <mesh>
              <ringGeometry args={[0.028, 0.08, 32]} />
              <meshStandardMaterial color={trayTone === 'dark' ? '#1e2026' : '#aeb5be'} roughness={0.28} />
            </mesh>
            {HUB_SPOKE_ANGLES.map((ang, i) => (
              <mesh key={i} rotation={[0, 0, ang]} position={[Math.cos(ang) * 0.052, Math.sin(ang) * 0.052, 0.005]}>
                <boxGeometry args={[0.044, 0.011, 0.014]} />
                <meshStandardMaterial color={trayTone === 'dark' ? '#2d3139' : '#c6cdd6'} roughness={0.25} />
              </mesh>
            ))}
          </group>

          {/* Top / Bottom / Right Crystal Case Perimeter Rails */}
          <mesh position={[0, CD_CASE_H / 2 - 0.01, 0]}>
            <boxGeometry args={[CD_CASE_W, 0.02, CD_CASE_D]} />
            <meshPhysicalMaterial
              color="#dce4ec"
              transparent
              opacity={0.44}
              roughness={0.08}
              clearcoat={1.0}
              reflectivity={1.0}
            />
          </mesh>
          <mesh position={[0, -CD_CASE_H / 2 + 0.01, 0]}>
            <boxGeometry args={[CD_CASE_W, 0.02, CD_CASE_D]} />
            <meshPhysicalMaterial
              color="#dce4ec"
              transparent
              opacity={0.44}
              roughness={0.08}
              clearcoat={1.0}
              reflectivity={1.0}
            />
          </mesh>
          <mesh position={[CD_CASE_W / 2 - 0.01, 0, 0]}>
            <boxGeometry args={[0.02, CD_CASE_H - 0.04, CD_CASE_D]} />
            <meshPhysicalMaterial
              color="#dce4ec"
              transparent
              opacity={0.38}
              roughness={0.08}
              clearcoat={1.0}
              reflectivity={1.0}
            />
          </mesh>

          {/* Left Ribbed Clear Polystyrene Hinge & Spine Strip Insert */}
          <group position={[-CD_CASE_W / 2 + HINGE_W / 2, 0, 0]} onClick={handleSpineClick}>
            {/* Left-facing vertical spine title insert (visible on Browse Shelf!) */}
            <mesh position={[-HINGE_W / 2 + 0.012, 0, 0]} rotation={[0, -Math.PI / 2, 0]}>
              <planeGeometry args={[CD_CASE_D - 0.024, CD_CASE_H - 0.045]} />
              <meshPhysicalMaterial
                ref={registerArtMat}
                map={spineTex}
                roughness={0.46}
                clearcoat={0.5}
              />
            </mesh>
            {/* Front-visible vertical left strip inside clear ribbed bezel (like Kid B spine strip) */}
            <mesh position={[0.008, 0, 0.018]}>
              <planeGeometry args={[HINGE_W - 0.026, CD_CASE_H - 0.045]} />
              <meshPhysicalMaterial
                ref={registerArtMat}
                map={spineTex}
                roughness={0.45}
                clearcoat={0.6}
              />
            </mesh>
            {/* Frosted ridged clear hinge casing */}
            <mesh>
              <boxGeometry args={[HINGE_W, CD_CASE_H - 0.02, CD_CASE_D]} />
              <meshPhysicalMaterial
                color="#dbe4ed"
                transparent
                opacity={0.32}
                roughness={0.2}
                roughnessMap={hingePbr.roughnessMap}
                normalMap={hingePbr.normalMap}
                normalScale={HINGE_NORMAL_SCALE}
                clearcoat={1.0}
                depthWrite={false}
              />
            </mesh>
          </group>

          {/* Hinged Crystal Polystyrene Front Lid + Square Booklet Insert */}
          <group
            ref={hingeRef}
            position={[-CD_CASE_W / 2 + HINGE_W, 0, CD_CASE_D / 2 - 0.014]}
          >
            {/* Square Front Cover Booklet slotted inside clear front door */}
            <mesh
              position={[DOOR_W / 2 - 0.005, 0, -0.006]}
              castShadow
              receiveShadow
              onClick={handleFrontClick}
            >
              <planeGeometry args={[DOOR_W - 0.055, CD_CASE_H - 0.055]} />
              <meshPhysicalMaterial
                ref={registerArtMat}
                map={frontTex}
                roughness={0.52}
                metalness={0.04}
                clearcoat={0.42}
                clearcoatRoughness={0.18}
              />
            </mesh>
            {/* Inner booklet backing card visible when front lid swings open */}
            <mesh
              position={[DOOR_W / 2 - 0.005, 0, -0.008]}
              rotation={[0, Math.PI, 0]}
              onClick={handleFrontClick}
            >
              <planeGeometry args={[DOOR_W - 0.055, CD_CASE_H - 0.055]} />
              <meshStandardMaterial color={dimmed ? '#0c0d0e' : '#141518'} roughness={0.82} />
            </mesh>
            {/* Crystal acrylic lid cover glass */}
            <mesh position={[DOOR_W / 2, 0, 0.005]} onClick={handleFrontClick}>
              <boxGeometry args={[DOOR_W, CD_CASE_H - 0.02, 0.016]} />
              <meshPhysicalMaterial
                color="#eef4fa"
                transparent
                opacity={0.22}
                roughness={0.06}
                metalness={0.05}
                clearcoat={1.0}
                clearcoatRoughness={0.04}
                reflectivity={1.0}
                envMapIntensity={1.45}
                depthWrite={false}
              />
            </mesh>
          </group>
        </group>

        {/* ================= COMPACT DISC SEATED INSIDE / EXTRACTED CENTER ================= */}
        {(loadDetails || bareDiscOnly) && (
          <group ref={discGroupRef} position={[DISC_OFFSET_X, 0, 0.012]}>
            <CompactDiscModel
              entry={entry}
              spinning={spinDisc}
              spinSpeed={1.2}
              floating={discExtract > 0.5}
              interactiveFocus={interactiveFocus && (openProgress > 0.5 || discExtract > 0.5)}
              textureTier={textureTier}
              loadDetails={loadDetails}
              onDiscClick={() => {
                if (interactiveFocus && onDiscClick) {
                  onDiscClick();
                } else {
                  onSelect?.();
                }
              }}
              onTextZoneClick={onTextZoneClick}
            />
          </group>
        )}
      </group>
    );
  }
);
CdJewelCaseModel.displayName = 'CdJewelCaseModel';
