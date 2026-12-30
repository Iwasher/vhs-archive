import React, { useEffect, useMemo, useRef } from 'react';
import gsap from 'gsap';
import * as THREE from 'three';
import type { TextZoomZone, VhsEntry } from '../../types/vhs';
import {
  getBumpMap,
  getRoughnessMap,
  getVhsSlotTexture,
  getVhsTopFlapTexture,
} from '../../utils/textureCache';
import { CassetteModel } from './CassetteModel';

export const CASE_W = 1.04;
export const CASE_H = 1.88;
export const CASE_D = 0.25;
const WALL_T = 0.022;

interface VhsCaseModelProps {
  entry: VhsEntry;
  wearLevel?: number;
  /** 0 = closed, 1 = opened (slipcase top flap opens + subtle peek, clamshell 180° swing, rigid box lid lifted) */
  openProgress?: number;
  /** Additional manual cassette extraction amount (0 = seated inside, 1 = fully removed) */
  tapeExtract?: number;
  /** Subtle shelf peek when active on browse shelf */
  shelfPeek?: number;
  /** Trigger playback slide-off animation */
  isPlaying?: boolean;
  /** Spin the internal cassette spools */
  spinReels?: boolean;
  /** Animate transitions with GSAP */
  useGsap?: boolean;
  /** Background dimming factor (0 = full lit, 1 = receded near-black for Focus Mode backdrop) */
  dimmed?: boolean;
  /** Enable clickable text-region hit-zones & direct flap/tape clicks */
  interactiveFocus?: boolean;
  onSelect?: () => void;
  onCaseClick?: () => void;
  onCassetteClick?: () => void;
  onTextZoneClick?: (zone: TextZoomZone) => void;
}

export const VhsCaseModel: React.FC<VhsCaseModelProps> = ({
  entry,
  wearLevel = 0.72,
  openProgress = 0,
  tapeExtract = 0,
  shelfPeek = 0,
  isPlaying = false,
  spinReels = false,
  useGsap = true,
  dimmed = false,
  interactiveFocus = false,
  onSelect,
  onCaseClick,
  onCassetteClick,
  onTextZoneClick,
}) => {
  const hingeRef = useRef<THREE.Group>(null);
  const topFlapRef = useRef<THREE.Group>(null);
  const lidRef = useRef<THREE.Group>(null);
  const cassetteRef = useRef<THREE.Group>(null);
  const caseShellRef = useRef<THREE.Group>(null);

  const frontTex = useMemo(
    () => getVhsSlotTexture(entry, 'frontCover', wearLevel),
    [entry.id, entry.textures.frontCover, entry.updatedAt, entry.title, entry.subtitle, entry.year, entry.palette.primary, entry.palette.accent, wearLevel]
  );
  const backTex = useMemo(
    () => getVhsSlotTexture(entry, 'backCover', wearLevel),
    [entry.id, entry.textures.backCover, entry.updatedAt, entry.title, entry.subtitle, entry.year, entry.palette.primary, entry.palette.accent, wearLevel]
  );
  const spineTex = useMemo(
    () => getVhsSlotTexture(entry, 'spine', wearLevel),
    [entry.id, entry.textures.spine, entry.updatedAt, entry.title, entry.subtitle, entry.year, entry.palette.primary, entry.palette.accent, wearLevel]
  );
  const topFlapTex = useMemo(
    () => getVhsTopFlapTexture(entry, wearLevel),
    [entry.id, entry.updatedAt, entry.title, entry.palette.primary, wearLevel]
  );

  const isClamshell = entry.caseStyle === 'clamshell';
  const isRigid = entry.caseStyle === 'rigid_box';

  const roughnessMap = useMemo(
    () => getRoughnessMap(isClamshell ? 'plastic' : 'cardboard'),
    [isClamshell]
  );
  const bumpMap = useMemo(
    () => getBumpMap(isClamshell ? 'plastic' : 'cardboard'),
    [isClamshell]
  );

  const shellColor = isClamshell ? '#1b1b1e' : isRigid ? '#1d1b19' : '#2e2924';
  const innerKraftColor = isClamshell ? '#141416' : isRigid ? '#201c1a' : '#8f7d64';
  const edgeTrimColor = entry.palette.primary;
  // Smooth darkening tint color when receding into the Focus Mode OLED backdrop
  const tintColor = dimmed ? '#242424' : '#ffffff';

  const outerArtMatProps = isClamshell
    ? {
        roughness: 0.24,
        roughnessMap,
        bumpMap,
        bumpScale: 0.004,
        metalness: 0.06,
        color: tintColor,
      }
    : {
        roughness: 0.88,
        roughnessMap,
        bumpMap,
        bumpScale: 0.008,
        metalness: 0.03,
        color: tintColor,
      };

  const plasticBodyMatProps = isClamshell
    ? {
        color: dimmed ? '#0a0a0b' : shellColor,
        roughness: 0.22,
        roughnessMap,
        metalness: 0.08,
      }
    : {
        color: dimmed ? '#0d0c0b' : innerKraftColor,
        roughness: 0.94,
        metalness: 0.0,
      };

  useEffect(() => {
    const duration = useGsap ? 0.68 : 0.0;
    const ease = 'power3.inOut';

    // 1. Slipcase hinged top cardboard flap (opens up cleanly on Click 1!)
    if (topFlapRef.current) {
      const targetRotX = entry.caseStyle === 'slipcase' ? -Math.PI * 0.72 * openProgress : 0;
      if (useGsap) {
        gsap.to(topFlapRef.current.rotation, {
          x: targetRotX,
          duration: 0.56,
          ease: 'power3.out',
          overwrite: 'auto',
        });
      } else {
        topFlapRef.current.rotation.x = targetRotX;
      }
    }

    // 2. Clamshell hinged front cover (swings open 180°)
    if (hingeRef.current) {
      const targetRotY = isClamshell ? -Math.PI * 0.96 * openProgress : 0;
      if (useGsap) {
        gsap.to(hingeRef.current.rotation, {
          y: targetRotY,
          duration,
          ease,
          overwrite: 'auto',
        });
      } else {
        hingeRef.current.rotation.y = targetRotY;
      }
    }

    // 3. Collector's Rigid Box telescoping lid lift
    if (lidRef.current) {
      const targetY = isRigid ? openProgress * 2.15 : 0;
      const targetZ = isRigid ? openProgress * 0.06 : 0;
      if (useGsap) {
        gsap.to(lidRef.current.position, {
          y: targetY,
          z: targetZ,
          duration: 0.76,
          ease: 'power3.inOut',
          overwrite: 'auto',
        });
      } else {
        lidRef.current.position.y = targetY;
        lidRef.current.position.z = targetZ;
      }
    }

    // 4. Cassette sliding / extraction / playback motion
    if (cassetteRef.current) {
      let tx = 0;
      let ty = 0;
      let tz = 0;
      let rotY = 0;
      let rotZ = 0;

      if (isPlaying) {
        tx = 1.65;
        ty = 0.08;
        tz = 1.35;
        rotY = -0.35;
        rotZ = -0.06;
      } else if (tapeExtract > 0.01) {
        tx = isClamshell ? 1.3 * tapeExtract : 1.22 * tapeExtract;
        tz = 0.22 * tapeExtract;
        rotY = -0.14 * tapeExtract;
      } else if (entry.caseStyle === 'slipcase') {
        const amount = Math.max(openProgress * 0.56, shelfPeek * 0.24);
        tx = amount;
        ty = openProgress * 0.08;
        tz = amount * 0.018;
      } else if (isClamshell && openProgress > 0.5) {
        tz = 0.05 * (openProgress - 0.5) * 2;
      } else if (isRigid && openProgress > 0.3) {
        tz = 0.08 * openProgress;
      }

      if (useGsap) {
        gsap.to(cassetteRef.current.position, {
          x: tx,
          y: ty,
          z: tz,
          duration: isPlaying ? 0.65 : 0.72,
          ease: isPlaying ? 'power2.in' : 'power3.out',
          overwrite: 'auto',
        });
        gsap.to(cassetteRef.current.rotation, {
          y: rotY,
          z: rotZ,
          duration: isPlaying ? 0.65 : 0.72,
          ease: 'power3.out',
          overwrite: 'auto',
        });
      } else {
        cassetteRef.current.position.set(tx, ty, tz);
        cassetteRef.current.rotation.set(0, rotY, rotZ);
      }
    }

    // Subtle shift of case shell when cassette is fully extracted
    if (caseShellRef.current) {
      const shiftX = tapeExtract > 0.01 && !isPlaying ? -0.45 * tapeExtract : 0;
      if (useGsap) {
        gsap.to(caseShellRef.current.position, {
          x: shiftX,
          duration: 0.72,
          ease: 'power3.out',
          overwrite: 'auto',
        });
      } else {
        caseShellRef.current.position.x = shiftX;
      }
    }
  }, [entry.caseStyle, openProgress, tapeExtract, shelfPeek, isPlaying, useGsap, isClamshell, isRigid]);

  const halfW = CASE_W / 2;
  const halfH = CASE_H / 2;
  const halfD = CASE_D / 2;

  const zoneHandlers = (zone: TextZoomZone) => ({
    onClick: (e: { stopPropagation: () => void }) => {
      if (!interactiveFocus || !onTextZoneClick) return;
      e.stopPropagation();
      onTextZoneClick(zone);
    },
    onPointerOver: (e: { stopPropagation: () => void }) => {
      if (!interactiveFocus || !onTextZoneClick) return;
      e.stopPropagation();
      document.body.style.cursor = 'zoom-in';
    },
    onPointerOut: () => {
      if (interactiveFocus) document.body.style.cursor = 'default';
    },
  });

  const handleShellClick = (e: { stopPropagation: () => void }) => {
    if (interactiveFocus && onCaseClick) {
      e.stopPropagation();
      onCaseClick();
    } else if (onSelect) {
      e.stopPropagation();
      onSelect();
    }
  };

  return (
    <group
      name={`vhs-case-${entry.id}`}
      onClick={handleShellClick}
      onPointerOver={(e) => {
        if (interactiveFocus && onCaseClick) {
          e.stopPropagation();
          document.body.style.cursor = 'pointer';
        }
      }}
      onPointerOut={() => {
        if (interactiveFocus) document.body.style.cursor = 'default';
      }}
    >
      <group ref={caseShellRef}>
        {/* ======================== 1. CARDBOARD SLIPCASE ======================== */}
        {entry.caseStyle === 'slipcase' && (
          <group name="slipcase-shell">
            {/* Front wall + artwork + kraft lining */}
            <mesh position={[0, 0, halfD - WALL_T / 2]}>
              <boxGeometry args={[CASE_W, CASE_H, WALL_T]} />
              <meshStandardMaterial color={dimmed ? '#11100f' : edgeTrimColor} roughness={0.88} />
            </mesh>
            <mesh position={[0, 0, halfD + 0.001]}>
              <planeGeometry args={[CASE_W, CASE_H]} />
              <meshStandardMaterial map={frontTex} {...outerArtMatProps} />
            </mesh>
            <mesh position={[0, 0, halfD - WALL_T - 0.001]} rotation={[0, Math.PI, 0]}>
              <planeGeometry args={[CASE_W - 0.01, CASE_H - 0.01]} />
              <meshStandardMaterial color={dimmed ? '#0c0b09' : innerKraftColor} roughness={0.96} />
            </mesh>

            {/* Back wall + artwork + kraft lining */}
            <mesh position={[0, 0, -(halfD - WALL_T / 2)]}>
              <boxGeometry args={[CASE_W, CASE_H, WALL_T]} />
              <meshStandardMaterial color={dimmed ? '#11100f' : edgeTrimColor} roughness={0.88} />
            </mesh>
            <mesh position={[0, 0, -(halfD + 0.001)]} rotation={[0, Math.PI, 0]}>
              <planeGeometry args={[CASE_W, CASE_H]} />
              <meshStandardMaterial map={backTex} {...outerArtMatProps} />
            </mesh>
            <mesh position={[0, 0, -(halfD - WALL_T - 0.001)]}>
              <planeGeometry args={[CASE_W - 0.01, CASE_H - 0.01]} />
              <meshStandardMaterial color={dimmed ? '#0c0b09' : innerKraftColor} roughness={0.96} />
            </mesh>

            {/* Closed Left Spine panel (-X) */}
            <mesh position={[-(halfW - WALL_T / 2), 0, 0]}>
              <boxGeometry args={[WALL_T, CASE_H, CASE_D]} />
              <meshStandardMaterial color={dimmed ? '#11100f' : edgeTrimColor} roughness={0.88} />
            </mesh>
            <mesh position={[-(halfW + 0.001), 0, 0]} rotation={[0, -Math.PI / 2, 0]}>
              <planeGeometry args={[CASE_D, CASE_H]} />
              <meshStandardMaterial map={spineTex} {...outerArtMatProps} />
            </mesh>

            {/* Hinged Top Tuck-Flap (+Y edge, flips open smoothly on Click 1!) */}
            <group ref={topFlapRef} position={[0, halfH, -halfD]}>
              <group position={[0, 0, halfD]}>
                <mesh position={[0, -WALL_T / 2, 0]}>
                  <boxGeometry args={[CASE_W, WALL_T, CASE_D]} />
                  <meshStandardMaterial color={dimmed ? '#11100f' : edgeTrimColor} roughness={0.9} />
                </mesh>
                <mesh position={[0, 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                  <planeGeometry args={[CASE_W, CASE_D]} />
                  <meshStandardMaterial map={topFlapTex} {...outerArtMatProps} />
                </mesh>
                {/* Pale inner cardboard tuck lip underside */}
                <mesh position={[0, -WALL_T - 0.001, 0]} rotation={[Math.PI / 2, 0, 0]}>
                  <planeGeometry args={[CASE_W - 0.01, CASE_D - 0.01]} />
                  <meshStandardMaterial color={dimmed ? '#0c0b09' : '#c9bda6'} roughness={0.96} />
                </mesh>
                {/* Small front tuck tab */}
                <mesh position={[0, -WALL_T - 0.055, halfD - 0.014]}>
                  <boxGeometry args={[CASE_W - 0.06, 0.11, 0.012]} />
                  <meshStandardMaterial color={dimmed ? '#0c0b09' : '#c7baa1'} roughness={0.96} />
                </mesh>
              </group>
            </group>

            {/* Bottom wall (-Y) */}
            <mesh position={[0, -(halfH - WALL_T / 2), 0]}>
              <boxGeometry args={[CASE_W, WALL_T, CASE_D]} />
              <meshStandardMaterial color={dimmed ? '#11100f' : edgeTrimColor} roughness={0.9} />
            </mesh>

            {/* Exposed raw pale kraft edges on open right side (+X) */}
            <mesh position={[halfW - 0.006, 0, halfD - WALL_T / 2]}>
              <boxGeometry args={[0.01, CASE_H - 0.006, WALL_T - 0.002]} />
              <meshStandardMaterial color={dimmed ? '#161513' : '#c9bda7'} roughness={0.97} />
            </mesh>
            <mesh position={[halfW - 0.006, 0, -(halfD - WALL_T / 2)]}>
              <boxGeometry args={[0.01, CASE_H - 0.006, WALL_T - 0.002]} />
              <meshStandardMaterial color={dimmed ? '#161513' : '#c9bda7'} roughness={0.97} />
            </mesh>
          </group>
        )}

        {/* ======================== 2. PLASTIC CLAMSHELL ======================== */}
        {entry.caseStyle === 'clamshell' && (
          <group name="clamshell-shell">
            <mesh position={[0, 0, -(halfD + 0.008)]}>
              <boxGeometry args={[CASE_W + 0.08, CASE_H + 0.08, 0.03]} />
              <meshStandardMaterial {...plasticBodyMatProps} />
            </mesh>
            <mesh position={[0, 0, -(halfD + 0.025)]} rotation={[0, Math.PI, 0]}>
              <planeGeometry args={[CASE_W + 0.02, CASE_H + 0.02]} />
              <meshStandardMaterial map={backTex} {...outerArtMatProps} />
            </mesh>
            <mesh position={[0, 0, -(halfD + 0.027)]} rotation={[0, Math.PI, 0]}>
              <planeGeometry args={[CASE_W + 0.04, CASE_H + 0.04]} />
              <meshPhysicalMaterial
                color="#ffffff"
                transparent
                opacity={dimmed ? 0.02 : 0.09}
                roughness={0.08}
                clearcoat={1}
                depthWrite={false}
              />
            </mesh>
            <mesh position={[0, halfH + 0.025, -0.04]}>
              <boxGeometry args={[CASE_W + 0.08, 0.032, 0.19]} />
              <meshStandardMaterial {...plasticBodyMatProps} />
            </mesh>
            <mesh position={[0, -(halfH + 0.025), -0.04]}>
              <boxGeometry args={[CASE_W + 0.08, 0.032, 0.19]} />
              <meshStandardMaterial {...plasticBodyMatProps} />
            </mesh>
            <mesh position={[halfW + 0.025, 0, -0.04]}>
              <boxGeometry args={[0.032, CASE_H + 0.08, 0.19]} />
              <meshStandardMaterial {...plasticBodyMatProps} />
            </mesh>
            {[-0.45, 0.45].map((yPos, i) => (
              <mesh key={i} position={[halfW + 0.038, yPos, 0.03]}>
                <boxGeometry args={[0.024, 0.16, 0.06]} />
                <meshStandardMaterial {...plasticBodyMatProps} />
              </mesh>
            ))}
            <mesh position={[-(halfW + 0.028), 0, 0]}>
              <boxGeometry args={[0.032, CASE_H + 0.08, CASE_D + 0.046]} />
              <meshStandardMaterial {...plasticBodyMatProps} />
            </mesh>
            <mesh position={[-(halfW + 0.046), 0, 0]} rotation={[0, -Math.PI / 2, 0]}>
              <planeGeometry args={[CASE_D + 0.02, CASE_H + 0.02]} />
              <meshStandardMaterial map={spineTex} {...outerArtMatProps} />
            </mesh>

            {/* Hinged Front Cover (pivots 180°) */}
            <group ref={hingeRef} position={[-(halfW + 0.028), 0, halfD + 0.012]}>
              <group position={[halfW + 0.028, 0, 0]}>
                <mesh>
                  <boxGeometry args={[CASE_W + 0.08, CASE_H + 0.08, 0.03]} />
                  <meshStandardMaterial {...plasticBodyMatProps} />
                </mesh>
                <mesh position={[0, 0, 0.017]}>
                  <planeGeometry args={[CASE_W + 0.02, CASE_H + 0.02]} />
                  <meshStandardMaterial map={frontTex} {...outerArtMatProps} />
                </mesh>
                <mesh position={[0, 0, 0.019]}>
                  <planeGeometry args={[CASE_W + 0.04, CASE_H + 0.04]} />
                  <meshPhysicalMaterial
                    color="#ffffff"
                    transparent
                    opacity={dimmed ? 0.02 : 0.1}
                    roughness={0.07}
                    clearcoat={1}
                    depthWrite={false}
                  />
                </mesh>
                <mesh position={[0, halfH + 0.025, -0.045]}>
                  <boxGeometry args={[CASE_W + 0.08, 0.028, 0.075]} />
                  <meshStandardMaterial {...plasticBodyMatProps} />
                </mesh>
                <mesh position={[0, -(halfH + 0.025), -0.045]}>
                  <boxGeometry args={[CASE_W + 0.08, 0.028, 0.075]} />
                  <meshStandardMaterial {...plasticBodyMatProps} />
                </mesh>
                <mesh position={[halfW + 0.025, 0, -0.045]}>
                  <boxGeometry args={[0.028, CASE_H + 0.08, 0.075]} />
                  <meshStandardMaterial {...plasticBodyMatProps} />
                </mesh>
              </group>
            </group>
          </group>
        )}

        {/* ======================== 3. COLLECTOR'S RIGID BOX ======================== */}
        {entry.caseStyle === 'rigid_box' && (
          <group name="rigid-box-shell">
            <group name="rigid-inner-tray">
              <mesh position={[0, 0, -(halfD - 0.01)]}>
                <boxGeometry args={[CASE_W, CASE_H, 0.028]} />
                <meshStandardMaterial color={dimmed ? '#090909' : '#181615'} roughness={0.92} />
              </mesh>
              <mesh position={[-(halfW - 0.012), 0, 0]}>
                <boxGeometry args={[0.026, CASE_H, CASE_D - 0.02]} />
                <meshStandardMaterial color={dimmed ? '#141210' : entry.palette.accent} roughness={0.78} />
              </mesh>
              <mesh position={[halfW - 0.012, 0, 0]}>
                <boxGeometry args={[0.026, CASE_H, CASE_D - 0.02]} />
                <meshStandardMaterial color={dimmed ? '#141210' : entry.palette.accent} roughness={0.78} />
              </mesh>
              <mesh position={[0, -(halfH - 0.014), 0]}>
                <boxGeometry args={[CASE_W, 0.032, CASE_D - 0.02]} />
                <meshStandardMaterial color={dimmed ? '#090909' : '#161413'} roughness={0.9} />
              </mesh>
              <mesh position={[0, -(halfH - 0.24), halfD - 0.016]}>
                <boxGeometry args={[CASE_W, 0.48, 0.024]} />
                <meshStandardMaterial color={dimmed ? '#090909' : '#191716'} roughness={0.86} />
              </mesh>
              <mesh position={[0, -(halfH - 0.48), halfD - 0.012]}>
                <boxGeometry args={[CASE_W, 0.018, 0.026]} />
                <meshStandardMaterial
                  color={dimmed ? '#141210' : entry.palette.accent}
                  roughness={0.5}
                  metalness={0.35}
                />
              </mesh>
            </group>

            <group ref={lidRef} name="rigid-outer-lid">
              <mesh position={[0, 0.01, halfD + 0.012]}>
                <boxGeometry args={[CASE_W + 0.07, CASE_H + 0.07, 0.032]} />
                <meshStandardMaterial color={dimmed ? '#11100f' : edgeTrimColor} roughness={0.84} />
              </mesh>
              <mesh position={[0, 0.01, halfD + 0.029]}>
                <planeGeometry args={[CASE_W + 0.07, CASE_H + 0.07]} />
                <meshStandardMaterial map={frontTex} {...outerArtMatProps} />
              </mesh>
              <mesh position={[0, 0.01, -(halfD + 0.012)]}>
                <boxGeometry args={[CASE_W + 0.07, CASE_H + 0.07, 0.032]} />
                <meshStandardMaterial color={dimmed ? '#11100f' : edgeTrimColor} roughness={0.84} />
              </mesh>
              <mesh position={[0, 0.01, -(halfD + 0.029)]} rotation={[0, Math.PI, 0]}>
                <planeGeometry args={[CASE_W + 0.07, CASE_H + 0.07]} />
                <meshStandardMaterial map={backTex} {...outerArtMatProps} />
              </mesh>
              <mesh position={[-(halfW + 0.022), 0.01, 0]}>
                <boxGeometry args={[0.032, CASE_H + 0.07, CASE_D + 0.056]} />
                <meshStandardMaterial color={dimmed ? '#11100f' : edgeTrimColor} roughness={0.84} />
              </mesh>
              <mesh position={[-(halfW + 0.039), 0.01, 0]} rotation={[0, -Math.PI / 2, 0]}>
                <planeGeometry args={[CASE_D + 0.056, CASE_H + 0.07]} />
                <meshStandardMaterial map={spineTex} {...outerArtMatProps} />
              </mesh>
              <mesh position={[halfW + 0.022, 0.01, 0]}>
                <boxGeometry args={[0.032, CASE_H + 0.07, CASE_D + 0.056]} />
                <meshStandardMaterial color={dimmed ? '#11100f' : edgeTrimColor} roughness={0.84} />
              </mesh>
              <mesh position={[halfW + 0.039, 0.01, 0]} rotation={[0, Math.PI / 2, 0]}>
                <planeGeometry args={[CASE_D + 0.056, CASE_H + 0.07]} />
                <meshStandardMaterial
                  color={dimmed ? '#0c0c0d' : entry.palette.secondary}
                  roughness={0.88}
                />
              </mesh>
              <mesh position={[0, halfH + 0.032, 0]}>
                <boxGeometry args={[CASE_W + 0.07, 0.032, CASE_D + 0.056]} />
                <meshStandardMaterial color={dimmed ? '#11100f' : edgeTrimColor} roughness={0.84} />
              </mesh>
            </group>
          </group>
        )}

        {/* Interactive Click-to-Zoom Hit-Zones on readable text areas (Focus Mode only!) */}
        {interactiveFocus && (
          <group name="text-zoom-hit-zones">
            {/* Front cover title region */}
            <mesh position={[0, 0.72, halfD + (isClamshell ? 0.036 : isRigid ? 0.034 : 0.008)]} {...zoneHandlers('frontTitle')}>
              <planeGeometry args={[0.92, 0.34]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>
            {/* Front cover lower credits & VHS specs */}
            <mesh position={[0, -0.72, halfD + (isClamshell ? 0.036 : isRigid ? 0.034 : 0.008)]} {...zoneHandlers('frontCredits')}>
              <planeGeometry args={[0.92, 0.36]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>
            {/* Back cover synopsis */}
            <mesh
              position={[0, -0.02, -(halfD + (isClamshell ? 0.036 : isRigid ? 0.034 : 0.008))]}
              rotation={[0, Math.PI, 0]}
              {...zoneHandlers('backSynopsis')}
            >
              <planeGeometry args={[0.9, 0.62]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>
            {/* Back cover technical credits & barcode */}
            <mesh
              position={[0, -0.64, -(halfD + (isClamshell ? 0.036 : isRigid ? 0.034 : 0.008))]}
              rotation={[0, Math.PI, 0]}
              {...zoneHandlers('backCredits')}
            >
              <planeGeometry args={[0.9, 0.48]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>
            {/* Spine vertical typography */}
            <mesh
              position={[-(halfW + (isClamshell ? 0.052 : isRigid ? 0.046 : 0.008)), 0, 0]}
              rotation={[0, -Math.PI / 2, 0]}
              {...zoneHandlers('spineText')}
            >
              <planeGeometry args={[0.24, 1.56]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>
          </group>
        )}

        {/* Removable VHS Cassette nested inside hollow cavity */}
        <group ref={cassetteRef}>
          <CassetteModel
            entry={entry}
            spinReels={spinReels}
            interactiveZones={interactiveFocus && tapeExtract > 0.5}
            onCassetteClick={interactiveFocus ? onCassetteClick : undefined}
            onTextZoneClick={interactiveFocus ? onTextZoneClick : undefined}
          />
        </group>
      </group>
    </group>
  );
};
