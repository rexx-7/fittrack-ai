import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Pressable } from '../ui/Haptic';

import { GlassCard } from '../ui/Glass';
import { themedStyles } from '../../constants/themes';

type Props = {
  title: string;
  onClose: () => void;
  /** Distance from the bottom of the screen (keeps it above the tab bar). */
  bottom: number;
  /** Highest the sheet may grow, in px. */
  maxHeight: number;
  children: React.ReactNode;
};

/** A glass panel that slides up over the map. Scrolls when its content is tall. */
export function Sheet({ title, onClose, bottom, maxHeight, children }: Props) {
  return (
    <View style={[styles.wrap, { bottom }]} pointerEvents="box-none">
      <GlassCard style={[styles.card, { maxHeight }]} intensity={60} padded={false}>
        <View style={styles.header}>
          <Text style={styles.title}>{title}</Text>
          <Pressable
            onPress={onClose}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Close"
            style={styles.close}
          >
            <Text style={styles.closeText}>✕</Text>
          </Pressable>
        </View>
        <ScrollView
          style={{ maxHeight: maxHeight - 56 }}
          contentContainerStyle={styles.body}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
      </GlassCard>
    </View>
  );
}

const styles = themedStyles(() => ({
  wrap: { position: 'absolute', left: 12, right: 12, zIndex: 30 },
  card: { borderRadius: 26, overflow: 'hidden' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 8,
  },
  title: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  close: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.10)',
  },
  closeText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  body: { paddingHorizontal: 18, paddingBottom: 18, gap: 10 },
}));
