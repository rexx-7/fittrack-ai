import React from 'react';
import { Text, View } from 'react-native';

import { glass } from '../../constants/glassTheme';
import { palette, themedStyles } from '../../constants/themes';
import { TouchableOpacity } from '../ui/Haptic';

export type EffortMode = 'off' | 'rpe' | 'rir';

type Props = {
  effortMode: EffortMode;
  onEffortMode: (mode: EffortMode) => void;

  rotationOn: boolean;
  onRotation: (on: boolean) => void;
  /** The next workout in the cycle (rotation mode), or null. */
  nextUp: { day: string; groups: string[] } | null;
  onOpenNext: () => void;

  deloadDaysLeft: number | null;
  onToggleDeload: () => void;
  onApplyDeload: () => void;
  canApplyDeload: boolean;

  onStarter: () => void;
  onImport: () => void;
};

function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      style={[styles.chip, active && styles.chipActive]}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
    >
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

/** Extra training tools: effort, rotation, deload, starter plans and shortcuts. */
export function WorkoutToolsCard(p: Props) {
  const deloadOn = p.deloadDaysLeft !== null;

  return (
    <View style={styles.card}>
      <Text style={styles.label}>EFFORT PER SET</Text>
      <View style={styles.row}>
        <Chip label="Off" active={p.effortMode === 'off'} onPress={() => p.onEffortMode('off')} />
        <Chip label="RPE" active={p.effortMode === 'rpe'} onPress={() => p.onEffortMode('rpe')} />
        <Chip label="RIR" active={p.effortMode === 'rir'} onPress={() => p.onEffortMode('rir')} />
      </View>
      {p.effortMode !== 'off' ? (
        <Text style={styles.hint}>
          {p.effortMode === 'rpe'
            ? 'RPE 6-10: how hard the set was. 10 is nothing left, 8 is about 2 reps in reserve.'
            : 'RIR 0-5: reps you could still have done. 0 means none left.'}{' '}
          Tap a set number to mark it warm-up (W) or drop set (D).
        </Text>
      ) : (
        <Text style={styles.hint}>Tap a set number to mark it warm-up (W) or drop set (D).</Text>
      )}

      <Text style={[styles.label, styles.gap]}>PLANNING</Text>
      <View style={styles.row}>
        <Chip label={p.rotationOn ? 'Rotation ✓' : 'Rotation'} active={p.rotationOn} onPress={() => p.onRotation(!p.rotationOn)} />
        <Chip
          label={deloadOn ? `Deload week ✓ (${p.deloadDaysLeft}d)` : 'Deload week'}
          active={deloadOn}
          onPress={p.onToggleDeload}
        />
        <Chip label="Starter plans" onPress={p.onStarter} />
      </View>

      {p.rotationOn && p.nextUp ? (
        <View style={styles.banner}>
          <View style={{ flex: 1 }}>
            <Text style={styles.bannerTitle}>Next up: {p.nextUp.day}</Text>
            <Text style={styles.hint}>
              {p.nextUp.groups.join(' + ')}. In rotation the next workout is simply the next one you have not done, however the week went.
            </Text>
          </View>
          <TouchableOpacity onPress={p.onOpenNext} style={styles.bannerButton} accessibilityRole="button">
            <Text style={styles.bannerButtonText}>Open</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {deloadOn ? (
        <View style={styles.banner}>
          <View style={{ flex: 1 }}>
            <Text style={styles.bannerTitle}>Deload week</Text>
            <Text style={styles.hint}>
              An easier week to recover: about 10% lighter and one set fewer on bigger exercises. Ends in {p.deloadDaysLeft} day
              {p.deloadDaysLeft === 1 ? '' : 's'}.
            </Text>
          </View>
          <TouchableOpacity
            onPress={p.onApplyDeload}
            disabled={!p.canApplyDeload}
            style={[styles.bannerButton, !p.canApplyDeload && { opacity: 0.4 }]}
            accessibilityRole="button"
          >
            <Text style={styles.bannerButtonText}>Apply today</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <View style={[styles.row, styles.gap]}>
        <Chip label="📥 Import & export" onPress={p.onImport} />
      </View>
    </View>
  );
}

const styles = themedStyles(() => ({
  card: {
    backgroundColor: glass.fill,
    ...glass.web,
    borderWidth: 1,
    borderColor: glass.edge,
    ...glass.lit,
    borderRadius: 18,
    padding: 14,
    marginBottom: 18,
  },
  label: { color: '#858B99', fontSize: 10, fontWeight: '800', letterSpacing: 1.2, marginBottom: 8 },
  gap: { marginTop: 14 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  hint: { color: '#858B99', fontSize: 12, lineHeight: 18, marginTop: 8 },
  chip: {
    paddingVertical: 8,
    paddingHorizontal: 13,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  chipActive: { backgroundColor: palette.alpha(0.2), borderColor: palette.accent },
  chipText: { color: '#C3C7D1', fontSize: 12.5, fontWeight: '700' },
  chipTextActive: { color: palette.accent },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 12,
    padding: 12,
    borderRadius: 14,
    backgroundColor: glass.fillInset,
    borderWidth: 1,
    borderColor: glass.edge,
  },
  bannerTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  bannerButton: { paddingVertical: 9, paddingHorizontal: 14, borderRadius: 12, backgroundColor: palette.accent },
  bannerButtonText: { color: '#0B0D12', fontSize: 12.5, fontWeight: '900' },
}));
