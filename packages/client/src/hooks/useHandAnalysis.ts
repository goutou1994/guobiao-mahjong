import { useMemo } from 'react';
import {
  analyzeCurrentHand,
  buildVisibleCounts,
  type LiveHandAnalysis,
  type PublicBoardInput,
  type SimpleMeld,
  type TileKind,
} from '@mahjong/shared';
import { useGameStore } from '../store/gameStore';

export function useHandAnalysis(): {
  analysis: LiveHandAnalysis | null;
  publicInput: PublicBoardInput | null;
  visibleCounts: number[];
} {
  const gameState = useGameStore((s) => s.gameState);

  return useMemo(() => {
    const emptyCounts = new Array<number>(34).fill(0);
    if (!gameState || gameState.phase === 'lobby' || gameState.mySeat === null) {
      return { analysis: null, publicInput: null, visibleCounts: emptyCounts };
    }
    const me = gameState.players[gameState.mySeat];
    if (!me || !me.hand) {
      return { analysis: null, publicInput: null, visibleCounts: emptyCounts };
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
    const publicInput: PublicBoardInput = {
      concealed: myHandKinds,
      melds: mySimpleMelds,
      flowerCount: me.flowers.length,
      prevalentWind: gameState.prevalentWind,
      seatWind: me.seatWind,
      visibleCounts,
      drawnTile,
      selfHuResult: gameState.availableActions.canSelfHu
        ? gameState.availableActions.selfHuResult ?? null
        : null,
    };

    const analysis = analyzeCurrentHand(publicInput);
    return { analysis, publicInput, visibleCounts };
  }, [gameState]);
}
