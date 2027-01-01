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
  const ejectBtnRef = useRef<THREE.Group>(null);
  const operateBtnRef = useRef<THREE.Group>(null);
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

  const brushedMetalMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#1b1b1e',
        map: brushedPbr.map,
        roughnessMap: brushedPbr.roughnessMap,
        normalMap: brushedPbr.normalMap,
        normalScale: new THREE.Vector2(0.24, 0.24),
        metalness: 0.65,
        roughness: 0.42,
        clearcoat: 0.18,
        clearcoatRoughness: 0.36,
      }),
    [brushedPbr]
  );

  // Chamfered outer aluminum housing + beveled raised square button caps
  const { chassisGeo, wideBtnGeo, smallBtnGeo, channelBtnGeo } = useMemo(() => {
    const makeBevelBox = (w: number, h: number, d: number, r = 0.015, b = 0.012) => {
      const hw = w / 2 - b;
      const hh = h / 2 - b;
      const s = new THREE.Shape();
      s.moveTo(-hw + r, -hh);
      s.lineTo(hw - r, -hh);
      s.quadraticCurveTo(hw, -hh, hw, -hh + r);
      s.lineTo(hw, hh - r);
      s.quadraticCurveTo(hw, hh, hw - r, hh);
      s.lineTo(-hw + r, hh);
      s.quadraticCurveTo(-hw, hh, -hw, hh - r);
      s.lineTo(-hw, -hh + r);
      s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
      const geo = new THREE.ExtrudeGeometry(s, {
        depth: d,
        bevelEnabled: true,
        bevelThickness: b,
        bevelSize: b,
        bevelSegments: 2,
      });
      geo.center();
      return geo;
    };
    return {
      chassisGeo: makeBevelBox(4.2, 0.84, 1.98, 0.025, 0.02),
      wideBtnGeo: makeBevelBox(0.24, 0.185, 0.036, 0.01, 0.008),
      smallBtnGeo: makeBevelBox(0.145, 0.032, 0.026, 0.005, 0.005),
      channelBtnGeo: makeBevelBox(0.36, 0.032, 0.026, 0.005, 0.005),
    };
  }, []);

  useEffect(() => {
    return () => {
      chassisGeo.dispose();
      wideBtnGeo.dispose();
      smallBtnGeo.dispose();
      channelBtnGeo.dispose();
      brushedMetalMat.dispose();
      vfdTex.dispose();
      flapTex.dispose();
      lowerTex.dispose();
      matrixTex.dispose();
      operateTex.dispose();
      ejectTex.dispose();
      vhsBadgeTex.dispose();
      upperBarTex.dispose();
    };
  }, [
    chassisGeo,
    wideBtnGeo,
    smallBtnGeo,
    channelBtnGeo,
    brushedMetalMat,
    vfdTex,
    flapTex,
    lowerTex,
    matrixTex,
    operateTex,
    ejectTex,
    vhsBadgeTex,
    upperBarTex,
  ]);

  return (
    <group ref={deckRef} position={[0, -3.6, -0.7]}>
      {/* Chamfered dark brushed gunmetal anodized aluminum chassis (#1b1b1e, metalness 0.65, roughness 0.42) */}
      <mesh geometry={chassisGeo} material={brushedMetalMat} position={[0, 0, -0.62]} castShadow receiveShadow />

      {/* 14 subtle recessed top ventilation slots */}
      {Array.from({ length: 14 }, (_, i) => (
        <mesh key={`vent-${i}`} position={[-1.42 + i * 0.14, 0.424, -0.82]}>
          <boxGeometry args={[0.058, 0.008, 0.46]} />
          <meshStandardMaterial color="#09090b" roughness={0.94} metalness={0.12} />
        </mesh>
      ))}

      {/* Upper front fascia bevel plate */}
      <mesh position={[0, 0.225, 0.415]} receiveShadow>
        <boxGeometry args={[4.2, 0.355, 0.055]} />
        <meshPhysicalMaterial
          color="#1e1e22"
          roughnessMap={plasticPbr.roughnessMap}
          normalMap={plasticPbr.normalMap}
          normalScale={new THREE.Vector2(0.14, 0.14)}
          roughness={0.4}
          metalness={0.46}
          clearcoat={0.28}
          clearcoatRoughness={0.34}
        />
      </mesh>

      {/* Thin protruding metallic gold/brass horizontal accent trim strip */}
      <mesh position={[0, 0.036, 0.456]}>
        <boxGeometry args={[4.21, 0.024, 0.028]} />
        <meshStandardMaterial
          color="#d8c188"
          roughness={0.22}
          metalness={0.95}
          envMapIntensity={1.25}
        />
      </mesh>

      {/* Lower front charcoal fascia with crisp balanced silk-screen */}
      <mesh position={[0, -0.175, 0.415]} receiveShadow>
        <boxGeometry args={[4.2, 0.395, 0.055]} />
        <meshPhysicalMaterial
          color="#1b1b1e"
          roughnessMap={plasticPbr.roughnessMap}
          normalMap={plasticPbr.normalMap}
          normalScale={new THREE.Vector2(0.14, 0.14)}
          roughness={0.44}
          metalness={0.38}
        />
      </mesh>
      <mesh position={[0, -0.175, 0.444]}>
        <planeGeometry args={[4.16, 0.388]} />
        <meshStandardMaterial
          map={lowerTex}
          roughness={0.48}
          roughnessMap={brushedPbr.roughnessMap}
          metalness={0.28}
        />
      </mesh>

      {/* Clean tucked dark rubber corner feet (ZERO protruding shelf/plane under the VCR!) */}
      {[
        [-1.72, -0.44, -1.25],
        [1.72, -0.44, -1.25],
        [-1.72, -0.44, 0.08],
        [1.72, -0.44, 0.08],
      ].map(([fx, fy, fz], i) => (
        <mesh key={`foot-${i}`} position={[fx, fy, fz]}>
          <cylinderGeometry args={[0.15, 0.17, 0.055, 20]} />
          <meshStandardMaterial color="#121215" roughness={0.76} metalness={0.08} />
        </mesh>
      ))}

      {/* Upper Left VHS badge */}
      <mesh position={[-1.88, 0.24, 0.446]}>
        <planeGeometry args={[0.34, 0.2]} />
        <meshStandardMaterial map={vhsBadgeTex} roughness={0.42} metalness={0.24} />
      </mesh>

      {/* Physically recessed 3D cassette door bezel frame (top, bottom, left, right rails) */}
      <group position={[-0.74, 0.23, 0.446]}>
        <mesh position={[0, 0.154, 0.008]} material={brushedMetalMat}>
          <boxGeometry args={[1.98, 0.022, 0.032]} />
        </mesh>
        <mesh position={[0, -0.154, 0.008]} material={brushedMetalMat}>
          <boxGeometry args={[1.98, 0.022, 0.032]} />
        </mesh>
        <mesh position={[-0.98, 0, 0.008]} material={brushedMetalMat}>
          <boxGeometry args={[0.024, 0.33, 0.032]} />
        </mesh>
        <mesh position={[0.98, 0, 0.008]} material={brushedMetalMat}>
          <boxGeometry args={[0.024, 0.33, 0.032]} />
        </mesh>
      </group>

      {/* Deep recessed cassette slot cavity */}
      <mesh position={[-0.74, 0.23, 0.415]}>
        <boxGeometry args={[1.92, 0.29, 0.05]} />
        <meshStandardMaterial color="#08080a" roughness={0.95} />
      </mesh>

      {/* Hinged glossy smoked-glass cassette door with crisp silkscreened gold HQ & SHARPVISION */}
      <group ref={doorRef} position={[-0.74, 0.37, 0.444]}>
        <group position={[0, -0.14, 0]}>
          <mesh>
            <boxGeometry args={[1.9, 0.275, 0.018]} />
            <meshPhysicalMaterial
              map={flapTex}
              transparent
              opacity={0.95}
              roughness={0.07}
              metalness={0.2}
              clearcoat={1.0}
              clearcoatRoughness={0.05}
              reflectivity={0.96}
            />
          </mesh>
        </group>
      </group>

      {/* Center-right multi-system matrix indicator panel (clears 3D cassette door frame cleanly!) */}
      <mesh position={[0.56, 0.25, 0.446]}>
        <planeGeometry args={[0.58, 0.24]} />
        <meshStandardMaterial map={matrixTex} roughness={0.34} metalness={0.26} />
      </mesh>

      {/* Physically recessed VFD display bezel frame */}
      <group position={[1.48, 0.25, 0.446]}>
        <mesh position={[0, 0.132, 0.012]} material={brushedMetalMat}>
          <boxGeometry args={[1.18, 0.018, 0.032]} />
        </mesh>
        <mesh position={[0, -0.132, 0.012]} material={brushedMetalMat}>
          <boxGeometry args={[1.18, 0.018, 0.032]} />
        </mesh>
        <mesh position={[-0.58, 0, 0.012]} material={brushedMetalMat}>
          <boxGeometry args={[0.02, 0.28, 0.032]} />
        </mesh>
        <mesh position={[0.58, 0, 0.012]} material={brushedMetalMat}>
          <boxGeometry args={[0.02, 0.28, 0.032]} />
        </mesh>
      </group>

      {/* Dark VFD interior backing seated strictly IN FRONT of upper fascia (z=0.4425) */}
      <mesh position={[1.48, 0.25, 0.445]}>
        <boxGeometry args={[1.14, 0.25, 0.004]} />
        <meshStandardMaterial color="#0e0605" roughness={0.4} metalness={0.2} />
      </mesh>
      {/* Crisp red/amber 7-segment VFD display (now cleanly visible behind smoked glass!) */}
      <mesh position={[1.48, 0.25, 0.45]}>
        <planeGeometry args={[1.12, 0.228]} />
        <meshStandardMaterial
          map={vfdTex}
          emissiveMap={vfdTex}
          emissive="#ff462c"
          emissiveIntensity={playing ? 1.48 : 0.92}
          roughness={0.18}
          metalness={0.05}
        />
      </mesh>
      {/* Recessed smoked glossy acrylic cover in front of VFD digits */}
      <mesh position={[1.48, 0.25, 0.457]}>
        <planeGeometry args={[1.14, 0.244]} />
        <meshPhysicalMaterial
          color="#160a0a"
          transparent
          opacity={0.2}
          roughness={0.06}
          metalness={0.05}
          clearcoat={1.0}
          clearcoatRoughness={0.04}
          reflectivity={0.96}
          depthWrite={false}
        />
      </mesh>
      {/* Tight subtle phosphor glow hugging display window (replaces foggy oversized halo!) */}
      <mesh position={[1.48, 0.25, 0.461]}>
        <planeGeometry args={[1.18, 0.28]} />
        <meshBasicMaterial
          map={vfdGlowTex}
          transparent
          opacity={playing ? 0.19 : 0.1}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* Under-display control strip labels (TIME, CLOCK, RESET, MEMORY, CHANNEL) */}
      <mesh position={[1.12, 0.094, 0.445]}>
        <planeGeometry args={[1.76, 0.066]} />
        <meshStandardMaterial map={upperBarTex} roughness={0.44} metalness={0.24} />
      </mesh>
      {/* Tight red TIME LED dot + restrained glow */}
      <mesh position={[0.56, 0.098, 0.452]}>
        <sphereGeometry args={[0.013, 12, 12]} />
        <meshStandardMaterial
          color="#ff4c36"
          emissive="#ff2a18"
          emissiveIntensity={visible ? 1.6 : 0.2}
        />
      </mesh>
      {visible && (
        <mesh position={[0.56, 0.098, 0.464]}>
          <planeGeometry args={[0.065, 0.065]} />
          <meshBasicMaterial
            map={ledGlowTex}
            transparent
            opacity={0.28}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      )}
      {/* Raised beveled dark matte control buttons under display (TIME, CLOCK, RESET, MEMORY, CHANNEL) */}
      {[0.46, 0.62, 0.96, 1.19, 1.42, 1.76].map((kx, i) => (
        <mesh
          key={i}
          geometry={i === 5 ? channelBtnGeo : smallBtnGeo}
          position={[kx, 0.06, 0.456]}
        >
          <meshPhysicalMaterial
            color="#202126"
            roughness={0.38}
            metalness={0.48}
            clearcoat={0.24}
            clearcoatRoughness={0.34}
          />
        </mesh>
      ))}

      {/* Tight red OPERATE LED bar slit + restrained glow */}
      <mesh position={[-1.82, -0.028, 0.452]}>
        <boxGeometry args={[0.135, 0.014, 0.012]} />
        <meshStandardMaterial
          color="#ff4c38"
          emissive="#ff2a18"
          emissiveIntensity={visible ? 1.65 : 0.2}
        />
      </mesh>
      {visible && (
        <mesh position={[-1.82, -0.028, 0.462]}>
          <planeGeometry args={[0.18, 0.075]} />
          <meshBasicMaterial
            map={ledGlowTex}
            transparent
            opacity={0.26}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      )}

      {/* Raised beveled square OPERATE & EJECT buttons with specular edge bevels */}
      <group ref={operateBtnRef} position={[-1.82, -0.16, 0.464]}>
        <mesh geometry={wideBtnGeo}>
          <meshPhysicalMaterial
            color="#222328"
            roughness={0.42}
            metalness={0.38}
            clearcoat={0.22}
            clearcoatRoughness={0.36}
          />
        </mesh>
        <mesh position={[0, 0, 0.027]}>
          <planeGeometry args={[0.21, 0.16]} />
          <meshStandardMaterial map={operateTex} roughness={0.48} metalness={0.2} />
        </mesh>
      </group>

      <group
        ref={ejectBtnRef}
        position={[-1.55, -0.16, 0.464]}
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
        <mesh geometry={wideBtnGeo}>
          <meshPhysicalMaterial
            color="#222328"
            roughness={0.42}
            metalness={0.38}
            clearcoat={0.22}
            clearcoatRoughness={0.36}
          />
        </mesh>
        <mesh position={[0, 0, 0.027]}>
          <planeGeometry args={[0.21, 0.16]} />
          <meshStandardMaterial map={ejectTex} roughness={0.48} metalness={0.2} />
        </mesh>
      </group>
    </group>
  );
};
