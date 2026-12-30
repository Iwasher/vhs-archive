import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import gsap from 'gsap';
import * as THREE from 'three';

interface VcrModelProps {
  /** Controls visibility & entrance animation of the VCR deck */
  visible: boolean;
  /** True when cassette loading door swings inward during tape insertion */
  doorOpen: boolean;
  /** True once cassette is seated inside and VFD shows PLAY ► ticking timer */
  playing: boolean;
}

/**
 * Lightweight brushed-black 1980s/90s Hi-Fi VHS VCR Deck with hinged cassette slot door
 * and glowing retro green VFD counter display.
 */
export const VcrModel: React.FC<VcrModelProps> = ({ visible, doorOpen, playing }) => {
  const deckRef = useRef<THREE.Group>(null);
  const doorRef = useRef<THREE.Group>(null);
  const secondsRef = useRef(0);
  const lastTextRef = useRef('');

  const { vfdCanvas, vfdTex } = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    return { vfdCanvas: canvas, vfdTex: tex };
  }, []);

  const drawVfd = (text: string, status: string, accentActive: boolean) => {
    const ctx = vfdCanvas.getContext('2d')!;
    ctx.fillStyle = '#07120e';
    ctx.fillRect(0, 0, 512, 128);

    // Subtle glass phosphor grid glow
    ctx.fillStyle = accentActive ? 'rgba(60, 255, 165, 0.08)' : 'rgba(60, 255, 165, 0.03)';
    for (let y = 0; y < 128; y += 8) {
      ctx.fillRect(0, y, 512, 1);
    }

    // Status tag left
    ctx.fillStyle = accentActive ? '#56ffa8' : '#2f8a60';
    ctx.font = '700 28px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(status, 24, 52);

    ctx.fillStyle = '#d8a64e';
    ctx.font = '600 18px "JetBrains Mono", monospace';
    ctx.fillText('HI-FI STEREO  •  SP', 24, 96);

    // Counter right
    ctx.fillStyle = accentActive ? '#7dffbe' : '#3ca875';
    ctx.font = '700 46px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(text, 488, 78);

    vfdTex.needsUpdate = true;
  };

  useEffect(() => {
    if (!playing) {
      secondsRef.current = 0;
      const status = doorOpen ? 'LOADING' : visible ? 'STOP  ■' : 'STANDBY';
      drawVfd('0:00:00', status, doorOpen);
      lastTextRef.current = `${status}-0`;
    }
  }, [visible, doorOpen, playing]);

  // Animate VFD playback timer while playing
  useFrame((_, delta) => {
    if (!playing) return;
    secondsRef.current += delta;
    const whole = Math.floor(secondsRef.current);
    const key = `PLAY-${whole}`;
    if (key !== lastTextRef.current) {
      lastTextRef.current = key;
      const mins = Math.floor(whole / 60);
      const secs = whole % 60;
      const h = Math.floor(mins / 60);
      const formatted = `${h}:${String(mins % 60).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
      drawVfd(formatted, 'PLAY  ▶', true);
    }
  });

  // Slide VCR smoothly up into frame when activated
  useEffect(() => {
    if (!deckRef.current) return;
    gsap.to(deckRef.current.position, {
      y: visible ? -0.92 : -3.4,
      z: visible ? 0.35 : -0.6,
      duration: 0.72,
      ease: visible ? 'power3.out' : 'power3.in',
      overwrite: 'auto',
    });
  }, [visible]);

  // Hinged cassette slot flap swings inward cleanly
  useEffect(() => {
    if (!doorRef.current) return;
    gsap.to(doorRef.current.rotation, {
      x: doorOpen ? Math.PI * 0.44 : 0,
      duration: 0.38,
      ease: 'power2.out',
      overwrite: 'auto',
    });
  }, [doorOpen]);

  return (
    <group ref={deckRef} position={[0, -3.4, -0.6]} visible={true}>
      {/* Main brushed-black VCR metal chassis */}
      <mesh position={[0, 0, -0.58]}>
        <boxGeometry args={[3.48, 0.78, 1.92]} />
        <meshPhysicalMaterial
          color="#17171a"
          roughness={0.44}
          metalness={0.55}
          clearcoat={0.25}
          clearcoatRoughness={0.35}
        />
      </mesh>

      {/* Glossy acrylic beveled front faceplate */}
      <mesh position={[0, 0, 0.40]}>
        <boxGeometry args={[3.5, 0.78, 0.08]} />
        <meshPhysicalMaterial
          color="#0f0f12"
          roughness={0.18}
          metalness={0.38}
          clearcoat={0.85}
          clearcoatRoughness={0.12}
        />
      </mesh>

      {/* Subtle gold/chrome top trim accent bar */}
      <mesh position={[0, 0.37, 0.445]}>
        <boxGeometry args={[3.44, 0.016, 0.012]} />
        <meshStandardMaterial color="#8a867c" roughness={0.28} metalness={0.88} />
      </mesh>

      {/* Dark recessed cassette slot cavity (left-center) */}
      <mesh position={[-0.68, 0.07, 0.436]}>
        <boxGeometry args={[1.66, 0.34, 0.06]} />
        <meshStandardMaterial color="#050506" roughness={0.95} />
      </mesh>

      {/* Hinged front cassette loading flap door */}
      <group ref={doorRef} position={[-0.68, 0.22, 0.45]}>
        <group position={[0, -0.15, 0]}>
          <mesh>
            <boxGeometry args={[1.62, 0.3, 0.025]} />
            <meshPhysicalMaterial
              color="#1b1b20"
              roughness={0.26}
              metalness={0.45}
              clearcoat={0.65}
              clearcoatRoughness={0.2}
            />
          </mesh>
          {/* Subtle silver horizontal lip on flap */}
          <mesh position={[0, 0.06, 0.015]}>
            <boxGeometry args={[0.42, 0.024, 0.008]} />
            <meshStandardMaterial color="#b9b5ac" roughness={0.25} metalness={0.85} />
          </mesh>
        </group>
      </group>

      {/* Glowing green retro VFD digital display window (right) */}
      <mesh position={[0.92, 0.08, 0.446]}>
        <planeGeometry args={[1.18, 0.3]} />
        <meshStandardMaterial
          map={vfdTex}
          emissiveMap={vfdTex}
          emissive="#58ffac"
          emissiveIntensity={playing ? 1.15 : 0.72}
          roughness={0.1}
          metalness={0.1}
        />
      </mesh>

      {/* Red Power LED */}
      <mesh position={[-1.58, 0.21, 0.448]}>
        <sphereGeometry args={[0.024, 12, 12]} />
        <meshStandardMaterial
          color="#ff3b30"
          emissive="#ff2a20"
          emissiveIntensity={visible ? 2.4 : 0.4}
        />
      </mesh>

      {/* Minimal transport buttons strip beneath display */}
      {[0.48, 0.74, 1.0, 1.26].map((bx, i) => (
        <mesh key={i} position={[bx, -0.21, 0.448]}>
          <boxGeometry args={[0.18, 0.075, 0.022]} />
          <meshStandardMaterial
            color={i === 1 && playing ? '#2d6e4c' : '#26262c'}
            roughness={0.35}
            metalness={0.65}
          />
        </mesh>
      ))}

      {/* Chrome VCR rubber feet */}
      {[-1.4, 1.4].map((fx, i) => (
        <mesh key={i} position={[fx, -0.42, 0.1]}>
          <cylinderGeometry args={[0.14, 0.16, 0.08, 20]} />
          <meshStandardMaterial color="#101012" roughness={0.65} metalness={0.3} />
        </mesh>
      ))}
    </group>
  );
};
