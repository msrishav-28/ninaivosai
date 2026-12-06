# Operations runbook

Quick-reference guide for diagnosing and resolving the three most likely 3am production failures on **Ninaivosai**.

## First triage step (every incident)

1. Check `GET /api/health` on the deployed domain (returns `gnaniConfigured`, `geminiConfigured`, `publicLimitsConfigured`, and `X-Request-Id`).
2. Capture the `X-Request-Id` response header from the failing browser/API call.
3. Search Vercel Function Logs for that `requestId`. All server failures emit structured JSON (`timestamp`, `level`, `event`, `requestId`, `method`, `path`, `status`, `code`, `durationMs`, optional `upstreamStatus`) without secrets or family content.

```mermaid
flowchart LR
  Alert["User Error / Alert + X-Request-Id"] --> Health["GET /api/health"]
  Health -- "Any flag false" --> FixEnv["503 CONFIG_MISSING -> Restore Vercel Env Vars & Redeploy"]
  Health -- "All flags true" --> Logs["Filter Vercel Logs by requestId"]
  Logs -- "429 RATE_LIMITED / GNANI_RATE_LIMIT" --> Quota["Check Upstash / Gnani / Gemini Quotas"]
  Logs -- "502 GNANI_UPSTREAM_ERROR / GEMINI_UPSTREAM_ERROR" --> Upstream["Check Gnani & Gemini Status / Key Credits"]
  Logs -- "500 INTERNAL_ERROR" --> Rollback["Inspect errorName & Trigger Vercel Instant Rollback"]
```

## Incident 1: Paid routes return `503 CONFIG_MISSING`

- **Likely causes:** Missing Vercel environment variable, malformed `GNANI_API_BASE_URL` / `REASONING_BASE_URL` / `UPSTASH_REDIS_REST_URL`, `QUOTA_HASH_SECRET` shorter than 32 chars, Upstash Redis Free quota exceeded or unreachable, or non-Vercel production run (`VERCEL !== '1'`).
- **Checks:**
  1. Call `GET /api/health` to verify which configuration flag is `false`.
  2. Confirm `UPSTASH_REDIS_REST_URL` starts with `https://` and ends with `.upstash.io`, and confirm Redis command count in the Upstash Console is below 500,000/month.
  3. Confirm `REASONING_BASE_URL` uses `https://` and `GNANI_API_BASE_URL` is `https://api.vachana.ai`.
- **Resolution:** Fix the environment variable in Vercel Project Settings and redeploy (required for env updates to take effect).

## Incident 2: Users see `429 RATE_LIMITED` or `429 GNANI_RATE_LIMIT`

- **Likely causes:** Global daily cap (`PUBLIC_REQUESTS_PER_DAY=500`) or per-IP hourly cap (`PUBLIC_REQUESTS_PER_IP_HOUR=60`) reached, shared office/campus NAT IP, or Gnani upstream `429` persisted past the one `1500 ms` retry.
- **Checks:**
  1. Inspect `Retry-After` response header (`RATE_LIMITED` returns seconds until UTC hour/day reset).
  2. Check Upstash Redis keys `ninaivosai:quota:day:<utcDay>` and Gnani dashboard concurrency/credits.
- **Resolution:** Reassure users that their pending voice recording remains saved locally in IndexedDB (**Retry saved answer** works once limits reset). Adjust `PUBLIC_REQUESTS_PER_IP_HOUR` / `PUBLIC_REQUESTS_PER_DAY` only within your credit budget.

## Incident 3: `502 GNANI_UPSTREAM_ERROR` or `502 GEMINI_UPSTREAM_ERROR`

- **Likely causes:** Expired/out-of-credit `GNANI_API_KEY` or `REASONING_API_KEY`, unavailable `REASONING_MODEL`, Gemini Free Tier RPM/RPD limit hit, upstream timeout (`25s` Gnani / `30s` reasoning), or model returning wrong language / outside `150–250` words on `/api/interview/compile-chapter`.
- **Checks:**
  1. Match `requestId` in Vercel logs to check `upstreamStatus` (`401`/`402` = key or credits; `429` = rate limit; `5xx` = provider outage).
  2. Verify `REASONING_MODEL` (default `gemini-3.8-flash`) is enabled for your key.
- **Resolution:** Top up or rotate provider keys in Vercel Environment Variables and redeploy. If an upstream change broke the app right after a deploy, roll back immediately.

## Emergency rollback

1. Open Vercel Dashboard -> Project `ninaivosai` -> **Deployments**.
2. Locate the last verified `Ready` deployment and click **Instant Rollback** (or run `vercel rollback <deployment-url>`).
3. Verify `GET /api/health` and `/vault` after rollback. Note: rolling back a deployment does **not** undo environment variable edits.
