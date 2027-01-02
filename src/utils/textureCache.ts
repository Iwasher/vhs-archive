import * as THREE from 'three';
import { useEffect, useMemo, useState } from 'react';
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

export type TextureTier = 'shelf' | 'full';

interface CachedEntry {
  texture: THREE.Texture;
  tierLoaded: 'placeholder' | TextureTier;
  lastUsed: number;
}

interface QueueJob {
  key: string;
  priority: number; // higher runs sooner (full/focus = 10, shelf spine = 6, shelf front = 5)
  run: () => Promise<void>;
}

const MAX_CACHE_TEXTURES = 72;
const MAX_JOBS_PER_FRAME = 2;

const textureCache = new Map<string, CachedEntry>();
const listeners = new Map<string, Set<(tex: THREE.Texture) => void>>();
const pendingKeys = new Set<string>();
const loadQueue: QueueJob[] = [];
let rafScheduled = false;

let maxAnisotropy = 8;
let sharedCardboardRoughness: THREE.CanvasTexture | null = null;
let sharedPlasticRoughness: THREE.CanvasTexture | null = null;
let sharedCardboardBump: THREE.CanvasTexture | null = null;
let sharedPlasticBump: THREE.CanvasTexture | null = null;

function notifyTextureListeners(key: string, tex: THREE.Texture): void {
  const subs = listeners.get(key);
  if (!subs) return;
  for (const cb of subs) cb(tex);
}

function subscribeTexture(key: string, cb: (tex: THREE.Texture) => void): () => void {
  let subs = listeners.get(key);
  if (!subs) {
    subs = new Set();
    listeners.set(key, subs);
  }
  subs.add(cb);
  return () => {
    const current = listeners.get(key);
    if (!current) return;
    current.delete(cb);
    if (current.size === 0) listeners.delete(key);
  };
}

export function setRendererAnisotropy(gl: THREE.WebGLRenderer): void {
  maxAnisotropy = Math.min(16, gl.capabilities.getMaxAnisotropy() || 8);
  for (const item of textureCache.values()) {
    item.texture.anisotropy = maxAnisotropy;
    item.texture.needsUpdate = true;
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

function slotToWearSurface(slot: TextureSlot): WearSurface {
  if (slot === 'frontCover') return 'front';
  if (slot === 'backCover') return 'back';
  if (slot === 'spine') return 'spine';
  return 'cassette';
}

function slotDimensions(
  slot: TextureSlot,
  tier: TextureTier,
  mediaType: 'vhs' | 'cd' = 'vhs'
): [number, number] {
  if (mediaType === 'cd') {
    if (tier === 'shelf') {
      switch (slot) {
        case 'frontCover':
          return [440, 440];
        case 'backCover':
          return [506, 440];
        case 'spine':
          return [64, 512];
        case 'cassetteLabel':
          return [512, 512];
        case 'cassetteSpine':
          return [512, 128];
      }
    }
    switch (slot) {
      case 'frontCover':
        return [1024, 1024];
      case 'backCover':
        return [1180, 1024];
      case 'spine':
        return [96, 1024];
      case 'cassetteLabel':
        return [1024, 1024];
      case 'cassetteSpine':
        return [1024, 256];
    }
  }

  if (tier === 'shelf') {
    switch (slot) {
      case 'frontCover':
      case 'backCover':
        return [354, 640]; // crisp shelf-friendly resolution (~640px tall)
      case 'spine':
        return [89, 640];
      case 'cassetteLabel':
        return [512, 192];
      case 'cassetteSpine':
        return [512, 80];
    }
  }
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
 * Tiny instant zero-lag placeholder texture tinted with each tape/disc palette.primary & palette.secondary.
 */
function createPalettePlaceholder(primaryHex: string, secondaryHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 16);
  grad.addColorStop(0, primaryHex || '#2a2623');
  grad.addColorStop(1, secondaryHex || '#121110');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 16, 16);
  return configureTexture(new THREE.CanvasTexture(c), true) as THREE.CanvasTexture;
}

function buildProceduralCanvas(
  entry: VhsEntry,
  slot: TextureSlot,
  wear: number,
  tier: TextureTier = 'full'
): HTMLCanvasElement {
  const isCd = entry.mediaType === 'cd';
  const coverScale = isCd
    ? tier === 'shelf'
      ? 440 / 1024
      : 1
    : tier === 'shelf'
      ? 640 / 1880
      : 1;
  switch (slot) {
    case 'frontCover':
      return generateFrontCoverCanvas(entry, wear, coverScale);
    case 'backCover':
      return generateBackCoverCanvas(entry, wear, coverScale);
    case 'spine':
      return generateSpineCanvas(entry, wear, coverScale);
    case 'cassetteLabel':
      return generateCassetteLabelCanvas(entry);
    case 'cassetteSpine':
      return generateCassetteSpineCanvas(entry);
  }
}

function scaleCanvas(source: HTMLCanvasElement, w: number, h: number): HTMLCanvasElement {
  if (source.width === w && source.height === h) return source;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, w, h);
  return out;
}

/**
 * Decodes custom images off the main thread via createImageBitmap when supported,
 * resizing directly to target dimensions before uploading to WebGL with mipmaps.
 */
async function decodeAndCompositeCustom(
  url: string,
  entry: VhsEntry,
  slot: TextureSlot,
  wear: number,
  tier: TextureTier
): Promise<HTMLCanvasElement> {
  const mediaType = entry.mediaType === 'cd' ? 'cd' : 'vhs';
  const [w, h] = slotDimensions(slot, tier, mediaType);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const drawCoverFit = (src: CanvasImageSource, srcW: number, srcH: number) => {
    const imgRatio = srcW / Math.max(1, srcH);
    const targetRatio = w / h;
    let sx = 0;
    let sy = 0;
    let sw = srcW;
    let sh = srcH;
    if (imgRatio > targetRatio) {
      sw = srcH * targetRatio;
      sx = (srcW - sw) / 2;
    } else {
      sh = srcW / targetRatio;
      sy = (srcH - sh) / 2;
    }
    ctx.drawImage(src, sx, sy, sw, sh, 0, 0, w, h);
  };

  let decodedOffThread = false;
  if (typeof createImageBitmap === 'function' && !/\.svg(?:$|\?)/i.test(url)) {
    try {
      const resp = await fetch(url);
      if (resp.ok) {
        const blob = await resp.blob();
        const bitmap = await createImageBitmap(blob, {
          resizeHeight: h,
          resizeQuality: 'high',
        });
        drawCoverFit(bitmap, bitmap.width, bitmap.height);
        bitmap.close();
        decodedOffThread = true;
      }
    } catch {
      // Fallback cleanly to HTMLImageElement below
    }
  }

  if (!decodedOffThread) {
    await new Promise<void>((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        drawCoverFit(img, img.width, img.height);
        resolve();
      };
      img.onerror = (err) => reject(err);
      img.src = url;
    });
  }

  if (mediaType === 'cd') {
    if (slot === 'cassetteLabel') {
      // Carve crisp transparent outer circle + center stacking hub cutout so custom square art wraps cleanly onto a 3D CD!
      ctx.save();
      ctx.globalCompositeOperation = 'destination-in';
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, w * 0.486, 0, Math.PI * 2);
      ctx.arc(w / 2, h / 2, w * 0.165, 0, Math.PI * 2, true);
      ctx.fill();
      ctx.restore();
    }
    return canvas;
  }

  const wearStrength =
    slot === 'cassetteLabel' || slot === 'cassetteSpine' ? Math.min(0.35, wear) : wear;
  applyRealisticSlipcaseWear(
    ctx,
    w,
    h,
    slotToWearSurface(slot),
    simpleHash(`${entry.id}-${slot}`),
    wearStrength
  );

  return canvas;
}

function evictOldTexturesIfNeeded(): void {
  if (textureCache.size <= MAX_CACHE_TEXTURES) return;
  const sorted = [...textureCache.entries()].sort((a, b) => a[1].lastUsed - b[1].lastUsed);
  const toRemove = textureCache.size - MAX_CACHE_TEXTURES;
  for (let i = 0; i < toRemove; i++) {
    const [key, item] = sorted[i];
    if (listeners.has(key)) continue; // keep textures currently mounted in the scene
    item.texture.dispose();
    textureCache.delete(key);
  }
}

function scheduleQueueFlush(): void {
  if (rafScheduled || loadQueue.length === 0) return;
  rafScheduled = true;
  requestAnimationFrame(() => {
    rafScheduled = false;
    loadQueue.sort((a, b) => b.priority - a.priority);
    const batch = loadQueue.splice(0, MAX_JOBS_PER_FRAME);
    for (const job of batch) {
      pendingKeys.delete(job.key);
      void job.run();
    }
    if (loadQueue.length > 0) {
      scheduleQueueFlush();
    }
  });
}

function enqueueJob(key: string, priority: number, run: () => Promise<void>): void {
  if (pendingKeys.has(key)) {
    const existing = loadQueue.find((item) => item.key === key);
    if (existing && priority > existing.priority) {
      existing.priority = priority;
    }
    return;
  }
  pendingKeys.add(key);
  loadQueue.push({ key, priority, run });
  scheduleQueueFlush();
}

function buildSlotCacheKey(entry: VhsEntry, slot: TextureSlot, wear: number): string {
  const customUrl = entry.textures[slot];
  const wearKey = Math.round(wear * 10);
  const mType = entry.mediaType || 'vhs';
  const trackCount = entry.tracks?.length ?? 0;
  return customUrl
    ? `custom:${entry.id}:${mType}:${slot}:${customUrl}:${wearKey}`
    : `proc:${entry.id}:${mType}:${slot}:${entry.updatedAt}:${entry.title}:${entry.subtitle}:${entry.artist || ''}:${entry.year}:${entry.palette.primary}:${entry.palette.accent}:${trackCount}:${wearKey}`;
}

function buildFlapCacheKey(entry: VhsEntry, wear: number): string {
  const wearKey = Math.round(wear * 10);
  return `flap:${entry.id}:${entry.updatedAt}:${entry.title}:${entry.palette.primary}:${wearKey}`;
}

/**
 * Replaces the cached texture with a BRAND-NEW THREE.CanvasTexture sized to the decoded canvas.
 * Avoids WebGL2 immutable texStorage2D resize failure when upgrading from a 16x16 placeholder!
 */
function commitFreshTexture(
  cacheKey: string,
  canvas: HTMLCanvasElement,
  tier: TextureTier
): THREE.Texture {
  const prev = textureCache.get(cacheKey);
  const freshTex = configureTexture(new THREE.CanvasTexture(canvas), true);
  textureCache.set(cacheKey, {
    texture: freshTex,
    tierLoaded: tier,
    lastUsed: performance.now(),
  });
  notifyTextureListeners(cacheKey, freshTex);
  // Dispose previous placeholder/low-tier texture on the next frame after React rebinds
  if (prev && prev.texture !== freshTex) {
    requestAnimationFrame(() => prev.texture.dispose());
  }
  return freshTex;
}

/**
 * Non-blocking async & lazy VHS/CD texture getter.
 * Immediately returns the current cached texture (starting as a 16x16 palette placeholder)
 * and queues a staggered requestAnimationFrame job when upgrades are needed.
 */
export function getVhsSlotTexture(
  entry: VhsEntry,
  slot: TextureSlot,
  wear = 0.72,
  tier: TextureTier = 'full',
  shouldLoad = true,
  priorityBoost = 0
): THREE.Texture {
  const customUrl = entry.textures[slot];
  const cacheKey = buildSlotCacheKey(entry, slot, wear);
  const mediaType = entry.mediaType === 'cd' ? 'cd' : 'vhs';

  let cached = textureCache.get(cacheKey);
  if (!cached) {
    const placeholder = createPalettePlaceholder(entry.palette.primary, entry.palette.secondary);
    cached = {
      texture: placeholder,
      tierLoaded: 'placeholder',
      lastUsed: performance.now(),
    };
    textureCache.set(cacheKey, cached);
    evictOldTexturesIfNeeded();
  } else {
    cached.lastUsed = performance.now();
  }

  const needsUpgrade =
    shouldLoad &&
    (cached.tierLoaded === 'placeholder' || (tier === 'full' && cached.tierLoaded === 'shelf'));

  if (needsUpgrade) {
    const jobKey = `${cacheKey}:${tier}`;
    const priority =
      (tier === 'full' ? 20 : slot === 'spine' ? 8 : slot === 'frontCover' ? 6 : 2) +
      priorityBoost;

    enqueueJob(jobKey, priority, async () => {
      try {
        const current = textureCache.get(cacheKey);
        if (!current) return;
        if (
          current.tierLoaded === 'full' ||
          (tier === 'shelf' && current.tierLoaded === 'shelf')
        ) {
          return;
        }

        let finalCanvas: HTMLCanvasElement;
        if (customUrl) {
          finalCanvas = await decodeAndCompositeCustom(customUrl, entry, slot, wear, tier);
        } else {
          const [w, h] = slotDimensions(slot, tier, mediaType);
          const rawCanvas = buildProceduralCanvas(entry, slot, wear, tier);
          finalCanvas = scaleCanvas(rawCanvas, w, h);
        }

        if (!textureCache.has(cacheKey)) return;
        commitFreshTexture(cacheKey, finalCanvas, tier);
      } catch (err) {
        console.warn(`[Texture] Failed async load (${slot}, ${tier}) for ${entry.title}:`, err);
      }
    });
  }

  return cached.texture;
}

export function useVhsSlotTexture(
  entry: VhsEntry,
  slot: TextureSlot,
  wear = 0.72,
  tier: TextureTier = 'full',
  shouldLoad = true,
  priorityBoost = 0
): THREE.Texture {
  const cacheKey = useMemo(
    () => buildSlotCacheKey(entry, slot, wear),
    [
      entry.id,
      entry.mediaType,
      entry.textures[slot],
      entry.updatedAt,
      entry.title,
      entry.subtitle,
      entry.artist,
      entry.year,
      entry.tracks?.length,
      entry.palette.primary,
      entry.palette.accent,
      slot,
      wear,
    ]
  );

  const [tex, setTex] = useState<THREE.Texture>(() =>
    getVhsSlotTexture(entry, slot, wear, tier, shouldLoad, priorityBoost)
  );

  useEffect(() => {
    const current = getVhsSlotTexture(entry, slot, wear, tier, shouldLoad, priorityBoost);
    setTex((prev) => (prev === current ? prev : current));
    return subscribeTexture(cacheKey, (nextTex) => {
      setTex(nextTex);
    });
  }, [cacheKey, tier, shouldLoad, priorityBoost, entry, slot, wear]);

  return tex;
}

export function getVhsTopFlapTexture(
  entry: VhsEntry,
  wear = 0.72,
  shouldLoad = true
): THREE.Texture {
  const key = buildFlapCacheKey(entry, wear);
  let cached = textureCache.get(key);
  if (!cached) {
    const placeholder = createPalettePlaceholder(entry.palette.primary, entry.palette.secondary);
    cached = {
      texture: placeholder,
      tierLoaded: 'placeholder',
      lastUsed: performance.now(),
    };
    textureCache.set(key, cached);
    evictOldTexturesIfNeeded();
  } else {
    cached.lastUsed = performance.now();
  }

  if (shouldLoad && cached.tierLoaded === 'placeholder') {
    enqueueJob(`${key}:full`, 4, async () => {
      const current = textureCache.get(key);
      if (!current || current.tierLoaded !== 'placeholder') return;
      const canvas = generateTopFlapCanvas(entry, wear);
      commitFreshTexture(key, canvas, 'full');
    });
  }

  return cached.texture;
}

export function useVhsTopFlapTexture(
  entry: VhsEntry,
  wear = 0.72,
  shouldLoad = true
): THREE.Texture {
  const cacheKey = useMemo(
    () => buildFlapCacheKey(entry, wear),
    [entry.id, entry.updatedAt, entry.title, entry.palette.primary, wear]
  );

  const [tex, setTex] = useState<THREE.Texture>(() =>
    getVhsTopFlapTexture(entry, wear, shouldLoad)
  );

  useEffect(() => {
    const current = getVhsTopFlapTexture(entry, wear, shouldLoad);
    setTex((prev) => (prev === current ? prev : current));
    return subscribeTexture(cacheKey, (nextTex) => {
      setTex(nextTex);
    });
  }, [cacheKey, shouldLoad, entry, wear]);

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
  for (const [key, item] of textureCache.entries()) {
    if (key.startsWith(prefixA) || key.startsWith(prefixB) || key.startsWith(prefixC)) {
      item.texture.dispose();
      textureCache.delete(key);
    }
  }
}

/**
 * Dispose unused full-resolution textures (backCover, flap, cassette labels, unmounted full front)
 * after exiting Focus Mode so VRAM stays bounded without touching active shelf RowItems.
 */
export function releaseFocusEntryTextures(entryId: string): void {
  const prefixA = `custom:${entryId}:`;
  const prefixB = `proc:${entryId}:`;
  const prefixC = `flap:${entryId}:`;
  for (const [key, item] of textureCache.entries()) {
    if (!key.startsWith(prefixA) && !key.startsWith(prefixB) && !key.startsWith(prefixC)) continue;
    if (item.tierLoaded !== 'full') continue;
    if (listeners.has(key)) continue;
    item.texture.dispose();
    textureCache.delete(key);
  }
}
