import React from 'react';
import type { ThemeMode } from '../types/vantage';

interface VantageLogoProps {
  size?: number;
  theme?: ThemeMode;
  className?: string;
}

export const VantageLogo: React.FC<VantageLogoProps> = ({
  size = 32,
  className = '',
}) => {
  return (
    <img
      src="/vantage-logo-512.png"
      alt="Vantage11"
      width={size}
      height={size}
      className={`object-contain ${className}`}
      draggable={false}
    />
  );
};
