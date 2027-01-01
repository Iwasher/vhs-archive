import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import gsap from 'gsap';
import * as THREE from 'three';
import type { TextZoomZone, VhsEntry } from '../../types/vhs';
import {
  useVhsSlotTexture,
  useVhsTopFlapTexture,
} from '../../utils/textureCache';
import {
  getAoGradientTexture,
  getCardboardPbr,
  getMoldedPlasticPbr,
} from '../../utils/proceduralPbr';
import { CassetteModel } from './CassetteModel';

export const CASE_W = 1.04;
export const CASE_H = 1.88;
export const CASE_D = 0.25;
const WALL_T = 0.022;

interface VhsCaseModelProps {
  entry: VhsEntry;
  wearLevel?: number;
  /** 0 = closed, 1 = opened (slipcase top flap opens + cassette peeks up, clamshell swings 180°, rigid box lid lifts) */
  openProgress?: number;
  /** 0 = seated inside, 1 = cassette slides cleanly UP out of the top of the box */
  tapeExtract?: number;
  /** Subtle shelf peek when active/hovered on browse shelf */
  shelfPeek?: number;
  /** Full VCR insertion choreography phase: 'idle' | 'eject' | 'align' | 'insert' | 'playing' */
  vcrPhase?: 'idle' | 'eject' | 'align' | 'insert' | 'playing';
  /** Spin the internal cassette spools */
  spinReels?: boolean;
  /** Animate transitions with GSAP */
  useGsap?: boolean;
  /** Smoothly darken this box toward near-black when receding behind active/hovered tape */
  dimmed?: boolean;
  /** Enable clickable text-region hit-zones & direct flap/tape clicks */
  interactiveFocus?: boolean;
  /** Resolution tier for async texture loader ('shelf' <= 640px vs 'full' 1040x1880) */
  textureTier?: 'shelf' | 'full';
  /** Lazy-load back cover, top flap, and cassette labels only when hovered or focused */
  loadDetails?: boolean;
  /** Priority boost for center-viewport shelf tapes during initial async loading */
  loadPriority?: number;
  /** Skip mounting hidden internal cassette meshes for closed inactive shelf tapes ('none' | 'shelf' | 'full') */
  cassetteDetail?: 'none' | 'shelf' | 'full';
  onSelect?: () => void;
  onCaseClick?: () => void;
  onCassetteClick?: () => void;
  onTextZoneClick?: (zone: TextZoomZone) => void;
}

export const VhsCaseModel: React.FC<VhsCaseModelProps> = React.memo(({
  entry,
  wearLevel = 0.72,
  openProgress = 0,
  tapeExtract = 0,
  shelfPeek = 0,
  vcrPhase = 'idle',
  spinReels = false,
  useGsap = true,
  dimmed = false,
  interactiveFocus = false,
  textureTier = 'full',
  loadDetails = true,
  loadPriority = 0,
  cassetteDetail = 'full',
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

  // Refs to outer artwork materials so hover-dimming lerps at 60fps with ZERO React re-renders!
  const artMatsRef = useRef<THREE.MeshPhysicalMaterial[]>([]);
  const prevBoxExitedRef = useRef(false);
  const currentTint = useRef(new THREE.Color('#ffffff'));
  const targetTintColor = useMemo(() => new THREE.Color(), []);
  const tintSettledRef = useRef(true);

  const frontTex = useVhsSlotTexture(entry, 'frontCover', wearLevel, textureTier, true, loadPriority);
  const backTex = useVhsSlotTexture(entry, 'backCover', wearLevel, textureTier, loadDetails);
  const spineTex = useVhsSlotTexture(entry, 'spine', wearLevel, textureTier, true, loadPriority);
  const topFlapTex = useVhsTopFlapTexture(entry, wearLevel, loadDetails || shelfPeek > 0);

  const isClamshell = entry.caseStyle === 'clamshell';
  const isRigid = entry.caseStyle === 'rigid_box';

  const cardboardPbr = useMemo(() => getCardboardPbr(8), []);
  const plasticPbr = useMemo(() => getMoldedPlasticPbr(2, 2, 8), []);
  const aoTex = useMemo(() => getAoGradientTexture(), []);

  const shellColor = isClamshell ? '#1e1d1c' : isRigid ? '#201c19' : '#302923';
  const innerKraftColor = isClamshell ? '#171615' : isRigid ? '#211c19' : '#8f7d64';
  const edgeTrimColor = entry.palette.primary;

  // Glossy crisp clearcoat reflections on EVERY VHS case style!
  const registerArtMat = (el: THREE.MeshPhysicalMaterial | null) => {
    if (el && !artMatsRef.current.includes(el)) {
      artMatsRef.current.push(el);
      el.color.copy(currentTint.current);
    }
  };
  useEffect(() => {
    artMatsRef.current = [];
  }, [entry.caseStyle]);

  useEffect(() => {
    tintSettledRef.current = false;
  }, [dimmed]);

  useFrame((_, rawDelta) => {
    if (tintSettledRef.current) return;
    const delta = Math.min(rawDelta, 0.05);
    targetTintColor.set(dimmed ? '#5a5047' : '#ffffff');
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

  const outerArtMatProps = isClamshell
    ? {
        // Semi-gloss clamshell plastic (roughness 0.32, subtle specular)
        roughness: 0.32,
        roughnessMap: plasticPbr.roughnessMap,
        normalMap: plasticPbr.normalMap,
        normalScale: new THREE.Vector2(0.18, 0.18),
        metalness: 0.08,
        clearcoat: 0.56,
        clearcoatRoughness: 0.22,
        reflectivity: 0.9,
        envMapIntensity: 1.05,
      }
    : isRigid
      ? {
          // Matte worn rigid box board (roughness 0.82)
          roughness: 0.82,
          roughnessMap: cardboardPbr.roughnessMap,
          normalMap: cardboardPbr.normalMap,
          normalScale: new THREE.Vector2(0.24, 0.24),
          metalness: 0.02,
          clearcoat: 0.14,
          clearcoatRoughness: 0.48,
          reflectivity: 0.5,
          envMapIntensity: 0.85,
        }
      : {
          // Matte worn cardboard slipcase (roughness 0.82)
          roughness: 0.82,
          roughnessMap: cardboardPbr.roughnessMap,
          normalMap: cardboardPbr.normalMap,
          normalScale: new THREE.Vector2(0.26, 0.26),
          metalness: 0.02,
          clearcoat: 0.14,
          clearcoatRoughness: 0.48,
          reflectivity: 0.5,
          envMapIntensity: 0.85,
        };

  const plasticBodyMatProps = isClamshell
    ? {
        color: dimmed ? '#121110' : shellColor,
        roughness: 0.32,
        roughnessMap: plasticPbr.roughnessMap,
        normalMap: plasticPbr.normalMap,
        normalScale: new THREE.Vector2(0.2, 0.2),
        metalness: 0.08,
        clearcoat: 0.48,
        clearcoatRoughness: 0.26,
      }
    : {
        color: dimmed ? '#14110e' : innerKraftColor,
        roughness: 0.92,
        metalness: 0.0,
      };

  // Choreographed GSAP animations: TOP-sliding cassette + VCR insertion choreography!
  useEffect(() => {
    const duration = useGsap ? 0.65 : 0.0;
    const ease = 'power3.inOut';
    const isVcrActive = vcrPhase !== 'idle';

    // 1. Slipcase hinged top tuck-flap (opens smoothly on Click 1 or VCR play)
    if (topFlapRef.current) {
      const targetRotX =
        entry.caseStyle === 'slipcase'
          ? -Math.PI * 0.82 * (openProgress || (isVcrActive ? 1 : 0))
          : 0;
      if (useGsap) {
        gsap.to(topFlapRef.current.rotation, {
          x: targetRotX,
          duration: 0.54,
          ease: 'power3.out',
          overwrite: 'auto',
        });
      } else {
        topFlapRef.current.rotation.x = targetRotX;
      }
    }

    // 2. Clamshell hinged front cover (180° swing)
    if (hingeRef.current) {
      const targetRotY = isClamshell
        ? -Math.PI * 0.96 * (openProgress || (isVcrActive ? 1 : 0))
        : 0;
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
      const targetY = isRigid ? (openProgress || (isVcrActive ? 1 : 0)) * 2.18 : 0;
      const targetZ = isRigid ? (openProgress || (isVcrActive ? 1 : 0)) * 0.08 : 0;
      if (useGsap) {
        gsap.to(lidRef.current.position, {
          y: targetY,
          z: targetZ,
          duration: 0.72,
          ease: 'power3.inOut',
          overwrite: 'auto',
        });
      } else {
        lidRef.current.position.y = targetY;
        lidRef.current.position.z = targetZ;
      }
    }

    // 4. Sleeve slides CLEANLY straight down off the cassette (X stays 0 until completely clear — ZERO wall clipping!)
    //    Guard with prevBoxExitedRef so eject -> align -> insert -> playing never restarts or flashes the sleeve!
    if (caseShellRef.current) {
      const boxExited = tapeExtract > 0.5 || isVcrActive;
      const changed = boxExited !== prevBoxExitedRef.current;
      prevBoxExitedRef.current = boxExited;
      if (useGsap) {
        if (boxExited && changed) {
          caseShellRef.current.visible = true;
          const tl = gsap.timeline({
            overwrite: 'auto',
            onComplete: () => {
              if (caseShellRef.current && prevBoxExitedRef.current) {
                caseShellRef.current.visible = false;
              }
            },
          });
          // First drop sleeve straight down along Y so cassette clears the open top cleanly with ZERO side clipping!
          tl.to(caseShellRef.current.position, {
            x: 0,
            y: isClamshell ? -0.35 : -2.15,
            z: isClamshell ? -0.35 : 0,
            duration: isClamshell ? 0.25 : 0.44,
            ease: 'power2.inOut',
          }).to(caseShellRef.current.position, {
            x: 0,
            y: -4.8,
            z: -0.6,
            duration: 0.42,
            ease: 'power3.in',
          });
          gsap.to(caseShellRef.current.rotation, {
            x: 0.14,
            y: 0,
            z: 0,
            duration: 0.5,
            delay: 0.34,
            ease: 'power2.in',
            overwrite: 'auto',
          });
        } else if (!boxExited && changed) {
          // Put sleeve cleanly straight back UP onto the vertical cassette!
          caseShellRef.current.visible = true;
          gsap.to(caseShellRef.current.position, {
            x: 0,
            y: 0,
            z: 0,
            duration: 0.62,
            ease: 'power3.out',
            overwrite: 'auto',
          });
          gsap.to(caseShellRef.current.rotation, {
            x: 0,
            y: 0,
            z: 0,
            duration: 0.48,
            ease: 'power3.out',
            overwrite: 'auto',
          });
        }
      } else {
        caseShellRef.current.visible = !boxExited;
        caseShellRef.current.position.set(0, boxExited ? -4.8 : 0, 0);
        caseShellRef.current.rotation.set(0, 0, 0);
      }
    }

    // 5. Cassette: slides cleanly straight UP out the top, flips flat horizontal like photo when unboxed,
    //    and inserts dust-flap-first (-Z) with spine label facing viewer (+Z) inside Sharp VC-779E!
    if (cassetteRef.current) {
      if (vcrPhase !== 'playing') {
        cassetteRef.current.visible = true;
      }
      if (vcrPhase === 'eject') {
        // Pull straight UP cleanly out of sleeve first (zero X clipping!), then lift above VCR deck
        const tl = gsap.timeline({ overwrite: 'auto' });
        tl.to(cassetteRef.current.position, {
          x: 0,
          y: 0.92,
          z: 0.12,
          duration: 0.34,
          ease: 'power2.out',
        }).to(cassetteRef.current.position, {
          x: -0.74,
          y: 0.72,
          z: 1.15,
          duration: 0.4,
          ease: 'power3.out',
        });
        gsap.to(cassetteRef.current.rotation, {
          x: 0,
          y: 0,
          z: -Math.PI / 2,
          duration: 0.56,
          delay: 0.14,
          ease: 'power3.out',
          overwrite: 'auto',
        });
      } else if (vcrPhase === 'align') {
        // Lay flat HORIZONTALLY right in front of Sharp VC-779E door ([-0.74, -0.59, 0.805]):
        // Dust flap ("Insert this side into recorder ▲") points straight into slot (-Z)!
        // Spine edge label faces viewer (+Z)! Reels & center sticker face UP (+Y)!
        gsap.to(cassetteRef.current.position, {
          x: -0.74,
          y: -0.59,
          z: 1.48,
          duration: 0.62,
          ease: 'power3.inOut',
          overwrite: 'auto',
        });
        gsap.to(cassetteRef.current.rotation, {
          x: -Math.PI / 2,
          y: 0,
          z: -Math.PI / 2,
          duration: 0.62,
          ease: 'power3.inOut',
          overwrite: 'auto',
        });
      } else if (vcrPhase === 'insert' || vcrPhase === 'playing') {
        // Slide straight into the Sharp VC-779E loading cavity (front spine clears smoked door at z=0.805!)
        gsap.to(cassetteRef.current.position, {
          x: -0.74,
          y: -0.59,
          z: -0.18,
          duration: 0.72,
          ease: 'power2.inOut',
          overwrite: 'auto',
          onComplete: () => {
            if (cassetteRef.current && vcrPhase === 'playing') {
              cassetteRef.current.visible = false;
            }
          },
        });
        gsap.to(cassetteRef.current.rotation, {
          x: -Math.PI / 2,
          y: 0,
          z: -Math.PI / 2,
          duration: 0.45,
          overwrite: 'auto',
        });
      } else if (tapeExtract > 0.01) {
        // Unboxed: pull straight UP clear of sleeve, then smoothly rotate horizontal dead-center [0,0,0] matching photo!
        const tl = gsap.timeline({ overwrite: 'auto' });
        tl.to(cassetteRef.current.position, {
          x: 0,
          y: 0.42,
          z: 0.14,
          duration: 0.34,
          ease: 'power2.out',
        }).to(cassetteRef.current.position, {
          x: 0,
          y: 0,
          z: 0,
          duration: 0.52,
          ease: 'power3.inOut',
        });
        gsap.to(cassetteRef.current.rotation, {
          x: 0,
          y: 0,
          z: -Math.PI / 2,
          duration: 0.62,
          delay: 0.22,
          ease: 'power3.inOut',
          overwrite: 'auto',
        });
      } else {
        // Closed (0) OR Top-flap open with cassette peeking straight UP out of top (+Y)!
        const peekY = Math.max(
          entry.caseStyle === 'slipcase' ? openProgress * 0.48 : openProgress * 0.14,
          shelfPeek * 0.28
        );
        const peekZ = isClamshell && openProgress > 0.4 ? 0.08 : isRigid && openProgress > 0.3 ? 0.08 : 0;
        if (useGsap) {
          gsap.to(cassetteRef.current.position, {
            x: 0,
            y: peekY,
            z: peekZ,
            duration: 0.62,
            ease: 'power3.out',
            overwrite: 'auto',
          });
          gsap.to(cassetteRef.current.rotation, {
            x: 0,
            y: 0,
            z: 0,
            duration: 0.48,
            ease: 'power3.out',
            overwrite: 'auto',
          });
        } else {
          cassetteRef.current.position.set(0, peekY, peekZ);
          cassetteRef.current.rotation.set(0, 0, 0);
        }
      }
    }
  }, [entry.caseStyle, openProgress, tapeExtract, shelfPeek, vcrPhase, useGsap, isClamshell, isRigid]);

  const halfW = CASE_W / 2;
  const halfH = CASE_H / 2;
  const halfD = CASE_D / 2;

  const isBoxInteractive = interactiveFocus && tapeExtract < 0.5 && vcrPhase === 'idle';

  const zoneHandlers = (zone: TextZoomZone) => ({
    onClick: (e: { stopPropagation: () => void }) => {
      if (!isBoxInteractive || !onTextZoneClick) return;
      e.stopPropagation();
      onTextZoneClick(zone);
    },
    onPointerOver: (e: { stopPropagation: () => void }) => {
      if (!isBoxInteractive || !onTextZoneClick) return;
      e.stopPropagation();
      document.body.style.cursor = 'zoom-in';
    },
    onPointerOut: () => {
      if (isBoxInteractive) document.body.style.cursor = 'default';
    },
  });

  const handleShellClick = (e: { stopPropagation: () => void }) => {
    if (tapeExtract >= 0.5 || vcrPhase !== 'idle') return;
    if (interactiveFocus && onCaseClick) {
      e.stopPropagation();
      onCaseClick();
    } else if (onSelect) {
      e.stopPropagation();
      onSelect();
    }
  };

  return (
    <group name={`vhs-root-${entry.id}`}>
      <group
        ref={caseShellRef}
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
        {/* ======================== 1. CARDBOARD SLIPCASE (TOP-OPENING) ======================== */}
        {entry.caseStyle === 'slipcase' && (
          <group name="slipcase-shell">
            {/* Front panel */}
            <mesh position={[0, 0, halfD - WALL_T / 2]} castShadow receiveShadow>
              <boxGeometry args={[CASE_W, CASE_H, WALL_T]} />
              <meshStandardMaterial color={dimmed ? '#14110f' : edgeTrimColor} roughness={0.88} />
            </mesh>
            <mesh position={[0, 0, halfD + 0.001]} receiveShadow>
              <planeGeometry args={[CASE_W, CASE_H]} />
              <meshPhysicalMaterial ref={registerArtMat} map={frontTex} {...outerArtMatProps} />
            </mesh>
            <mesh position={[0, 0, halfD - WALL_T - 0.001]} rotation={[0, Math.PI, 0]}>
              <planeGeometry args={[CASE_W - 0.01, CASE_H - 0.01]} />
              <meshStandardMaterial color={dimmed ? '#0c0b09' : innerKraftColor} roughness={0.96} />
            </mesh>

            {/* Back panel */}
            <mesh position={[0, 0, -(halfD - WALL_T / 2)]} castShadow receiveShadow>
              <boxGeometry args={[CASE_W, CASE_H, WALL_T]} />
              <meshStandardMaterial color={dimmed ? '#14110f' : edgeTrimColor} roughness={0.88} />
            </mesh>
            <mesh position={[0, 0, -(halfD + 0.001)]} rotation={[0, Math.PI, 0]} receiveShadow>
              <planeGeometry args={[CASE_W, CASE_H]} />
              <meshPhysicalMaterial ref={registerArtMat} map={backTex} {...outerArtMatProps} />
            </mesh>
            <mesh position={[0, 0, -(halfD - WALL_T - 0.001)]}>
              <planeGeometry args={[CASE_W - 0.01, CASE_H - 0.01]} />
              <meshStandardMaterial color={dimmed ? '#0c0b09' : innerKraftColor} roughness={0.96} />
            </mesh>

            {/* Closed Left Spine panel (-X) */}
            <mesh position={[-(halfW - WALL_T / 2), 0, 0]} castShadow receiveShadow>
              <boxGeometry args={[WALL_T, CASE_H, CASE_D]} />
              <meshStandardMaterial color={dimmed ? '#14110f' : edgeTrimColor} roughness={0.88} />
            </mesh>
            <mesh position={[-(halfW + 0.001), 0, 0]} rotation={[0, -Math.PI / 2, 0]} receiveShadow>
              <planeGeometry args={[CASE_D, CASE_H]} />
              <meshPhysicalMaterial ref={registerArtMat} map={spineTex} {...outerArtMatProps} />
            </mesh>

            {/* Closed Right Side Wall (+X) so cassette slides cleanly out the TOP opening! */}
            <mesh position={[halfW - WALL_T / 2, 0, 0]} castShadow receiveShadow>
              <boxGeometry args={[WALL_T, CASE_H, CASE_D]} />
              <meshStandardMaterial color={dimmed ? '#14110f' : edgeTrimColor} roughness={0.88} />
            </mesh>
            <mesh position={[halfW + 0.001, 0, 0]} rotation={[0, Math.PI / 2, 0]} receiveShadow>
              <planeGeometry args={[CASE_D, CASE_H]} />
              <meshPhysicalMaterial ref={registerArtMat} map={spineTex} {...outerArtMatProps} />
            </mesh>

            {/* Bottom wall (-Y) */}
            <mesh position={[0, -(halfH - WALL_T / 2), 0]} castShadow receiveShadow>
              <boxGeometry args={[CASE_W, WALL_T, CASE_D]} />
              <meshStandardMaterial color={dimmed ? '#14110f' : edgeTrimColor} roughness={0.92} />
            </mesh>

            {/* Exposed raw pale kraft rim around the TOP opening */}
            <mesh position={[0, halfH - 0.004, halfD - WALL_T / 2]}>
              <boxGeometry args={[CASE_W - 0.01, 0.008, WALL_T]} />
              <meshStandardMaterial color={dimmed ? '#1d1a16' : '#cfc2aa'} roughness={0.96} />
            </mesh>
            <mesh position={[0, halfH - 0.004, -(halfD - WALL_T / 2)]}>
              <boxGeometry args={[CASE_W - 0.01, 0.008, WALL_T]} />
              <meshStandardMaterial color={dimmed ? '#1d1a16' : '#cfc2aa'} roughness={0.96} />
            </mesh>
            {/* Subtle contact AO darkening inside the slipcase top opening slot */}
            <mesh
              position={[0, halfH - 0.14, halfD - WALL_T - 0.002]}
              rotation={[0, Math.PI, 0]}
            >
              <planeGeometry args={[CASE_W - 0.015, 0.28]} />
              <meshBasicMaterial map={aoTex} transparent opacity={0.58} depthWrite={false} />
            </mesh>
            <mesh
              position={[0, halfH - 0.14, -(halfD - WALL_T - 0.002)]}
              rotation={[0, 0, 0]}
            >
              <planeGeometry args={[CASE_W - 0.015, 0.28]} />
              <meshBasicMaterial map={aoTex} transparent opacity={0.58} depthWrite={false} />
            </mesh>

            {/* Hinged Top Cardboard Tuck-Flap (+Y edge, flips open smoothly on Click 1!) */}
            <group ref={topFlapRef} position={[0, halfH, -halfD]}>
              <group position={[0, 0, halfD]}>
                <mesh position={[0, -WALL_T / 2, 0]} castShadow>
                  <boxGeometry args={[CASE_W, WALL_T, CASE_D]} />
                  <meshStandardMaterial color={dimmed ? '#14110f' : edgeTrimColor} roughness={0.9} />
                </mesh>
                <mesh position={[0, 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                  <planeGeometry args={[CASE_W, CASE_D]} />
                  <meshPhysicalMaterial ref={registerArtMat} map={topFlapTex} {...outerArtMatProps} />
                </mesh>
                {/* Pale inner cardboard tuck lip underside */}
                <mesh position={[0, -WALL_T - 0.001, 0]} rotation={[Math.PI / 2, 0, 0]}>
                  <planeGeometry args={[CASE_W - 0.01, CASE_D - 0.01]} />
                  <meshStandardMaterial color={dimmed ? '#0c0b09' : '#c9bda6'} roughness={0.96} />
                </mesh>
                <mesh position={[0, -WALL_T - 0.055, halfD - 0.014]}>
                  <boxGeometry args={[CASE_W - 0.06, 0.11, 0.012]} />
                  <meshStandardMaterial color={dimmed ? '#0c0b09' : '#c7baa1'} roughness={0.96} />
                </mesh>
              </group>
            </group>
          </group>
        )}

        {/* ======================== 2. PLASTIC CLAMSHELL ======================== */}
        {entry.caseStyle === 'clamshell' && (
          <group name="clamshell-shell">
            <mesh position={[0, 0, -(halfD + 0.008)]} castShadow receiveShadow>
              <boxGeometry args={[CASE_W + 0.08, CASE_H + 0.08, 0.03]} />
              <meshPhysicalMaterial {...plasticBodyMatProps} />
            </mesh>
            <mesh position={[0, 0, -(halfD + 0.025)]} rotation={[0, Math.PI, 0]}>
              <planeGeometry args={[CASE_W + 0.02, CASE_H + 0.02]} />
              <meshPhysicalMaterial ref={registerArtMat} map={backTex} {...outerArtMatProps} />
            </mesh>
            <mesh position={[0, halfH + 0.025, -0.04]} castShadow receiveShadow>
              <boxGeometry args={[CASE_W + 0.08, 0.032, 0.19]} />
              <meshPhysicalMaterial {...plasticBodyMatProps} />
            </mesh>
            <mesh position={[0, -(halfH + 0.025), -0.04]} castShadow receiveShadow>
              <boxGeometry args={[CASE_W + 0.08, 0.032, 0.19]} />
              <meshPhysicalMaterial {...plasticBodyMatProps} />
            </mesh>
            <mesh position={[halfW + 0.025, 0, -0.04]} castShadow receiveShadow>
              <boxGeometry args={[0.032, CASE_H + 0.08, 0.19]} />
              <meshPhysicalMaterial {...plasticBodyMatProps} />
            </mesh>
            <mesh position={[-(halfW + 0.028), 0, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.032, CASE_H + 0.08, CASE_D + 0.046]} />
              <meshPhysicalMaterial {...plasticBodyMatProps} />
            </mesh>
            <mesh position={[-(halfW + 0.046), 0, 0]} rotation={[0, -Math.PI / 2, 0]}>
              <planeGeometry args={[CASE_D + 0.02, CASE_H + 0.02]} />
              <meshPhysicalMaterial ref={registerArtMat} map={spineTex} {...outerArtMatProps} />
            </mesh>

            {/* Molded inner polypropylene retention clips & positioning posts */}
            {[-0.64, 0.64].map((cy, idx) => (
              <mesh key={`clip-${idx}`} position={[-(halfW - 0.008), cy, -0.088]}>
                <cylinderGeometry args={[0.026, 0.032, 0.045, 16]} />
                <meshPhysicalMaterial {...plasticBodyMatProps} />
              </mesh>
            ))}
            {[-0.86, 0.86].map((ry, idx) => (
              <mesh key={`inner-rail-${idx}`} position={[0, ry, -0.11]}>
                <boxGeometry args={[CASE_W - 0.08, 0.022, 0.018]} />
                <meshPhysicalMaterial {...plasticBodyMatProps} />
              </mesh>
            ))}
            {/* Molded spine hinge knuckles */}
            {[-0.72, -0.24, 0.24, 0.72].map((hy, idx) => (
              <mesh key={`hinge-k-${idx}`} position={[-(halfW + 0.028), hy, halfD + 0.01]}>
                <cylinderGeometry args={[0.02, 0.02, 0.16, 12]} />
                <meshPhysicalMaterial {...plasticBodyMatProps} />
              </mesh>
            ))}
            {/* Zero-cost dark crevice AO seam along inside spine edge */}
            <mesh position={[-(halfW - 0.04), 0, -(halfD - 0.009)]} rotation={[0, 0, -Math.PI / 2]}>
              <planeGeometry args={[CASE_H - 0.02, 0.16]} />
              <meshBasicMaterial map={aoTex} transparent opacity={0.62} depthWrite={false} />
            </mesh>

            {/* Hinged Front Cover (180°) */}
            <group ref={hingeRef} position={[-(halfW + 0.028), 0, halfD + 0.012]}>
              <group position={[halfW + 0.028, 0, 0]}>
                <mesh castShadow receiveShadow>
                  <boxGeometry args={[CASE_W + 0.08, CASE_H + 0.08, 0.03]} />
                  <meshPhysicalMaterial {...plasticBodyMatProps} />
                </mesh>
                <mesh position={[0, 0, 0.017]}>
                  <planeGeometry args={[CASE_W + 0.02, CASE_H + 0.02]} />
                  <meshPhysicalMaterial ref={registerArtMat} map={frontTex} {...outerArtMatProps} />
                </mesh>
                {/* Inner molded sleeve pocket frame lip visible when clamshell is swung open */}
                <mesh position={[0, halfH - 0.03, -0.022]}>
                  <boxGeometry args={[CASE_W - 0.06, 0.02, 0.016]} />
                  <meshPhysicalMaterial {...plasticBodyMatProps} />
                </mesh>
                <mesh position={[0, -(halfH - 0.03), -0.022]}>
                  <boxGeometry args={[CASE_W - 0.06, 0.02, 0.016]} />
                  <meshPhysicalMaterial {...plasticBodyMatProps} />
                </mesh>
                {/* Inner snap-clasp tabs */}
                {[-0.48, 0.48].map((ty, idx) => (
                  <mesh key={`tab-${idx}`} position={[halfW + 0.006, ty, -0.055]}>
                    <boxGeometry args={[0.024, 0.09, 0.038]} />
                    <meshPhysicalMaterial {...plasticBodyMatProps} />
                  </mesh>
                ))}
                <mesh position={[0, halfH + 0.025, -0.045]}>
                  <boxGeometry args={[CASE_W + 0.08, 0.028, 0.075]} />
                  <meshPhysicalMaterial {...plasticBodyMatProps} />
                </mesh>
                <mesh position={[0, -(halfH + 0.025), -0.045]}>
                  <boxGeometry args={[CASE_W + 0.08, 0.028, 0.075]} />
                  <meshPhysicalMaterial {...plasticBodyMatProps} />
                </mesh>
                <mesh position={[halfW + 0.025, 0, -0.045]}>
                  <boxGeometry args={[0.028, CASE_H + 0.08, 0.075]} />
                  <meshPhysicalMaterial {...plasticBodyMatProps} />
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
            </group>

            <group ref={lidRef} name="rigid-outer-lid">
              <mesh position={[0, 0.01, halfD + 0.012]}>
                <boxGeometry args={[CASE_W + 0.07, CASE_H + 0.07, 0.032]} />
                <meshStandardMaterial color={dimmed ? '#11100f' : edgeTrimColor} roughness={0.84} />
              </mesh>
              <mesh position={[0, 0.01, halfD + 0.029]}>
                <planeGeometry args={[CASE_W + 0.07, CASE_H + 0.07]} />
                <meshPhysicalMaterial ref={registerArtMat} map={frontTex} {...outerArtMatProps} />
              </mesh>
              <mesh position={[0, 0.01, -(halfD + 0.012)]}>
                <boxGeometry args={[CASE_W + 0.07, CASE_H + 0.07, 0.032]} />
                <meshStandardMaterial color={dimmed ? '#11100f' : edgeTrimColor} roughness={0.84} />
              </mesh>
              <mesh position={[0, 0.01, -(halfD + 0.029)]} rotation={[0, Math.PI, 0]}>
                <planeGeometry args={[CASE_W + 0.07, CASE_H + 0.07]} />
                <meshPhysicalMaterial ref={registerArtMat} map={backTex} {...outerArtMatProps} />
              </mesh>
              <mesh position={[-(halfW + 0.022), 0.01, 0]}>
                <boxGeometry args={[0.032, CASE_H + 0.07, CASE_D + 0.056]} />
                <meshStandardMaterial color={dimmed ? '#11100f' : edgeTrimColor} roughness={0.84} />
              </mesh>
              <mesh position={[-(halfW + 0.039), 0.01, 0]} rotation={[0, -Math.PI / 2, 0]}>
                <planeGeometry args={[CASE_D + 0.056, CASE_H + 0.07]} />
                <meshPhysicalMaterial ref={registerArtMat} map={spineTex} {...outerArtMatProps} />
              </mesh>
              <mesh position={[halfW + 0.022, 0.01, 0]}>
                <boxGeometry args={[0.032, CASE_H + 0.07, CASE_D + 0.056]} />
                <meshStandardMaterial color={dimmed ? '#11100f' : edgeTrimColor} roughness={0.84} />
              </mesh>
              <mesh position={[halfW + 0.039, 0.01, 0]} rotation={[0, Math.PI / 2, 0]}>
                <planeGeometry args={[CASE_D + 0.056, CASE_H + 0.07]} />
                <meshPhysicalMaterial
                  color={dimmed ? '#0c0c0d' : entry.palette.secondary}
                  roughness={0.5}
                  clearcoat={0.45}
                  clearcoatRoughness={0.28}
                />
              </mesh>
              <mesh position={[0, halfH + 0.032, 0]}>
                <boxGeometry args={[CASE_W + 0.07, 0.032, CASE_D + 0.056]} />
                <meshStandardMaterial color={dimmed ? '#11100f' : edgeTrimColor} roughness={0.84} />
              </mesh>
            </group>
          </group>
        )}

        {/* Click-to-zoom text hit-zones (Focus Mode only) */}
        {interactiveFocus && vcrPhase === 'idle' && (
          <group name="text-zoom-hit-zones">
            <mesh
              position={[0, 0.72, halfD + (isClamshell ? 0.036 : isRigid ? 0.034 : 0.008)]}
              {...zoneHandlers('frontTitle')}
            >
              <planeGeometry args={[0.92, 0.34]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>
            <mesh
              position={[0, -0.72, halfD + (isClamshell ? 0.036 : isRigid ? 0.034 : 0.008)]}
              {...zoneHandlers('frontCredits')}
            >
              <planeGeometry args={[0.92, 0.36]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>
            <mesh
              position={[0, -0.02, -(halfD + (isClamshell ? 0.036 : isRigid ? 0.034 : 0.008))]}
              rotation={[0, Math.PI, 0]}
              {...zoneHandlers('backSynopsis')}
            >
              <planeGeometry args={[0.9, 0.62]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>
            <mesh
              position={[0, -0.64, -(halfD + (isClamshell ? 0.036 : isRigid ? 0.034 : 0.008))]}
              rotation={[0, Math.PI, 0]}
              {...zoneHandlers('backCredits')}
            >
              <planeGeometry args={[0.9, 0.48]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>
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
      </group>

      {/* Removable VHS Cassette — skipped for closed inactive shelf tapes, peeking on active slipcase, full in Focus/VCR */}
      {cassetteDetail !== 'none' && (
        <group ref={cassetteRef}>
          <CassetteModel
            entry={entry}
            spinReels={spinReels || vcrPhase === 'playing'}
            interactiveZones={interactiveFocus && tapeExtract > 0.5 && vcrPhase === 'idle'}
            textureTier={textureTier}
            loadLabels={loadDetails}
            detailLevel={cassetteDetail}
            onCassetteClick={interactiveFocus && vcrPhase === 'idle' ? onCassetteClick : undefined}
            onTextZoneClick={interactiveFocus && vcrPhase === 'idle' ? onTextZoneClick : undefined}
          />
        </group>
      )}
    </group>
  );
});
VhsCaseModel.displayName = 'VhsCaseModel';
