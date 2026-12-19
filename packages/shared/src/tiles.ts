/**
 * TileKind:
 *  0..8   : 1m..9m (万)
 *  9..17  : 1p..9p (筒)
 *  18..26 : 1s..9s (条)
 *  27..30 : East, South, West, North (东南西北)
 *  31..33 : Red, Green, White (中发白)
 *  34..41 : Flowers (春夏秋冬梅兰竹菊)
 */
export type TileKind = number;

export interface TileInstance {
  id: number;
  kind: TileKind;
}

export type Suit = 'wan' | 'tong' | 'tiao' | 'wind' | 'dragon' | 'flower';

export const TOTAL_STANDARD_KINDS = 34;
export const TOTAL_TILE_KINDS = 42;

export const WIND_EAST = 27;
export const WIND_SOUTH = 28;
export const WIND_WEST = 29;
export const WIND_NORTH = 30;
export const DRAGON_RED = 31;
export const DRAGON_GREEN = 32;
export const DRAGON_WHITE = 33;
export const FLOWER_START = 34;
export const FLOWER_END = 41;

const ZH_NUMS = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
const WIND_ZH = ['东风', '南风', '西风', '北风'];
const WIND_SHORT = ['东', '南', '西', '北'];
const DRAGON_ZH = ['红中', '发财', '白板'];
const DRAGON_SHORT = ['中', '发', '白'];
const FLOWER_ZH = [
  '春(花)',
  '夏(花)',
  '秋(花)',
  '冬(花)',
  '梅(花)',
  '兰(花)',
  '竹(花)',
  '菊(花)',
];
const FLOWER_SHORT = ['春', '夏', '秋', '冬', '梅', '兰', '竹', '菊'];

export function isSuitTile(kind: TileKind): boolean {
  return kind >= 0 && kind <= 26;
}

export function isWan(kind: TileKind): boolean {
  return kind >= 0 && kind <= 8;
}

export function isTong(kind: TileKind): boolean {
  return kind >= 9 && kind <= 17;
}

export function isTiao(kind: TileKind): boolean {
  return kind >= 18 && kind <= 26;
}

export function isWindTile(kind: TileKind): boolean {
  return kind >= 27 && kind <= 30;
}

export function isDragonTile(kind: TileKind): boolean {
  return kind >= 31 && kind <= 33;
}

export function isHonorTile(kind: TileKind): boolean {
  return kind >= 27 && kind <= 33;
}

export function isFlowerTile(kind: TileKind): boolean {
  return kind >= 34 && kind <= 41;
}

export function getSuitIndex(kind: TileKind): number {
  if (kind < 0 || kind > 26) return -1;
  return Math.floor(kind / 9); // 0=wan, 1=tong, 2=tiao
}

export function getSuit(kind: TileKind): Suit {
  if (kind <= 8) return 'wan';
  if (kind <= 17) return 'tong';
  if (kind <= 26) return 'tiao';
  if (kind <= 30) return 'wind';
  if (kind <= 33) return 'dragon';
  return 'flower';
}

/** Returns 1..9 for suit tiles, 0 otherwise */
export function getRank(kind: TileKind): number {
  if (kind < 0 || kind > 26) return 0;
  return (kind % 9) + 1;
}

export function makeSuitTile(suitIndex: number, rank: number): TileKind {
  return suitIndex * 9 + (rank - 1);
}

export function isTerminal(kind: TileKind): boolean {
  if (!isSuitTile(kind)) return false;
  const r = getRank(kind);
  return r === 1 || r === 9;
}

export function isSimple(kind: TileKind): boolean {
  if (!isSuitTile(kind)) return false;
  const r = getRank(kind);
  return r >= 2 && r <= 8;
}

export function isTerminalOrHonor(kind: TileKind): boolean {
  return isTerminal(kind) || isHonorTile(kind);
}

/** 绿一色牌：2条、3条、4条、6条、8条、发财 */
const GREEN_SET = new Set<TileKind>([19, 20, 21, 23, 25, DRAGON_GREEN]);
export function isGreenTile(kind: TileKind): boolean {
  return GREEN_SET.has(kind);
}

/** 推不倒牌（上下/中心对称）：1,2,3,4,5,8,9筒，2,4,5,6,8,9条，白板 */
const REVERSIBLE_SET = new Set<TileKind>([
  9, 10, 11, 12, 13, 16, 17, // 1,2,3,4,5,8,9p
  19, 21, 22, 23, 25, 26,    // 2,4,5,6,8,9s
  DRAGON_WHITE,
]);
export function isReversibleTile(kind: TileKind): boolean {
  return REVERSIBLE_SET.has(kind);
}

/** 十三幺 13 种幺九字牌 */
export const THIRTEEN_ORPHANS_KINDS: readonly TileKind[] = [
  0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33,
];

export function tileKindToZh(kind: TileKind): string {
  if (kind >= 0 && kind <= 8) return `${ZH_NUMS[kind]}万`;
  if (kind >= 9 && kind <= 17) return `${ZH_NUMS[kind - 9]}筒`;
  if (kind >= 18 && kind <= 26) return `${ZH_NUMS[kind - 18]}条`;
  if (kind >= 27 && kind <= 30) return WIND_ZH[kind - 27];
  if (kind >= 31 && kind <= 33) return DRAGON_ZH[kind - 31];
  if (kind >= 34 && kind <= 41) return FLOWER_ZH[kind - 34];
  return '未知';
}

export function tileKindToShort(kind: TileKind): string {
  if (kind >= 0 && kind <= 8) return `${kind + 1}万`;
  if (kind >= 9 && kind <= 17) return `${kind - 8}筒`;
  if (kind >= 18 && kind <= 26) return `${kind - 17}条`;
  if (kind >= 27 && kind <= 30) return WIND_SHORT[kind - 27];
  if (kind >= 31 && kind <= 33) return DRAGON_SHORT[kind - 31];
  if (kind >= 34 && kind <= 41) return FLOWER_SHORT[kind - 34];
  return '?';
}

export function tileKindToCode(kind: TileKind): string {
  if (kind >= 0 && kind <= 8) return `${kind + 1}m`;
  if (kind >= 9 && kind <= 17) return `${kind - 8}p`;
  if (kind >= 18 && kind <= 26) return `${kind - 17}s`;
  if (kind >= 27 && kind <= 33) return `${kind - 26}z`;
  if (kind >= 34 && kind <= 41) return `${kind - 33}f`;
  return '??';
}

export function codeToTileKind(code: string): TileKind {
  const c = code.trim().toLowerCase();
  const num = parseInt(c[0], 10);
  const suit = c[1];
  if (suit === 'm' && num >= 1 && num <= 9) return num - 1;
  if (suit === 'p' && num >= 1 && num <= 9) return 9 + num - 1;
  if (suit === 's' && num >= 1 && num <= 9) return 18 + num - 1;
  if (suit === 'z' && num >= 1 && num <= 7) return 27 + num - 1;
  if (suit === 'f' && num >= 1 && num <= 8) return 34 + num - 1;
  throw new Error(`Invalid tile code: ${code}`);
}

export function parseTileCodes(str: string): TileKind[] {
  return str
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(codeToTileKind);
}

export function sortTileKinds(kinds: readonly TileKind[]): TileKind[] {
  return [...kinds].sort((a, b) => a - b);
}

export function sortTiles(tiles: readonly TileInstance[]): TileInstance[] {
  return [...tiles].sort((a, b) => a.kind - b.kind || a.id - b.id);
}

export function countTileKinds(kinds: readonly TileKind[]): number[] {
  const counts = new Array<number>(TOTAL_STANDARD_KINDS).fill(0);
  for (const k of kinds) {
    if (k >= 0 && k < TOTAL_STANDARD_KINDS) {
      counts[k]++;
    }
  }
  return counts;
}

export function createDeck(enableFlowers: boolean): TileInstance[] {
  const deck: TileInstance[] = [];
  let id = 0;
  for (let kind = 0; kind < TOTAL_STANDARD_KINDS; kind++) {
    for (let copy = 0; copy < 4; copy++) {
      deck.push({ id: id++, kind });
    }
  }
  if (enableFlowers) {
    for (let kind = FLOWER_START; kind <= FLOWER_END; kind++) {
      deck.push({ id: id++, kind });
    }
  }
  return deck;
}

export function shuffleDeck<T>(items: readonly T[], rng: () => number = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
