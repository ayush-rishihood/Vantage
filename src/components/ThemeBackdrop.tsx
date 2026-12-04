import React, { useEffect, useRef } from 'react';
import type { ThemeMode } from '../types/vantage';

interface ThemeBackdropProps {
  theme: ThemeMode;
}

interface AmbientOrb {
  xRatio: number;
  yRatio: number;
  rRatio: number;
  phase: number;
  speed: number;
  lightColor: string;
}

interface Star {
  x: number;
  y: number;
  r: number;
  phase: number;
  alpha: number;
}

interface SpiritMote {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  phase: number;
  isAmber: boolean;
  alpha: number;
}

interface CanopyCluster {
  ox: number; // normalized offset from tree center (-1..1)
  oy: number; // normalized offset from canopy center (-1..1)
  rad: number; // normalized radius
  tone: 'bright' | 'mid' | 'deep';
  phase: number;
}

const AMBIENT_ORBS: AmbientOrb[] = [
  {
    xRatio: 0.22,
    yRatio: 0.25,
    rRatio: 0.42,
    phase: 0.2,
    speed: 0.004,
    lightColor: 'rgba(147, 197, 253, 0.26)',
  },
  {
    xRatio: 0.78,
    yRatio: 0.32,
    rRatio: 0.46,
    phase: 2.1,
    speed: 0.0032,
    lightColor: 'rgba(165, 180, 252, 0.22)',
  },
  {
    xRatio: 0.52,
    yRatio: 0.78,
    rRatio: 0.48,
    phase: 4.3,
    speed: 0.0036,
    lightColor: 'rgba(125, 211, 252, 0.2)',
  },
];

const CANOPY_CLUSTERS: CanopyCluster[] = [
  { ox: 0.0, oy: -0.34, rad: 0.34, tone: 'bright', phase: 0.1 },
  { ox: -0.26, oy: -0.22, rad: 0.28, tone: 'mid', phase: 1.2 },
  { ox: 0.26, oy: -0.22, rad: 0.29, tone: 'bright', phase: 2.3 },
  { ox: -0.44, oy: -0.02, rad: 0.24, tone: 'deep', phase: 3.1 },
  { ox: 0.44, oy: -0.01, rad: 0.25, tone: 'mid', phase: 4.0 },
  { ox: -0.14, oy: -0.08, rad: 0.3, tone: 'bright', phase: 0.8 },
  { ox: 0.16, oy: -0.05, rad: 0.28, tone: 'mid', phase: 1.9 },
  { ox: -0.32, oy: 0.12, rad: 0.22, tone: 'deep', phase: 2.7 },
  { ox: 0.33, oy: 0.12, rad: 0.22, tone: 'deep', phase: 3.8 },
  { ox: 0.0, oy: 0.04, rad: 0.26, tone: 'bright', phase: 4.9 },
];

function createStar(width: number, height: number): Star {
  return {
    x: Math.random() * width,
    y: Math.random() * height * 0.75,
    r: 0.55 + Math.random() * 1.15,
    phase: Math.random() * Math.PI * 2,
    alpha: 0.2 + Math.random() * 0.5,
  };
}

function createMote(width: number, height: number, randomY = false): SpiritMote {
  return {
    x: Math.random() * width,
    y: randomY ? Math.random() * height : height * (0.35 + Math.random() * 0.65),
    r: 1.1 + Math.random() * 2.1,
    vx: (Math.random() - 0.5) * 0.24,
    vy: -(0.16 + Math.random() * 0.32),
    phase: Math.random() * Math.PI * 2,
    isAmber: Math.random() < 0.14,
    alpha: 0.28 + Math.random() * 0.45,
  };
}

/**
 * Dual-mode GPU-isolated HTML5 <canvas> backdrop:
 * - "sumi" (Light): Topographic Contour Silk + Ambient Light Field
 * - "portal" (Dark): Midnight Bioluminescent Spirit Tree (celestial sapphire canopy,
 *   luminous sap veins, warm amber sparks, reflective horizon pool, and drifting motes)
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
    let pointerY = height * 0.45;
    let smoothX = pointerX;
    let smoothY = pointerY;
    let pointerEnergy = 0;

    let stars: Star[] = Array.from({ length: 65 }, () => createStar(width, height));
    const motes: SpiritMote[] = Array.from({ length: 42 }, () => createMote(width, height, true));

    const syncSize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      stars = Array.from({ length: 65 }, () => createStar(width, height));
    };
    syncSize();
    window.addEventListener('resize', syncSize);

    const onPointerMove = (e: PointerEvent) => {
      pointerX = e.clientX;
      pointerY = e.clientY;
      pointerEnergy = Math.min(1, pointerEnergy + 0.18);
    };
    if (!prefersReducedMotion) {
      window.addEventListener('pointermove', onPointerMove, { passive: true });
    }

    let tick = 0;

    const drawLightTopographic = (px: number, py: number) => {
      const bg = ctx.createLinearGradient(0, 0, width, height);
      bg.addColorStop(0, '#f7faff');
      bg.addColorStop(0.5, '#f1f6fd');
      bg.addColorStop(1, '#e9f1fc');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);

      for (const orb of AMBIENT_ORBS) {
        const t = prefersReducedMotion ? orb.phase : orb.phase + tick * orb.speed;
        const cx = width * orb.xRatio + Math.sin(t) * (width * 0.04) + px * 0.45;
        const cy = height * orb.yRatio + Math.cos(t * 0.85) * (height * 0.04) + py * 0.45;
        const r = Math.min(width, height) * orb.rRatio;

        const grad = ctx.createRadialGradient(cx, cy, r * 0.05, cx, cy, r);
        grad.addColorStop(0, orb.lightColor);
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }

      const lineCount = 15;
      const stepX = Math.max(18, Math.floor(width / 56));
      const baseSpacing = height / (lineCount + 1);

      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 0; i < lineCount; i++) {
        const yAnchor = baseSpacing * (i + 1);
        const depthNorm = i / (lineCount - 1);
        const centerEmphasis = 1 - Math.abs(depthNorm - 0.5) * 1.1;

        ctx.beginPath();
        for (let x = -stepX; x <= width + stepX; x += stepX) {
          const nx = x / Math.max(1, width);
          const wave1 = Math.sin(nx * 4.2 + tick * 0.007 + i * 0.42) * 26;
          const wave2 = Math.cos(nx * 7.5 - tick * 0.005 + i * 0.28) * 11;

          let pointerBend = 0;
          if (!prefersReducedMotion) {
            const dx = x - smoothX;
            const dy = yAnchor + wave1 - smoothY;
            const distSq = dx * dx + dy * dy;
            const radius = 210;
            if (distSq < radius * radius) {
              const falloff = 1 - Math.sqrt(distSq) / radius;
              pointerBend = (dy >= 0 ? 1 : -1) * falloff * falloff * (14 + pointerEnergy * 18);
            }
          }

          const y = yAnchor + wave1 + wave2 + pointerBend + py * 0.2;
          if (x <= -stepX) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }

        const alpha = 0.065 + centerEmphasis * 0.095;
        ctx.strokeStyle =
          i % 3 === 0 ? `rgba(37, 99, 235, ${alpha})` : `rgba(15, 42, 94, ${alpha * 0.65})`;
        ctx.lineWidth = i % 3 === 0 ? 1.25 : 0.85;
        ctx.stroke();
      }
      ctx.restore();
    };

    const drawDarkSpiritTree = (px: number, py: number) => {
      // 1. Deep midnight celestial sky
      const sky = ctx.createLinearGradient(0, 0, 0, height);
      sky.addColorStop(0, '#020612');
      sky.addColorStop(0.55, '#061026');
      sky.addColorStop(0.84, '#091a3a');
      sky.addColorStop(1, '#040a18');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, width, height);

      // 2. Subtle twinkling night stars
      for (const s of stars) {
        const twinkle = prefersReducedMotion
          ? 1
          : 0.55 + 0.45 * Math.sin(tick * 0.02 + s.phase);
        ctx.fillStyle = `rgba(219, 234, 254, ${s.alpha * twinkle})`;
        ctx.beginPath();
        ctx.arc(s.x + px * 0.15, s.y + py * 0.1, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 3. Tree geometry anchored cleanly in center-background
      const treeX = width * 0.5 + px * 0.4;
      const horizonY = height * 0.84 + py * 0.25;
      const treeScale = Math.min(width * 0.62, height * 0.68);
      const canopyCenterY = horizonY - treeScale * 0.54;

      // Atmospheric sapphire aura behind canopy
      const aura = ctx.createRadialGradient(
        treeX,
        canopyCenterY,
        treeScale * 0.06,
        treeX,
        canopyCenterY,
        treeScale * 0.82
      );
      aura.addColorStop(0, 'rgba(96, 165, 250, 0.22)');
      aura.addColorStop(0.42, 'rgba(37, 99, 235, 0.12)');
      aura.addColorStop(1, 'rgba(3, 7, 18, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(treeX, canopyCenterY, treeScale * 0.82, 0, Math.PI * 2);
      ctx.fill();

      // Reflective sacred ground pool
      const pool = ctx.createRadialGradient(
        treeX,
        horizonY + 12,
        10,
        treeX,
        horizonY + 12,
        treeScale * 0.72
      );
      pool.addColorStop(0, 'rgba(125, 211, 252, 0.24)');
      pool.addColorStop(0.35, 'rgba(59, 130, 246, 0.11)');
      pool.addColorStop(1, 'rgba(4, 10, 24, 0)');
      ctx.fillStyle = pool;
      ctx.beginPath();
      ctx.ellipse(treeX, horizonY + 10, treeScale * 0.72, treeScale * 0.11, 0, 0, Math.PI * 2);
      ctx.fill();

      // 4. Sculptural Sacred Trunk & Sweeping Branches
      ctx.save();
      ctx.translate(treeX, horizonY);

      const trunkW = treeScale * 0.075;
      ctx.beginPath();
      ctx.moveTo(-trunkW * 1.9, 6);
      ctx.quadraticCurveTo(-trunkW * 0.75, -treeScale * 0.16, -trunkW * 0.52, -treeScale * 0.36);
      ctx.quadraticCurveTo(-trunkW * 1.4, -treeScale * 0.48, -treeScale * 0.28, -treeScale * 0.56);
      ctx.quadraticCurveTo(-trunkW * 0.4, -treeScale * 0.44, -trunkW * 0.12, -treeScale * 0.42);
      ctx.lineTo(trunkW * 0.12, -treeScale * 0.42);
      ctx.quadraticCurveTo(trunkW * 0.45, -treeScale * 0.44, treeScale * 0.3, -treeScale * 0.55);
      ctx.quadraticCurveTo(trunkW * 1.35, -treeScale * 0.46, trunkW * 0.55, -treeScale * 0.35);
      ctx.quadraticCurveTo(trunkW * 0.82, -treeScale * 0.16, trunkW * 1.95, 6);
      ctx.closePath();

      const trunkGrad = ctx.createLinearGradient(0, 0, 0, -treeScale * 0.55);
      trunkGrad.addColorStop(0, 'rgba(7, 14, 30, 0.94)');
      trunkGrad.addColorStop(0.65, 'rgba(15, 28, 58, 0.88)');
      trunkGrad.addColorStop(1, 'rgba(59, 130, 246, 0.45)');
      ctx.fillStyle = trunkGrad;
      ctx.fill();

      // Luminous sap-vein highlight along trunk
      ctx.strokeStyle = 'rgba(147, 197, 253, 0.28)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-trunkW * 0.25, -4);
      ctx.quadraticCurveTo(-trunkW * 0.08, -treeScale * 0.2, -trunkW * 0.2, -treeScale * 0.38);
      ctx.stroke();

      ctx.restore();

      // 5. Layered Bioluminescent Sapphire Canopy
      for (const c of CANOPY_CLUSTERS) {
        const pulse = prefersReducedMotion ? 1 : 1 + Math.sin(tick * 0.015 + c.phase) * 0.04;
        const cx = treeX + c.ox * treeScale * 0.88;
        const cy = canopyCenterY + c.oy * treeScale * 0.62;
        const r = c.rad * treeScale * pulse;

        const cg = ctx.createRadialGradient(cx, cy - r * 0.12, r * 0.08, cx, cy, r);
        if (c.tone === 'bright') {
          cg.addColorStop(0, 'rgba(219, 234, 254, 0.34)');
          cg.addColorStop(0.42, 'rgba(96, 165, 250, 0.24)');
          cg.addColorStop(0.78, 'rgba(37, 99, 235, 0.09)');
          cg.addColorStop(1, 'rgba(37, 99, 235, 0)');
        } else if (c.tone === 'mid') {
          cg.addColorStop(0, 'rgba(147, 197, 253, 0.26)');
          cg.addColorStop(0.5, 'rgba(59, 130, 246, 0.16)');
          cg.addColorStop(1, 'rgba(29, 78, 216, 0)');
        } else {
          cg.addColorStop(0, 'rgba(99, 102, 241, 0.2)');
          cg.addColorStop(0.55, 'rgba(30, 64, 175, 0.12)');
          cg.addColorStop(1, 'rgba(15, 23, 42, 0)');
        }
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 6. Drifting Bioluminescent Motes & Warm Amber Spirit Sparks
      for (let i = 0; i < motes.length; i++) {
        const m = motes[i];
        if (!prefersReducedMotion) {
          m.phase += 0.02;
          m.x += m.vx + Math.sin(m.phase) * 0.22;
          m.y += m.vy;
          if (m.y < -16 || m.x < -20 || m.x > width + 20) {
            motes[i] = createMote(width, height, false);
            continue;
          }
        }

        const glowAlpha = m.alpha * (prefersReducedMotion ? 0.8 : 0.65 + 0.35 * Math.sin(m.phase * 1.3));
        const mx = m.x + px * 0.55;
        const my = m.y + py * 0.4;

        const mg = ctx.createRadialGradient(mx, my, 0, mx, my, m.r * 3.5);
        if (m.isAmber) {
          mg.addColorStop(0, `rgba(253, 224, 71, ${glowAlpha})`);
          mg.addColorStop(0.45, `rgba(245, 158, 11, ${glowAlpha * 0.45})`);
          mg.addColorStop(1, 'rgba(245, 158, 11, 0)');
        } else {
          mg.addColorStop(0, `rgba(224, 242, 254, ${glowAlpha})`);
          mg.addColorStop(0.45, `rgba(96, 165, 250, ${glowAlpha * 0.45})`);
          mg.addColorStop(1, 'rgba(59, 130, 246, 0)');
        }
        ctx.fillStyle = mg;
        ctx.beginPath();
        ctx.arc(mx, my, m.r * 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const drawFrame = () => {
      if (!prefersReducedMotion) {
        smoothX += (pointerX - smoothX) * 0.055;
        smoothY += (pointerY - smoothY) * 0.055;
        pointerEnergy *= 0.96;
      }

      const px = prefersReducedMotion ? 0 : (smoothX / Math.max(1, width) - 0.5) * 20;
      const py = prefersReducedMotion ? 0 : (smoothY / Math.max(1, height) - 0.5) * 14;

      if (theme === 'portal') {
        drawDarkSpiritTree(px, py);
      } else {
        drawLightTopographic(px, py);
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
        <div className="absolute inset-0 flex items-center justify-center opacity-[0.14] blur-[8px]">
          <img
            src="/vantage-logo-512.png"
            alt=""
            className="w-72 h-72 sm:w-96 sm:h-96 object-contain select-none"
            draggable={false}
          />
        </div>
      )}
      {theme === 'sumi' && (
        <div
          className="absolute inset-0 opacity-[0.035]"
          style={{
            backgroundImage: 'radial-gradient(#1e3a8a 1px, transparent 1px)',
            backgroundSize: '28px 28px',
          }}
        />
      )}
    </div>
  );
};
