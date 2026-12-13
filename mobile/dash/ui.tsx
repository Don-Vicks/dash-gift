// Dash's UI kit, matched to the web app: Bricolage display type, Inter text, paper cards, 14px-radius controls,
// and the web's Spray skin (plum night, hibiscus pink, Fraunces titles) for party screens.
import React, { createContext, PropsWithChildren, useContext } from 'react'
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, TextInput, TextInputProps, TextStyle, View, ViewStyle } from 'react-native'
import { C, F, P } from './config'

type Skin = 'paper' | 'spray'
const SkinCtx = createContext<Skin>('paper')
export const SprayScreen = ({ children }: PropsWithChildren) => <SkinCtx.Provider value="spray">{children}</SkinCtx.Provider>
export function useSkin() {
  const sk = useContext(SkinCtx)
  return sk === 'spray'
    ? { spray: true, bg: P.bg, card: P.card, fg: P.fg, muted: P.muted, line: P.line, input: P.input, accent: P.pink, onAccent: P.bg, title: F.serif }
    : { spray: false, bg: C.paper, card: C.card, fg: C.ink, muted: C.muted, line: C.line, input: C.line, accent: C.green, onAccent: C.card, title: F.display }
}

export function Wordmark({ spray, size = 26, light }: { spray?: boolean; size?: number; light?: boolean }) {
  const k = useSkin()
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Text style={{ fontFamily: F.display, fontSize: size, color: light || k.spray ? C.card : C.ink, letterSpacing: -0.5 }}>
        dash<Text style={{ color: C.gold }}>.</Text>
      </Text>
      {spray ? (
        <Text style={{ backgroundColor: P.pink, color: P.bg, fontFamily: F.bold, fontSize: 12, paddingHorizontal: 9, paddingVertical: 2, borderRadius: 99, overflow: 'hidden' }}>
          Spray
        </Text>
      ) : null}
    </View>
  )
}

/** Big display headline. A trailing "." is drawn in gold, like the web's. */
export function Title({ children, size = 34, style }: { children: string; size?: number; style?: TextStyle }) {
  const k = useSkin()
  const dot = children.endsWith('.')
  return (
    <Text style={[{ fontFamily: k.title, fontSize: size, lineHeight: size * 1.08, color: k.fg, letterSpacing: k.spray ? -0.3 : -0.8 }, style]}>
      {dot ? children.slice(0, -1) : children}
      {dot ? <Text style={{ color: C.gold }}>.</Text> : null}
    </Text>
  )
}

export function Pill({ children }: PropsWithChildren) {
  return (
    <View style={{ alignSelf: 'flex-start', backgroundColor: C.goldSoft, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 5 }}>
      <Text style={{ fontFamily: F.semi, fontSize: 13, color: C.goldInk }}>{children}</Text>
    </View>
  )
}

export function Card({ children, style }: PropsWithChildren<{ style?: ViewStyle }>) {
  const k = useSkin()
  return <View style={[s.card, { backgroundColor: k.card, borderColor: k.line }, style]}>{children}</View>
}

type BtnKind = 'primary' | 'outline' | 'ghost' | 'pink' | 'plum'
export function Btn({
  title, onPress, kind = 'primary', busy, disabled, testID, small, style,
}: { title: string; onPress: () => void; kind?: BtnKind; busy?: boolean; disabled?: boolean; testID?: string; small?: boolean; style?: ViewStyle }) {
  const k = useSkin()
  const look: Record<BtnKind, { bg: string; fg: string; border?: string }> = {
    primary: { bg: C.green, fg: C.card },
    outline: { bg: k.spray ? 'transparent' : C.card, fg: k.spray ? P.pink : C.green, border: k.line },
    ghost: { bg: 'transparent', fg: k.spray ? P.pink : C.green },
    pink: { bg: P.pink, fg: P.bg },
    plum: { bg: P.plum, fg: P.fg },
  }
  const l = look[kind]
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={title}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        s.btn,
        small ? { minHeight: 40, paddingHorizontal: 14, borderRadius: 12 } : null,
        { backgroundColor: disabled && kind === 'primary' ? C.muted + '22' : l.bg, opacity: pressed ? 0.85 : 1 },
        l.border ? { borderWidth: 1, borderColor: l.border } : null,
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={l.fg} />
      ) : (
        <Text style={[s.btnText, small ? { fontSize: 14 } : null, { color: disabled && kind === 'primary' ? C.muted : l.fg }]}>{title}</Text>
      )}
    </Pressable>
  )
}

export function Field({ label, ...p }: TextInputProps & { label: string }) {
  const k = useSkin()
  return (
    <View style={{ gap: 6 }}>
      <Text style={[s.label, { color: k.muted }]}>{label}</Text>
      <TextInput placeholderTextColor={k.spray ? '#8E7FA3' : '#9AA39D'} style={[s.input, { backgroundColor: k.card, borderColor: k.spray ? P.input : C.line, color: k.fg }]} {...p} />
    </View>
  )
}

/** The web's big "₦ 20,000" amount box. Digits only. */
export function AmountField({ label, value, onChange, testID }: { label: string; value: string; onChange: (v: string) => void; testID?: string }) {
  const k = useSkin()
  const n = Number(value) || 0
  return (
    <View style={{ gap: 6 }}>
      <Text style={[s.label, { color: k.muted }]}>{label}</Text>
      <View style={[s.input, { flexDirection: 'row', alignItems: 'center', paddingVertical: 6, backgroundColor: k.card, borderColor: k.spray ? P.input : C.line }]}>
        <Text style={{ fontFamily: F.display, fontSize: 30, color: k.fg, marginRight: 6 }}>₦</Text>
        <TextInput
          testID={testID}
          keyboardType="number-pad"
          value={n ? n.toLocaleString('en-US') : ''}
          onChangeText={(v) => onChange(v.replace(/[^0-9]/g, ''))}
          placeholder="0"
          placeholderTextColor={k.muted}
          style={{ flex: 1, fontFamily: F.display, fontSize: 30, color: k.fg, paddingVertical: 4 }}
        />
      </View>
    </View>
  )
}

export function Chip({ text, on, onPress, testID }: { text: string; on?: boolean; onPress: () => void; testID?: string }) {
  const k = useSkin()
  const onBg = k.spray ? P.pink : C.greenSoft
  const onBorder = k.spray ? P.pink : C.green
  const onFg = k.spray ? P.bg : C.greenText
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      style={[s.chip, { backgroundColor: k.card, borderColor: k.line }, on ? { backgroundColor: onBg, borderColor: onBorder } : null]}
    >
      <Text style={{ color: on ? onFg : k.fg, fontFamily: F.semi, fontSize: 14 }}>{text}</Text>
    </Pressable>
  )
}

export const Note = ({ children, tone = 'gold' }: PropsWithChildren<{ tone?: 'gold' | 'green' | 'red' }>) => (
  <View style={{ backgroundColor: tone === 'gold' ? C.goldSoft : tone === 'green' ? C.greenSoft : C.spraySoft, borderRadius: 14, padding: 12 }}>
    <Text style={{ color: tone === 'gold' ? C.goldInk : C.ink, fontFamily: F.medium, fontSize: 14, lineHeight: 20 }}>{children}</Text>
  </View>
)

export function Small({ children, style }: PropsWithChildren<{ style?: TextStyle }>) {
  const k = useSkin()
  return <Text style={[{ color: k.muted, fontFamily: F.text, fontSize: 13, lineHeight: 19 }, style]}>{children}</Text>
}

export function P1({ children, style }: PropsWithChildren<{ style?: TextStyle }>) {
  const k = useSkin()
  return <Text style={[{ color: k.spray ? k.fg : C.muted, fontFamily: F.text, fontSize: 16, lineHeight: 24 }, style]}>{children}</Text>
}

export function H2({ children, style }: PropsWithChildren<{ style?: TextStyle }>) {
  const k = useSkin()
  return <Text style={[{ color: k.fg, fontFamily: F.displayBold, fontSize: 20, lineHeight: 24, letterSpacing: -0.3 }, style]}>{children}</Text>
}

/** CoinGecko attribution, shown wherever CoinGecko data appears (their attribution guide). */
export function CgCredit({ prefix }: { prefix?: string }) {
  const k = useSkin()
  return (
    <Pressable accessibilityRole="link" onPress={() => Linking.openURL('https://www.coingecko.com/en/api')}>
      <Text style={{ color: k.muted, fontFamily: F.text, fontSize: 13, lineHeight: 19 }}>
        {prefix ?? ''}
        <Text style={{ textDecorationLine: 'underline' }}>Data by CoinGecko API</Text>
      </Text>
    </Pressable>
  )
}

/** A row of a fee table: label on the left, value on the right. */
export function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  const k = useSkin()
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 8 }}>
      <Text style={{ flex: 1, color: k.muted, fontFamily: F.text, fontSize: 14, lineHeight: 20 }}>{label}</Text>
      <Text style={{ color: k.fg, fontFamily: strong ? F.bold : F.semi, fontSize: 14, lineHeight: 20, textAlign: 'right' }}>{value}</Text>
    </View>
  )
}

/** The web's gift envelope: green back, darker flap, gold ₦ seal. */
export function Envelope({ width = 280, spray }: { width?: number; spray?: boolean }) {
  const h = Math.round(width * 0.7)
  const back = spray ? P.plum : C.green
  const flap = spray ? P.flap : C.flap
  return (
    <View style={{ width, height: h, alignSelf: 'center' }}>
      <View style={{ position: 'absolute', inset: 0, backgroundColor: back, borderRadius: 24, overflow: 'hidden' }}>
        <View style={{ width: 0, height: 0, borderLeftWidth: width / 2, borderRightWidth: width / 2, borderTopWidth: h * 0.57, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: flap }} />
        <View style={{ position: 'absolute', left: 24, right: 24, bottom: h * 0.14, borderTopWidth: 2, borderStyle: 'dashed', borderColor: 'rgba(255,253,248,0.45)' }} />
      </View>
      <View style={{ position: 'absolute', left: width / 2 - 28, top: h * 0.44 - 28, width: 56, height: 56, borderRadius: 28, backgroundColor: spray ? P.gold : C.gold, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontFamily: F.display, fontSize: 24, color: C.ink }}>₦</Text>
      </View>
    </View>
  )
}

export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.paper },
  body: { padding: 20, gap: 16, paddingBottom: 48 },
  card: { backgroundColor: C.card, borderRadius: 20, borderWidth: 1, borderColor: C.line, padding: 16, gap: 10 },
  h1: { fontFamily: F.display, fontSize: 30, lineHeight: 34, color: C.ink, letterSpacing: -0.6 },
  h2: { fontFamily: F.displayBold, fontSize: 20, lineHeight: 24, color: C.ink, letterSpacing: -0.3 },
  p: { fontFamily: F.text, fontSize: 15, color: C.ink, lineHeight: 22 },
  label: { fontFamily: F.medium, fontSize: 14, color: C.muted },
  input: { backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 17, fontFamily: F.text, color: C.ink },
  btn: { minHeight: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  btnText: { fontFamily: F.semi, fontSize: 16 },
  chip: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 99, borderWidth: 1, borderColor: C.line, backgroundColor: C.card },
})
