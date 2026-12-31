import * as THREE from 'three';

export interface PbrMapSet {
  map?: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
}

const pbrCache = new Map<string, PbrMapSet>();

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Tileable smooth value noise (bilinearly interpolated) — eliminates high-frequency specular "snow" aliasing!
 */
function makeTileableNoise(gridSize: number, seed: number): (u: number, v: number) => number {
  const rng = mulberry32(seed);
  const grid = new Float32Array(gridSize * gridSize);
  for (let i = 0; i < grid.length; i++) grid[i] = rng();

  const sample = (gx: number, gy: number) => {
    const x = ((gx % gridSize) + gridSize) % gridSize;
    const y = ((gy % gridSize) + gridSize) % gridSize;
    return grid[y * gridSize + x];
  };

  return (u: number, v: number) => {
    const x = u * gridSize;
    const y = v * gridSize;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    // Smoothstep interpolation
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const n00 = sample(x0, y0);
    const n10 = sample(x0 + 1, y0);
    const n01 = sample(x0, y0 + 1);
    const n11 = sample(x0 + 1, y0 + 1);
    const nx0 = n00 + (n10 - n00) * sx;
    const nx1 = n01 + (n11 - n01) * sx;
    return nx0 + (nx1 - nx0) * sy;
  };
}

/**
 * Lightweight zero-dependency Sobel height-to-tangent-space normal map builder.
 */
function buildNormalFromHeight(
  heightData: Float32Array,
  size: number,
  strength: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const out = img.data;

  const at = (x: number, y: number): number => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return heightData[wy * size + wx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = at(x - 1, y - 1);
      const t = at(x, y - 1);
      const tr = at(x + 1, y - 1);
      const l = at(x - 1, y);
      const r = at(x + 1, y);
      const bl = at(x - 1, y + 1);
      const b = at(x, y + 1);
      const br = at(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * size + x) * 4;
      out[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  return tex;
}

function buildGrayscaleCanvasTex(data: Float32Array, size: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const out = img.data;

  for (let i = 0; i < size * size; i++) {
    const v = Math.max(0, Math.min(255, Math.round(data[i] * 255)));
    const idx = i * 4;
    out[idx] = v;
    out[idx + 1] = v;
    out[idx + 2] = v;
    out[idx + 3] = 255;
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  return tex;
}

function configureRepeat(
  tex: THREE.CanvasTexture,
  rx: number,
  ry: number,
  anisotropy: number,
  isColor = false
): THREE.CanvasTexture {
  const cloned = rx === 1 && ry === 1 ? tex : tex.clone();
  cloned.wrapS = THREE.RepeatWrapping;
  cloned.wrapT = THREE.RepeatWrapping;
  cloned.repeat.set(rx, ry);
  cloned.anisotropy = anisotropy;
  if (isColor) {
    cloned.colorSpace = THREE.SRGBColorSpace;
  }
  cloned.needsUpdate = true;
  return cloned;
}

/**
 * Smooth silky dark oiled walnut wood grain PBR textures (zero pixel snow!).
 */
export function getWalnutPbr(
  repeatX = 1,
  repeatY = 1,
  anisotropy = 8
): PbrMapSet & { map: THREE.CanvasTexture } {
  const baseKey = 'walnut-base-v2';
  let base = pbrCache.get(baseKey);
  if (!base) {
    const size = 512;
    const nLow = makeTileableNoise(8, 4219);
    const nMid = makeTileableNoise(24, 5113);
    const nFine = makeTileableNoise(64, 6221);

    const colorCanvas = document.createElement('canvas');
    colorCanvas.width = size;
    colorCanvas.height = size;
    const ctx = colorCanvas.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    const cData = img.data;

    const rough = new Float32Array(size * size);
    const height = new Float32Array(size * size);

    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        // Stretched smooth flowing wood cathedral grain along horizontal X plank
        const warp = (nLow(u, v) - 0.5) * 0.22 + (nMid(u * 0.5, v) - 0.5) * 0.06;
        const ring = Math.sin((v * 14 + warp * 9) * Math.PI * 2) * 0.5 + 0.5;
        const softFiber = nFine(u * 0.25, v * 2.2);
        const plankTone = 0.88 + 0.16 * nLow(u, v * 0.35);

        const g = Math.max(0, Math.min(1, ring * 0.58 + softFiber * 0.42));
        const idx = y * size + x;
        height[idx] = g * 0.5 + 0.25;
        // Warm satin oiled walnut without harsh white specular sparkles
        rough[idx] = Math.max(0.58, Math.min(0.88, 0.78 - ring * 0.16));

        // Rich warm dark espresso walnut palette (#2a180f -> #6e4228)
        const r = (42 + g * 68) * plankTone;
        const gr = (24 + g * 42) * plankTone;
        const b = (14 + g * 24) * plankTone;

        const ci = idx * 4;
        cData[ci] = Math.max(0, Math.min(255, Math.round(r)));
        cData[ci + 1] = Math.max(0, Math.min(255, Math.round(gr)));
        cData[ci + 2] = Math.max(0, Math.min(255, Math.round(b)));
        cData[ci + 3] = 255;
      }
    }

    ctx.putImageData(img, 0, 0);
    const map = new THREE.CanvasTexture(colorCanvas);
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.colorSpace = THREE.SRGBColorSpace;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.magFilter = THREE.LinearFilter;
    map.generateMipmaps = true;

    base = {
      map,
      roughnessMap: buildGrayscaleCanvasTex(rough, size),
      normalMap: buildNormalFromHeight(height, size, 0.45),
    };
    pbrCache.set(baseKey, base);
  }

  return {
    map: configureRepeat(base.map!, repeatX, repeatY, anisotropy, true),
    roughnessMap: configureRepeat(base.roughnessMap, repeatX, repeatY, anisotropy),
    normalMap: configureRepeat(base.normalMap, repeatX, repeatY, anisotropy),
  };
}

/**
 * Smooth vintage cardboard paper fibers + subtle matte-edge / satin-face PBR (zero noisy speckling!).
 */
export function getCardboardPbr(anisotropy = 8): PbrMapSet {
  const key = 'cardboard-pbr-v2';
  let base = pbrCache.get(key);
  if (!base) {
    const size = 256;
    const nLow = makeTileableNoise(10, 9913);
    const nFine = makeTileableNoise(48, 9929);
    const rough = new Float32Array(size * size);
    const height = new Float32Array(size * size);

    for (let y = 0; y < size; y++) {
      const v = y / size;
      const edgeY = Math.min(v, 1 - v);
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const edgeX = Math.min(u, 1 - u);
        const edgeDist = Math.min(edgeX, edgeY);
        const edgeFactor = Math.max(0, Math.min(1, 1 - edgeDist / 0.09));

        const grain = (nFine(u, v) - 0.5) * 0.24 + (nLow(u, v) - 0.5) * 0.16;
        const creaseH =
          Math.abs(v - 0.14) < 0.015 || Math.abs(v - 0.86) < 0.015 ? -0.14 : 0;

        const idx = y * size + x;
        height[idx] = Math.max(0, Math.min(1, 0.5 + grain * 0.6 + creaseH));
        // Satin center (~0.62) transitioning smoothly to matte paper edges (~0.92)
        rough[idx] = Math.max(0.54, Math.min(0.95, 0.64 + edgeFactor * 0.26 + grain * 0.14));
      }
    }

    base = {
      roughnessMap: buildGrayscaleCanvasTex(rough, size),
      normalMap: buildNormalFromHeight(height, size, 0.35),
    };
    pbrCache.set(key, base);
  }

  return {
    roughnessMap: configureRepeat(base.roughnessMap, 1, 1, anisotropy),
    normalMap: configureRepeat(base.normalMap, 1, 1, anisotropy),
  };
}

/**
 * Smooth stippled molded matte-black polypropylene plastic PBR (zero sparkling pixels!).
 */
export function getMoldedPlasticPbr(
  repeatX = 2,
  repeatY = 2,
  anisotropy = 8
): PbrMapSet {
  const baseKey = 'molded-plastic-base-v2';
  let base = pbrCache.get(baseKey);
  if (!base) {
    const size = 256;
    const nLow = makeTileableNoise(14, 7731);
    const nMid = makeTileableNoise(44, 7753);
    const rough = new Float32Array(size * size);
    const height = new Float32Array(size * size);

    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const stipple = (nMid(u, v) - 0.5) * 0.22 + (nLow(u, v) - 0.5) * 0.12;
        const idx = y * size + x;
        height[idx] = Math.max(0, Math.min(1, 0.5 + stipple));
        rough[idx] = Math.max(0.46, Math.min(0.76, 0.58 + stipple * 0.22));
      }
    }

    base = {
      roughnessMap: buildGrayscaleCanvasTex(rough, size),
      normalMap: buildNormalFromHeight(height, size, 0.28),
    };
    pbrCache.set(baseKey, base);
  }

  return {
    roughnessMap: configureRepeat(base.roughnessMap, repeatX, repeatY, anisotropy),
    normalMap: configureRepeat(base.normalMap, repeatX, repeatY, anisotropy),
  };
}

/**
 * High-res horizontal brushed dark gunmetal/charcoal anodized aluminum PBR for Sharp VC-779E chassis.
 */
export function getBrushedMetalPbr(
  repeatX = 1,
  repeatY = 1,
  anisotropy = 8
): PbrMapSet & { map: THREE.CanvasTexture } {
  const baseKey = 'brushed-metal-base-v3';
  let base = pbrCache.get(baseKey);
  if (!base) {
    const w = 1024;
    const h = 512;
    const rng = mulberry32(3107);

    const colCanvas = document.createElement('canvas');
    colCanvas.width = w;
    colCanvas.height = h;
    const cCtx = colCanvas.getContext('2d')!;
    cCtx.fillStyle = '#1b1b1e';
    cCtx.fillRect(0, 0, w, h);

    const rCanvas = document.createElement('canvas');
    rCanvas.width = w;
    rCanvas.height = h;
    const rCtx = rCanvas.getContext('2d')!;
    rCtx.fillStyle = '#6b6b6b'; // ~0.42 base roughness
    rCtx.fillRect(0, 0, w, h);

    const nCanvas = document.createElement('canvas');
    nCanvas.width = w;
    nCanvas.height = h;
    const nCtx = nCanvas.getContext('2d')!;
    nCtx.fillStyle = 'rgb(128,128,255)';
    nCtx.fillRect(0, 0, w, h);

    // Subtle fine horizontal brushed anodized streaks (smooth, zero pixel snow)
    for (let y = 0; y < h; y++) {
      const wave = Math.sin(y * 0.22) * 0.5 + 0.5;
      const jitter = rng() - 0.5;
      const cAlpha = 0.015 + Math.abs(jitter) * 0.045;
      cCtx.fillStyle =
        jitter > 0
          ? `rgba(210,214,224,${cAlpha.toFixed(3)})`
          : `rgba(8,8,10,${(cAlpha * 1.2).toFixed(3)})`;
      cCtx.fillRect(0, y, w, 1);

      const rv = Math.max(76, Math.min(148, Math.round(107 + jitter * 44 + (wave - 0.5) * 14)));
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(0, y, w, 1);

      // Gentle vertical normal tilt for horizontal hairline grooves
      const ny = Math.max(106, Math.min(150, Math.round(128 + jitter * 28)));
      nCtx.fillStyle = `rgb(128,${ny},255)`;
      nCtx.fillRect(0, y, w, 1);
    }

    // Subtle longer specular hairline passes
    for (let i = 0; i < 180; i++) {
      const y = Math.floor(rng() * h);
      const x = Math.floor(rng() * (w * 0.7));
      const len = 140 + Math.floor(rng() * 380);
      cCtx.fillStyle = `rgba(230,235,245,${(0.018 + rng() * 0.025).toFixed(3)})`;
      cCtx.fillRect(x, y, len, 1);
    }

    const map = new THREE.CanvasTexture(colCanvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const roughnessMap = new THREE.CanvasTexture(rCanvas);
    const normalMap = new THREE.CanvasTexture(nCanvas);
    [map, roughnessMap, normalMap].forEach((t) => {
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = true;
    });

    base = { map, roughnessMap, normalMap };
    pbrCache.set(baseKey, base);
  }

  return {
    map: configureRepeat(base.map!, repeatX, repeatY, anisotropy, true),
    roughnessMap: configureRepeat(base.roughnessMap, repeatX, repeatY, anisotropy),
    normalMap: configureRepeat(base.normalMap, repeatX, repeatY, anisotropy),
  };
}

/**
 * 2048x2048 VHS cassette front shell PBR set (map + normalMap + roughnessMap):
 * - Fine diamond-knurled crosshatch embossing across the top and bottom grip bands
 * - Smooth, slightly recessed center molded ABS panel around the reel windows & label well
 */
export function getCassetteFrontPbr(anisotropy = 8): PbrMapSet & { map: THREE.CanvasTexture } {
  const key = 'cassette-front-2048';
  let base = pbrCache.get(key);
  if (!base) {
    const size = 2048;

    const colCanvas = document.createElement('canvas');
    colCanvas.width = size;
    colCanvas.height = size;
    const cCtx = colCanvas.getContext('2d')!;

    const rCanvas = document.createElement('canvas');
    rCanvas.width = size;
    rCanvas.height = size;
    const rCtx = rCanvas.getContext('2d')!;

    const hCanvas = document.createElement('canvas');
    hCanvas.width = size;
    hCanvas.height = size;
    const hCtx = hCanvas.getContext('2d')!;

    // Base dark charcoal molded ABS (never pure #000000!)
    cCtx.fillStyle = '#202124';
    cCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#7c7c7c'; // ~0.49 satin-matte smooth center panel
    rCtx.fillRect(0, 0, size, size);
    hCtx.fillStyle = '#808080';
    hCtx.fillRect(0, 0, size, size);

    // Subtle matte border micro-variation across the smooth center zone
    const rng = mulberry32(4409);
    for (let i = 0; i < 420; i++) {
      const px = rng() * size;
      const py = rng() * size;
      const rad = 18 + rng() * 68;
      const shade = rng() > 0.5 ? 'rgba(255,255,255,0.012)' : 'rgba(0,0,0,0.018)';
      cCtx.fillStyle = shade;
      cCtx.fillRect(px, py, rad, rad * 0.45);
    }

    // Fine diamond-knurled crosshatch grip bands across top & bottom
    const drawKnurlBand = (yStart: number, yEnd: number) => {
      cCtx.save();
      cCtx.beginPath();
      cCtx.rect(0, yStart, size, yEnd - yStart);
      cCtx.clip();

      rCtx.save();
      rCtx.beginPath();
      rCtx.rect(0, yStart, size, yEnd - yStart);
      rCtx.clip();

      hCtx.save();
      hCtx.beginPath();
      hCtx.rect(0, yStart, size, yEnd - yStart);
      hCtx.clip();

      // Slightly darker recessed satin base inside knurled grip band
      cCtx.fillStyle = '#1b1c1f';
      cCtx.fillRect(0, yStart, size, yEnd - yStart);
      rCtx.fillStyle = '#9c9c9c'; // more matte grip feel (~0.61)
      rCtx.fillRect(0, yStart, size, yEnd - yStart);
      hCtx.fillStyle = '#606060';
      hCtx.fillRect(0, yStart, size, yEnd - yStart);

      const step = 20;
      cCtx.lineWidth = 3;
      rCtx.lineWidth = 3.5;
      hCtx.lineWidth = 4;

      const span = yEnd - yStart;
      // +45 deg & -45 deg diamond crosshatch
      for (let d = -span; d < size + span; d += step) {
        cCtx.strokeStyle = 'rgba(255,255,255,0.055)';
        cCtx.beginPath();
        cCtx.moveTo(d, yStart);
        cCtx.lineTo(d + span, yEnd);
        cCtx.stroke();

        cCtx.strokeStyle = 'rgba(0,0,0,0.22)';
        cCtx.beginPath();
        cCtx.moveTo(d + span, yStart);
        cCtx.lineTo(d, yEnd);
        cCtx.stroke();

        rCtx.strokeStyle = '#686868';
        rCtx.beginPath();
        rCtx.moveTo(d, yStart);
        rCtx.lineTo(d + span, yEnd);
        rCtx.moveTo(d + span, yStart);
        rCtx.lineTo(d, yEnd);
        rCtx.stroke();

        hCtx.strokeStyle = '#dcdcdc';
        hCtx.beginPath();
        hCtx.moveTo(d, yStart);
        hCtx.lineTo(d + span, yEnd);
        hCtx.moveTo(d + span, yStart);
        hCtx.lineTo(d, yEnd);
        hCtx.stroke();
      }

      // Crisp seam line separating knurled band from smooth center panel
      const seamY = yStart === 0 ? yEnd - 4 : yStart + 4;
      cCtx.fillStyle = 'rgba(0,0,0,0.55)';
      cCtx.fillRect(0, seamY - 3, size, 6);
      hCtx.fillStyle = '#202020';
      hCtx.fillRect(0, seamY - 4, size, 8);

      cCtx.restore();
      rCtx.restore();
      hCtx.restore();
    };

    drawKnurlBand(0, 290);
    drawKnurlBand(size - 340, size);

    // Subtle molded outer frame lip border
    cCtx.strokeStyle = 'rgba(255,255,255,0.04)';
    cCtx.lineWidth = 10;
    cCtx.strokeRect(5, 5, size - 10, size - 10);

    // Convert height canvas directly to crisp tangent-space normalMap
    const nCanvas = buildNormalCanvasFromCanvas(hCtx, size, 2.2);

    const map = new THREE.CanvasTexture(colCanvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const roughnessMap = new THREE.CanvasTexture(rCanvas);
    const normalMap = new THREE.CanvasTexture(nCanvas);
    [map, roughnessMap, normalMap].forEach((t) => {
      t.wrapS = THREE.ClampToEdgeWrapping;
      t.wrapT = THREE.ClampToEdgeWrapping;
      t.anisotropy = anisotropy;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = true;
    });

    base = { map, roughnessMap, normalMap };
    pbrCache.set(key, base);
  }

  return base as PbrMapSet & { map: THREE.CanvasTexture };
}

/**
 * 2048x2048 VHS cassette back shell PBR set (map + normalMap + roughnessMap):
 * - High-contrast molded diagonal/chevron grip ribs across lower half
 * - Horizontal seam groove splitting lower grip band near the bottom
 * - Subtle embossed "MADE IN JAPAN" badge on the lower right
 */
export function getCassetteBackPbr(anisotropy = 8): PbrMapSet & { map: THREE.CanvasTexture } {
  const key = 'cassette-back-2048';
  let base = pbrCache.get(key);
  if (!base) {
    const size = 2048;

    const colCanvas = document.createElement('canvas');
    colCanvas.width = size;
    colCanvas.height = size;
    const cCtx = colCanvas.getContext('2d')!;

    const rCanvas = document.createElement('canvas');
    rCanvas.width = size;
    rCanvas.height = size;
    const rCtx = rCanvas.getContext('2d')!;

    const hCanvas = document.createElement('canvas');
    hCanvas.width = size;
    hCanvas.height = size;
    const hCtx = hCanvas.getContext('2d')!;

    // Dark molded ABS back housing base (calibrated charcoal, not flat #000)
    cCtx.fillStyle = '#1f2023';
    cCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#848484';
    rCtx.fillRect(0, 0, size, size);
    hCtx.fillStyle = '#808080';
    hCtx.fillRect(0, 0, size, size);

    // Subtle upper flat molded panel outline & center optical slot border shading
    cCtx.strokeStyle = 'rgba(0,0,0,0.45)';
    cCtx.lineWidth = 10;
    cCtx.strokeRect(120, 120, size - 240, 820);

    // High-contrast molded diagonal / chevron grip ribs across lower half!
    const gripTop = 1060;
    const gripBottom = 1860;
    const midX = size / 2;
    const ribStep = 34;

    const drawChevronSet = (ctx: CanvasRenderingContext2D, stroke: string, lw: number, offsetY = 0) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(86, gripTop, size - 172, gripBottom - gripTop);
      ctx.clip();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.lineCap = 'round';
      for (let x = -400; x < midX + 360; x += ribStep) {
        // Left side angled downward-right toward center V
        ctx.beginPath();
        ctx.moveTo(x, gripTop + offsetY);
        ctx.lineTo(x + 260, gripBottom + offsetY);
        ctx.stroke();

        // Right side mirrored chevron angled downward-left toward center V
        ctx.beginPath();
        ctx.moveTo(size - x, gripTop + offsetY);
        ctx.lineTo(size - (x + 260), gripBottom + offsetY);
        ctx.stroke();
      }
      ctx.restore();
    };

    // Subtle bevel highlight + dark valley shadow on albedo
    drawChevronSet(cCtx, 'rgba(255,255,255,0.07)', 10, -4);
    drawChevronSet(cCtx, 'rgba(0,0,0,0.34)', 10, 4);
    // Rougher raised rib edges vs smoother inner channels
    drawChevronSet(rCtx, '#606060', 11, -3);
    drawChevronSet(rCtx, '#acacac', 11, 4);
    // Strong normal-map height ridges for dramatic directional chevron highlights!
    drawChevronSet(hCtx, '#ececec', 13, 0);

    // Clean recessed horizontal seam groove near bottom splitting lower grip band
    const seamY = 1715;
    cCtx.fillStyle = '#0c0d0f';
    cCtx.fillRect(42, seamY - 9, size - 84, 18);
    cCtx.fillStyle = 'rgba(255,255,255,0.09)';
    cCtx.fillRect(42, seamY + 10, size - 84, 4);
    hCtx.fillStyle = '#121212';
    hCtx.fillRect(42, seamY - 11, size - 84, 22);

    // Recessed molded badge plate on lower right for "MADE IN JAPAN"
    cCtx.fillStyle = '#18191c';
    cCtx.fillRect(1420, 1770, 480, 122);
    cCtx.strokeStyle = 'rgba(220,225,232,0.28)';
    cCtx.lineWidth = 5;
    cCtx.strokeRect(1420, 1770, 480, 122);

    cCtx.font = '700 42px Inter, Arial, sans-serif';
    cCtx.textAlign = 'center';
    cCtx.textBaseline = 'middle';
    cCtx.fillStyle = 'rgba(224,228,236,0.68)';
    cCtx.fillText('MADE IN JAPAN', 1660, 1833);
    cCtx.fillStyle = 'rgba(18,19,22,0.45)';
    cCtx.fillText('MADE IN JAPAN', 1660, 1830);

    hCtx.font = '700 42px Inter, Arial, sans-serif';
    hCtx.textAlign = 'center';
    hCtx.textBaseline = 'middle';
    hCtx.fillStyle = '#f2f2f2';
    hCtx.fillText('MADE IN JAPAN', 1660, 1832);

    // Crisp outer molded shell seam lip
    cCtx.strokeStyle = 'rgba(255,255,255,0.05)';
    cCtx.lineWidth = 10;
    cCtx.strokeRect(16, 16, size - 32, size - 32);

    const nCanvas = buildNormalCanvasFromCanvas(hCtx, size, 2.5);

    const map = new THREE.CanvasTexture(colCanvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const roughnessMap = new THREE.CanvasTexture(rCanvas);
    const normalMap = new THREE.CanvasTexture(nCanvas);
    [map, roughnessMap, normalMap].forEach((t) => {
      t.wrapS = THREE.ClampToEdgeWrapping;
      t.wrapT = THREE.ClampToEdgeWrapping;
      t.anisotropy = anisotropy;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = true;
    });

    base = { map, roughnessMap, normalMap };
    pbrCache.set(key, base);
  }

  return base as PbrMapSet & { map: THREE.CanvasTexture };
}

/**
 * Helper: fast Sobel normal map conversion directly from a 2D height canvas (downsamples stride for speed).
 */
function buildNormalCanvasFromCanvas(
  hCtx: CanvasRenderingContext2D,
  size: number,
  strength: number
): HTMLCanvasElement {
  const nSize = 1024; // Crisp fast normal map without stalling UI thread
  const tmpCanvas = document.createElement('canvas');
  tmpCanvas.width = nSize;
  tmpCanvas.height = nSize;
  const tCtx = tmpCanvas.getContext('2d')!;
  tCtx.drawImage(hCtx.canvas, 0, 0, nSize, nSize);

  const src = tCtx.getImageData(0, 0, nSize, nSize).data;
  const outCanvas = document.createElement('canvas');
  outCanvas.width = nSize;
  outCanvas.height = nSize;
  const oCtx = outCanvas.getContext('2d')!;
  const outImg = oCtx.createImageData(nSize, nSize);
  const out = outImg.data;

  const at = (x: number, y: number): number => {
    const cx = x < 0 ? 0 : x >= nSize ? nSize - 1 : x;
    const cy = y < 0 ? 0 : y >= nSize ? nSize - 1 : y;
    return src[(cy * nSize + cx) * 4] / 255;
  };

  for (let y = 0; y < nSize; y++) {
    for (let x = 0; x < nSize; x++) {
      const tl = at(x - 1, y - 1);
      const t = at(x, y - 1);
      const tr = at(x + 1, y - 1);
      const l = at(x - 1, y);
      const r = at(x + 1, y);
      const bl = at(x - 1, y + 1);
      const b = at(x, y + 1);
      const br = at(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * nSize + x) * 4;
      out[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }
  oCtx.putImageData(outImg, 0, 0);
  // Keep size param checked in strict mode
  void size;
  return outCanvas;
}

/**
 * Zero-cost radial soft glow halo texture (emulates selective phosphor bloom with zero post-processing addons!).
 */
export function getSoftGlowTexture(
  innerColor = 'rgba(255, 68, 44, 0.85)',
  midColor = 'rgba(255, 38, 24, 0.28)'
): THREE.CanvasTexture {
  const key = `glow:${innerColor}:${midColor}`;
  const cached = pbrCache.get(key);
  if (cached?.map) return cached.map;

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, innerColor);
  grad.addColorStop(0.38, midColor);
  grad.addColorStop(0.75, 'rgba(255, 24, 16, 0.05)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  pbrCache.set(key, { map: tex, roughnessMap: tex, normalMap: tex });
  return tex;
}

/**
 * Zero-cost linear dark AO crevice gradient plane texture (fakes deep shelf/corner ambient occlusion cleanly!).
 */
export function getAoGradientTexture(): THREE.CanvasTexture {
  const key = 'ao-gradient-plane';
  const cached = pbrCache.get(key);
  if (cached?.map) return cached.map;

  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.38, 'rgba(0, 0, 0, 0.24)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 128);

  const tex = new THREE.CanvasTexture(canvas);
  pbrCache.set(key, { map: tex, roughnessMap: tex, normalMap: tex });
  return tex;
}
