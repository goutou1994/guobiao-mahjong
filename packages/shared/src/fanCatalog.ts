import { parseTileCodes, type TileKind } from './tiles.js';

export type FanId =
  // 88
  | 'da_si_xi'
  | 'da_san_yuan'
  | 'lv_yi_se'
  | 'jiu_lian_bao_deng'
  | 'si_gang'
  | 'lian_qi_dui'
  | 'shi_san_yao'
  // 64
  | 'qing_yao_jiu'
  | 'xiao_si_xi'
  | 'xiao_san_yuan'
  | 'zi_yi_se'
  | 'si_an_ke'
  | 'yi_se_shuang_long_hui'
  // 48
  | 'yi_se_si_tong_shun'
  | 'yi_se_si_jie_gao'
  // 32
  | 'yi_se_si_bu_gao'
  | 'san_gang'
  | 'hun_yao_jiu'
  // 24
  | 'qi_dui'
  | 'qi_xing_bu_kao'
  | 'quan_shuang_ke'
  | 'qing_yi_se'
  | 'yi_se_san_tong_shun'
  | 'yi_se_san_jie_gao'
  | 'quan_da'
  | 'quan_zhong'
  | 'quan_xiao'
  // 16
  | 'qing_long'
  | 'san_se_shuang_long_hui'
  | 'yi_se_san_bu_gao'
  | 'quan_dai_wu'
  | 'san_tong_ke'
  | 'san_an_ke'
  // 12
  | 'quan_bu_kao'
  | 'zu_he_long'
  | 'da_yu_wu'
  | 'xiao_yu_wu'
  | 'san_feng_ke'
  // 8
  | 'hua_long'
  | 'tui_bu_dao'
  | 'san_se_san_tong_shun'
  | 'san_se_san_jie_gao'
  | 'wu_fan_he'
  | 'miao_shou_hui_chun'
  | 'hai_di_lao_yue'
  | 'gang_shang_kai_hua'
  | 'qiang_gang_he'
  // 6
  | 'peng_peng_he'
  | 'hun_yi_se'
  | 'san_se_san_bu_gao'
  | 'wu_men_qi'
  | 'quan_qiu_ren'
  | 'shuang_an_gang'
  | 'shuang_jian_ke'
  // 4
  | 'quan_dai_yao'
  | 'bu_qiu_ren'
  | 'shuang_ming_gang'
  | 'he_jue_zhang'
  // 2
  | 'jian_ke'
  | 'quan_feng_ke'
  | 'men_feng_ke'
  | 'men_qian_qing'
  | 'ping_he'
  | 'si_gui_yi'
  | 'shuang_tong_ke'
  | 'shuang_an_ke'
  | 'an_gang'
  | 'duan_yao'
  // 1
  | 'yi_ban_gao'
  | 'xi_xiang_feng'
  | 'lian_liu'
  | 'lao_shao_fu'
  | 'yao_jiu_ke'
  | 'ming_gang'
  | 'que_yi_men'
  | 'wu_zi'
  | 'bian_zhang'
  | 'qian_zhang'
  | 'dan_diao_jiang'
  | 'zi_mo'
  | 'hua_pai';

export interface FanDefinition {
  id: FanId;
  name: string;
  pinyin: string;
  points: number;
  category: string;
  description: string;
  example: TileKind[];
  excludes: FanId[];
  /** Hint for beginners */
  tip?: string;
}

const ex = (codes: string): TileKind[] => parseTileCodes(codes);

export const FAN_CATALOG: readonly FanDefinition[] = [
  // ======================== 88 番 (7) ========================
  {
    id: 'da_si_xi',
    name: '大四喜',
    pinyin: 'dasixi',
    points: 88,
    category: '字牌大番',
    description: '由东南西北 4 副风刻（或杠）加任意将牌组成的和牌。',
    example: ex('1z 1z 1z 2z 2z 2z 3z 3z 3z 4z 4z 4z 5m 5m'),
    excludes: ['san_feng_ke', 'peng_peng_he', 'quan_feng_ke', 'men_feng_ke', 'yao_jiu_ke'],
  },
  {
    id: 'da_san_yuan',
    name: '大三元',
    pinyin: 'dasanyuan',
    points: 88,
    category: '字牌大番',
    description: '和牌中包含中、发、白 3 副箭刻（或杠）。',
    example: ex('5z 5z 5z 6z 6z 6z 7z 7z 7z 2m 3m 4m 8p 8p'),
    excludes: ['shuang_jian_ke', 'jian_ke', 'yao_jiu_ke'],
  },
  {
    id: 'lv_yi_se',
    name: '绿一色',
    pinyin: 'lvyise',
    points: 88,
    category: '花色牌型',
    description: '和牌全部由纯绿色牌（2条、3条、4条、6条、8条、发财）组成。可不含发财（此时可兼计清一色）。',
    example: ex('2s 3s 4s 2s 3s 4s 6s 6s 6s 8s 8s 8s 6z 6z'),
    excludes: ['hun_yi_se'],
  },
  {
    id: 'jiu_lian_bao_deng',
    name: '九莲宝灯',
    pinyin: 'jiulianbaodeng',
    points: 88,
    category: '花色牌型',
    description: '门前清状态下，由一种花色按 1112345678999 组成，见同花色任意一张即和。',
    example: ex('1m 1m 1m 2m 3m 4m 5m 6m 7m 8m 9m 9m 9m 5m'),
    excludes: ['qing_yi_se', 'men_qian_qing', 'bu_qiu_ren', 'wu_zi', 'que_yi_men', 'yao_jiu_ke'],
  },
  {
    id: 'si_gang',
    name: '四杠',
    pinyin: 'sigang',
    points: 88,
    category: '刻杠牌型',
    description: '和牌中包含 4 副杠牌（明杠或暗杠均可）。',
    example: ex('1m 1m 1m 5p 5p 5p 9s 9s 9s 5z 5z 5z 2m 2m'),
    excludes: ['san_gang', 'shuang_an_gang', 'shuang_ming_gang', 'an_gang', 'ming_gang', 'peng_peng_he', 'dan_diao_jiang'],
  },
  {
    id: 'lian_qi_dui',
    name: '连七对',
    pinyin: 'lianqidui',
    points: 88,
    category: '特殊和牌',
    description: '由同一种花色 7 个连续序数对子组成的七对和牌。',
    example: ex('2p 2p 3p 3p 4p 4p 5p 5p 6p 6p 7p 7p 8p 8p'),
    excludes: ['qi_dui', 'qing_yi_se', 'men_qian_qing', 'bu_qiu_ren', 'dan_diao_jiang', 'wu_zi', 'que_yi_men', 'yi_ban_gao', 'lian_liu'],
  },
  {
    id: 'shi_san_yao',
    name: '十三幺',
    pinyin: 'shisanyao',
    points: 88,
    category: '特殊和牌',
    description: '由三种花色的 1 和 9、七种字牌各 1 张，再加其中任意 1 张作将组成。',
    example: ex('1m 9m 1p 9p 1s 9s 1z 2z 3z 4z 5z 6z 7z 1m'),
    excludes: ['wu_men_qi', 'men_qian_qing', 'bu_qiu_ren', 'dan_diao_jiang', 'hun_yao_jiu', 'quan_dai_yao'],
  },

  // ======================== 64 番 (6) ========================
  {
    id: 'qing_yao_jiu',
    name: '清幺九',
    pinyin: 'qingyaojiu',
    points: 64,
    category: '幺九牌型',
    description: '全部由序数牌的一、九刻子及一、九将牌组成的和牌（不含字牌）。',
    example: ex('1m 1m 1m 9m 9m 9m 1p 1p 1p 9s 9s 9s 1s 1s'),
    excludes: ['peng_peng_he', 'hun_yao_jiu', 'quan_dai_yao', 'yao_jiu_ke', 'shuang_tong_ke', 'wu_zi'],
  },
  {
    id: 'xiao_si_xi',
    name: '小四喜',
    pinyin: 'xiaosixi',
    points: 64,
    category: '字牌大番',
    description: '和牌中包含 3 副风刻（杠）及第 4 种风牌作将牌。',
    example: ex('1z 1z 1z 2z 2z 2z 3z 3z 3z 4z 4z 5m 6m 7m'),
    excludes: ['san_feng_ke', 'yao_jiu_ke'],
  },
  {
    id: 'xiao_san_yuan',
    name: '小三元',
    pinyin: 'xiaosanyuan',
    points: 64,
    category: '字牌大番',
    description: '和牌中包含 2 副箭刻（杠）及第 3 种箭牌作将牌。',
    example: ex('5z 5z 5z 6z 6z 6z 7z 7z 2s 3s 4s 6p 7p 8p'),
    excludes: ['shuang_jian_ke', 'jian_ke', 'yao_jiu_ke'],
  },
  {
    id: 'zi_yi_se',
    name: '字一色',
    pinyin: 'ziyise',
    points: 64,
    category: '字牌大番',
    description: '全部由风牌、箭牌组成的和牌（含七对或刻子型）。',
    example: ex('1z 1z 1z 2z 2z 2z 5z 5z 5z 6z 6z 6z 7z 7z'),
    excludes: ['peng_peng_he', 'hun_yao_jiu', 'quan_dai_yao', 'yao_jiu_ke', 'que_yi_men'],
  },
  {
    id: 'si_an_ke',
    name: '四暗刻',
    pinyin: 'sianke',
    points: 64,
    category: '刻杠牌型',
    description: '和牌中有 4 个暗刻（含暗杠）。',
    example: ex('2m 2m 2m 5p 5p 5p 7s 7s 7s 5z 5z 5z 9m 9m'),
    excludes: ['san_an_ke', 'shuang_an_ke', 'peng_peng_he', 'men_qian_qing', 'bu_qiu_ren'],
  },
  {
    id: 'yi_se_shuang_long_hui',
    name: '一色双龙会',
    pinyin: 'yiseshuanglonghui',
    points: 64,
    category: '顺子牌型',
    description: '同一种花色的 2 个老少副（123、789 各两副）加该花色 5 作将。',
    example: ex('1m 2m 3m 1m 2m 3m 7m 8m 9m 7m 8m 9m 5m 5m'),
    excludes: ['qing_yi_se', 'ping_he', 'qi_dui', 'yi_ban_gao', 'lao_shao_fu', 'wu_zi', 'que_yi_men'],
  },

  // ======================== 48 番 (2) ========================
  {
    id: 'yi_se_si_tong_shun',
    name: '一色四同顺',
    pinyin: 'yisesitongshun',
    points: 48,
    category: '顺子牌型',
    description: '同一种花色 4 副序数完全相同的顺子。',
    example: ex('3p 4p 5p 3p 4p 5p 3p 4p 5p 3p 4p 5p 8s 8s'),
    excludes: ['yi_se_san_tong_shun', 'yi_se_san_jie_gao', 'yi_ban_gao', 'si_gui_yi'],
  },
  {
    id: 'yi_se_si_jie_gao',
    name: '一色四节高',
    pinyin: 'yisesijiegao',
    points: 48,
    category: '刻杠牌型',
    description: '同一种花色 4 副序数依次递增 1 的刻子（或杠）。',
    example: ex('4s 4s 4s 5s 5s 5s 6s 6s 6s 7s 7s 7s 2m 2m'),
    excludes: ['yi_se_san_jie_gao', 'yi_se_san_tong_shun', 'peng_peng_he'],
  },

  // ======================== 32 番 (3) ========================
  {
    id: 'yi_se_si_bu_gao',
    name: '一色四步高',
    pinyin: 'yisesibugao',
    points: 32,
    category: '顺子牌型',
    description: '同一种花色 4 副依次递增 1 位或依次递增 2 位的顺子（如 123/234/345/456 或 123/345/567/789）。',
    example: ex('1m 2m 3m 2m 3m 4m 3m 4m 5m 4m 5m 6m 9p 9p'),
    excludes: ['yi_se_san_bu_gao', 'lian_liu', 'lao_shao_fu'],
  },
  {
    id: 'san_gang',
    name: '三杠',
    pinyin: 'sangang',
    points: 32,
    category: '刻杠牌型',
    description: '和牌中包含 3 副杠牌（明杠或暗杠均可）。',
    example: ex('2m 2m 2m 6p 6p 6p 8s 8s 8s 3m 4m 5m 1z 1z'),
    excludes: ['shuang_an_gang', 'shuang_ming_gang', 'an_gang', 'ming_gang'],
  },
  {
    id: 'hun_yao_jiu',
    name: '混幺九',
    pinyin: 'hunyaojiu',
    points: 32,
    category: '幺九牌型',
    description: '由序数牌一、九和字牌的刻子及将牌组成（必须同时包含幺九序数牌和字牌）。',
    example: ex('1m 1m 1m 9p 9p 9p 1s 1s 1s 1z 1z 1z 5z 5z'),
    excludes: ['peng_peng_he', 'quan_dai_yao', 'yao_jiu_ke'],
  },

  // ======================== 24 番 (9) ========================
  {
    id: 'qi_dui',
    name: '七对',
    pinyin: 'qidui',
    points: 24,
    category: '特殊和牌',
    description: '门前清状态下由 7 个对子组成和牌（允许含 4 张相同牌，计四归一）。',
    example: ex('1m 1m 4m 4m 2p 2p 7p 7p 3s 3s 8s 8s 5z 5z'),
    excludes: ['men_qian_qing', 'bu_qiu_ren', 'dan_diao_jiang'],
    tip: '新手最容易上手的高番牌型之一，摸对子多时果断考虑！',
  },
  {
    id: 'qi_xing_bu_kao',
    name: '七星不靠',
    pinyin: 'qixingbukao',
    points: 24,
    category: '特殊和牌',
    description: '包含全部 7 种字牌（东南西北中发白）各 1 张，加上 3 种花色按 147、258、369 错位组合中的 7 张单牌。',
    example: ex('1m 4m 7m 2p 5p 3s 6s 1z 2z 3z 4z 5z 6z 7z'),
    excludes: ['quan_bu_kao', 'wu_men_qi', 'men_qian_qing', 'bu_qiu_ren', 'dan_diao_jiang'],
  },
  {
    id: 'quan_shuang_ke',
    name: '全双刻',
    pinyin: 'quanshuangke',
    points: 24,
    category: '刻杠牌型',
    description: '全部由 2、4、6、8 偶数序数牌构成的刻子和将牌。',
    example: ex('2m 2m 2m 4p 4p 4p 6s 6s 6s 8s 8s 8s 2p 2p'),
    excludes: ['peng_peng_he', 'duan_yao', 'wu_zi'],
  },
  {
    id: 'qing_yi_se',
    name: '清一色',
    pinyin: 'qingyise',
    points: 24,
    category: '花色牌型',
    description: '全部由同一种花色（万、筒或条）序数牌组成的和牌。',
    example: ex('1p 2p 3p 4p 5p 6p 7p 8p 9p 2p 2p 2p 5p 5p'),
    excludes: ['wu_zi', 'que_yi_men'],
    tip: '起手某一花色达 8~9 张时可优先冲清一色。',
  },
  {
    id: 'yi_se_san_tong_shun',
    name: '一色三同顺',
    pinyin: 'yisesantongshun',
    points: 24,
    category: '顺子牌型',
    description: '同一种花色 3 副序数完全相同的顺子。',
    example: ex('2m 3m 4m 2m 3m 4m 2m 3m 4m 6p 7p 8p 9s 9s'),
    excludes: ['yi_se_san_jie_gao', 'yi_ban_gao'],
  },
  {
    id: 'yi_se_san_jie_gao',
    name: '一色三节高',
    pinyin: 'yisesanjiegao',
    points: 24,
    category: '刻杠牌型',
    description: '同一种花色 3 副序数依次递增 1 的刻子（或杠）。',
    example: ex('3p 3p 3p 4p 4p 4p 5p 5p 5p 6s 7s 8s 1m 1m'),
    excludes: ['yi_se_san_tong_shun'],
  },
  {
    id: 'quan_da',
    name: '全大',
    pinyin: 'quanda',
    points: 24,
    category: '数段牌型',
    description: '全部由序数牌 7、8、9 组成的和牌。',
    example: ex('7m 8m 9m 7p 8p 9p 7s 8s 9s 8m 8m 8m 9p 9p'),
    excludes: ['da_yu_wu', 'wu_zi'],
  },
  {
    id: 'quan_zhong',
    name: '全中',
    pinyin: 'quanzhong',
    points: 24,
    category: '数段牌型',
    description: '全部由序数牌 4、5、6 组成的和牌。',
    example: ex('4m 5m 6m 4p 5p 6p 4s 5s 6s 5m 5m 5m 6p 6p'),
    excludes: ['duan_yao', 'wu_zi'],
  },
  {
    id: 'quan_xiao',
    name: '全小',
    pinyin: 'quanxiao',
    points: 24,
    category: '数段牌型',
    description: '全部由序数牌 1、2、3 组成的和牌。',
    example: ex('1m 2m 3m 1p 2p 3p 1s 2s 3s 2m 2m 2m 3p 3p'),
    excludes: ['xiao_yu_wu', 'wu_zi'],
  },

  // ======================== 16 番 (6) ========================
  {
    id: 'qing_long',
    name: '清龙',
    pinyin: 'qinglong',
    points: 16,
    category: '顺子牌型',
    description: '同一种花色包含 123、456、789 三副顺子（一条龙）。',
    example: ex('1s 2s 3s 4s 5s 6s 7s 8s 9s 3m 4m 5m 8p 8p'),
    excludes: ['lian_liu', 'lao_shao_fu'],
    tip: '非常经典的 16 番牌型，直接稳超 8 番起和门槛！',
  },
  {
    id: 'san_se_shuang_long_hui',
    name: '三色双龙会',
    pinyin: 'sanseshuanglonghui',
    points: 16,
    category: '顺子牌型',
    description: '2 种花色各 1 副老少副（123、789），第 3 种花色的 5 作将牌。',
    example: ex('1m 2m 3m 7m 8m 9m 1p 2p 3p 7p 8p 9p 5s 5s'),
    excludes: ['xi_xiang_feng', 'lao_shao_fu', 'wu_zi', 'ping_he'],
  },
  {
    id: 'yi_se_san_bu_gao',
    name: '一色三步高',
    pinyin: 'yisesanbugao',
    points: 16,
    category: '顺子牌型',
    description: '同一种花色 3 副依次递增 1 位或依次递增 2 位的顺子（如 234/345/456 或 123/345/567）。',
    example: ex('2p 3p 4p 3p 4p 5p 4p 5p 6p 7s 8s 9s 1m 1m'),
    excludes: [],
  },
  {
    id: 'quan_dai_wu',
    name: '全带五',
    pinyin: 'quandaiwu',
    points: 16,
    category: '数段牌型',
    description: '每副顺子、刻子以及将牌中都带有序数 5。',
    example: ex('3m 4m 5m 4p 5p 6p 5s 6s 7s 5m 5m 5m 5p 5p'),
    excludes: ['duan_yao', 'wu_zi'],
  },
  {
    id: 'san_tong_ke',
    name: '三同刻',
    pinyin: 'santongke',
    points: 16,
    category: '刻杠牌型',
    description: '三种花色序数完全相同的 3 副刻子（或杠）。',
    example: ex('6m 6m 6m 6p 6p 6p 6s 6s 6s 2m 3m 4m 9p 9p'),
    excludes: ['shuang_tong_ke'],
  },
  {
    id: 'san_an_ke',
    name: '三暗刻',
    pinyin: 'sananke',
    points: 16,
    category: '刻杠牌型',
    description: '和牌中有 3 个暗刻（含暗杠）。',
    example: ex('3m 3m 3m 7p 7p 7p 2s 2s 2s 4m 5m 6m 8s 8s'),
    excludes: ['shuang_an_ke'],
  },

  // ======================== 12 番 (5) ========================
  {
    id: 'quan_bu_kao',
    name: '全不靠',
    pinyin: 'quanbukao',
    points: 12,
    category: '特殊和牌',
    description: '由三种花色错位 147/258/369 的单张与单张字牌共 14 张无重复牌组成（至少含 5 种字牌）。',
    example: ex('1m 4m 7m 2p 5p 8p 3s 6s 9s 1z 2z 3z 5z 7z'),
    excludes: ['wu_men_qi', 'men_qian_qing', 'bu_qiu_ren', 'dan_diao_jiang'],
    tip: '起手烂牌、单张和字牌极多时，全不靠就是绝佳翻盘路线！',
  },
  {
    id: 'zu_he_long',
    name: '组合龙',
    pinyin: 'zuhelong',
    points: 12,
    category: '特殊和牌',
    description: '三种花色分别凑齐 147、258、369 共 9 张牌，再加 1 副普通面子和 1 对将牌和牌。',
    example: ex('1m 4m 7m 2p 5p 8p 3s 6s 9s 4s 5s 6s 7z 7z'),
    excludes: [],
    tip: '国标特色牌型，手牌散乱但 147/258/369 齐全时很好用。',
  },
  {
    id: 'da_yu_wu',
    name: '大于五',
    pinyin: 'dayuwu',
    points: 12,
    category: '数段牌型',
    description: '全部由序数牌 6、7、8、9 组成的和牌。',
    example: ex('6m 7m 8m 7p 8p 9p 6s 7s 8s 9s 9s 9s 6p 6p'),
    excludes: ['wu_zi'],
  },
  {
    id: 'xiao_yu_wu',
    name: '小于五',
    pinyin: 'xiaoyuwu',
    points: 12,
    category: '数段牌型',
    description: '全部由序数牌 1、2、3、4 组成的和牌。',
    example: ex('1m 2m 3m 2p 3p 4p 1s 2s 3s 4s 4s 4s 2m 2m'),
    excludes: ['wu_zi'],
  },
  {
    id: 'san_feng_ke',
    name: '三风刻',
    pinyin: 'sanfengke',
    points: 12,
    category: '字牌大番',
    description: '和牌中包含 3 副不同的风刻（或杠）。',
    example: ex('1z 1z 1z 2z 2z 2z 3z 3z 3z 4m 5m 6m 8p 8p'),
    excludes: ['yao_jiu_ke'],
  },

  // ======================== 8 番 (9) ========================
  {
    id: 'hua_long',
    name: '花龙',
    pinyin: 'hualong',
    points: 8,
    category: '顺子牌型',
    description: '三种花色分别组成 123、456、789 三副顺子。',
    example: ex('1m 2m 3m 4p 5p 6p 7s 8s 9s 5m 5m 5m 2p 2p'),
    excludes: [],
    tip: '非常实用的 8 番凑番手段，一组即达起和线！',
  },
  {
    id: 'tui_bu_dao',
    name: '推不倒',
    pinyin: 'tuibudao',
    points: 8,
    category: '花色牌型',
    description: '全部由上下对称的牌组成：1/2/3/4/5/8/9筒、2/4/5/6/8/9条、白板。',
    example: ex('1p 2p 3p 4p 4p 4p 8p 8p 8p 4s 5s 6s 7z 7z'),
    excludes: ['que_yi_men'],
  },
  {
    id: 'san_se_san_tong_shun',
    name: '三色三同顺',
    pinyin: 'sansesantongshun',
    points: 8,
    category: '顺子牌型',
    description: '万、筒、条三种花色各有一副序数相同的顺子（如 456万、456筒、456条）。',
    example: ex('4m 5m 6m 4p 5p 6p 4s 5s 6s 8m 8m 8m 2p 2p'),
    excludes: ['xi_xiang_feng'],
    tip: '国标最常见的主力 8 番牌型之一！',
  },
  {
    id: 'san_se_san_jie_gao',
    name: '三色三节高',
    pinyin: 'sansesanjiegao',
    points: 8,
    category: '刻杠牌型',
    description: '三种花色序数依次递增 1 的 3 副刻子（如 3万刻、4筒刻、5条刻）。',
    example: ex('3m 3m 3m 4p 4p 4p 5s 5s 5s 7m 8m 9m 2s 2s'),
    excludes: [],
  },
  {
    id: 'wu_fan_he',
    name: '无番和',
    pinyin: 'wufanhe',
    points: 8,
    category: '特殊和牌',
    description: '和牌后除花牌外，未构成任何其他牌型番种（连自摸、无字、边嵌吊等 1 番都没有）。',
    example: ex('2m 3m 4m 5p 6p 7p 3s 4s 5s 6s 7s 8s 1z 1z'),
    excludes: [],
  },
  {
    id: 'miao_shou_hui_chun',
    name: '妙手回春',
    pinyin: 'miaoshouhuichun',
    points: 8,
    category: '和牌方式',
    description: '自摸摸取牌墙最后一张牌和牌。',
    example: ex('2m 3m 4m 5m 6m 7m 3p 4p 5p 6s 7s 8s 9p 9p'),
    excludes: ['zi_mo'],
  },
  {
    id: 'hai_di_lao_yue',
    name: '海底捞月',
    pinyin: 'haidilaoyue',
    points: 8,
    category: '和牌方式',
    description: '和别家打出的最后一张牌（牌墙已摸空后的最后一次舍牌）。',
    example: ex('2m 3m 4m 5m 6m 7m 3p 4p 5p 6s 7s 8s 9p 9p'),
    excludes: [],
  },
  {
    id: 'gang_shang_kai_hua',
    name: '杠上开花',
    pinyin: 'gangshangkaihua',
    points: 8,
    category: '和牌方式',
    description: '开杠补牌后立即自摸和牌（补花和牌不计杠上开花）。',
    example: ex('5m 5m 5m 2p 3p 4p 6p 7p 8p 3s 4s 5s 9s 9s'),
    excludes: ['zi_mo'],
  },
  {
    id: 'qiang_gang_he',
    name: '抢杠和',
    pinyin: 'qiangganghe',
    points: 8,
    category: '和牌方式',
    description: '和别家加杠（补杠）的那一张牌。',
    example: ex('2m 3m 4m 6m 7m 8m 3p 4p 5p 7s 8s 9s 5p 5p'),
    excludes: ['he_jue_zhang'],
  },

  // ======================== 6 番 (7) ========================
  {
    id: 'peng_peng_he',
    name: '碰碰和',
    pinyin: 'pengpenghe',
    points: 6,
    category: '刻杠牌型',
    description: '由 4 副刻子（或杠）加 1 对将牌组成。',
    example: ex('2m 2m 2m 5p 5p 5p 8s 8s 8s 5z 5z 5z 9m 9m'),
    excludes: [],
    tip: '碰碰和 6 番 + 箭刻/风刻/断幺/双暗刻/混一色，极易凑够 8 番起和！',
  },
  {
    id: 'hun_yi_se',
    name: '混一色',
    pinyin: 'hunyise',
    points: 6,
    category: '花色牌型',
    description: '由同一种花色的序数牌与字牌共同组成。',
    example: ex('2m 3m 4m 5m 6m 7m 8m 8m 8m 5z 5z 5z 1z 1z'),
    excludes: ['que_yi_men'],
    tip: '新手最稳的做牌路线：混一色(6) + 箭刻/风刻/门清(2) 即满 8 番起和（花牌达 8 番后再加计）！',
  },
  {
    id: 'san_se_san_bu_gao',
    name: '三色三步高',
    pinyin: 'sansesanbugao',
    points: 6,
    category: '顺子牌型',
    description: '三种花色依次递增 1 位的 3 副顺子（如 234万、345筒、456条）。',
    example: ex('2m 3m 4m 3p 4p 5p 4s 5s 6s 8p 8p 8p 5z 5z'),
    excludes: [],
    tip: '极易隐蔽成型，搭配断幺/平和/门清轻松破 8 番起和。',
  },
  {
    id: 'wu_men_qi',
    name: '五门齐',
    pinyin: 'wumenqi',
    points: 6,
    category: '组合牌型',
    description: '和牌中同时包含万、筒、条、风牌、箭牌全部 5 种牌类。',
    example: ex('2m 3m 4m 5p 6p 7p 3s 4s 5s 1z 1z 1z 5z 5z'),
    excludes: [],
  },
  {
    id: 'quan_qiu_ren',
    name: '全求人',
    pinyin: 'quanqiuren',
    points: 6,
    category: '和牌方式',
    description: '4 副面子全靠吃、碰、明杠得来，最后单钓一张别家打出的牌和牌。',
    example: ex('1m 2m 3m 5p 5p 5p 7s 8s 9s 6z 6z 6z 4m 4m'),
    excludes: ['dan_diao_jiang'],
  },
  {
    id: 'shuang_an_gang',
    name: '双暗杠',
    pinyin: 'shuangangang',
    points: 6,
    category: '刻杠牌型',
    description: '和牌中有 2 个暗杠。',
    example: ex('3m 3m 3m 7p 7p 7p 4s 5s 6s 7s 8s 9s 2m 2m'),
    excludes: ['shuang_an_ke', 'an_gang'],
  },
  {
    id: 'shuang_jian_ke',
    name: '双箭刻',
    pinyin: 'shuangjianke',
    points: 6,
    category: '字牌大番',
    description: '和牌中有 2 副箭刻（中、发、白任选其二）。',
    example: ex('5z 5z 5z 6z 6z 6z 2m 3m 4m 6p 7p 8p 3s 3s'),
    excludes: ['jian_ke', 'yao_jiu_ke'],
  },

  // ======================== 4 番 (4) ========================
  {
    id: 'quan_dai_yao',
    name: '全带幺',
    pinyin: 'quandaiyao',
    points: 4,
    category: '幺九牌型',
    description: '每副顺子、刻子和将牌中都带有幺九牌（1、9 或字牌）。',
    example: ex('1m 2m 3m 7p 8p 9p 9s 9s 9s 5z 5z 5z 1p 1p'),
    excludes: [],
  },
  {
    id: 'bu_qiu_ren',
    name: '不求人',
    pinyin: 'buqiuren',
    points: 4,
    category: '和牌方式',
    description: '门前清（无吃、碰、明杠）且自摸和牌。',
    example: ex('2m 3m 4m 5p 6p 7p 3s 4s 5s 7s 8s 9s 6m 6m'),
    excludes: ['men_qian_qing', 'zi_mo'],
  },
  {
    id: 'shuang_ming_gang',
    name: '双明杠',
    pinyin: 'shuangminggang',
    points: 4,
    category: '刻杠牌型',
    description: '和牌中有 2 个明杠（含加杠）。',
    example: ex('4m 4m 4m 8p 8p 8p 2s 3s 4s 6s 7s 8s 5m 5m'),
    excludes: ['ming_gang'],
  },
  {
    id: 'he_jue_zhang',
    name: '和绝张',
    pinyin: 'hejuezhang',
    points: 4,
    category: '和牌方式',
    description: '和牌的那张牌在牌池和副露中已亮明 3 张（即场上最后第 4 张）。',
    example: ex('2m 3m 4m 5p 6p 7p 4s 5s 6s 7s 8s 9s 8m 8m'),
    excludes: [],
  },

  // ======================== 2 番 (10) ========================
  {
    id: 'jian_ke',
    name: '箭刻',
    pinyin: 'jianke',
    points: 2,
    category: '字牌小番',
    description: '由红中、发财或白板组成的刻子（或杠）。',
    example: ex('5z 5z 5z 2m 3m 4m 5p 6p 7p 3s 4s 5s 8m 8m'),
    excludes: ['yao_jiu_ke'],
  },
  {
    id: 'quan_feng_ke',
    name: '圈风刻',
    pinyin: 'quanfengke',
    points: 2,
    category: '字牌小番',
    description: '与当前圈风相同的风牌刻子（或杠）。',
    example: ex('1z 1z 1z 2m 3m 4m 5p 6p 7p 3s 4s 5s 8m 8m'),
    excludes: ['yao_jiu_ke'],
  },
  {
    id: 'men_feng_ke',
    name: '门风刻',
    pinyin: 'menfengke',
    points: 2,
    category: '字牌小番',
    description: '与自己门风（座位风）相同的风牌刻子（或杠）。',
    example: ex('2z 2z 2z 2m 3m 4m 5p 6p 7p 3s 4s 5s 8m 8m'),
    excludes: ['yao_jiu_ke'],
  },
  {
    id: 'men_qian_qing',
    name: '门前清',
    pinyin: 'menqianqing',
    points: 2,
    category: '和牌方式',
    description: '没有吃、碰、明杠（可以有暗杠），和别家打出的牌。',
    example: ex('2m 3m 4m 5p 6p 7p 3s 4s 5s 7s 8s 9s 6m 6m'),
    excludes: [],
  },
  {
    id: 'ping_he',
    name: '平和',
    pinyin: 'pinghe',
    points: 2,
    category: '顺子牌型',
    description: '由 4 副顺子加序数牌作将组成的和牌（无字牌）。',
    example: ex('2m 3m 4m 5p 6p 7p 3s 4s 5s 6s 7s 8s 8m 8m'),
    excludes: ['wu_zi'],
  },
  {
    id: 'si_gui_yi',
    name: '四归一',
    pinyin: 'siguiyi',
    points: 2,
    category: '组合牌型',
    description: '和牌中 4 张相同的牌未开杠，而是拆分归入不同面子/将牌中。',
    example: ex('4m 4m 4m 4m 5m 6m 2p 3p 4p 7s 8s 9s 5p 5p'),
    excludes: [],
  },
  {
    id: 'shuang_tong_ke',
    name: '双同刻',
    pinyin: 'shuangtongke',
    points: 2,
    category: '刻杠牌型',
    description: '两种花色序数相同的 2 副刻子（或杠）。',
    example: ex('5m 5m 5m 5p 5p 5p 2s 3s 4s 7s 8s 9s 8m 8m'),
    excludes: [],
  },
  {
    id: 'shuang_an_ke',
    name: '双暗刻',
    pinyin: 'shuanganke',
    points: 2,
    category: '刻杠牌型',
    description: '和牌中有 2 个暗刻（含暗杠）。',
    example: ex('3m 3m 3m 7p 7p 7p 2s 3s 4s 6s 7s 8s 9m 9m'),
    excludes: [],
  },
  {
    id: 'an_gang',
    name: '暗杠',
    pinyin: 'angang',
    points: 2,
    category: '刻杠牌型',
    description: '自己摸齐 4 张相同的牌并暗杠。',
    example: ex('6m 6m 6m 2p 3p 4p 5s 6s 7s 7s 8s 9s 3p 3p'),
    excludes: [],
  },
  {
    id: 'duan_yao',
    name: '断幺',
    pinyin: 'duanyao',
    points: 2,
    category: '数段牌型',
    description: '和牌中不含任何 1、9 幺九牌及字牌（全部为 2~8 序数牌）。',
    example: ex('2m 3m 4m 5p 6p 7p 3s 4s 5s 6s 7s 8s 5m 5m'),
    excludes: ['wu_zi'],
  },

  // ======================== 1 番 (13) ========================
  {
    id: 'yi_ban_gao',
    name: '一般高',
    pinyin: 'yibangao',
    points: 1,
    category: '顺子牌型',
    description: '同一种花色 2 副序数完全相同的顺子。',
    example: ex('3m 4m 5m 3m 4m 5m 6p 7p 8p 2s 3s 4s 8s 8s'),
    excludes: [],
  },
  {
    id: 'xi_xiang_feng',
    name: '喜相逢',
    pinyin: 'xixiangfeng',
    points: 1,
    category: '顺子牌型',
    description: '两种花色各 1 副序数相同的顺子（如 456万 + 456筒）。',
    example: ex('4m 5m 6m 4p 5p 6p 2s 3s 4s 7s 8s 9s 8m 8m'),
    excludes: [],
  },
  {
    id: 'lian_liu',
    name: '连六',
    pinyin: 'lianliu',
    points: 1,
    category: '顺子牌型',
    description: '同一种花色 6 张连续序数牌组成的 2 副顺子（如 123 + 456）。',
    example: ex('1m 2m 3m 4m 5m 6m 5p 6p 7p 3s 4s 5s 8p 8p'),
    excludes: [],
  },
  {
    id: 'lao_shao_fu',
    name: '老少副',
    pinyin: 'laoshaofu',
    points: 1,
    category: '顺子牌型',
    description: '同一种花色包含 123 和 789 两副顺子。',
    example: ex('1p 2p 3p 7p 8p 9p 4m 5m 6m 3s 4s 5s 8s 8s'),
    excludes: [],
  },
  {
    id: 'yao_jiu_ke',
    name: '幺九刻',
    pinyin: 'yaojiuke',
    points: 1,
    category: '幺九牌型',
    description: '由序数牌 1、9 或非圈非门风牌组成的刻子（可重复计）。',
    example: ex('9m 9m 9m 2p 3p 4p 5s 6s 7s 4m 5m 6m 3s 3s'),
    excludes: [],
  },
  {
    id: 'ming_gang',
    name: '明杠',
    pinyin: 'minggang',
    points: 1,
    category: '刻杠牌型',
    description: '开出 1 个明杠（直杠或加杠）。',
    example: ex('5p 5p 5p 2m 3m 4m 6s 7s 8s 3s 4s 5s 9m 9m'),
    excludes: [],
  },
  {
    id: 'que_yi_men',
    name: '缺一门',
    pinyin: 'queyimen',
    points: 1,
    category: '花色牌型',
    description: '和牌中缺少万、筒、条三种花色中的一种（仅含两种花色序数牌）。',
    example: ex('2m 3m 4m 6m 7m 8m 3p 4p 5p 7p 8p 9p 5z 5z'),
    excludes: [],
  },
  {
    id: 'wu_zi',
    name: '无字',
    pinyin: 'wuzi',
    points: 1,
    category: '花色牌型',
    description: '和牌中完全不含风牌和箭牌。',
    example: ex('1m 2m 3m 5p 6p 7p 3s 4s 5s 8s 8s 8s 9m 9m'),
    excludes: [],
  },
  {
    id: 'bian_zhang',
    name: '边张',
    pinyin: 'bianzhang',
    points: 1,
    category: '听牌方式',
    description: '单和 12 听 3 或 89 听 7（多面听牌时不计边张）。',
    example: ex('1m 2m 3m 4p 5p 6p 7s 8s 9s 5m 5m 5m 2p 2p'),
    excludes: [],
  },
  {
    id: 'qian_zhang',
    name: '嵌张',
    pinyin: 'qianzhang',
    points: 1,
    category: '听牌方式',
    description: '单和两张牌之间的坎张（如 46 听 5；多面听牌时不计嵌张）。',
    example: ex('4m 5m 6m 2p 3p 4p 7s 8s 9s 5p 5p 5p 8s 8s'),
    excludes: [],
  },
  {
    id: 'dan_diao_jiang',
    name: '单钓将',
    pinyin: 'dandiaojiang',
    points: 1,
    category: '听牌方式',
    description: '单钓 1 张牌作将和牌（多面听牌时不计单钓将）。',
    example: ex('2m 3m 4m 5p 6p 7p 3s 4s 5s 7s 8s 9s 6m 6m'),
    excludes: [],
  },
  {
    id: 'zi_mo',
    name: '自摸',
    pinyin: 'zimo',
    points: 1,
    category: '和牌方式',
    description: '自己摸入和牌张成和。',
    example: ex('2m 3m 4m 5p 6p 7p 3s 4s 5s 7s 8s 9s 6m 6m'),
    excludes: [],
  },
  {
    id: 'hua_pai',
    name: '花牌',
    pinyin: 'huapai',
    points: 1,
    category: '补花加番',
    description: '每补 1 张花牌（春夏秋冬、梅兰竹菊）计 1 番。花牌不计入 8 番起和，达到 8 番起和后再叠加计分。',
    example: ex('1f 2f 3f 4f 5f 6f 7f 8f'),
    excludes: [],
    tip: '国标规则：花牌不计入 8 番起和门槛，需先靠牌型凑足 8 番，成和后每张花牌额外 +1 番。',
  },
];

export const FAN_MAP: ReadonlyMap<FanId, FanDefinition> = new Map(
  FAN_CATALOG.map((f) => [f.id, f])
);

export const FAN_POINTS_TIERS = [88, 64, 48, 32, 24, 16, 12, 8, 6, 4, 2, 1] as const;
