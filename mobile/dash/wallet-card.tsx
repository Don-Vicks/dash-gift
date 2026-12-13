import React, { useEffect, useState } from 'react'
import { Text, View } from 'react-native'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { Btn, Card, H2, Small } from './ui'
import { C, F } from './config'
import { plainError, seekerGenesisMint } from './wallet'

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`

/** Connect through Mobile Wallet Adapter, plus a free "Sign in to Dash" signature (no funds needed). */
export function WalletCard() {
  const { account, connect, disconnect, signMessage } = useMobileWallet()
  const [busy, setBusy] = useState<'' | 'connect' | 'sign'>('')
  const [signed, setSigned] = useState('')
  const [err, setErr] = useState('')
  const addr = account?.publicKey.toBase58() ?? ''
  // Seeker Genesis Token: checked on chain (Token-2022 group membership), shown as a badge. It gates nothing.
  const [sgt, setSgt] = useState<'' | 'checking' | 'none' | string>('')
  useEffect(() => {
    if (!account) { setSgt(''); return }
    let live = true
    setSgt('checking')
    const pk = account.publicKey
    ;(async () => {
      // The public RPC rate-limits now and then: try a few times before giving up quietly.
      for (let i = 0; i < 4 && live; i++) {
        try {
          const m = await seekerGenesisMint(pk)
          if (live) setSgt(m ?? 'none')
          return
        } catch (e) {
          console.warn('Seeker Genesis Token check failed', e instanceof Error ? e.message : String(e))
          await new Promise((r) => setTimeout(r, 2500 * (i + 1)))
        }
      }
      if (live) setSgt('')
    })()
    return () => { live = false }
  }, [account])

  return (
    <Card>
      {account ? (
        <>
          <H2>Wallet {short(addr)}</H2>
          <Small>Your wallet app holds the keys. On a Seeker, that is Seed Vault. Dash only asks it to sign.</Small>
          {sgt && sgt !== 'checking' && sgt !== 'none' ? (
            <View style={{ alignSelf: 'flex-start', backgroundColor: C.goldSoft, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 5 }}>
              <Text style={{ fontFamily: F.semi, fontSize: 13, color: C.goldInk }}>Seeker Genesis Token ✓ in this wallet</Text>
            </View>
          ) : sgt === 'checking' ? (
            <Small>Checking for a Seeker Genesis Token…</Small>
          ) : sgt === 'none' ? (
            <Small>No Seeker Genesis Token in this wallet. On a Seeker, Dash shows it here.</Small>
          ) : null}
          {signed ? <Text style={{ color: C.green, fontFamily: F.semi }}>Signed in ✓ {signed}</Text> : null}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Btn
                title="Sign in (free)"
                kind="outline"
                busy={busy === 'sign'}
                onPress={async () => {
                  setErr('')
                  setBusy('sign')
                  try {
                    const msg = `Sign in to Dash\n\nWallet: ${addr}\nTime: ${new Date().toISOString()}\n\nThis signature costs nothing and moves no money.`
                    const sig = await signMessage(new TextEncoder().encode(msg))
                    setSigned(`at ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`)
                  } catch (e) {
                    setErr(plainError(e))
                  } finally {
                    setBusy('')
                  }
                }}
              />
            </View>
            <View style={{ width: 130 }}>
              <Btn title="Log out" kind="ghost" onPress={() => { setSigned(''); disconnect() }} />
            </View>
          </View>
        </>
      ) : (
        <>
          <H2>Connect your wallet</H2>
          <Small>Dash uses Mobile Wallet Adapter. Your wallet app (Seed Vault on Seeker, Phantom, Solflare) approves every payment. No keys ever touch Dash.</Small>
          <Btn
            testID="connect"
            title="Connect wallet"
            busy={busy === 'connect'}
            onPress={async () => {
              setErr('')
              setBusy('connect')
              try {
                await connect()
              } catch (e) {
                setErr(plainError(e))
              } finally {
                setBusy('')
              }
            }}
          />
        </>
      )}
      {err ? <Text style={{ color: C.red, fontFamily: F.medium }}>{err}</Text> : null}
    </Card>
  )
}
