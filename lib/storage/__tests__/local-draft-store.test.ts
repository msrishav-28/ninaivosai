import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { InterviewSession } from '@/lib/product-contracts'
const persistence = vi.hoisted(() => ({
  values: new Map<IDBValidKey, unknown>(),
  fail: false,
}))
vi.mock('idb-keyval', () => ({
  createStore: vi.fn(),
  get: async (key: IDBValidKey) => persistence.values.get(key),
  set: async (key: IDBValidKey, value: unknown) => {
    if (persistence.fail) throw new Error('Storage full')
    persistence.values.set(key, value)
  },
  del: async (key: IDBValidKey) => {
    persistence.values.delete(key)
  },
}))
import { draftStore } from '../local-draft-store'
const session: InterviewSession = {
  id: 'speaker:childhood_roots',
  memberId: 'speaker',
  mode: 'childhood_roots',
  lang: 'en-IN',
  recipientName: 'Family',
  question: 'What would you like them to remember?',
  turns: [],
}
beforeEach(() => {
  persistence.values.clear()
  persistence.fail = false
})
afterEach(() => vi.restoreAllMocks())
test('successful persistence notifies mounted controls only after the session is readable', async () => {
  let restored: Promise<InterviewSession | undefined> | undefined
  const changed = vi.fn((key: string | null) => {
    expect(key).toBe(`session:${session.id}`)
    restored = draftStore.getSession(session.id)
  })
  const unsubscribe = draftStore.subscribe(changed)
  try {
    await draftStore.saveSession(session.id, session)
    expect(changed).toHaveBeenCalledTimes(1)
    expect(await restored).toEqual(session)
    expect(await draftStore.getSession(session.id)).toEqual(session)
  } finally {
    unsubscribe()
  }
})
test('a failed save leaves the previous session readable and never broadcasts success', async () => {
  await draftStore.saveSession(session.id, session)
  persistence.fail = true
  const changed = vi.fn(),
    unsubscribe = draftStore.subscribe(changed)
  try {
    await expect(
      draftStore.saveSession('another:life_wisdom', {
        ...session,
        id: 'another:life_wisdom',
        memberId: 'another',
        mode: 'life_wisdom',
      }),
    ).rejects.toThrow('Storage full')
    expect(changed).not.toHaveBeenCalled()
    expect(await draftStore.getSession(session.id)).toEqual(session)
  } finally {
    unsubscribe()
  }
})
test('focus refreshes subscribers and disposed views do not receive later changes', async () => {
  const changed = vi.fn(),
    unsubscribe = draftStore.subscribe(changed)
  window.dispatchEvent(new Event('focus'))
  expect(changed).toHaveBeenCalledWith(null)
  unsubscribe()
  await draftStore.saveSession(session.id, session)
  expect(changed).toHaveBeenCalledTimes(1)
})
