import * as THREE from 'three';
import type { TextureSlot, VhsEntry } from '../types/vhs';
import {
  applyRealisticSlipcaseWear,
  generateBackCoverCanvas,
  generateBumpCanvas,
  generateCassetteLabelCanvas,
  generateCassetteSpineCanvas,
  generateFrontCoverCanvas,
  generateRoughnessCanvas,
  generateSpineCanvas,
  generateTopFlapCanvas,
  type WearSurface,
} from './proceduralTextures';

const textureCache = new Map<string, THREE.Texture>();

let maxAnisotropy = 8;
let sharedCardboardRoughness: THREE.CanvasTexture | null = null;
let sharedPlasticRoughness: THREE.CanvasTexture | null = null;
let sharedCardboardBump: THREE.CanvasTexture | null = null;
let sharedPlasticBump: THREE.CanvasTexture | null = null;

export function setRendererAnisotropy(gl: THREE.WebGLRenderer): void {
  maxAnisotropy = Math.min(16, gl.capabilities.getMaxAnisotropy() || 8);
  for (const tex of textureCache.values()) {
    tex.anisotropy = maxAnisotropy;
    tex.needsUpdate = true;
  }
}

export function getRoughnessMap(kind: 'cardboard' | 'plastic'): THREE.CanvasTexture {
  if (kind === 'cardboard') {
    if (!sharedCardboardRoughness) {
      sharedCardboardRoughness = new THREE.CanvasTexture(generateRoughnessCanvas('cardboard'));
      sharedCardboardRoughness.anisotropy = maxAnisotropy;
    }
    return sharedCardboardRoughness;
  }
  if (!sharedPlasticRoughness) {
    sharedPlasticRoughness = new THREE.CanvasTexture(generateRoughnessCanvas('plastic'));
    sharedPlasticRoughness.anisotropy = maxAnisotropy;
  }
  return sharedPlasticRoughness;
}

export function getBumpMap(kind: 'cardboard' | 'plastic'): THREE.CanvasTexture {
  if (kind === 'cardboard') {
    if (!sharedCardboardBump) {
      sharedCardboardBump = new THREE.CanvasTexture(generateBumpCanvas('cardboard'));
      sharedCardboardBump.anisotropy = maxAnisotropy;
    }
    return sharedCardboardBump;
  }
  if (!sharedPlasticBump) {
    sharedPlasticBump = new THREE.CanvasTexture(generateBumpCanvas('plastic'));
    sharedPlasticBump.anisotropy = maxAnisotropy;
  }
  return sharedPlasticBump;
}

function configureTexture(tex: THREE.Texture, isColor = true): THREE.Texture {
  tex.anisotropy = maxAnisotropy;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

function buildProceduralCanvas(entry: VhsEntry, slot: TextureSlot, wear: number): HTMLCanvasElement {
  switch (slot) {
    case 'frontCover':
      return generateFrontCoverCanvas(entry, wear);
    case 'backCover':
      return generateBackCoverCanvas(entry, wear);
    case 'spine':
      return generateSpineCanvas(entry, wear);
    case 'cassetteLabel':
      return generateCassetteLabelCanvas(entry);
    case 'cassetteSpine':
      return generateCassetteSpineCanvas(entry);
  }
}

function slotToWearSurface(slot: TextureSlot): WearSurface {
  if (slot === 'frontCover') return 'front';
  if (slot === 'backCover') return 'back';
  if (slot === 'spine') return 'spine';
  return 'cassette';
}

function slotDimensions(slot: TextureSlot): [number, number] {
  switch (slot) {
    case 'frontCover':
    case 'backCover':
      return [1040, 1880];
    case 'spine':
      return [260, 1880];
    case 'cassetteLabel':
      return [1024, 384];
    case 'cassetteSpine':
      return [1024, 160];
  }
}

function simpleHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Loads a custom uploaded image and automatically composites our reusable
 * vintage wear layer over it so any uploaded cover inherits realistic edge abrasion.
 */
function compositeCustomImageWithWear(
  url: string,
  entry: VhsEntry,
  slot: TextureSlot,
  wear: number,
  targetTex: THREE.CanvasTexture
): void {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    const [w, h] = slotDimensions(slot);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    // Object-cover draw so custom scans fit cleanly with zero distortion
    const imgRatio = img.width / Math.max(1, img.height);
    const targetRatio = w / h;
    let sx = 0;
    let sy = 0;
    let sw = img.width;
    let sh = img.height;
    if (imgRatio > targetRatio) {
      sw = img.height * targetRatio;
      sx = (img.width - sw) / 2;
    } else {
      sh = img.width / targetRatio;
      sy = (img.height - sh) / 2;
    }
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);

    // Reusable layered wear mask over custom artwork!
    const wearStrength = slot === 'cassetteLabel' || slot === 'cassetteSpine' ? Math.min(0.35, wear) : wear;
    applyRealisticSlipcaseWear(
      ctx,
      w,
      h,
      slotToWearSurface(slot),
      simpleHash(`${entry.id}-${slot}`),
      wearStrength
    );

    targetTex.image = canvas;
    targetTex.needsUpdate = true;
  };
  img.onerror = (err) => {
    console.warn(`[Texture] Failed loading custom ${slot} for ${entry.title}:`, err);
  };
  img.src = url;
}

export function getVhsSlotTexture(
  entry: VhsEntry,
  slot: TextureSlot,
  wear = 0.72
): THREE.Texture {
  const customUrl = entry.textures[slot];
  const wearKey = Math.round(wear * 10);
  const key = customUrl
    ? `custom:${entry.id}:${slot}:${customUrl}:${wearKey}`
    : `proc:${entry.id}:${slot}:${entry.updatedAt}:${entry.title}:${entry.subtitle}:${entry.year}:${entry.palette.primary}:${entry.palette.accent}:${wearKey}`;

  const existing = textureCache.get(key);
  if (existing) {
    return existing;
  }

  const fallbackCanvas = buildProceduralCanvas(entry, slot, wear);
  const baseTex = configureTexture(new THREE.CanvasTexture(fallbackCanvas), true) as THREE.CanvasTexture;
  textureCache.set(key, baseTex);

  if (customUrl) {
    compositeCustomImageWithWear(customUrl, entry, slot, wear, baseTex);
  }

  return baseTex;
}

export function getVhsTopFlapTexture(entry: VhsEntry, wear = 0.72): THREE.Texture {
  const wearKey = Math.round(wear * 10);
  const key = `flap:${entry.id}:${entry.updatedAt}:${entry.title}:${entry.palette.primary}:${wearKey}`;
  const existing = textureCache.get(key);
  if (existing) return existing;

  const canvas = generateTopFlapCanvas(entry, wear);
  const tex = configureTexture(new THREE.CanvasTexture(canvas), true);
  textureCache.set(key, tex);
  return tex;
}

export function generatePreviewDataUrl(
  entry: VhsEntry,
  slot: TextureSlot,
  wear = 0.72
): string {
  if (entry.textures[slot]) return entry.textures[slot]!;
  return buildProceduralCanvas(entry, slot, wear).toDataURL('image/jpeg', 0.86);
}

export function invalidateEntryTextures(entryId: string): void {
  const prefixA = `custom:${entryId}:`;
  const prefixB = `proc:${entryId}:`;
  const prefixC = `flap:${entryId}:`;
  for (const [key, tex] of textureCache.entries()) {
    if (key.startsWith(prefixA) || key.startsWith(prefixB) || key.startsWith(prefixC)) {
      tex.dispose();
      textureCache.delete(key);
    }
  }
}
