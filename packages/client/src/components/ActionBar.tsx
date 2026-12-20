import React, { useEffect, useMemo, useState } from 'react';
import { tileKindToZh, type ChiOption, type KongOption } from '@mahjong/shared';
import { useGameStore } from '../store/gameStore';
import { TileMini } from './TileMini';

export const ActionBar: React.FC = () => {
  const gameState = useGameStore((s) => s.gameState);
  const sendAction = useGameStore((s) => s.sendAction);
  const handScreenPositions = useGameStore((s) => s.handScreenPositions);
  const [showChiPicker, setShowChiPicker] = useState(false);
  const [showKongPicker, setShowKongPicker] = useState(false);
  const [viewportH, setViewportH] = useState(() =>
    typeof window !== 'undefined' ? (window.visualViewport?.height ?? window.innerHeight) : 900
  );

  const avail = gameState?.availableActions;

  useEffect(() => {
    const onResize = () => setViewportH(window.visualViewport?.height ?? window.innerHeight);
    window.addEventListener('resize', onResize);
    window.visualViewport?.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
    };
  }, []);

  // Anchor bottom edge cleanly above the projected 3D hand tiles on every viewport & camera preset
  // so Chi/Pong/Kong/Hu prompts never cover the player's hand tiles.
  const bottomPx = useMemo(() => {
    const isShort = viewportH < 520;
    const minBottom = isShort ? 62 : 112;
    const fallbackBottom = Math.max(minBottom, Math.round(viewportH * (isShort ? 0.22 : 0.27)));
    if (handScreenPositions.length === 0) return fallbackBottom;

    // Use the resting tile baseline (max Y = lowest on screen = un-hovered tiles)
    // so hovering or selecting a tile won't cause vertical jitter.
    let restingTopY = -Infinity;
    for (const p of handScreenPositions) {
      if (Number.isFinite(p.y) && p.y > restingTopY) {
        restingTopY = p.y;
      }
    }
    if (!Number.isFinite(restingTopY)) return fallbackBottom;

    const clearancePx = isShort
      ? Math.max(16, Math.min(28, Math.round(viewportH * 0.045)))
      : Math.max(24, Math.min(48, Math.round(viewportH * 0.05)));
    const desiredBottom = Math.round(viewportH - restingTopY + clearancePx);
    const maxBottom = Math.max(minBottom, viewportH - (isShort ? 96 : 150));
    return Math.max(minBottom, Math.min(desiredBottom, maxBottom));
  }, [handScreenPositions, viewportH]);

  useEffect(() => {
    setShowChiPicker(false);
    setShowKongPicker(false);
  }, [gameState?.phase, gameState?.lastEvent?.seq]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && avail?.canPass) {
        if (
          document.activeElement?.tagName === 'INPUT' ||
          document.activeElement?.tagName === 'TEXTAREA'
        ) {
          return;
        }
        e.preventDefault();
        sendAction({ type: 'pass' });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [avail?.canPass, sendAction]);

  if (!gameState || !avail) return null;
  if (gameState.phase !== 'playing_turn' && gameState.phase !== 'waiting_claims') return null;

  const hasClaim =
    avail.canClaimHu ||
    avail.canClaimPong ||
    avail.canClaimMingKong ||
    avail.chiOptions.length > 0;
  const hasSelfSpecial = avail.canSelfHu || avail.selfKongs.length > 0;

  if (!hasClaim && !hasSelfSpecial) return null;

  const handleChiClick = () => {
    if (avail.chiOptions.length === 1) {
      sendAction({ type: 'chi', useKinds: avail.chiOptions[0].useKinds });
    } else {
      setShowChiPicker((v) => !v);
    }
  };

  const handleSelfKongClick = () => {
    if (avail.selfKongs.length === 1) {
      const k = avail.selfKongs[0];
      sendAction({ type: k.type === 'an_kong' ? 'an_kong' : 'add_kong', tileKind: k.tileKind });
    } else {
      setShowKongPicker((v) => !v);
    }
  };

  const huFan = avail.canSelfHu
    ? avail.selfHuResult?.totalFan
    : avail.canClaimHu
      ? avail.claimHuResult?.totalFan
      : undefined;

  return (
    <div
      style={{ bottom: `${bottomPx}px` }}
      className="fixed left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-2.5 pointer-events-none max-w-[calc(100vw-1.5rem)]"
    >
      {/* Multi-chi selector card */}
      {showChiPicker && avail.chiOptions.length > 1 && (
        <div className="p-3 rounded-2xl ms-panel flex flex-wrap items-center justify-center gap-3 pointer-events-auto">
          <span className="text-xs font-bold text-[#f3d68f]">选择吃法：</span>
          {avail.chiOptions.map((opt: ChiOption, idx: number) => (
            <button
              key={idx}
              onClick={() => sendAction({ type: 'chi', useKinds: opt.useKinds })}
              className="flex items-center gap-1 p-1.5 rounded-xl ms-card hover:border-[#f2cb74] transition-all"
            >
              {opt.sequence.map((k, i) => (
                <TileMini key={i} kind={k} size="sm" highlight={k === avail.claimTile?.kind} />
              ))}
            </button>
          ))}
        </div>
      )}

      {/* Multi-kong selector card */}
      {showKongPicker && avail.selfKongs.length > 1 && (
        <div className="p-3 rounded-2xl ms-panel flex flex-wrap items-center justify-center gap-3 pointer-events-auto">
          <span className="text-xs font-bold text-[#f3d68f]">选择开杠：</span>
          {avail.selfKongs.map((opt: KongOption, idx: number) => (
            <button
              key={idx}
              onClick={() =>
                sendAction({
                  type: opt.type === 'an_kong' ? 'an_kong' : 'add_kong',
                  tileKind: opt.tileKind,
                })
              }
              className="flex items-center gap-2 px-3 py-1.5 rounded-xl ms-card hover:border-[#f2cb74] transition-all"
            >
              <TileMini kind={opt.tileKind} size="sm" />
              <span className="text-xs font-bold text-[#fff5dc]">
                {opt.type === 'an_kong' ? '暗杠' : '加杠'} {tileKindToZh(opt.tileKind)}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* 雀魂风蓝金鸣牌印章条 */}
      <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 px-3 py-2 sm:px-4 sm:py-2.5 rounded-2xl ms-panel pointer-events-auto">
        {avail.claimTile && (
          <div className="flex items-center gap-1.5 sm:gap-2 pr-2 sm:pr-3 border-r border-[#d4a955]/30">
            <TileMini kind={avail.claimTile.kind} size="sm" highlight />
            <span className="text-[11px] sm:text-xs text-[#f3e6c8] font-bold">
              {tileKindToZh(avail.claimTile.kind)}
            </span>
          </div>
        )}

        {(avail.canSelfHu || avail.canClaimHu) && (
          <button
            onClick={() => sendAction({ type: 'hu' })}
            className="px-4 py-2 sm:px-6 sm:py-2.5 rounded-xl bg-gradient-to-b from-[#fae29c] via-[#e2a43c] to-[#b85219] hover:brightness-110 border-2 border-[#fff4cf] text-[#1c0c04] font-black text-sm sm:text-base shadow-[0_0_24px_rgba(242,184,68,0.55)] transition-transform active:scale-95 flex items-center gap-1.5 sm:gap-2"
            style={{ fontFamily: '"KaiTi", "STKaiti", serif' }}
          >
            <span className="text-base sm:text-lg tracking-wider">{avail.canSelfHu ? '自摸和' : '和牌'}</span>
            {huFan !== undefined && (
              <span className="px-1.5 sm:px-2 py-0.5 rounded-md bg-[#2b1106]/20 text-[11px] sm:text-xs font-sans font-extrabold">
                {huFan} 番
              </span>
            )}
          </button>
        )}

        {avail.canClaimMingKong && (
          <button
            onClick={() => sendAction({ type: 'ming_kong' })}
            className="px-3.5 py-2 sm:px-5 sm:py-2.5 rounded-xl bg-gradient-to-b from-[#55318c] to-[#2e1754] hover:brightness-115 border border-[#e2be76]/80 text-[#fff3d6] font-extrabold text-xs sm:text-sm shadow-lg transition-transform active:scale-95"
          >
            明杠
          </button>
        )}

        {avail.selfKongs.length > 0 && (
          <button
            onClick={handleSelfKongClick}
            className="px-3.5 py-2 sm:px-5 sm:py-2.5 rounded-xl bg-gradient-to-b from-[#55318c] to-[#2e1754] hover:brightness-115 border border-[#e2be76]/80 text-[#fff3d6] font-extrabold text-xs sm:text-sm shadow-lg transition-transform active:scale-95"
          >
            {avail.selfKongs.length === 1
              ? `${avail.selfKongs[0].type === 'an_kong' ? '暗杠' : '加杠'} ${tileKindToZh(avail.selfKongs[0].tileKind)}`
              : '开杠'}
          </button>
        )}

        {avail.canClaimPong && (
          <button
            onClick={() => sendAction({ type: 'pong' })}
            className="px-3.5 py-2 sm:px-5 sm:py-2.5 rounded-xl bg-gradient-to-b from-[#176b56] to-[#0c3f34] hover:brightness-115 border border-[#e2be76]/80 text-[#fff3d6] font-extrabold text-xs sm:text-sm shadow-lg transition-transform active:scale-95"
          >
            碰
          </button>
        )}

        {avail.chiOptions.length > 0 && (
          <button
            onClick={handleChiClick}
            className="px-3.5 py-2 sm:px-5 sm:py-2.5 rounded-xl bg-gradient-to-b from-[#1e4d91] to-[#112d59] hover:brightness-115 border border-[#e2be76]/80 text-[#fff3d6] font-extrabold text-xs sm:text-sm shadow-lg transition-transform active:scale-95"
          >
            吃{avail.chiOptions.length > 1 ? ` (${avail.chiOptions.length})` : ''}
          </button>
        )}

        {avail.canPass && (
          <button
            onClick={() => sendAction({ type: 'pass' })}
            className="px-3.5 py-2 sm:px-4 sm:py-2.5 rounded-xl ms-btn-navy font-semibold text-xs sm:text-sm flex items-center gap-1.5"
          >
            <span>过</span>
            <kbd className="hidden sm:inline text-[10px] px-1.5 py-0.5 rounded bg-[#071126] border border-[#d4a955]/30 text-[#c9ae74]">
              Space
            </kbd>
          </button>
        )}
      </div>
    </div>
  );
};
