// "Your people": who you send money home to (Mum, Dad, your sister), kept on this phone only.
// Each send updates the person, so next month is one tap ("Send again"), and an optional monthly
// reminder on this phone nudges you on the same day each month. Nothing here moves money.
import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Notifications from 'expo-notifications'
import { naira } from './api'

export type Person = {
  name: string
  lastNgn: number
  lastMessage?: string
  lastAt: number
  sends: number
  remindDay?: number // 1..28, day of the month
  remindId?: string // scheduled notification id
}

const KEY = 'dash.people.v1'
const norm = (n: string) => n.trim().toLowerCase()

export async function listPeople(): Promise<Person[]> {
  try {
    const v = await AsyncStorage.getItem(KEY)
    const all = v ? (JSON.parse(v) as Person[]) : []
    return all.sort((a, b) => b.lastAt - a.lastAt)
  } catch {
    return []
  }
}

async function save(all: Person[]) {
  await AsyncStorage.setItem(KEY, JSON.stringify(all.slice(0, 30)))
}

/** Record a send to someone. Keeps their reminder. */
export async function recordSend(name: string, ngn: number, message?: string) {
  if (!name.trim()) return
  const all = await listPeople()
  const i = all.findIndex((p) => norm(p.name) === norm(name))
  const prev = i >= 0 ? all[i] : undefined
  const p: Person = { ...prev, name: name.trim(), lastNgn: ngn, lastMessage: message, lastAt: Date.now(), sends: (prev?.sends ?? 0) + 1 }
  if (i >= 0) all.splice(i, 1)
  all.unshift(p)
  await save(all)
}

/** Turn the monthly reminder for this person on (on today's day of the month, 9:00) or off. */
export async function setReminder(name: string, on: boolean): Promise<Person | undefined> {
  const all = await listPeople()
  const p = all.find((x) => norm(x.name) === norm(name))
  if (!p) return
  if (p.remindId) await Notifications.cancelScheduledNotificationAsync(p.remindId).catch(() => {})
  p.remindId = undefined
  p.remindDay = undefined
  if (on) {
    const day = Math.min(new Date().getDate(), 28)
    p.remindId = await Notifications.scheduleNotificationAsync({
      content: {
        title: `${p.name}'s money this month`,
        body: `Send ${p.name} ${naira(p.lastNgn)} again? One tap, and ${p.name} picks how to get it.`,
        data: { to: p.name, ngn: p.lastNgn, message: p.lastMessage ?? '' },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.MONTHLY, day, hour: 9, minute: 0 },
    })
    p.remindDay = day
  }
  await save(all)
  return p
}

/** Demo: show what the monthly reminder looks like, a few seconds from now. Labelled as a demo. */
export async function previewReminder(p: Person) {
  await Notifications.scheduleNotificationAsync({
    content: {
      title: `${p.name}'s money this month (demo)`,
      body: `Send ${p.name} ${naira(p.lastNgn)} again? One tap, and ${p.name} picks how to get it.`,
      data: { to: p.name, ngn: p.lastNgn, message: p.lastMessage ?? '' },
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 5 },
  })
}

export const ordinal = (d: number) => `${d}${d % 10 === 1 && d !== 11 ? 'st' : d % 10 === 2 && d !== 12 ? 'nd' : d % 10 === 3 && d !== 13 ? 'rd' : 'th'}`
