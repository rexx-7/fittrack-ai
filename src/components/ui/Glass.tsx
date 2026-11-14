import { BlurView } from 'expo-blur';
import type { BlurTint } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Platform,
  StyleProp,
  StyleSheet,
  Text,
  TextStyle,
  useWindowDimensions,
  View,
  ViewStyle,
} from 'react-native';
import { Pressable } from './Haptic';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';

import { glassMaterial as M } from '../../constants/glassTheme';
import { withAlpha } from '../../constants/themes';
import { useGlassTheme } from './GlassThemeProvider';

const IS_WEB = Platform.OS === 'web';

// iOS gets Apple's own thin-material blur. Everything else uses the dark tint.
// (Web is handled separately in <Blur /> with CSS backdrop-filter.)
const NATIVE_TINT: BlurTint =
  Platform.OS === 'ios' ? 'systemUltraThinMaterialDark' : 'dark';

/* -------------------------------------------------------------------------- */
/*  Blur                                                                      */
/* -------------------------------------------------------------------------- */

function Blur({
  intensity,
  style,
}: {
  intensity: number;
  style?: StyleProp<ViewStyle>;
}) {
  if (IS_WEB) {
    // Safari/iOS PWA: backdrop-filter with a saturation boost is what gives
    // Liquid Glass its vivid, "refracting" look.
    const filter = `blur(${Math.round(8 + intensity * 0.32)}px) saturate(125%)`;

    return (
      <View
        pointerEvents="none"
        style={[
          style,
          { backdropFilter: filter, WebkitBackdropFilter: filter } as ViewStyle,
        ]}
      />
    );
  }

  return <BlurView intensity={intensity} tint={NATIVE_TINT} style={style} />;
}

/* -------------------------------------------------------------------------- */
/*  The glass material                                                        */
/* -------------------------------------------------------------------------- */

export type GlassLayersProps = {
  radius: number;
  intensity: number;
  /** Draw the backdrop blur. Turn off for glass that sits inside other glass. */
  blur?: boolean;
  /** Colour wash laid over the blur. */
  wash?: string;
  /** Draw the lit rim. */
  rim?: boolean;
};

/**
 * Stack of layers that make up the material. Always rendered inside a parent
 * with `overflow: 'hidden'` and the same border radius.
 *
 *   1. backdrop blur
 *   2. colour wash
 *   3. diagonal sheen — bright top-left, faint bottom-right bounce light
 *   4. bottom shading for volume
 *   5. specular line along the top edge
 *   6. rim — brighter on the top/left, as if lit from above
 */
export function GlassLayers({
  radius,
  intensity,
  blur = true,
  wash = M.wash,
  rim = true,
}: GlassLayersProps) {
  return (
    <>
      {blur ? <Blur intensity={intensity} style={StyleSheet.absoluteFill} /> : null}

      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: wash }]}
      />

      <LinearGradient
        pointerEvents="none"
        colors={[
          `rgba(255,255,255,${M.sheenTop})`,
          `rgba(255,255,255,${M.sheenMid})`,
          'rgba(255,255,255,0)',
          `rgba(255,255,255,${M.sheenBottom})`,
        ]}
        locations={[0, 0.28, 0.62, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      <LinearGradient
        pointerEvents="none"
        colors={['rgba(0,0,0,0)', `rgba(0,0,0,${M.shadeBottom})`]}
        start={{ x: 0.5, y: 0.45 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      <LinearGradient
        pointerEvents="none"
        colors={[
          'rgba(255,255,255,0)',
          'rgba(255,255,255,0.65)',
          'rgba(255,255,255,0)',
        ]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={[
          styles.specular,
          { left: radius * 0.7, right: radius * 0.7 },
        ]}
      />

      {rim ? (
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, styles.rim, { borderRadius: radius }]}
        />
      ) : null}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/*  Ambient background                                                        */
/* -------------------------------------------------------------------------- */

/**
 * The light that lives behind the glass. Render once, behind the whole app
 * (see _layout.tsx), and make every screen background transparent.
 *
 * Two slowly drifting layers of soft colour give the glass something to blur
 * and refract, and add a little parallax life.
 */
export function GlassBackground() {
  const { width, height } = useWindowDimensions();
  const { theme } = useGlassTheme();

  const driftA = useRef(new Animated.Value(0)).current;
  const driftB = useRef(new Animated.Value(0)).current;

  // Native: slow drift on the native driver (no JS per frame).
  // Web: the same drift is a CSS animation defined in +html.tsx, which runs on
  // the GPU compositor — a JS-driven loop here would compete with everything
  // else for the main thread and make 120Hz displays stutter.
  useEffect(() => {
    if (IS_WEB) return;

    const makeLoop = (value: Animated.Value, duration: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(value, {
            toValue: 1,
            duration,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(value, {
            toValue: 0,
            duration,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ]),
      );

    const a = makeLoop(driftA, 15000);
    const b = makeLoop(driftB, 19000);

    a.start();
    b.start();

    return () => {
      a.stop();
      b.stop();
    };
  }, [driftA, driftB]);

  const k = theme.intensity;
  const [c1, c2, c3, c4] = theme.orbs;

  // Size the lights from a phone-sized reference. On a wide desktop window,
  // sizing them from the full width makes them overlap into a flat grey haze;
  // capping keeps each one a distinct pool of colour.
  const spread = Math.min(width, 520);

  // Wide windows have a lot of empty middle, so add two more lights there.
  const wide = width > 700;

  // Layers are oversized so drifting never reveals an edge.
  const pad = 60;
  const w = width + pad * 2;
  const h = height + pad * 2;

  const layerBase: ViewStyle = {
    position: 'absolute',
    left: -pad,
    top: -pad,
    width: w,
    height: h,
  };

  const nativeLayer = (
    value: Animated.Value,
    dx: number,
    dy: number,
  ): Animated.WithAnimatedObject<ViewStyle> => ({
    ...layerBase,
    transform: [
      { translateX: value.interpolate({ inputRange: [0, 1], outputRange: [-dx, dx] }) },
      { translateY: value.interpolate({ inputRange: [0, 1], outputRange: [dy, -dy] }) },
    ],
  });

  // One soft radial light: bright core fading to nothing.
  const orbGradient = (id: string, color: string, peak: number) => (
    <RadialGradient id={id} cx="50%" cy="50%" r="50%">
      <Stop offset="0" stopColor={color} stopOpacity={peak * k} />
      <Stop offset="0.55" stopColor={color} stopOpacity={peak * k * 0.27} />
      <Stop offset="1" stopColor={color} stopOpacity={0} />
    </RadialGradient>
  );

  const layerA = (
    <Svg width={w} height={h}>
      <Defs>
        {orbGradient('orb1', c1, 0.15)}
        {orbGradient('orb2', c2, 0.13)}
        {orbGradient('orb5', c3, 0.10)}
      </Defs>

      <Circle
        cx={pad + width * 0.92}
        cy={pad + height * 0.04}
        r={spread * 0.85}
        fill="url(#orb1)"
      />
      <Circle
        cx={pad + width * 0.02}
        cy={pad + height * 0.5}
        r={spread * 0.7}
        fill="url(#orb2)"
      />
      {wide ? (
        <Circle
          cx={pad + width * 0.55}
          cy={pad + height * 0.1}
          r={spread * 0.6}
          fill="url(#orb5)"
        />
      ) : null}
    </Svg>
  );

  const layerB = (
    <Svg width={w} height={h}>
      <Defs>
        {orbGradient('orb3', c3, 0.13)}
        {orbGradient('orb4', c4, 0.07)}
        {orbGradient('orb6', c1, 0.09)}
      </Defs>

      <Circle
        cx={pad + width * 0.15}
        cy={pad + height * 0.97}
        r={spread * 0.9}
        fill="url(#orb3)"
      />
      <Circle
        cx={pad + width * 0.95}
        cy={pad + height * 0.72}
        r={spread * 0.55}
        fill="url(#orb4)"
      />
      {wide ? (
        <Circle
          cx={pad + width * 0.45}
          cy={pad + height * 0.88}
          r={spread * 0.6}
          fill="url(#orb6)"
        />
      ) : null}
    </Svg>
  );

  return (
    <View
      pointerEvents="none"
      style={[styles.backgroundRoot, { backgroundColor: theme.baseTop }]}
    >
      <LinearGradient
        colors={[theme.baseTop, theme.baseMid, theme.baseTop]}
        locations={[0, 0.5, 1]}
        style={StyleSheet.absoluteFill}
      />

      {IS_WEB ? (
        <>
          <View {...({ dataSet: { glassDrift: 'a' } } as any)} style={layerBase}>
            {layerA}
          </View>
          <View {...({ dataSet: { glassDrift: 'b' } } as any)} style={layerBase}>
            {layerB}
          </View>
        </>
      ) : (
        <>
          <Animated.View style={nativeLayer(driftA, 34, 24)}>{layerA}</Animated.View>
          <Animated.View style={nativeLayer(driftB, 28, 30)}>{layerB}</Animated.View>
        </>
      )}
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/*  GlassCard                                                                 */
/* -------------------------------------------------------------------------- */

type GlassCardProps = {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  intensity?: number;
  /** Fallback radius. A `borderRadius` in `style` wins. */
  radius?: number;
  /** Inner padding. Defaults to true. */
  padded?: boolean;
  /** Override the colour wash, e.g. a lime tint for a highlighted card. */
  wash?: string;
};

export function GlassCard({
  children,
  style,
  intensity = 40,
  radius = 22,
  padded = true,
  wash,
}: GlassCardProps) {
  const flat = StyleSheet.flatten(style) as ViewStyle | undefined;
  const r = typeof flat?.borderRadius === 'number' ? flat.borderRadius : radius;

  return (
    <View style={[styles.cardContainer, { borderRadius: r }, style]}>
      <GlassLayers radius={r} intensity={intensity} wash={wash} />
      <View style={padded ? styles.cardContent : undefined}>{children}</View>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/*  GlassButton                                                               */
/* -------------------------------------------------------------------------- */

type GlassButtonProps = {
  title: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  disabled?: boolean;
  /** `tinted` = glass tinted with the theme accent (default). `clear` = neutral glass. */
  variant?: 'tinted' | 'clear';
};

export function GlassButton({
  title,
  onPress,
  style,
  textStyle,
  disabled = false,
  variant = 'tinted',
}: GlassButtonProps) {
  const tinted = variant === 'tinted';
  // Read the accent from React context (not a module-level variable) so the
  // button is always painted in the theme that is on screen right now.
  const { theme } = useGlassTheme();
  const flat = StyleSheet.flatten(style) as ViewStyle | undefined;
  const r = typeof flat?.borderRadius === 'number' ? flat.borderRadius : 25;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.button,
        { borderRadius: r },
        pressed && styles.buttonPressed,
        disabled && styles.buttonDisabled,
        style,
      ]}
    >
      <GlassLayers
        radius={r}
        intensity={45}
        wash={tinted ? withAlpha(theme.accent, M.buttonTint) : 'rgba(255,255,255,0.06)'}
      />

      <Text
        style={[
          styles.buttonText,
          tinted ? { color: theme.accent } : styles.buttonTextClear,
          textStyle,
        ]}
      >
        {title}
      </Text>
    </Pressable>
  );
}

/* -------------------------------------------------------------------------- */
/*  GlassBar — surface for the floating tab bar                               */
/* -------------------------------------------------------------------------- */

export function GlassBar({
  radius = 34,
  intensity = M.barBlur,
}: {
  radius?: number;
  intensity?: number;
}) {
  if (Platform.OS === 'android') {
    // Self-contained surface: the fill and a plain, single-colour border live
    // on the bar itself, so nothing depends on blur or per-side border
    // colours rendering correctly on Android.
    return (
      <View
        pointerEvents="none"
        style={[
          styles.bar,
          {
            borderRadius: radius,
            backgroundColor: M.barAndroidFill,
            borderWidth: 1,
            borderColor: 'rgba(255,255,255,0.18)',
          },
        ]}
      >
        <GlassLayers
          radius={radius}
          intensity={0}
          blur={false}
          wash="rgba(0,0,0,0)"
          rim={false}
        />
      </View>
    );
  }

  return (
    <View
      pointerEvents="none"
      style={[styles.bar, { borderRadius: radius }]}
    >
      <GlassLayers
        radius={radius}
        intensity={intensity}
        wash={M.barWash}
      />
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/*  Styles                                                                    */
/* -------------------------------------------------------------------------- */

const styles = StyleSheet.create({
  backgroundRoot: {
    ...StyleSheet.absoluteFill,
    overflow: 'hidden',
    backgroundColor: '#05060A',
  },

  specular: {
    position: 'absolute',
    top: 0,
    height: 1,
  },

  rim: {
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    borderTopColor: 'rgba(255,255,255,0.40)',
    borderLeftColor: 'rgba(255,255,255,0.22)',
    borderBottomColor: 'rgba(255,255,255,0.07)',
  },

  cardContainer: {
    overflow: 'hidden',
    backgroundColor: 'transparent',
  },
  cardContent: {
    padding: 16,
  },

  button: {
    minHeight: 50,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 22,
  },
  buttonPressed: {
    opacity: 0.8,
    transform: [{ scale: 0.97 }],
  },
  buttonDisabled: {
    opacity: 0.4,
  },
  buttonText: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  buttonTextClear: {
    color: '#FFFFFF',
  },

  bar: {
    ...StyleSheet.absoluteFill,
    overflow: 'hidden',
  },
});
