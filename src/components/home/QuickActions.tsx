import { useRouter } from 'expo-router';
import React from 'react';
import { ScrollView, Text } from 'react-native';
import { Pressable } from '../ui/Haptic';

import { glass } from '../../constants/glassTheme';
import { themedStyles } from '../../constants/themes';
import { ROUTES } from '../../lib/nav';

const ACTIONS = [
  { emoji: '📊', label: 'Insights', route: ROUTES.insights },
  { emoji: '🗺️', label: 'Territory', route: ROUTES.territory },
  { emoji: '⚖️', label: 'Log weight', route: ROUTES.progress },
  { emoji: '📏', label: 'Measure', route: ROUTES.measurements },
  { emoji: '📸', label: 'Photos', route: ROUTES.photos },
  { emoji: '💾', label: 'Backup', route: ROUTES.backup },
];

/** A swipeable row of shortcuts to the things that aren't in the tab bar. */
export function QuickActions() {
  const router = useRouter();

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      style={styles.scroll}
    >
      {ACTIONS.map((action) => (
        <Pressable
          key={action.label}
          onPress={() => router.navigate(action.route)}
          accessibilityRole="button"
          style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
        >
          <Text style={styles.emoji}>{action.emoji}</Text>
          <Text style={styles.label}>{action.label}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = themedStyles(() => ({
  scroll: { marginBottom: 18, marginHorizontal: -20 },
  row: { paddingHorizontal: 20, gap: 10 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 15,
    borderRadius: 999,
    backgroundColor: glass.fill,
    ...glass.web,
    borderWidth: 1,
    borderColor: glass.edge,
    ...glass.lit,
  },
  pressed: { opacity: 0.7 },
  emoji: { fontSize: 15 },
  label: { color: '#E5E7EB', fontSize: 13, fontWeight: '800' },
}));
