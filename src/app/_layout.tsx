import { Tabs } from 'expo-router';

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
        },
        sceneStyle: {
          backgroundColor: '#0B0D12',
        },
        tabBarLabelStyle: {
          fontSize: 20,
          fontWeight: '600',
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: '🏠Home', tabBarIcon: () => null }}
      />

      <Tabs.Screen
        name="workout"
        options={{ title: '🏋️‍♂️Workout', tabBarIcon: () => null }}
      />

      <Tabs.Screen
        name="nutrition"
        options={{ title: '🥗Nutrition', tabBarIcon: () => null }}
      />

      <Tabs.Screen
        name="progress"
        options={{ title: '📊Progress', tabBarIcon: () => null }}
      />

      <Tabs.Screen
        name="profile"
        options={{ title: '👤Profile', tabBarIcon: () => null }}
      />

      {/* Keep these screens out of the bottom navigation */}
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