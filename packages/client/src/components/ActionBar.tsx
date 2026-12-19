import React, { useEffect, useState } from 'react';
import { tileKindToZh, type ChiOption, type KongOption } from '@mahjong/shared';
import { useGameStore } from '../store/gameStore';
import { TileMini } from './TileMini';

export const ActionBar: React.FC = () => {
  const gameState = useGameStore((s) => s.gameState);
  const sendAction = useGameStore((s) => s.sendAction);
  const [showChiPicker, setShowChiPicker] = useState(false);
  const [showKongPicker, setShowKongPicker] = useState(false);

  const avail = gameState?.availableActions;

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
    <div className="fixed bottom-28 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-3 pointer-events-auto">
      {/* Multi-chi selector card */}
      {showChiPicker && avail.chiOptions.length > 1 && (
        <div className="p-3 rounded-2xl ms-panel flex items-center gap-3">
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
        <div className="p-3 rounded-2xl ms-panel flex items-center gap-3">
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
      <div className="flex items-center gap-3 px-4 py-2.5 rounded-2xl ms-panel">
        {avail.claimTile && (
          <div className="flex items-center gap-2 pr-3 border-r border-[#d4a955]/30">
            <TileMini kind={avail.claimTile.kind} size="sm" highlight />
            <span className="text-xs text-[#f3e6c8] font-bold">
              {tileKindToZh(avail.claimTile.kind)}
            </span>
          </div>
        )}

        {(avail.canSelfHu || avail.canClaimHu) && (
          <button
            onClick={() => sendAction({ type: 'hu' })}
            className="px-6 py-2.5 rounded-xl bg-gradient-to-b from-[#fae29c] via-[#e2a43c] to-[#b85219] hover:brightness-110 border-2 border-[#fff4cf] text-[#1c0c04] font-black text-base shadow-[0_0_24px_rgba(242,184,68,0.55)] transition-transform active:scale-95 flex items-center gap-2"
            style={{ fontFamily: '"KaiTi", "STKaiti", serif' }}
          >
            <span className="text-lg tracking-wider">{avail.canSelfHu ? '自摸和' : '和牌'}</span>
            {huFan !== undefined && (
              <span className="px-2 py-0.5 rounded-md bg-[#2b1106]/20 text-xs font-sans font-extrabold">
                {huFan} 番
              </span>
            )}
          </button>
        )}

        {avail.canClaimMingKong && (
          <button
            onClick={() => sendAction({ type: 'ming_kong' })}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-b from-[#55318c] to-[#2e1754] hover:brightness-115 border border-[#e2be76]/80 text-[#fff3d6] font-extrabold text-sm shadow-lg transition-transform active:scale-95"
          >
            明杠
          </button>
        )}

        {avail.selfKongs.length > 0 && (
          <button
            onClick={handleSelfKongClick}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-b from-[#55318c] to-[#2e1754] hover:brightness-115 border border-[#e2be76]/80 text-[#fff3d6] font-extrabold text-sm shadow-lg transition-transform active:scale-95"
          >
            {avail.selfKongs.length === 1
              ? `${avail.selfKongs[0].type === 'an_kong' ? '暗杠' : '加杠'} ${tileKindToZh(avail.selfKongs[0].tileKind)}`
              : '开杠'}
          </button>
        )}

        {avail.canClaimPong && (
          <button
            onClick={() => sendAction({ type: 'pong' })}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-b from-[#176b56] to-[#0c3f34] hover:brightness-115 border border-[#e2be76]/80 text-[#fff3d6] font-extrabold text-sm shadow-lg transition-transform active:scale-95"
          >
            碰
          </button>
        )}

        {avail.chiOptions.length > 0 && (
          <button
            onClick={handleChiClick}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-b from-[#1e4d91] to-[#112d59] hover:brightness-115 border border-[#e2be76]/80 text-[#fff3d6] font-extrabold text-sm shadow-lg transition-transform active:scale-95"
          >
            吃{avail.chiOptions.length > 1 ? ` (${avail.chiOptions.length})` : ''}
          </button>
        )}

        {avail.canPass && (
          <button
            onClick={() => sendAction({ type: 'pass' })}
            className="px-4 py-2.5 rounded-xl ms-btn-navy font-semibold text-sm flex items-center gap-1.5"
          >
            <span>过</span>
            <kbd className="text-[10px] px-1.5 py-0.5 rounded bg-[#071126] border border-[#d4a955]/30 text-[#c9ae74]">
              Space
            </kbd>
          </button>
        )}
      </div>
    </div>
  );
};
