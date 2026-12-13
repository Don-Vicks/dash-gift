import React, { useCallback, useEffect, useState } from 'react'
import { AppState, Linking, Pressable, RefreshControl, ScrollView, Share, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useFocusEffect, useRouter } from 'expo-router'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { useQuery } from '@tanstack/react-query'
import { C, SITE } from '@/dash/config'
import { getQuotes, getRates, naira } from '@/dash/api'
import { listItems, type Item } from '@/dash/store'
import { askNotifyPermission, checkAll } from '@/dash/watch'
import { giftShareText, sprayShareText } from '@/dash/keys'
import { Btn, Card, Small, Wordmark, s } from '@/dash/ui'
import { WalletCard } from '@/dash/wallet-card'

const SHOWCASE = [
  { id: 'usdc', label: 'Dollars', unit: '' },
  { id: 'sol', label: 'Solana coin', unit: 'SOL' },
  { id: 'aaplx', label: 'Apple shares', unit: 'shares' },
  { id: 'gldx', label: 'Gold', unit: 'shares' },
]

export default function Home() {
  const router = useRouter()
  const { account } = useMobileWallet()
  const [items, setItems] = useState<Item[]>([])
  const [refreshing, setRefreshing] = useState(false)
  const rates = useQuery({ queryKey: ['rates'], queryFn: getRates, refetchInterval: 60_000 })
  const quotes = useQuery({ queryKey: ['quotes'], queryFn: () => getQuotes(SHOWCASE.map((x) => x.id)), refetchInterval: 60_000 })

  const load = useCallback(async () => setItems(await listItems()), [])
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

  const twenty = 20_000
  return (
    <SafeAreaView style={s.screen} edges={['top']}>
      <ScrollView
        contentContainerStyle={s.body}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await poll(); await load(); setRefreshing(false) }} />}
      >
        <Wordmark />
        <Text style={s.h1}>Send naira as a link.{'\n'}They choose how to get paid.</Text>
        <Small>Your dollars on Solana become a WhatsApp gift. They open it in any browser, no app or wallet, and pick dollars, Apple shares, gold, or naira to their bank.</Small>

        <WalletCard />

        <Btn testID="send" title="Send a Dash" onPress={() => router.push('/send')} />
        <Btn testID="spray" title="Spray at a party" kind="spray" onPress={() => router.push('/spray')} />
        <Btn testID="scan" title="Catch a Spray with the camera" kind="outline" onPress={() => router.push('/scan')} />

        <Card>
          <Text style={s.h2}>What ₦20,000 gets today</Text>
          {SHOWCASE.map((p) => {
            const q = quotes.data?.quotes.find((x) => x.pickId === p.id)
            const amt = q && q.priceNgn ? twenty / q.priceNgn : undefined
            const ch = q?.change7dPct
            return (
              <View key={p.id} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 }}>
                <Text style={s.p}>{p.label}</Text>
                <Text style={[s.p, { fontWeight: '700' }]}>
                  {amt === undefined ? '…' : p.id === 'usdc' ? `$${amt.toFixed(2)}` : `${amt.toPrecision(3)} ${p.unit}`}
                  {ch !== undefined && Math.abs(ch) >= 0.05 ? <Text style={{ color: ch >= 0 ? C.green : C.red, fontWeight: '500' }}>{`  ${ch >= 0 ? '▲' : '▼'} ${Math.abs(ch).toFixed(1)}% 7d`}</Text> : null}
                </Text>
              </View>
            )
          })}
          <Pressable onPress={() => Linking.openURL('https://www.coingecko.com/en/api')}>
            <Small>
              {rates.data ? `₦${rates.data.referenceNgnPerUsd.toLocaleString('en-US', { maximumFractionDigits: 0 })} per $1 · ` : ''}Prices and naira rate: <Text style={{ textDecorationLine: 'underline' }}>Data by CoinGecko API</Text>
            </Small>
          </Pressable>
        </Card>

        <Text style={s.h2}>Sent from this phone</Text>
        {items.length === 0 ? <Small>Nothing yet. When someone opens your Dash or catches a Spray note, this phone tells you.</Small> : null}
        {items.map((it) => (
          <Card key={`${it.kind}:${it.id}`}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={s.h2}>
                {it.kind === 'gift' ? `${naira(it.ngn)} Dash` : `${naira(it.ngn)} Spray`}
                {it.demo ? <Text style={{ color: C.goldText, fontSize: 13 }}>  demo</Text> : null}
              </Text>
              <Text style={{ color: statusColor(it), fontWeight: '700' }}>{statusText(it)}</Text>
            </View>
            {it.message ? <Small>“{it.message}”</Small> : null}
            <View style={{ flexDirection: 'row', gap: 16 }}>
              <Pressable
                onPress={() =>
                  Share.share({ message: it.kind === 'gift' ? giftShareText(it.link, it.ngn, it.message) : sprayShareText(it.link, it.host, it.ngn, it.shares, it.message) })
                }
              >
                <Text style={{ color: C.green, fontWeight: '700' }}>Share again</Text>
              </Pressable>
              {it.kind === 'spray' ? (
                <Pressable onPress={() => Linking.openURL(it.tvLink)}>
                  <Text style={{ color: C.spray, fontWeight: '700' }}>Party screen</Text>
                </Pressable>
              ) : null}
            </View>
          </Card>
        ))}
        <Small>Dash on the web: {SITE.replace('https://', '')} · {account ? 'Wallet connected' : 'No wallet connected'}</Small>
      </ScrollView>
    </SafeAreaView>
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
