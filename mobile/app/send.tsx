import React, { useEffect, useMemo, useState } from 'react'
import { KeyboardAvoidingView, Platform, ScrollView, Share, Switch, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useRouter } from 'expo-router'
import Clipboard from '@react-native-clipboard/clipboard'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { useQuery } from '@tanstack/react-query'
import { C, SITE } from '@/dash/config'
import { getGift, getRates, naira, sendBuild, usdToUsdcRaw } from '@/dash/api'
import { giftLink, giftShareText, keyFromSeed, newSeed } from '@/dash/keys'
import { getName, patchItem, setName as saveName, upsertItem, type MyDash } from '@/dash/store'
import { demoAlert } from '@/dash/watch'
import { decodeTx, plainError, shortfall, walletFunds } from '@/dash/wallet'
import { Btn, Card, Chip, Field, Note, Small, Wordmark, s } from '@/dash/ui'
import { WalletCard } from '@/dash/wallet-card'

const AMOUNTS = [5_000, 10_000, 20_000, 50_000]

export default function Send() {
  const router = useRouter()
  const { account, signAndSendTransactions } = useMobileWallet()
  const rates = useQuery({ queryKey: ['rates'], queryFn: getRates, refetchInterval: 60_000 })
  const [ngnText, setNgnText] = useState('20000')
  const [name, setName] = useState('')
  const [message, setMessage] = useState('Merry Christmas, Mum')
  const [demo, setDemo] = useState(!account)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [done, setDone] = useState<MyDash | null>(null)

  useEffect(() => { getName().then((n) => n && setName(n)) }, [])
  useEffect(() => { if (account) setDemo(false) }, [account])

  const ngn = Number(ngnText.replace(/[^0-9]/g, '')) || 0
  const rate = rates.data?.referenceNgnPerUsd
  const usd = rate && ngn ? ngn / rate : 0
  const ok = ngn >= 1_000 && ngn <= 500_000 && name.trim().length > 0 && !!rate

  const send = async () => {
    setErr('')
    setBusy(true)
    try {
      await saveName(name.trim())
      if (demo) {
        const d: MyDash = { kind: 'gift', id: `demo-${Date.now()}`, link: `${SITE}/demo`, ngn, usdcRaw: usdToUsdcRaw(usd), from: name.trim(), message: message.trim() || undefined, createdAt: Date.now(), status: 'sent', demo: true }
        await upsertItem(d)
        demoAlert('Mum opened your Dash 🎉', `Your ${naira(ngn)} landed. She chose how to get it.`)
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
      const link = giftLink(seed, { from: name.trim(), message: message.trim() || undefined, ngn })
      // Save the link (with its seed) BEFORE money moves, so a crash can't lose the gift.
      const rec: MyDash = { kind: 'gift', id: giftPubkey, link, ngn, usdcRaw, from: name.trim(), message: message.trim() || undefined, createdAt: Date.now(), status: 'signing' }
      await upsertItem(rec)
      try {
        const built = await sendBuild({ sender, giftPubkey, usdcRaw })
        const signature = await signAndSendTransactions(decodeTx(built.txBase64) as never, 0)
        await patchItem('gift', giftPubkey, { status: 'sent', signature: String(signature) })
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
          <Text style={s.h1}>Send a Dash</Text>
          {!account ? <WalletCard /> : null}
          <Field label="How much, in naira" keyboardType="number-pad" value={ngnText} onChangeText={(v) => setNgnText(v.replace(/[^0-9]/g, ""))} testID="amount" />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {AMOUNTS.map((a) => <Chip key={a} text={naira(a)} on={ngn === a} onPress={() => setNgnText(String(a))} />)}
          </View>
          <Small>
            {usd ? `About $${usd.toFixed(2)} of your USDC at ₦${rate!.toLocaleString('en-US', { maximumFractionDigits: 0 })} per $1 (CoinGecko). ` : ''}
            Plus about 0.006 SOL so they can open it for free.
          </Small>
          <Field label="Your first name (on the card)" value={name} onChangeText={setName} placeholder="Victor" testID="name" />
          <Field label="Message" value={message} onChangeText={setMessage} maxLength={120} testID="message" />
          <Card style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={s.h2}>Demo mode</Text>
              <Small>No wallet, no money moves. The link opens the ₦20,000 demo gift.</Small>
            </View>
            <Switch value={demo} onValueChange={(v) => { setDemo(v); setErr("") }} trackColor={{ true: C.gold, false: "#D9D4C7" }} thumbColor="#FFFDF8" testID="demo" />
          </Card>
          {err ? <Note tone="red">{err}</Note> : null}
          <Btn testID="make" title={demo ? 'Make my demo link' : `Send ${naira(ngn)}`} busy={busy} disabled={!ok} onPress={send} />
          <Small>Your wallet app shows exactly what you sign. If they never open it, you can take it back from Dash on the web.</Small>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

function Shared({ d, onHome }: { d: MyDash; onHome: () => void }) {
  const text = useMemo(() => giftShareText(d.link, d.ngn, d.message), [d])
  const [copied, setCopied] = useState(false)
  return (
    <SafeAreaView style={s.screen} edges={['bottom']}>
      <ScrollView contentContainerStyle={s.body}>
        <Text style={s.h1}>{d.demo ? 'Your demo Dash is ready' : 'Your Dash is wrapped'}</Text>
        <View style={{ backgroundColor: C.green, borderRadius: 22, padding: 22, gap: 6 }}>
          <Text style={{ color: C.goldSoft, fontWeight: '600' }}>{d.from} sent you a Dash</Text>
          <Text style={{ color: '#fff', fontSize: 40, fontWeight: '800' }}>{naira(d.ngn)}</Text>
          {d.message ? <Text style={{ color: '#fff', fontSize: 16 }}>{d.message}</Text> : null}
          <View style={{ marginTop: 8 }}><Wordmark size={20} light /></View>
        </View>
        <Small>This is the card they see in WhatsApp. They tap it, open it in their browser and choose how to get paid.</Small>
        <Btn testID="share" title="Share on WhatsApp" onPress={() => Share.share({ message: text })} />
        <Btn title={copied ? 'Copied ✓' : 'Copy link'} kind="outline" onPress={() => { Clipboard.setString(text); setCopied(true) }} />
        {d.demo ? <Note>Demo: nothing was saved on chain or sent. The demo link always opens the ₦20,000 demo gift.</Note> : <Note tone="green">We'll tell you on this phone when it's opened.</Note>}
        <Btn title="Done" kind="ghost" onPress={onHome} />
      </ScrollView>
    </SafeAreaView>
  )
}
