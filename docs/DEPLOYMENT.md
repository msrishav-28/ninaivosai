# Deployment guide

This guide covers deploying **Ninaivosai** on **Vercel Hobby (\$0/month)** with **Upstash Redis Free (\$0/month)**, **Gnani AI**, and an OpenAI-compatible reasoning provider (default: **Google Gemini 3.8 Flash**).

Source repository: `msrishav-28/ninaivosai` (branch `main`). Target Vercel project: `ninaivosai` (`https://ninaivosai.vercel.app`).

## Request admission flow (production)

```mermaid
flowchart TD
  Req["Incoming POST /api/*"] --> Origin{"Origin present and != URL origin?"}
  Origin -- Yes --> E403["403 INVALID_INPUT"]
  Origin -- No --> Validate["Validate payload bytes, consent, and Zod schema"]
  Validate -- Invalid --> E400["400 / 413 INVALID_INPUT (0 quota consumed)"]
  Validate -- Valid --> Env{"Provider key & URL valid?"}
  Env -- Missing/Invalid --> E503Config["503 CONFIG_MISSING"]
  Env -- OK --> ProdCheck{"NODE_ENV=production & VERCEL=1 & Upstash configured?"}
  ProdCheck -- No in prod --> E503FailClosed["503 CONFIG_MISSING (fail closed)"]
  ProdCheck -- Yes --> IP{"Valid IP from x-vercel-forwarded-for or x-forwarded-for?"}
  IP -- Invalid --> E503Ip["503 CONFIG_MISSING"]
  IP -- Valid --> Redis["Upstash Redis Lua EVAL (HMAC-IP/hr <= 60, Global/day <= 500)"]
  Redis -- Redis down/invalid --> E503Redis["503 CONFIG_MISSING"]
  Redis -- Limit reached --> E429["429 RATE_LIMITED + Retry-After"]
  Redis -- Admitted --> Upstream["Call Gnani (25s) or Reasoning (30s, audio stripped)"]
```

## Vercel project settings

| Setting | Value |
| ------- | ----- |
| Production branch | `main` |
| Root directory | `./` |
| Framework preset | `Next.js` |
| Node.js version | `24.x` (note: Vercel project currently uses `26.x`; align to `24.x` LTS) |
| Build command | `pnpm build` (from `vercel.json`) |
| Output directory | Default `.next` (do **not** use static export; API routes require Node.js functions) |

Add `ENABLE_EXPERIMENTAL_COREPACK=1` in Vercel Environment Variables so Vercel uses the pinned `pnpm` version cleanly.

## Required environment variables

Configure private secrets in Vercel Project Settings (Production & Preview separately). Never prefix secrets with `NEXT_PUBLIC_`, and never commit `.env.local`.

| Variable | Scope | Value / purpose |
| -------- | ----- | --------------- |
| `GNANI_API_KEY` | Private secret | Gnani Speech API key (`X-API-Key-ID`) |
| `GNANI_API_BASE_URL` | Server config | `https://api.vachana.ai` (enforced origin) |
| `REASONING_API_KEY` | Private secret | Gemini / OpenAI-compatible Bearer token |
| `REASONING_BASE_URL` | Server config | `https://generativelanguage.googleapis.com/v1beta/openai/` |
| `REASONING_MODEL` | Server config | `gemini-3.8-flash` (verify model access on account) |
| `UPSTASH_REDIS_REST_URL` | Private config | HTTPS REST endpoint ending in `.upstash.io` |
| `UPSTASH_REDIS_REST_TOKEN` | Private secret | Write-capable Upstash REST token |
| `QUOTA_HASH_SECRET` | Private secret | Random string `>= 32` characters for HMAC-SHA256 IP hashing |
| `PUBLIC_REQUESTS_PER_IP_HOUR` | Server config | `60` default (`1`–`100000`) |
| `PUBLIC_REQUESTS_PER_DAY` | Server config | `500` default (`1`–`100000`; protects free-tier / prepaid credits) |
| `NEXT_PUBLIC_DRAND_CHAIN_HASH` | Informational | Matches pinned `drand` mainnet chain (`lib/crypto/heirloom-vault.ts`) |
| `NEXT_PUBLIC_DRAND_GENESIS_TIME` | Informational | `1692803367` |
| `NEXT_PUBLIC_DRAND_PERIOD_SECONDS` | Informational | `3` |

## Free-tier guardrails and limits

- **Vercel Hobby (\$0/mo):** 1,000,000 invocations/month, 4 active CPU-hours, 300s max function duration (routes configure `maxDuration = 60`). Intended for personal/non-commercial use; upgrade to Pro before commercial launch.
- **Upstash Redis Free (\$0/mo):** 500,000 commands/month. At `PUBLIC_REQUESTS_PER_DAY=500`, admission uses ~15,000 commands/month (3% of free quota).
- **Gemini Free Tier (`gemini-3.8-flash`):** \$0, subject to RPM/RPD caps; note Google's Free Tier terms permit product-improvement data use ([PRIVACY.md](PRIVACY.md)).
- **Gnani AI:** Uses prepaid/account credits; keep `PUBLIC_REQUESTS_PER_DAY` conservative (e.g., `100`–`500`) and configure provider spending caps.

## Security headers (`next.config.mjs`)

Every route serves:
- `Strict-Transport-Security: max-age=63072000`
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(), geolocation=(), microphone=(self)`
- `Content-Security-Policy` allowing `'self'`, local fonts, VAD WASM/AudioWorklet (`'wasm-unsafe-eval'`, `blob:`), `https://api.drand.sh`, `https://drand.cloudflare.com`, and Vercel Analytics.

## Post-deployment smoke checks and rollback

1. Verify `GET /api/health` returns HTTP `200` with `gnaniConfigured: true`, `geminiConfigured: true`, `publicLimitsConfigured: true`, and an `X-Request-Id` header.
2. Verify `/vad/silero_vad_v5.onnx` and `/vad/vad.worklet.bundle.min.js` load with HTTP `200`.
3. Confirm unauthenticated malformed requests return `400`/`413` without consuming quota, and complete the live acceptance flow in [RELEASE_CHECKLIST.md](../RELEASE_CHECKLIST.md).
4. **Rollback:** Use Vercel Dashboard -> Deployments -> **Instant Rollback** (or `vercel rollback <deployment-url>`) to restore the prior verified deployment. Remember that rollbacks do not revert changed environment variables.
