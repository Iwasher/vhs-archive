import type { VhsEntry } from '../types/vhs';

export type WearSurface = 'front' | 'back' | 'spine' | 'flap' | 'cassette';

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makeRng(seed: number): () => number {
  let s = seed || 1337;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 4
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
      if (lines.length === maxLines - 1) break;
    } else {
      line = test;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}

/**
 * Reusable layered vintage cardboard wear mask inspired by real aged slipcases:
 * - Pale/white frayed cardboard fibers along fold edges & corners
 * - Jagged spine crease whitening with branching stress cracks
 * - Heavy bottom shelf-rub chalky ink loss
 * - Subtle surface scuff blotches, directional fiber lines & micro-scratches
 * Can be layered over BOTH procedural artwork AND custom uploaded cover scans.
 */
export function applyRealisticSlipcaseWear(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  surface: WearSurface,
  seed: number,
  wear = 0.72
): void {
  if (wear <= 0.02) return;
  const rand = makeRng(seed ^ 0x51f23a9);
  const intensity = Math.min(1, Math.max(0, wear));

  ctx.save();

  // 1. Subtle shelf-rub ink fade clouds (screened gently across flat faces)
  const cloudCount = surface === 'spine' ? 10 : surface === 'flap' ? 8 : 18;
  for (let i = 0; i < cloudCount; i++) {
    const cx = rand() * w;
    const cy = rand() * h;
    const rx = (w * 0.14) + rand() * (w * 0.28);
    const g = ctx.createRadialGradient(cx, cy, rx * 0.05, cx, cy, rx);
    const a = (0.028 + rand() * 0.05) * intensity;
    g.addColorStop(0, rand() > 0.35 ? `rgba(225,216,198,${a})` : `rgba(12,10,8,${a * 1.6})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, rx, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2. Subtle vertical cardboard paper grain lines
  ctx.lineWidth = 1;
  const grainStride = surface === 'spine' ? 5 : 8;
  for (let x = 0; x < w; x += grainStride) {
    if (rand() > 0.45) {
      ctx.strokeStyle =
        rand() > 0.5
          ? `rgba(245,240,228,${(0.014 + rand() * 0.022) * intensity})`
          : `rgba(0,0,0,${(0.02 + rand() * 0.03) * intensity})`;
      ctx.beginPath();
      ctx.moveTo(x + (rand() - 0.5) * 2, 0);
      ctx.lineTo(x + (rand() - 0.5) * 4, h);
      ctx.stroke();
    }
  }

  // 3. Outer perimeter edge fraying & exposed pale cardboard fibers
  const edgeW = Math.max(5, Math.min(w, h) * 0.022);
  const frayCount = Math.floor((w + h) * (surface === 'spine' ? 0.52 : 0.42) * intensity);

  for (let i = 0; i < frayCount; i++) {
    const side = Math.floor(rand() * 4);
    let x = 0;
    let y = 0;
    let rw = 2;
    let rh = 2;
    const isHeavyEdge =
      (surface === 'front' && (side === 2 || side === 0 || side === 1)) ||
      (surface === 'back' && (side === 3 || side === 0 || side === 1)) ||
      (surface === 'spine' && (side === 2 || side === 3)) ||
      surface === 'flap';

    const edgeBias = Math.pow(rand(), 2.2) * edgeW * (isHeavyEdge ? 1.55 : 0.9);
    if (side === 0) {
      // Top edge
      x = rand() * w;
      y = edgeBias * 0.7;
      rw = 2 + rand() * 24;
      rh = 1 + rand() * (isHeavyEdge ? 7 : 4);
    } else if (side === 1) {
      // Bottom edge (heaviest shelf drag wear!)
      x = rand() * w;
      y = h - edgeBias * 1.1 - rand() * 3;
      rw = 3 + rand() * 30;
      rh = 1.5 + rand() * (surface === 'flap' ? 12 : 8);
    } else if (side === 2) {
      // Left edge
      x = edgeBias * 0.65;
      y = rand() * h;
      rw = 1 + rand() * (surface === 'front' || surface === 'spine' ? 8 : 5);
      rh = 3 + rand() * 32;
    } else {
      // Right edge
      x = w - edgeBias * 0.65 - rand() * 3;
      y = rand() * h;
      rw = 1 + rand() * (surface === 'back' || surface === 'spine' ? 8 : 5);
      rh = 3 + rand() * 32;
    }

    const alpha = (0.14 + rand() * 0.56) * intensity;
    const tone = rand() > 0.25 ? '234, 228, 214' : '198, 186, 166';
    ctx.fillStyle = `rgba(${tone}, ${alpha})`;
    ctx.fillRect(x, y, rw, rh);
  }

  // 4. Heavy chalky corner abrasion clusters (all 4 corners)
  const corners: [number, number][] = [
    [0, 0],
    [w, 0],
    [0, h],
    [w, h],
  ];
  const cornerRadius = Math.min(w, h) * (surface === 'spine' ? 0.16 : 0.085);
  for (const [cx, cy] of corners) {
    const cg = ctx.createRadialGradient(cx, cy, 1, cx, cy, cornerRadius);
    cg.addColorStop(0, `rgba(235, 229, 216, ${0.72 * intensity})`);
    cg.addColorStop(0.28, `rgba(220, 211, 194, ${0.34 * intensity})`);
    cg.addColorStop(1, 'rgba(220, 211, 194, 0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(cx, cy, cornerRadius, 0, Math.PI * 2);
    ctx.fill();

    // Jagged frayed specks right on corners
    for (let k = 0; k < Math.floor(18 * intensity); k++) {
      const ang = rand() * Math.PI * 2;
      const dist = Math.pow(rand(), 1.6) * cornerRadius * 0.9;
      ctx.fillStyle = `rgba(242, 236, 224, ${(0.25 + rand() * 0.6) * intensity})`;
      ctx.fillRect(
        cx + Math.cos(ang) * dist,
        cy + Math.sin(ang) * dist,
        1.5 + rand() * 5,
        1.2 + rand() * 4
      );
    }
  }

  // 5. Spine crease whitening & jagged vertical fold fractures
  const drawCreaseLine = (xBase: number, strength = 1) => {
    let px = xBase;
    ctx.strokeStyle = `rgba(236, 230, 218, ${0.65 * intensity * strength})`;
    ctx.lineWidth = (surface === 'spine' ? 3.2 : 2.6) * intensity;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    const steps = 42;
    for (let s = 1; s <= steps; s++) {
      const py = (s / steps) * h;
      px = xBase + (rand() - 0.5) * (surface === 'spine' ? 10 : 8);
      ctx.lineTo(px, py);

      // Occasional branching diagonal cardboard stress crack inward
      if (rand() > 0.72) {
        const dir = xBase < w / 2 ? 1 : -1;
        const len = 18 + rand() * (surface === 'spine' ? 58 : 74);
        ctx.save();
        ctx.strokeStyle = `rgba(235, 229, 215, ${(0.22 + rand() * 0.38) * intensity})`;
        ctx.lineWidth = 0.8 + rand() * 1.8;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + dir * len * 0.55, py + (rand() - 0.5) * 32);
        ctx.lineTo(px + dir * len, py + (rand() - 0.5) * 65);
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.stroke();

    // Soft bright halo along fold edge
    const band = ctx.createLinearGradient(xBase - 22, 0, xBase + 22, 0);
    band.addColorStop(0, 'rgba(235,229,215,0)');
    band.addColorStop(0.5, `rgba(235,229,215,${0.22 * intensity * strength})`);
    band.addColorStop(1, 'rgba(235,229,215,0)');
    ctx.fillStyle = band;
    ctx.fillRect(xBase - 22, 0, 44, h);
  };

  if (surface === 'front') {
    drawCreaseLine(7, 1.0);
    // Faint horizontal top/bottom flap crease lines
    ctx.fillStyle = `rgba(238,232,218,${0.32 * intensity})`;
    ctx.fillRect(0, 6, w, 4);
    ctx.fillRect(0, h - 10, w, 6);
    // Open-edge thumb-cutout wear arc on right side
    const notchY = h * 0.5;
    ctx.strokeStyle = `rgba(236,230,218,${0.55 * intensity})`;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(w + 6, notchY, 82, Math.PI * 0.62, Math.PI * 1.38);
    ctx.stroke();
  } else if (surface === 'back') {
    drawCreaseLine(w - 7, 1.0);
    ctx.fillStyle = `rgba(238,232,218,${0.3 * intensity})`;
    ctx.fillRect(0, 6, w, 4);
    ctx.fillRect(0, h - 10, w, 6);
    // Open-edge thumb-cutout wear arc on left side
    const notchY = h * 0.5;
    ctx.strokeStyle = `rgba(236,230,218,${0.55 * intensity})`;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(-6, notchY, 82, -Math.PI * 0.38, Math.PI * 0.38);
    ctx.stroke();
  } else if (surface === 'spine') {
    drawCreaseLine(6, 1.15);
    drawCreaseLine(w - 6, 1.0);
    // Iconic diagonal lower-spine crack seen on real aged slipcases
    ctx.strokeStyle = `rgba(240,234,222,${0.62 * intensity})`;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(w * 0.08, h * 0.68);
    ctx.lineTo(w * 0.42, h * 0.74);
    ctx.lineTo(w * 0.25, h * 0.85);
    ctx.lineTo(w * 0.68, h * 0.96);
    ctx.stroke();
  } else if (surface === 'flap') {
    // Heavy rubbed ink patches across tuck-flap edge
    for (let i = 0; i < Math.floor(38 * intensity); i++) {
      const fx = rand() * w;
      const fy = h * (0.2 + rand() * 0.8);
      ctx.fillStyle = `rgba(240, 234, 220, ${(0.18 + rand() * 0.52) * intensity})`;
      ctx.fillRect(fx, fy, 4 + rand() * 34, 2 + rand() * 14);
    }
  }

  // 6. Heavy bottom edge chalky drag scuffs (front/back)
  if (surface === 'front' || surface === 'back') {
    const scrubPatches = Math.floor(24 * intensity);
    for (let i = 0; i < scrubPatches; i++) {
      const sx = rand() * w;
      const sy = h - (4 + rand() * 64);
      const sw = 18 + rand() * 90;
      const sh = 4 + rand() * 20;
      const sg = ctx.createRadialGradient(sx, sy, 2, sx, sy, sw * 0.6);
      sg.addColorStop(0, `rgba(232,226,214,${(0.18 + rand() * 0.28) * intensity})`);
      sg.addColorStop(1, 'rgba(232,226,214,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(sx - sw / 2, sy - sh / 2, sw, sh);
    }
  }

  // 7. Micro-scratches & hairline diagonal scuffs
  const scratches = Math.floor((surface === 'spine' ? 22 : 42) * intensity);
  for (let i = 0; i < scratches; i++) {
    const x1 = rand() * w;
    const y1 = rand() * h;
    const len = 16 + rand() * 160;
    const ang = (rand() - 0.5) * 1.4;
    ctx.strokeStyle =
      rand() > 0.3
        ? `rgba(244,238,224,${(0.08 + rand() * 0.22) * intensity})`
        : `rgba(12,10,8,${(0.1 + rand() * 0.16) * intensity})`;
    ctx.lineWidth = 0.6 + rand() * 1.3;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 + Math.cos(ang) * len, y1 + Math.sin(ang) * len);
    ctx.stroke();
  }

  ctx.restore();
}

function drawArtworkMotif(
  ctx: CanvasRenderingContext2D,
  entry: VhsEntry,
  x: number,
  y: number,
  w: number,
  h: number,
  seed: number
): void {
  const rand = makeRng(seed + 91);
  const { primary, secondary, accent, text } = entry.palette;

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, secondary);
  grad.addColorStop(0.52, primary);
  grad.addColorStop(1, '#0c0c0d');
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);

  const variant = seed % 6;
  const cx = x + w * 0.5;
  const cy = y + h * 0.5;

  if (entry.id.includes('kid-b')) {
    // Brutalist white tilted monoliths over deep nocturnal teal-slate sky + warm rust flecks (Kid B homage)
    const sky = ctx.createLinearGradient(x, y, x, y + h);
    sky.addColorStop(0, '#0f1e22');
    sky.addColorStop(0.58, '#1b3539');
    sky.addColorStop(1, '#090e10');
    ctx.fillStyle = sky;
    ctx.fillRect(x, y, w, h);

    // Subtle dusty rust/amber aged flecks near upper-right edge
    for (let i = 0; i < 64; i++) {
      const fx = x + w * (0.58 + rand() * 0.4);
      const fy = y + h * (0.04 + rand() * 0.36);
      ctx.fillStyle = `rgba(217, 138, 78, ${0.08 + rand() * 0.34})`;
      ctx.fillRect(fx, fy, 2 + rand() * 9, 1 + rand() * 4);
    }

    // Tilted Brutalist concrete slabs
    const slabs = [
      { bx: 0.14, bw: 0.16, top: 0.42, tilt: -0.05 },
      { bx: 0.32, bw: 0.15, top: 0.34, tilt: -0.04 },
      { bx: 0.50, bw: 0.14, top: 0.25, tilt: -0.03 },
      { bx: 0.67, bw: 0.16, top: 0.31, tilt: -0.02 },
    ];
    for (const s of slabs) {
      const sx = x + w * s.bx;
      const sw = w * s.bw;
      const st = y + h * s.top;
      const sb = y + h * 0.92;
      const sg = ctx.createLinearGradient(sx, st, sx + sw, sb);
      sg.addColorStop(0, '#eef0ee');
      sg.addColorStop(0.55, '#c9cbd4');
      sg.addColorStop(1, '#848896');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.moveTo(sx + sw * 0.12, st + h * 0.04);
      ctx.lineTo(sx + sw * 0.88, st);
      ctx.lineTo(sx + sw + w * s.tilt, sb);
      ctx.lineTo(sx + w * s.tilt, sb);
      ctx.closePath();
      ctx.fill();

      // Side bevel shadow plane
      ctx.fillStyle = 'rgba(22, 28, 36, 0.36)';
      ctx.beginPath();
      ctx.moveTo(sx + sw * 0.72, st + 3);
      ctx.lineTo(sx + sw * 0.92, st);
      ctx.lineTo(sx + sw + w * s.tilt, sb);
      ctx.lineTo(sx + sw * 0.72 + w * s.tilt, sb);
      ctx.closePath();
      ctx.fill();
    }

    // Subtle ground horizon reflections
    ctx.fillStyle = 'rgba(10, 14, 16, 0.88)';
    ctx.fillRect(x, y + h * 0.88, w, h * 0.12);
    ctx.fillStyle = 'rgba(240, 244, 246, 0.18)';
    ctx.fillRect(x + w * 0.1, y + h * 0.89, w * 0.78, 2);
  } else if (variant === 0 || entry.id.includes('throne')) {
    const fog = ctx.createRadialGradient(cx, cy * 0.9, w * 0.06, cx, cy, w * 0.8);
    fog.addColorStop(0, 'rgba(240,224,180,0.42)');
    fog.addColorStop(0.45, 'rgba(130,118,62,0.28)');
    fog.addColorStop(1, 'rgba(8,8,6,0.92)');
    ctx.fillStyle = fog;
    ctx.fillRect(x, y, w, h);

    for (let i = 0; i < 8; i++) {
      const fy = y + h * (0.2 + i * 0.09);
      ctx.fillStyle = `rgba(245,236,204,${0.06 + rand() * 0.1})`;
      ctx.fillRect(x, fy, w, 12 + rand() * 36);
    }

    ctx.strokeStyle = 'rgba(15,12,10,0.88)';
    for (let i = 0; i < 24; i++) {
      const sx = x + rand() * w;
      ctx.lineWidth = 1.5 + rand() * 3.5;
      ctx.beginPath();
      ctx.moveTo(sx, y + h);
      ctx.lineTo(sx + (rand() - 0.5) * 90, y + h * (0.12 + rand() * 0.35));
      ctx.stroke();
    }

    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.86;
    ctx.beginPath();
    ctx.arc(cx, y + h * 0.42, w * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.fillStyle = '#0e0d0b';
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, y + h * 0.62);
    ctx.lineTo(x + w * 0.28, y + h * 0.52);
    ctx.lineTo(x + w * 0.42, y + h * 0.38);
    ctx.lineTo(x + w * 0.56, y + h * 0.51);
    ctx.lineTo(x + w * 0.78, y + h * 0.47);
    ctx.lineTo(x + w, y + h * 0.64);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
    ctx.fill();
  } else if (variant === 1 || entry.id.includes('solaris')) {
    const orb = ctx.createRadialGradient(
      cx - w * 0.08,
      cy - h * 0.06,
      w * 0.03,
      cx,
      cy,
      w * 0.34
    );
    orb.addColorStop(0, '#f4d3a1');
    orb.addColorStop(0.45, accent);
    orb.addColorStop(0.75, '#1e5253');
    orb.addColorStop(1, '#091113');
    ctx.fillStyle = orb;
    ctx.beginPath();
    ctx.arc(cx, cy, w * 0.33, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(244,231,210,0.28)';
    for (let i = 0; i < 6; i++) {
      ctx.lineWidth = 1 + (i === 2 ? 1.5 : 0);
      ctx.beginPath();
      ctx.ellipse(
        cx,
        cy,
        w * (0.28 + i * 0.055),
        h * (0.07 + i * 0.015),
        -0.28,
        0,
        Math.PI * 2
      );
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,248,235,0.65)';
    for (let i = 0; i < 55; i++) {
      ctx.fillRect(x + rand() * w, y + rand() * h, 1 + rand() * 2, 1 + rand() * 2);
    }
  } else if (variant === 2 || entry.id.includes('high-and-low')) {
    ctx.fillStyle = '#0e192f';
    ctx.fillRect(x, y, w, h * 0.48);
    ctx.fillStyle = '#254079';
    ctx.fillRect(x, y + h * 0.48, w, h * 0.52);
    ctx.fillStyle = accent;
    ctx.fillRect(x, y + h * 0.47, w, 8);

    ctx.fillStyle = 'rgba(240,237,230,0.09)';
    for (let i = 0; i < 16; i++) {
      ctx.fillRect(x + (i * w) / 16, y, w / 36, h * 0.47);
    }
    for (let i = 0; i < 28; i++) {
      const lx = x + rand() * w;
      const ly = y + h * (0.56 + rand() * 0.36);
      const r = 3 + rand() * 14;
      const g = ctx.createRadialGradient(lx, ly, 0, lx, ly, r);
      g.addColorStop(0, i % 4 === 0 ? 'rgba(235,90,72,0.72)' : 'rgba(245,235,210,0.58)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(lx, ly, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(242,238,230,0.6)';
    ctx.lineWidth = 3;
    ctx.strokeRect(x + w * 0.14, y + h * 0.18, w * 0.72, h * 0.2);
  } else if (variant === 3 || entry.id.includes('blade')) {
    const sky = ctx.createLinearGradient(x, y, x, y + h);
    sky.addColorStop(0, '#090b10');
    sky.addColorStop(0.45, '#1d1c2e');
    sky.addColorStop(0.75, '#6b2528');
    sky.addColorStop(1, '#090a0d');
    ctx.fillStyle = sky;
    ctx.fillRect(x, y, w, h);

    ctx.fillStyle = 'rgba(245,220,165,0.12)';
    ctx.beginPath();
    ctx.moveTo(x + w * 0.22, y + h);
    ctx.lineTo(x + w * 0.52, y);
    ctx.lineTo(x + w * 0.72, y);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#090a0f';
    ctx.beginPath();
    ctx.moveTo(x + w * 0.1, y + h);
    ctx.lineTo(x + w * 0.36, y + h * 0.28);
    ctx.lineTo(x + w * 0.64, y + h * 0.28);
    ctx.lineTo(x + w * 0.9, y + h);
    ctx.closePath();
    ctx.fill();

    for (let r = 0; r < 14; r++) {
      for (let c = 0; c < 12; c++) {
        if (rand() > 0.62) {
          ctx.fillStyle = rand() > 0.78 ? accent : 'rgba(248,220,152,0.72)';
          ctx.fillRect(
            x + w * 0.22 + c * (w * 0.048),
            y + h * 0.38 + r * (h * 0.036),
            8,
            3
          );
        }
      }
    }
    ctx.strokeStyle = 'rgba(220,232,250,0.22)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 65; i++) {
      const rx = x + rand() * w;
      const ry = y + rand() * h;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 12, ry + 52);
      ctx.stroke();
    }
  } else if (variant === 4 || entry.id.includes('mood')) {
    const glow = ctx.createRadialGradient(cx, y + h * 0.48, w * 0.02, cx, y + h * 0.5, w * 0.55);
    glow.addColorStop(0, '#f3ca7c');
    glow.addColorStop(0.28, '#9b2d30');
    glow.addColorStop(0.68, '#2b1215');
    glow.addColorStop(1, '#101b17');
    ctx.fillStyle = glow;
    ctx.fillRect(x, y, w, h);

    ctx.strokeStyle = 'rgba(214,164,86,0.34)';
    for (let i = 0; i < 5; i++) {
      const pad = w * (0.08 + i * 0.065);
      const padY = h * (0.06 + i * 0.055);
      ctx.lineWidth = 2;
      ctx.strokeRect(x + pad, y + padY, w - pad * 2, h - padY * 2);
    }
    ctx.fillStyle = 'rgba(244,237,225,0.08)';
    for (let i = 0; i < 9; i++) {
      ctx.beginPath();
      ctx.arc(cx + (rand() - 0.5) * w * 0.4, y + h * (0.2 + rand() * 0.5), 25 + rand() * 65, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = '#0f0f10';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(cx, y + h * 0.42, w * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = text;
    ctx.lineWidth = 14;
    ctx.globalAlpha = 0.25;
    ctx.beginPath();
    ctx.moveTo(x - 10, y + h * 0.66);
    ctx.quadraticCurveTo(cx, y + h * 0.22, x + w + 10, y + h * 0.52);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(244,239,230,0.92)';
    for (let i = 0; i < 4; i++) {
      const bx = x + w * (0.18 + i * 0.18);
      ctx.fillRect(bx, y + h * 0.38, 12, h * 0.44);
    }
  }

  // Subtle horizontal analog scanlines
  ctx.fillStyle = 'rgba(0,0,0,0.075)';
  for (let sy = y; sy < y + h; sy += 4) {
    ctx.fillRect(x, sy, w, 1);
  }
  ctx.restore();
}

function generateCdFrontBookletCanvas(entry: VhsEntry, wear = 0.72, scale = 1): HTMLCanvasElement {
  const w = 1024;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext('2d')!;
  if (scale !== 1) ctx.scale(canvas.width / w, canvas.height / h);

  const seed = hashString(entry.id + '-cd-front');
  const { primary, secondary, accent, text } = entry.palette;
  const artistName = (entry.artist || entry.director || 'ARTIST').toUpperCase();
  const labelName = (entry.label || entry.studio || 'DISC ARCHIVE').toUpperCase();

  ctx.fillStyle = secondary;
  ctx.fillRect(0, 0, w, h);

  drawArtworkMotif(ctx, entry, 0, 0, w, h, seed);

  // Subtle vignette & Swiss editorial overlay
  const shade = ctx.createLinearGradient(0, 0, 0, h);
  shade.addColorStop(0, 'rgba(0,0,0,0.52)');
  shade.addColorStop(0.32, 'rgba(0,0,0,0.08)');
  shade.addColorStop(0.7, 'rgba(0,0,0,0.12)');
  shade.addColorStop(1, 'rgba(0,0,0,0.68)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, w, h);

  // Top label / catalog bar
  ctx.fillStyle = text;
  ctx.globalAlpha = 0.86;
  ctx.font = '600 22px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(labelName, 54, 68);
  ctx.textAlign = 'right';
  ctx.fillText(entry.catalogNumber || `ARC-${entry.year}`, w - 54, 68);
  ctx.globalAlpha = 1;

  // Bold title & artist
  ctx.textAlign = 'left';
  ctx.fillStyle = accent;
  ctx.font = '600 26px "JetBrains Mono", monospace';
  ctx.fillText(`${artistName}  ·  ${entry.year}`, 54, h - 148);

  const upperTitle = entry.title.toUpperCase();
  const tSize = upperTitle.length > 16 ? 76 : upperTitle.length > 11 ? 92 : 108;
  ctx.fillStyle = text;
  ctx.font = `800 ${tSize}px Inter, Arial, sans-serif`;
  ctx.fillText(upperTitle, 52, h - 54);

  // Subtle CD booklet jewel-case ring indent wear
  if (wear > 0.05) {
    ctx.save();
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.06 * wear})`;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w * 0.43, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = primary;
    ctx.globalAlpha = 0.05 * wear;
    ctx.fillRect(0, 0, 12, h);
    ctx.restore();
  }

  return canvas;
}

export function generateFrontCoverCanvas(entry: VhsEntry, wear = 0.72, scale = 1): HTMLCanvasElement {
  if (entry.mediaType === 'cd') {
    return generateCdFrontBookletCanvas(entry, wear, scale);
  }
  const w = 1040;
  const h = 1880;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext('2d')!;
  if (scale !== 1) {
    ctx.scale(canvas.width / w, canvas.height / h);
  }
  const seed = hashString(entry.id + '-front');
  const { primary, secondary, accent, text } = entry.palette;

  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, w, h);

  // Full-bleed atmospheric top block + crisp artwork plate
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(0, 0, w, 340);

  ctx.fillStyle = text;
  ctx.globalAlpha = 0.88;
  ctx.font = '600 28px Inter, Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText((entry.studio || 'ARCHIVE VIDEO').toUpperCase(), 64, 78);

  ctx.textAlign = 'right';
  ctx.font = '500 24px "JetBrains Mono", monospace';
  ctx.fillText(entry.catalogNumber || `VHA-${entry.year}`, w - 64, 78);
  ctx.globalAlpha = 1;

  ctx.fillStyle = 'rgba(245,240,230,0.4)';
  ctx.fillRect(64, 102, w - 128, 2);

  ctx.textAlign = 'center';
  ctx.fillStyle = text;
  ctx.globalAlpha = 0.88;
  ctx.font = '500 30px "Cormorant Garamond", Georgia, serif';
  ctx.fillText((entry.director || 'DIRECTED EDITION').toUpperCase(), w / 2, 162);
  ctx.globalAlpha = 1;

  const upperTitle = entry.title.toUpperCase();
  const titleFontSize = upperTitle.length > 16 ? 78 : upperTitle.length > 11 ? 94 : 112;
  ctx.font = `700 ${titleFontSize}px "Cormorant Garamond", Georgia, serif`;
  ctx.fillStyle = text;
  const titleLines = wrapText(ctx, upperTitle, w - 140, 2);
  titleLines.forEach((ln, idx) => {
    ctx.fillText(ln, w / 2, 260 + idx * (titleFontSize * 0.94));
  });

  const artY = titleLines.length > 1 ? 430 : 350;
  const artH = 980;
  drawArtworkMotif(ctx, entry, 56, artY, w - 112, artH, seed);

  ctx.strokeStyle = 'rgba(245,240,230,0.44)';
  ctx.lineWidth = 3;
  ctx.strokeRect(56, artY, w - 112, artH);

  // Vintage circular hi-fi sticker
  ctx.save();
  ctx.translate(185, artY + 135);
  ctx.rotate(-0.14);
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(0, 0, 74, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(245,240,230,0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 64, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#0d0d0d';
  ctx.font = '700 22px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('HI-FI', 0, -8);
  ctx.font = '600 18px Inter, Arial, sans-serif';
  ctx.fillText('STEREO', 0, 14);
  ctx.font = '500 16px "JetBrains Mono", monospace';
  ctx.fillText(entry.year, 0, 36);
  ctx.restore();

  const bottomY = artY + artH + 28;
  ctx.fillStyle = secondary;
  ctx.fillRect(0, bottomY, w, h - bottomY);
  ctx.fillStyle = accent;
  ctx.fillRect(0, bottomY, w, 6);

  ctx.fillStyle = accent;
  ctx.textAlign = 'center';
  ctx.font = '600 32px Inter, Arial, sans-serif';
  ctx.fillText(entry.subtitle.toUpperCase(), w / 2, bottomY + 86);

  ctx.fillStyle = text;
  ctx.font = `600 ${titleLines.length > 1 ? 66 : 82}px "Cormorant Garamond", Georgia, serif`;
  ctx.fillText(entry.title, w / 2, bottomY + 188);

  const badgeY = h - 122;
  ctx.strokeStyle = 'rgba(245,240,230,0.58)';
  ctx.lineWidth = 3;
  ctx.strokeRect(64, badgeY, 174, 64);
  ctx.fillStyle = text;
  ctx.font = '800 34px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('VHS', 151, badgeY + 45);

  ctx.textAlign = 'left';
  ctx.font = '500 22px "JetBrains Mono", monospace';
  ctx.fillStyle = 'rgba(245,240,230,0.75)';
  ctx.fillText(entry.format || 'SP / NTSC', 268, badgeY + 26);
  ctx.fillText(`${entry.runtime || '120 MIN'}  •  ${entry.year}`, 268, badgeY + 56);

  ctx.fillStyle = text;
  ctx.fillRect(w - 150, badgeY, 86, 64);
  ctx.fillStyle = '#121212';
  ctx.textAlign = 'center';
  ctx.font = '800 30px Inter, Arial, sans-serif';
  ctx.fillText(entry.rating || 'NR', w - 107, badgeY + 43);

  applyRealisticSlipcaseWear(ctx, w, h, 'front', seed, wear);
  return canvas;
}

function generateCdBackInlayCanvas(entry: VhsEntry, wear = 0.72, scale = 1): HTMLCanvasElement {
  const w = 1180;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext('2d')!;
  if (scale !== 1) ctx.scale(canvas.width / w, canvas.height / h);

  const seed = hashString(entry.id + '-cd-back');
  const { primary, secondary, accent, text } = entry.palette;
  const artistName = (entry.artist || entry.director || 'ARTIST').toUpperCase();
  const labelName = (entry.label || entry.studio || 'DISC ARCHIVE').toUpperCase();

  ctx.fillStyle = secondary;
  ctx.fillRect(0, 0, w, h);

  // Subtle folded spine edge shading left/right
  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, 56, h);
  ctx.fillRect(w - 56, 0, 56, h);
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.fillRect(54, 0, 4, h);
  ctx.fillRect(w - 58, 0, 4, h);

  // Vertical micro print on spine ears
  ctx.save();
  ctx.translate(28, h / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = text;
  ctx.font = '700 18px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`${entry.title.toUpperCase()}  |  ${artistName}`, 0, 6);
  ctx.restore();

  ctx.save();
  ctx.translate(w - 28, h / 2);
  ctx.rotate(Math.PI / 2);
  ctx.fillStyle = text;
  ctx.font = '700 18px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`${entry.catalogNumber || entry.year}  |  ${labelName}`, 0, 6);
  ctx.restore();

  // Header
  ctx.fillStyle = accent;
  ctx.font = '600 20px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`${artistName}  ·  ${entry.year}`, 110, 96);

  ctx.fillStyle = text;
  ctx.font = '800 52px Inter, Arial, sans-serif';
  ctx.fillText(entry.title.toUpperCase(), 110, 158);

  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(110, 186, w - 220, 2);

  // Tracklist rows
  const tracks = entry.tracks && entry.tracks.length > 0
    ? entry.tracks
    : [{ trackNumber: 1, title: entry.title, duration: entry.runtime || '45:00', localPath: '' }];
  const maxShow = Math.min(tracks.length, 14);
  const twoCol = maxShow > 8;
  ctx.textAlign = 'left';
  for (let i = 0; i < maxShow; i++) {
    const tr = tracks[i];
    const col = twoCol && i >= Math.ceil(maxShow / 2) ? 1 : 0;
    const row = twoCol ? i % Math.ceil(maxShow / 2) : i;
    const tx = 110 + col * 485;
    const ty = 252 + row * 58;
    ctx.fillStyle = accent;
    ctx.font = '600 20px "JetBrains Mono", monospace';
    ctx.fillText(String(tr.trackNumber).padStart(2, '0'), tx, ty);

    ctx.fillStyle = text;
    ctx.font = '500 23px Inter, Arial, sans-serif';
    ctx.fillText(tr.title.slice(0, twoCol ? 24 : 38), tx + 44, ty);

    if (tr.duration) {
      ctx.fillStyle = 'rgba(245,240,230,0.52)';
      ctx.font = '500 18px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      ctx.fillText(tr.duration, tx + (twoCol ? 445 : 940), ty);
      ctx.textAlign = 'left';
    }
  }

  // Bottom credits + barcode
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(110, h - 220, w - 220, 2);

  ctx.fillStyle = 'rgba(245,240,230,0.72)';
  ctx.font = '400 20px Inter, Arial, sans-serif';
  const descLines = wrapText(ctx, entry.description || 'Compact Disc Digital Audio edition.', 620, 3);
  descLines.forEach((ln, idx) => ctx.fillText(ln, 110, h - 170 + idx * 30));

  ctx.fillStyle = '#f2eee6';
  ctx.fillRect(w - 310, h - 190, 200, 108);
  const rand = makeRng(seed + 41);
  let bx = w - 294;
  ctx.fillStyle = '#111111';
  while (bx < w - 126) {
    const bw = Math.max(2, Math.floor(rand() * 5));
    if (rand() > 0.3) ctx.fillRect(bx, h - 176, bw, 68);
    bx += bw + Math.max(2, Math.floor(rand() * 4));
  }
  ctx.font = '600 14px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(entry.catalogNumber || 'ARC-001', w - 210, h - 92);

  void wear;
  return canvas;
}

export function generateBackCoverCanvas(entry: VhsEntry, wear = 0.72, scale = 1): HTMLCanvasElement {
  if (entry.mediaType === 'cd') {
    return generateCdBackInlayCanvas(entry, wear, scale);
  }
  const w = 1040;
  const h = 1880;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext('2d')!;
  if (scale !== 1) {
    ctx.scale(canvas.width / w, canvas.height / h);
  }
  const seed = hashString(entry.id + '-back');
  const { primary, secondary, accent, text } = entry.palette;

  ctx.fillStyle = secondary;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, w, 250);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 250, w, 8);

  ctx.fillStyle = text;
  ctx.textAlign = 'left';
  ctx.font = '700 54px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(entry.title.toUpperCase(), 68, 122);

  ctx.fillStyle = 'rgba(245,240,230,0.82)';
  ctx.font = '500 24px Inter, Arial, sans-serif';
  ctx.fillText(entry.subtitle.toUpperCase(), 68, 174);

  ctx.textAlign = 'right';
  ctx.font = '600 26px "JetBrains Mono", monospace';
  ctx.fillText(entry.year, w - 68, 120);
  ctx.font = '500 20px "JetBrains Mono", monospace';
  ctx.fillText(entry.catalogNumber || 'VHA-001', w - 68, 172);

  const stillW = 434;
  const stillH = 290;
  drawArtworkMotif(ctx, entry, 68, 326, stillW, stillH, seed + 17);
  drawArtworkMotif(ctx, entry, 538, 326, stillW, stillH, seed + 43);
  ctx.strokeStyle = 'rgba(245,240,230,0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(68, 326, stillW, stillH);
  ctx.strokeRect(538, 326, stillW, stillH);

  ctx.fillStyle = 'rgba(245,240,230,0.6)';
  ctx.textAlign = 'left';
  ctx.font = '500 18px "JetBrains Mono", monospace';
  ctx.fillText('FRAME ARCHIVE 01 / MASTER TRANSFER', 68, 648);
  ctx.textAlign = 'right';
  ctx.fillText('FRAME ARCHIVE 02 / HI-FI TRACK', 972, 648);

  ctx.textAlign = 'left';
  ctx.fillStyle = accent;
  ctx.font = '700 26px Inter, Arial, sans-serif';
  ctx.fillText('SYNOPSIS', 68, 740);

  ctx.fillStyle = text;
  ctx.font = '400 32px "Cormorant Garamond", Georgia, serif';
  const lines = wrapText(ctx, entry.description || 'Archival magnetic tape edition.', w - 136, 12);
  lines.forEach((ln, idx) => {
    ctx.fillText(ln, 68, 804 + idx * 46);
  });

  const specY = 1280;
  ctx.strokeStyle = 'rgba(245,240,230,0.28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(68, specY);
  ctx.lineTo(w - 68, specY);
  ctx.stroke();

  const specs = [
    ['DIRECTOR', entry.director || 'Archival'],
    ['RUNTIME', entry.runtime || '120 MIN'],
    ['FORMAT', entry.format || 'SP / NTSC / HI-FI'],
    ['STUDIO', entry.studio || 'ARCHIVE VIDEO'],
    ['EDITION', entry.caseStyle.replace('_', ' ').toUpperCase()],
    ['TAGS', (entry.tags || []).join(' · ') || 'ARCHIVE'],
  ];

  specs.forEach(([label, val], idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const sx = 68 + col * 460;
    const sy = specY + 62 + row * 78;
    ctx.fillStyle = 'rgba(245,240,230,0.52)';
    ctx.font = '600 18px "JetBrains Mono", monospace';
    ctx.fillText(label, sx, sy);
    ctx.fillStyle = text;
    ctx.font = '500 24px Inter, Arial, sans-serif';
    ctx.fillText(String(val).slice(0, 26), sx, sy + 32);
  });

  const barY = 1580;
  ctx.fillStyle = '#f2eee6';
  ctx.fillRect(68, barY, 340, 170);
  const rand = makeRng(seed + 501);
  let bx = 92;
  ctx.fillStyle = '#121212';
  while (bx < 382) {
    const bw = Math.max(2, Math.floor(rand() * 7));
    if (rand() > 0.32) ctx.fillRect(bx, barY + 20, bw, 112);
    bx += bw + Math.max(2, Math.floor(rand() * 5));
  }
  ctx.font = '600 19px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(entry.catalogNumber || '0 84920 19570 4', 238, barY + 156);

  ctx.textAlign = 'left';
  ctx.fillStyle = text;
  ctx.font = '800 54px Inter, Arial, sans-serif';
  ctx.fillText('VHS', 454, barY + 64);
  ctx.font = '600 22px "JetBrains Mono", monospace';
  ctx.fillStyle = accent;
  ctx.fillText('HI-FI STEREO  •  NTSC', 588, barY + 54);
  ctx.fillStyle = 'rgba(245,240,230,0.6)';
  ctx.font = '400 18px Inter, Arial, sans-serif';
  ctx.fillText('Licensed for private archival & local desktop', 454, barY + 108);
  ctx.fillText('library playback. Handle cassette by edges.', 454, barY + 136);
  ctx.fillText(`© ${entry.year} ${entry.studio || 'ARCHIVE VIDEO'}`, 454, barY + 164);

  applyRealisticSlipcaseWear(ctx, w, h, 'back', seed, wear);
  return canvas;
}

function generateCdSpineInsertCanvas(entry: VhsEntry, scale = 1): HTMLCanvasElement {
  const w = 96;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext('2d')!;
  if (scale !== 1) ctx.scale(canvas.width / w, canvas.height / h);

  const seed = hashString(entry.id + '-cd-spine');
  const { primary, accent, text } = entry.palette;
  const artistName = (entry.artist || entry.director || 'ARTIST').toUpperCase();

  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, w, h);
  drawArtworkMotif(ctx, entry, 0, 0, w, h, seed);

  ctx.fillStyle = 'rgba(0,0,0,0.36)';
  ctx.fillRect(0, 0, w, h);

  // Subtle metallic highlight stripe along spine crease
  ctx.fillStyle = 'rgba(255,255,255,0.1)';
  ctx.fillRect(4, 0, 8, h);

  // Compact disc catalog badge near bottom
  ctx.fillStyle = accent;
  ctx.fillRect(16, h - 110, w - 32, 4);
  ctx.save();
  ctx.translate(w / 2, h - 55);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = text;
  ctx.font = '600 16px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(entry.catalogNumber || entry.year, 0, 6);
  ctx.restore();

  // Prominent vertical TITLE | ARTIST spine typography like "KID B | DIALSILT"
  ctx.save();
  ctx.translate(w / 2, h * 0.43);
  ctx.rotate(Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.fillStyle = text;
  ctx.font = '800 34px Inter, Arial, sans-serif';
  const titlePart = entry.title.toUpperCase();
  ctx.fillText(titlePart, -90, 10);

  ctx.fillStyle = accent;
  ctx.font = '600 22px "JetBrains Mono", monospace';
  ctx.fillText(`|   ${artistName.slice(0, 16)}`, 140, 8);
  ctx.restore();

  return canvas;
}

export function generateSpineCanvas(entry: VhsEntry, wear = 0.72, scale = 1): HTMLCanvasElement {
  if (entry.mediaType === 'cd') {
    return generateCdSpineInsertCanvas(entry, scale);
  }
  const w = 260;
  const h = 1880;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext('2d')!;
  if (scale !== 1) {
    ctx.scale(canvas.width / w, canvas.height / h);
  }
  const seed = hashString(entry.id + '-spine');
  const { primary, secondary, accent, text } = entry.palette;

  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, w, h);

  const shade = ctx.createLinearGradient(0, 0, w, 0);
  shade.addColorStop(0, 'rgba(0,0,0,0.32)');
  shade.addColorStop(0.14, 'rgba(255,255,255,0.08)');
  shade.addColorStop(0.86, 'rgba(255,255,255,0.04)');
  shade.addColorStop(1, 'rgba(0,0,0,0.36)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = secondary;
  ctx.fillRect(0, 0, w, 210);
  ctx.fillStyle = text;
  ctx.textAlign = 'center';
  ctx.font = '700 28px Inter, Arial, sans-serif';
  const studioShort = (entry.studio || 'VHS').split(' ')[0].toUpperCase();
  ctx.fillText(studioShort.slice(0, 8), w / 2, 92);
  ctx.fillStyle = accent;
  ctx.fillRect(36, 120, w - 72, 6);
  ctx.fillStyle = 'rgba(245,240,230,0.78)';
  ctx.font = '600 24px "JetBrains Mono", monospace';
  ctx.fillText(entry.year, w / 2, 168);

  drawArtworkMotif(ctx, entry, 28, 250, w - 56, 280, seed + 5);
  ctx.strokeStyle = 'rgba(245,240,230,0.45)';
  ctx.lineWidth = 3;
  ctx.strokeRect(28, 250, w - 56, 280);

  ctx.save();
  ctx.translate(w / 2, 1080);
  ctx.rotate(Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.fillStyle = text;
  const tUpper = entry.title.toUpperCase();
  const spineSize = tUpper.length > 18 ? 64 : tUpper.length > 13 ? 78 : 92;
  ctx.font = `700 ${spineSize}px "Cormorant Garamond", Georgia, serif`;
  ctx.fillText(tUpper, 0, 26);

  ctx.fillStyle = accent;
  ctx.font = '600 24px Inter, Arial, sans-serif';
  ctx.fillText(entry.subtitle.split('/')[0].trim().toUpperCase(), 0, -56);
  ctx.restore();

  ctx.fillStyle = secondary;
  ctx.fillRect(0, 1600, w, 280);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 1600, w, 6);

  ctx.fillStyle = text;
  ctx.textAlign = 'center';
  ctx.font = '800 44px Inter, Arial, sans-serif';
  ctx.fillText('VHS', w / 2, 1678);

  ctx.fillStyle = 'rgba(245,240,230,0.74)';
  ctx.font = '600 20px "JetBrains Mono", monospace';
  ctx.fillText('HI-FI', w / 2, 1718);

  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(w / 2, 1794, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0d0d0d';
  ctx.font = '800 26px Inter, Arial, sans-serif';
  ctx.fillText(entry.rating || 'NR', w / 2, 1804);

  applyRealisticSlipcaseWear(ctx, w, h, 'spine', seed, wear);
  return canvas;
}

export function generateTopFlapCanvas(entry: VhsEntry, wear = 0.72): HTMLCanvasElement {
  const w = 1040;
  const h = 250;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const seed = hashString(entry.id + '-flap');

  ctx.fillStyle = entry.palette.primary;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = entry.palette.text;
  ctx.textAlign = 'left';
  ctx.globalAlpha = 0.78;
  ctx.font = '600 62px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(entry.title, 48, 152);
  ctx.globalAlpha = 0.65;
  ctx.textAlign = 'right';
  ctx.font = '700 32px "JetBrains Mono", monospace';
  ctx.fillText(entry.catalogNumber || entry.year, w - 48, 146);
  ctx.globalAlpha = 1;

  applyRealisticSlipcaseWear(ctx, w, h, 'flap', seed, Math.min(1, wear * 1.15));
  return canvas;
}

/**
 * Generates circular printed CD face artwork with crisp silver outer ring,
 * curved perimeter copyright micro-type, bold upper title + artist, and transparent center clamping zone.
 */
function generateCdDiscLabelCanvas(entry: VhsEntry): HTMLCanvasElement {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;
  const outerR = size * 0.488;
  const artR = size * 0.464;
  const holeR = size * 0.168;
  const seed = hashString(entry.id + '-cd-face');
  const { accent, text } = entry.palette;
  const artistName = (entry.artist || entry.director || 'ARTIST').toUpperCase();
  const labelName = (entry.label || entry.studio || 'DISC ARCHIVE').toUpperCase();

  ctx.clearRect(0, 0, size, size);

  // Outer brushed metallic polycarbonate disc edge
  const rimGrad = ctx.createRadialGradient(cx, cy, artR - 6, cx, cy, outerR);
  rimGrad.addColorStop(0, '#c8cfd6');
  rimGrad.addColorStop(0.5, '#dde3e8');
  rimGrad.addColorStop(1, '#79818a');
  ctx.fillStyle = rimGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
  ctx.arc(cx, cy, holeR, 0, Math.PI * 2, true);
  ctx.fill();

  // Clip inner printed silkscreen ring
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, artR, 0, Math.PI * 2);
  ctx.arc(cx, cy, holeR, 0, Math.PI * 2, true);
  ctx.clip();

  drawArtworkMotif(ctx, entry, 0, 0, size, size, seed);

  // Subtle top darkening band so title & artist typography read clearly like Kid B disc
  const topShade = ctx.createLinearGradient(0, 50, 0, size * 0.56);
  topShade.addColorStop(0, 'rgba(6, 10, 12, 0.72)');
  topShade.addColorStop(1, 'rgba(6, 10, 12, 0)');
  ctx.fillStyle = topShade;
  ctx.fillRect(0, 0, size, size * 0.6);

  // Bold upper-center title + artist
  const upperTitle = entry.title.toUpperCase();
  const tSize = upperTitle.length > 15 ? 48 : upperTitle.length > 10 ? 60 : 72;
  ctx.textAlign = 'center';
  ctx.fillStyle = text;
  ctx.font = `800 ${tSize}px Inter, Arial, sans-serif`;
  ctx.fillText(upperTitle, cx, 214);

  ctx.fillStyle = accent;
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillText(artistName, cx, 252);

  // Lower micro badge
  ctx.fillStyle = 'rgba(245,245,245,0.78)';
  ctx.font = '600 16px "JetBrains Mono", monospace';
  ctx.fillText(`${entry.catalogNumber || entry.year}  ·  ${labelName}`, cx, size - 110);

  // Subtle inner metallic stacking mirror ring around hub opening
  ctx.strokeStyle = 'rgba(220, 228, 236, 0.75)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx, cy, holeR + 12, 0, Math.PI * 2);
  ctx.stroke();

  // Outer perimeter curved copyright & format micro-text along silver rim
  const rimText = `COMPACT DISC DIGITAL AUDIO  ·  ${entry.year} ${labelName}  ·  ${entry.catalogNumber || 'ARC-001'}  ·  ALL RIGHTS OF THE PRODUCER RESERVED  ·  `;
  ctx.save();
  ctx.fillStyle = '#15181c';
  ctx.font = '600 13px "JetBrains Mono", monospace';
  const charCount = rimText.length;
  const startAng = -Math.PI * 0.85;
  const span = Math.PI * 1.7;
  for (let i = 0; i < charCount; i++) {
    const a = startAng + (i / charCount) * span;
    ctx.save();
    ctx.translate(cx + Math.cos(a) * (outerR - 14), cy + Math.sin(a) * (outerR - 14));
    ctx.rotate(a + Math.PI / 2);
    ctx.fillText(rimText[i], 0, 0);
    ctx.restore();
  }
  ctx.restore();

  ctx.restore();
  return canvas;
}

export function generateCassetteLabelCanvas(entry: VhsEntry): HTMLCanvasElement {
  if (entry.mediaType === 'cd') {
    return generateCdDiscLabelCanvas(entry);
  }
  const w = 1024;
  const h = 384;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const seed = hashString(entry.id + '-cassette-label');
  const { primary, accent } = entry.palette;

  ctx.fillStyle = '#e7e0d2';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, w, 68);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 68, w, 14);

  ctx.fillStyle = '#f5f0e6';
  ctx.font = '700 32px Inter, Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(entry.studio || 'VHS ARCHIVE', 38, 46);
  ctx.textAlign = 'right';
  ctx.font = '600 24px "JetBrains Mono", monospace';
  ctx.fillText(entry.catalogNumber || 'VHA-001', w - 38, 45);

  ctx.strokeStyle = 'rgba(20,20,20,0.18)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(38, 206);
  ctx.lineTo(w - 38, 206);
  ctx.moveTo(38, 286);
  ctx.lineTo(w - 38, 286);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#181818';
  ctx.font = '700 62px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(entry.title, 38, 184);

  ctx.fillStyle = accent;
  ctx.font = '600 26px Inter, Arial, sans-serif';
  ctx.fillText(entry.subtitle.toUpperCase(), 38, 258);

  ctx.fillStyle = '#333333';
  ctx.font = '600 22px "JetBrains Mono", monospace';
  ctx.fillText(
    `${entry.format || 'SP / NTSC'}   •   ${entry.runtime || '120 MIN'}   •   ${entry.year}`,
    38,
    342
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = '#181818';
  ctx.font = '800 38px Inter, Arial, sans-serif';
  ctx.fillText('VHS', w - 38, 344);

  applyRealisticSlipcaseWear(ctx, w, h, 'cassette', seed, 0.34);
  return canvas;
}

export function generateCassetteSpineCanvas(entry: VhsEntry): HTMLCanvasElement {
  const w = 1024;
  const h = 160;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const seed = hashString(entry.id + '-cassette-spine');

  ctx.fillStyle = '#e7e0d2';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = entry.palette.accent;
  ctx.fillRect(0, 0, 34, h);
  ctx.fillStyle = entry.palette.primary;
  ctx.fillRect(34, 0, 14, h);

  ctx.fillStyle = '#151515';
  ctx.textAlign = 'left';
  ctx.font = '700 58px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(entry.title.toUpperCase(), 76, 98);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#4a4a4a';
  ctx.font = '600 26px "JetBrains Mono", monospace';
  ctx.fillText(`${entry.year}  •  ${entry.catalogNumber || 'VHS'}`, w - 38, 92);

  if (entry.mediaType !== 'cd') {
    applyRealisticSlipcaseWear(ctx, w, h, 'cassette', seed, 0.28);
  }
  return canvas;
}

export function generateRoughnessCanvas(kind: 'cardboard' | 'plastic'): HTMLCanvasElement {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = makeRng(kind === 'cardboard' ? 9921 : 4412);

  const img = ctx.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = rand();
    // Cardboard has glossy-satin inked stock + rougher fiber variations
    const v =
      kind === 'cardboard'
        ? Math.floor(172 + n * 76) // 0.67 - 0.97
        : Math.floor(34 + n * 48); // 0.13 - 0.32
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);

  if (kind === 'cardboard') {
    // High-roughness exposed fiber perimeter matching worn edges
    ctx.strokeStyle = 'rgba(248,248,248,0.85)';
    ctx.lineWidth = 14;
    ctx.strokeRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1.5;
    for (let x = 0; x < size; x += 6) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + (rand() - 0.5) * 4, size);
      ctx.stroke();
    }
    // Slight rub scuffs with matte contrast
    for (let i = 0; i < 20; i++) {
      ctx.strokeStyle = `rgba(240,240,240,${0.12 + rand() * 0.25})`;
      ctx.lineWidth = 1 + rand() * 2.5;
      const sx = rand() * size;
      const sy = rand() * size;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + (rand() - 0.5) * 70, sy + (rand() - 0.5) * 40);
      ctx.stroke();
    }
  } else {
    // Fine aged ABS/clamshell hairline scuffs
    for (let i = 0; i < 26; i++) {
      ctx.strokeStyle = `rgba(155,155,155,${0.18 + rand() * 0.25})`;
      ctx.lineWidth = 0.8 + rand() * 1.1;
      const x = rand() * size;
      const y = rand() * size;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rand() - 0.5) * 75, y + (rand() - 0.5) * 32);
      ctx.stroke();
    }
  }
  return canvas;
}

export function generateBumpCanvas(kind: 'cardboard' | 'plastic'): HTMLCanvasElement {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = makeRng(kind === 'cardboard' ? 6611 : 3199);

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  if (kind === 'cardboard') {
    for (let x = 0; x < size; x += 3) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
      ctx.fillRect(x, 0, 1, size);
    }
    // Pressed fold crease grooves along edges
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, size - 8, size - 8);
  } else {
    for (let i = 0; i < 18; i++) {
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 0.7;
      const x = rand() * size;
      const y = rand() * size;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rand() - 0.5) * 60, y + (rand() - 0.5) * 24);
      ctx.stroke();
    }
  }
  return canvas;
}

/**
 * Generates crisp widescreen 16:9 archival still frames for the Focus Mode logo album
 * whenever an entry doesn't yet have custom uploaded album photos.
 */
export function generateAlbumStillDataUrl(entry: VhsEntry, frameIndex: number): string {
  const w = 640;
  const h = 360;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const seed = hashString(`${entry.id}-album-${frameIndex}`);

  drawArtworkMotif(ctx, entry, 0, 0, w, h, seed + frameIndex * 37);

  // Subtle theatrical letterbox vignette & archival frame stamp
  const vig = ctx.createRadialGradient(w / 2, h / 2, w * 0.16, w / 2, h / 2, w * 0.65);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.58)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = 'rgba(0,0,0,0.72)';
  ctx.fillRect(0, 0, w, 26);
  ctx.fillRect(0, h - 26, w, 26);

  ctx.fillStyle = 'rgba(245,240,230,0.55)';
  ctx.font = '500 10px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(
    `STILL 0${frameIndex + 1}  /  ${entry.catalogNumber || entry.year}`,
    16,
    h - 9
  );
  ctx.textAlign = 'right';
  ctx.fillText((entry.format || 'SP / NTSC').slice(0, 22), w - 16, h - 9);

  return canvas.toDataURL('image/jpeg', 0.85);
}
