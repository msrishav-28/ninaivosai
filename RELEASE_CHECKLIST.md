# Testing and release checklist

Updated 6 December 2026. Automated local checks, backend security hardening, and dependency security upgrades are complete and verified. Live external provider acceptance and production secret configuration on Vercel remain pending operator credentials.

## Automated verification (verified 2026-12-06)

| Check | Current result |
| ----- | -------------- |
| Locked dependency install | Passed (`pnpm install`, `254` packages, Node.js `v22.19.0`, pnpm `11.3.0`) |
| `pnpm test --coverage` | **23 test files passed, 133 tests passed** (`100%` across all 7 routes in `app/api/`, `94.86%` stmts in `lib/server/`) |
| `pnpm typecheck` | Passed (`tsc --noEmit`, 0 errors) |
| `pnpm build` | Passed (`Next.js 16.5.0` Turbopack across all 10 routes + `_not-found`, VAD assets copied) |
| `pnpm audit --json` | **0 vulnerabilities** (`0` critical, `0` high, `0` moderate, `0` low) |
| Security headers | Configured in `next.config.mjs` (`CSP`, `X-Frame-Options: DENY`, `Permissions-Policy`, `HSTS`, `nosniff`, `Referrer-Policy`) |
| Hosted Vercel smoke test (`https://ninaivosai.vercel.app`) | Passed (`dpl_9h5nopKjzKocvTwe9Yb3Yx4EEHUA` `READY`: `/api/health` 200, `/`, `/vault`, `/vault/interview`, `/demo` 200, security headers, `/vad/silero_vad_v5.onnx` 200 `2327524` bytes, cross-origin `403`, bad input `400`, oversized JSON `413`, fail-closed `503 CONFIG_MISSING` without keys) |

## Live acceptance: pending operator credentials

Configure secrets privately in Vercel (never commit `.env.local` or paste keys into chat), then verify on a protected HTTPS deployment:

- [ ] **Health & assets:** `GET /api/health` returns `gnaniConfigured: true`, `geminiConfigured: true`, `publicLimitsConfigured: true`, and `X-Request-Id`; `/vad/silero_vad_v5.onnx` and `/vad/vad.worklet.bundle.min.js` return `200`.
- [ ] **Voice calibration:** Add a storyteller, grant consent, record 3 clips (5–28s combined), confirm `[1 x 768]` embedding returns and survives page refresh.
- [ ] **Interview & telemetry:** Record a Hindi answer, verify Devanagari transcript, confirm `hesitant_vulnerable` triggers after >2s pause and 4s silence / 28s cap work, and confirm **Retry saved answer** recovers from a simulated outage.
- [ ] **Compile, translate & clone:** Complete 5 turns, compile a 150–250 word letter, test recipient-language translation, and synthesize + play cloned narration.
- [ ] **Timelock & crypto:** Seal with a 12+ character passphrase and near-future unlock date, download `.ninaivosai`, verify early unlock fails, open after beacon round publishes, and confirm wrong passphrase / tampered file fails safely.
- [ ] **Production quotas & fail-closed behavior:** Confirm malformed inputs return `400`/`413` without consuming Upstash quota, verify `429` + `Retry-After` when allowance is reached, and verify `503` when Redis is unreachable.
- [ ] **Vercel settings parity:** Align Vercel Project Node.js setting (`26.x` -> `24.x` LTS), enable `ENABLE_EXPERIMENTAL_COREPACK=1`, verify `msrishav-28/ninaivosai` branch `main` is linked, and confirm Deployment Protection + provider billing caps before public traffic.

## Boundaries to carry into release

- Ten supported languages (`en-IN`, `hi-IN`, `ta-IN`, `kn-IN`, `te-IN`, `ml-IN`, `mr-IN`, `bn-IN`, `gu-IN`, `pa-IN`), seven interview modes, five turns before compilation.
- Working drafts and embeddings are unencrypted at rest in browser storage; exported `.ninaivosai` files are encrypted (`PBKDF2-SHA256` 210k + `AES-256-GCM` + `drand` mainnet).
- Raw voice audio is stripped server-side before reasoning calls. If configured with Gemini Free Tier, Google's terms permit product-improvement use of submitted interview text ([docs/PRIVACY.md](docs/PRIVACY.md)).
- Legacy demo helpers (`lib/local-crypto.ts`, `lib/voice-synth.ts`, `/demo`) remain isolated from `/vault`.
