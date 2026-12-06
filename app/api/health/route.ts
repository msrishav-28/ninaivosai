import { noStore } from '@/lib/server/api'
import { publicLimitsConfigured } from '@/lib/server/public-limits'
export function GET(req?: Request) {
  const requestId =
    req?.headers.get('x-request-id')?.trim().slice(0, 64) ||
    crypto.randomUUID()
  return Response.json(
    {
      ok: true,
      gnaniConfigured: !!process.env.GNANI_API_KEY,
      geminiConfigured: !!process.env.REASONING_API_KEY,
      publicLimitsConfigured: publicLimitsConfigured(),
      timestamp: new Date().toISOString(),
    },
    { headers: { ...noStore, 'X-Request-Id': requestId } },
  )
}
