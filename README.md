# Ninaivosai

[![Next.js 16.5.0](https://img.shields.io/badge/Next.js-16.5.0-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![React 19](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript 5.7.3](https://img.shields.io/badge/TypeScript-5.7.3-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS 4](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Zod 4.6.7](https://img.shields.io/badge/Zod-4.6.7-3E67B1)](https://zod.dev/)
[![Vitest 5.1.0](https://img.shields.io/badge/Vitest-5.1.0-6E9F18?logo=vitest&logoColor=white)](https://vitest.dev/)
[![Node.js 24](https://img.shields.io/badge/Node.js-24-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![pnpm 12.5.1](https://img.shields.io/badge/pnpm-12.5.1-F69220?logo=pnpm&logoColor=white)](https://pnpm.io/)

Preserve family voices through consent-based recording, acoustic-aware interviews, multilingual narration, and browser-encrypted time capsules.

Ninaivosai combines a local-first browser vault with Gnani speech services, an OpenAI-compatible reasoning provider, atomic Upstash Redis admission limits, and client-side AES-256-GCM plus `drand` timelock encryption. Family profiles, recordings, transcripts, and working drafts stay in the user's browser; the stateless Next.js backend proxies speech and interview requests without persisting archive contents to a database.

## System overview

```mermaid
flowchart LR
  User["Storyteller / Recipient Browser"]
  Vault["Local Storage + IndexedDB + Web Crypto + drand tlock-js"]
  API["Next.js Node.js API Routes (/api/*)"]
  Redis["Upstash Redis (HMAC-IP + Daily Quotas)"]
  Gnani["Gnani Speech API (STT, Embeddings, TTS, Clone)"]
  LLM["Reasoning API (Gemini / OpenAI-compatible)"]
  Drand["Public drand Mainnet Beacon"]

  User <--> Vault
  User -- "Same-origin HTTPS + X-Request-Id" --> API
  API -- "Production atomic Lua EVAL" --> Redis
  API -- "Consented audio / text" --> Gnani
  API -- "Transcript + telemetry (audio stripped)" --> LLM
  Vault -- "Timelock round / beacon fetch" --> Drand
```

## Capabilities

- **Voice calibration:** Record three consented passages (5–28 seconds combined) and compute a `[1, 768]` speaker embedding.
- **Guided 5-turn interview:** Capture 16 kHz mono PCM answers across seven themes, with local acoustic heuristics (`hesitant_vulnerable`, `calm_reflective`, `animated_engaged`) shaping follow-up pacing.
- **Compilation and narration:** Compile a 150–250 word first-person memory letter, optionally generate a recipient-language version, and synthesize optional cloned narration.
- **Time-locked capsule:** Seal original human recordings, letter text, and optional cloned audio into a passphrase-protected `.ninaivosai` file unlocked only after the selected UTC timestamp and public `drand` beacon round.
- **Ten supported languages:** English (`en-IN`), Hindi (`hi-IN`), Tamil (`ta-IN`), Kannada (`kn-IN`), Telugu (`te-IN`), Malayalam (`ml-IN`), Marathi (`mr-IN`), Bengali (`bn-IN`), Gujarati (`gu-IN`), and Punjabi (`pa-IN`).

The real vault at `/vault` starts empty. Fictional profiles and simulated interactions are isolated at `/demo`; landing previews at `/` are illustrative.

## Documentation

| Audience | Guide | Covers |
| -------- | ----- | ------ |
| Families and speakers | [User guide](docs/USER_GUIDE.md) | Step-by-step recording, interview, sealing, and capsule opening |
| Everyone | [Privacy and data handling](docs/PRIVACY.md) | Local storage, provider boundaries, Gemini Free Tier terms, and crypto limits |
| Developers | [Developer guide](docs/DEVELOPMENT.md) | Toolchain, module ownership, storage keys, tests, and workflow |
| Integrators | [API reference](docs/API.md) | Request schemas, payload caps, streaming WAVs, headers, and error codes |
| Maintainers | [Architecture](ARCHITECTURE.md) | Diagrams, sequence flows, acoustic telemetry, and protocol parameters |
| Maintainers | [Decision records](docs/ADR.md) | Architecture and free-tier trade-off decisions |
| Operators | [Deployment guide](docs/DEPLOYMENT.md) | Vercel Hobby + Upstash Free setup, security headers, smoke checks |
| Operators | [Operations runbook](docs/RUNBOOK.md) | Triage steps for 503/429/502 failures and rollback |
| Release owners | [Release checklist](RELEASE_CHECKLIST.md) | Automated verification evidence and pending live acceptance gates |

See [docs/README.md](docs/README.md) for the complete documentation index.

## Run locally

Recommended toolchain: **Node.js 24.x** (Node.js 22 LTS also runs cleanly) and **pnpm**.

```sh
pnpm install --frozen-lockfile
```

Copy `.env.example` to `.env.local` and configure private server credentials (never commit `.env.local` or paste keys into logs or chat):

```sh
pnpm dev
```

Open `http://localhost:3000`, `http://localhost:3000/vault`, or `http://localhost:3000/demo`. Microphone access requires `localhost` or HTTPS. `/api/health` confirms environment variable presence only.

## Verify

```sh
pnpm test
pnpm typecheck
pnpm build
pnpm audit
```

Prebuild and predev scripts automatically copy `@ricky0123/vad-web` and `onnxruntime-web` assets into `public/vad`.

## Project status

- **Automated checks (2026-12-06):** `23` test files (`133` tests) pass, `tsc --noEmit` passes, Next.js `16.5.0` production build succeeds, and `pnpm audit` reports `0` vulnerabilities.
- **Live acceptance (pending):** End-to-end verification with live Gnani AI, Reasoning API, and Upstash Redis credentials on deployed HTTPS remains pending operator secret configuration.
- **Privacy & free-tier notice:** Local working drafts are unencrypted at rest. When configured with Google Gemini's \$0 Free Tier (`gemini-3.8-flash`), Google's terms allow submitted interview transcripts (never raw audio, which is stripped server-side) to be used to improve Google products. Switch to Gemini Paid Tier or a non-training OpenAI-compatible provider before onboarding privacy-sensitive public users.
