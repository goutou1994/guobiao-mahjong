import { useEffect, useMemo, useState } from 'react';
import {
  computeResponsiveLayout,
  type ResponsiveLayoutMetrics,
} from '../utils/responsiveLayout';

function readViewportSize(): { width: number; height: number } {
  if (typeof window === 'undefined') {
    return { width: 1280, height: 720 };
  }
  const vv = window.visualViewport;
  const width = Math.round(vv?.width ?? window.innerWidth);
  const height = Math.round(vv?.height ?? window.innerHeight);
  return { width: Math.max(1, width), height: Math.max(1, height) };
}

/**
 * Tracks viewport dimensions in real time (resize, orientationchange, visualViewport)
 * and computes continuous ratio-driven layout metrics for HUD elements.
 */
export function useViewportLayout(): ResponsiveLayoutMetrics {
  const [size, setSize] = useState(readViewportSize);

  useEffect(() => {
    const update = () => {
      const next = readViewportSize();
      setSize((prev) =>
        prev.width === next.width && prev.height === next.height ? prev : next
      );
    };

    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    window.visualViewport?.addEventListener('resize', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      window.visualViewport?.removeEventListener('resize', update);
    };
  }, []);

  return useMemo(
    () => computeResponsiveLayout(size.width, size.height),
    [size.width, size.height]
  );
}
