import { getMotion, type Motion } from './motion';
import type { MotionSettings, Star } from './types';

export type LayerMotion = Motion & { opacity: number };

function validateLayerCount(layerCount: number): void {
  if (!Number.isInteger(layerCount) || layerCount < 2 || layerCount > 24) {
    throw new RangeError('INVALID_LAYER_COUNT');
  }
}

function starNoise(index: number): number {
  let hash = Math.imul(index ^ 0x9e3779b9, 0x85ebca6b);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35);
  hash ^= hash >>> 16;
  return (hash >>> 0) / 0xffffffff;
}

export function assignStarLayers(
  stars: readonly Star[],
  layerCount: number,
  density = 1,
  scatter = 0,
): { indices: Uint8Array; counts: number[] } {
  validateLayerCount(layerCount);
  if (!Number.isFinite(density) || density <= 0 || density > 1) throw new RangeError('INVALID_STAR_DENSITY');
  if (!Number.isFinite(scatter) || scatter < 0 || scatter > 1) throw new RangeError('INVALID_DEPTH_SCATTER');
  const indices = new Uint8Array(stars.length);
  const counts = Array<number>(layerCount).fill(0);
  const order = Array.from({ length: stars.length }, (_, index) => index);
  order.sort((a, b) => stars[a].depth - stars[b].depth || a - b);

  // Stars below the density cut stay in layer 0, which moves with the background.
  const fixed = Math.round(order.length * (1 - density));
  const flying = order.length - fixed;
  if (scatter > 0) {
    // Mixing in per-star noise sends neighbours of similar brightness, like cluster members, to different layers.
    const key = (index: number) => (1 - scatter) * stars[index].depth + scatter * starNoise(index);
    const reordered = order.slice(fixed).sort((a, b) => key(a) - key(b) || a - b);
    order.splice(fixed, flying, ...reordered);
  }
  for (let rank = 0; rank < order.length; rank++) {
    const flyingRank = rank - fixed;
    const distance = flyingRank < 0 ? 0 : flying === 1 ? 0.5 : flyingRank / (flying - 1);
    const layer = Math.min(layerCount - 1, Math.floor(distance * distance * layerCount));
    indices[order[rank]] = layer;
    counts[layer]++;
  }

  return { indices, counts };
}

export function getFlightProgress(progress: number, smoothMotion: boolean): number {
  if (!Number.isFinite(progress)) throw new RangeError('INVALID_MOTION_PROGRESS');
  const time = Math.max(0, Math.min(1, progress));
  return smoothMotion ? time * time * (3 - 2 * time) : time;
}

export function getLayerMotions(
  progress: number,
  settings: MotionSettings,
): LayerMotion[] {
  const p = getFlightProgress(progress, settings.smoothMotion);
  const background = getMotion(p, settings);

  return Array.from({ length: settings.layerCount }, (_, index) => {
    const distance = index / (settings.layerCount - 1);
    const remaining =
      1 -
      1.25 *
        p *
        settings.speed *
        settings.starSpeed *
        settings.depth *
        distance *
        distance;
    const perspective = 1 / Math.max(0.06, remaining);
    return {
      scale: background.scale * perspective,
      angle: background.angle,
      opacity: Math.max(0, Math.min(1, (remaining - 0.06) / 0.16)),
    };
  });
}
