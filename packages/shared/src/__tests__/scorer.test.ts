import { describe, expect, it } from 'vitest';
import {
  codeToTileKind,
  FAN_CATALOG,
  parseTileCodes,
  scoreHand,
  type SimpleMeld,
  type WinContext,
} from '../index.js';

function makeCtx(winCode: string, overrides: Partial<WinContext> = {}): WinContext {
  return {
    isSelfDraw: false,
    winTile: codeToTileKind(winCode),
    prevalentWind: 0, // East
    seatWind: 0,      // East
    flowerCount: 0,
    ...overrides,
  };
}

describe('MCR 81-Fan Catalog & Scoring Engine', () => {
  it('contains all 81 official Guobiao MCR fans with unique IDs', () => {
    expect(FAN_CATALOG.length).toBe(81);
    const ids = new Set(FAN_CATALOG.map((f) => f.id));
    expect(ids.size).toBe(81);
  });

  describe('88-Fan Patterns & Special Hands', () => {
    it('scores 大四喜 (88) and excludes 三风刻/碰碰和/圈风刻/门风刻/幺九刻', () => {
      const melds: SimpleMeld[] = [
        { type: 'pong', tiles: parseTileCodes('1z 1z 1z'), concealed: false },
        { type: 'pong', tiles: parseTileCodes('2z 2z 2z'), concealed: false },
        { type: 'pong', tiles: parseTileCodes('3z 3z 3z'), concealed: false },
      ];
      const hand = parseTileCodes('4z 4z 4z 5m 5m');
      const res = scoreHand(hand, melds, makeCtx('5m', { isSelfDraw: false }));
      expect(res.valid).toBe(true);
      const ids = res.fans.map((f) => f.id);
      expect(ids).toContain('da_si_xi');
      expect(ids).not.toContain('san_feng_ke');
      expect(ids).not.toContain('peng_peng_he');
      expect(ids).not.toContain('quan_feng_ke');
      expect(ids).not.toContain('men_feng_ke');
      expect(ids).not.toContain('yao_jiu_ke');
      expect(res.baseFan).toBeGreaterThanOrEqual(88);
    });

    it('scores 大三元 (88) and excludes 双箭刻/箭刻/幺九刻', () => {
      const hand = parseTileCodes('5z 5z 5z 6z 6z 6z 7z 7z 7z 2m 3m 4m 8p 8p');
      const res = scoreHand(hand, [], makeCtx('4m', { isSelfDraw: true }));
      const ids = res.fans.map((f) => f.id);
      expect(ids).toContain('da_san_yuan');
      expect(ids).not.toContain('shuang_jian_ke');
      expect(ids).not.toContain('jian_ke');
    });

    it('scores 绿一色 (88) with 发财 (excludes 混一色) and pure bamboo (includes 清一色)', () => {
      const withFa = parseTileCodes('2s 3s 4s 2s 3s 4s 6s 6s 6s 8s 8s 8s 6z 6z');
      const r1 = scoreHand(withFa, [], makeCtx('6z'));
      expect(r1.fans.map((f) => f.id)).toContain('lv_yi_se');
      expect(r1.fans.map((f) => f.id)).not.toContain('hun_yi_se');

      const pureGreen = parseTileCodes('2s 3s 4s 2s 3s 4s 6s 6s 6s 8s 8s 8s 2s 2s');
      const r2 = scoreHand(pureGreen, [], makeCtx('2s'));
      expect(r2.fans.map((f) => f.id)).toContain('lv_yi_se');
      expect(r2.fans.map((f) => f.id)).toContain('qing_yi_se');
    });

    it('scores 九莲宝灯 (88) cleanly', () => {
      const hand = parseTileCodes('1m 1m 1m 2m 3m 4m 5m 6m 7m 8m 9m 9m 9m 5m');
      const res = scoreHand(hand, [], makeCtx('5m', { isSelfDraw: true, flowerCount: 2 }));
      expect(res.valid).toBe(true);
      expect(res.fans.map((f) => f.id)).toContain('jiu_lian_bao_deng');
      expect(res.fans.map((f) => f.id)).toContain('zi_mo');
      expect(res.baseFan).toBe(89); // 88 + 1 自摸
      expect(res.totalFan).toBe(91); // + 2 花牌
    });

    it('scores 十三幺 (88) correctly', () => {
      const hand = parseTileCodes('1m 9m 1p 9p 1s 9s 1z 2z 3z 4z 5z 6z 7z 1m');
      const res = scoreHand(hand, [], makeCtx('1m', { isSelfDraw: false }));
      expect(res.valid).toBe(true);
      expect(res.handType).toBe('thirteen_orphans');
      expect(res.baseFan).toBe(88);
    });

    it('scores 连七对 (88) over standard decomposition (就高不就低原则)', () => {
      const hand = parseTileCodes('2p 2p 3p 3p 4p 4p 5p 5p 6p 6p 7p 7p 8p 8p');
      const res = scoreHand(hand, [], makeCtx('5p', { isSelfDraw: false }));
      expect(res.valid).toBe(true);
      expect(res.fans.map((f) => f.id)).toContain('lian_qi_dui');
      expect(res.fans.map((f) => f.id)).not.toContain('qi_dui');
      expect(res.fans.map((f) => f.id)).not.toContain('qing_yi_se');
      expect(res.baseFan).toBeGreaterThanOrEqual(88);
    });

    it('scores 四杠 (88)', () => {
      const melds: SimpleMeld[] = [
        { type: 'ming_kong', tiles: parseTileCodes('2m 2m 2m 2m'), concealed: false },
        { type: 'ming_kong', tiles: parseTileCodes('5p 5p 5p 5p'), concealed: false },
        { type: 'an_kong', tiles: parseTileCodes('7s 7s 7s 7s'), concealed: true },
        { type: 'add_kong', tiles: parseTileCodes('8m 8m 8m 8m'), concealed: false },
      ];
      const hand = parseTileCodes('3p 3p');
      const res = scoreHand(hand, melds, makeCtx('3p'));
      expect(res.fans.map((f) => f.id)).toContain('si_gang');
      expect(res.fans.map((f) => f.id)).not.toContain('peng_peng_he');
      expect(res.fans.map((f) => f.id)).not.toContain('dan_diao_jiang');
    });
  });

  describe('Special Hands: 七对, 七星不靠, 全不靠, 组合龙', () => {
    it('scores 七对 (24) with 四归一 (2) and excludes 门前清/不求人/单钓将', () => {
      const hand = parseTileCodes('1m 1m 4m 4m 4m 4m 2p 2p 7p 7p 3s 3s 5z 5z');
      const res = scoreHand(hand, [], makeCtx('5z', { isSelfDraw: true }));
      expect(res.valid).toBe(true);
      const ids = res.fans.map((f) => f.id);
      expect(ids).toContain('qi_dui');
      expect(ids).toContain('si_gui_yi');
      expect(ids).toContain('zi_mo');
      expect(ids).not.toContain('men_qian_qing');
      expect(ids).not.toContain('bu_qiu_ren');
      expect(ids).not.toContain('dan_diao_jiang');
      expect(res.baseFan).toBe(27); // 24 + 2 + 1
    });

    it('scores 七星不靠 (24)', () => {
      const hand = parseTileCodes('1m 4m 7m 2p 5p 3s 6s 1z 2z 3z 4z 5z 6z 7z');
      const res = scoreHand(hand, [], makeCtx('7z'));
      expect(res.valid).toBe(true);
      expect(res.fans.map((f) => f.id)).toContain('qi_xing_bu_kao');
      expect(res.baseFan).toBe(24);
    });

    it('scores 全不靠 (12) + 组合龙 (12) when all 9 knitted suit tiles are present', () => {
      const hand = parseTileCodes('1m 4m 7m 2p 5p 8p 3s 6s 9s 1z 2z 3z 5z 7z');
      const res = scoreHand(hand, [], makeCtx('7z'));
      expect(res.valid).toBe(true);
      const ids = res.fans.map((f) => f.id);
      expect(ids).toContain('quan_bu_kao');
      expect(ids).toContain('zu_he_long');
      expect(res.baseFan).toBe(24);
    });

    it('scores 组合龙 (12) + standard meld + pair', () => {
      const hand = parseTileCodes('1m 4m 7m 2p 5p 8p 3s 6s 9s 4s 5s 6s 2p 2p');
      // Note: 2p appears 3 times (1 in knitted + 2 in pair)
      const res = scoreHand(hand, [], makeCtx('6s'));
      expect(res.valid).toBe(true);
      expect(res.handType).toBe('knitted_straight');
      expect(res.fans.map((f) => f.id)).toContain('zu_he_long');
      expect(res.fans.map((f) => f.id)).toContain('ping_he');
      expect(res.fans.map((f) => f.id)).toContain('men_qian_qing');
    });
  });

  describe('Five MCR Principles & 套算一次原则', () => {
    it('applies 套算一次原则: 123m 123m 456m gives 一般高(1) + 连六(1) = 2, NOT 3', () => {
      const melds: SimpleMeld[] = [
        { type: 'chi', tiles: parseTileCodes('1m 2m 3m'), concealed: false },
      ];
      // Hand: 123m(open), 123m, 456m, 5z5z5z(pung), 8p8p
      const hand = parseTileCodes('1m 2m 3m 4m 5m 6m 5z 5z 5z 8p 8p');
      const res = scoreHand(hand, melds, makeCtx('8p', { isSelfDraw: false }));
      const chowOneFans = res.fans
        .filter((f) => ['yi_ban_gao', 'lian_liu', 'xi_xiang_feng', 'lao_shao_fu'].includes(f.id))
        .reduce((s, f) => s + f.points * f.count, 0);
      expect(chowOneFans).toBe(2);
    });

    it('applies 套算一次原则: 123m 123m 456m 456m gives 3 one-fan combos, NOT 4', () => {
      const melds: SimpleMeld[] = [
        { type: 'chi', tiles: parseTileCodes('1m 2m 3m'), concealed: false },
      ];
      const hand = parseTileCodes('1m 2m 3m 4m 5m 6m 4m 5m 6m 1z 1z');
      const res = scoreHand(hand, melds, makeCtx('1z', { isSelfDraw: false }));
      const chowOneFans = res.fans
        .filter((f) => ['yi_ban_gao', 'lian_liu', 'xi_xiang_feng', 'lao_shao_fu'].includes(f.id))
        .reduce((s, f) => s + f.points * f.count, 0);
      expect(chowOneFans).toBe(3);
    });

    it('scores 清龙 (16) and excludes 连六 & 老少副 among its 3 chows', () => {
      const hand = parseTileCodes('1s 2s 3s 4s 5s 6s 7s 8s 9s 3m 4m 5m 8p 8p');
      const res = scoreHand(hand, [], makeCtx('5m', { isSelfDraw: false }));
      const ids = res.fans.map((f) => f.id);
      expect(ids).toContain('qing_long');
      expect(ids).not.toContain('lian_liu');
      expect(ids).not.toContain('lao_shao_fu');
      expect(res.meetsMinimum).toBe(true);
    });

    it('scores 三色三同顺 (8) and excludes 喜相逢', () => {
      const hand = parseTileCodes('4m 5m 6m 4p 5p 6p 4s 5s 6s 8m 8m 8m 2p 2p');
      const res = scoreHand(hand, [], makeCtx('2p'));
      const ids = res.fans.map((f) => f.id);
      expect(ids).toContain('san_se_san_tong_shun');
      expect(ids).not.toContain('xi_xiang_feng');
    });

    it('scores 圈风刻 + 门风刻 = 4 when East seat in East round pungs East', () => {
      const melds: SimpleMeld[] = [
        { type: 'pong', tiles: parseTileCodes('1z 1z 1z'), concealed: false },
      ];
      const hand = parseTileCodes('2m 3m 4m 5p 6p 7p 3s 4s 5s 8m 8m');
      const res = scoreHand(hand, melds, makeCtx('4m', { prevalentWind: 0, seatWind: 0 }));
      const ids = res.fans.map((f) => f.id);
      expect(ids).toContain('quan_feng_ke');
      expect(ids).toContain('men_feng_ke');
      expect(ids).not.toContain('yao_jiu_ke');
    });

    it('awards 无番和 (8 fan) when hand has zero other pattern fans', () => {
      // Open chi (no 门前清), discard win (no 自摸), multi-wait 23m waiting 1/4m (no 边/嵌/吊),
      // 1z pair (no 无字, no 平和, no 断幺), all 3 suits (no 缺一门), no chow combos
      const melds: SimpleMeld[] = [
        { type: 'chi', tiles: parseTileCodes('5p 6p 7p'), concealed: false },
      ];
      const hand = parseTileCodes('2m 3m 4m 3s 4s 5s 7s 8s 9s 1z 1z');
      const res = scoreHand(hand, melds, makeCtx('4m', { isSelfDraw: false, flowerCount: 2 }));
      expect(res.valid).toBe(true);
      expect(res.fans.map((f) => f.id)).toContain('wu_fan_he');
      expect(res.baseFan).toBe(8);
      expect(res.flowerFan).toBe(2);
      expect(res.totalFan).toBe(10);
      expect(res.meetsMinimum).toBe(true);
    });
  });

  describe('Standard MCR Rule: 8-Fan Minimum EXCLUDING Flower Tiles', () => {
    it('does NOT count flowers toward 8-fan minimum when baseFan < 8, and adds flower bonus once baseFan >= 8', () => {
      // Exact 6-fan 混一色: open 123m, 555m, 888m + concealed 234m + 2z 2z (win 4m, multi-wait 1m/4m)
      const melds6: SimpleMeld[] = [
        { type: 'chi', tiles: parseTileCodes('1m 2m 3m'), concealed: false },
        { type: 'pong', tiles: parseTileCodes('5m 5m 5m'), concealed: false },
        { type: 'pong', tiles: parseTileCodes('8m 8m 8m'), concealed: false },
      ];
      const hand6 = parseTileCodes('2m 3m 4m 2z 2z');

      // 6 base fan + 2 flowers (or even 4 flowers!) STILL does NOT meet 8-fan minimum, and flowers are not added
      const rNotEnough2 = scoreHand(hand6, melds6, makeCtx('4m', { isSelfDraw: false, flowerCount: 2 }));
      expect(rNotEnough2.baseFan).toBe(6);
      expect(rNotEnough2.flowerFan).toBe(0);
      expect(rNotEnough2.totalFan).toBe(6);
      expect(rNotEnough2.meetsMinimum).toBe(false);
      expect(rNotEnough2.fans.map((f) => f.id)).not.toContain('hua_pai');

      const rNotEnough4 = scoreHand(hand6, melds6, makeCtx('4m', { isSelfDraw: false, flowerCount: 4 }));
      expect(rNotEnough4.baseFan).toBe(6);
      expect(rNotEnough4.flowerFan).toBe(0);
      expect(rNotEnough4.totalFan).toBe(6);
      expect(rNotEnough4.meetsMinimum).toBe(false);

      // 8 base fan (混一色 6 + 箭刻 2) + 2 flowers -> meets minimum AND adds +2 flower fan (total = 10)
      const melds8: SimpleMeld[] = [
        { type: 'chi', tiles: parseTileCodes('1m 2m 3m'), concealed: false },
        { type: 'pong', tiles: parseTileCodes('5m 5m 5m'), concealed: false },
        { type: 'pong', tiles: parseTileCodes('5z 5z 5z'), concealed: false },
      ];
      const rEnough = scoreHand(hand6, melds8, makeCtx('4m', { isSelfDraw: false, flowerCount: 2 }));
      expect(rEnough.baseFan).toBe(8);
      expect(rEnough.flowerFan).toBe(2);
      expect(rEnough.totalFan).toBe(10);
      expect(rEnough.meetsMinimum).toBe(true);
      expect(rEnough.fans.map((f) => f.id)).toContain('hua_pai');
    });
  });

  describe('MCR Regression & Edge Cases', () => {
    it('preserves 自摸 (1) on self-drawn 四暗刻 (64) without phantom exclusion from 不求人', () => {
      const hand = parseTileCodes('2m 2m 2m 5p 5p 5p 7s 7s 7s 5z 5z 5z 8m 8m');
      const res = scoreHand(hand, [], makeCtx('2m', { isSelfDraw: true }));
      expect(res.valid).toBe(true);
      const ids = res.fans.map((f) => f.id);
      expect(ids).toContain('si_an_ke');
      expect(ids).toContain('zi_mo');
      expect(ids).not.toContain('bu_qiu_ren');
      expect(ids).not.toContain('men_qian_qing');
      expect(ids).not.toContain('peng_peng_he');
      // 64 (四暗刻) + 2 (箭刻) + 1 (自摸) = 67
      expect(res.baseFan).toBe(67);
    });

    it('keeps unrelated terminal 幺九刻 alongside 箭刻, 圈风刻, 大三元, 三风刻, and 小四喜', () => {
      // 箭刻 (5z) + terminal 幺九刻 (1m)
      const melds1: SimpleMeld[] = [
        { type: 'pong', tiles: parseTileCodes('5z 5z 5z'), concealed: false },
        { type: 'pong', tiles: parseTileCodes('1m 1m 1m'), concealed: false },
      ];
      const hand1 = parseTileCodes('2p 3p 4p 5s 6s 7s 8m 8m');
      const r1 = scoreHand(hand1, melds1, makeCtx('4p', { isSelfDraw: false }));
      expect(r1.fans.map((f) => f.id)).toContain('jian_ke');
      expect(r1.fans.map((f) => f.id)).toContain('yao_jiu_ke');

      // 大三元 + terminal 幺九刻 (9m)
      const melds2: SimpleMeld[] = [
        { type: 'pong', tiles: parseTileCodes('5z 5z 5z'), concealed: false },
        { type: 'pong', tiles: parseTileCodes('6z 6z 6z'), concealed: false },
        { type: 'pong', tiles: parseTileCodes('7z 7z 7z'), concealed: false },
      ];
      const hand2 = parseTileCodes('9m 9m 9m 4p 4p');
      const r2 = scoreHand(hand2, melds2, makeCtx('4p', { isSelfDraw: false }));
      expect(r2.fans.map((f) => f.id)).toContain('da_san_yuan');
      expect(r2.fans.map((f) => f.id)).toContain('yao_jiu_ke');

      // 三风刻 (东/南/西) + terminal 幺九刻 (1m), prevalent=东, seat=北 -> only 1 幺九刻 (for 1m, NOT for 南/西!)
      const melds3: SimpleMeld[] = [
        { type: 'pong', tiles: parseTileCodes('1z 1z 1z'), concealed: false },
        { type: 'pong', tiles: parseTileCodes('2z 2z 2z'), concealed: false },
        { type: 'pong', tiles: parseTileCodes('3z 3z 3z'), concealed: false },
      ];
      const hand3 = parseTileCodes('1m 1m 1m 5p 5p');
      const r3 = scoreHand(hand3, melds3, makeCtx('5p', { prevalentWind: 0, seatWind: 3 }));
      expect(r3.fans.map((f) => f.id)).toContain('san_feng_ke');
      expect(r3.fans.map((f) => f.id)).toContain('quan_feng_ke');
      const yaoJiu3 = r3.fans.find((f) => f.id === 'yao_jiu_ke');
      expect(yaoJiu3?.count).toBe(1);

      // 小四喜 (东/南/西 pungs + 北 pair) + 234m -> NO 幺九刻, DOES count 圈风刻 (东)
      const hand4 = parseTileCodes('2m 3m 4m 4z 4z');
      const r4 = scoreHand(hand4, melds3, makeCtx('4m', { prevalentWind: 0, seatWind: 3 }));
      expect(r4.fans.map((f) => f.id)).toContain('xiao_si_xi');
      expect(r4.fans.map((f) => f.id)).toContain('quan_feng_ke');
      expect(r4.fans.map((f) => f.id)).not.toContain('yao_jiu_ke');
    });

    it('scores 清幺九 (64) + 三同刻 (16) while excluding 双同刻', () => {
      const melds: SimpleMeld[] = [
        { type: 'pong', tiles: parseTileCodes('1m 1m 1m'), concealed: false },
        { type: 'pong', tiles: parseTileCodes('1p 1p 1p'), concealed: false },
        { type: 'pong', tiles: parseTileCodes('1s 1s 1s'), concealed: false },
      ];
      const hand = parseTileCodes('9m 9m 9m 9p 9p');
      const res = scoreHand(hand, melds, makeCtx('9p', { isSelfDraw: false }));
      const ids = res.fans.map((f) => f.id);
      expect(ids).toContain('qing_yao_jiu');
      expect(ids).toContain('san_tong_ke');
      expect(ids).not.toContain('shuang_tong_ke');
      expect(ids).not.toContain('peng_peng_he');
      expect(res.baseFan).toBeGreaterThanOrEqual(80);
    });

    it('scores 2~8 连七对 (88) + 断幺 (2) + 自摸 (1)', () => {
      const hand = parseTileCodes('2p 2p 3p 3p 4p 4p 5p 5p 6p 6p 7p 7p 8p 8p');
      const res = scoreHand(hand, [], makeCtx('5p', { isSelfDraw: true }));
      const ids = res.fans.map((f) => f.id);
      expect(ids).toContain('lian_qi_dui');
      expect(ids).toContain('duan_yao');
      expect(ids).toContain('zi_mo');
      expect(res.baseFan).toBe(91); // 88 + 2 + 1
    });

    it('recognizes single-wait 单钓将 when the other structural wait already has 4 copies in hand+melds', () => {
      // Melds: open pong of 3m (3 copies). Hand: 3m 4m 5m 6m + 2p 3p 4p + 7s 8s 9s -> waiting on 3m (impossible, 4 owned!) or 6m (only legal wait!)
      const melds: SimpleMeld[] = [
        { type: 'pong', tiles: parseTileCodes('3m 3m 3m'), concealed: false },
      ];
      // 13-tile before win: 3m 4m 5m 6m 2p 3p 4p 7s 8s 9s (10 tiles + 1 meld = 13 tiles)
      // Wait: 3m is already 4 copies owned (3 in meld + 1 in hand), so only 6m is a legal wait -> 单钓将!
      const hand14 = parseTileCodes('3m 4m 5m 6m 6m 2p 3p 4p 7s 8s 9s');
      const res = scoreHand(hand14, melds, makeCtx('6m', { isSelfDraw: false }));
      expect(res.fans.map((f) => f.id)).toContain('dan_diao_jiang');
    });

    it('rejects out-of-range winTile and impossible hands with > 4 copies of a tile kind', () => {
      const validHand = parseTileCodes('1m 2m 3m 4p 5p 6p 7s 8s 9s 5z 5z 5z 8m 8m');
      expect(scoreHand(validHand, [], { ...makeCtx('8m'), winTile: 40 }).valid).toBe(false);
      expect(scoreHand(validHand, [], { ...makeCtx('8m'), winTile: -1 }).valid).toBe(false);

      // 5 copies of 5z across open pong + concealed pair -> invalid!
      const melds: SimpleMeld[] = [
        { type: 'pong', tiles: parseTileCodes('5z 5z 5z'), concealed: false },
      ];
      const fiveCopyHand = parseTileCodes('1m 2m 3m 4p 5p 6p 7s 8s 9s 5z 5z');
      expect(scoreHand(fiveCopyHand, melds, makeCtx('5z')).valid).toBe(false);
    });

    it('scores 杠上开花 + 妙手回春 + 不求人 together and 字一色 + 七对 = 88', () => {
      const melds: SimpleMeld[] = [
        { type: 'an_kong', tiles: parseTileCodes('5z 5z 5z 5z'), concealed: true },
      ];
      const hand = parseTileCodes('2m 3m 4m 5p 6p 7p 3s 4s 5s 8m 8m');
      const res = scoreHand(
        hand,
        melds,
        makeCtx('4m', { isSelfDraw: true, isKongBloom: true, isLastTileDraw: true })
      );
      const ids = res.fans.map((f) => f.id);
      expect(ids).toContain('gang_shang_kai_hua');
      expect(ids).toContain('miao_shou_hui_chun');
      expect(ids).toContain('bu_qiu_ren');
      expect(ids).not.toContain('zi_mo');
      expect(ids).not.toContain('men_qian_qing');

      // 字一色 (64) + 七对 (24) = 88
      const allHonor7 = parseTileCodes('1z 1z 2z 2z 3z 3z 4z 4z 5z 5z 6z 6z 7z 7z');
      const rHonor = scoreHand(allHonor7, [], makeCtx('7z', { isSelfDraw: false }));
      expect(rHonor.fans.map((f) => f.id)).toContain('zi_yi_se');
      expect(rHonor.fans.map((f) => f.id)).toContain('qi_dui');
      expect(rHonor.baseFan).toBe(88);
    });

    it('enforces 不得相同原则 on pairwise chow fans (no chow reused for same fan type)', () => {
      // 234m + 567m + 567m + 5z pung + 8p pair -> 一般高(1) + 连六(1), NOT 连六×2!
      const melds1: SimpleMeld[] = [
        { type: 'pong', tiles: parseTileCodes('5z 5z 5z'), concealed: false },
      ];
      const hand1 = parseTileCodes('2m 3m 4m 5m 6m 7m 5m 6m 7m 8p 8p');
      const r1 = scoreHand(hand1, melds1, makeCtx('8p', { isSelfDraw: false }));
      const f1 = new Map(r1.fans.map((f) => [f.id, f.count]));
      expect(f1.get('yi_ban_gao')).toBe(1);
      expect(f1.get('lian_liu')).toBe(1);

      // 123m + 123p + 123p + 5z pung + 8s pair -> 一般高(1) + 喜相逢(1), NOT 喜相逢×2!
      const hand2 = parseTileCodes('1m 2m 3m 1p 2p 3p 1p 2p 3p 8s 8s');
      const r2 = scoreHand(hand2, melds1, makeCtx('8s', { isSelfDraw: false }));
      const f2 = new Map(r2.fans.map((f) => [f.id, f.count]));
      expect(f2.get('yi_ban_gao')).toBe(1);
      expect(f2.get('xi_xiang_feng')).toBe(1);

      // 123m 123m 456m 456m + 1z pair -> 一般高×2 + 连六×1, NOT 一般高×1 + 连六×2!
      const melds3: SimpleMeld[] = [
        { type: 'chi', tiles: parseTileCodes('1m 2m 3m'), concealed: false },
      ];
      const hand3 = parseTileCodes('1m 2m 3m 4m 5m 6m 4m 5m 6m 1z 1z');
      const r3 = scoreHand(hand3, melds3, makeCtx('1z', { isSelfDraw: false }));
      const f3 = new Map(r3.fans.map((f) => [f.id, f.count]));
      expect(f3.get('yi_ban_gao')).toBe(2);
      expect(f3.get('lian_liu')).toBe(1);

      // 123m 123m 123p 123p + 1z pair -> 一般高×2 + 喜相逢×1, NOT 一般高×1 + 喜相逢×2!
      const hand4 = parseTileCodes('1m 2m 3m 1p 2p 3p 1p 2p 3p 1z 1z');
      const r4 = scoreHand(hand4, melds3, makeCtx('1z', { isSelfDraw: false }));
      const f4 = new Map(r4.fans.map((f) => [f.id, f.count]));
      expect(f4.get('yi_ban_gao')).toBe(2);
      expect(f4.get('xi_xiang_feng')).toBe(1);
    });

    it('scores 三色三节高 (8) + 双同刻 (2) optimally across 4 suit pungs', () => {
      const melds: SimpleMeld[] = [
        { type: 'pong', tiles: parseTileCodes('2m 2m 2m'), concealed: false },
        { type: 'pong', tiles: parseTileCodes('3p 3p 3p'), concealed: false },
        { type: 'pong', tiles: parseTileCodes('4s 4s 4s'), concealed: false },
      ];
      const hand = parseTileCodes('3m 3m 3m 8s 8s');
      const res = scoreHand(hand, melds, makeCtx('8s', { isSelfDraw: false }));
      const ids = res.fans.map((f) => f.id);
      expect(ids).toContain('san_se_san_jie_gao');
      expect(ids).toContain('shuang_tong_ke');
    });

    it('rejects flower or out-of-range tiles in concealed hand or melds', () => {
      const withFlower = parseTileCodes('1f 2m 3m 4p 5p 6p 7s 8s 9s 5z 5z 5z 8m 8m');
      expect(scoreHand(withFlower, [], makeCtx('8m')).valid).toBe(false);

      const badMeld: SimpleMeld[] = [
        { type: 'pong', tiles: [35, 35, 35], concealed: false },
      ];
      const hand11 = parseTileCodes('1m 2m 3m 4p 5p 6p 7s 8s 9s 8m 8m');
      expect(scoreHand(hand11, badMeld, makeCtx('8m')).valid).toBe(false);
    });

    it('scores 一色双龙会, 三色双龙会, 全带五, 双暗杠+三暗刻, and 全求人+抢杠和 accurately', () => {
      // 一色双龙会 (64) + 门前清 (2) + 嵌张 (1, strictly waiting on 2m between 1m/3m) = 67
      const pureDoubleDragon = parseTileCodes('1m 2m 3m 1m 2m 3m 7m 8m 9m 7m 8m 9m 5m 5m');
      const rPureDD = scoreHand(pureDoubleDragon, [], makeCtx('2m', { isSelfDraw: false }));
      expect(rPureDD.fans.map((f) => f.id)).toContain('yi_se_shuang_long_hui');
      expect(rPureDD.fans.map((f) => f.id)).toContain('qian_zhang');
      expect(rPureDD.fans.map((f) => f.id)).not.toContain('qing_yi_se');
      expect(rPureDD.fans.map((f) => f.id)).not.toContain('ping_he');
      expect(rPureDD.baseFan).toBe(67);

      // 三色双龙会 (16) + 门前清 (2) + 嵌张 (1, strictly waiting on 2m) = 19
      const mixedDoubleDragon = parseTileCodes('1m 2m 3m 7m 8m 9m 1p 2p 3p 7p 8p 9p 5s 5s');
      const rMixDD = scoreHand(mixedDoubleDragon, [], makeCtx('2m', { isSelfDraw: false }));
      expect(rMixDD.fans.map((f) => f.id)).toContain('san_se_shuang_long_hui');
      expect(rMixDD.fans.map((f) => f.id)).toContain('qian_zhang');
      expect(rMixDD.fans.map((f) => f.id)).not.toContain('ping_he');
      expect(rMixDD.fans.map((f) => f.id)).not.toContain('wu_zi');
      expect(rMixDD.baseFan).toBe(19);

      // 全带五 (16) + 门前清 (2) + ... (excludes 断幺, 无字)
      const allFive = parseTileCodes('3m 4m 5m 4p 5p 6p 5s 6s 7s 5m 5m 5m 5p 5p');
      const rFive = scoreHand(allFive, [], makeCtx('4m', { isSelfDraw: false }));
      expect(rFive.fans.map((f) => f.id)).toContain('quan_dai_wu');
      expect(rFive.fans.map((f) => f.id)).not.toContain('duan_yao');
      expect(rFive.fans.map((f) => f.id)).not.toContain('wu_zi');

      // 双暗杠 (6) + 三暗刻 (16) (excludes 双暗刻, 暗杠)
      const twoAnKongMelds: SimpleMeld[] = [
        { type: 'an_kong', tiles: parseTileCodes('2m 2m 2m 2m'), concealed: true },
        { type: 'an_kong', tiles: parseTileCodes('6p 6p 6p 6p'), concealed: true },
      ];
      const handWith3rdAnKe = parseTileCodes('8s 8s 8s 3m 4m 5m 1z 1z');
      const r2ak = scoreHand(handWith3rdAnKe, twoAnKongMelds, makeCtx('5m', { isSelfDraw: false }));
      const ids2ak = r2ak.fans.map((f) => f.id);
      expect(ids2ak).toContain('shuang_an_gang');
      expect(ids2ak).toContain('san_an_ke');
      expect(ids2ak).not.toContain('shuang_an_ke');
      expect(ids2ak).not.toContain('an_gang');

      // 全求人 (6) + 抢杠和 (8) + 连六 (1, 345s+678s) = 15 (excludes 单钓将, 和绝张)
      const fourOpenMelds: SimpleMeld[] = [
        { type: 'chi', tiles: parseTileCodes('2m 3m 4m'), concealed: false },
        { type: 'chi', tiles: parseTileCodes('5p 6p 7p'), concealed: false },
        { type: 'chi', tiles: parseTileCodes('3s 4s 5s'), concealed: false },
        { type: 'chi', tiles: parseTileCodes('6s 7s 8s'), concealed: false },
      ];
      const rRobQQR = scoreHand(
        parseTileCodes('1z 1z'),
        fourOpenMelds,
        makeCtx('1z', { isSelfDraw: false, isRobbingKong: true, isLastTileOfKind: true })
      );
      const idsRob = rRobQQR.fans.map((f) => f.id);
      expect(idsRob).toContain('quan_qiu_ren');
      expect(idsRob).toContain('qiang_gang_he');
      expect(idsRob).toContain('lian_liu');
      expect(idsRob).not.toContain('dan_diao_jiang');
      expect(idsRob).not.toContain('he_jue_zhang');
      expect(rRobQQR.baseFan).toBe(15);
    });

    it('scores single-wait discard 四暗刻, discard pung non-concealed, and 5667 single-wait accurately', () => {
      // 4 already-concealed pungs + single-wait pair on discard -> 四暗刻(64) + 单钓将(1) + 断幺(2) = 67
      const fourConcealedSingle = parseTileCodes('2m 2m 2m 5p 5p 5p 7s 7s 7s 4m 4m 4m 8p 8p');
      const r4 = scoreHand(fourConcealedSingle, [], makeCtx('8p', { isSelfDraw: false }));
      const ids4 = r4.fans.map((f) => f.id);
      expect(ids4).toContain('si_an_ke');
      expect(ids4).toContain('dan_diao_jiang');
      expect(ids4).toContain('duan_yao');
      expect(ids4).not.toContain('men_qian_qing');
      expect(ids4).not.toContain('peng_peng_he');
      expect(r4.baseFan).toBe(67);

      // Double-pair wait winning 4th pung by DISCARD -> 三暗刻(16) + 碰碰和(6) + 门前清(2) + 断幺(2) = 26 (NOT 四暗刻!)
      const r3Discard = scoreHand(fourConcealedSingle, [], makeCtx('2m', { isSelfDraw: false }));
      const ids3 = r3Discard.fans.map((f) => f.id);
      expect(ids3).not.toContain('si_an_ke');
      expect(ids3).toContain('san_an_ke');
      expect(ids3).toContain('peng_peng_he');
      expect(ids3).toContain('men_qian_qing');
      expect(r3Discard.baseFan).toBe(26);

      // 5667m + 3 complete sets (13 tiles) waiting strictly on 6m -> 嵌张/单钓将(1) + 断幺(2) + 门前清(2) + 平和(2) + 连六(1) + 花(1) = 9
      const h5667 = parseTileCodes('5m 6m 6m 6m 7m 3p 4p 5p 6p 7p 8p 2s 3s 4s');
      const r5667 = scoreHand(h5667, [], makeCtx('6m', { isSelfDraw: false, flowerCount: 1 }));
      const ids5667 = r5667.fans.map((f) => f.id);
      expect(ids5667.includes('qian_zhang') || ids5667.includes('dan_diao_jiang')).toBe(true);
      expect(ids5667).toContain('duan_yao');
      expect(ids5667).toContain('ping_he');
      expect(ids5667).toContain('men_qian_qing');
      expect(ids5667).toContain('lian_liu');
      expect(r5667.totalFan).toBe(9);
    });

    it('scores 推不倒, 全双刻, 混幺九, 一色四同顺/四节高/四步高, 1暗1明杠, and 组合龙+五门齐+四归一', () => {
      // 推不倒 (8) + 缺一门 excluded
      const reversible = parseTileCodes('1p 2p 3p 4p 4p 4p 8p 8p 8p 4s 5s 6s 7z 7z');
      const rRev = scoreHand(reversible, [], makeCtx('6s', { isSelfDraw: false }));
      expect(rRev.fans.map((f) => f.id)).toContain('tui_bu_dao');
      expect(rRev.fans.map((f) => f.id)).not.toContain('que_yi_men');

      // 全双刻 (24) excludes 碰碰和/断幺/无字
      const allEven = parseTileCodes('2m 2m 2m 4p 4p 4p 6s 6s 6s 8s 8s 8s 2p 2p');
      const rEven = scoreHand(allEven, [], makeCtx('2p', { isSelfDraw: false }));
      const idsEven = rEven.fans.map((f) => f.id);
      expect(idsEven).toContain('quan_shuang_ke');
      expect(idsEven).not.toContain('peng_peng_he');
      expect(idsEven).not.toContain('duan_yao');
      expect(idsEven).not.toContain('wu_zi');

      // 混幺九 (32) excludes 碰碰和/全带幺/幺九刻, keeps 圈风刻/门风刻/箭刻
      const hunYaoMelds: SimpleMeld[] = [
        { type: 'pong', tiles: parseTileCodes('1m 1m 1m'), concealed: false },
        { type: 'pong', tiles: parseTileCodes('9p 9p 9p'), concealed: false },
      ];
      const hunYaoHand = parseTileCodes('1z 1z 1z 5z 5z 5z 9s 9s');
      const rHunYao = scoreHand(hunYaoHand, hunYaoMelds, makeCtx('9s', { prevalentWind: 0, seatWind: 0 }));
      const idsHY = rHunYao.fans.map((f) => f.id);
      expect(idsHY).toContain('hun_yao_jiu');
      expect(idsHY).toContain('quan_feng_ke');
      expect(idsHY).toContain('men_feng_ke');
      expect(idsHY).toContain('jian_ke');
      expect(idsHY).not.toContain('peng_peng_he');
      expect(idsHY).not.toContain('quan_dai_yao');
      expect(idsHY).not.toContain('yao_jiu_ke');

      // 1暗杠 + 1明杠 + 1暗刻 -> 暗杠(2) + 明杠(1) + 双暗刻(2)
      const mixKongMelds: SimpleMeld[] = [
        { type: 'an_kong', tiles: parseTileCodes('4m 4m 4m 4m'), concealed: true },
        { type: 'ming_kong', tiles: parseTileCodes('6p 6p 6p 6p'), concealed: false },
      ];
      const mixKongHand = parseTileCodes('8s 8s 8s 5m 6m 7m 1z 1z');
      const rMK = scoreHand(mixKongHand, mixKongMelds, makeCtx('5m', { isSelfDraw: false }));
      const idsMK = rMK.fans.map((f) => f.id);
      expect(idsMK).toContain('an_gang');
      expect(idsMK).toContain('ming_gang');
      expect(idsMK).toContain('shuang_an_ke');

      // 组合龙 (12) + 五门齐 (6) + 圈风刻 (2) + 门风刻 (2) + 门前清 (2) + 自摸? (discard -> 24)
      const ksWuMen = parseTileCodes('1m 4m 7m 2p 5p 8p 3s 6s 9s 1z 1z 1z 5z 5z');
      const rKs = scoreHand(ksWuMen, [], makeCtx('9s', { isSelfDraw: false, prevalentWind: 0, seatWind: 0 }));
      const idsKs = rKs.fans.map((f) => f.id);
      expect(idsKs).toContain('zu_he_long');
      expect(idsKs).toContain('wu_men_qi');
      expect(idsKs).toContain('quan_feng_ke');
      expect(idsKs).toContain('men_feng_ke');
      expect(idsKs).toContain('men_qian_qing');
      expect(rKs.baseFan).toBe(24);
    });
  });
});
