import React, { useEffect, useRef } from 'react';
import type { ThemeMode } from '../types/vantage';

interface ThemeBackdropProps {
  theme: ThemeMode;
}

interface Point {
  x: number;
  y: number;
}

interface GlassShard {
  id: number;
  seed: Point;
  centroid: Point;
  vertices: Point[];
  localVertices: Point[];
  tiltAngle: number;
  phase: number;
  driftVec: Point;
  rotDir: number;
  tintMix: number;
}

interface FractureWave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  speed: number;
  bandWidth: number;
  intensity: number;
}

/**
 * Clips a convex polygon against the half-plane closer to `a` than `b`
 * (perpendicular bisector between Voronoi seeds `a` and `b`).
 */
function clipPolygonByBisector(poly: Point[], a: Point, b: Point): Point[] {
  if (poly.length === 0) return poly;
  const mx = (a.x + b.x) * 0.5;
  const my = (a.y + b.y) * 0.5;
  const nx = b.x - a.x;
  const ny = b.y - a.y;

  const isInside = (p: Point) => (p.x - mx) * nx + (p.y - my) * ny <= 0;

  const intersect = (p1: Point, p2: Point): Point => {
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const denom = dx * nx + dy * ny;
    if (Math.abs(denom) < 1e-6) return p1;
    const t = ((mx - p1.x) * nx + (my - p1.y) * ny) / denom;
    return { x: p1.x + dx * t, y: p1.y + dy * t };
  };

  const out: Point[] = [];
  for (let i = 0; i < poly.length; i++) {
    const curr = poly[i];
    const prev = poly[(i + poly.length - 1) % poly.length];
    const currIn = isInside(curr);
    const prevIn = isInside(prev);
    if (currIn) {
      if (!prevIn) out.push(intersect(prev, curr));
      out.push(curr);
    } else if (prevIn) {
      out.push(intersect(prev, curr));
    }
  }
  return out;
}

function buildVoronoiShards(width: number, height: number): GlassShard[] {
  const cols = width < 640 ? 4 : width < 1100 ? 6 : 7;
  const rows = height < 640 ? 4 : 5;
  const cellW = width / cols;
  const cellH = height / rows;

  const seeds: Point[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      seeds.push({
        x: (c + 0.18 + Math.random() * 0.64) * cellW,
        y: (r + 0.18 + Math.random() * 0.64) * cellH,
      });
    }
  }

  const pad = 24;
  const bounds: Point[] = [
    { x: -pad, y: -pad },
    { x: width + pad, y: -pad },
    { x: width + pad, y: height + pad },
    { x: -pad, y: height + pad },
  ];

  const shards: GlassShard[] = [];
  for (let i = 0; i < seeds.length; i++) {
    const s = seeds[i];
    let poly = bounds;
    for (let j = 0; j < seeds.length; j++) {
      if (i === j) continue;
      poly = clipPolygonByBisector(poly, s, seeds[j]);
      if (poly.length < 3) break;
    }
    if (poly.length < 3) continue;

    let cx = 0;
    let cy = 0;
    for (const p of poly) {
      cx += p.x;
      cy += p.y;
    }
    cx /= poly.length;
    cy /= poly.length;

    const localVertices = poly.map((p) => ({ x: p.x - cx, y: p.y - cy }));
    const angle = Math.atan2(cy - height * 0.5, cx - width * 0.5);

    shards.push({
      id: i,
      seed: s,
      centroid: { x: cx, y: cy },
      vertices: poly,
      localVertices,
      tiltAngle: Math.random() * Math.PI * 2,
      phase: Math.random() * Math.PI * 2,
      driftVec: { x: Math.cos(angle), y: Math.sin(angle) },
      rotDir: Math.random() > 0.5 ? 1 : -1,
      tintMix: Math.random(),
    });
  }
  return shards;
}

function createFractureWave(width: number, height: number, x?: number, y?: number): FractureWave {
  const ox = x ?? width * (0.15 + Math.random() * 0.7);
  const oy = y ?? height * (0.15 + Math.random() * 0.7);
  return {
    x: ox,
    y: oy,
    radius: 0,
    maxRadius: Math.hypot(width, height) * 0.92,
    speed: 3.1 + Math.random() * 1.4,
    bandWidth: Math.min(width, height) * 0.24,
    intensity: 1,
  };
}

/**
 * Full-viewport GPU-isolated HTML5 <canvas> backdrop:
 * Frosted Voronoi Glass Mosaic with dynamic breaking & self-repairing waves.
 * - "sumi": Ice-white & pale glacier-blue bevelled glass plates
 * - "portal": Smoked obsidian-slate glass plates with sapphire/ember seam luminescence
 */
export const ThemeBackdrop: React.FC<ThemeBackdropProps> = ({ theme }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

    let animId: number | null = null;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let shards = buildVoronoiShards(width, height);
    let pointerX = width * 0.5;
    let pointerY = height * 0.45;
    let smoothX = pointerX;
    let smoothY = pointerY;
    let pointerGlow = 0;

    const waves: FractureWave[] = prefersReducedMotion
      ? []
      : [
          createFractureWave(width, height, width * 0.35, height * 0.4),
          {
            ...createFractureWave(width, height, width * 0.72, height * 0.65),
            radius: Math.min(width, height) * 0.35,
          },
        ];

    const syncSize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      shards = buildVoronoiShards(width, height);
    };
    syncSize();
    window.addEventListener('resize', syncSize);

    let lastWaveFromPointer = 0;
    const onPointerMove = (e: PointerEvent) => {
      pointerX = e.clientX;
      pointerY = e.clientY;
      pointerGlow = Math.min(1, pointerGlow + 0.25);
    };
    const onPointerDown = (e: PointerEvent) => {
      const now = performance.now();
      if (!prefersReducedMotion && now - lastWaveFromPointer > 450) {
        lastWaveFromPointer = now;
        waves.push(createFractureWave(width, height, e.clientX, e.clientY));
        if (waves.length > 4) waves.shift();
      }
    };

    if (!prefersReducedMotion) {
      window.addEventListener('pointermove', onPointerMove, { passive: true });
      window.addEventListener('pointerdown', onPointerDown, { passive: true });
    }

    let tick = 0;

    const drawFrame = () => {
      const isDark = theme === 'portal';

      // Base luminous under-layer (visible through seams when glass breaks)
      const baseGrad = ctx.createLinearGradient(0, 0, width, height);
      if (isDark) {
        baseGrad.addColorStop(0, '#040711');
        baseGrad.addColorStop(0.5, '#091124');
        baseGrad.addColorStop(1, '#060914');
      } else {
        baseGrad.addColorStop(0, '#e3efff');
        baseGrad.addColorStop(0.5, '#f2f7ff');
        baseGrad.addColorStop(1, '#dcebff');
      }
      ctx.fillStyle = baseGrad;
      ctx.fillRect(0, 0, width, height);

      if (!prefersReducedMotion) {
        smoothX += (pointerX - smoothX) * 0.07;
        smoothY += (pointerY - smoothY) * 0.07;
        pointerGlow *= 0.96;

        // Advance fracture-and-repair waves
        for (let i = waves.length - 1; i >= 0; i--) {
          waves[i].radius += waves[i].speed;
          if (waves[i].radius > waves[i].maxRadius + waves[i].bandWidth) {
            waves.splice(i, 1);
          }
        }
        if (waves.length < 2 && tick % 160 === 0) {
          waves.push(createFractureWave(width, height));
        }
      }

      // Soft ambient light behind glass
      const ambGrad = ctx.createRadialGradient(
        smoothX,
        smoothY,
        12,
        smoothX,
        smoothY,
        Math.max(width, height) * 0.48
      );
      if (isDark) {
        ambGrad.addColorStop(0, `rgba(59, 130, 246, ${0.22 + pointerGlow * 0.14})`);
        ambGrad.addColorStop(0.5, 'rgba(99, 102, 241, 0.08)');
        ambGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      } else {
        ambGrad.addColorStop(0, `rgba(255, 255, 255, ${0.9 + pointerGlow * 0.1})`);
        ambGrad.addColorStop(0.45, 'rgba(147, 197, 253, 0.35)');
        ambGrad.addColorStop(1, 'rgba(191, 219, 254, 0)');
      }
      ctx.fillStyle = ambGrad;
      ctx.fillRect(0, 0, width, height);

      // Draw each Voronoi glass plate with break -> drift -> heal motion
      for (const shard of shards) {
        let breakAmount = 0;
        let healGlint = 0;
        let pushX = 0;
        let pushY = 0;

        if (!prefersReducedMotion) {
          for (const w of waves) {
            const dx = shard.centroid.x - w.x;
            const dy = shard.centroid.y - w.y;
            const dist = Math.hypot(dx, dy);
            const delta = dist - w.radius;

            // Active break & repair envelope around wave front
            if (Math.abs(delta) < w.bandWidth) {
              const norm = Math.cos((delta / w.bandWidth) * (Math.PI * 0.5));
              const energy = Math.max(0, norm * norm) * w.intensity;
              if (energy > breakAmount) {
                breakAmount = energy;
                const inv = dist > 1 ? 1 / dist : 0;
                pushX = dx * inv;
                pushY = dy * inv;
              }
              // Trailing edge = healing shimmer
              if (delta < -w.bandWidth * 0.25) {
                healGlint = Math.max(healGlint, energy * 1.15);
              }
            }
          }

          // Pointer proximity gently fractures/tilts nearby glass
          const pdx = shard.centroid.x - smoothX;
          const pdy = shard.centroid.y - smoothY;
          const pDist = Math.hypot(pdx, pdy);
          const pRange = 170;
          if (pDist < pRange) {
            const pFactor = (1 - pDist / pRange) * (0.28 + pointerGlow * 0.45);
            if (pFactor > breakAmount) {
              breakAmount = pFactor;
              const inv = pDist > 1 ? 1 / pDist : 0;
              pushX = pdx * inv;
              pushY = pdy * inv;
            }
          }
        }

        const breathe = prefersReducedMotion ? 0 : Math.sin(tick * 0.015 + shard.phase) * 0.5;
        const scale = 1 - breakAmount * 0.055;
        const offsetX = pushX * breakAmount * 9;
        const offsetY = pushY * breakAmount * 9 + breathe;
        const rot = shard.rotDir * breakAmount * 0.028;

        ctx.save();
        ctx.translate(shard.centroid.x + offsetX, shard.centroid.y + offsetY);
        ctx.rotate(rot);
        ctx.scale(scale, scale);

        ctx.beginPath();
        const lv = shard.localVertices;
        ctx.moveTo(lv[0].x, lv[0].y);
        for (let k = 1; k < lv.length; k++) {
          ctx.lineTo(lv[k].x, lv[k].y);
        }
        ctx.closePath();

        // Frosted bevelled glass fill
        const angle = shard.tiltAngle + (prefersReducedMotion ? 0 : tick * 0.002 * shard.rotDir);
        const gx = Math.cos(angle) * 90;
        const gy = Math.sin(angle) * 90;
        const plateGrad = ctx.createLinearGradient(-gx, -gy, gx, gy);

        if (isDark) {
          const baseAlpha = 0.72 + shard.tintMix * 0.14;
          plateGrad.addColorStop(0, `rgba(22, 30, 52, ${baseAlpha})`);
          plateGrad.addColorStop(0.55, `rgba(13, 18, 34, ${baseAlpha})`);
          plateGrad.addColorStop(1, `rgba(30, 41, 72, ${baseAlpha * 0.92})`);
        } else {
          const sheen = 0.78 + shard.tintMix * 0.16;
          plateGrad.addColorStop(0, `rgba(255, 255, 255, ${sheen})`);
          plateGrad.addColorStop(0.52, `rgba(236, 245, 255, ${sheen * 0.92})`);
          plateGrad.addColorStop(1, `rgba(205, 226, 252, ${sheen * 0.88})`);
        }
        ctx.fillStyle = plateGrad;
        ctx.fill();

        // Outer glass bevel + fracture luminescence
        ctx.lineJoin = 'round';
        if (isDark) {
          ctx.strokeStyle = `rgba(147, 197, 253, ${0.14 + breakAmount * 0.45 + healGlint * 0.3})`;
          ctx.lineWidth = 1.2 + breakAmount * 1.4;
          ctx.stroke();

          ctx.strokeStyle = `rgba(255, 255, 255, ${0.06 + healGlint * 0.25})`;
          ctx.lineWidth = 0.7;
          ctx.stroke();
        } else {
          // Soft blue shadow bevel
          ctx.strokeStyle = `rgba(148, 184, 232, ${0.42 + breakAmount * 0.38})`;
          ctx.lineWidth = 1.8 + breakAmount * 1.6;
          ctx.stroke();

          // Crisp white specular edge
          ctx.strokeStyle = `rgba(255, 255, 255, ${0.88 + healGlint * 0.12})`;
          ctx.lineWidth = 1.05;
          ctx.stroke();
        }

        ctx.restore();
      }

      tick += 1;
    };

    const loop = () => {
      if (document.hidden) {
        animId = null;
        return;
      }
      drawFrame();
      if (!prefersReducedMotion) {
        animId = requestAnimationFrame(loop);
      }
    };

    const onVisibilityChange = () => {
      if (!document.hidden && !prefersReducedMotion && animId === null) {
        animId = requestAnimationFrame(loop);
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    drawFrame();
    if (!prefersReducedMotion) {
      animId = requestAnimationFrame(loop);
    }

    return () => {
      window.removeEventListener('resize', syncSize);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (animId !== null) cancelAnimationFrame(animId);
    };
  }, [theme]);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden z-0">
      <canvas
        ref={canvasRef}
        data-testid="vantage-ink-canvas"
        className="absolute inset-0 h-full w-full"
      />
    </div>
  );
};
