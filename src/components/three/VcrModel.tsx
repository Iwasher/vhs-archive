import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import gsap from 'gsap';
import * as THREE from 'three';
import {
  getBrushedMetalPbr,
  getMoldedPlasticPbr,
  getSoftGlowTexture,
} from '../../utils/proceduralPbr';

interface VcrModelProps {
  /** Controls visibility & entrance animation of the Sharp VC-779E deck */
  visible: boolean;
  /** True when cassette loading door swings inward during tape insertion */
  doorOpen: boolean;
  /** True once cassette is seated inside and red LED readout shows PLAY ► */
  playing: boolean;
  /** Optional eject trigger when clicking the tactile EJECT button */
  onEjectClick?: () => void;
}

function makeBrushedMetalCanvas(w: number, h: number, baseHex: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);

  // Subtle horizontal brushed-metal / molded plastic micro-grain
  for (let y = 0; y < h; y++) {
    const shade = Math.sin(y * 0.7) * 0.5 + 0.5;
    const alpha = 0.012 + (y % 3 === 0 ? 0.014 : 0.005) * shade;
    ctx.fillStyle = y % 2 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha * 1.4})`;
    ctx.fillRect(0, y, w, 1);
  }
  return canvas;
}

function makeFlapOverlayCanvas(): HTMLCanvasElement {
  const w = 1024;
  const h = 192;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Dark smoked glossy tint with subtle glass diagonal sheen
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(34, 36, 42, 0.92)');
  g.addColorStop(0.32, 'rgba(18, 20, 25, 0.78)');
  g.addColorStop(0.68, 'rgba(12, 13, 17, 0.82)');
  g.addColorStop(1, 'rgba(26, 27, 32, 0.94)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Diagonal faint window reflection band
  const sheen = ctx.createLinearGradient(120, 0, 420, h);
  sheen.addColorStop(0, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.45, 'rgba(210,222,240,0.08)');
  sheen.addColorStop(0.58, 'rgba(255,255,255,0.02)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, w, h);

  // Iconic gold HQ badge on left
  ctx.save();
  ctx.translate(92, h * 0.56);
  ctx.fillStyle = '#d4be86';
  ctx.font = '800 54px Inter, Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('HQ', 0, 0);
  // Crisp HQ double-underline stroke
  ctx.fillRect(0, 28, 76, 4);
  ctx.restore();

  // Iconic gold/champagne SHARPVISION lettering on right
  ctx.save();
  ctx.fillStyle = '#dfd0a4';
  ctx.font = '600 38px Inter, Arial, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText('SHARPVISION', w - 58, h * 0.56);
  ctx.restore();

  return canvas;
}

function makeMatrixPanelCanvas(playing: boolean): HTMLCanvasElement {
  const w = 512;
  const h = 192;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#1b1c20';
  ctx.fillRect(0, 0, w, h);

  const items = [
    { label: 'AUTO', col: 0, row: 0, active: !playing, color: '#ff3b30' },
    { label: 'MESECAM', col: 1, row: 0, active: false, color: '#ff3b30' },
    { label: 'PAL', col: 0, row: 1, active: playing, color: '#e6c86a' },
    { label: 'SECAM', col: 1, row: 1, active: false, color: '#ff3b30' },
    { label: 'NTSC 3.58', col: 0, row: 2, active: false, color: '#ff3b30' },
    { label: 'NTSC 4.43', col: 1, row: 2, active: false, color: '#ff3b30' },
  ];

  items.forEach(({ label, col, row, active, color }) => {
    const x = 18 + col * 142;
    const y = 18 + row * 52;
    const bw = 128;
    const bh = 42;
    ctx.strokeStyle = active ? 'rgba(230,200,106,0.75)' : 'rgba(210,210,216,0.28)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, bw, bh);

    ctx.fillStyle = active ? '#f2dfa0' : 'rgba(230,230,236,0.76)';
    ctx.font = '600 17px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, x + bw / 2, y + 20);

    // Small LED pill bar inside each system cell
    ctx.fillStyle = active ? color : 'rgba(255,255,255,0.12)';
    ctx.fillRect(x + bw / 2 - 14, y + 27, 28, 7);
  });

  // AUTO PLAY / AUTO REPEAT indicators right of matrix
  const drawMiniInd = (y: number, label: string, on: boolean) => {
    ctx.fillStyle = on ? '#ff3b30' : 'rgba(255,255,255,0.22)';
    ctx.fillRect(322, y - 6, 18, 7);
    ctx.fillStyle = on ? '#f5e8c8' : 'rgba(220,220,226,0.68)';
    ctx.font = '600 14px Inter, Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(label, 348, y + 2);
  };
  drawMiniInd(36, 'AUTO PLAY', playing);
  drawMiniInd(68, 'AUTO REPEAT', false);

  // Dark recessed remote IR sensor block
  ctx.fillStyle = '#0c0d10';
  ctx.fillRect(322, 96, 166, 68);
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(322, 96, 166, 68);

  return canvas;
}

function makeLowerFasciaCanvas(): HTMLCanvasElement {
  const w = 1792;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Matte dark charcoal molded lower panel
  const bg = makeBrushedMetalCanvas(w, h, '#17181c');
  ctx.drawImage(bg, 0, 0);

  // Subtle vertical seam dividing left OPERATE/EJECT button pod
  ctx.fillStyle = 'rgba(0,0,0,0.65)';
  ctx.fillRect(298, 0, 3, h);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(301, 0, 2, h);

  // "4 HEAD / 8 HOUR  SUPER MULTI" silkscreen
  ctx.fillStyle = 'rgba(232,230,224,0.88)';
  ctx.textAlign = 'left';
  ctx.font = '700 32px Inter, Arial, sans-serif';
  ctx.fillText('4', 368, 118);
  ctx.font = '600 22px Inter, Arial, sans-serif';
  ctx.fillText('HEAD', 392, 116);
  ctx.font = '700 22px Inter, Arial, sans-serif';
  ctx.fillText('8 HOUR', 368, 146);

  ctx.font = '300 44px Inter, Arial, sans-serif';
  ctx.fillStyle = 'rgba(232,230,224,0.82)';
  ctx.fillText('SUPER MULTI', 474, 134);

  // Authentic champagne-white framed 5-column color-system bar
  const barX = 918;
  const barY = 78;
  const barW = 588;
  const barH = 74;
  ctx.fillStyle = '#e5dcc4';
  ctx.fillRect(barX, barY, barW, 46);
  ctx.strokeStyle = '#d4c8a6';
  ctx.lineWidth = 2;
  ctx.strokeRect(barX, barY, barW, barH);

  const cols = [
    { top: 'SECAM', bot: 'B/G, D/K' },
    { top: 'MESECAM', bot: '' },
    { top: 'PAL', bot: 'B/G, D/K, I' },
    { top: 'NTSC', bot: '4.43' },
    { top: 'NTSC', bot: '3.58' },
  ];
  const colW = barW / cols.length;
  cols.forEach((c, idx) => {
    const cx = barX + idx * colW;
    if (idx > 0) {
      ctx.strokeStyle = 'rgba(22,22,24,0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, barY);
      ctx.lineTo(cx, barY + barH);
      ctx.stroke();
    }
    ctx.fillStyle = '#18181b';
    ctx.font = '700 22px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(c.top, cx + colW / 2, barY + 31);

    if (c.bot) {
      ctx.fillStyle = 'rgba(232,226,210,0.78)';
      ctx.font = '500 15px "JetBrains Mono", monospace';
      ctx.fillText(c.bot, cx + colW / 2, barY + 66);
    }
  });

  // Iconic bold SHARP branding far right
  ctx.fillStyle = '#f0eee8';
  ctx.font = '900 44px Inter, Arial, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('SHARP', w - 68, 130);

  ctx.fillStyle = 'rgba(220,218,210,0.58)';
  ctx.font = '500 14px Inter, Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('MADE IN JAPAN', w - 266, 178);
  ctx.textAlign = 'right';
  ctx.fillText('VC-779', w - 68, 178);

  ctx.fillStyle = 'rgba(220,218,210,0.52)';
  ctx.font = '600 13px Inter, Arial, sans-serif';
  ctx.fillText('PULL OPEN ▷', w - 68, 42);

  return canvas;
}

function makeButtonLabelCanvas(top: string, bottom?: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#202126';
  ctx.fillRect(0, 0, 160, 128);
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 152, 120);
  ctx.fillStyle = '#e8e5dd';
  ctx.font = '600 22px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(top, 80, 56);
  if (bottom) {
    ctx.font = '600 28px Inter, Arial, sans-serif';
    ctx.fillStyle = '#d4d0c6';
    ctx.fillText(bottom, 80, 96);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeVhsBadgeCanvas(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#1b1c20';
  ctx.fillRect(0, 0, 160, 96);
  ctx.strokeStyle = 'rgba(228,225,216,0.55)';
  ctx.lineWidth = 3;
  ctx.strokeRect(12, 14, 136, 68);
  ctx.fillStyle = '#eceae2';
  ctx.font = '800 36px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('VHS', 80, 54);
  ctx.font = '600 11px "JetBrains Mono", monospace';
  ctx.fillStyle = 'rgba(228,225,216,0.72)';
  ctx.fillText('PAL·SECAM·NTSC', 80, 74);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeUpperButtonBarCanvas(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#151619';
  ctx.fillRect(0, 0, 1024, 64);
  const labels = [
    { t: 'TIME', x: 100 },
    { t: 'CLOCK', x: 350 },
    { t: 'RESET', x: 495 },
    { t: 'MEMORY', x: 635 },
    { t: '∨ CHANNEL ∧', x: 865 },
  ];
  ctx.fillStyle = 'rgba(232,230,224,0.75)';
  ctx.font = '600 20px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  for (const item of labels) {
    ctx.fillText(item.t, item.x, 38);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Physically realistic 3D Sharp VC-779E Hi-Fi VHS VCR Deck modeled from reference photo:
 * - Matte charcoal brushed metal upper/lower split chassis + champagne-gold trim strip
 * - Glossy dark smoked cassette flap window with gold HQ & SHARPVISION lettering
 * - Recessed red LED/VFD digital readout with soft phosphor bloom & ticking counter
 * - Multi-system matrix (AUTO/PAL/SECAM/MESECAM/NTSC), 4 HEAD SUPER MULTI, SHARP branding
 * - Tactile depressed square OPERATE / EJECT buttons & under-display control strip
 */
export const VcrModel: React.FC<VcrModelProps> = ({
  visible,
  doorOpen,
  playing,
  onEjectClick,
}) => {
  const deckRef = useRef<THREE.Group>(null);
  const doorRef = useRef<THREE.Group>(null);
  const ejectBtnRef = useRef<THREE.Mesh>(null);
  const operateBtnRef = useRef<THREE.Mesh>(null);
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

  const flapTex = useMemo(() => {
    const t = new THREE.CanvasTexture(makeFlapOverlayCanvas());
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);

  const lowerTex = useMemo(() => {
    const t = new THREE.CanvasTexture(makeLowerFasciaCanvas());
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);

  const matrixTex = useMemo(() => {
    const t = new THREE.CanvasTexture(makeMatrixPanelCanvas(playing));
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [playing]);

  const operateTex = useMemo(() => makeButtonLabelCanvas('OPERATE', '⏻'), []);
  const ejectTex = useMemo(() => makeButtonLabelCanvas('EJECT', '⏏'), []);
  const vhsBadgeTex = useMemo(() => makeVhsBadgeCanvas(), []);
  const upperBarTex = useMemo(() => makeUpperButtonBarCanvas(), []);
  const brushedPbr = useMemo(() => getBrushedMetalPbr(2, 1, 8), []);
  const plasticPbr = useMemo(() => getMoldedPlasticPbr(2, 1, 8), []);
  const vfdGlowTex = useMemo(
    () => getSoftGlowTexture('rgba(255, 76, 40, 0.72)', 'rgba(255, 36, 18, 0.24)'),
    []
  );
  const ledGlowTex = useMemo(
    () => getSoftGlowTexture('rgba(255, 72, 42, 0.92)', 'rgba(255, 32, 16, 0.34)'),
    []
  );

  const drawRedLed = (counterText: string, modeLabel: string, active: boolean) => {
    const ctx = vfdCanvas.getContext('2d')!;
    ctx.fillStyle = '#0e0304';
    ctx.fillRect(0, 0, 512, 128);

    // Subtle smoked-glass phosphor bloom behind active digits
    if (active) {
      const bloom = ctx.createRadialGradient(256, 68, 12, 256, 68, 220);
      bloom.addColorStop(0, 'rgba(255, 50, 42, 0.28)');
      bloom.addColorStop(0.55, 'rgba(220, 28, 22, 0.10)');
      bloom.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = bloom;
      ctx.fillRect(0, 0, 512, 128);
    }

    // Upper horizontal red indicator segment bar (matches VC-779E photo!)
    for (let i = 0; i < 16; i++) {
      const lit = active ? i < 12 : i < 2;
      ctx.fillStyle = lit ? '#ff3a30' : 'rgba(180, 30, 28, 0.18)';
      ctx.fillRect(26 + i * 29, 18, 20, 9);
    }

    // Left mode / CLOCK indicator
    ctx.fillStyle = active ? '#ff5c52' : '#9c2622';
    ctx.font = '700 22px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(modeLabel, 26, 56);

    ctx.fillStyle = 'rgba(255, 76, 66, 0.72)';
    ctx.font = '600 15px "JetBrains Mono", monospace';
    ctx.fillText('SP · 4-HEAD', 26, 98);

    // Crisp glowing red counter digits
    ctx.fillStyle = active ? '#ff4438' : '#b82c26';
    ctx.font = '700 50px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(counterText, 488, 86);

    // Faint lower dot-matrix scale line
    for (let i = 0; i < 28; i++) {
      ctx.fillStyle = active && i % 2 === 0 ? 'rgba(255,68,56,0.5)' : 'rgba(160,28,28,0.16)';
      ctx.fillRect(26 + i * 16.5, 108, 10, 5);
    }

    vfdTex.needsUpdate = true;
  };

  useEffect(() => {
    if (!playing) {
      secondsRef.current = 0;
      const mode = doorOpen ? 'LOAD' : visible ? 'CLOCK' : 'STBY';
      drawRedLed(doorOpen ? '--:--' : '15:58', mode, doorOpen || visible);
      lastTextRef.current = `${mode}-0`;
    }
  }, [visible, doorOpen, playing]);

  useFrame((_, delta) => {
    if (!playing) return;
    secondsRef.current += delta;
    const whole = Math.floor(secondsRef.current);
    const key = `PLAY-${whole}`;
    if (key !== lastTextRef.current) {
      lastTextRef.current = key;
      const mins = Math.floor(whole / 60);
      const secs = whole % 60;
      const formatted = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
      drawRedLed(formatted, 'PLAY ▶', true);
    }
  });

  // Slide VCR deck smoothly into lower-center stage
  useEffect(() => {
    if (!deckRef.current) return;
    gsap.to(deckRef.current.position, {
      y: visible ? -0.82 : -3.6,
      z: visible ? 0.35 : -0.7,
      duration: 0.72,
      ease: visible ? 'power3.out' : 'power3.in',
      overwrite: 'auto',
    });
  }, [visible]);

  // Hinged cassette loading flap door swings inward cleanly
  useEffect(() => {
    if (!doorRef.current) return;
    gsap.to(doorRef.current.rotation, {
      x: doorOpen ? Math.PI * 0.45 : 0,
      duration: 0.38,
      ease: 'power2.out',
      overwrite: 'auto',
    });
  }, [doorOpen]);

  // Tactile button depression animation
  useEffect(() => {
    if (operateBtnRef.current) {
      gsap.to(operateBtnRef.current.position, {
        z: visible ? 0.452 : 0.468,
        duration: 0.16,
        ease: 'power2.out',
      });
    }
    if (ejectBtnRef.current) {
      gsap.to(ejectBtnRef.current.position, {
        z: doorOpen ? 0.448 : 0.468,
        duration: 0.16,
        ease: 'power2.out',
      });
    }
  }, [visible, doorOpen]);

  return (
    <group ref={deckRef} position={[0, -3.6, -0.7]}>
      {/* Main brushed charcoal anodized metal chassis */}
      <mesh position={[0, 0, -0.62]} castShadow receiveShadow>
        <boxGeometry args={[4.2, 0.84, 2.04]} />
        <meshPhysicalMaterial
          color="#1f1f23"
          roughness={0.46}
          roughnessMap={brushedPbr.roughnessMap}
          normalMap={brushedPbr.normalMap}
          normalScale={new THREE.Vector2(0.18, 0.18)}
          metalness={0.58}
          clearcoat={0.18}
          clearcoatRoughness={0.44}
        />
      </mesh>

      {/* 14 slotted rear top cooling vents matching Sharp VC-779E target photo */}
      {Array.from({ length: 14 }, (_, i) => (
        <mesh key={`vent-${i}`} position={[-1.42 + i * 0.14, 0.422, -0.82]}>
          <boxGeometry args={[0.062, 0.008, 0.46]} />
          <meshStandardMaterial color="#09090b" roughness={0.94} metalness={0.1} />
        </mesh>
      ))}

      {/* Recessed top seam bevel */}
      <mesh position={[0, 0.425, 0.38]}>
        <boxGeometry args={[4.22, 0.025, 0.08]} />
        <meshPhysicalMaterial
          color="#161619"
          roughness={0.34}
          normalMap={brushedPbr.normalMap}
          normalScale={new THREE.Vector2(0.14, 0.14)}
          metalness={0.58}
        />
      </mesh>

      {/* Upper front molded fascia plate */}
      <mesh position={[0, 0.225, 0.42]} receiveShadow>
        <boxGeometry args={[4.22, 0.36, 0.06]} />
        <meshPhysicalMaterial
          color="#212126"
          roughness={0.4}
          roughnessMap={plasticPbr.roughnessMap}
          normalMap={plasticPbr.normalMap}
          normalScale={new THREE.Vector2(0.16, 0.16)}
          metalness={0.38}
          clearcoat={0.24}
          clearcoatRoughness={0.38}
        />
      </mesh>

      {/* Iconic metallic champagne-gold horizontal trim bar dividing upper & lower deck */}
      <mesh position={[0, 0.036, 0.458]}>
        <boxGeometry args={[4.22, 0.026, 0.022]} />
        <meshStandardMaterial
          color="#d8c392"
          roughness={0.2}
          metalness={0.96}
          envMapIntensity={1.4}
        />
      </mesh>

      {/* Lower front charcoal fascia with full VC-779E silk-screen */}
      <mesh position={[0, -0.175, 0.42]} receiveShadow>
        <boxGeometry args={[4.22, 0.4, 0.06]} />
        <meshPhysicalMaterial
          color="#1a1a1f"
          roughness={0.52}
          roughnessMap={plasticPbr.roughnessMap}
          normalMap={plasticPbr.normalMap}
          normalScale={new THREE.Vector2(0.16, 0.16)}
          metalness={0.28}
        />
      </mesh>
      <mesh position={[0, -0.175, 0.451]}>
        <planeGeometry args={[4.2, 0.39]} />
        <meshStandardMaterial
          map={lowerTex}
          roughness={0.5}
          roughnessMap={brushedPbr.roughnessMap}
          metalness={0.28}
        />
      </mesh>

      {/* Lower recessed plinth lip & dark rubber feet (bottom sits flush at local y = -0.47 -> world y = -1.29!) */}
      <mesh position={[0, -0.40, 0.36]}>
        <boxGeometry args={[4.02, 0.05, 1.9]} />
        <meshStandardMaterial color="#101013" roughness={0.68} metalness={0.35} />
      </mesh>
      {[-1.75, 1.75].map((fx, i) => (
        <mesh key={i} position={[fx, -0.44, 0.05]} castShadow>
          <cylinderGeometry args={[0.16, 0.18, 0.06, 20]} />
          <meshStandardMaterial color="#0b0b0e" roughness={0.72} />
        </mesh>
      ))}

      {/* Upper Left VHS badge */}
      <mesh position={[-1.88, 0.24, 0.452]}>
        <planeGeometry args={[0.34, 0.2]} />
        <meshStandardMaterial map={vhsBadgeTex} roughness={0.44} metalness={0.22} />
      </mesh>

      {/* Dark recessed cassette slot cavity (interior depth visible behind glass flap!) */}
      <mesh position={[-0.74, 0.23, 0.432]}>
        <boxGeometry args={[1.90, 0.29, 0.06]} />
        <meshStandardMaterial color="#060608" roughness={0.96} />
      </mesh>

      {/* Hinged glossy smoked-glass cassette door with gold HQ & SHARPVISION */}
      <group ref={doorRef} position={[-0.74, 0.37, 0.455]}>
        <group position={[0, -0.14, 0]}>
          <mesh>
            <boxGeometry args={[1.88, 0.27, 0.022]} />
            <meshPhysicalMaterial
              map={flapTex}
              transparent
              opacity={0.94}
              roughness={0.05}
              metalness={0.2}
              clearcoat={1.0}
              clearcoatRoughness={0.05}
              reflectivity={0.98}
            />
          </mesh>
        </group>
      </group>

      {/* Center-right multi-system matrix indicator panel (AUTO/PAL/SECAM/MESECAM/NTSC) */}
      <mesh position={[0.48, 0.25, 0.452]}>
        <planeGeometry args={[0.66, 0.245]} />
        <meshStandardMaterial map={matrixTex} roughness={0.32} metalness={0.28} />
      </mesh>

      {/* Upper-right recessed red LED/VFD digital display readout */}
      <mesh position={[1.44, 0.25, 0.448]}>
        <boxGeometry args={[1.18, 0.255, 0.02]} />
        <meshStandardMaterial color="#0e0303" roughness={0.18} metalness={0.38} />
      </mesh>
      <mesh position={[1.44, 0.25, 0.459]}>
        <planeGeometry args={[1.14, 0.23]} />
        <meshStandardMaterial
          map={vfdTex}
          emissiveMap={vfdTex}
          emissive="#ff3d28"
          emissiveIntensity={playing ? 2.15 : 1.35}
          roughness={0.06}
          metalness={0.08}
        />
      </mesh>
      {/* Zero-addon additive soft phosphor bloom halo hovering over VFD readout */}
      <mesh position={[1.44, 0.25, 0.478]}>
        <planeGeometry args={[1.76, 0.56]} />
        <meshBasicMaterial
          map={vfdGlowTex}
          transparent
          opacity={playing ? 0.62 : 0.36}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* Under-display control strip labels (TIME, CLOCK, RESET, MEMORY, CHANNEL) */}
      <mesh position={[1.12, 0.088, 0.452]}>
        <planeGeometry args={[1.76, 0.07]} />
        <meshStandardMaterial map={upperBarTex} roughness={0.44} metalness={0.25} />
      </mesh>
      {/* Glowing tiny red TIME LED dot + soft additive halo */}
      <mesh position={[0.56, 0.095, 0.458]}>
        <sphereGeometry args={[0.015, 10, 10]} />
        <meshStandardMaterial
          color="#ff4834"
          emissive="#ff2a18"
          emissiveIntensity={visible ? 2.8 : 0.3}
        />
      </mesh>
      {visible && (
        <mesh position={[0.56, 0.095, 0.476]}>
          <planeGeometry args={[0.14, 0.14]} />
          <meshBasicMaterial
            map={ledGlowTex}
            transparent
            opacity={0.75}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      )}
      {/* Tactile slim dark rocker keys under display */}
      {[0.46, 0.62, 0.96, 1.19, 1.42, 1.76].map((kx, i) => (
        <mesh key={i} position={[kx, 0.06, 0.46]}>
          <boxGeometry args={[i === 5 ? 0.36 : 0.14, 0.026, 0.028]} />
          <meshStandardMaterial color="#23242a" roughness={0.34} metalness={0.55} />
        </mesh>
      ))}

      {/* Glowing red OPERATE LED bar slit + additive halo above OPERATE button */}
      <mesh position={[-1.82, -0.028, 0.458]}>
        <boxGeometry args={[0.14, 0.016, 0.012]} />
        <meshStandardMaterial
          color="#ff4c38"
          emissive="#ff2a18"
          emissiveIntensity={visible ? 2.9 : 0.25}
        />
      </mesh>
      {visible && (
        <mesh position={[-1.82, -0.028, 0.474]}>
          <planeGeometry args={[0.32, 0.14]} />
          <meshBasicMaterial
            map={ledGlowTex}
            transparent
            opacity={0.68}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      )}

      {/* Lower-left tactile square OPERATE & EJECT buttons */}
      <mesh ref={operateBtnRef} position={[-1.82, -0.16, 0.468]}>
        <boxGeometry args={[0.24, 0.19, 0.04]} />
        <meshPhysicalMaterial
          map={operateTex}
          roughness={0.36}
          metalness={0.35}
          clearcoat={0.28}
        />
      </mesh>
      <mesh
        ref={ejectBtnRef}
        position={[-1.55, -0.16, 0.468]}
        onClick={(e) => {
          if (onEjectClick && playing) {
            e.stopPropagation();
            onEjectClick();
          }
        }}
        onPointerOver={() => {
          if (playing) document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = 'default';
        }}
      >
        <boxGeometry args={[0.24, 0.19, 0.04]} />
        <meshPhysicalMaterial
          map={ejectTex}
          roughness={0.36}
          metalness={0.35}
          clearcoat={0.28}
        />
      </mesh>
    </group>
  );
};
