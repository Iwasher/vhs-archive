import * as THREE from 'three';

export interface PbrMapSet {
  map?: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
}

function makeRng(seed: number): () => number {
  let s = seed >>> 0 || 1337;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Converts a grayscale heightfield canvas (0..255) into a seamless tileable
 * RGB tangent-space normal map via a lightweight 3x3 Sobel gradient kernel.
 */
function heightToNormalCanvas(heightCanvas: HTMLCanvasElement, strength = 2.0): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const hCtx = heightCanvas.getContext('2d')!;
  const src = hCtx.getImageData(0, 0, w, h).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const oCtx = outCanvas.getContext('2d')!;
  const dst = oCtx.createImageData(w, h);

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * w + x) * 4;
      dst.data[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      dst.data[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      dst.data[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      dst.data[idx + 3] = 255;
    }
  }
  oCtx.putImageData(dst, 0, 0);
  return outCanvas;
}

function makeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1,
  anisotropy = 8
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const cache = new Map<string, PbrMapSet>();

/**
 * Tileable warm dark walnut wood grain PBR set (albedo + roughness + normal)
 * matching the warm tungsten-lit shelf alcove & VCR console targets.
 */
export function getWalnutPbr(repeatX = 2, repeatY = 1, anisotropy = 8): PbrMapSet {
  const key = `walnut:${repeatX}:${repeatY}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const size = 512;
  const rand = makeRng(40812);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hCtx = heightCanvas.getContext('2d')!;

  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const hImg = hCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = x / size;
      const ny = y / size;
      // Seamless periodic horizontal walnut grain waves
      const warp =
        Math.sin(nx * Math.PI * 2 * 2 + ny * Math.PI * 2 * 1) * 0.12 +
        Math.sin(nx * Math.PI * 2 * 5 - ny * Math.PI * 2 * 2) * 0.04;
      const ring = Math.sin((ny * 14 + warp) * Math.PI * 2) * 0.5 + 0.5;
      const fine = Math.sin((ny * 64 + warp * 2.5) * Math.PI * 2) * 0.5 + 0.5;
      const pore = rand() > 0.965 ? -0.22 : (rand() - 0.5) * 0.08;

      const v = Math.max(0, Math.min(1, ring * 0.58 + fine * 0.34 + 0.08 + pore));

      // Rich warm dark walnut espresso tones (#1f140d -> #4e3120)
      const r = Math.round(32 + v * 52);
      const g = Math.round(20 + v * 33);
      const b = Math.round(13 + v * 21);

      const idx = (y * size + x) * 4;
      aImg.data[idx] = r;
      aImg.data[idx + 1] = g;
      aImg.data[idx + 2] = b;
      aImg.data[idx + 3] = 255;

      // Satin wood varnish: darker grain slightly smoother (0.42–0.76)
      const rv = Math.round(108 + (1 - v) * 86 + (pore < -0.1 ? 35 : 0));
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = Math.min(245, rv);
      rImg.data[idx + 3] = 255;

      const hv = Math.round(v * 200 + (pore < -0.1 ? -40 : 0));
      hImg.data[idx] = hImg.data[idx + 1] = hImg.data[idx + 2] = Math.max(0, Math.min(255, hv));
      hImg.data[idx + 3] = 255;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  hCtx.putImageData(hImg, 0, 0);

  // Subtle horizontal wood streaks for organic plank variation
  aCtx.strokeStyle = 'rgba(18, 10, 6, 0.18)';
  for (let i = 0; i < 42; i++) {
    const sy = rand() * size;
    aCtx.lineWidth = 0.8 + rand() * 2.2;
    aCtx.beginPath();
    aCtx.moveTo(0, sy);
    aCtx.bezierCurveTo(size * 0.3, sy + (rand() - 0.5) * 6, size * 0.7, sy + (rand() - 0.5) * 6, size, sy);
    aCtx.stroke();
  }

  const normalCanvas = heightToNormalCanvas(heightCanvas, 1.45);
  const set: PbrMapSet = {
    map: makeTexture(albedoCanvas, true, repeatX, repeatY, anisotropy),
    roughnessMap: makeTexture(roughCanvas, false, repeatX, repeatY, anisotropy),
    normalMap: makeTexture(normalCanvas, false, repeatX, repeatY, anisotropy),
  };
  cache.set(key, set);
  return set;
}

/**
 * Tileable matte-to-satin cardboard paper grain & edge-crease normal/roughness set.
 */
export function getCardboardPbr(anisotropy = 8): PbrMapSet {
  const key = 'cardboard';
  const hit = cache.get(key);
  if (hit) return hit;

  const size = 256;
  const rand = makeRng(88211);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hCtx = heightCanvas.getContext('2d')!;

  const rImg = rCtx.createImageData(size, size);
  const hImg = hCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const grain = Math.sin((x / size) * Math.PI * 2 * 18) * 0.14;
      const noise = (rand() - 0.5) * 0.55;
      const h = Math.max(0, Math.min(1, 0.5 + grain + noise * 0.45));

      // Center paper stock satin-matte (0.58–0.86); borders rougher (applied below)
      const rv = Math.round(148 + h * 72);
      const idx = (y * size + x) * 4;
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;

      const hv = Math.round(h * 255);
      hImg.data[idx] = hImg.data[idx + 1] = hImg.data[idx + 2] = hv;
      hImg.data[idx + 3] = 255;
    }
  }
  rCtx.putImageData(rImg, 0, 0);
  hCtx.putImageData(hImg, 0, 0);

  // Scuffed rougher cardboard fibers near outer border edges
  rCtx.strokeStyle = 'rgba(244,244,244,0.85)';
  rCtx.lineWidth = 14;
  rCtx.strokeRect(0, 0, size, size);

  // Subtle diagonal surface scuff rubs
  for (let i = 0; i < 24; i++) {
    rCtx.strokeStyle = `rgba(235,235,235,${0.18 + rand() * 0.25})`;
    rCtx.lineWidth = 0.9 + rand() * 2.1;
    const x1 = rand() * size;
    const y1 = rand() * size;
    rCtx.beginPath();
    rCtx.moveTo(x1, y1);
    rCtx.lineTo(x1 + (rand() - 0.5) * 65, y1 + (rand() - 0.5) * 38);
    rCtx.stroke();
  }

  // Pressed fold-crease grooves on height map
  hCtx.strokeStyle = 'rgba(30,30,30,0.45)';
  hCtx.lineWidth = 5;
  hCtx.strokeRect(3, 3, size - 6, size - 6);

  const normalCanvas = heightToNormalCanvas(heightCanvas, 1.35);
  const set: PbrMapSet = {
    roughnessMap: makeTexture(roughCanvas, false, 1, 1, anisotropy),
    normalMap: makeTexture(normalCanvas, false, 1, 1, anisotropy),
  };
  cache.set(key, set);
  return set;
}

/**
 * Fine stippled polypropylene molded plastic PBR set for VHS shells & clamshells.
 */
export function getMoldedPlasticPbr(repeatX = 2, repeatY = 2, anisotropy = 8): PbrMapSet {
  const key = `plastic:${repeatX}:${repeatY}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const size = 256;
  const rand = makeRng(19305);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hCtx = heightCanvas.getContext('2d')!;

  const rImg = rCtx.createImageData(size, size);
  const hImg = hCtx.createImageData(size, size);

  for (let i = 0; i < size * size; i++) {
    const n = rand();
    // Molded stippled satin black plastic (0.34–0.62)
    const rv = Math.round(88 + n * 70);
    const hv = Math.round(90 + n * 130);
    const idx = i * 4;
    rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rv;
    rImg.data[idx + 3] = 255;
    hImg.data[idx] = hImg.data[idx + 1] = hImg.data[idx + 2] = hv;
    hImg.data[idx + 3] = 255;
  }
  rCtx.putImageData(rImg, 0, 0);
  hCtx.putImageData(hImg, 0, 0);

  // Faint vintage plastic hairline scuffs
  for (let i = 0; i < 16; i++) {
    const x1 = rand() * size;
    const y1 = rand() * size;
    const x2 = x1 + (rand() - 0.5) * 65;
    const y2 = y1 + (rand() - 0.5) * 28;
    rCtx.strokeStyle = 'rgba(205,205,205,0.22)';
    rCtx.lineWidth = 0.8;
    rCtx.beginPath();
    rCtx.moveTo(x1, y1);
    rCtx.lineTo(x2, y2);
    rCtx.stroke();

    hCtx.strokeStyle = 'rgba(20,20,20,0.3)';
    hCtx.lineWidth = 0.7;
    hCtx.beginPath();
    hCtx.moveTo(x1, y1);
    hCtx.lineTo(x2, y2);
    hCtx.stroke();
  }

  const normalCanvas = heightToNormalCanvas(heightCanvas, 1.05);
  const set: PbrMapSet = {
    roughnessMap: makeTexture(roughCanvas, false, repeatX, repeatY, anisotropy),
    normalMap: makeTexture(normalCanvas, false, repeatX, repeatY, anisotropy),
  };
  cache.set(key, set);
  return set;
}

/**
 * Brushed dark charcoal anodized metal PBR set for the Sharp VC-779E chassis.
 */
export function getBrushedMetalPbr(repeatX = 2, repeatY = 1, anisotropy = 8): PbrMapSet {
  const key = `metal:${repeatX}:${repeatY}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const size = 256;
  const rand = makeRng(72119);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hCtx = heightCanvas.getContext('2d')!;

  for (let y = 0; y < size; y++) {
    const rowBase = rand();
    const rv = Math.round(68 + rowBase * 64); // 0.26–0.52 brushed satin sheen
    const hv = Math.round(90 + rowBase * 110);
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(0, y, size, 1);
    hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hCtx.fillRect(0, y, size, 1);

    // Fine micro-streaks along brush direction
    for (let s = 0; s < 3; s++) {
      const sx = rand() * size;
      const sw = 24 + rand() * 88;
      const dv = rand() > 0.5 ? 24 : -20;
      const r2 = Math.max(40, Math.min(200, rv + dv));
      rCtx.fillStyle = `rgb(${r2},${r2},${r2})`;
      rCtx.fillRect(sx, y, sw, 1);
    }
  }

  const normalCanvas = heightToNormalCanvas(heightCanvas, 0.9);
  const set: PbrMapSet = {
    roughnessMap: makeTexture(roughCanvas, false, repeatX, repeatY, anisotropy),
    normalMap: makeTexture(normalCanvas, false, repeatX, repeatY, anisotropy),
  };
  cache.set(key, set);
  return set;
}
