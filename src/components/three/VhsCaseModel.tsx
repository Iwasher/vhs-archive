import React, { useEffect, useMemo, useRef } from 'react';
import gsap from 'gsap';
import * as THREE from 'three';
import type { VhsEntry } from '../../types/vhs';
import { getRoughnessMap, getVhsSlotTexture } from '../../utils/textureCache';
import { CassetteModel } from './CassetteModel';

export const CASE_W = 1.04;
export const CASE_H = 1.88;
export const CASE_D = 0.25;
const WALL_T = 0.022;

interface VhsCaseModelProps {
  entry: VhsEntry;
  wearLevel?: number;
  /** 0 = closed, 1 = opened (slipcase peek/slide, clamshell 180° swing, rigid box lid lifted) */
  openProgress?: number;
  /** Additional manual cassette extraction amount (0 = seated inside, 1 = fully removed) */
  tapeExtract?: number;
  /** Subtle shelf peek when active on browse shelf */
  shelfPeek?: number;
  /** Trigger playback slide-off animation */
  isPlaying?: boolean;
  /** Spin the internal cassette spools */
  spinReels?: boolean;
  /** Animate transitions with GSAP when props change (true in inspection, false for manual per-frame lerp) */
  useGsap?: boolean;
  onSelect?: () => void;
  onDoubleClick?: () => void;
}

export const VhsCaseModel: React.FC<VhsCaseModelProps> = ({
  entry,
  wearLevel = 0.45,
  openProgress = 0,
  tapeExtract = 0,
  shelfPeek = 0,
  isPlaying = false,
  spinReels = false,
  useGsap = true,
  onSelect,
  onDoubleClick,
}) => {
  const hingeRef = useRef<THREE.Group>(null);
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

  const isClamshell = entry.caseStyle === 'clamshell';
  const isRigid = entry.caseStyle === 'rigid_box';

  const roughnessMap = useMemo(
    () => getRoughnessMap(isClamshell ? 'plastic' : 'cardboard'),
    [isClamshell]
  );

  const shellColor = isClamshell ? '#161618' : isRigid ? '#1d1b19' : '#2e2924';
  const innerKraftColor = isClamshell ? '#141416' : isRigid ? '#201c1a' : '#8e7d67';
  const edgeTrimColor = entry.palette.primary;

  // Material props tailored to tactile real-world finishes
  const outerArtMatProps = isClamshell
    ? {
        roughness: 0.28,
        roughnessMap,
        metalness: 0.04,
      }
    : {
        roughness: 0.86,
        roughnessMap,
        metalness: 0.02,
      };

  const plasticBodyMatProps = isClamshell
    ? { color: shellColor, roughness: 0.24, metalness: 0.05 }
    : { color: innerKraftColor, roughness: 0.92, metalness: 0.0 };

  // Choreographed GSAP animations for opening mechanisms & tape removal
  useEffect(() => {
    const duration = useGsap ? 0.68 : 0.0;
    const ease = 'power3.inOut';

    // 1. Clamshell hinged front cover (swings open 180°)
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

    // 2. Collector's Rigid Box telescoping lid lift
    if (lidRef.current) {
      const targetY = isRigid ? openProgress * 2.15 : 0;
      const targetZ = isRigid ? openProgress * 0.06 : 0;
      if (useGsap) {
        gsap.to(lidRef.current.position, {
          y: targetY,
          z: targetZ,
          duration: 0.78,
          ease: 'power3.inOut',
          overwrite: 'auto',
        });
      } else {
        lidRef.current.position.y = targetY;
        lidRef.current.position.z = targetZ;
      }
    }

    // 3. Cassette sliding / extraction / playback motion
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
        // Pull fully out and present cassette side-by-side cleanly beside case
        tx = isClamshell ? 1.32 * tapeExtract : 1.24 * tapeExtract;
        tz = 0.24 * tapeExtract;
        rotY = -0.14 * tapeExtract;
      } else if (entry.caseStyle === 'slipcase') {
        const amount = Math.max(openProgress * 0.56, shelfPeek * 0.26);
        tx = amount;
        tz = amount * 0.018;
      } else if (isClamshell && openProgress > 0.5) {
        // Subtle forward present once clamshell swings open
        tz = 0.04 * (openProgress - 0.5) * 2;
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

    // Slight counter-shift of case shell when tape is taken fully out so pair stays centered
    if (caseShellRef.current) {
      const shiftX = tapeExtract > 0.01 && !isPlaying ? -0.58 * tapeExtract : 0;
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

  return (
    <group
      name={`vhs-case-${entry.id}`}
      onClick={(e) => {
        if (onSelect) {
          e.stopPropagation();
          onSelect();
        }
      }}
      onDoubleClick={(e) => {
        if (onDoubleClick) {
          e.stopPropagation();
          onDoubleClick();
        }
      }}
    >
      <group ref={caseShellRef}>
        {/* ======================== 1. CARDBOARD SLIPCASE (Hollow 5-sided sleeve) ======================== */}
        {entry.caseStyle === 'slipcase' && (
          <group name="slipcase-shell">
            {/* Front panel outer + inner kraft lining */}
            <mesh position={[0, 0, halfD - WALL_T / 2]} castShadow receiveShadow>
              <boxGeometry args={[CASE_W, CASE_H, WALL_T]} />
              <meshStandardMaterial color={edgeTrimColor} roughness={0.88} />
            </mesh>
            <mesh position={[0, 0, halfD + 0.001]}>
              <planeGeometry args={[CASE_W, CASE_H]} />
              <meshStandardMaterial map={frontTex} {...outerArtMatProps} />
            </mesh>
            <mesh position={[0, 0, halfD - WALL_T - 0.001]} rotation={[0, Math.PI, 0]}>
              <planeGeometry args={[CASE_W - 0.01, CASE_H - 0.01]} />
              <meshStandardMaterial color={innerKraftColor} roughness={0.95} />
            </mesh>

            {/* Back panel outer + inner kraft lining */}
            <mesh position={[0, 0, -(halfD - WALL_T / 2)]} castShadow receiveShadow>
              <boxGeometry args={[CASE_W, CASE_H, WALL_T]} />
              <meshStandardMaterial color={edgeTrimColor} roughness={0.88} />
            </mesh>
            <mesh position={[0, 0, -(halfD + 0.001)]} rotation={[0, Math.PI, 0]}>
              <planeGeometry args={[CASE_W, CASE_H]} />
              <meshStandardMaterial map={backTex} {...outerArtMatProps} />
            </mesh>
            <mesh position={[0, 0, -(halfD - WALL_T - 0.001)]}>
              <planeGeometry args={[CASE_W - 0.01, CASE_H - 0.01]} />
              <meshStandardMaterial color={innerKraftColor} roughness={0.95} />
            </mesh>

            {/* Closed Left Spine panel (-X) */}
            <mesh position={[-(halfW - WALL_T / 2), 0, 0]} castShadow receiveShadow>
              <boxGeometry args={[WALL_T, CASE_H, CASE_D]} />
              <meshStandardMaterial color={edgeTrimColor} roughness={0.88} />
            </mesh>
            <mesh position={[-(halfW + 0.001), 0, 0]} rotation={[0, -Math.PI / 2, 0]}>
              <planeGeometry args={[CASE_D, CASE_H]} />
              <meshStandardMaterial map={spineTex} {...outerArtMatProps} />
            </mesh>

            {/* Top edge panel (+Y) */}
            <mesh position={[0, halfH - WALL_T / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[CASE_W, WALL_T, CASE_D]} />
              <meshStandardMaterial color={edgeTrimColor} roughness={0.86} />
            </mesh>

            {/* Bottom edge panel (-Y) */}
            <mesh position={[0, -(halfH - WALL_T / 2), 0]} castShadow receiveShadow>
              <boxGeometry args={[CASE_W, WALL_T, CASE_D]} />
              <meshStandardMaterial color={edgeTrimColor} roughness={0.88} />
            </mesh>

            {/* Open +X right side exposes real hollow cavity & subtle inner cardboard lip bevel */}
            <mesh position={[halfW - 0.006, 0, halfD - WALL_T / 2]}>
              <boxGeometry args={[0.01, CASE_H - 0.006, WALL_T - 0.002]} />
              <meshStandardMaterial color={innerKraftColor} roughness={0.96} />
            </mesh>
            <mesh position={[halfW - 0.006, 0, -(halfD - WALL_T / 2)]}>
              <boxGeometry args={[0.01, CASE_H - 0.006, WALL_T - 0.002]} />
              <meshStandardMaterial color={innerKraftColor} roughness={0.96} />
            </mesh>
          </group>
        )}

        {/* ======================== 2. PLASTIC CLAMSHELL (Hinged 180° library case) ======================== */}
        {entry.caseStyle === 'clamshell' && (
          <group name="clamshell-shell">
            {/* Slightly oversized library plastic frame */}
            {/* Fixed Rear Tray Half */}
            <mesh position={[0, 0, -(halfD + 0.008)]} castShadow receiveShadow>
              <boxGeometry args={[CASE_W + 0.08, CASE_H + 0.08, 0.03]} />
              <meshStandardMaterial {...plasticBodyMatProps} />
            </mesh>
            {/* Outer Back Artwork Sleeve Insert */}
            <mesh position={[0, 0, -(halfD + 0.025)]} rotation={[0, Math.PI, 0]}>
              <planeGeometry args={[CASE_W + 0.02, CASE_H + 0.02]} />
              <meshStandardMaterial map={backTex} {...outerArtMatProps} />
            </mesh>
            {/* Translucent glossy outer wrap film on back */}
            <mesh position={[0, 0, -(halfD + 0.027)]} rotation={[0, Math.PI, 0]}>
              <planeGeometry args={[CASE_W + 0.04, CASE_H + 0.04]} />
              <meshPhysicalMaterial
                color="#ffffff"
                transparent
                opacity={0.07}
                roughness={0.1}
                clearcoat={1}
                depthWrite={false}
              />
            </mesh>

            {/* Rear Tray Perimeter Lip Walls */}
            <mesh position={[0, halfH + 0.025, -0.04]} castShadow>
              <boxGeometry args={[CASE_W + 0.08, 0.032, 0.19]} />
              <meshStandardMaterial {...plasticBodyMatProps} />
            </mesh>
            <mesh position={[0, -(halfH + 0.025), -0.04]} castShadow>
              <boxGeometry args={[CASE_W + 0.08, 0.032, 0.19]} />
              <meshStandardMaterial {...plasticBodyMatProps} />
            </mesh>
            <mesh position={[halfW + 0.025, 0, -0.04]} castShadow>
              <boxGeometry args={[0.032, CASE_H + 0.08, 0.19]} />
              <meshStandardMaterial {...plasticBodyMatProps} />
            </mesh>

            {/* Molded snap-clasp tabs inside tray */}
            {[-0.45, 0.45].map((yPos, i) => (
              <mesh key={i} position={[halfW + 0.038, yPos, 0.03]}>
                <boxGeometry args={[0.024, 0.16, 0.06]} />
                <meshStandardMaterial {...plasticBodyMatProps} />
              </mesh>
            ))}

            {/* Living Spine Hinge Strip on -X */}
            <mesh position={[-(halfW + 0.028), 0, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.032, CASE_H + 0.08, CASE_D + 0.046]} />
              <meshStandardMaterial {...plasticBodyMatProps} />
            </mesh>
            <mesh position={[-(halfW + 0.046), 0, 0]} rotation={[0, -Math.PI / 2, 0]}>
              <planeGeometry args={[CASE_D + 0.02, CASE_H + 0.02]} />
              <meshStandardMaterial map={spineTex} {...outerArtMatProps} />
            </mesh>

            {/* Hinged Front Cover (pivots smoothly around spine edge) */}
            <group ref={hingeRef} position={[-(halfW + 0.028), 0, halfD + 0.012]}>
              <group position={[halfW + 0.028, 0, 0]}>
                {/* Front plastic shell plate */}
                <mesh castShadow receiveShadow>
                  <boxGeometry args={[CASE_W + 0.08, CASE_H + 0.08, 0.03]} />
                  <meshStandardMaterial {...plasticBodyMatProps} />
                </mesh>
                {/* Front artwork insert */}
                <mesh position={[0, 0, 0.017]}>
                  <planeGeometry args={[CASE_W + 0.02, CASE_H + 0.02]} />
                  <meshStandardMaterial map={frontTex} {...outerArtMatProps} />
                </mesh>
                {/* Clear acetate wrap sheen */}
                <mesh position={[0, 0, 0.019]}>
                  <planeGeometry args={[CASE_W + 0.04, CASE_H + 0.04]} />
                  <meshPhysicalMaterial
                    color="#ffffff"
                    transparent
                    opacity={0.08}
                    roughness={0.09}
                    clearcoat={1}
                    depthWrite={false}
                  />
                </mesh>
                {/* Front cover inner depth lip */}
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

        {/* ======================== 3. COLLECTOR'S RIGID BOX (Two-part telescoping box) ======================== */}
        {entry.caseStyle === 'rigid_box' && (
          <group name="rigid-box-shell">
            {/* Inner Base Tray (holds cassette snugly) */}
            <group name="rigid-inner-tray">
              {/* Back wall */}
              <mesh position={[0, 0, -(halfD - 0.01)]} castShadow receiveShadow>
                <boxGeometry args={[CASE_W, CASE_H, 0.028]} />
                <meshStandardMaterial color="#181615" roughness={0.92} />
              </mesh>
              {/* Tray left, right, bottom walls */}
              <mesh position={[-(halfW - 0.012), 0, 0]} castShadow>
                <boxGeometry args={[0.026, CASE_H, CASE_D - 0.02]} />
                <meshStandardMaterial color={entry.palette.accent} roughness={0.78} />
              </mesh>
              <mesh position={[halfW - 0.012, 0, 0]} castShadow>
                <boxGeometry args={[0.026, CASE_H, CASE_D - 0.02]} />
                <meshStandardMaterial color={entry.palette.accent} roughness={0.78} />
              </mesh>
              <mesh position={[0, -(halfH - 0.014), 0]} castShadow>
                <boxGeometry args={[CASE_W, 0.032, CASE_D - 0.02]} />
                <meshStandardMaterial color="#161413" roughness={0.9} />
              </mesh>
              {/* Lower front archival lip holding tape bottom */}
              <mesh position={[0, -(halfH - 0.24), halfD - 0.016]} castShadow>
                <boxGeometry args={[CASE_W, 0.48, 0.024]} />
                <meshStandardMaterial color="#191716" roughness={0.86} />
              </mesh>
              <mesh position={[0, -(halfH - 0.48), halfD - 0.012]}>
                <boxGeometry args={[CASE_W, 0.018, 0.026]} />
                <meshStandardMaterial color={entry.palette.accent} roughness={0.5} metalness={0.35} />
              </mesh>
            </group>

            {/* Outer Telescoping Lid (lifts smoothly straight upward!) */}
            <group ref={lidRef} name="rigid-outer-lid">
              {/* Outer Front panel */}
              <mesh position={[0, 0.01, halfD + 0.012]} castShadow receiveShadow>
                <boxGeometry args={[CASE_W + 0.07, CASE_H + 0.07, 0.032]} />
                <meshStandardMaterial color={edgeTrimColor} roughness={0.82} />
              </mesh>
              <mesh position={[0, 0.01, halfD + 0.029]}>
                <planeGeometry args={[CASE_W + 0.07, CASE_H + 0.07]} />
                <meshStandardMaterial map={frontTex} {...outerArtMatProps} />
              </mesh>

              {/* Outer Back panel */}
              <mesh position={[0, 0.01, -(halfD + 0.012)]} castShadow receiveShadow>
                <boxGeometry args={[CASE_W + 0.07, CASE_H + 0.07, 0.032]} />
                <meshStandardMaterial color={edgeTrimColor} roughness={0.82} />
              </mesh>
              <mesh position={[0, 0.01, -(halfD + 0.029)]} rotation={[0, Math.PI, 0]}>
                <planeGeometry args={[CASE_W + 0.07, CASE_H + 0.07]} />
                <meshStandardMaterial map={backTex} {...outerArtMatProps} />
              </mesh>

              {/* Outer Left Spine (-X) */}
              <mesh position={[-(halfW + 0.022), 0.01, 0]} castShadow receiveShadow>
                <boxGeometry args={[0.032, CASE_H + 0.07, CASE_D + 0.056]} />
                <meshStandardMaterial color={edgeTrimColor} roughness={0.82} />
              </mesh>
              <mesh position={[-(halfW + 0.039), 0.01, 0]} rotation={[0, -Math.PI / 2, 0]}>
                <planeGeometry args={[CASE_D + 0.056, CASE_H + 0.07]} />
                <meshStandardMaterial map={spineTex} {...outerArtMatProps} />
              </mesh>

              {/* Outer Right Wall (+X) */}
              <mesh position={[halfW + 0.022, 0.01, 0]} castShadow receiveShadow>
                <boxGeometry args={[0.032, CASE_H + 0.07, CASE_D + 0.056]} />
                <meshStandardMaterial color={edgeTrimColor} roughness={0.82} />
              </mesh>
              <mesh position={[halfW + 0.039, 0.01, 0]} rotation={[0, Math.PI / 2, 0]}>
                <planeGeometry args={[CASE_D + 0.056, CASE_H + 0.07]} />
                <meshStandardMaterial color={entry.palette.secondary} roughness={0.86} />
              </mesh>

              {/* Closed Top Cap (+Y) */}
              <mesh position={[0, halfH + 0.032, 0]} castShadow receiveShadow>
                <boxGeometry args={[CASE_W + 0.07, 0.032, CASE_D + 0.056]} />
                <meshStandardMaterial color={edgeTrimColor} roughness={0.82} />
              </mesh>
            </group>
          </group>
        )}

        {/* Detailed removable VHS Cassette nested inside the hollow cavity */}
        <group ref={cassetteRef}>
          <CassetteModel entry={entry} spinReels={spinReels} />
        </group>
      </group>
    </group>
  );
};
