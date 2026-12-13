import React, { useState } from 'react'
import { View } from 'react-native'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { SafeAreaView } from 'react-native-safe-area-context'
import { CameraView, useCameraPermissions } from 'expo-camera'
import * as WebBrowser from 'expo-web-browser'
import * as Haptics from 'expo-haptics'
import { P, SITE } from '@/dash/config'
import { Btn, H2, Note, Small, SprayScreen, Title, Wordmark, s } from '@/dash/ui'

const Night = ({ children }: { children: React.ReactNode }) => (
  <SprayScreen>
    <Stack.Screen options={{ headerStyle: { backgroundColor: P.bg }, headerTintColor: P.fg, contentStyle: { backgroundColor: P.bg } }} />
    <StatusBar style="light" />
    {children}
  </SprayScreen>
)

// Point the camera at the party screen's QR code. A Dash link opens in the phone's browser, where the guest
// types a name and catches a note. The note's key comes from the link's #fragment and stays on the phone.
export default function Scan() {
  const [perm, ask] = useCameraPermissions()
  const [last, setLast] = useState('')
  const [bad, setBad] = useState('')

  if (!perm) return <SafeAreaView style={[s.screen, { backgroundColor: P.bg }]} />
  if (!perm.granted)
    return (
      <Night>
        <SafeAreaView style={[s.screen, { backgroundColor: P.bg, padding: 20, gap: 16 }]}>
          <Wordmark spray />
          <Title>Catch a note</Title>
          <Small>Dash needs the camera to read the QR code on the party screen.</Small>
          <Btn title="Allow the camera" kind="pink" onPress={ask} />
        </SafeAreaView>
      </Night>
    )

  return (
    <Night>
    <SafeAreaView style={[s.screen, { backgroundColor: P.bg }]} edges={['bottom']}>
      <CameraView
        style={{ flex: 1 }}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={async ({ data }) => {
          if (!data || data === last) return
          setLast(data)
          if (!data.startsWith(`${SITE}/`)) {
            setBad('That QR code is not a Dash link.')
            return
          }
          setBad('')
          await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
          await WebBrowser.openBrowserAsync(data, { toolbarColor: P.bg })
          setTimeout(() => setLast(''), 1500)
        }}
      />
      <View style={{ padding: 20, gap: 10 }}>
        <H2>Point at the QR code on the party screen</H2>
        {bad ? <Note tone="red">{bad}</Note> : <Small>Dash opens the Spray, you type your name and catch a note. It's yours to keep as dollars, gold or naira.</Small>}
      </View>
    </SafeAreaView>
    </Night>
  )
}
