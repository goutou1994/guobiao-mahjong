import { useMemo } from 'react';
import {
  analyzeCurrentHand,
  buildVisibleCounts,
  type GameStateView,
  type LiveHandAnalysis,
  type PublicBoardInput,
  type SimpleMeld,
  type TileKind,
} from '@mahjong/shared';
import { useGameStore } from '../store/gameStore';

interface HandAnalysisBundle {
  analysis: LiveHandAnalysis | null;
  publicInput: PublicBoardInput | null;
  visibleCounts: number[];
}

const EMPTY_RESULT: HandAnalysisBundle = {
  analysis: null,
  publicInput: null,
  visibleCounts: new Array<number>(34).fill(0),
};

// Shared module-level cache so GameHUD, LiveAnalysisPanel, and modals never run the 81-fan analyzer twice
// for the same gameState or identical hand/board snapshot.
let cachedGameStateRef: GameStateView | null = null;
let cachedSignature = '';
let cachedBundle: HandAnalysisBundle = EMPTY_RESULT;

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
  cachedBundle = { analysis, publicInput, visibleCounts };
  return cachedBundle;
}

export function useHandAnalysis(): HandAnalysisBundle {
  const gameState = useGameStore((s) => s.gameState);
  return useMemo(() => computeHandAnalysis(gameState), [gameState]);
}
