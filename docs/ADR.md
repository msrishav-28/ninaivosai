# Architecture decision records

Short decision records documenting key architectural evaluations for **Ninaivosai**.

## ADR-001: Keep stateless Next.js proxy and browser-only archive storage

- **Date:** 2026-12-06
- **Status:** Accepted
- **Context:** The client requires a \$0/month free-tier budget while handling sensitive family voice recordings, transcripts, and time-locked letters.
- **Decision:** Keep the existing architecture—Next.js App Router Node.js API routes as a stateless proxy with zero server database, combined with browser `IndexedDB` (`ninaivosai-drafts`), Web Crypto (`PBKDF2-SHA256` 210k + `AES-256-GCM`), and `tlock-js` (`drand` mainnet).
- **Consequences:**
  - *Pros:* \$0 database/object-store hosting cost, zero server-side breach surface for stored family archives, and no server storage cleanup liability.
  - *Cons:* Working drafts are unencrypted at rest in browser storage, clearing browser site data deletes unsaved drafts, and first-time capsule decryption requires internet access to `api.drand.sh`.
- **Alternatives rejected:** Adding PostgreSQL/S3 + user accounts (would exceed \$0 budget complexity, introduce auth/tenancy breach surface, and require breaking frontend changes).

## ADR-002: Retain OpenAI-compatible reasoning adapter with server-side audio stripping

- **Date:** 2026-12-06
- **Status:** Accepted
- **Context:** `gemini-3.8-flash` on Google AI Studio Free Tier is \$0, but Google's terms state Free Tier inputs/outputs are used to improve products. Additionally, reasoning routes must ensure raw audio (`audioWavBase64`) is never forwarded to the text model.
- **Decision:** Strip `audioWavBase64`, `id`, and `memberId` server-side in `sanitizeSessionForReasoning()` before calling the LLM, keep the OpenAI-compatible `REASONING_BASE_URL` / `REASONING_MODEL` adapter, disclose Free Tier terms honestly in `docs/PRIVACY.md` for \$0 testing, and swap credentials to a Paid Tier or non-training provider before broad public family use.
- **Consequences:** Raw voice recordings never leave the browser/Gnani boundary to the text model, and migrating off Gemini Free Tier later requires only changing environment variables.

## ADR-003: Atomic Upstash Redis Lua admission over REST

- **Date:** 2026-12-06
- **Status:** Accepted
- **Context:** Anonymous public routes on serverless Vercel functions cannot rely on in-memory rate limiters across instances.
- **Decision:** Keep atomic Lua `EVAL` counters (`60/IP/hr` HMAC-hashed + `500/day` global) on Upstash Redis Free (500k commands/month, ~3% used at 500/day), failing closed with `503` if Redis or IP verification is unavailable, and supporting `x-vercel-forwarded-for` plus multi-hop `x-forwarded-for` parsing.
- **Consequences:** Prevents silent quota bypass or connection-pool exhaustion in serverless deployments.
