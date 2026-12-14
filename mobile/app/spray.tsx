import React, { useEffect, useState } from 'react'
import { Linking, ScrollView, Share, Switch, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Stack, useRouter } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { useQuery } from '@tanstack/react-query'
import { F, P, SITE } from '@/dash/config'
import { getRates, getSpray, naira, sprayBuild, usdToUsdcRaw } from '@/dash/api'
import { keyFromSeed, newSeed, sharePubkeys, sprayLink, sprayShareText } from '@/dash/keys'
import { getName, patchItem, upsertItem, type MySpray } from '@/dash/store'
import { demoAlert } from '@/dash/watch'
import { decodeTx, plainError, shortfall, walletFunds } from '@/dash/wallet'
import { AmountField, Btn, CgCredit, Card, Chip, Envelope, Field, H2, Note, P1, Small, SprayScreen, Title, Wordmark, s } from '@/dash/ui'
import { WalletCard } from '@/dash/wallet-card'

/** The web's Spray skin: plum night, hibiscus pink, Fraunces titles. */
function Night({ children }: { children: React.ReactNode }) {
  return (
    <SprayScreen>
      <Stack.Screen options={{ headerStyle: { backgroundColor: P.bg }, headerTintColor: P.fg, contentStyle: { backgroundColor: P.bg } }} />
      <StatusBar style="light" />
      <SafeAreaView style={[s.screen, { backgroundColor: P.bg }]} edges={['bottom']}>
        {children}
      </SafeAreaView>
    </SprayScreen>
  )
}

export default function Spray() {
  const router = useRouter()
  const { account, signAndSendTransactions } = useMobileWallet()
  const rates = useQuery({ queryKey: ['rates'], queryFn: getRates, refetchInterval: 60_000 })
  const [ngnText, setNgnText] = useState('50000')
  const [shares, setShares] = useState(10)
  const [split, setSplit] = useState<'equal' | 'lucky'>('lucky')
  const [host, setHost] = useState('')
  const [message, setMessage] = useState('Happy 40th, Tolu!')
  const [demo, setDemo] = useState(!account)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [done, setDone] = useState<MySpray | null>(null)

  useEffect(() => { getName().then((n) => n && setHost(n)) }, [])
  useEffect(() => { if (account) setDemo(false) }, [account])

  const ngn = Number(ngnText) || 0
  const rate = rates.data?.referenceNgnPerUsd
  const usd = rate && ngn ? ngn / rate : 0
  const ok = ngn >= shares * 1_000 && ngn <= 1_000_000 && host.trim().length > 0 && !!rate

  const go = async () => {
    setErr('')
    setBusy(true)
    try {
      if (demo) {
        const d: MySpray = { kind: 'spray', id: `demo-${Date.now()}`, link: `${SITE}/spray?demo=1`, tvLink: `${SITE}/spray?demo=1`, ngn, shares, host: host.trim(), message: message.trim() || undefined, createdAt: Date.now(), status: 'sent', demo: true }
        await upsertItem(d)
        demoAlert('A guest caught ₦7,800!', `1 of ${shares} notes caught at your Spray.`, 10000)
        setDone(d)
        return
      }
      if (!account) throw new Error('Connect your wallet first, or switch on demo mode.')
      const sender = account.publicKey.toBase58()
      const seed = newSeed()
      const env = keyFromSeed(seed).publicKey.toBase58()
      const meta = { host: host.trim(), message: message.trim() || undefined, ngn, shares }
      const short = shortfall(await walletFunds(account.publicKey), { usdcRaw: BigInt(usdToUsdcRaw(usd)), lamports: shares * 5_000_000 })
      if (short) throw new Error(short)
      const rec: MySpray = { kind: 'spray', id: env, link: sprayLink(seed, meta), tvLink: sprayLink(seed, meta, true), ngn, shares, host: host.trim(), message: meta.message, createdAt: Date.now(), status: 'signing' }
      await upsertItem(rec)
      try {
        const built = await sprayBuild({ sender, envelopePubkey: env, sharePubkeys: sharePubkeys(seed, shares), usdcTotalRaw: usdToUsdcRaw(usd), split })
        // One wallet prompt for all the funding transactions (1 or 2), submitted in order.
        const out = await signAndSendTransactions(built.txsBase64.map((b) => decodeTx(b)) as never, 0)
        const sigs = (Array.isArray(out) ? out : [out]).map(String)
        await patchItem('spray', env, { status: 'sent', signatures: sigs })
        setDone({ ...rec, status: 'sent', signatures: sigs })
      } catch (e) {
        await patchItem('spray', env, { status: 'failed' })
        throw e
      }
    } catch (e) {
      setErr(plainError(e))
    } finally {
      setBusy(false)
    }
  }

  if (done) return <Ready d={done} onHome={() => router.replace('/')} />

  return (
    <Night>
      <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        <Wordmark spray />
        <Title size={34}>Spray at the party</Title>
        <P1>Like cash thrown at an owambe: guests scan the TV, catch a note and keep what they catch. First come, first served.</P1>
        {!account ? <WalletCard /> : null}
        <AmountField label="Total to spray" value={ngnText} onChange={setNgnText} testID="total" />
        <Text style={[s.label, { color: P.muted }]}>How many notes</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <Chip text="−" onPress={() => setShares(Math.max(2, shares - 1))} />
          <Text style={{ fontFamily: F.display, fontSize: 26, color: P.fg, minWidth: 34, textAlign: 'center' }}>{shares}</Text>
          <Chip text="+" onPress={() => setShares(Math.min(10, shares + 1))} />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Chip text={`Equal · ${naira(ngn / shares)} each`} on={split === 'equal'} onPress={() => setSplit('equal')} />
          <Chip text="Lucky · ₦1,000 and up" on={split === 'lucky'} onPress={() => setSplit('lucky')} />
        </View>
        <Field label="Your first name (on the TV)" value={host} onChangeText={setHost} placeholder="Victor" />
        <Field label="Message" value={message} onChangeText={setMessage} maxLength={80} />
        <Small>{usd ? `About $${usd.toFixed(2)} of USDC at the CoinGecko rate, plus a little SOL per note so guests catch for free.` : ' '}</Small>
        <CgCredit />
        <Card style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <H2 style={{ fontSize: 17 }}>Demo mode</H2>
            <Small>No money moves. Opens the demo party screen.</Small>
          </View>
          <Switch value={demo} onValueChange={(v) => { setDemo(v); setErr('') }} trackColor={{ true: P.pink, false: P.input }} thumbColor={P.fg} />
        </Card>
        {err ? <Note tone="red">{err}</Note> : null}
        <Btn title={demo ? 'Open the demo party' : `Spray ${naira(ngn)}`} kind="pink" busy={busy} disabled={!ok} onPress={go} />
      </ScrollView>
    </Night>
  )
}

function Ready({ d, onHome }: { d: MySpray; onHome: () => void }) {
  const [caught, setCaught] = useState<{ name?: string; ngn: number }[]>([])
  useEffect(() => {
    if (d.demo) return
    const tick = async () => {
      const sp = await getSpray(d.id, d.shares).catch(() => null)
      if (!sp) return
      const rate = sp.ngnPerUsd ?? 0
      setCaught(sp.shares.filter((x) => x.status === 'caught').map((x) => ({ name: x.name, ngn: (Number(x.usdcRaw) / 1e6) * rate })))
    }
    tick()
    const t = setInterval(tick, 3000)
    return () => clearInterval(t)
  }, [d])
  return (
    <Night>
      <ScrollView contentContainerStyle={s.body}>
        <Wordmark spray />
        <Text style={{ fontFamily: F.semi, fontSize: 14, color: '#7BE0A8' }}>✓ The envelope is filled</Text>
        <Title size={34}>{d.demo ? 'Your demo party is ready!' : 'Your Spray is ready!'}</Title>
        <P1>{naira(d.ngn)} in {d.shares} notes. First come, first served.{d.message ? `\n“${d.message}”` : ''}</P1>
        <Envelope spray width={240} />
        <Btn title="Send to the group chat" kind="pink" onPress={() => Share.share({ message: sprayShareText(d.link, d.host, d.ngn, d.shares, d.message) })} />
        <Btn title="Put it on the TV" kind="plum" onPress={() => Linking.openURL(d.tvLink)} />
        <Small style={{ textAlign: 'center' }}>Opens the party screen. Cast this phone to the TV, or share the TV link to a laptop.</Small>
        <Btn title="Share the TV link" kind="outline" onPress={() => Share.share({ message: `Open this on the TV or laptop for the party screen: ${d.tvLink}` })} />
        {!d.demo ? (
          <Card>
            <H2>Caught so far: {caught.length}/{d.shares}</H2>
            {caught.map((c, i) => <Text key={i} style={{ fontFamily: F.text, color: P.fg, fontSize: 15 }}>{c.name || 'A guest'} · {naira(c.ngn)}</Text>)}
            <Small>This phone buzzes when someone catches a note.</Small>
          </Card>
        ) : <Note>Demo: no money moved.</Note>}
        <Btn title="Done" kind="ghost" onPress={onHome} />
      </ScrollView>
    </Night>
  )
}
