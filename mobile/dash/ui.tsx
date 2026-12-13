import React, { PropsWithChildren } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle } from 'react-native'
import { C } from './config'

export function Wordmark({ spray, size = 34, light }: { spray?: boolean; size?: number; light?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Text style={{ fontSize: size, fontWeight: '800', color: light ? '#FFFDF8' : C.ink, letterSpacing: -1 }}>
        dash<Text style={{ color: C.gold }}>.</Text>
      </Text>
      {spray ? (
        <Text style={{ backgroundColor: C.spray, color: '#fff', fontWeight: '700', fontSize: 13, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 99, overflow: 'hidden' }}>
          Spray
        </Text>
      ) : null}
    </View>
  )
}

export function Card({ children, style }: PropsWithChildren<{ style?: ViewStyle }>) {
  return <View style={[s.card, style]}>{children}</View>
}

export function Btn({
  title, onPress, kind = 'primary', busy, disabled, testID,
}: { title: string; onPress: () => void; kind?: 'primary' | 'spray' | 'ghost' | 'outline'; busy?: boolean; disabled?: boolean; testID?: string }) {
  const bg = kind === 'primary' ? C.green : kind === 'spray' ? C.spray : 'transparent'
  const fg = kind === 'primary' || kind === 'spray' ? '#fff' : C.green
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={title}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        s.btn,
        { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 },
        kind === 'outline' ? { borderWidth: 1.5, borderColor: C.green } : null,
      ]}
    >
      {busy ? <ActivityIndicator color={fg} /> : <Text style={[s.btnText, { color: fg }]}>{title}</Text>}
    </Pressable>
  )
}

export function Field({ label, ...p }: TextInputProps & { label: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput placeholderTextColor="#9AA39D" style={s.input} {...p} />
    </View>
  )
}

export function Chip({ text, on, onPress, color = C.green }: { text: string; on?: boolean; onPress: () => void; color?: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={[s.chip, on ? { backgroundColor: color, borderColor: color } : null]}>
      <Text style={{ color: on ? '#fff' : C.ink, fontWeight: '600' }}>{text}</Text>
    </Pressable>
  )
}

export const Note = ({ children, tone = 'gold' }: PropsWithChildren<{ tone?: 'gold' | 'green' | 'red' }>) => (
  <View style={{ backgroundColor: tone === 'gold' ? C.goldSoft : tone === 'green' ? C.greenSoft : C.spraySoft, borderRadius: 14, padding: 12 }}>
    <Text style={{ color: C.ink, fontSize: 14, lineHeight: 20 }}>{children}</Text>
  </View>
)

export const Small = ({ children }: PropsWithChildren) => <Text style={{ color: C.muted, fontSize: 13, lineHeight: 18 }}>{children}</Text>

export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.paper },
  body: { padding: 20, gap: 16, paddingBottom: 48 },
  card: { backgroundColor: C.card, borderRadius: 20, borderWidth: 1, borderColor: C.line, padding: 16, gap: 10 },
  h1: { fontSize: 28, fontWeight: '800', color: C.ink, letterSpacing: -0.5 },
  h2: { fontSize: 18, fontWeight: '700', color: C.ink },
  p: { fontSize: 15, color: C.ink, lineHeight: 22 },
  label: { fontSize: 14, color: C.muted, fontWeight: '600' },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 17, color: C.ink },
  btn: { minHeight: 54, borderRadius: 16, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  btnText: { fontSize: 17, fontWeight: '700' },
  chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 99, borderWidth: 1, borderColor: C.line, backgroundColor: '#fff' },
})
