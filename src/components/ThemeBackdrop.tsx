import React, { useEffect, useRef } from 'react';
import type { ThemeMode } from '../types/vantage';

interface ThemeBackdropProps {
  theme: ThemeMode;
}

interface FloatingPetal {
  x: number;
  y: number;
  size: number;
  vx: number;
  vy: number;
  rot: number;
  vRot: number;
  swayPhase: number;
  alpha: number;
}

function createPetal(width: number, height: number, randomY = false): FloatingPetal {
  return {
    x: Math.random() * width,
    y: randomY ? Math.random() * height : -20 - Math.random() * 80,
    size: 4 + Math.random() * 4.5,
    vx: 0.18 + Math.random() * 0.28,
    vy: 0.25 + Math.random() * 0.32,
    rot: Math.random() * Math.PI * 2,
    vRot: (Math.random() - 0.5) * 0.012,
    swayPhase: Math.random() * Math.PI * 2,
    alpha: 0.18 + Math.random() * 0.22,
  };
}

/**
 * Minimalist Japanese Sumi-e (墨絵) & Ma (間) backdrop:
 * - "sumi": Warm Washi paper tone, soft Sansui mist ridges, hand-brushed Enso circle,
 *           tiny crimson Hanko seal accent, and sparse drifting sakura petals.
 * - "portal": Deep indigo-sumi night sky, silver-ink Enso, moonlit mountain mist, and calm motes.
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

    const petals: FloatingPetal[] = Array.from({ length: 9 }, () =>
      createPetal(width, height, true)
    );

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
    };
    if (!prefersReducedMotion) {
      window.addEventListener('pointermove', onPointerMove, { passive: true });
    }

    let tick = 0;

    const drawMountainLayer = (
      baseY: number,
      amp: number,
      freq: number,
      phase: number,
      fillStyle: string,
      parallaxOffset: number
    ) => {
      ctx.beginPath();
      ctx.moveTo(0, height);
      const step = Math.max(18, Math.floor(width / 48));
      for (let x = 0; x <= width + step; x += step) {
        const nx = (x + parallaxOffset) * freq;
        const y =
          baseY -
          Math.sin(nx + phase) * amp -
          Math.sin(nx * 2.1 - phase * 0.7) * (amp * 0.42) -
          Math.cos(nx * 0.55 + phase * 1.3) * (amp * 0.35);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(width, height);
      ctx.closePath();
      ctx.fillStyle = fillStyle;
      ctx.fill();
    };

    const drawEnso = (cx: number, cy: number, radius: number, isDark: boolean) => {
      const breathe = prefersReducedMotion ? 0 : Math.sin(tick * 0.008) * 0.012;
      const r = radius * (1 + breathe);
      const startAngle = -Math.PI * 0.72;
      const endAngle = Math.PI * 1.12;
      const segments = 90;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.lineCap = 'round';

      // Soft ink-bleed halo
      for (let pass = 0; pass < 3; pass++) {
        ctx.beginPath();
        for (let i = 0; i <= segments; i++) {
          const t = i / segments;
          const angle = startAngle + t * (endAngle - startAngle);
          // Organic brush wobble
          const wobble = Math.sin(t * Math.PI * 5 + 0.8) * (pass === 0 ? 2.5 : 1.2);
          const px = Math.cos(angle) * (r + wobble);
          const py = Math.sin(angle) * (r + wobble);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }

        if (pass === 0) {
          ctx.strokeStyle = isDark
            ? 'rgba(148, 163, 184, 0.045)'
            : 'rgba(15, 23, 42, 0.032)';
          ctx.lineWidth = Math.max(16, r * 0.14);
        } else if (pass === 1) {
          ctx.strokeStyle = isDark
            ? 'rgba(203, 213, 225, 0.075)'
            : 'rgba(15, 23, 42, 0.055)';
          ctx.lineWidth = Math.max(9, r * 0.078);
        } else {
          ctx.strokeStyle = isDark
            ? 'rgba(248, 250, 252, 0.09)'
            : 'rgba(15, 23, 42, 0.075)';
          ctx.lineWidth = Math.max(4, r * 0.036);
        }
        ctx.stroke();
      }

      // Subtle dry-brush tail at the end of the stroke
      ctx.beginPath();
      for (let i = 0; i <= 18; i++) {
        const t = i / 18;
        const angle = endAngle + t * 0.24;
        const px = Math.cos(angle) * (r + t * 4);
        const py = Math.sin(angle) * (r + t * 4);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = isDark
        ? 'rgba(203, 213, 225, 0.04)'
        : 'rgba(15, 23, 42, 0.035)';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.restore();
    };

    const drawFrame = () => {
      const isDark = theme === 'portal';

      // 1. Washi paper / Midnight Sumi gradient base
      const bg = ctx.createLinearGradient(0, 0, 0, height);
      if (isDark) {
        bg.addColorStop(0, '#06080f');
        bg.addColorStop(0.55, '#0b101d');
        bg.addColorStop(1, '#101728');
      } else {
        bg.addColorStop(0, '#faf8f4');
        bg.addColorStop(0.6, '#f4f1ea');
        bg.addColorStop(1, '#ebe7de');
      }
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);

      if (!prefersReducedMotion) {
        smoothX += (pointerX - smoothX) * 0.04;
        smoothY += (pointerY - smoothY) * 0.04;
      }

      const px = prefersReducedMotion ? 0 : (smoothX / Math.max(1, width) - 0.5) * 18;
      const py = prefersReducedMotion ? 0 : (smoothY / Math.max(1, height) - 0.5) * 10;

      // 2. Soft sun / moon halo behind the Enso
      const sunX = width * 0.72 + px * 0.35;
      const sunY = height * 0.34 + py * 0.35;
      const sunR = Math.min(width, height) * 0.26;
      const halo = ctx.createRadialGradient(sunX, sunY, sunR * 0.1, sunX, sunY, sunR * 1.4);
      if (isDark) {
        halo.addColorStop(0, 'rgba(226, 232, 240, 0.07)');
        halo.addColorStop(0.5, 'rgba(99, 102, 241, 0.03)');
        halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
      } else {
        halo.addColorStop(0, 'rgba(255, 255, 255, 0.65)');
        halo.addColorStop(0.55, 'rgba(225, 29, 72, 0.03)');
        halo.addColorStop(1, 'rgba(250, 248, 244, 0)');
      }
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(sunX, sunY, sunR * 1.4, 0, Math.PI * 2);
      ctx.fill();

      // 3. Minimalist Enso brush circle (Ma negative space)
      drawEnso(
        width * 0.72 + px * 0.4,
        height * 0.36 + py * 0.4,
        Math.min(width, height) * 0.21,
        isDark
      );

      // 4. Layered Sansui misty mountain ridges
      drawMountainLayer(
        height * 0.8,
        Math.min(54, height * 0.075),
        0.0026,
        0.5,
        isDark ? 'rgba(148, 163, 184, 0.045)' : 'rgba(15, 23, 42, 0.032)',
        px * 0.5
      );
      drawMountainLayer(
        height * 0.87,
        Math.min(42, height * 0.055),
        0.0034,
        2.4,
        isDark ? 'rgba(100, 116, 139, 0.06)' : 'rgba(15, 23, 42, 0.048)',
        px * 0.9
      );
      drawMountainLayer(
        height * 0.94,
        Math.min(28, height * 0.04),
        0.0042,
        4.1,
        isDark ? 'rgba(30, 41, 59, 0.22)' : 'rgba(15, 23, 42, 0.065)',
        px * 1.3
      );

      // 5. Minimalist Hanko (red vermilion seal) accent near bottom-right horizon
      ctx.save();
      const sealSize = 18;
      const sealX = width - 44 + px * 0.15;
      const sealY = height - 48 + py * 0.15;
      ctx.strokeStyle = isDark ? 'rgba(244, 63, 94, 0.28)' : 'rgba(185, 28, 28, 0.26)';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(sealX, sealY, sealSize, sealSize);
      ctx.fillStyle = isDark ? 'rgba(244, 63, 94, 0.24)' : 'rgba(185, 28, 28, 0.22)';
      ctx.fillRect(sealX + 4, sealY + 4, 4, 10);
      ctx.fillRect(sealX + 10, sealY + 4, 4, 4);
      ctx.fillRect(sealX + 10, sealY + 10, 4, 4);
      ctx.restore();

      // 6. Sparse drifting sakura petals / silver night motes
      for (let i = 0; i < petals.length; i++) {
        const p = petals[i];
        if (!prefersReducedMotion) {
          p.swayPhase += 0.018;
          p.x += p.vx + Math.sin(p.swayPhase) * 0.24;
          p.y += p.vy;
          p.rot += p.vRot;
          if (p.y > height + 20 || p.x > width + 30) {
            petals[i] = createPetal(width, height, false);
            continue;
          }
        }

        ctx.save();
        ctx.translate(p.x + px * 0.6, p.y + py * 0.6);
        ctx.rotate(p.rot);
        if (isDark) {
          ctx.fillStyle = `rgba(226, 232, 240, ${p.alpha * 0.7})`;
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.35, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = `rgba(244, 114, 142, ${p.alpha})`;
          ctx.beginPath();
          ctx.ellipse(0, 0, p.size * 0.7, p.size * 0.36, 0, 0, Math.PI * 2);
          ctx.fill();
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
