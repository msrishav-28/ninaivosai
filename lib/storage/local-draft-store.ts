import { createStore, get, set, del } from 'idb-keyval'
import type {
  InterviewSession,
  GnaniSpeakerEmbedding,
  HeirloomCapsuleBundle,
} from '@/lib/product-contracts'
import {
  InterviewSessionSchema,
  GnaniSpeakerEmbeddingSchema,
  HeirloomCapsuleBundleSchema,
} from '@/lib/product-contracts'
let store: ReturnType<typeof createStore> | undefined
/** Local working drafts use the IndexedDB database named 'ninaivosai-drafts'. */
const db = () =>
  store ?? (store = createStore('ninaivosai-drafts', 'drafts'))
const changeEvent = 'ninaivosai:drafts-changed'
async function saved(key: string, write: Promise<void>) {
  await write
  if (typeof window !== 'undefined')
    window.dispatchEvent(new CustomEvent(changeEvent, { detail: key }))
}
export const draftStore = {
  saveSession: (id: string, session: InterviewSession) =>
    saved(`session:${id}`, set(`session:${id}`, session, db())),
  getSession: async (id: string) => {
    const value = await get<unknown>(`session:${id}`, db())
    return value === undefined ? undefined : InterviewSessionSchema.parse(value)
  },
  clearSession: (id: string) =>
    saved(`session:${id}`, del(`session:${id}`, db())),
  saveEmbedding: (id: string, embedding: GnaniSpeakerEmbedding) =>
    saved(`embedding:${id}`, set(`embedding:${id}`, embedding, db())),
  getEmbedding: async (id: string) => {
    const value = await get<unknown>(`embedding:${id}`, db())
    return value === undefined
      ? undefined
      : GnaniSpeakerEmbeddingSchema.parse(value)
  },
  saveBundle: (bundle: HeirloomCapsuleBundle) =>
    saved('latest-bundle', set('latest-bundle', bundle, db())),
  getBundle: async () => {
    const value = await get<unknown>('latest-bundle', db())
    return value === undefined
      ? undefined
      : HeirloomCapsuleBundleSchema.parse(value)
  },
  saveAudio: (id: string, audio: Blob) =>
    saved(`audio:${id}`, set(`audio:${id}`, audio, db())),
  getAudio: (id: string) => get<Blob>(`audio:${id}`, db()),
  saveCalibration: (id: string, clips: Blob[]) =>
    saved(`calibration:${id}`, set(`calibration:${id}`, clips, db())),
  getCalibration: async (id: string) => {
    const value = await get<unknown>(`calibration:${id}`, db())
    if (value === undefined) return undefined
    if (
      !Array.isArray(value) ||
      value.length > 3 ||
      value.some((clip) => !(clip instanceof Blob))
    )
      throw new Error('Invalid saved calibration')
    return value as Blob[]
  },
  subscribe: (listener: (key: string | null) => void) => {
    const changed = (event: Event) =>
      listener((event as CustomEvent<string>).detail)
    const focused = () => listener(null)
    window.addEventListener(changeEvent, changed)
    window.addEventListener('focus', focused)
    return () => {
      window.removeEventListener(changeEvent, changed)
      window.removeEventListener('focus', focused)
    }
  },
}
