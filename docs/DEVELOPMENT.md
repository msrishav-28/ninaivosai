# Developer guide

Read [ARCHITECTURE.md](../ARCHITECTURE.md) and [docs/API.md](API.md) before modifying code.

## Toolchain and setup

| Tool | Repository setting | Local notes |
| ---- | ------------------ | ----------- |
| Node.js | `24.x` (`.node-version`, `package.json`, CI) | Node.js `22.19.0` LTS also passes all tests/builds |
| Package manager | `pnpm` (`12.5.1` target; `11.3.0` local) | Corepack enabled on Vercel |
| Framework | Next.js `16.5.0` (App Router, Turbopack) | React `19`, Tailwind CSS `4` |
| Language & validation | TypeScript `5.7.3` (strict), Zod `^4.6.7` | — |
| Tests & formatting | Vitest `^5.1.0`, Prettier `^3.9.10` | No dedicated lint script; use `tsc --noEmit` |

Install locked dependencies and start local development:

```sh
pnpm install --frozen-lockfile
cp .env.example .env.local
pnpm dev
```

| Command | Purpose |
| ------- | ------- |
| `pnpm dev` | Copies VAD/ONNX assets into `public/vad` and starts `next dev` |
| `pnpm test` | Runs Vitest across all `23` test files (`133` tests) |
| `pnpm test --coverage` | Generates v8 statement/branch/function/line coverage |
| `pnpm typecheck` | Runs `tsc --noEmit` across the project |
| `pnpm build` | Copies VAD assets, runs TypeScript check, builds production bundle |
| `pnpm audit` | Checks `pnpm-lock.yaml` against known npm security advisories |

## Module boundaries

| Location | Ownership |
| -------- | --------- |
| `app/api/**` | Seven Node.js API route handlers + route tests in `__tests__` |
| `lib/server/` | Request validation, origin checks, `X-Request-Id` logging, Upstash quotas, WAV streaming |
| `lib/product-contracts.ts` | Single source of truth for Zod schemas and TypeScript boundary types |
| `lib/gnani/` | Gnani `429` retry helper (`client.ts`) and 10-language TTS text normalizer (`text-normalizer.ts`) |
| `lib/audio/` | Silero VAD lifecycle, 16 kHz PCM analysis, WAV encoder |
| `lib/crypto/heirloom-vault.ts` | Production PBKDF2 + AES-256-GCM + `tlock-js` capsule seal/open |
| `lib/storage/local-draft-store.ts` | IndexedDB store + Zod validation + focus/write subscription events |
| `hooks/useHeirloomStudio.ts` | Studio recording, API sequence, retry, compilation, synthesis, sealing |
| `components/vault/` | Real vault UI components (`real-voice-lab.tsx`, `interview-room.tsx`, `capsule-release-panel.tsx`) |
| `components/demo/` & `lib/local-crypto.ts` | Isolated demo shell and legacy preview helpers (protected; never used for real capsules) |

## Browser persistence map

- `localStorage`:
  - `ninaivosai-real-members-v1`: real storyteller profiles
  - `ninaivosai-theme`: Sunlit / Candlelit preference
  - `ninaivosai-gnani-vault-v1`: legacy `/demo` state only
- `IndexedDB` (`ninaivosai-drafts`, store `drafts`):
  - `session:<memberId>:<mode>` — current interview turns & question
  - `calibration:<memberId>` — atomic 3-clip calibration sequence
  - `embedding:<memberId>` — validated `[1, 768]` speaker embedding
  - `audio:<memberId>:calibration:<index>` — individual calibration WAVs
  - `audio:<sessionId>:pending:<turnCount>` — pending answer WAV saved before STT/reasoning calls
  - `latest-bundle` — latest compiled memory bundle
  - `audio:latest-sealed` — latest sealed JSON blob

## Testing rules and CI gates

- Keep tests next to implementation inside `__tests__` directories.
- No skipped, `todo`, vacuous, or mock-the-SUT tests; never add `ignoreBuildErrors: true`.
- Every bug fix or schema change must include a regression test covering the failure mode and edge cases.
- GitHub Actions workflow [`.github/workflows/verify.yml`](../.github/workflows/verify.yml) runs `pnpm install --frozen-lockfile`, `pnpm test`, `pnpm typecheck`, and `pnpm build` on pushes to `main` and pull requests.
