import 'react-native-get-random-values'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import 'react-native-reanimated'
import { AppProviders } from '@/components/app-providers'
import { C } from '@/dash/config'

export default function RootLayout() {
  return (
    <AppProviders>
      <Stack screenOptions={{ headerStyle: { backgroundColor: C.paper }, headerTintColor: C.ink, headerShadowVisible: false, contentStyle: { backgroundColor: C.paper } }}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="send" options={{ title: '' }} />
        <Stack.Screen name="spray" options={{ title: '' }} />
        <Stack.Screen name="scan" options={{ title: 'Catch a note' }} />
      </Stack>
      <StatusBar style="dark" />
    </AppProviders>
  )
}
