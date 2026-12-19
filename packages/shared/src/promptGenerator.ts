import { analyzeCurrentHand, buildVisibleCounts } from './analyzer.js';
import { sortTileKinds, tileKindToZh, type TileKind } from './tiles.js';
import {
  WIND_NAMES,
  type AvailableActions,
  type GameStateView,
  type Meld,
  type SimpleMeld,
} from './types.js';

function formatTileListZh(kinds: readonly TileKind[]): string {
  if (kinds.length === 0) return '无';
  return kinds.map(tileKindToZh).join('、');
}

function formatMeldZh(m: Meld): string {
  const typeLabel: Record<Meld['type'], string> = {
    chi: '吃',
    pong: '碰',
    ming_kong: '明杠',
    an_kong: '暗杠',
    add_kong: '加杠',
  };
  return `[${typeLabel[m.type]}: ${m.tileKinds.map(tileKindToZh).join(' ')}]`;
}

function toSimpleMeld(m: Meld): SimpleMeld {
  return {
    type: m.type,
    tiles: [...m.tileKinds],
    concealed: m.type === 'an_kong',
  };
}

/**
 * Generates a structured Chinese Markdown prompt optimized for ChatGPT / Claude / Gemini / DeepSeek.
 * Strictly includes only public board state + the player's own hand.
 */
export function generateAdvisorPrompt(state: GameStateView): string {
  const mySeat = state.mySeat;
  if (mySeat === null) {
    return '当前未入座，无法生成牌局提示词。';
  }
  const me = state.players[mySeat];
  if (!me || !me.hand) {
    return '当前牌局尚未发牌，无法生成提示词。';
  }

  const myHandKinds = sortTileKinds(me.hand.map((t) => t.kind));
  const mySimpleMelds = me.melds.map(toSimpleMeld);

  // Build visible counts strictly from public table + self hand
  const allPublicMelds: TileKind[][] = [];
  const allDiscards: TileKind[] = [];
  for (const p of state.players) {
    if (!p) continue;
    for (const m of p.melds) {
      // Opponent an_kong tiles are hidden; only count known tileKinds
      if (m.type !== 'an_kong' || p.seat === mySeat) {
        allPublicMelds.push(m.tileKinds);
      }
    }
    for (const d of p.discards) {
      if (!d.called) allDiscards.push(d.tile.kind);
    }
  }
  const visibleCounts = buildVisibleCounts(myHandKinds, allPublicMelds, allDiscards);

  const live = analyzeCurrentHand({
    concealed: myHandKinds,
    melds: mySimpleMelds,
    flowerCount: me.flowers.length,
    prevalentWind: state.prevalentWind,
    seatWind: me.seatWind,
    visibleCounts,
  });

  const scoringModeDesc =
    state.config.scoringMode === 'mcr'
      ? '国标标准计分（底分 8 分；点炮放铳者付 8+番数，其余两家各付 8 分；自摸三家各付 8+番数）'
      : '普通包铳模式（点炮仅由放铳者付和牌番数，其余两家不付；自摸三家各付和牌番数）';

  const seatRelation = (seat: number): string => {
    const diff = (seat - mySeat + 4) % 4;
    if (diff === 0) return '我方（本家）';
    if (diff === 1) return '下家';
    if (diff === 2) return '对家';
    return '上家';
  };

  // Current decision scenario
  const actions: AvailableActions = state.availableActions;
  const decisionLines: string[] = [];
  if (actions.canDiscard) {
    decisionLines.push(`- 当前轮到我方出牌（共 ${myHandKinds.length} 张手牌，需选择打出 1 张）。`);
    if (actions.canSelfHu && actions.selfHuResult) {
      decisionLines.push(
        `- **注意：当前可直接自摸胡牌！**（总计 ${actions.selfHuResult.totalFan} 番：${actions.selfHuResult.fans.map((f) => `${f.name}${f.count > 1 ? `×${f.count}` : ''}`).join(' + ')}）`
      );
    }
    if (actions.selfKongs.length > 0) {
      decisionLines.push(
        `- 可执行开杠：${actions.selfKongs.map((k) => `${k.type === 'an_kong' ? '暗杠' : '加杠'} ${tileKindToZh(k.tileKind)}`).join('、')}`
      );
    }
  } else if (
    actions.canClaimHu ||
    actions.canClaimPong ||
    actions.canClaimMingKong ||
    actions.chiOptions.length > 0
  ) {
    const claimedStr = actions.claimTile ? tileKindToZh(actions.claimTile.kind) : '未知';
    const fromStr =
      actions.claimFromSeat !== null && actions.claimFromSeat !== undefined
        ? seatRelation(actions.claimFromSeat)
        : '别家';
    decisionLines.push(`- ${fromStr} 打出了 **${claimedStr}**，当前我方可执行以下响应动作（也可选择“过”）：`);
    if (actions.canClaimHu && actions.claimHuResult) {
      decisionLines.push(
        `  - **胡牌**（总计 ${actions.claimHuResult.totalFan} 番：${actions.claimHuResult.fans.map((f) => `${f.name}${f.count > 1 ? `×${f.count}` : ''}`).join(' + ')}）`
      );
    }
    if (actions.canClaimPong) decisionLines.push(`  - 碰 ${claimedStr}`);
    if (actions.canClaimMingKong) decisionLines.push(`  - 明杠 ${claimedStr}`);
    for (const chi of actions.chiOptions) {
      decisionLines.push(
        `  - 吃：用手牌 [${chi.useKinds.map(tileKindToZh).join(' + ')}] 组成顺子 [${chi.sequence.map(tileKindToZh).join(' ')}]`
      );
    }
  } else {
    decisionLines.push('- 当前处于等待其他玩家行动阶段，请先帮我分析手牌做牌规划与接下来的进张重点。');
  }

  // Reference analysis text
  const refLines: string[] = [];
  refLines.push(
    `- 当前综合向听数：**${
      live.shanten.shanten < 0
        ? actions.canSelfHu
          ? '已成和牌型（可直接自摸和牌）'
          : '已成和牌型（当前不足 8 番）'
        : live.shanten.shanten === 0
          ? '已听牌'
          : `${live.shanten.shanten} 向听`
    }**`
  );
  refLines.push(
    `- 当前已确认起和基础番数：**${live.confirmedFanTotal} 番**（不含花牌；另已补花 ${me.flowers.length} 张，满 8 番起和后再加计），距 8 番起和还差 **${live.neededForEight} 番**`
  );
  if (live.confirmedFans.length > 0) {
    refLines.push(
      `- 已确认番种：${live.confirmedFans.map((f) => `${f.name}(${f.points}番${f.count > 1 ? `×${f.count}` : ''})`).join('、')}`
    );
  }
  if (live.potentialTrends.length > 0) {
    refLines.push(
      `- 潜在牌型趋势：${live.potentialTrends.map((t) => `${t.name}(${t.points}番)`).join('、')}`
    );
  }
  if (live.discardTenpaiOptions.length > 0) {
    refLines.push('- 本回合可听牌选项：');
    for (const opt of live.discardTenpaiOptions.slice(0, 4)) {
      const waitDesc = opt.waits
        .map(
          (w) =>
            `${tileKindToZh(w.tileKind)}(点炮${w.discardScore.totalFan}番/自摸${w.selfDrawScore.totalFan}番, 剩${w.remainingCount}张${w.meetsMinimumDiscard || w.meetsMinimumSelfDraw ? '' : ', 不足8番'})`
        )
        .join('；');
      refLines.push(`  - 打 **${tileKindToZh(opt.discardKind)}** → 听：${waitDesc}`);
    }
  } else if (live.waits.length > 0) {
    const waitDesc = live.waits
      .map(
        (w) =>
          `${tileKindToZh(w.tileKind)}(点炮${w.discardScore.totalFan}番/自摸${w.selfDrawScore.totalFan}番, 剩${w.remainingCount}张${w.meetsMinimumDiscard || w.meetsMinimumSelfDraw ? '' : ', 不足8番'})`
      )
      .join('；');
    refLines.push(`- 当前听牌：${waitDesc}`);
  }

  // Four players table info
  const tableLines: string[] = [];
  for (let offset = 0; offset < 4; offset++) {
    const seat = (mySeat + offset) % 4;
    const p = state.players[seat];
    if (!p) continue;
    const tag = `${seatRelation(seat)}【${p.name} · ${WIND_NAMES[p.seatWind]}风${seat === state.dealerSeat ? ' · 庄家' : ''}】`;
    const meldStr = p.melds.length > 0 ? p.melds.map(formatMeldZh).join(' ') : '无';
    const discardStr =
      p.discards.length > 0
        ? p.discards.map((d) => `${tileKindToZh(d.tile.kind)}${d.called ? '(被鸣)' : ''}`).join(' → ')
        : '暂无';
    tableLines.push(
      `### ${tag}（当前分数：${p.score}，补花：${p.flowers.length} 张）\n- 副露：${meldStr}\n- 牌河弃牌（按出牌先后）：${discardStr}`
    );
  }

  return `# 中国国标麻将（MCR）AI 军师求助

你是一位精通**中国国标麻将（MCR 81 番）**的职业麻将教练。请结合以下真实牌局信息，为我给出清晰、可执行的决策建议。

## 一、本局规则前提
- **麻将种类**：中国国标麻将（81 番规则，遵循不重复、不拆移、套算一次等五大计番原则）
- **起和条件**：**8 番起和，花牌不计入 8 番起和门槛**（牌型达到 8 番起和后，每张花牌额外 +1 番）
- **花牌设置**：${state.config.enableFlowers ? '开启花牌（144 张）' : '关闭花牌（136 张）'}
- **计分模式**：${scoringModeDesc}

## 二、当前局况
- **第 ${state.roundNumber} / ${state.totalRounds} 盘** ｜ 圈风：**${WIND_NAMES[state.prevalentWind]}风圈** ｜ 我方门风：**${WIND_NAMES[me.seatWind]}风**${mySeat === state.dealerSeat ? '（庄家）' : ''}
- **牌山剩余**：${state.wallRemaining} 张
- **四家当前分数**：${state.players
    .filter((p): p is NonNullable<typeof p> => Boolean(p))
    .map((p) => `${seatRelation(p.seat)}(${WIND_NAMES[p.seatWind]}): ${p.score}`)
    .join(' ｜ ')}

## 三、我方手牌与状态
- **暗手牌（共 ${myHandKinds.length} 张）**：${formatTileListZh(myHandKinds)}
- **我方副露**：${me.melds.length > 0 ? me.melds.map(formatMeldZh).join(' ') : '无'}
- **已补花牌（${me.flowers.length} 张，满 8 番起和后另计 ${me.flowers.length} 番）**：${formatTileListZh(me.flowers.map((f) => f.kind))}

### 系统辅助参考（仅供参考）
${refLines.join('\n')}

## 四、四家牌河与副露明细
${tableLines.join('\n\n')}

## 五、当前待决策场景
${decisionLines.join('\n')}

## 六、请按以下结构给出建议
1. **首选动作 / 舍牌**：直接给出最推荐的 1 个决定及核心理由；
2. **备选方案**：给出 1 个替代打法（如偏攻/偏守的区别）；
3. **目标番型与凑够 8 番的路径**：明确主攻什么番型组合（提醒如何通过牌型组合与进张稳达 8 番起和，花牌仅在达 8 番后加分）；
4. **点炮防守与读牌分析**：根据各家牌河与副露，指出哪几类牌当前风险较高需要谨防。`;
}
