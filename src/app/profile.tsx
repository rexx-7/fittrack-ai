import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { hapticsEnabled, setHapticsEnabled } from '../lib/haptics';
import { KEYS as APP_KEYS } from '../lib/keys';
import { appIconFollowsTheme, appIconSupported, setAppIconFollowsTheme } from '../lib/appIcon';
import { useGlassTheme } from '../components/ui/GlassThemeProvider';
import { TouchableOpacity } from '../components/ui/Haptic';
import { glass } from '../constants/glassTheme';
import { FocusGate } from '../components/ui/FocusGate';
import { palette, themedStyles } from '../constants/themes';
import { ThemePicker } from '../components/ui/ThemePicker';
import { ActionButton, Chip } from '../components/ui/kit';
import { ACTIVITY_OPTIONS, ActivityLevel, Sex, suggestTargets } from '../lib/body';
import { ROUTES } from '../lib/nav';

const PROFILE_STORAGE_KEY = '@fittrack_ai_profile_v1';

type FitnessGoal = 'Muscle Gain' | 'Fat Loss' | 'Maintenance';

type UserProfile = {
  name: string;
  age: string;
  height: string;
  currentWeight: string;
  targetWeight: string;
  fitnessGoal: FitnessGoal;
  calories: string;
  protein: string;
  carbs: string;
  fats: string;
  remindersEnabled: boolean;
  /** Used only by the calorie estimate below. */
  sex?: Sex;
  activity?: ActivityLevel;
};

const DEFAULT_PROFILE: UserProfile = {
  name: '',
  age: '21',
  height: '175',
  currentWeight: '57',
  targetWeight: '70',
  fitnessGoal: 'Muscle Gain',
  calories: '2900',
  protein: '110',
  carbs: '380',
  fats: '90',
  remindersEnabled: false,
};

function isValidPositiveNumber(value: string): boolean {
  const number = Number(value);
  return value.trim() !== '' && Number.isFinite(number) && number > 0;
}

function showMessage(title: string, message: string) {
  if (Platform.OS === 'web') {
    window.alert(`${title}\n\n${message}`);
  } else {
    Alert.alert(title, message);
  }
}

function ProfileScreen() {
  const router = useRouter();
  const [profile, setProfile] = useState<UserProfile>(DEFAULT_PROFILE);
  const [hapticsOn, setHapticsOn] = useState(hapticsEnabled());
  const [iconOn, setIconOn] = useState(true);
  const [awakeOn, setAwakeOn] = useState(true);
  const { themeId: currentThemeId } = useGlassTheme();
  const iconSupported = appIconSupported();
  useEffect(() => {
    void appIconFollowsTheme().then(setIconOn);
    AsyncStorage.getItem(APP_KEYS.keepAwake)
      .then((v) => setAwakeOn(v !== '0'))
      .catch(() => undefined);
  }, []);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [calcNote, setCalcNote] = useState('');

  const updateField = <K extends keyof UserProfile>(
    key: K,
    value: UserProfile[K],
  ) => {
    setProfile((previous) => ({
      ...previous,
      [key]: value,
    }));
  };

  const loadProfile = useCallback(async () => {
    try {
      const saved = await AsyncStorage.getItem(PROFILE_STORAGE_KEY);

      if (saved) {
        const parsed = JSON.parse(saved) as Partial<UserProfile>;

        setProfile({
          ...DEFAULT_PROFILE,
          ...parsed,
        });
      } else {
        setProfile(DEFAULT_PROFILE);
      }
    } catch (error) {
      console.error('Could not load profile:', error);
      showMessage(
        'Loading error',
        'Could not load your saved profile. Please try again.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadProfile();
    }, [loadProfile]),
  );

  const saveProfile = async () => {
    if (
      profile.age.trim() !== '' &&
      (!Number.isFinite(Number(profile.age)) ||
        Number(profile.age) < 1 ||
        Number(profile.age) > 120)
    ) {
      showMessage('Invalid age', 'Enter an age between 1 and 120.');
      return;
    }

    if (
      profile.height.trim() !== '' &&
      (!Number.isFinite(Number(profile.height)) ||
        Number(profile.height) < 50 ||
        Number(profile.height) > 300)
    ) {
      showMessage(
        'Invalid height',
        'Enter your height in centimetres, between 50 and 300.',
      );
      return;
    }

    const numericFields: {
      key: keyof UserProfile;
      label: string;
    }[] = [
      { key: 'currentWeight', label: 'Current weight' },
      { key: 'targetWeight', label: 'Target weight' },
      { key: 'calories', label: 'Calories' },
      { key: 'protein', label: 'Protein' },
      { key: 'carbs', label: 'Carbohydrates' },
      { key: 'fats', label: 'Fats' },
    ];

    for (const field of numericFields) {
      const value = String(profile[field.key]);

      if (!isValidPositiveNumber(value)) {
        showMessage(
          'Invalid value',
          `${field.label} must be a number greater than zero.`,
        );
        return;
      }
    }

    setSaving(true);

    try {
      await AsyncStorage.setItem(
        PROFILE_STORAGE_KEY,
        JSON.stringify(profile),
      );

      showMessage('Profile saved', 'Your settings have been saved.');
    } catch (error) {
      console.error('Could not save profile:', error);

      showMessage(
        'Save failed',
        'Your profile could not be saved. Please try again.',
      );
    } finally {
      setSaving(false);
    }
  };

  const resetProfile = () => {
    const performReset = async () => {
      setSaving(true);

      try {
        await AsyncStorage.setItem(
          PROFILE_STORAGE_KEY,
          JSON.stringify(DEFAULT_PROFILE),
        );

        setProfile(DEFAULT_PROFILE);

        showMessage(
          'Settings reset',
          'Your profile settings have been restored to their defaults.',
        );
      } catch (error) {
        console.error('Could not reset profile:', error);
        showMessage('Error', 'Could not reset your settings.');
      } finally {
        setSaving(false);
      }
    };

    if (Platform.OS === 'web') {
      const confirmed = window.confirm(
        'Reset your profile settings to their defaults?',
      );

      if (confirmed) {
        void performReset();
      }
    } else {
      Alert.alert(
        'Reset settings',
        'Restore all profile settings to their defaults?',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Reset',
            style: 'destructive',
            onPress: () => void performReset(),
          },
        ],
      );
    }
  };

  /** Fills the calorie and macro boxes from the details above. Nothing is saved until you tap Save. */
  const calculateTargets = () => {
    if (!profile.sex) {
      showMessage(
        'Choose male or female',
        'The calorie formula needs it. Pick one under Smart targets.',
      );
      return;
    }

    const result = suggestTargets({
      sex: profile.sex,
      age: Number(profile.age),
      heightCm: Number(profile.height),
      weightKg: Number(profile.currentWeight),
      activity: profile.activity ?? 'moderate',
      goal: profile.fitnessGoal,
    });

    if (!result) {
      showMessage(
        'Check your details',
        'Enter a valid age, height (cm) and current weight (kg) first.',
      );
      return;
    }

    setProfile((previous) => ({
      ...previous,
      calories: String(result.calories),
      protein: String(result.protein),
      carbs: String(result.carbs),
      fats: String(result.fats),
    }));

    setCalcNote(
      `Your body burns roughly ${result.tdee.toLocaleString()} kcal a day (${result.bmr.toLocaleString()} at rest). The targets below are filled in. Review them, then tap Save Profile to keep them.`,
    );
  };

  const currentWeight = Number(profile.currentWeight) || 0;
  const targetWeight = Number(profile.targetWeight) || 0;
  const weightDifference = targetWeight - currentWeight;

  const goalDescription: Record<FitnessGoal, string> = {
    'Muscle Gain': 'Build muscle and increase strength.',
    'Fat Loss': 'Reduce body fat while preserving muscle.',
    Maintenance: 'Maintain your current weight and fitness.',
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={palette.accent} />
        <Text style={styles.loadingText}>Loading your profile...</Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.brand}>FITTRACK AI</Text>
          <Text style={styles.title}>Profile & Settings</Text>
          <Text style={styles.subtitle}>
            Personalise your fitness journey.
          </Text>
        </View>

        <View style={styles.avatar}>
          <Text style={styles.avatarText}>
            {profile.name.trim()
              ? profile.name.trim().charAt(0).toUpperCase()
              : 'F'}
          </Text>
        </View>
      </View>

      {/* Fitness Summary */}
      <View style={styles.summaryCard}>
        <Text style={styles.cardEyebrow}>YOUR FITNESS GOAL</Text>

        <Text style={styles.summaryTitle}>
          {profile.fitnessGoal} 💪
        </Text>

        <Text style={styles.summaryDescription}>
          {goalDescription[profile.fitnessGoal]}
        </Text>

        <View style={styles.weightSummary}>
          <View style={styles.weightColumn}>
            <Text style={styles.summaryLabel}>Current</Text>
            <Text style={styles.weightValue}>
              {profile.currentWeight || '--'} kg
            </Text>
          </View>

          <View style={styles.weightArrow}>
            <Text style={styles.weightArrowText}>→</Text>
          </View>

          <View style={styles.weightColumn}>
            <Text style={styles.summaryLabel}>Target</Text>
            <Text style={styles.weightValue}>
              {profile.targetWeight || '--'} kg
            </Text>
          </View>
        </View>

        <View style={styles.differenceContainer}>
          <Text style={styles.differenceText}>
            {weightDifference > 0
              ? `${weightDifference.toFixed(1)} kg to gain`
              : weightDifference < 0
                ? `${Math.abs(weightDifference).toFixed(1)} kg to lose`
                : 'Target weight reached 🎉'}
          </Text>
        </View>
      </View>

      {/* Personal Details */}
      <SectionHeader
        title="Personal Details"
        subtitle="Tell us about yourself."
      />

      <View style={styles.card}>
        <Field
          label="Full Name"
          value={profile.name}
          placeholder="Enter your name"
          onChangeText={(value) => updateField('name', value)}
          autoCapitalize="words"
        />

        <View style={styles.fieldRow}>
          <View style={styles.halfField}>
            <Field
              label="Age"
              value={profile.age}
              placeholder="21"
              keyboardType="number-pad"
              onChangeText={(value) => updateField('age', value)}
              suffix="years"
            />
          </View>

          <View style={styles.halfField}>
            <Field
              label="Height"
              value={profile.height}
              placeholder="175"
              keyboardType="decimal-pad"
              onChangeText={(value) => updateField('height', value)}
              suffix="cm"
            />
          </View>
        </View>
      </View>

      {/* Weight Goals */}
      <SectionHeader
        title="Weight Goals"
        subtitle="Set your current and target weight."
      />

      <View style={styles.card}>
        <View style={styles.fieldRow}>
          <View style={styles.halfField}>
            <Field
              label="Current Weight"
              value={profile.currentWeight}
              placeholder="57"
              keyboardType="decimal-pad"
              onChangeText={(value) =>
                updateField('currentWeight', value)
              }
              suffix="kg"
            />
          </View>

          <View style={styles.halfField}>
            <Field
              label="Target Weight"
              value={profile.targetWeight}
              placeholder="70"
              keyboardType="decimal-pad"
              onChangeText={(value) =>
                updateField('targetWeight', value)
              }
              suffix="kg"
            />
          </View>
        </View>

        <Text style={styles.helperText}>
          Update your current weight here when you want to change your
          profile settings. Your Progress tab keeps its own weight history.
        </Text>
      </View>

      {/* Fitness Goal */}
      <SectionHeader
        title="Fitness Goal"
        subtitle="Choose your main training objective."
      />

      <View style={styles.goalList}>
        {(
          ['Muscle Gain', 'Fat Loss', 'Maintenance'] as FitnessGoal[]
        ).map((goal) => {
          const selected = profile.fitnessGoal === goal;

          return (
            <TouchableOpacity
              key={goal}
              style={[
                styles.goalOption,
                selected && styles.goalOptionSelected,
              ]}
              onPress={() => updateField('fitnessGoal', goal)}
              activeOpacity={0.8}
            >
              <View
                style={[
                  styles.radioOuter,
                  selected && styles.radioOuterSelected,
                ]}
              >
                {selected && <View style={styles.radioInner} />}
              </View>

              <View style={styles.goalTextContainer}>
                <Text style={styles.goalTitle}>{goal}</Text>
                <Text style={styles.goalDescription}>
                  {goalDescription[goal]}
                </Text>
              </View>

              {selected && (
                <Text style={styles.selectedBadge}>SELECTED</Text>
              )}
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Nutrition Targets */}
      <SectionHeader
        title="Daily Nutrition Targets"
        subtitle="Set your daily intake goals."
      />

      <View style={styles.card}>
        <View style={styles.smartBox}>
          <Text style={styles.smartTitle}>✨ Smart targets</Text>
          <Text style={styles.smartText}>
            Not sure what to aim for? Estimate your calories and macros from your age, height, weight, activity and goal.
          </Text>

          <Text style={styles.smartLabel}>SEX (FOR THE FORMULA)</Text>
          <View style={styles.smartChips}>
            <Chip label="Male" active={profile.sex === 'male'} onPress={() => updateField('sex', 'male')} />
            <Chip label="Female" active={profile.sex === 'female'} onPress={() => updateField('sex', 'female')} />
          </View>

          <Text style={styles.smartLabel}>ACTIVITY LEVEL</Text>
          <View style={styles.smartChips}>
            {ACTIVITY_OPTIONS.map((option) => (
              <Chip
                key={option.id}
                label={option.label}
                active={(profile.activity ?? 'moderate') === option.id}
                onPress={() => updateField('activity', option.id)}
              />
            ))}
          </View>
          <Text style={styles.smartHint}>
            {ACTIVITY_OPTIONS.find((o) => o.id === (profile.activity ?? 'moderate'))?.hint}
          </Text>

          <ActionButton title="Calculate my targets" variant="soft" onPress={calculateTargets} />
          {calcNote ? <Text style={styles.smartNote}>{calcNote}</Text> : null}
        </View>

        <Field
          label="Calories"
          value={profile.calories}
          placeholder="2900"
          keyboardType="decimal-pad"
          onChangeText={(value) => updateField('calories', value)}
          suffix="kcal"
        />

        <View style={styles.fieldRow}>
          <View style={styles.halfField}>
            <Field
              label="Protein"
              value={profile.protein}
              placeholder="110"
              keyboardType="decimal-pad"
              onChangeText={(value) => updateField('protein', value)}
              suffix="g"
            />
          </View>

          <View style={styles.halfField}>
            <Field
              label="Carbohydrates"
              value={profile.carbs}
              placeholder="380"
              keyboardType="decimal-pad"
              onChangeText={(value) => updateField('carbs', value)}
              suffix="g"
            />
          </View>
        </View>

        <Field
          label="Fats"
          value={profile.fats}
          placeholder="90"
          keyboardType="decimal-pad"
          onChangeText={(value) => updateField('fats', value)}
          suffix="g"
        />

        <Text style={styles.helperText}>
          These targets drive the calorie ring and macro bars on Home and
          Nutrition. Estimates are a starting point: after 2 to 3 weeks,
          nudge them based on how your weight is actually trending.
        </Text>
      </View>

      {/* Tools */}
      <SectionHeader
        title="Tools"
        subtitle="Everything beyond the tab bar."
      />

      <View style={styles.card}>
        {[
          { emoji: '📊', title: 'Insights', sub: 'Weekly report, streaks, records and badges', route: ROUTES.insights },
          { emoji: '📏', title: 'Body measurements', sub: 'Track chest, arms, waist and more', route: ROUTES.measurements },
          { emoji: '📸', title: 'Progress photos', sub: 'Private before and after photos', route: ROUTES.photos },
          { emoji: '📥', title: 'Import & export workouts', sub: 'Strong, Hevy and FitNotes CSV in, CSV out', route: ROUTES.importExport },
          { emoji: '👥', title: 'Social', sub: 'Feed, friends, messages and PR ranking', route: '/social' as typeof ROUTES.backup },
          { emoji: '💾', title: 'Backup & restore', sub: 'Keep your data safe when switching phones', route: ROUTES.backup },
        ].map((item, index) => (
          <TouchableOpacity
            key={item.title}
            style={[styles.toolRow, index > 0 && styles.toolDivider]}
            onPress={() => router.navigate(item.route)}
            activeOpacity={0.7}
            accessibilityRole="button"
          >
            <Text style={styles.toolEmoji}>{item.emoji}</Text>
            <View style={styles.toolText}>
              <Text style={styles.toolTitle}>{item.title}</Text>
              <Text style={styles.toolSub}>{item.sub}</Text>
            </View>
            <Text style={styles.toolArrow}>›</Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Appearance */}
      <SectionHeader
        title="Appearance"
        subtitle="Pick a theme. It applies instantly and is saved on this device."
      />

      <ThemePicker />

      {/* Preferences */}
      <SectionHeader
        title="Preferences"
        subtitle="Manage your app preferences."
      />

      <View style={styles.preferenceCard}>
        <View style={styles.preferenceTextContainer}>
          <Text style={styles.preferenceTitle}>Workout Reminders</Text>
          <Text style={styles.preferenceDescription}>
            Enable your reminder preference.
          </Text>
        </View>

        <Switch
          value={profile.remindersEnabled}
          onValueChange={(value) =>
            updateField('remindersEnabled', value)
          }
          trackColor={{
            false: 'rgba(255,255,255,0.16)',
            true: palette.alpha(0.55),
          }}
          thumbColor={profile.remindersEnabled ? palette.accent : '#C7CBD4'}
        />
      </View>

      <Text style={styles.reminderNote}>
        This setting saves your preference; actual notifications are not
        scheduled yet.
      </Text>

      <View style={styles.preferenceCard}>
        <View style={styles.preferenceTextContainer}>
          <Text style={styles.preferenceTitle}>Haptics</Text>
          <Text style={styles.preferenceDescription}>
            Small vibrations when you tap buttons and finish things.
          </Text>
        </View>

        <Switch
          value={hapticsOn}
          onValueChange={(value) => {
            setHapticsOn(value);
            void setHapticsEnabled(value);
          }}
          trackColor={{ false: 'rgba(255,255,255,0.16)', true: palette.alpha(0.55) }}
          thumbColor={hapticsOn ? palette.accent : '#C7CBD4'}
        />
      </View>

      <View style={styles.preferenceCard}>
        <View style={styles.preferenceTextContainer}>
          <Text style={styles.preferenceTitle}>Keep screen on while training</Text>
          <Text style={styles.preferenceDescription}>
            Stops the screen locking during a workout or a Cardio recording.
          </Text>
        </View>

        <Switch
          value={awakeOn}
          onValueChange={(value) => {
            setAwakeOn(value);
            void AsyncStorage.setItem(APP_KEYS.keepAwake, value ? '1' : '0');
          }}
          trackColor={{ false: 'rgba(255,255,255,0.16)', true: palette.alpha(0.55) }}
          thumbColor={awakeOn ? palette.accent : '#C7CBD4'}
        />
      </View>

      {iconSupported ? (
        <View style={styles.preferenceCard}>
          <View style={styles.preferenceTextContainer}>
            <Text style={styles.preferenceTitle}>App icon follows theme</Text>
            <Text style={styles.preferenceDescription}>
              Changes the home-screen icon to match your theme. iPhone shows a short message each time.
            </Text>
          </View>

          <Switch
            value={iconOn}
            onValueChange={(value) => {
              setIconOn(value);
              void setAppIconFollowsTheme(value, currentThemeId);
            }}
            trackColor={{ false: 'rgba(255,255,255,0.16)', true: palette.alpha(0.55) }}
            thumbColor={iconOn ? palette.accent : '#C7CBD4'}
          />
        </View>
      ) : null}

      {/* Save */}
      <TouchableOpacity
        style={[styles.saveButton, saving && styles.disabledButton]}
        onPress={() => void saveProfile()}
        disabled={saving}
        activeOpacity={0.85}
      >
        {saving ? (
          <ActivityIndicator color="#0B0D12" />
        ) : (
          <Text style={styles.saveButtonText}>💾 Save Profile</Text>
        )}
      </TouchableOpacity>

      {/* Reset */}
      <TouchableOpacity
        style={styles.resetButton}
        onPress={resetProfile}
        disabled={saving}
        activeOpacity={0.8}
      >
        <Text style={styles.resetButtonText}>Reset Settings</Text>
      </TouchableOpacity>

      <Text style={styles.footer}>
        FITTRACK AI · Build better habits, one day at a time.
      </Text>
    </ScrollView>
  );
}

/* Reusable section heading */
function SectionHeader({
  title,
  subtitle,
}: {
  title: string;
  subtitle: string;
}) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <Text style={styles.sectionSubtitle}>{subtitle}</Text>
    </View>
  );
}

/* Reusable input field */
function Field({
  label,
  value,
  placeholder,
  onChangeText,
  keyboardType = 'default',
  autoCapitalize = 'none',
  suffix,
}: {
  label: string;
  value: string;
  placeholder: string;
  onChangeText: (value: string) => void;
  keyboardType?: 'default' | 'number-pad' | 'decimal-pad';
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  suffix?: string;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>

      <View style={styles.inputContainer}>
        <TextInput
          style={styles.input}
          value={value}
          placeholder={placeholder}
          placeholderTextColor="#777D8D"
          onChangeText={onChangeText}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          selectionColor={palette.accent}
        />

        {suffix ? <Text style={styles.suffix}>{suffix}</Text> : null}
      </View>
    </View>
  );
}

const styles = themedStyles(() => ({
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },

  content: {
    padding: 20,
    paddingBottom: 45,
  },

  loadingContainer: {
    flex: 1,
    backgroundColor: 'transparent',
    justifyContent: 'center',
    alignItems: 'center',
  },

  loadingText: {
    color: '#A6ABBA',
    marginTop: 12,
    fontSize: 14,
  },

  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    marginBottom: 26,
  },

  brand: {
    color: palette.accent,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 2,
    marginBottom: 7,
  },

  title: {
    color: '#FFFFFF',
    fontSize: 26,
    fontWeight: '900',
  },

  subtitle: {
    color: '#9298A8',
    fontSize: 13,
    marginTop: 6,
  },

  avatar: {
    width: 54,
    height: 54,
    borderRadius: 18,
    backgroundColor: glass.tint,
    borderWidth: 1,
    borderColor: glass.tintEdge,
    alignItems: 'center',
    justifyContent: 'center',
  },

  avatarText: {
    color: palette.accent,
    fontSize: 23,
    fontWeight: '900',
  },

  summaryCard: {
    backgroundColor: glass.fill, ...glass.web,
    borderWidth: 1,
    borderColor: glass.tintEdge,
    borderRadius: 20,
    padding: 20,
    marginBottom: 8,
  },

  cardEyebrow: {
    color: palette.accent,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.5,
  },

  summaryTitle: {
    color: '#FFFFFF',
    fontSize: 23,
    fontWeight: '900',
    marginTop: 10,
  },

  summaryDescription: {
    color: '#9DA3B2',
    fontSize: 13,
    marginTop: 6,
  },

  weightSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 25,
    marginBottom: 16,
  },

  weightColumn: {
    flex: 1,
  },

  summaryLabel: {
    color: '#9298A8',
    fontSize: 12,
    marginBottom: 6,
  },

  weightValue: {
    color: '#FFFFFF',
    fontSize: 23,
    fontWeight: '900',
  },

  weightArrow: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: glass.tint,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 12,
  },

  weightArrowText: {
    color: palette.accent,
    fontSize: 23,
    fontWeight: '900',
  },

  differenceContainer: {
    backgroundColor: glass.tint,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 11,
    alignSelf: 'flex-start',
  },

  differenceText: {
    color: palette.accent,
    fontSize: 13,
    fontWeight: '800',
  },

  sectionHeader: {
    marginTop: 25,
    marginBottom: 13,
  },

  sectionTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '900',
  },

  sectionSubtitle: {
    color: '#9298A8',
    fontSize: 12,
    marginTop: 5,
  },

  card: {
    backgroundColor: glass.fill, ...glass.web,
    borderWidth: 1,
    borderColor: glass.edge, ...glass.lit,
    borderRadius: 17,
    padding: 16,
  },

  field: {
    marginBottom: 17,
  },

  fieldRow: {
    flexDirection: 'row',
    gap: 12,
  },

  halfField: {
    flex: 1,
    minWidth: 0,
  },

  fieldLabel: {
    color: '#DDE0E8',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 8,
  },

  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: glass.fillInset,
    borderWidth: 1,
    borderColor: glass.edge,
    borderRadius: 11,
    paddingHorizontal: 12,
    minHeight: 47,
  },

  input: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 14,
    paddingVertical: 10,
    minWidth: 0,
  },

  suffix: {
    color: '#858C9C',
    fontSize: 11,
    marginLeft: 5,
  },

  helperText: {
    color: '#858C9C',
    fontSize: 11,
    lineHeight: 17,
    marginTop: 0,
  },

  goalList: {
    gap: 10,
  },

  goalOption: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: glass.fill, ...glass.web,
    borderWidth: 1,
    borderColor: glass.edge, ...glass.lit,
    borderRadius: 14,
    padding: 15,
  },

  goalOptionSelected: {
    borderColor: glass.tintEdge,
    backgroundColor: glass.tint,
  },

  radioOuter: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: glass.edge,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },

  radioOuterSelected: {
    borderColor: palette.accent,
  },

  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: palette.accent,
  },

  goalTextContainer: {
    flex: 1,
  },

  goalTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },

  goalDescription: {
    color: '#9298A8',
    fontSize: 11,
    lineHeight: 16,
    marginTop: 4,
  },

  selectedBadge: {
    color: palette.accent,
    fontSize: 8,
    fontWeight: '900',
    marginLeft: 6,
  },

  preferenceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: glass.fill, ...glass.web,
    borderWidth: 1,
    borderColor: glass.edge, ...glass.lit,
    borderRadius: 15,
    padding: 16,
  },

  preferenceTextContainer: {
    flex: 1,
    paddingRight: 12,
  },

  preferenceTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },

  preferenceDescription: {
    color: '#9298A8',
    fontSize: 11,
    marginTop: 5,
  },

  reminderNote: {
    color: '#777D8D',
    fontSize: 10,
    lineHeight: 15,
    marginTop: 9,
  },

  saveButton: {
    backgroundColor: palette.accent,
    borderRadius: 13,
    minHeight: 53,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 28,
  },

  disabledButton: {
    opacity: 0.65,
  },

  saveButtonText: {
    color: '#0B0D12',
    fontSize: 15,
    fontWeight: '900',
  },

  resetButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 46,
    marginTop: 9,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: glass.dangerEdge,
  },

  resetButtonText: {
    color: '#E7A5A5',
    fontSize: 13,
    fontWeight: '700',
  },

  footer: {
    color: '#656B7A',
    textAlign: 'center',
    fontSize: 10,
    marginTop: 26,
    lineHeight: 16,
  },

  smartBox: {
    backgroundColor: glass.tint,
    borderColor: glass.tintEdge,
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    marginBottom: 18,
  },
  smartTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  smartText: { color: '#C3C7D1', fontSize: 12.5, lineHeight: 19, marginTop: 6, marginBottom: 14 },
  smartLabel: { color: '#858B99', fontSize: 10, fontWeight: '800', letterSpacing: 1.3, marginBottom: 8 },
  smartChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  smartHint: { color: '#858B99', fontSize: 12, marginBottom: 14, marginTop: -2 },
  smartNote: { color: '#C3C7D1', fontSize: 12.5, lineHeight: 19, marginTop: 12 },

  toolRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 13 },
  toolDivider: { borderTopWidth: 1, borderTopColor: glass.edge },
  toolEmoji: { fontSize: 22 },
  toolText: { flex: 1 },
  toolTitle: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  toolSub: { color: '#858B99', fontSize: 12, marginTop: 3, lineHeight: 17 },
  toolArrow: { color: palette.accent, fontSize: 24, fontWeight: '700' },
}));

export default function ProfileScreenGated() {
  return (
    <FocusGate>
      <ProfileScreen />
    </FocusGate>
  );
}
