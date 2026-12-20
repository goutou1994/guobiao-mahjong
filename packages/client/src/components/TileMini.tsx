import React, { useMemo, useSyncExternalStore } from 'react';
import { tileKindToZh, type TileKind, type TileThemeId } from '@mahjong/shared';
import { getTileFaceDataUrl } from '../three/tileTextureFactory';
import { tileThemeManager } from '../three/themes/themeManager';
import { useGameStore } from '../store/gameStore';

interface TileMiniProps {
  kind: TileKind;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  badge?: string;
  badgeColor?: string;
  highlight?: boolean;
  themeOverride?: TileThemeId;
  onClick?: () => void;
}

const SIZE_CLASSES: Record<NonNullable<TileMiniProps['size']>, string> = {
  xs: 'w-6 h-8 rounded-[3px]',
  sm: 'w-8 h-11 rounded-[4px]',
  md: 'w-10 h-14 rounded-[5px]',
  lg: 'w-12 h-16 rounded-[6px]',
};

const subscribeThemes = (cb: () => void) => tileThemeManager.subscribe(cb);
const getThemeSnapshot = () => tileThemeManager.getVersion();

export const TileMini: React.FC<TileMiniProps> = ({
  kind,
  size = 'sm',
  badge,
  badgeColor = 'bg-amber-500 text-slate-950',
  highlight = false,
  themeOverride,
  onClick,
}) => {
  const storeTileTheme = useGameStore((s) => s.tileTheme);
  const activeTheme = themeOverride ?? storeTileTheme;
  // Re-compute DataURL automatically when a lazy-loaded theme finishes loading
  const themeVersion = useSyncExternalStore(subscribeThemes, getThemeSnapshot, getThemeSnapshot);
  const src = useMemo(
    () => getTileFaceDataUrl(kind, activeTheme),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kind, activeTheme, themeVersion]
  );
  const title = tileKindToZh(kind);

  return (
    <div
      onClick={onClick}
      title={title}
      className={`relative inline-flex shrink-0 overflow-hidden border shadow-md transition-transform ${
        SIZE_CLASSES[size]
      } ${
        highlight
          ? 'border-amber-400 ring-2 ring-amber-400/60 -translate-y-0.5'
          : 'border-amber-100/40'
      } ${onClick ? 'cursor-pointer hover:-translate-y-1' : ''}`}
      style={{ background: '#fbf6e9' }}
    >
      <img src={src} alt={title} className="w-full h-full object-cover select-none pointer-events-none" />
      {badge && (
        <span
          className={`absolute -top-0.5 -right-0.5 px-1 text-[10px] font-bold leading-tight rounded-bl ${badgeColor}`}
        >
          {badge}
        </span>
      )}
    </div>
  );
};
