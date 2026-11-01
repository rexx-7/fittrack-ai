import { StyleSheet } from 'react-native';

export type ThemeId =
  | 'aurora'
  | 'ocean'
  | 'sunset'
  | 'rose'
  | 'emerald'
  | 'midnight'
  | 'graphite';

export type GlassThemeDef = {
  id: ThemeId;
  name: string;
  /** Brand colour: buttons, progress, selected states, tab highlight. */
  accent: string;
  /** Near-black canvas the ambient light sits on. */
  baseTop: string;
  baseMid: string;
  /**
   * Four soft lights behind the glass, in order:
   * top-right, left-middle, bottom-left, right-lower.
   */
  orbs: [string, string, string, string];
  /** Overall strength of the ambient light (1 = default). */
  intensity: number;
};

export const THEMES: GlassThemeDef[] = [
  {
    id: 'aurora',
    name: 'Aurora',
    accent: '#A3E635',
    baseTop: '#05060A',
    baseMid: '#0A0D15',
    orbs: ['#A3E635', '#8B5CF6', '#22D3EE', '#A3E635'],
    intensity: 1,
  },
  {
    id: 'ocean',
    name: 'Ocean',
    accent: '#38BDF8',
    baseTop: '#040910',
    baseMid: '#08121C',
    orbs: ['#38BDF8', '#6366F1', '#14B8A6', '#38BDF8'],
    intensity: 1,
  },
  {
    id: 'sunset',
    name: 'Sunset',
    accent: '#FB923C',
    baseTop: '#0B0608',
    baseMid: '#150C12',
    orbs: ['#FB923C', '#EC4899', '#8B5CF6', '#FBBF24'],
    intensity: 1,
  },
  {
    id: 'rose',
    name: 'Rose',
    accent: '#F472B6',
    baseTop: '#0B050A',
    baseMid: '#160A14',
    orbs: ['#F472B6', '#A855F7', '#FB7185', '#F472B6'],
    intensity: 1,
  },
  {
    id: 'emerald',
    name: 'Emerald',
    accent: '#34D399',
    baseTop: '#030A08',
    baseMid: '#07130F',
    orbs: ['#34D399', '#22D3EE', '#A3E635', '#10B981'],
    intensity: 1,
  },
  {
    id: 'midnight',
    name: 'Midnight',
    accent: '#A78BFA',
    baseTop: '#05050F',
    baseMid: '#0B0A1C',
    orbs: ['#8B5CF6', '#3B82F6', '#EC4899', '#A78BFA'],
    intensity: 1,
  },
  {
    id: 'graphite',
    name: 'Graphite',
    accent: '#E5E7EB',
    baseTop: '#060607',
    baseMid: '#0D0D10',
    orbs: ['#9CA3AF', '#64748B', '#94A3B8', '#9CA3AF'],
    intensity: 0.8,
  },
];

export const DEFAULT_THEME_ID: ThemeId = 'aurora';
export const THEME_STORAGE_KEY = '@fittrack_ai_theme_v1';

export function isThemeId(value: unknown): value is ThemeId {
  return THEMES.some((t) => t.id === value);
}

export function getTheme(id: string): GlassThemeDef {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

/** A hex colour at a given opacity, e.g. withAlpha('#A78BFA', 0.4). Pure. */
export function withAlpha(hex: string, opacity: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${opacity})`;
}

function lighten(hex: string, amount: number): string {
  const [r, g, b] = hexToRgb(hex).map((c) =>
    Math.round(c + (255 - c) * amount),
  );
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Live palette. Read it at render time (never cache it in a module-level
 * constant) so that switching theme takes effect without a reload.
 */
type Palette = {
  id: string;
  accent: string;
  accentLight: string;
  rgb: [number, number, number];
  /** The accent at a given opacity, e.g. palette.alpha(0.16). */
  alpha(opacity: number): string;
};

// Kept on globalThis so there is only ever ONE palette, even if this module
// gets evaluated twice (Fast Refresh can do that). Two copies would let some
// components keep painting a previous theme's accent.
const globalScope = globalThis as unknown as { __glassPalette?: Palette };

if (!globalScope.__glassPalette) {
  globalScope.__glassPalette = {
    id: DEFAULT_THEME_ID as string,
    accent: '#A3E635',
    accentLight: '#C8F58C',
    rgb: [163, 230, 53],
    alpha(opacity: number): string {
      const [r, g, b] = this.rgb;
      return `rgba(${r},${g},${b},${opacity})`;
    },
  };
}

export const palette: Palette = globalScope.__glassPalette;

export function applyTheme(id: string) {
  const theme = getTheme(id);

  palette.id = theme.id;
  palette.accent = theme.accent;
  palette.accentLight = lighten(theme.accent, 0.35);
  palette.rgb = hexToRgb(theme.accent);
}

applyTheme(DEFAULT_THEME_ID);

/**
 * Drop-in for `StyleSheet.create` whose values can depend on `palette`.
 *
 * The factory runs lazily the first time a style is read under a given theme
 * and the result is cached per theme, so reading `styles.card` costs the same
 * as a normal StyleSheet after the first access.
 */
export function themedStyles<
  T extends StyleSheet.NamedStyles<T> | StyleSheet.NamedStyles<any>,
>(factory: () => T | StyleSheet.NamedStyles<T>): T {
  const cache = new Map<string, any>();

  return new Proxy({} as T, {
    get(_target, key) {
      let sheet = cache.get(palette.id);

      if (!sheet) {
        sheet = StyleSheet.create(factory() as any);
        cache.set(palette.id, sheet);
      }

      return sheet[key];
    },
  });
}
