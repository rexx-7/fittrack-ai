import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Pressable } from './Haptic';

import { THEMES } from '../../constants/themes';
import { GlassCard } from './Glass';
import { useGlassTheme } from './GlassThemeProvider';

/**
 * Horizontal row of theme previews. Tapping one switches the whole app live
 * and saves the choice.
 */
export function ThemePicker() {
  const { themeId, setThemeId } = useGlassTheme();

  return (
    <GlassCard style={styles.card} padded={false}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
      >
        {THEMES.map((t) => {
          const selected = t.id === themeId;

          return (
            <Pressable
              key={t.id}
              onPress={() => setThemeId(t.id)}
              accessibilityRole="button"
              accessibilityLabel={`${t.name} theme`}
              accessibilityState={{ selected }}
              style={({ pressed }) => [
                styles.item,
                pressed && styles.itemPressed,
              ]}
            >
              <View
                style={[
                  styles.preview,
                  selected && { borderColor: t.accent, borderWidth: 2 },
                ]}
              >
                <LinearGradient
                  colors={[t.baseTop, t.baseMid]}
                  style={StyleSheet.absoluteFill}
                />

                {/* Two stacked circles per light fake a soft falloff. */}
                <View style={[styles.orbOuter, styles.orbTopRight, { backgroundColor: t.orbs[0] }]} />
                <View style={[styles.orbInner, styles.orbTopRightInner, { backgroundColor: t.orbs[0] }]} />
                <View style={[styles.orbOuter, styles.orbBottomLeft, { backgroundColor: t.orbs[1] }]} />
                <View style={[styles.orbInner, styles.orbBottomLeftInner, { backgroundColor: t.orbs[1] }]} />

                {/* Mini glass card */}
                <View style={styles.mockCard}>
                  <View style={[styles.mockBar, { backgroundColor: t.accent }]} />
                  <View style={styles.mockLine} />
                  <View style={[styles.mockLine, styles.mockLineShort]} />
                </View>

                {selected ? (
                  <View style={[styles.check, { backgroundColor: t.accent }]}>
                    <Text style={styles.checkText}>✓</Text>
                  </View>
                ) : null}
              </View>

              <Text style={[styles.name, selected && styles.nameSelected]}>
                {t.name}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: 16,
    borderRadius: 24,
  },
  row: {
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 12,
  },
  item: {
    width: 84,
    alignItems: 'center',
  },
  itemPressed: {
    opacity: 0.8,
    transform: [{ scale: 0.97 }],
  },
  preview: {
    width: 84,
    height: 108,
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  orbOuter: {
    position: 'absolute',
    width: 86,
    height: 86,
    borderRadius: 43,
    opacity: 0.16,
  },
  orbInner: {
    position: 'absolute',
    width: 46,
    height: 46,
    borderRadius: 23,
    opacity: 0.3,
  },
  orbTopRight: { top: -34, right: -34 },
  orbTopRightInner: { top: -14, right: -14 },
  orbBottomLeft: { bottom: -38, left: -38 },
  orbBottomLeftInner: { bottom: -16, left: -16 },
  mockCard: {
    position: 'absolute',
    left: 10,
    right: 10,
    top: 36,
    padding: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.09)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    borderTopColor: 'rgba(255,255,255,0.34)',
    gap: 5,
  },
  mockBar: {
    height: 5,
    width: '60%',
    borderRadius: 3,
  },
  mockLine: {
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  mockLineShort: {
    width: '55%',
  },
  check: {
    position: 'absolute',
    top: 7,
    right: 7,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkText: {
    color: '#0B0D12',
    fontSize: 11,
    fontWeight: '900',
  },
  name: {
    marginTop: 8,
    color: '#9AA0AE',
    fontSize: 12,
    fontWeight: '700',
  },
  nameSelected: {
    color: '#FFFFFF',
  },
});
