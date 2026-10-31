import { Tabs } from 'expo-router';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlassBackground, GlassBar } from '../components/ui/Glass';
import {
  GlassThemeProvider,
  useGlassTheme,
} from '../components/ui/GlassThemeProvider';

const MUTED = '#9AA0AE';

function TabIcon({ glyph, focused }: { glyph: string; focused: boolean }) {
  return (
    <Text style={[styles.icon, { opacity: focused ? 1 : 0.55 }]}>{glyph}</Text>
  );
}

// Custom tab button so the selected "lens" is a real rounded pill
// (tabBarActiveBackgroundColor can't be clipped to a radius).
function TabButton(props: any) {
  const selected = !!props.accessibilityState?.selected;

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={props.accessibilityState}
      accessibilityLabel={props.accessibilityLabel}
      testID={props.testID}
      onPress={props.onPress}
      onLongPress={props.onLongPress}
      style={[styles.tab, selected && styles.tabSelected]}
    >
      {props.children}
    </Pressable>
  );
}

export default function RootLayout() {
  return (
    <GlassThemeProvider>
      <TabLayout />
    </GlassThemeProvider>
  );
}

function TabLayout() {
  const insets = useSafeAreaInsets();
  const { theme } = useGlassTheme();

  // Floats just above the home indicator, like the iOS 26 tab bar.
  const bottom = Platform.OS === 'web' ? 14 : Math.max(insets.bottom - 8, 14);

  return (
    <View style={styles.root}>
      <GlassBackground />

      <Tabs
        screenOptions={{
          headerShown: false,

          tabBarActiveTintColor: theme.accent,
          tabBarInactiveTintColor: MUTED,
          tabBarLabelPosition: 'below-icon',
          tabBarHideOnKeyboard: true,

          tabBarStyle: {
            position: 'absolute',
            left: 16,
            right: 16,
            bottom,
            height: 68,
            paddingTop: 0,
            paddingBottom: 0,
            paddingHorizontal: 4,
            backgroundColor: 'transparent',
            borderTopWidth: 0,
            borderRadius: 34,
            elevation: 0,
            // Soft contact shadow under the capsule.
            shadowColor: '#000',
            shadowOpacity: 0.35,
            shadowRadius: 22,
            shadowOffset: { width: 0, height: 10 },
          },

          tabBarBackground: () => <GlassBar radius={34} />,

          tabBarButton: (props) => <TabButton {...props} />,

          tabBarLabelStyle: {
            fontSize: 10,
            fontWeight: '700',
            letterSpacing: 0.2,
          },

          // Scenes are transparent so <GlassBackground /> shows through.
          sceneStyle: { backgroundColor: 'transparent' },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: 'Home',
            tabBarIcon: ({ focused }) => <TabIcon glyph="🏠" focused={focused} />,
          }}
        />

        <Tabs.Screen
          name="workout"
          options={{
            title: 'Workout',
            tabBarIcon: ({ focused }) => <TabIcon glyph="🏋️" focused={focused} />,
          }}
        />

        <Tabs.Screen
          name="nutrition"
          options={{
            title: 'Nutrition',
            tabBarIcon: ({ focused }) => <TabIcon glyph="🥗" focused={focused} />,
          }}
        />

        <Tabs.Screen
          name="progress"
          options={{
            title: 'Progress',
            tabBarIcon: ({ focused }) => <TabIcon glyph="📊" focused={focused} />,
          }}
        />

        <Tabs.Screen
          name="profile"
          options={{
            title: 'Profile',
            tabBarIcon: ({ focused }) => <TabIcon glyph="👤" focused={focused} />,
          }}
        />

        {/* Hidden navigation routes — preserved */}
        <Tabs.Screen name="workout-history" options={{ href: null }} />
        <Tabs.Screen name="exercise-progress" options={{ href: null }} />
        <Tabs.Screen name="explore" options={{ href: null }} />
      </Tabs>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#05060A',
  },
  icon: {
    fontSize: 21,
  },
  tab: {
    flex: 1,
    borderRadius: 28,
    marginVertical: 6,
    marginHorizontal: 2,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  tabSelected: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderColor: 'rgba(255,255,255,0.10)',
    borderTopColor: 'rgba(255,255,255,0.30)',
  },
});
