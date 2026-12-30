import * as THREE from 'three';
import type { TextureSlot, VhsEntry } from '../types/vhs';
import {
  generateBackCoverCanvas,
  generateCassetteLabelCanvas,
  generateCassetteSpineCanvas,
  generateFrontCoverCanvas,
  generateRoughnessCanvas,
  generateSpineCanvas,
} from './proceduralTextures';

const textureCache = new Map<string, THREE.Texture>();
const imageLoader = new THREE.TextureLoader();
imageLoader.setCrossOrigin('anonymous');

let maxAnisotropy = 8;
let sharedCardboardRoughness: THREE.CanvasTexture | null = null;
let sharedPlasticRoughness: THREE.CanvasTexture | null = null;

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
      sharedCardboardRoughness.wrapS = THREE.RepeatWrapping;
      sharedCardboardRoughness.wrapT = THREE.RepeatWrapping;
      sharedCardboardRoughness.anisotropy = maxAnisotropy;
    }
    return sharedCardboardRoughness;
  }
  if (!sharedPlasticRoughness) {
    sharedPlasticRoughness = new THREE.CanvasTexture(generateRoughnessCanvas('plastic'));
    sharedPlasticRoughness.wrapS = THREE.RepeatWrapping;
    sharedPlasticRoughness.wrapT = THREE.RepeatWrapping;
    sharedPlasticRoughness.anisotropy = maxAnisotropy;
  }
  return sharedPlasticRoughness;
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

export function getVhsSlotTexture(
  entry: VhsEntry,
  slot: TextureSlot,
  wear = 0.45
): THREE.Texture {
  const customUrl = entry.textures[slot];
  const wearKey = Math.round(wear * 10);
  const key = customUrl
    ? `custom:${entry.id}:${slot}:${customUrl}`
    : `proc:${entry.id}:${slot}:${entry.updatedAt}:${entry.title}:${entry.subtitle}:${entry.year}:${entry.palette.primary}:${entry.palette.accent}:${wearKey}`;

  const existing = textureCache.get(key);
  if (existing) {
    return existing;
  }

  // Create immediate procedural fallback texture so frame 1 is always sharp
  const fallbackCanvas = buildProceduralCanvas(entry, slot, wear);
  const baseTex = configureTexture(new THREE.CanvasTexture(fallbackCanvas), true);
  textureCache.set(key, baseTex);

  if (customUrl) {
    imageLoader.load(
      customUrl,
      (loaded) => {
        configureTexture(loaded, true);
        // Copy loaded image onto existing texture object so bound materials update immediately
        baseTex.image = loaded.image;
        baseTex.needsUpdate = true;
        loaded.dispose();
      },
      undefined,
      (err) => {
        console.warn(`[Texture] Failed loading custom ${slot} for ${entry.title}:`, err);
      }
    );
  }

  return baseTex;
}

export function generatePreviewDataUrl(
  entry: VhsEntry,
  slot: TextureSlot,
  wear = 0.45
): string {
  if (entry.textures[slot]) return entry.textures[slot]!;
  return buildProceduralCanvas(entry, slot, wear).toDataURL('image/jpeg', 0.85);
}

export function invalidateEntryTextures(entryId: string): void {
  const prefixA = `custom:${entryId}:`;
  const prefixB = `proc:${entryId}:`;
  for (const [key, tex] of textureCache.entries()) {
    if (key.startsWith(prefixA) || key.startsWith(prefixB)) {
      tex.dispose();
      textureCache.delete(key);
    }
  }
}
