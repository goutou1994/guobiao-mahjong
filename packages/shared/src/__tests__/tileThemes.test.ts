import { describe, expect, it } from 'vitest';
import {
  BUILTIN_THEME_CATALOG,
  collectVfxAssetStrings,
  extractJsonFromAiOutput,
  generateThemeCreatorPrompt,
  generateThemeFixPrompt,
  parseTileOverrideKey,
  resolveThemeSvgRef,
  sanitizeThemeSvg,
  validateAndNormalizeThemePack,
} from '../tileThemes.js';

describe('tileThemes shared spec, sanitizer & validator', () => {
  it('exposes the 5 built-in themes (classic + 4 themed styles)', () => {
    expect(BUILTIN_THEME_CATALOG.map((t) => t.id)).toEqual([
      'classic',
      'pikachu',
      'doraemon',
      'peashooter',
      'kirby',
    ]);
    expect(BUILTIN_THEME_CATALOG[0].supportsCustomBackColor).toBe(true);
    expect(BUILTIN_THEME_CATALOG[1].vfxPreset).toBe('lightning');
    expect(BUILTIN_THEME_CATALOG[4].sfxPreset).toBe('chime');
  });

  it('extracts JSON wrapped in markdown code fences and conversational text', () => {
    const aiReply = `好的！这是为你设计的主题包：\n\`\`\`json\n{\n  "schemaVersion": 1,\n  "meta": { "name": "水墨熊猫" }\n}\n\`\`\`\n希望你喜欢！`;
    const res = extractJsonFromAiOutput(aiReply);
    expect(res.ok).toBe(true);
    expect((res.data as { meta: { name: string } }).meta.name).toBe('水墨熊猫');
  });

  it('sanitizes valid SVGs and injects missing xmlns', () => {
    const res = sanitizeThemeSvg(`<svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="50" fill="#22c55e"/></svg>`);
    expect(res.ok).toBe(true);
    expect(res.svg).toContain('xmlns="http://www.w3.org/2000/svg"');
  });

  it('blocks XSS vectors in SVGs (script, event handlers, foreignObject, javascript:, external href)', () => {
    expect(sanitizeThemeSvg(`<svg><script>alert(1)</script></svg>`).ok).toBe(false);
    expect(sanitizeThemeSvg(`<svg onload="alert(1)"><circle r="10"/></svg>`).ok).toBe(false);
    expect(sanitizeThemeSvg(`<svg><foreignObject><div>hi</div></foreignObject></svg>`).ok).toBe(false);
    expect(sanitizeThemeSvg(`<svg><a href="javascript:alert(1)">x</a></svg>`).ok).toBe(false);
    expect(sanitizeThemeSvg(`<svg><image href="https://evil.example/tracker.png"/></svg>`).ok).toBe(false);
    expect(
      sanitizeThemeSvg(`<svg><style>@import url("https://evil.example/x.css");</style></svg>`).ok
    ).toBe(false);
  });

  it('maps canonical tile override keys cleanly', () => {
    expect(parseTileOverrideKey('1m')).toBe(0);
    expect(parseTileOverrideKey('9m')).toBe(8);
    expect(parseTileOverrideKey('1p')).toBe(9);
    expect(parseTileOverrideKey('1s')).toBe(18);
    expect(parseTileOverrideKey('east')).toBe(27);
    expect(parseTileOverrideKey('red')).toBe(31);
    expect(parseTileOverrideKey('white')).toBe(33);
    expect(parseTileOverrideKey('f1')).toBe(34);
    expect(parseTileOverrideKey('f8')).toBe(41);
    expect(parseTileOverrideKey('幺鸡')).toBe(18);
    expect(parseTileOverrideKey('unknown_tile')).toBeNull();
  });

  it('validates and normalizes a modular vector JSON theme pack with friendly partial warnings', () => {
    const raw = JSON.stringify({
      schemaVersion: 1,
      meta: {
        name: '水墨大熊猫',
        shortName: '熊猫',
        description: '竹影水墨国风麻将',
        author: '测试作者',
        swatch: '#1f2937',
        swatchSecondary: '#22c55e',
        bodyColor: '#f8fafc',
        backColor: '#111827',
        vfxPreset: 'nature',
        sfxPreset: 'pop',
      },
      motifs: {
        tongDot: `<svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="48" fill="#111827"/></svg>`,
      },
      overrides: {
        '1s': `<svg viewBox="0 0 512 680"><rect width="512" height="680" fill="#fff"/></svg>`,
      },
    });

    const res = validateAndNormalizeThemePack(raw);
    expect(res.ok).toBe(true);
    expect(res.manifest?.meta.name).toBe('水墨大熊猫');
    expect(res.manifest?.meta.vfxPreset).toBe('nature');
    expect(res.manifest?.overrides['18']).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(res.stats.motifCount).toBe(1);
    expect(res.stats.overrideCount).toBe(1);
    // Should warn gently about missing tiaoStick and back artwork while still succeeding
    expect(res.warnings.length).toBeGreaterThan(0);
  });

  it('rejects relative file references when validating standalone JSON (non-ZIP)', () => {
    const res = validateAndNormalizeThemePack({
      schemaVersion: 1,
      meta: { name: '漏打包主题' },
      motifs: { tongDot: 'assets/dot.png' },
    });
    expect(res.ok).toBe(false);
    expect(res.errors.some((e) => e.includes('ZIP'))).toBe(true);
  });

  it('generates AI creator prompt and fix prompt with user context', () => {
    const prompt = generateThemeCreatorPrompt('敦煌飞天', '小红');
    expect(prompt).toContain('敦煌飞天');
    expect(prompt).toContain('小红');
    expect(prompt).toContain('"schemaVersion": 1');
    expect(prompt).toContain('"actors"');
    expect(prompt).toContain('"emitters"');
    expect(prompt).toContain('"tileAnim"');
    expect(prompt).toContain('"sfx"');

    const fix = generateThemeFixPrompt(['缺少 meta.name', 'SVG 包含 script']);
    expect(fix).toContain('缺少 meta.name');
    expect(fix).toContain('SVG 包含 script');
  });

  it('validates AI-authored 3D VFX scene graph, svgRef resolution, synth SFX, and blocks nested SVG XSS', () => {
    const valid = validateAndNormalizeThemePack({
      schemaVersion: 1,
      meta: { name: '红色马里奥水管', swatch: '#e11d2e', swatchSecondary: '#22c55e' },
      motifs: {
        tongOne: `<svg viewBox="0 0 260 260"><circle cx="130" cy="130" r="100" fill="#e11d2e"/></svg>`,
      },
      vfx: {
        durationMs: 9999, // clamps to 900
        actors: [
          {
            shape: 'group',
            ease: 'easeOut',
            keyframes: [
              { t: 0, scale: [1, 0.05, 1], opacity: 1 },
              { t: 0.3, scale: [1, 1, 1], opacity: 1 },
              { t: 1, scale: [1, 0.02, 1], opacity: 0 },
            ],
            children: [
              { shape: 'cylinder', size: [0.42, 0.44, 0.9], color: '#22c55e', pos: [0, 0.45, 0] },
              { shape: 'cylinder', size: [0.52, 0.52, 0.2], color: '#16a34a', pos: [0, 0.9, 0] },
            ],
          },
          {
            shape: 'polyline',
            points: [
              [0, 3, 0],
              [0.2, 1.5, 0],
              [0, 0.05, 0],
            ],
            color: '#facc15',
            blending: 'additive',
          },
        ],
        emitters: [
          {
            shape: 'sprite',
            svgRef: 'motifs.tongOne',
            count: 50, // clamps to 24 total budget
            pattern: 'fountain',
            speed: 1.2,
          },
          {
            shape: 'disc',
            count: 10, // budget exhausted -> skipped cleanly
            pattern: 'radial',
          },
        ],
        tileAnim: {
          appearAt: 0.05,
          settleAt: 0.62,
          startOffset: [0, -0.2, 0],
          arcHeight: 0.85,
          startScale: 0.48,
          spinTurns: [0, 0, 0],
          ease: 'easeOut',
        },
      },
      sfx: {
        events: [
          { type: 'osc', wave: 'square', freqFrom: 988, freqTo: 1319, delay: 0.02, duration: 0.16, gain: 0.16 },
          { type: 'noise', filter: 'bandpass', freq: 2200, q: 1.8, delay: 0, duration: 0.08, gain: 0.18 },
        ],
      },
    });
    expect(valid.ok).toBe(true);
    expect(valid.manifest?.vfx?.durationMs).toBe(900);
    expect(valid.manifest?.vfx?.actors).toHaveLength(2);
    expect(valid.manifest?.vfx?.actors[0].children).toHaveLength(2);
    expect(valid.manifest?.vfx?.emitters).toHaveLength(1);
    expect(valid.manifest?.vfx?.emitters[0].count).toBe(24);
    expect(valid.manifest?.sfx?.events).toHaveLength(2);
    expect(resolveThemeSvgRef(valid.manifest!, 'motifs.tongOne')).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(collectVfxAssetStrings(valid.manifest?.vfx)).toEqual([]);

    // Rejects XSS inside nested actor SVG or emitter sprite SVG
    const xssActor = validateAndNormalizeThemePack({
      schemaVersion: 1,
      meta: { name: '恶意特效' },
      vfx: {
        actors: [
          {
            shape: 'group',
            children: [
              { shape: 'plane', svg: `<svg><script>alert(1)</script></svg>` },
            ],
          },
        ],
      },
    });
    expect(xssActor.ok).toBe(false);
    expect(xssActor.errors.some((e) => e.includes('vfx.actors[0].children[0].svg'))).toBe(true);
  });
});
