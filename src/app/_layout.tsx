import { Tabs } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { GlassBackground } from '../components/ui/Glass';
import { GlassTabBar } from '../components/ui/GlassTabBar';
import { ProfileButton } from '../components/ui/ProfileButton';
import { GlassThemeProvider } from '../components/ui/GlassThemeProvider';
// Register the background GPS task at app startup, not only when Cardio is opened.
import '../services/cardio';

export default function RootLayout() {
  return (
    <GlassThemeProvider>
      <TabLayout />
    </GlassThemeProvider>
  );
}

function TabLayout() {
  return (
    <View style={styles.root}>
      <GlassBackground />

      <Tabs
        // Custom Liquid Glass bar: draggable lens, bar swells while touched.
        // Social has its own capsule, so the fitness one is hidden there.
        tabBar={(props) =>
          props.state.routes[props.state.index].name === 'social' ? null : <GlassTabBar {...props} />
        }
        screenOptions={{
          headerShown: false,

          // Lets the navigator treat the bar as floating over the content.
          tabBarStyle: { position: 'absolute' },

          // Scenes are transparent so <GlassBackground /> shows through.
          sceneStyle: { backgroundColor: 'transparent' },
        }}
      >
        <Tabs.Screen name="index" options={{ title: 'Home' }} />
        <Tabs.Screen name="workout" options={{ title: 'Workout' }} />
        <Tabs.Screen name="cardio" options={{ title: 'Cardio' }} />
        <Tabs.Screen name="nutrition" options={{ title: 'Nutrition' }} />
        <Tabs.Screen name="progress" options={{ title: 'Progress' }} />

        {/* Hidden navigation routes — preserved. Profile is reached from the
            top-right avatar button instead of the tab bar. */}
        <Tabs.Screen name="profile" options={{ title: 'Profile', href: null }} />
        <Tabs.Screen name="workout-history" options={{ href: null }} />
        <Tabs.Screen name="exercise-progress" options={{ href: null }} />
        <Tabs.Screen name="insights" options={{ title: 'Insights', href: null }} />
        <Tabs.Screen name="measurements" options={{ title: 'Measurements', href: null }} />
        <Tabs.Screen name="photos" options={{ title: 'Progress photos', href: null }} />
        <Tabs.Screen name="backup" options={{ title: 'Backup', href: null }} />
        <Tabs.Screen name="import-export" options={{ title: 'Import & export', href: null }} />
        <Tabs.Screen name="explore" options={{ href: null }} />
        <Tabs.Screen name="social" options={{ title: 'Social', href: null }} />
      </Tabs>

      {/* Top-right profile avatar, on every page */}
      <ProfileButton />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#05060A',
  },
});
