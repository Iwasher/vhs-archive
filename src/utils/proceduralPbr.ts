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
 * Smooth horizontal brushed dark charcoal anodized metal PBR for the Sharp VC-779E chassis.
 */
export function getBrushedMetalPbr(
  repeatX = 1,
  repeatY = 1,
  anisotropy = 8
): PbrMapSet {
  const baseKey = 'brushed-metal-base-v2';
  let base = pbrCache.get(baseKey);
  if (!base) {
    const size = 256;
    const nStreak = makeTileableNoise(36, 3107);
    const rough = new Float32Array(size * size);
    const height = new Float32Array(size * size);

    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        // Stretched horizontally for clean brushed metal sheen
        const streak = (nStreak(u * 0.15, v * 2.5) - 0.5) * 0.22;
        const idx = y * size + x;
        height[idx] = Math.max(0, Math.min(1, 0.5 + streak));
        rough[idx] = Math.max(0.32, Math.min(0.56, 0.42 + streak * 0.22));
      }
    }

    base = {
      roughnessMap: buildGrayscaleCanvasTex(rough, size),
      normalMap: buildNormalFromHeight(height, size, 0.22),
    };
    pbrCache.set(baseKey, base);
  }

  return {
    roughnessMap: configureRepeat(base.roughnessMap, repeatX, repeatY, anisotropy),
    normalMap: configureRepeat(base.normalMap, repeatX, repeatY, anisotropy),
  };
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
