import { AsyncLocalStorage } from 'node:async_hooks'
import { createHmac } from 'node:crypto'
import { isIP } from 'node:net'
import { z } from 'zod'

// Context is request-local, never an in-memory cross-instance quota.
export const paidRequest = new AsyncLocalStorage<{
  request: Request
  admitted: boolean
  requestId?: string
}>()

export class PublicLimitError extends Error {
  constructor(
    public status: 429 | 503,
    message: string,
    public retryAfter?: number,
  ) {
    super(message)
  }
}

function parseLimit(value: string | undefined, fallback: number): number | null {
  if (value === undefined || value === '') return fallback
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 100000) return null
  return parsed
}

function parseUpstashUrl(raw: string | undefined): URL | null {
  if (!raw) return null
  try {
    const url = new URL(raw)
    if (
      url.protocol !== 'https:' ||
      !url.hostname.endsWith('.upstash.io') ||
      url.username ||
      url.password
    )
      return null
    return url
  } catch {
    return null
  }
}

export function publicLimitsConfigured() {
  return (
    parseUpstashUrl(process.env.UPSTASH_REDIS_REST_URL) !== null &&
    !!process.env.UPSTASH_REDIS_REST_TOKEN &&
    (process.env.QUOTA_HASH_SECRET?.length ?? 0) >= 32 &&
    parseLimit(process.env.PUBLIC_REQUESTS_PER_IP_HOUR, 60) !== null &&
    parseLimit(process.env.PUBLIC_REQUESTS_PER_DAY, 500) !== null
  )
}

// Both counters change atomically, and denied requests do not consume global capacity.
export const admissionScript = `
local ip = tonumber(redis.call('GET', KEYS[1]) or '0')
local total = tonumber(redis.call('GET', KEYS[2]) or '0')
if ip >= tonumber(ARGV[1]) then return {0, tonumber(ARGV[3])} end
if total >= tonumber(ARGV[2]) then return {0, tonumber(ARGV[4])} end
if redis.call('INCR', KEYS[1]) == 1 then redis.call('EXPIRE', KEYS[1], ARGV[3]) end
if redis.call('INCR', KEYS[2]) == 1 then redis.call('EXPIRE', KEYS[2], ARGV[4]) end
return {1, 0}
`

function limit(value: string | undefined, fallback: number) {
  const parsed = parseLimit(value, fallback)
  if (parsed === null)
    throw new PublicLimitError(
      503,
      'Public usage limits are not configured correctly.',
    )
  return parsed
}

function extractClientIp(request: Request): string {
  const vercelIp = request.headers.get('x-vercel-forwarded-for')?.trim() ?? ''
  if (vercelIp && isIP(vercelIp)) return vercelIp
  const forwarded = request.headers.get('x-forwarded-for')
  if (!forwarded) return ''
  const hops = forwarded.split(',').map((part) => part.trim())
  if (!hops.length || hops.some((hop) => !isIP(hop))) return ''
  // Rightmost hop is appended by the trusted edge/proxy rather than caller-supplied left hops.
  return hops[hops.length - 1]
}

export async function admitPaidRequest() {
  if (process.env.NODE_ENV !== 'production') return
  const context = paidRequest.getStore()
  if (!context || process.env.VERCEL !== '1' || !publicLimitsConfigured())
    throw new PublicLimitError(
      503,
      'Public voice processing is unavailable until usage protection is configured.',
    )
  if (context.admitted) return
  const ip = extractClientIp(context.request)
  if (!ip)
    throw new PublicLimitError(503, 'Unable to verify the request connection.')
  const now = Math.floor(Date.now() / 1000)
  const hour = Math.floor(now / 3600),
    day = Math.floor(now / 86400)
  const hourly = limit(process.env.PUBLIC_REQUESTS_PER_IP_HOUR, 60)
  const daily = limit(process.env.PUBLIC_REQUESTS_PER_DAY, 500)
  const hash = createHmac('sha256', process.env.QUOTA_HASH_SECRET!)
    .update(ip)
    .digest('hex')
  const url = parseUpstashUrl(process.env.UPSTASH_REDIS_REST_URL)
  if (!url)
    throw new PublicLimitError(503, 'Public usage protection is unavailable.')
  try {
    const response = await fetch(url, {
      method: 'POST',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(4000),
      headers: {
        Authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([
        'EVAL',
        admissionScript,
        '2',
        `ninaivosai:quota:ip:${hour}:${hash}`,
        `ninaivosai:quota:day:${day}`,
        String(hourly),
        String(daily),
        String(3600 - (now % 3600)),
        String(86400 - (now % 86400)),
      ]),
    })
    if (!response.ok) {
      await response.body?.cancel()
      throw new Error('Quota unavailable')
    }
    const { result } = z
      .object({
        result: z.tuple([
          z.union([z.literal(0), z.literal(1)]),
          z.number().int().nonnegative(),
        ]),
      })
      .parse(await response.json())
    if (result[0] === 0)
      throw new PublicLimitError(
        429,
        'The shared voice allowance has been reached. Please try again later. Your saved recording remains on this device.',
        Math.max(1, result[1]),
      )
    context.admitted = true
  } catch (err) {
    if (err instanceof PublicLimitError) throw err
    throw new PublicLimitError(
      503,
      'Usage protection is temporarily unavailable. Please retry later.',
    )
  }
}
