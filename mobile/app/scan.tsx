import React, { useState } from 'react'
import { Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { CameraView, useCameraPermissions } from 'expo-camera'
import * as WebBrowser from 'expo-web-browser'
import * as Haptics from 'expo-haptics'
import { C, SITE } from '@/dash/config'
import { Btn, Note, Small, Wordmark, s } from '@/dash/ui'

// Point the camera at the party screen's QR code. A Dash link opens in the phone's browser, where the guest
// types a name and catches a note. The note's key comes from the link's #fragment and stays on the phone.
export default function Scan() {
  const [perm, ask] = useCameraPermissions()
  const [last, setLast] = useState('')
  const [bad, setBad] = useState('')

  if (!perm) return <SafeAreaView style={s.screen} />
  if (!perm.granted)
    return (
      <SafeAreaView style={[s.screen, { padding: 20, gap: 16 }]}>
        <Wordmark spray />
        <Text style={s.h1}>Catch a note</Text>
        <Small>Dash needs the camera to read the QR code on the party screen.</Small>
        <Btn title="Allow the camera" kind="spray" onPress={ask} />
      </SafeAreaView>
    )

  return (
    <SafeAreaView style={s.screen} edges={['bottom']}>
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
          await WebBrowser.openBrowserAsync(data, { toolbarColor: C.spray })
          setTimeout(() => setLast(''), 1500)
        }}
      />
      <View style={{ padding: 20, gap: 10 }}>
        <Text style={s.h2}>Point at the QR code on the party screen</Text>
        {bad ? <Note tone="red">{bad}</Note> : <Small>Dash opens the Spray, you type your name and catch a note. It's yours to keep as dollars, gold or naira.</Small>}
      </View>
    </SafeAreaView>
  )
}
