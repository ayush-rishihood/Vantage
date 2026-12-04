import React from 'react';
import { motion } from 'framer-motion';

export const MOTION_TOKENS = {
  fast: 0.18,
  panel: 0.28,
  spring: { type: 'spring' as const, stiffness: 380, damping: 32 },
};

interface GlassCardProps {
  children: React.ReactNode;
  className?: string;
}

export const GlassCard: React.FC<GlassCardProps> = ({ children, className = '' }) => (
  <div className={`vantage-card rounded-3xl ${className}`}>{children}</div>
);

interface GlassBadgeProps {
  children: React.ReactNode;
  tone?: 'accent' | 'neutral' | 'success' | 'warning';
  className?: string;
}

export const GlassBadge: React.FC<GlassBadgeProps> = ({
  children,
  tone = 'accent',
  className = '',
}) => {
  const toneClass =
    tone === 'accent'
      ? 'bg-[var(--accent-soft)] text-[var(--accent-bright)]'
      : 'border border-[var(--border)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]';
  const style =
    tone === 'success'
      ? { color: 'var(--success)' }
      : tone === 'warning'
        ? { color: 'var(--warning)' }
        : undefined;

  return (
    <span
      style={style}
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${toneClass} ${className}`}
    >
      {children}
    </span>
  );
};

export const SkeletonCard: React.FC<{ lines?: number }> = ({ lines = 3 }) => (
  <div className="vantage-card rounded-3xl p-6 space-y-3 animate-pulse">
    <div className="h-5 w-1/3 rounded-lg bg-[var(--bg-subtle)]" />
    {Array.from({ length: lines }).map((_, i) => (
      <div
        key={i}
        className={`h-3.5 rounded-lg bg-[var(--bg-subtle)] ${
          i === lines - 1 ? 'w-2/3' : 'w-full'
        }`}
      />
    ))}
  </div>
);

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  action,
}) => (
  <motion.div
    initial={{ opacity: 0, y: 6 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: MOTION_TOKENS.fast }}
    className="vantage-card rounded-3xl p-8 text-center space-y-2.5"
  >
    {icon && (
      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-bright)]">
        {icon}
      </div>
    )}
    <h3 className="font-display text-base font-bold">{title}</h3>
    <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">{description}</p>
    {action && <div className="pt-2">{action}</div>}
  </motion.div>
);
