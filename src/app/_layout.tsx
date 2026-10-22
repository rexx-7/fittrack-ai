import { Tabs } from 'expo-router';
import { Platform } from 'react-native';

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,

        tabBarActiveTintColor: '#A3E635',
        tabBarInactiveTintColor: '#858B99',

        tabBarStyle: {
          backgroundColor: '#171A22',
          borderTopColor: '#282C36',
          borderTopWidth: 1,

          // Keep all five tabs visible on narrow screens.
          height: Platform.OS === 'web' ? 64 : 85,

          // Give the labels enough room without clipping.
          paddingTop: 6,
          paddingBottom: Platform.OS === 'web' ? 6 : 20,

          // Prevent the bar from shrinking unexpectedly.
          flexShrink: 0,
        },

        sceneStyle: {
          backgroundColor: '#0B0D12',
        },

        tabBarLabelStyle: {
          fontSize: 10,
          fontWeight: '600',
          marginTop: 2,
        },

        tabBarItemStyle: {
          minWidth: 0,
          paddingHorizontal: 0,
        },

        // Hide icons because your tab labels already include emojis.
        tabBarIconStyle: {
          display: 'none',
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: '🏠 Home', tabBarIcon: () => null }}
      />

      <Tabs.Screen
        name="workout"
        options={{ title: '🏋️ Workout', tabBarIcon: () => null }}
      />

      <Tabs.Screen
        name="nutrition"
        options={{ title: '🥗 Nutrition', tabBarIcon: () => null }}
      />

      <Tabs.Screen
        name="progress"
        options={{ title: '📊 Progress', tabBarIcon: () => null }}
      />

      <Tabs.Screen
        name="profile"
        options={{ title: '👤 Profile', tabBarIcon: () => null }}
      />

      {/* Hidden screens remain accessible through navigation. */}
      <Tabs.Screen
        name="workout-history"
        options={{ href: null }}
      />

      <Tabs.Screen
        name="exercise-progress"
        options={{ href: null }}
      />

      <Tabs.Screen
        name="explore"
        options={{ href: null }}
      />
    </Tabs>
  );
}