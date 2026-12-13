import React, { useState } from 'react'
import { Text, View } from 'react-native'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { Btn, Card, Small, s } from './ui'
import { C } from './config'
import { plainError } from './wallet'

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`

/** Connect through Mobile Wallet Adapter, plus a free "Sign in to Dash" signature (no funds needed). */
export function WalletCard() {
  const { account, connect, disconnect, signMessage } = useMobileWallet()
  const [busy, setBusy] = useState<'' | 'connect' | 'sign'>('')
  const [signed, setSigned] = useState('')
  const [err, setErr] = useState('')
  const addr = account?.publicKey.toBase58() ?? ''

  return (
    <Card>
      {account ? (
        <>
          <Text style={s.h2}>Wallet {short(addr)}</Text>
          <Small>Your wallet app holds the keys. On a Seeker, that is Seed Vault. Dash only asks it to sign.</Small>
          {signed ? <Text style={{ color: C.green, fontWeight: '700' }}>Signed in ✓ {signed}</Text> : null}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Btn
                title="Sign in to Dash (free)"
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
          <Text style={s.h2}>Connect your wallet</Text>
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
      {err ? <Text style={{ color: C.red }}>{err}</Text> : null}
    </Card>
  )
}
