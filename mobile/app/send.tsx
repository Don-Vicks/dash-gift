import React, { useEffect, useMemo, useState } from 'react'
import { KeyboardAvoidingView, Platform, ScrollView, Share, Switch, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useLocalSearchParams, useRouter } from 'expo-router'
import Clipboard from '@react-native-clipboard/clipboard'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { useQuery } from '@tanstack/react-query'
import { C, F, SITE } from '@/dash/config'
import { getGift, getQuotes, getRates, naira, sendBuild, usdToUsdcRaw } from '@/dash/api'
import { giftLink, giftShareText, keyFromSeed, newSeed } from '@/dash/keys'
import { getName, patchItem, setName as saveName, upsertItem, type MyDash } from '@/dash/store'
import { recordSend } from '@/dash/people'
import { demoAlert } from '@/dash/watch'
import { decodeTx, plainError, shortfall, walletFunds } from '@/dash/wallet'
import { AmountField, Btn, CgCredit, Card, Chip, Envelope, Field, H2, Note, Row, Small, Title, s } from '@/dash/ui'
import { WalletCard } from '@/dash/wallet-card'

const AMOUNTS = [5_000, 10_000, 20_000, 50_000]
const WHO = ['Mum', 'Dad', 'Sister', 'Brother']
const FEE_SOL = 0.006 // SOL sent with the gift so the receiver claims for free

export default function Send() {
  const router = useRouter()
  const params = useLocalSearchParams<{ to?: string; ngn?: string; message?: string }>()
  const { account, signAndSendTransactions } = useMobileWallet()
  const rates = useQuery({ queryKey: ['rates'], queryFn: getRates, refetchInterval: 60_000 })
  const sol = useQuery({ queryKey: ['quotes', 'sol'], queryFn: () => getQuotes(['sol']), refetchInterval: 60_000 })
  const [ngnText, setNgnText] = useState(params.ngn || '20000')
  const [to, setTo] = useState(params.to || 'Mum')
  const [name, setName] = useState('')
  const [message, setMessage] = useState(params.message || '')
  const [touched, setTouched] = useState(!!params.message)
  const [demo, setDemo] = useState(!account)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [done, setDone] = useState<MyDash | null>(null)

  useEffect(() => { getName().then((n) => n && setName(n)) }, [])
  useEffect(() => { if (account) setDemo(false) }, [account])
  // Until they type their own, the message follows who it's for.
  const msg = touched ? message : `Merry Christmas, ${to.trim() || 'Mum'}`

  const ngn = Number(ngnText) || 0
  const rate = rates.data?.referenceNgnPerUsd
  const street = rates.data?.streetNgnPerUsd
  const usd = rate && ngn ? ngn / rate : 0
  const solNgn = sol.data?.quotes.find((q) => q.pickId === 'sol')?.priceNgn
  const ok = ngn >= 1_000 && ngn <= 500_000 && name.trim().length > 0 && !!rate

  const send = async () => {
    setErr('')
    setBusy(true)
    const who = to.trim() || 'Mum'
    try {
      await saveName(name.trim())
      if (demo) {
        const d: MyDash = { kind: 'gift', id: `demo-${Date.now()}`, link: `${SITE}/demo`, ngn, usdcRaw: usdToUsdcRaw(usd), from: name.trim(), to: who, message: msg.trim() || undefined, createdAt: Date.now(), status: 'sent', demo: true }
        await upsertItem(d)
        await recordSend(who, ngn, msg.trim() || undefined)
        demoAlert(`${who} opened your Dash 🎉`, `Your ${naira(ngn)} landed. ${who} chose how to get it.`)
        setDone(d)
        return
      }
      if (!account) throw new Error('Connect your wallet first, or switch on demo mode.')
      const sender = account.publicKey.toBase58()
      const seed = newSeed()
      const giftPubkey = keyFromSeed(seed).publicKey.toBase58()
      const usdcRaw = usdToUsdcRaw(usd)
      const short = shortfall(await walletFunds(account.publicKey), { usdcRaw: BigInt(usdcRaw), lamports: 6_010_000 })
      if (short) throw new Error(short)
      const link = giftLink(seed, { from: name.trim(), message: msg.trim() || undefined, ngn })
      // Save the link (with its seed) BEFORE money moves, so a crash can't lose the gift.
      const rec: MyDash = { kind: 'gift', id: giftPubkey, link, ngn, usdcRaw, from: name.trim(), to: who, message: msg.trim() || undefined, createdAt: Date.now(), status: 'signing' }
      await upsertItem(rec)
      try {
        const built = await sendBuild({ sender, giftPubkey, usdcRaw })
        const signature = await signAndSendTransactions(decodeTx(built.txBase64) as never, 0)
        await patchItem('gift', giftPubkey, { status: 'sent', signature: String(signature) })
        await recordSend(who, ngn, msg.trim() || undefined)
        setDone({ ...rec, status: 'sent', signature: String(signature) })
        // Confirm on chain through the Dash server (it reads the gift key's balance).
        for (let i = 0; i < 20; i++) {
          const g = await getGift(giftPubkey).catch(() => null)
          if (g && BigInt(g.usdcRaw) > 0n) break
          await new Promise((r) => setTimeout(r, 2000))
        }
      } catch (e) {
        await patchItem('gift', giftPubkey, { status: 'failed' })
        throw e
      }
    } catch (e) {
      setErr(plainError(e))
    } finally {
      setBusy(false)
    }
  }

  if (done) return <Shared d={done} onHome={() => router.replace('/')} />

  return (
    <SafeAreaView style={s.screen} edges={['bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
          <Title size={32}>Send money home.</Title>
          {!account ? <WalletCard /> : null}

          <Field label="Who is it for?" value={to} onChangeText={setTo} placeholder="Mum" testID="to" />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {WHO.map((w) => <Chip key={w} text={w} on={to === w} onPress={() => setTo(w)} />)}
          </View>

          <AmountField label="How much?" value={ngnText} onChange={setNgnText} testID="amount" />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {AMOUNTS.map((a) => <Chip key={a} text={naira(a)} on={ngn === a} onPress={() => setNgnText(String(a))} />)}
          </View>
          <Small>{usd ? `About $${usd.toFixed(2)} · ${to.trim() || 'Mum'} sees it in naira` : ' '}</Small>

          <Field label="Your first name (on the card)" value={name} onChangeText={setName} placeholder="Victor" testID="name" />
          <Field label="Message on the card" value={msg} onChangeText={(v) => { setTouched(true); setMessage(v) }} maxLength={120} testID="message" />

          <Card style={{ gap: 0, paddingVertical: 8 }}>
            <Row label="Rate we use (CoinGecko)" value={rate ? `₦${rate.toLocaleString('en-US', { maximumFractionDigits: 2 })} per $1` : '…'} />
            {street && rate ? <Row label="Street rate today (Luno)" value={`₦${street.toLocaleString('en-US', { maximumFractionDigits: 2 })} (${Math.round((street / rate - 1) * 100)}% more)`} /> : null}
            <Row label={`Sending fee (about ${FEE_SOL} SOL)`} value={solNgn ? naira(Math.round(FEE_SOL * solNgn)) : '…'} />
            <Row label="You pay" value={usd ? `$${usd.toFixed(2)} + about ${FEE_SOL} SOL` : '…'} strong />
          </Card>
          <CgCredit />
          <Small>
            We work out your {naira(ngn)} at CoinGecko's rate. If {to.trim() || 'Mum'} cashes out at a street rate, they may get a little more naira. Not opened? Take it back any time from Dash on the web.
          </Small>

          <Card style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <H2 style={{ fontSize: 17 }}>Demo mode</H2>
              <Small>No wallet, no money moves. The link opens the ₦20,000 demo gift.</Small>
            </View>
            <Switch value={demo} onValueChange={(v) => { setDemo(v); setErr('') }} trackColor={{ true: C.gold, false: '#D9D4C7' }} thumbColor={C.card} testID="demo" />
          </Card>
          {err ? <Note tone="red">{err}</Note> : null}
          <Btn testID="make" title={demo ? 'Make my demo link' : `Send ${naira(ngn)} to ${to.trim() || 'Mum'}`} busy={busy} disabled={!ok} onPress={send} />
          <Small>Your wallet app shows exactly what you sign. On a Seeker, that is Seed Vault.</Small>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

function Shared({ d, onHome }: { d: MyDash; onHome: () => void }) {
  const text = useMemo(() => giftShareText(d.link, d.ngn, d.message), [d])
  const [copied, setCopied] = useState(false)
  const who = d.to ?? 'them'
  return (
    <SafeAreaView style={s.screen} edges={['bottom']}>
      <ScrollView contentContainerStyle={s.body}>
        <Title size={30}>{d.demo ? 'Your demo Dash is ready.' : `${who}'s Dash is wrapped.`}</Title>
        <View style={{ alignItems: 'center', gap: 4, paddingTop: 4 }}>
          <Text style={{ fontFamily: F.text, fontSize: 16, color: C.muted }}>{d.from} sent you a Dash</Text>
          <Text style={{ fontFamily: F.display, fontSize: 52, lineHeight: 58, color: C.ink, letterSpacing: -1.5 }}>{naira(d.ngn)}</Text>
          {d.message ? <Text style={{ fontFamily: F.text, fontSize: 17, color: C.ink }}>“{d.message}”</Text> : null}
        </View>
        <Envelope />
        <Small style={{ textAlign: 'center' }}>This is what {who} sees from WhatsApp. One tap opens it in their browser, and they choose how to get it.</Small>
        <Btn testID="share" title={`Send to ${who} on WhatsApp`} onPress={() => Share.share({ message: text })} />
        <Btn title={copied ? 'Copied ✓' : 'Copy link'} kind="outline" onPress={() => { Clipboard.setString(text); setCopied(true) }} />
        {d.demo ? <Note>Demo: nothing was saved on chain or sent. The demo link always opens the ₦20,000 demo gift.</Note> : <Note tone="green">This phone tells you when {who} opens it.</Note>}
        <Btn title="Done" kind="ghost" onPress={onHome} />
      </ScrollView>
    </SafeAreaView>
  )
}
