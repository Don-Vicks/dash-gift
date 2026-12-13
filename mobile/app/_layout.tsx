import 'react-native-get-random-values'
import { Stack, useRouter } from 'expo-router'
import { useEffect } from 'react'
import * as Notifications from 'expo-notifications'
import { StatusBar } from 'expo-status-bar'
import 'react-native-reanimated'
import { AppProviders } from '@/components/app-providers'
import { C, F } from '@/dash/config'

export default function RootLayout() {
  const router = useRouter()
  // Tapping a monthly "send Mum her money" reminder opens Send, already filled in.
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      const d = r.notification.request.content.data as { to?: string; ngn?: number; message?: string }
      if (d?.to) router.push({ pathname: '/send', params: { to: d.to, ngn: String(d.ngn ?? ''), message: d.message ?? '' } })
    })
    return () => sub.remove()
  }, [router])
  return (
    <AppProviders>
      <Stack screenOptions={{ headerStyle: { backgroundColor: C.paper }, headerTintColor: C.ink, headerShadowVisible: false, headerTitleStyle: { fontFamily: F.semi }, contentStyle: { backgroundColor: C.paper } }}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="send" options={{ title: '' }} />
        <Stack.Screen name="spray" options={{ title: '' }} />
        <Stack.Screen name="scan" options={{ title: 'Catch a note' }} />
      </Stack>
      <StatusBar style="dark" />
    </AppProviders>
  )
}
