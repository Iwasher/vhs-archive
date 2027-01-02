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

const repeatTexCache = new Map<string, THREE.CanvasTexture>();

function configureRepeat(
  tex: THREE.CanvasTexture,
  rx: number,
  ry: number,
  anisotropy: number,
  isColor = false,
  cacheTag = ''
): THREE.CanvasTexture {
  if (rx === 1 && ry === 1) {
    tex.anisotropy = anisotropy;
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }
  const cacheKey = cacheTag ? `${cacheTag}:${rx}:${ry}:${isColor ? 'c' : 'd'}` : '';
  if (cacheKey) {
    const cached = repeatTexCache.get(cacheKey);
    if (cached) {
      cached.anisotropy = anisotropy;
      return cached;
    }
  }
  const cloned = tex.clone();
  cloned.wrapS = THREE.RepeatWrapping;
  cloned.wrapT = THREE.RepeatWrapping;
  cloned.repeat.set(rx, ry);
  cloned.anisotropy = anisotropy;
  if (isColor) {
    cloned.colorSpace = THREE.SRGBColorSpace;
  }
  cloned.needsUpdate = true;
  if (cacheKey) {
    repeatTexCache.set(cacheKey, cloned);
  }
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
    map: configureRepeat(base.map!, repeatX, repeatY, anisotropy, true, baseKey),
    roughnessMap: configureRepeat(base.roughnessMap, repeatX, repeatY, anisotropy, false, baseKey),
    normalMap: configureRepeat(base.normalMap, repeatX, repeatY, anisotropy, false, baseKey),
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
    roughnessMap: configureRepeat(base.roughnessMap, 1, 1, anisotropy, false, key),
    normalMap: configureRepeat(base.normalMap, 1, 1, anisotropy, false, key),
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
    roughnessMap: configureRepeat(base.roughnessMap, repeatX, repeatY, anisotropy, false, baseKey),
    normalMap: configureRepeat(base.normalMap, repeatX, repeatY, anisotropy, false, baseKey),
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
    map: configureRepeat(base.map!, repeatX, repeatY, anisotropy, true, baseKey),
    roughnessMap: configureRepeat(base.roughnessMap, repeatX, repeatY, anisotropy, false, baseKey),
    normalMap: configureRepeat(base.normalMap, repeatX, repeatY, anisotropy, false, baseKey),
  };
}

/**
 * 1024x1024 VHS cassette front shell PBR set (map + normalMap + roughnessMap):
 * - Fine diamond-knurled crosshatch embossing across the top and bottom grip bands
 * - Smooth, slightly recessed center molded ABS panel around the reel windows & label well
 */
export function getCassetteFrontPbr(anisotropy = 8): PbrMapSet & { map: THREE.CanvasTexture } {
  const key = 'cassette-front-1024';
  let base = pbrCache.get(key);
  if (!base) {
    const size = 1024;
    const scale = size / 2048;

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
    rCtx.fillStyle = '#7c7c7c';
    rCtx.fillRect(0, 0, size, size);
    hCtx.fillStyle = '#808080';
    hCtx.fillRect(0, 0, size, size);

    cCtx.scale(scale, scale);
    rCtx.scale(scale, scale);
    hCtx.scale(scale, scale);

    const vSize = 2048;
    const rng = mulberry32(4409);
    for (let i = 0; i < 360; i++) {
      const px = rng() * vSize;
      const py = rng() * vSize;
      const rad = 18 + rng() * 68;
      cCtx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.012)' : 'rgba(0,0,0,0.018)';
      cCtx.fillRect(px, py, rad, rad * 0.45);
    }

    const drawKnurlBand = (yStart: number, yEnd: number) => {
      cCtx.save();
      cCtx.beginPath();
      cCtx.rect(0, yStart, vSize, yEnd - yStart);
      cCtx.clip();

      rCtx.save();
      rCtx.beginPath();
      rCtx.rect(0, yStart, vSize, yEnd - yStart);
      rCtx.clip();

      hCtx.save();
      hCtx.beginPath();
      hCtx.rect(0, yStart, vSize, yEnd - yStart);
      hCtx.clip();

      cCtx.fillStyle = '#1b1c1f';
      cCtx.fillRect(0, yStart, vSize, yEnd - yStart);
      rCtx.fillStyle = '#9c9c9c';
      rCtx.fillRect(0, yStart, vSize, yEnd - yStart);
      hCtx.fillStyle = '#606060';
      hCtx.fillRect(0, yStart, vSize, yEnd - yStart);

      const step = 20;
      cCtx.lineWidth = 3;
      rCtx.lineWidth = 3.5;
      hCtx.lineWidth = 4;

      const span = yEnd - yStart;
      for (let d = -span; d < vSize + span; d += step) {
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

      const seamY = yStart === 0 ? yEnd - 4 : yStart + 4;
      cCtx.fillStyle = 'rgba(0,0,0,0.55)';
      cCtx.fillRect(0, seamY - 3, vSize, 6);
      hCtx.fillStyle = '#202020';
      hCtx.fillRect(0, seamY - 4, vSize, 8);

      cCtx.restore();
      rCtx.restore();
      hCtx.restore();
    };

    drawKnurlBand(0, 290);
    drawKnurlBand(vSize - 340, vSize);

    cCtx.strokeStyle = 'rgba(255,255,255,0.04)';
    cCtx.lineWidth = 10;
    cCtx.strokeRect(5, 5, vSize - 10, vSize - 10);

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
 * 1024x1024 VHS cassette back shell PBR set (map + normalMap + roughnessMap):
 * - High-contrast molded diagonal/chevron grip ribs across lower half
 * - Horizontal seam groove splitting lower grip band near the bottom
 * - Subtle embossed "MADE IN JAPAN" badge on the lower right
 */
export function getCassetteBackPbr(anisotropy = 8): PbrMapSet & { map: THREE.CanvasTexture } {
  const key = 'cassette-back-1024';
  let base = pbrCache.get(key);
  if (!base) {
    const size = 1024;
    const scale = size / 2048;
    const vSize = 2048;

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

    cCtx.fillStyle = '#1f2023';
    cCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#848484';
    rCtx.fillRect(0, 0, size, size);
    hCtx.fillStyle = '#808080';
    hCtx.fillRect(0, 0, size, size);

    cCtx.scale(scale, scale);
    rCtx.scale(scale, scale);
    hCtx.scale(scale, scale);

    cCtx.strokeStyle = 'rgba(0,0,0,0.45)';
    cCtx.lineWidth = 10;
    cCtx.strokeRect(120, 120, vSize - 240, 820);

    const gripTop = 1060;
    const gripBottom = 1860;
    const midX = vSize / 2;
    const ribStep = 34;

    const drawChevronSet = (ctx: CanvasRenderingContext2D, stroke: string, lw: number, offsetY = 0) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(86, gripTop, vSize - 172, gripBottom - gripTop);
      ctx.clip();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.lineCap = 'round';
      for (let x = -400; x < midX + 360; x += ribStep) {
        ctx.beginPath();
        ctx.moveTo(x, gripTop + offsetY);
        ctx.lineTo(x + 260, gripBottom + offsetY);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(vSize - x, gripTop + offsetY);
        ctx.lineTo(vSize - (x + 260), gripBottom + offsetY);
        ctx.stroke();
      }
      ctx.restore();
    };

    drawChevronSet(cCtx, 'rgba(255,255,255,0.07)', 10, -4);
    drawChevronSet(cCtx, 'rgba(0,0,0,0.34)', 10, 4);
    drawChevronSet(rCtx, '#606060', 11, -3);
    drawChevronSet(rCtx, '#acacac', 11, 4);
    drawChevronSet(hCtx, '#ececec', 13, 0);

    const seamY = 1715;
    cCtx.fillStyle = '#0c0d0f';
    cCtx.fillRect(42, seamY - 9, vSize - 84, 18);
    cCtx.fillStyle = 'rgba(255,255,255,0.09)';
    cCtx.fillRect(42, seamY + 10, vSize - 84, 4);
    hCtx.fillStyle = '#121212';
    hCtx.fillRect(42, seamY - 11, vSize - 84, 22);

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

    cCtx.strokeStyle = 'rgba(255,255,255,0.05)';
    cCtx.lineWidth = 10;
    cCtx.strokeRect(16, 16, vSize - 32, vSize - 32);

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
  const nSize = 512; // Fast Sobel pass with zero UI stutter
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

/**
 * Radial optical disc micro-groove normal + roughness maps for realistic CD diffraction reflections.
 */
export function getCdDiscPbr(anisotropy = 8): PbrMapSet {
  const key = 'cd-disc-grooves-v1';
  let base = pbrCache.get(key);
  if (!base) {
    const size = 512;
    const height = new Float32Array(size * size);
    const rough = new Float32Array(size * size);
    const cx = size * 0.5;
    const cy = size * 0.5;

    for (let y = 0; y < size; y++) {
      const dy = (y - cy) / cx;
      for (let x = 0; x < size; x++) {
        const dx = (x - cx) / cx;
        const r = Math.sqrt(dx * dx + dy * dy);
        const angle = Math.atan2(dy, dx);
        const idx = y * size + x;
        // Fine concentric optical track bands + subtle anisotropic sweep
        const band = Math.sin(r * 190) * 0.5 + 0.5;
        const sweep = Math.sin(angle * 2) * 0.08;
        height[idx] = 0.5 + band * 0.16;
        rough[idx] = Math.max(0.08, Math.min(0.32, 0.16 + band * 0.08 + sweep));
      }
    }

    base = {
      roughnessMap: buildGrayscaleCanvasTex(rough, size),
      normalMap: buildNormalFromHeight(height, size, 1.3),
    };
    base.roughnessMap.wrapS = THREE.ClampToEdgeWrapping;
    base.roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
    base.normalMap.wrapS = THREE.ClampToEdgeWrapping;
    base.normalMap.wrapT = THREE.ClampToEdgeWrapping;
    pbrCache.set(key, base);
  }

  return {
    roughnessMap: configureRepeat(base.roughnessMap, 1, 1, anisotropy, false, key),
    normalMap: configureRepeat(base.normalMap, 1, 1, anisotropy, false, key),
  };
}

/**
 * Molded clear polycarbonate jewel-case hinge rib normal/roughness set.
 */
export function getJewelHingePbr(anisotropy = 8): PbrMapSet {
  const key = 'cd-jewel-ribs-v1';
  let base = pbrCache.get(key);
  if (!base) {
    const size = 256;
    const height = new Float32Array(size * size);
    const rough = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      const v = y / size;
      const rib = Math.sin(v * 28 * Math.PI * 2) * 0.5 + 0.5;
      for (let x = 0; x < size; x++) {
        const idx = y * size + x;
        height[idx] = 0.35 + rib * 0.55;
        rough[idx] = 0.14 + rib * 0.18;
      }
    }
    base = {
      roughnessMap: buildGrayscaleCanvasTex(rough, size),
      normalMap: buildNormalFromHeight(height, size, 1.8),
    };
    pbrCache.set(key, base);
  }
  return {
    roughnessMap: configureRepeat(base.roughnessMap, 1, 1, anisotropy, false, key),
    normalMap: configureRepeat(base.normalMap, 1, 1, anisotropy, false, key),
  };
}
