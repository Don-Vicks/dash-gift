import React, { useCallback, useEffect, useState } from 'react'
import { AppState, Linking, Pressable, RefreshControl, ScrollView, Share, Switch, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useFocusEffect, useRouter } from 'expo-router'
import { useQuery } from '@tanstack/react-query'
import { C, F } from '@/dash/config'
import { getQuotes, getRates, naira } from '@/dash/api'
import { listItems, type Item } from '@/dash/store'
import { listPeople, ordinal, previewReminder, setReminder, type Person } from '@/dash/people'
import { askNotifyPermission, checkAll } from '@/dash/watch'
import { giftShareText, sprayShareText } from '@/dash/keys'
import { Btn, Card, H2, P1, Pill, Small, Title, Wordmark, s } from '@/dash/ui'
import { WalletCard } from '@/dash/wallet-card'

const SHOWCASE = [
  { id: 'usdc', label: 'Dollars', unit: '' },
  { id: 'sol', label: 'Solana coin', unit: 'SOL' },
  { id: 'aaplx', label: 'Apple shares', unit: 'shares' },
  { id: 'gldx', label: 'Gold', unit: 'shares' },
]

export default function Home() {
  const router = useRouter()
  const [items, setItems] = useState<Item[]>([])
  const [people, setPeople] = useState<Person[]>([])
  const [refreshing, setRefreshing] = useState(false)
  const rates = useQuery({ queryKey: ['rates'], queryFn: getRates, refetchInterval: 60_000 })
  const quotes = useQuery({ queryKey: ['quotes'], queryFn: () => getQuotes(SHOWCASE.map((x) => x.id)), refetchInterval: 60_000 })

  const load = useCallback(async () => {
    setItems(await listItems())
    setPeople(await listPeople())
  }, [])
  const poll = useCallback(async () => {
    if (await checkAll()) await load()
  }, [load])

  useFocusEffect(
    useCallback(() => {
      load()
      poll()
      const t = setInterval(poll, 15_000)
      return () => clearInterval(t)
    }, [load, poll]),
  )
  useEffect(() => {
    askNotifyPermission()
    const sub = AppState.addEventListener('change', (st) => st === 'active' && poll())
    return () => sub.remove()
  }, [poll])

  const sendTo = (p?: Person) =>
    router.push(p ? { pathname: '/send', params: { to: p.name, ngn: String(p.lastNgn), message: p.lastMessage ?? '' } } : '/send')

  const twenty = 20_000
  return (
    <SafeAreaView style={s.screen} edges={['top']}>
      <ScrollView
        contentContainerStyle={s.body}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await poll(); await load(); setRefreshing(false) }} />}
      >
        <Wordmark />
        <Pill>For Mum, for Christmas, for owambe</Pill>
        <Title size={40}>Send money home as a link.</Title>
        <P1>
          Mum opens it on WhatsApp and picks how she gets it: naira straight to her bank, dollars, Apple shares or gold, priced live in naira by CoinGecko. No app, no wallet, no crypto words for her.
        </P1>

        <Btn testID="send" title="Send money home" onPress={() => sendTo()} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Btn testID="spray" title="Spray at a party" kind="outline" onPress={() => router.push('/spray')} style={{ flex: 1 }} />
          <Btn testID="scan" title="Catch a note" kind="outline" onPress={() => router.push('/scan')} style={{ flex: 1 }} />
        </View>

        <H2 style={{ marginTop: 8 }}>Your people</H2>
        {people.length === 0 ? (
          <Card>
            <Text style={{ fontFamily: F.semi, fontSize: 15, color: C.ink }}>Mum, Dad, your sister.</Text>
            <Small>After your first Dash they show up here, so next month is one tap. Turn on a monthly reminder and this phone nudges you on the day.</Small>
          </Card>
        ) : (
          people.map((p) => <PersonCard key={p.name} p={p} onSend={() => sendTo(p)} onChange={load} />)
        )}

        <WalletCard />

        <Card>
          <H2>What ₦20,000 gets Mum today</H2>
          {SHOWCASE.map((p) => {
            const q = quotes.data?.quotes.find((x) => x.pickId === p.id)
            const amt = q && q.priceNgn ? twenty / q.priceNgn : undefined
            const ch = q?.change7dPct
            return (
              <View key={p.id} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 }}>
                <Text style={s.p}>{p.label}</Text>
                <Text style={[s.p, { fontFamily: F.semi }]}>
                  {amt === undefined ? '…' : p.id === 'usdc' ? `$${amt.toFixed(2)}` : `${amt.toPrecision(3)} ${p.unit}`}
                  {ch !== undefined && Math.abs(ch) >= 0.05 ? (
                    <Text style={{ color: ch >= 0 ? C.green : C.down, fontFamily: F.medium }}>{`  ${ch >= 0 ? '▲' : '▼'} ${Math.abs(ch).toFixed(1)}%`}</Text>
                  ) : null}
                </Text>
              </View>
            )
          })}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 }}>
            <Text style={s.p}>Naira to her bank</Text>
            <Text style={[s.p, { fontFamily: F.semi }]}>{naira(twenty)}</Text>
          </View>
          <Pressable onPress={() => Linking.openURL('https://www.coingecko.com/en/api')}>
            <Small>
              {rates.data ? `₦${rates.data.referenceNgnPerUsd.toLocaleString('en-US', { maximumFractionDigits: 0 })} per $1 · 7-day change · ` : ''}
              <Text style={{ textDecorationLine: 'underline' }}>Data by CoinGecko API</Text>
            </Small>
          </Pressable>
        </Card>

        <H2 style={{ marginTop: 8 }}>Sent from this phone</H2>
        {items.length === 0 ? <Small>Nothing yet. When Mum opens your Dash, or a guest catches a Spray note, this phone tells you.</Small> : null}
        {items.map((it) => (
          <Card key={`${it.kind}:${it.id}`}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <Text style={[s.h2, { flex: 1, fontSize: 18 }]}>
                {it.kind === 'gift' ? `${naira(it.ngn)}${it.to ? ` to ${it.to}` : ''}` : `${naira(it.ngn)} Spray`}
                {it.demo ? <Text style={{ color: C.goldText, fontSize: 13, fontFamily: F.semi }}>  demo</Text> : null}
              </Text>
              <Text style={{ color: statusColor(it), fontFamily: F.bold }}>{statusText(it)}</Text>
            </View>
            {it.message ? <Small>“{it.message}”</Small> : null}
            <View style={{ flexDirection: 'row', gap: 16 }}>
              <Pressable
                onPress={() =>
                  Share.share({ message: it.kind === 'gift' ? giftShareText(it.link, it.ngn, it.message) : sprayShareText(it.link, it.host, it.ngn, it.shares, it.message) })
                }
              >
                <Text style={{ color: C.green, fontFamily: F.semi }}>Share again</Text>
              </Pressable>
              {it.kind === 'spray' ? (
                <Pressable onPress={() => Linking.openURL(it.tvLink)}>
                  <Text style={{ color: C.green, fontFamily: F.semi }}>Party screen</Text>
                </Pressable>
              ) : null}
            </View>
          </Card>
        ))}
      </ScrollView>
    </SafeAreaView>
  )
}

function PersonCard({ p, onSend, onChange }: { p: Person; onSend: () => void; onChange: () => void }) {
  const [busy, setBusy] = useState(false)
  const when = new Date(p.lastAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: C.greenSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontFamily: F.display, fontSize: 20, color: C.greenText }}>{p.name.slice(0, 1).toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: F.displayBold, fontSize: 18, color: C.ink }}>{p.name}</Text>
          <Small>
            Last: {naira(p.lastNgn)} on {when}
            {p.sends > 1 ? ` · ${p.sends} Dashes` : ''}
          </Small>
        </View>
        <Btn small title="Send again" onPress={onSend} testID={`again-${p.name}`} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: C.line, paddingTop: 10 }}>
        <View style={{ flex: 1, paddingRight: 10 }}>
          <Text style={{ fontFamily: F.semi, fontSize: 14, color: C.ink }}>Remind me monthly</Text>
          <Small>{p.remindDay ? `On the ${ordinal(p.remindDay)} at 9:00. Tap the reminder to send.` : `A nudge on this phone each month to send ${p.name} money.`}</Small>
        </View>
        <Switch
          testID={`remind-${p.name}`}
          value={!!p.remindDay}
          disabled={busy}
          trackColor={{ true: C.gold, false: '#D9D4C7' }}
          thumbColor={C.card}
          onValueChange={async (v) => {
            setBusy(true)
            try {
              const updated = await setReminder(p.name, v)
              if (v && updated) await previewReminder(updated)
              onChange()
            } finally {
              setBusy(false)
            }
          }}
        />
      </View>
    </Card>
  )
}

function statusText(it: Item) {
  if (it.status === 'failed') return 'Not sent'
  if (it.status === 'signing') return 'Signing…'
  if (it.kind === 'gift') return it.status === 'opened' ? 'Opened ✓' : 'Waiting'
  return `${it.caught ?? 0}/${it.shares} caught`
}
function statusColor(it: Item) {
  if (it.status === 'failed') return C.red
  if (it.kind === 'gift' && it.status === 'opened') return C.green
  return C.goldText
}
