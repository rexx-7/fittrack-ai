import { Platform } from 'react-native';

import { palette } from './themes';

/**
 * Legacy tokens — kept so existing imports keep working.
 */
export const glassTheme = {
  colors: {
    background: '#06070B',
    surface: '#171A22',
    accent: '#A3E635',
    text: '#FFFFFF',
    muted: '#858B99',

    glass: 'rgba(255,255,255,0.07)',
    glassBorder: 'rgba(255,255,255,0.12)',
    glassHighlight: 'rgba(255,255,255,0.20)',

    // Ambient light that sits *behind* the glass. Liquid Glass only reads as
    // glass when there is colour behind it to blur and bend.
    orbLime: '#A3E635',
    orbCyan: '#22D3EE',
    orbViolet: '#8B5CF6',
  },

  radius: {
    small: 14,
    medium: 20,
    large: 26,
    pill: 999,
  },

  spacing: {
    small: 8,
    medium: 16,
    large: 24,
  },
};

/**
 * Liquid Glass surface tokens. Everything is translucent so the ambient
 * background (see <GlassBackground />) shows through every surface.
 */
export const glass = {
  /** Card-level surface. */
  fill: 'rgba(255,255,255,0.045)',
  /** Controls that sit on top of a card: inputs, chips, small buttons. */
  fillRaised: 'rgba(255,255,255,0.06)',
  /** Recessed wells: search fields, media placeholders, stat tiles. */
  fillInset: 'rgba(0,0,0,0.22)',
  /** Progress / slider tracks. */
  track: 'rgba(255,255,255,0.14)',

  /** Selected / active state, tinted with the current theme's accent. */
  get tint() {
    return palette.alpha(0.16);
  },
  get tintEdge() {
    return palette.alpha(0.45);
  },
  /** Destructive state. */
  danger: 'rgba(248,113,113,0.16)',
  dangerEdge: 'rgba(248,113,113,0.40)',

  /** Hairline edge. */
  edge: 'rgba(255,255,255,0.12)',

  /**
   * Light catching the top-left rim of the glass. Spread AFTER `borderColor`
   * so the top/left sides override it.
   */
  lit: {
    borderTopColor: 'rgba(255,255,255,0.38)',
    borderLeftColor: 'rgba(255,255,255,0.24)',
  },

  /**
   * Real backdrop blur + saturation boost on web (where plain translucent
   * views can't blur). A no-op on native.
   */
  web: Platform.select({
    web: {
      backdropFilter: 'blur(22px) saturate(125%)',
      WebkitBackdropFilter: 'blur(22px) saturate(125%)',
    },
    default: {},
  }),
};

/**
 * How clear the glass is. LOWER numbers = more transparent.
 * These drive <GlassCard />, <GlassButton /> and the tab bar; the flat
 * `glass.fill` tokens above drive the cards inside the screens.
 */
export const glassMaterial = {
  /** Dark colour wash laid over the blur (cards, buttons). */
  wash: 'rgba(12,14,22,0.14)',
  /** Same, for the floating tab bar. Lower = clearer, but the bar sits over
   *  scrolling content, so don't go much below ~0.08 or labels get hard to read. */
  barWash: 'rgba(14,17,26,0.12)',
  /** Blur strength behind the tab bar (0-100). Lower = clearer. */
  barBlur: 45,
  /**
   * Android has no real backdrop blur here, so a clear bar would let page
   * content show straight through behind the icons and labels. Android gets a
   * denser fill instead. (0 = invisible, 1 = solid.)
   */
  barAndroidFill: 'rgba(18,21,30,0.88)',
  /** White sheen: bright top-left corner → faint bounce light bottom-right. */
  sheenTop: 0.13,
  sheenMid: 0.03,
  sheenBottom: 0.05,
  /** Darkening toward the bottom edge, for depth. */
  shadeBottom: 0.1,
  /** Strength of the accent tint on <GlassButton />. */
  buttonTint: 0.34,
};
