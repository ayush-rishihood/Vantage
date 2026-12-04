import React, { useEffect, useRef } from 'react';
import type { ThemeMode } from '../types/vantage';

interface ThemeBackdropProps {
  theme: ThemeMode;
}

interface LiquidPlume {
  cx: number;
  cy: number;
  baseRadius: number;
  angle: number;
  angularSpeed: number;
  driftX: number;
  driftY: number;
  phase: number;
  color: string;
  alpha: number;
  lobes: number;
}

interface IceCrack {
  points: { x: number; y: number }[];
  branches: { startIdx: number; pts: { x: number; y: number }[] }[];
  progress: number; // 0 -> 1 (fracture) -> 2 (repair/fade)
  speed: number;
  delay: number;
}

function generateCrack(width: number, height: number): IceCrack {
  const startX = width * (0.12 + Math.random() * 0.76);
  const startY = height * (0.12 + Math.random() * 0.76);
  let angle = Math.random() * Math.PI * 2;
  const segCount = 6 + Math.floor(Math.random() * 5);
  const points: { x: number; y: number }[] = [{ x: startX, y: startY }];

  let cx = startX;
  let cy = startY;
  for (let i = 0; i < segCount; i++) {
    angle += (Math.random() - 0.5) * 0.65;
    const len = 24 + Math.random() * 36;
    cx += Math.cos(angle) * len;
    cy += Math.sin(angle) * len;
    points.push({ x: cx, y: cy });
  }

  const branches: { startIdx: number; pts: { x: number; y: number }[] }[] = [];
  for (let b = 0; b < 2; b++) {
    const startIdx = 1 + Math.floor(Math.random() * Math.max(1, points.length - 2));
    const origin = points[startIdx];
    let bAngle = angle + (b === 0 ? 0.65 : -0.7);
    const bPts = [{ x: origin.x, y: origin.y }];
    let bx = origin.x;
    let by = origin.y;
    for (let j = 0; j < 3; j++) {
      bAngle += (Math.random() - 0.5) * 0.45;
      const len = 18 + Math.random() * 24;
      bx += Math.cos(bAngle) * len;
      by += Math.sin(bAngle) * len;
      bPts.push({ x: bx, y: by });
    }
    branches.push({ startIdx, pts: bPts });
  }

  return {
    points,
    branches,
    progress: 0,
    speed: 0.0022 + Math.random() * 0.0014,
    delay: Math.floor(Math.random() * 140),
  };
}

/**
 * Full-viewport GPU-isolated HTML5 <canvas> backdrop:
 * - "sumi" (Glacier Glass): Pale blue liquid plumes + calm ice fracture & repair cracks + subtle pointer ripple
 * - "portal" (Obsidian Lava): Volcanic #05060B base + slow magma currents (crimson, ember, violet, indigo) + Vantage V watermark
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
    let pointerX = width * 0.5;
    let pointerY = height * 0.5;
    let smoothX = pointerX;
    let smoothY = pointerY;
    let rippleAlpha = 0;

    const syncSize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    syncSize();
    window.addEventListener('resize', syncSize);

    const onPointerMove = (e: PointerEvent) => {
      pointerX = e.clientX;
      pointerY = e.clientY;
      rippleAlpha = Math.min(0.18, rippleAlpha + 0.04);
    };
    if (!prefersReducedMotion) {
      window.addEventListener('pointermove', onPointerMove, { passive: true });
    }

    const glacierPalette = [
      'rgba(219, 234, 254, 1)',
      'rgba(147, 197, 253, 1)',
      'rgba(96, 165, 250, 1)',
      'rgba(59, 130, 246, 1)',
      'rgba(29, 78, 216, 1)',
    ];

    const lavaPalette = [
      'rgba(159, 18, 57, 1)',   // deep crimson
      'rgba(194, 65, 12, 1)',   // ember orange
      'rgba(109, 40, 217, 1)',  // muted violet
      'rgba(55, 48, 163, 1)',   // deep indigo
      'rgba(37, 99, 235, 1)',   // cool obsidian edge blue
    ];

    const plumes: LiquidPlume[] = Array.from({ length: 8 }, (_, idx) => ({
      cx: ((idx % 4) + 0.5) * (width / 4),
      cy: (Math.floor(idx / 4) + 0.5) * (height / 2),
      baseRadius: Math.min(width, height) * (0.2 + (idx % 3) * 0.07),
      angle: (idx * Math.PI) / 4,
      angularSpeed: (idx % 2 === 0 ? 1 : -1) * (0.0018 + (idx % 3) * 0.0007),
      driftX: (Math.random() - 0.5) * 0.2,
      driftY: (Math.random() - 0.5) * 0.16,
      phase: idx * 1.15,
      color:
        theme === 'sumi'
          ? glacierPalette[idx % glacierPalette.length]
          : lavaPalette[idx % lavaPalette.length],
      alpha: theme === 'sumi' ? 0.075 + (idx % 3) * 0.035 : 0.09 + (idx % 3) * 0.035,
      lobes: 3 + (idx % 3),
    }));

    const cracks: IceCrack[] =
      theme === 'sumi'
        ? Array.from({ length: 5 }, (_, i) => {
            const c = generateCrack(width, height);
            c.progress = prefersReducedMotion ? 0.75 : i * 0.35;
            c.delay = prefersReducedMotion ? 0 : i * 40;
            return c;
          })
        : [];

    const drawPartialPolyline = (
      pts: { x: number; y: number }[],
      ratio: number,
      reverseFromStart: boolean
    ) => {
      if (pts.length < 2 || ratio <= 0) return;
      const totalSegs = pts.length - 1;
      const clamped = Math.max(0, Math.min(1, ratio));

      ctx.beginPath();
      if (!reverseFromStart) {
        const exact = clamped * totalSegs;
        const fullSegs = Math.floor(exact);
        const rem = exact - fullSegs;
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i <= fullSegs; i++) {
          ctx.lineTo(pts[i].x, pts[i].y);
        }
        if (fullSegs < totalSegs && rem > 0) {
          const p0 = pts[fullSegs];
          const p1 = pts[fullSegs + 1];
          ctx.lineTo(p0.x + (p1.x - p0.x) * rem, p0.y + (p1.y - p0.y) * rem);
        }
      } else {
        // Repairing: fades from tip back toward origin smoothly
        const exact = clamped * totalSegs;
        const fullSegs = Math.floor(exact);
        const rem = exact - fullSegs;
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i <= fullSegs; i++) {
          ctx.lineTo(pts[i].x, pts[i].y);
        }
        if (fullSegs < totalSegs && rem > 0) {
          const p0 = pts[fullSegs];
          const p1 = pts[fullSegs + 1];
          ctx.lineTo(p0.x + (p1.x - p0.x) * rem, p0.y + (p1.y - p0.y) * rem);
        }
      }
      ctx.stroke();
    };

    let tick = 0;

    const drawFrame = () => {
      ctx.clearRect(0, 0, width, height);

      if (!prefersReducedMotion) {
        smoothX += (pointerX - smoothX) * 0.05;
        smoothY += (pointerY - smoothY) * 0.05;
        rippleAlpha *= 0.96;
      }

      const parallaxX = prefersReducedMotion ? 0 : (smoothX / Math.max(1, width) - 0.5) * 16;
      const parallaxY = prefersReducedMotion ? 0 : (smoothY / Math.max(1, height) - 0.5) * 16;

      // 1. Liquid / Magma Plumes
      for (const s of plumes) {
        if (!prefersReducedMotion) {
          s.angle += s.angularSpeed;
          s.phase += 0.006;
          s.cx += s.driftX + Math.sin(s.phase) * 0.22;
          s.cy += s.driftY + Math.cos(s.phase * 0.8) * 0.2;

          if (s.cx < -s.baseRadius) s.cx = width + s.baseRadius;
          if (s.cx > width + s.baseRadius) s.cx = -s.baseRadius;
          if (s.cy < -s.baseRadius) s.cy = height + s.baseRadius;
          if (s.cy > height + s.baseRadius) s.cy = -s.baseRadius;
        }

        const r = s.baseRadius * (1 + Math.sin(s.phase * 0.65) * 0.09);

        ctx.save();
        ctx.translate(s.cx + parallaxX * 0.5, s.cy + parallaxY * 0.5);
        ctx.rotate(s.angle);

        const grad = ctx.createRadialGradient(0, 0, r * 0.08, 0, 0, r * 1.25);
        grad.addColorStop(0, s.color.replace(', 1)', `, ${s.alpha})`));
        grad.addColorStop(0.55, s.color.replace(', 1)', `, ${s.alpha * 0.45})`));
        grad.addColorStop(1, s.color.replace(', 1)', ', 0)'));

        ctx.fillStyle = grad;
        ctx.beginPath();
        const steps = 42;
        for (let i = 0; i <= steps; i++) {
          const theta = (i / steps) * Math.PI * 2;
          const wave =
            1 +
            0.18 * Math.sin(theta * s.lobes + s.phase) +
            0.08 * Math.cos(theta * (s.lobes + 2) - s.phase * 1.2);
          const px = Math.cos(theta) * r * wave;
          const py = Math.sin(theta) * r * wave * 0.85;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // 2. Light Mode: Glacier Glass Ice Fracture & Repair
      if (theme === 'sumi') {
        for (let i = 0; i < cracks.length; i++) {
          const c = cracks[i];
          if (!prefersReducedMotion) {
            if (c.delay > 0) {
              c.delay -= 1;
              continue;
            }
            c.progress += c.speed;
            if (c.progress >= 2.15) {
              cracks[i] = generateCrack(width, height);
              continue;
            }
          }

          const isRepairing = c.progress > 1;
          const drawRatio = isRepairing ? Math.max(0, 2 - c.progress) : Math.min(1, c.progress);
          const fade = isRepairing ? Math.max(0, 2 - c.progress) : Math.min(1, c.progress * 2);

          if (drawRatio <= 0 || fade <= 0.01) continue;

          ctx.save();
          ctx.translate(parallaxX * 0.25, parallaxY * 0.25);
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';

          // Icy specular edge highlight
          ctx.strokeStyle = `rgba(147, 197, 253, ${0.42 * fade})`;
          ctx.lineWidth = 2.2;
          drawPartialPolyline(c.points, drawRatio, isRepairing);

          // Crisp glass fracture hairline
          ctx.strokeStyle = `rgba(37, 99, 235, ${0.22 * fade})`;
          ctx.lineWidth = 0.9;
          drawPartialPolyline(c.points, drawRatio, isRepairing);

          for (const br of c.branches) {
            const branchRatio = Math.max(0, (drawRatio - br.startIdx / c.points.length) * 1.5);
            if (branchRatio > 0) {
              ctx.strokeStyle = `rgba(147, 197, 253, ${0.32 * fade})`;
              ctx.lineWidth = 1.4;
              drawPartialPolyline(br.pts, Math.min(1, branchRatio), isRepairing);
            }
          }
          ctx.restore();
        }

        // Subtle localized pointer refraction ripple
        if (!prefersReducedMotion && rippleAlpha > 0.01) {
          const rg = ctx.createRadialGradient(smoothX, smoothY, 4, smoothX, smoothY, 120);
          rg.addColorStop(0, `rgba(96, 165, 250, ${rippleAlpha * 0.45})`);
          rg.addColorStop(1, 'rgba(96, 165, 250, 0)');
          ctx.fillStyle = rg;
          ctx.beginPath();
          ctx.arc(smoothX, smoothY, 120, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 3. Dark Mode: Obsidian Lava subtle refracted ring
      if (theme === 'portal') {
        const cx = width * 0.5 + parallaxX * 0.3;
        const cy = height * 0.48 + parallaxY * 0.3;
        const portalR = Math.min(width, height) * 0.31;

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(tick * 0.0018);
        ctx.strokeStyle = 'rgba(96, 165, 250, 0.1)';
        ctx.lineWidth = 1.3;
        ctx.setLineDash([20, 14]);
        ctx.beginPath();
        ctx.arc(0, 0, portalR, 0, Math.PI * 2);
        ctx.stroke();

        ctx.rotate(-tick * 0.003);
        ctx.strokeStyle = 'rgba(194, 65, 12, 0.11)';
        ctx.setLineDash([10, 18]);
        ctx.beginPath();
        ctx.arc(0, 0, portalR * 0.78, 0, Math.PI * 2);
        ctx.stroke();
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

      {theme === 'portal' && (
        <>
          <div
            className="absolute inset-0 opacity-[0.03]"
            style={{
              backgroundImage:
                'linear-gradient(to right, #94a3b8 1px, transparent 1px), linear-gradient(to bottom, #94a3b8 1px, transparent 1px)',
              backgroundSize: '48px 48px',
            }}
          />
          <div className="absolute inset-0 flex items-center justify-center opacity-[0.08]">
            <svg
              width="240"
              height="240"
              viewBox="0 0 120 120"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path d="M14 22L54 40L39 46L62 88L50 100L14 22Z" fill="#F8FAFC" />
              <path d="M106 22L66 40L81 46L58 88L69 79L106 22Z" fill="#60A5FA" />
            </svg>
          </div>
        </>
      )}
    </div>
  );
};
