import React from 'react';
import { Modal, ScrollView, Text, View } from 'react-native';

import { glass } from '../../constants/glassTheme';
import { palette, themedStyles } from '../../constants/themes';
import { StarterPlan, STARTER_PLANS } from '../../lib/starterPlans';
import { TouchableOpacity } from '../ui/Haptic';

const SHORT: Record<string, string> = {
  Monday: 'Mon', Tuesday: 'Tue', Wednesday: 'Wed', Thursday: 'Thu', Friday: 'Fri', Saturday: 'Sat', Sunday: 'Sun',
};

type Props = {
  visible: boolean;
  onClose: () => void;
  onPick: (plan: StarterPlan) => void;
};

/** Pick a ready-made weekly plan. It loads as ordinary exercises you can still edit. */
export function StarterPlansModal({ visible, onClose, onPick }: Props) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Starter plans</Text>
            <TouchableOpacity onPress={onClose} style={styles.close} accessibilityLabel="Close">
              <Text style={styles.closeText}>✕</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.note}>
            Choosing one replaces your weekly plan and today's unsaved workouts with its exercises. Your saved history is never touched, and
            weights are filled in from what you lifted before.
          </Text>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 10 }}>
            {STARTER_PLANS.map((plan) => (
              <View key={plan.id} style={styles.plan}>
                <Text style={styles.planName}>{plan.name}</Text>
                <Text style={styles.planTag}>{plan.tagline}</Text>
                <View style={styles.days}>
                  {Object.keys(plan.days).map((d) => {
                    const on = plan.days[d].groups.length > 0;
                    return (
                      <View key={d} style={[styles.day, on && styles.dayOn]}>
                        <Text style={[styles.dayText, on && styles.dayTextOn]}>{SHORT[d]}</Text>
                      </View>
                    );
                  })}
                </View>
                <TouchableOpacity onPress={() => onPick(plan)} style={styles.use} accessibilityRole="button">
                  <Text style={styles.useText}>Use this plan</Text>
                </TouchableOpacity>
              </View>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = themedStyles(() => ({
  backdrop: { flex: 1, backgroundColor: 'rgba(5,7,10,0.85)', justifyContent: 'center', padding: 18 },
  sheet: {
    maxHeight: '88%',
    borderRadius: 26,
    padding: 18,
    backgroundColor: '#0E1118',
    borderWidth: 1,
    borderColor: glass.edge,
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { color: '#FFFFFF', fontSize: 20, fontWeight: '900' },
  close: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.10)' },
  closeText: { color: '#FFFFFF', fontWeight: '800' },
  note: { color: '#858B99', fontSize: 12, lineHeight: 18, marginVertical: 12 },
  plan: { padding: 14, borderRadius: 18, backgroundColor: glass.fillInset, borderWidth: 1, borderColor: glass.edge, gap: 8 },
  planName: { color: '#FFFFFF', fontSize: 17, fontWeight: '900' },
  planTag: { color: '#9CA3AF', fontSize: 12.5 },
  days: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  day: { paddingVertical: 5, paddingHorizontal: 9, borderRadius: 9, backgroundColor: 'rgba(255,255,255,0.06)' },
  dayOn: { backgroundColor: palette.alpha(0.22) },
  dayText: { color: '#6B7280', fontSize: 11, fontWeight: '800' },
  dayTextOn: { color: palette.accent },
  use: { marginTop: 4, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.accent },
  useText: { color: '#0B0D12', fontSize: 14, fontWeight: '900' },
}));
