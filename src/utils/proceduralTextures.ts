import type { VhsEntry } from '../types/vhs';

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

function addPaperGrainAndWear(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  seed: number,
  wear = 0.45
): void {
  const rand = makeRng(seed);

  // Fine film / cardboard speckle grain
  ctx.save();
  const specks = Math.floor((w * h) / 420);
  for (let i = 0; i < specks; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const a = rand() * 0.055 * (0.4 + wear);
    ctx.fillStyle = rand() > 0.5 ? `rgba(255,250,240,${a})` : `rgba(0,0,0,${a * 1.4})`;
    ctx.fillRect(x, y, 1 + rand() * 1.8, 1 + rand() * 1.4);
  }

  if (wear > 0.05) {
    // Scuffed outer cardboard edges
    const edgeThickness = Math.max(4, Math.min(w, h) * 0.025);
    const scuffs = Math.floor((w + h) * 0.22 * wear);
    for (let i = 0; i < scuffs; i++) {
      const side = Math.floor(rand() * 4);
      let x = 0;
      let y = 0;
      let rw = 0;
      let rh = 0;
      if (side === 0) {
        x = rand() * w;
        y = rand() * edgeThickness * 0.85;
        rw = 2 + rand() * 16;
        rh = 1 + rand() * 4;
      } else if (side === 1) {
        x = rand() * w;
        y = h - rand() * edgeThickness * 0.95;
        rw = 2 + rand() * 18;
        rh = 1 + rand() * 5;
      } else if (side === 2) {
        x = rand() * edgeThickness * 0.8;
        y = rand() * h;
        rw = 1 + rand() * 4;
        rh = 2 + rand() * 20;
      } else {
        x = w - rand() * edgeThickness * 0.8;
        y = rand() * h;
        rw = 1 + rand() * 4;
        rh = 2 + rand() * 20;
      }
      const alpha = (0.08 + rand() * 0.28) * wear;
      ctx.fillStyle = `rgba(232, 224, 206, ${alpha})`;
      ctx.fillRect(x, y, rw, rh);
    }

    // Diagonal crease / shelf rub streaks
    const creases = Math.floor(14 * wear);
    for (let i = 0; i < creases; i++) {
      const x1 = rand() * w;
      const y1 = rand() * h;
      const len = 30 + rand() * 140;
      const ang = (rand() - 0.5) * 0.7;
      ctx.strokeStyle = `rgba(240,234,220,${0.03 + rand() * 0.06 * wear})`;
      ctx.lineWidth = 0.7 + rand() * 1.1;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1 + Math.cos(ang) * len, y1 + Math.sin(ang) * len);
      ctx.stroke();
    }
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

  // Base moody backdrop gradient
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, secondary);
  grad.addColorStop(0.52, primary);
  grad.addColorStop(1, '#0c0c0d');
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);

  const variant = seed % 6;
  const cx = x + w * 0.5;
  const cy = y + h * 0.5;

  if (variant === 0 || entry.id.includes('throne')) {
    // Misty fortress silhouettes & radial ink fog
    const fog = ctx.createRadialGradient(cx, cy * 0.9, w * 0.06, cx, cy, w * 0.8);
    fog.addColorStop(0, 'rgba(245,235,215,0.34)');
    fog.addColorStop(0.45, 'rgba(180,55,40,0.22)');
    fog.addColorStop(1, 'rgba(10,10,10,0.9)');
    ctx.fillStyle = fog;
    ctx.fillRect(x, y, w, h);

    // Horizontal fog bands
    for (let i = 0; i < 8; i++) {
      const fy = y + h * (0.2 + i * 0.09);
      ctx.fillStyle = `rgba(245,238,224,${0.05 + rand() * 0.09})`;
      ctx.fillRect(x, fy, w, 12 + rand() * 34);
    }

    // Samurai spears / forest lines
    ctx.strokeStyle = 'rgba(15,12,10,0.85)';
    for (let i = 0; i < 24; i++) {
      const sx = x + rand() * w;
      ctx.lineWidth = 1.5 + rand() * 3.5;
      ctx.beginPath();
      ctx.moveTo(sx, y + h);
      ctx.lineTo(sx + (rand() - 0.5) * 90, y + h * (0.12 + rand() * 0.35));
      ctx.stroke();
    }

    // Bold crimson sun disk
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.82;
    ctx.beginPath();
    ctx.arc(cx, y + h * 0.42, w * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Dramatic silhouette ridge
    ctx.fillStyle = '#0e0d0c';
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
    // Celestial orbital rings + glowing oceanic sphere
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

    // Swirl rings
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
    // Starfield
    ctx.fillStyle = 'rgba(255,248,235,0.65)';
    for (let i = 0; i < 55; i++) {
      ctx.fillRect(x + rand() * w, y + rand() * h, 1 + rand() * 2, 1 + rand() * 2);
    }
  } else if (variant === 2 || entry.id.includes('high-and-low')) {
    // Split geometric noir composition (High hilltop vs Low city lights)
    ctx.fillStyle = '#0e192f';
    ctx.fillRect(x, y, w, h * 0.48);
    ctx.fillStyle = '#254079';
    ctx.fillRect(x, y + h * 0.48, w, h * 0.52);

    // Sharp vermilion horizon line
    ctx.fillStyle = accent;
    ctx.fillRect(x, y + h * 0.47, w, 8);

    // Vertical architectural window blinds
    ctx.fillStyle = 'rgba(240,237,230,0.09)';
    for (let i = 0; i < 16; i++) {
      ctx.fillRect(x + (i * w) / 16, y, w / 36, h * 0.47);
    }

    // Distant train / city light bokeh below
    for (let i = 0; i < 28; i++) {
      const lx = x + rand() * w;
      const ly = y + h * (0.56 + rand() * 0.36);
      const r = 3 + rand() * 14;
      const g = ctx.createRadialGradient(lx, ly, 0, lx, ly, r);
      g.addColorStop(0, i % 4 === 0 ? 'rgba(235,90,72,0.7)' : 'rgba(245,235,210,0.55)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(lx, ly, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp rectangular framed eye / bridge cutout
    ctx.strokeStyle = 'rgba(242,238,230,0.6)';
    ctx.lineWidth = 3;
    ctx.strokeRect(x + w * 0.14, y + h * 0.18, w * 0.72, h * 0.2);
  } else if (variant === 3 || entry.id.includes('blade')) {
    // Rain-streaked dystopian skyline + glowing monolith
    const sky = ctx.createLinearGradient(x, y, x, y + h);
    sky.addColorStop(0, '#090b10');
    sky.addColorStop(0.45, '#1d1c2e');
    sky.addColorStop(0.75, '#6b2528');
    sky.addColorStop(1, '#090a0d');
    ctx.fillStyle = sky;
    ctx.fillRect(x, y, w, h);

    // Searchlight cones
    ctx.save();
    ctx.fillStyle = 'rgba(245,220,165,0.12)';
    ctx.beginPath();
    ctx.moveTo(x + w * 0.22, y + h);
    ctx.lineTo(x + w * 0.52, y);
    ctx.lineTo(x + w * 0.72, y);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Monolith pyramid silhouette
    ctx.fillStyle = '#090a0f';
    ctx.beginPath();
    ctx.moveTo(x + w * 0.1, y + h);
    ctx.lineTo(x + w * 0.36, y + h * 0.28);
    ctx.lineTo(x + w * 0.64, y + h * 0.28);
    ctx.lineTo(x + w * 0.9, y + h);
    ctx.closePath();
    ctx.fill();

    // Glowing grid windows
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

    // Diagonal rain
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
    // Rich velvet corridor framing warm lantern glow
    const glow = ctx.createRadialGradient(cx, y + h * 0.48, w * 0.02, cx, y + h * 0.5, w * 0.55);
    glow.addColorStop(0, '#f3ca7c');
    glow.addColorStop(0.28, '#9b2d30');
    glow.addColorStop(0.68, '#2b1215');
    glow.addColorStop(1, '#101b17');
    ctx.fillStyle = glow;
    ctx.fillRect(x, y, w, h);

    // Repeating corridor arches / shutters
    ctx.strokeStyle = 'rgba(214,164,86,0.34)';
    for (let i = 0; i < 5; i++) {
      const pad = w * (0.08 + i * 0.065);
      const padY = h * (0.06 + i * 0.055);
      ctx.lineWidth = 2;
      ctx.strokeRect(x + pad, y + padY, w - pad * 2, h - padY * 2);
    }

    // Soft smoked vignette circles
    ctx.fillStyle = 'rgba(244,237,225,0.08)';
    for (let i = 0; i < 9; i++) {
      ctx.beginPath();
      ctx.arc(cx + (rand() - 0.5) * w * 0.4, y + h * (0.2 + rand() * 0.5), 25 + rand() * 65, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // High-contrast samurai calligraphy banner motif
    ctx.fillStyle = '#0f0f10';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(cx, y + h * 0.42, w * 0.34, 0, Math.PI * 2);
    ctx.fill();

    // Sweeping sumi ink brushstroke
    ctx.strokeStyle = text;
    ctx.lineWidth = 14;
    ctx.globalAlpha = 0.25;
    ctx.beginPath();
    ctx.moveTo(x - 10, y + h * 0.66);
    ctx.quadraticCurveTo(cx, y + h * 0.22, x + w + 10, y + h * 0.52);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Gold sashimono banner shapes
    ctx.fillStyle = 'rgba(244,239,230,0.92)';
    for (let i = 0; i < 4; i++) {
      const bx = x + w * (0.18 + i * 0.18);
      ctx.fillRect(bx, y + h * 0.38, 12, h * 0.44);
    }
  }

  // Subtle horizontal scanline texture over artwork frame
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  for (let sy = y; sy < y + h; sy += 4) {
    ctx.fillRect(x, sy, w, 1);
  }

  ctx.restore();
}

export function generateFrontCoverCanvas(entry: VhsEntry, wear = 0.45): HTMLCanvasElement {
  const w = 1040;
  const h = 1880;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const seed = hashString(entry.id + '-front');
  const { primary, secondary, accent, text } = entry.palette;

  // Base cover stock
  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, w, h);

  // Subtle top editorial block
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(0, 0, w, 340);

  // Top studio & catalog bar
  ctx.fillStyle = text;
  ctx.globalAlpha = 0.88;
  ctx.font = '600 28px Inter, Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText((entry.studio || 'ARCHIVE VIDEO').toUpperCase(), 64, 78);

  ctx.textAlign = 'right';
  ctx.font = '500 24px "JetBrains Mono", monospace';
  ctx.fillText(entry.catalogNumber || `VHA-${entry.year}`, w - 64, 78);
  ctx.globalAlpha = 1;

  // Hairline rule
  ctx.fillStyle = 'rgba(245,240,230,0.42)';
  ctx.fillRect(64, 102, w - 128, 2);

  // Director super-header
  ctx.textAlign = 'center';
  ctx.fillStyle = text;
  ctx.globalAlpha = 0.9;
  ctx.font = '500 30px "Cormorant Garamond", Georgia, serif';
  ctx.fillText((entry.director || 'DIRECTED EDITION').toUpperCase(), w / 2, 162);
  ctx.globalAlpha = 1;

  // Display subtitle / accent block
  const upperTitle = entry.title.toUpperCase();
  const titleFontSize = upperTitle.length > 16 ? 78 : upperTitle.length > 11 ? 94 : 112;
  ctx.font = `700 ${titleFontSize}px "Cormorant Garamond", Georgia, serif`;
  ctx.fillStyle = text;
  ctx.textAlign = 'center';
  const titleLines = wrapText(ctx, upperTitle, w - 140, 2);
  titleLines.forEach((ln, idx) => {
    ctx.fillText(ln, w / 2, 260 + idx * (titleFontSize * 0.94));
  });

  // Main inset artwork plate
  const artY = titleLines.length > 1 ? 430 : 350;
  const artH = 980;
  drawArtworkMotif(ctx, entry, 62, artY, w - 124, artH, seed);

  // Thin crisp frame around artwork plate
  ctx.strokeStyle = 'rgba(245,240,230,0.5)';
  ctx.lineWidth = 3;
  ctx.strokeRect(62, artY, w - 124, artH);

  // Circular vintage edition sticker (like reference orange/gold seal)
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
  ctx.fillStyle = '#121212';
  ctx.font = '700 22px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('HI-FI', 0, -8);
  ctx.font = '600 18px Inter, Arial, sans-serif';
  ctx.fillText('STEREO', 0, 14);
  ctx.font = '500 16px "JetBrains Mono", monospace';
  ctx.fillText(entry.year, 0, 36);
  ctx.restore();

  // Bottom dark matte band
  const bottomY = artY + artH + 28;
  ctx.fillStyle = secondary;
  ctx.fillRect(0, bottomY, w, h - bottomY);
  ctx.fillStyle = accent;
  ctx.fillRect(0, bottomY, w, 6);

  // Subtitle / Original language title
  ctx.fillStyle = accent;
  ctx.textAlign = 'center';
  ctx.font = '600 32px Inter, Arial, sans-serif';
  ctx.fillText(entry.subtitle.toUpperCase(), w / 2, bottomY + 86);

  // Huge bottom title repeat for classic collector look
  ctx.fillStyle = text;
  ctx.font = `600 ${titleLines.length > 1 ? 66 : 82}px "Cormorant Garamond", Georgia, serif`;
  ctx.fillText(entry.title, w / 2, bottomY + 188);

  // Bottom VHS technical badges
  const badgeY = h - 122;
  ctx.strokeStyle = 'rgba(245,240,230,0.6)';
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

  // Rating box
  ctx.fillStyle = text;
  ctx.fillRect(w - 150, badgeY, 86, 64);
  ctx.fillStyle = '#121212';
  ctx.textAlign = 'center';
  ctx.font = '800 30px Inter, Arial, sans-serif';
  ctx.fillText(entry.rating || 'NR', w - 107, badgeY + 43);

  addPaperGrainAndWear(ctx, w, h, seed, wear);
  return canvas;
}

export function generateBackCoverCanvas(entry: VhsEntry, wear = 0.45): HTMLCanvasElement {
  const w = 1040;
  const h = 1880;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const seed = hashString(entry.id + '-back');
  const { primary, secondary, accent, text } = entry.palette;

  ctx.fillStyle = secondary;
  ctx.fillRect(0, 0, w, h);

  // Top accent strip
  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, w, 250);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 250, w, 8);

  // Header text
  ctx.fillStyle = text;
  ctx.textAlign = 'left';
  ctx.font = '700 54px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(entry.title.toUpperCase(), 68, 122);

  ctx.fillStyle = 'rgba(245,240,230,0.8)';
  ctx.font = '500 24px Inter, Arial, sans-serif';
  ctx.fillText(entry.subtitle.toUpperCase(), 68, 174);

  ctx.textAlign = 'right';
  ctx.font = '600 26px "JetBrains Mono", monospace';
  ctx.fillText(entry.year, w - 68, 120);
  ctx.font = '500 20px "JetBrains Mono", monospace';
  ctx.fillText(entry.catalogNumber || 'VHA-001', w - 68, 172);

  // Two film-still mini-cards
  const stillW = 434;
  const stillH = 290;
  drawArtworkMotif(ctx, entry, 68, 326, stillW, stillH, seed + 17);
  drawArtworkMotif(ctx, entry, 538, 326, stillW, stillH, seed + 43);
  ctx.strokeStyle = 'rgba(245,240,230,0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(68, 326, stillW, stillH);
  ctx.strokeRect(538, 326, stillW, stillH);

  // Small caption under stills
  ctx.fillStyle = 'rgba(245,240,230,0.6)';
  ctx.textAlign = 'left';
  ctx.font = '500 18px "JetBrains Mono", monospace';
  ctx.fillText('FRAME ARCHIVE 01 / MASTER TRANSFER', 68, 648);
  ctx.textAlign = 'right';
  ctx.fillText('FRAME ARCHIVE 02 / HI-FI TRACK', 972, 648);

  // Synopsis headline
  ctx.textAlign = 'left';
  ctx.fillStyle = accent;
  ctx.font = '700 26px Inter, Arial, sans-serif';
  ctx.fillText('SYNOPSIS', 68, 740);

  // Synopsis body text (ultra crisp for zoom reading!)
  ctx.fillStyle = text;
  ctx.font = '400 32px "Cormorant Garamond", Georgia, serif';
  const lines = wrapText(ctx, entry.description || 'Archival magnetic tape edition.', w - 136, 12);
  lines.forEach((ln, idx) => {
    ctx.fillText(ln, 68, 804 + idx * 46);
  });

  // Specifications divider box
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

  // Authentic barcode block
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

  // VHS logo + warning block right of barcode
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

  addPaperGrainAndWear(ctx, w, h, seed, wear);
  return canvas;
}

export function generateSpineCanvas(entry: VhsEntry, wear = 0.45): HTMLCanvasElement {
  const w = 260;
  const h = 1880;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const seed = hashString(entry.id + '-spine');
  const { primary, secondary, accent, text } = entry.palette;

  // Base spine stock
  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, w, h);

  // Subtle side shading for printed crease depth
  const shade = ctx.createLinearGradient(0, 0, w, 0);
  shade.addColorStop(0, 'rgba(0,0,0,0.28)');
  shade.addColorStop(0.14, 'rgba(255,255,255,0.06)');
  shade.addColorStop(0.86, 'rgba(255,255,255,0.03)');
  shade.addColorStop(1, 'rgba(0,0,0,0.34)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, w, h);

  // Top studio mark block
  ctx.fillStyle = secondary;
  ctx.fillRect(0, 0, w, 210);
  ctx.fillStyle = text;
  ctx.textAlign = 'center';
  ctx.font = '700 28px Inter, Arial, sans-serif';
  const studioShort = (entry.studio || 'VHS').split(' ')[0].toUpperCase();
  ctx.fillText(studioShort.slice(0, 8), w / 2, 92);
  ctx.fillStyle = accent;
  ctx.fillRect(36, 120, w - 72, 6);
  ctx.fillStyle = 'rgba(245,240,230,0.75)';
  ctx.font = '600 24px "JetBrains Mono", monospace';
  ctx.fillText(entry.year, w / 2, 168);

  // Miniature artwork window strip near top (echoes reference image!)
  drawArtworkMotif(ctx, entry, 28, 250, w - 56, 280, seed + 5);
  ctx.strokeStyle = 'rgba(245,240,230,0.45)';
  ctx.lineWidth = 3;
  ctx.strokeRect(28, 250, w - 56, 280);

  // Vertical title (rotated 90° CW for authentic left-facing shelf reading)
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

  // Bottom Hi-Fi VHS / catalog block
  ctx.fillStyle = secondary;
  ctx.fillRect(0, 1600, w, 280);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 1600, w, 6);

  ctx.fillStyle = text;
  ctx.textAlign = 'center';
  ctx.font = '800 44px Inter, Arial, sans-serif';
  ctx.fillText('VHS', w / 2, 1678);

  ctx.fillStyle = 'rgba(245,240,230,0.72)';
  ctx.font = '600 20px "JetBrains Mono", monospace';
  ctx.fillText('HI-FI', w / 2, 1718);

  // Round rating badge at bottom
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(w / 2, 1794, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#121212';
  ctx.font = '800 26px Inter, Arial, sans-serif';
  ctx.fillText(entry.rating || 'NR', w / 2, 1804);

  addPaperGrainAndWear(ctx, w, h, seed, wear);
  return canvas;
}

export function generateCassetteLabelCanvas(entry: VhsEntry): HTMLCanvasElement {
  const w = 1024;
  const h = 384;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const seed = hashString(entry.id + '-cassette-label');
  const { primary, accent } = entry.palette;

  // Classic warm off-white adhesive paper label
  ctx.fillStyle = '#ece6d9';
  ctx.fillRect(0, 0, w, h);

  // Left color stripe band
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

  // Ruled writing lines & printed title
  ctx.strokeStyle = 'rgba(20,20,20,0.16)';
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

  // Small warning triangle/notice right
  ctx.textAlign = 'right';
  ctx.fillStyle = '#181818';
  ctx.font = '800 38px Inter, Arial, sans-serif';
  ctx.fillText('VHS', w - 38, 344);

  addPaperGrainAndWear(ctx, w, h, seed, 0.28);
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

  ctx.fillStyle = '#ece6d9';
  ctx.fillRect(0, 0, w, h);

  // Accent bar left
  ctx.fillStyle = entry.palette.accent;
  ctx.fillRect(0, 0, 34, h);
  ctx.fillStyle = entry.palette.primary;
  ctx.fillRect(34, 0, 14, h);

  // Printed tape title on top edge label
  ctx.fillStyle = '#151515';
  ctx.textAlign = 'left';
  ctx.font = '700 58px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(entry.title.toUpperCase(), 76, 98);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#4a4a4a';
  ctx.font = '600 26px "JetBrains Mono", monospace';
  ctx.fillText(`${entry.year}  •  ${entry.catalogNumber || 'VHS'}`, w - 38, 92);

  addPaperGrainAndWear(ctx, w, h, seed, 0.22);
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
    // Higher pixel value = rougher surface
    const v =
      kind === 'cardboard'
        ? Math.floor(190 + n * 58) // Matte worn paper (0.75 - 0.97)
        : Math.floor(42 + n * 48); // Glossy micro-scuffed clamshell (0.16 - 0.35)
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);

  if (kind === 'cardboard') {
    // Faint vertical cardboard fiber lines
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    for (let x = 0; x < size; x += 6) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + (rand() - 0.5) * 4, size);
      ctx.stroke();
    }
  } else {
    // Very faint hairline plastic scuffs
    ctx.strokeStyle = 'rgba(130,130,130,0.22)';
    for (let i = 0; i < 18; i++) {
      const x = rand() * size;
      const y = rand() * size;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rand() - 0.5) * 60, y + (rand() - 0.5) * 30);
      ctx.stroke();
    }
  }
  return canvas;
}
