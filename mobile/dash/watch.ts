// "Mum opened your Dash": while the app is open (and each time it comes back to the front) we ask the Dash server
// whether each sent gift has been claimed, and whether anyone caught a Spray note. A change fires a phone
// notification. Nothing here can move money: it only reads public state by pubkey.
import * as Notifications from 'expo-notifications'
import { getGift, getSpray, naira } from './api'
import { listItems, patchItem } from './store'

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
})

export async function askNotifyPermission(): Promise<boolean> {
  const cur = await Notifications.getPermissionsAsync()
  if (cur.granted) return true
  const r = await Notifications.requestPermissionsAsync()
  return r.granted
}

export async function notify(title: string, body: string) {
  await Notifications.scheduleNotificationAsync({ content: { title, body }, trigger: null })
}

/** One pass over everything this phone sent. Returns true when something changed. */
export async function checkAll(): Promise<boolean> {
  let changed = false
  for (const it of await listItems()) {
    if (it.demo || it.status === 'failed' || it.status === 'signing') continue
    try {
      if (it.kind === 'gift' && it.status === 'sent') {
        const g = await getGift(it.id)
        if (g.claimed || g.history === 'opened') {
          await patchItem('gift', it.id, { status: 'opened' })
          await notify('Your Dash was opened 🎉', `The ${naira(it.ngn)} you sent${it.message ? ` (“${it.message}”)` : ''} has landed. They chose how to get it.`)
          changed = true
        }
      } else if (it.kind === 'spray') {
        const sp = await getSpray(it.id, it.shares)
        const caught = sp.shares.filter((x) => x.status === 'caught')
        if (caught.length > (it.caught ?? 0)) {
          const last = caught[caught.length - 1]
          const rate = sp.ngnPerUsd ?? 0
          const amt = rate ? ` ${naira((Number(last.usdcRaw) / 1e6) * rate)}` : ' a note'
          await patchItem('spray', it.id, { caught: caught.length })
          await notify(`${last.name || 'A guest'} caught${amt}!`, `${caught.length} of ${it.shares} notes caught at your Spray.`)
          changed = true
        }
      }
    } catch {
      // offline or rate-limited: try again next pass
    }
  }
  return changed
}

/** Demo only: show what the real alert looks like, a few seconds after a demo link is made. Labelled as a demo. */
export function demoAlert(title: string, body: string, delayMs = 8000) {
  setTimeout(() => {
    notify(`${title} (demo)`, `${body} In a real Dash this arrives when they open it.`).catch(() => {})
  }, delayMs)
}
