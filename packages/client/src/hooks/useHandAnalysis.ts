import { useEffect, useMemo, useState } from 'react';
import {
  analyzeCurrentHand,
  buildVisibleCounts,
  recommendStrategies,
  type GameStateView,
  type LiveHandAnalysis,
  type PublicBoardInput,
  type SimpleMeld,
  type StrategyRecommendation,
  type TileKind,
} from '@mahjong/shared';
import { useGameStore } from '../store/gameStore';

interface HandAnalysisBundle {
  analysis: LiveHandAnalysis | null;
  publicInput: PublicBoardInput | null;
  visibleCounts: number[];
  signature: string;
}

const EMPTY_RESULT: HandAnalysisBundle = {
  analysis: null,
  publicInput: null,
  visibleCounts: new Array<number>(34).fill(0),
  signature: '',
};

// Shared module-level cache so GameHUD, LiveAnalysisPanel, and modals never run the 81-fan analyzer twice
// for the same gameState or identical hand/board snapshot.
let cachedGameStateRef: GameStateView | null = null;
let cachedSignature = '';
let cachedBundle: HandAnalysisBundle = EMPTY_RESULT;

// Shared recommendation cache so LiveAnalysisPanel and RecommenderModal share one computation (0ms modal open!)
let cachedRecSignature = '';
let cachedRecRoutes: StrategyRecommendation[] = [];

function computeHandAnalysis(gameState: GameStateView | null): HandAnalysisBundle {
  if (!gameState || gameState.phase === 'lobby' || gameState.mySeat === null) {
    return EMPTY_RESULT;
  }
  if (gameState === cachedGameStateRef) {
    return cachedBundle;
  }

  const me = gameState.players[gameState.mySeat];
  if (!me || !me.hand) {
    return EMPTY_RESULT;
  }

  const myHandKinds = me.hand.map((t) => t.kind);
  const mySimpleMelds: SimpleMeld[] = me.melds.map((m) => ({
    type: m.type,
    tiles: [...m.tileKinds],
    concealed: m.type === 'an_kong',
  }));

  const allPublicMelds: TileKind[][] = [];
  const allDiscards: TileKind[] = [];
  for (const p of gameState.players) {
    if (!p) continue;
    for (const m of p.melds) {
      if (m.type !== 'an_kong' || p.seat === gameState.mySeat) {
        allPublicMelds.push(m.tileKinds);
      }
    }
    for (const d of p.discards) {
      if (!d.called) allDiscards.push(d.tile.kind);
    }
  }

  const visibleCounts = buildVisibleCounts(myHandKinds, allPublicMelds, allDiscards);
  const drawnTile =
    me.drawnTileId !== null && me.drawnTileId !== undefined
      ? me.hand.find((t) => t.id === me.drawnTileId)?.kind ?? null
      : null;
  const selfHuResult = gameState.availableActions.canSelfHu
    ? gameState.availableActions.selfHuResult ?? null
    : null;

  const signature = [
    myHandKinds.join(','),
    mySimpleMelds.map((m) => `${m.type}:${m.tiles.join(',')}`).join(';'),
    me.flowers.length,
    gameState.prevalentWind,
    me.seatWind,
    visibleCounts.join(','),
    drawnTile ?? -1,
    selfHuResult ? `${selfHuResult.totalFan}:${selfHuResult.fans.length}` : '0',
  ].join('|');

  if (signature === cachedSignature) {
    cachedGameStateRef = gameState;
    return cachedBundle;
  }

  const publicInput: PublicBoardInput = {
    concealed: myHandKinds,
    melds: mySimpleMelds,
    flowerCount: me.flowers.length,
    prevalentWind: gameState.prevalentWind,
    seatWind: me.seatWind,
    visibleCounts,
    drawnTile,
    selfHuResult,
  };

  const analysis = analyzeCurrentHand(publicInput);
  cachedGameStateRef = gameState;
  cachedSignature = signature;
  cachedBundle = { analysis, publicInput, visibleCounts, signature };
  return cachedBundle;
}

export function useHandAnalysis(): HandAnalysisBundle {
  const gameState = useGameStore((s) => s.gameState);
  return useMemo(() => computeHandAnalysis(gameState), [gameState]);
}

function getOrComputeRecommendations(
  signature: string,
  publicInput: PublicBoardInput,
  analysis: LiveHandAnalysis | null
): StrategyRecommendation[] {
  if (signature && signature === cachedRecSignature) {
    return cachedRecRoutes;
  }
  const routes = recommendStrategies(publicInput, analysis ?? undefined);
  cachedRecSignature = signature;
  cachedRecRoutes = routes;
  return routes;
}

/**
 * Shared strategy recommendations hook with module-level caching and optional idle-frame scheduling:
 * - When `enabled` is false (e.g. LiveAnalysisPanel collapsed or host disabled recommender), does 0 work.
 * - `sync: true` (used by RecommenderModal) computes synchronously if not already cached.
 * - `sync: false` (default, used by LiveAnalysisPanel) defers recomputation to an idle/next frame
 *   so 3D WebGL draw/discard animations never stutter on mobile devices.
 */
export function useStrategyRecommendations(
  enabled: boolean,
  options?: { sync?: boolean }
): StrategyRecommendation[] {
  const sync = Boolean(options?.sync);
  const { analysis, publicInput, signature } = useHandAnalysis();

  const [asyncState, setAsyncState] = useState<{
    signature: string;
    routes: StrategyRecommendation[];
  }>(() => ({
    signature: cachedRecSignature,
    routes: cachedRecRoutes,
  }));

  const syncRoutes = useMemo(() => {
    if (!enabled || !publicInput || !signature) return [];
    if (signature === cachedRecSignature) return cachedRecRoutes;
    if (sync) {
      return getOrComputeRecommendations(signature, publicInput, analysis);
    }
    return null;
  }, [enabled, publicInput, analysis, signature, sync]);

  useEffect(() => {
    if (!enabled || !publicInput || !signature) return;
    if (signature === cachedRecSignature) {
      if (asyncState.signature !== signature) {
        setAsyncState({ signature, routes: cachedRecRoutes });
      }
      return;
    }
    if (sync) return;

    let cancelled = false;
    const run = () => {
      if (cancelled) return;
      const computed = getOrComputeRecommendations(signature, publicInput, analysis);
      setAsyncState({ signature, routes: computed });
    };

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    if (typeof win.requestIdleCallback === 'function') {
      const idleId = win.requestIdleCallback(run, { timeout: 120 });
      return () => {
        cancelled = true;
        win.cancelIdleCallback?.(idleId);
      };
    }

    const timerId = window.setTimeout(run, 16);
    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [enabled, publicInput, analysis, signature, sync, asyncState.signature]);

  if (!enabled || !publicInput || !signature) return [];
  if (syncRoutes !== null) return syncRoutes;
  // While waiting ~16ms for idle computation on a new turn, keep previous routes briefly to avoid layout jump
  return asyncState.routes;
}
