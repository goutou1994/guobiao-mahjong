import React, { useState } from 'react';
import { Film, Flame, Sparkles, Trophy, Wrench, X } from 'lucide-react';
import {
  calculateRoundPayments,
  codeToTileKind,
  parseTileCodes,
  scoreHand,
  type Meld,
  type PlayerView,
  type RoundSettlement,
  type SimpleMeld,
  type TileInstance,
  type WinnerSettlement,
} from '@mahjong/shared';
import { useGameStore, type CalloutActionType } from '../store/gameStore';
import { detectGrandWinFromWinner } from './GrandWinCinema';

interface GmPreset {
  id: string;
  label: string;
  tier: string;
  handCodes: string;
  melds?: Array<{ type: Meld['type']; codes: string }>;
  winCode: string;
  isSelfDraw: boolean;
  flowers: number;
}

const GRAND_PRESETS: readonly GmPreset[] = [
  {
    id: 'da_si_xi',
    label: '大四喜',
    tier: '88番',
    melds: [
      { type: 'pong', codes: '1z 1z 1z' },
      { type: 'pong', codes: '2z 2z 2z' },
      { type: 'pong', codes: '3z 3z 3z' },
    ],
    handCodes: '4z 4z 4z 5m 5m',
    winCode: '5m',
    isSelfDraw: true,
    flowers: 2,
  },
  {
    id: 'da_san_yuan',
    label: '大三元',
    tier: '88番',
    handCodes: '5z 5z 5z 6z 6z 6z 7z 7z 7z 2m 3m 4m 8p 8p',
    winCode: '4m',
    isSelfDraw: true,
    flowers: 1,
  },
  {
    id: 'shi_san_yao',
    label: '十三幺',
    tier: '88番',
    handCodes: '1m 9m 1p 9p 1s 9s 1z 2z 3z 4z 5z 6z 7z 1m',
    winCode: '1m',
    isSelfDraw: false,
    flowers: 2,
  },
  {
    id: 'jiu_lian_bao_deng',
    label: '九莲宝灯',
    tier: '88番',
    handCodes: '1m 1m 1m 2m 3m 4m 5m 6m 7m 8m 9m 9m 9m 5m',
    winCode: '5m',
    isSelfDraw: true,
    flowers: 2,
  },
  {
    id: 'lv_yi_se',
    label: '绿一色',
    tier: '88番',
    handCodes: '2s 3s 4s 2s 3s 4s 6s 6s 6s 8s 8s 8s 6z 6z',
    winCode: '6z',
    isSelfDraw: true,
    flowers: 1,
  },
  {
    id: 'lian_qi_dui',
    label: '连七对',
    tier: '88番',
    handCodes: '2p 2p 3p 3p 4p 4p 5p 5p 6p 6p 7p 7p 8p 8p',
    winCode: '5p',
    isSelfDraw: false,
    flowers: 0,
  },
  {
    id: 'si_gang',
    label: '四杠',
    tier: '88番',
    melds: [
      { type: 'ming_kong', codes: '2m 2m 2m 2m' },
      { type: 'ming_kong', codes: '5p 5p 5p 5p' },
      { type: 'an_kong', codes: '7s 7s 7s 7s' },
      { type: 'add_kong', codes: '8m 8m 8m 8m' },
    ],
    handCodes: '3p 3p',
    winCode: '3p',
    isSelfDraw: true,
    flowers: 2,
  },
  {
    id: 'xiao_si_xi',
    label: '小四喜',
    tier: '64番',
    handCodes: '1z 1z 1z 2z 2z 2z 3z 3z 3z 4z 4z 5m 6m 7m',
    winCode: '7m',
    isSelfDraw: true,
    flowers: 1,
  },
  {
    id: 'xiao_san_yuan',
    label: '小三元',
    tier: '64番',
    handCodes: '5z 5z 5z 6z 6z 6z 7z 7z 2s 3s 4s 6p 7p 8p',
    winCode: '8p',
    isSelfDraw: false,
    flowers: 2,
  },
  {
    id: 'zi_yi_se',
    label: '字一色',
    tier: '64番',
    handCodes: '1z 1z 1z 2z 2z 2z 5z 5z 5z 6z 6z 6z 7z 7z',
    winCode: '7z',
    isSelfDraw: true,
    flowers: 1,
  },
  {
    id: 'si_an_ke',
    label: '四暗刻',
    tier: '64番',
    handCodes: '2m 2m 2m 5p 5p 5p 7s 7s 7s 5z 5z 5z 9m 9m',
    winCode: '9m',
    isSelfDraw: true,
    flowers: 0,
  },
  {
    id: 'yi_se_shuang_long_hui',
    label: '一色双龙会',
    tier: '64番',
    handCodes: '1m 2m 3m 1m 2m 3m 7m 8m 9m 7m 8m 9m 5m 5m',
    winCode: '5m',
    isSelfDraw: true,
    flowers: 1,
  },
  {
    id: 'qing_yi_se',
    label: '清一色',
    tier: '24番',
    handCodes: '1p 2p 3p 4p 5p 6p 7p 8p 9p 2p 2p 2p 5p 5p',
    winCode: '5p',
    isSelfDraw: true,
    flowers: 2,
  },
  {
    id: 'qi_dui',
    label: '七对',
    tier: '24番',
    handCodes: '1m 1m 4m 4m 2p 2p 7p 7p 3s 3s 8s 8s 5z 5z',
    winCode: '5z',
    isSelfDraw: false,
    flowers: 2,
  },
];

const CALLOUT_TESTS: Array<{ type: CalloutActionType; text: string; tileCode?: string }> = [
  { type: 'chi', text: '吃', tileCode: '5m' },
  { type: 'pong', text: '碰', tileCode: '5z' },
  { type: 'ming_kong', text: '明杠', tileCode: '8p' },
  { type: 'an_kong', text: '暗杠', tileCode: '1s' },
  { type: 'add_kong', text: '加杠', tileCode: '6z' },
  { type: 'flower', text: '补花', tileCode: '1f' },
  { type: 'hu', text: '和牌', tileCode: '9m' },
  { type: 'draw_game', text: '荒庄流局' },
];

export const GmDebugModal: React.FC = () => {
  const show = useGameStore((s) => s.showGmModal);
  const setShow = useGameStore((s) => s.setShowGmModal);
  const gameState = useGameStore((s) => s.gameState);
  const playerName = useGameStore((s) => s.playerName);
  const playerAvatar = useGameStore((s) => s.playerAvatar);
  const tileTheme = useGameStore((s) => s.tileTheme);
  const customBackColor = useGameStore((s) => s.customBackColor);
  const openGmPreview = useGameStore((s) => s.openGmPreview);
  const triggerCalloutPreview = useGameStore((s) => s.triggerCalloutPreview);

  const [playMode, setPlayMode] = useState<'both' | 'cinema' | 'settlement'>('both');

  if (!show || !gameState?.gmMode) return null;

  const buildMockPlayers = (): PlayerView[] => {
    const existing = gameState.players;
    const names = [playerName || 'GM 雀圣', '青龙AI', '白虎AI', '朱雀AI'];
    return [0, 1, 2, 3].map((seat) => {
      const cur = existing[seat];
      if (cur) return cur;
      return {
        seat,
        name: names[seat],
        avatar: seat === 0 ? playerAvatar : null,
        tileTheme: seat === 0 ? tileTheme : 'classic',
        customBackColor: seat === 0 ? customBackColor : '#16805f',
        isBot: seat !== 0,
        isHost: seat === 0,
        connected: true,
        ready: true,
        autoPlay: false,
        score: 100 - seat * 12,
        seatWind: seat as 0 | 1 | 2 | 3,
        handCount: 13,
        melds: [],
        flowers: [],
        discards: [],
      };
    });
  };

  const buildWinnerFromPreset = (
    preset: GmPreset,
    seat: number,
    fromSeat: number | null
  ): WinnerSettlement => {
    let tid = 5000 + seat * 100;
    const handKinds = parseTileCodes(preset.handCodes);
    const handTiles: TileInstance[] = handKinds.map((k) => ({ id: tid++, kind: k }));
    const melds: Meld[] = (preset.melds ?? []).map((m) => {
      const kinds = parseTileCodes(m.codes);
      return {
        type: m.type,
        tileKinds: kinds,
        tiles: kinds.map((k) => ({ id: tid++, kind: k })),
      };
    });
    const simpleMelds: SimpleMeld[] = melds.map((m) => ({
      type: m.type,
      tiles: [...m.tileKinds],
      concealed: m.type === 'an_kong',
    }));
    const flowers: TileInstance[] = Array.from({ length: preset.flowers }, (_, i) => ({
      id: tid++,
      kind: 34 + i,
    }));
    const winTile = codeToTileKind(preset.winCode);
    const fanResult = scoreHand(handKinds, simpleMelds, {
      isSelfDraw: preset.isSelfDraw,
      winTile,
      prevalentWind: 0,
      seatWind: seat as 0 | 1 | 2 | 3,
      flowerCount: preset.flowers,
    });
    return {
      seat,
      winTile,
      isSelfDraw: preset.isSelfDraw,
      fromSeat: preset.isSelfDraw ? null : fromSeat,
      handTiles,
      melds,
      flowers,
      fanResult,
    };
  };

  const triggerPreset = (preset: GmPreset) => {
    const players = buildMockPlayers();
    const mySeat = gameState.mySeat ?? 0;
    const discarderSeat = (mySeat + 1) % 4;
    const winner = buildWinnerFromPreset(preset, mySeat, discarderSeat);
    const mode = gameState.config.scoringMode ?? 'mcr';
    const deltas = calculateRoundPayments({
      mode,
      winners: [
        {
          seat: winner.seat,
          totalFan: winner.fanResult.totalFan,
          isSelfDraw: winner.isSelfDraw,
          fromSeat: winner.fromSeat,
        },
      ],
    });
    const totalScores = players.map((p, idx) => p.score + deltas[idx]);
    const settlement: RoundSettlement = {
      roundNumber: Math.max(1, gameState.roundNumber),
      prevalentWind: gameState.prevalentWind,
      dealerSeat: mySeat,
      isDraw: false,
      winners: [winner],
      scoreDeltas: deltas,
      totalScores,
      allHands: players.map((p) => ({
        seat: p.seat,
        hand: p.seat === winner.seat ? winner.handTiles : [],
        melds: p.seat === winner.seat ? winner.melds : [],
        flowers: p.seat === winner.seat ? winner.flowers : [],
      })),
    };

    const pWin = players[winner.seat];
    const cinema = detectGrandWinFromWinner(
      winner,
      pWin.name,
      pWin.avatar,
      pWin.tileTheme
    );

    if (playMode === 'cinema') {
      openGmPreview(cinema, null, players);
    } else if (playMode === 'settlement') {
      openGmPreview(null, settlement, players);
    } else {
      openGmPreview(cinema, settlement, players);
    }
  };

  const triggerRegularWin = () => {
    triggerPreset({
      id: 'qing_long',
      label: '清龙',
      tier: '16番',
      handCodes: '1s 2s 3s 4s 5s 6s 7s 8s 9s 3m 4m 5m 8p 8p',
      winCode: '5m',
      isSelfDraw: false,
      flowers: 2,
    });
  };

  const triggerMultiHu = () => {
    const players = buildMockPlayers();
    const w1 = buildWinnerFromPreset(GRAND_PRESETS[12], 0, 2); // 清一色
    w1.isSelfDraw = false;
    w1.fromSeat = 2;
    const w2 = buildWinnerFromPreset(GRAND_PRESETS[13], 1, 2); // 七对
    w2.isSelfDraw = false;
    w2.fromSeat = 2;

    const deltas = calculateRoundPayments({
      mode: gameState.config.scoringMode ?? 'mcr',
      winners: [w1, w2].map((w) => ({
        seat: w.seat,
        totalFan: w.fanResult.totalFan,
        isSelfDraw: false,
        fromSeat: 2,
      })),
    });
    const totalScores = players.map((p, i) => p.score + deltas[i]);
    const settlement: RoundSettlement = {
      roundNumber: Math.max(1, gameState.roundNumber),
      prevalentWind: gameState.prevalentWind,
      dealerSeat: 0,
      isDraw: false,
      winners: [w1, w2],
      scoreDeltas: deltas,
      totalScores,
      allHands: players.map((p) => ({ seat: p.seat, hand: [], melds: [], flowers: [] })),
    };
    const cinema =
      playMode === 'settlement'
        ? null
        : detectGrandWinFromWinner(w1, players[0].name, players[0].avatar, players[0].tileTheme);
    openGmPreview(cinema, playMode === 'cinema' ? null : settlement, players);
  };

  const triggerDrawSettlement = () => {
    const players = buildMockPlayers();
    const settlement: RoundSettlement = {
      roundNumber: Math.max(1, gameState.roundNumber),
      prevalentWind: gameState.prevalentWind,
      dealerSeat: 0,
      isDraw: true,
      winners: [],
      scoreDeltas: [0, 0, 0, 0],
      totalScores: players.map((p) => p.score),
      allHands: players.map((p) => ({ seat: p.seat, hand: [], melds: [], flowers: [] })),
    };
    openGmPreview(null, settlement, players);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#030816]/76 backdrop-blur-sm">
      <div className="relative w-full max-w-3xl max-h-[86vh] rounded-2xl ms-panel flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 ms-header flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-b from-rose-500 to-rose-800 border border-[#fae2a3]/70 flex items-center justify-center shadow">
              <Wrench className="w-4 h-4 text-[#fff4d4]" />
            </div>
            <div>
              <h2
                className="text-lg font-black ms-title-gold tracking-wider"
                style={{ fontFamily: '"KaiTi", "STKaiti", serif' }}
              >
                GM 动画与结算调试台
              </h2>
              <p className="text-[11px] text-[#9cb7de]">
                仅在服务端开启 <code className="text-[#fae2a3]">--gm</code> 参数时可见 · 纯预览不影响真实牌局
              </p>
            </div>
          </div>
          <button
            onClick={() => setShow(false)}
            className="p-2 rounded-lg text-[#9cb7de] hover:text-[#fff4d4] hover:bg-[#193366]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Play Mode Switch */}
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl ms-card">
            <div className="flex items-center gap-2 text-xs font-bold text-[#f3d68f]">
              <Film className="w-4 h-4" />
              <span>触发模式：</span>
            </div>
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'both', label: '大牌动画 + 结算联播' },
                  { id: 'cinema', label: '仅播放大牌动画' },
                  { id: 'settlement', label: '直接打开结算界面' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  onClick={() => setPlayMode(m.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                    playMode === m.id ? 'ms-btn-gold' : 'ms-btn-navy'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* 1. Grand Hand Cinema & Settlement Presets */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-[#f3d68f]">
              <Flame className="w-4 h-4 text-[#f59e0b]" />
              <span>役满 & 大牌型专属演出（真实 81 番算番生成）</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {GRAND_PRESETS.map((p) => (
                <button
                  key={p.id}
                  onClick={() => triggerPreset(p)}
                  className="p-2.5 rounded-xl ms-card hover:ms-card-active text-left transition-all group"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-[#fff6e0] group-hover:text-[#fae2a3]">
                      {p.label}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-[#d9a84e]/25 border border-[#f2cb74]/45 text-[10px] font-extrabold text-[#fae2a3]">
                      {p.tier}
                    </span>
                  </div>
                  <div className="text-[10px] text-[#8eaad4] mt-1">
                    {p.isSelfDraw ? '自摸' : '点炮'} · 花×{p.flowers}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* 2. Special Settlement Cases */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-[#f3d68f]">
              <Trophy className="w-4 h-4 text-[#f2cb74]" />
              <span>常规与特殊结算画面测试</span>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              <button
                onClick={triggerRegularWin}
                className="py-2.5 px-3 rounded-xl ms-btn-navy text-xs font-bold"
              >
                常规清龙和牌 (16番+)
              </button>
              <button
                onClick={triggerMultiHu}
                className="py-2.5 px-3 rounded-xl ms-btn-navy text-xs font-bold"
              >
                一炮多响（双响结算）
              </button>
              <button
                onClick={triggerDrawSettlement}
                className="py-2.5 px-3 rounded-xl ms-btn-navy text-xs font-bold"
              >
                荒庄流局结算
              </button>
            </div>
          </div>

          {/* 3. Calligraphic Action Callouts */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-[#f3d68f]">
              <Sparkles className="w-4 h-4 text-[#7dd3fc]" />
              <span>鸣牌书法印章动效测试</span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {CALLOUT_TESTS.map((c) => (
                <button
                  key={c.type}
                  onClick={() =>
                    triggerCalloutPreview({
                      actionType: c.type,
                      text: c.text,
                      subtext: playerName || 'GM 调试员',
                      seat: gameState.mySeat ?? 0,
                      avatar: playerAvatar,
                      tileKind: c.tileCode ? codeToTileKind(c.tileCode) : undefined,
                      tileTheme,
                    })
                  }
                  className="py-2 rounded-xl ms-btn-navy text-xs font-bold"
                >
                  {c.text}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
