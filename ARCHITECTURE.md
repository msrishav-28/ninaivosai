# Ninaivosai architecture

Updated 6 December 2026. This document describes the verified current architecture. See the [API reference](docs/API.md) for route contracts, [decision records](docs/ADR.md) for architectural trade-offs, and the [release checklist](RELEASE_CHECKLIST.md) for live acceptance gates.

## System and scope

Ninaivosai records a consenting storyteller, conducts a five-answer guided interview, compiles a memory letter, optionally synthesizes cloned narration, and exports a passphrase-protected, time-locked `.ninaivosai` file. A recipient opens the downloaded file after its unlock timestamp using the passphrase and the public `drand` beacon.

The stack uses Next.js `16.5.0` App Router, React `19`, TypeScript `5.7.3`, Tailwind CSS `4`, Zod `4.6.7`, Web Crypto, `idb-keyval`, Silero VAD (`@ricky0123/vad-web`), and `tlock-js`. Server routes run on Node.js (`maxDuration = 60`) and proxy Gnani speech APIs plus an OpenAI-compatible reasoning endpoint, protected in Vercel production by atomic Upstash Redis rate limits.

There is no application database, user account system, cloud synchronization, scheduled delivery, or multi-capsule library.

## System diagram

```mermaid
flowchart TB
  subgraph Client["Browser Client (Origin-Scoped)"]
    UI["/vault & /vault/interview (React 19 + useHeirloomStudio)"]
    VAD["Silero VAD + 16 kHz Mono WAV Encoder + Acoustic Telemetry"]
    IDB["IndexedDB (ninaivosai-drafts) & localStorage"]
    VaultCrypto["Web Crypto (PBKDF2 210k + AES-256-GCM) + tlock-js"]
  end

  subgraph Edge["Vercel Next.js App Router (Node.js Runtime)"]
    Health["GET /api/health"]
    STT["POST /api/gnani/stt"]
    Emb["POST /api/gnani/voice-clone/embedding"]
    TTS["POST /api/gnani/tts"]
    Clone["POST /api/gnani/voice-clone/synthesize"]
    Turn["POST /api/interview/turn"]
    Compile["POST /api/interview/compile-chapter"]
    Guard["lib/server/api.ts + public-limits.ts"]
  end

  subgraph External["External Services"]
    Redis["Upstash Redis REST (Atomic Lua EVAL)"]
    Gnani["Gnani AI (api.vachana.ai)"]
    Reasoning["OpenAI-Compatible LLM (Gemini 3.8 Flash)"]
    Drand["Public drand Mainnet (api.drand.sh)"]
  end

  UI --> VAD --> IDB
  UI --> VaultCrypto
  UI -- "POST + Origin + X-Request-Id" --> Edge
  STT & Emb & TTS & Clone & Turn & Compile --> Guard
  Guard -- "Production + VERCEL=1" --> Redis
  Guard -- "X-API-Key-ID (25s timeout, 1x 429 retry)" --> Gnani
  Guard -- "Bearer key (30s timeout, audio stripped)" --> Reasoning
  VaultCrypto -- "HTTPS round/beacon fetch" --> Drand
```

## Page boundaries

| Route | Responsibility |
| ----- | -------------- |
| `/` | Approved editorial landing page with illustrative previews and optional `my-voice` quick studio |
| `/vault` | Real family profiles, voice calibration lab, interview launcher, and capsule release/open panel (starts empty) |
| `/vault/interview` | Real recording and 5-turn adaptive interview screen |
| `/demo` | Fictional family profiles, historical examples, and simulated interactions (isolated from real vault) |

`lib/local-crypto.ts` and `lib/voice-synth.ts` are legacy demonstration helpers used by `/demo` and must never replace `lib/crypto/heirloom-vault.ts` or Gnani APIs.

## Module ownership

| Module | Responsibility |
| ------ | -------------- |
| `lib/product-contracts.ts` | Authoritative Zod schemas, 10 supported languages, 7 modes, API and `.ninaivosai` envelopes |
| `hooks/useHeirloomStudio.ts` | Browser state machine, recording, API calls, draft recovery, compilation, synthesis, sealing |
| `lib/browser-api.ts` | Single-flight mutex within one browser JS instance + `studioFetch` (65s timeout) |
| `lib/audio/` | Silero VAD lifecycle, 16 kHz PCM WAV encoding, frame-level acoustic analysis |
| `lib/gnani/` | Gnani `429` retry helper (`1500 ms`) and multilingual TTS text normalizer |
| `lib/server/api.ts` | Origin guard, `X-Request-Id` correlation, structured error logging, bounded JSON reader, audio stripping, provider fetchers |
| `lib/server/public-limits.ts` | Atomic Upstash Redis Lua rate limiter (`60/IP/hr`, `500/day` global) with fail-closed production checks |
| `lib/server/audio-input.ts` | Bounded multipart parser (`413` guard) and strict 16 kHz mono 16-bit PCM WAV header/byteRate/blockAlign checks |
| `lib/server/synthesis.ts` | Shared TTS (`timbre-v3.0`) and cloned narration (`vachana-vc-v1`) orchestration |
| `lib/server/wav-response.ts` | Accumulates/validates upstream WAV (`<= 15 MB`), then streams in `<= 64 KiB` chunks |
| `lib/crypto/heirloom-vault.ts` | Browser PBKDF2 + AES-256-GCM + `tlock-js` timelock seal and open |
| `lib/storage/local-draft-store.ts` | IndexedDB persistence and Zod schema validation on restore |
| `scripts/copy-vad-assets.mjs` | Copies VAD model, worklet, and ONNX WASM runtime into `public/vad` before dev/build |

## Interview and capsule sequence

```mermaid
sequenceDiagram
  autonumber
  actor Speaker
  participant Browser as Browser (/vault/interview)
  participant API as Next.js API Proxy
  participant Redis as Upstash Redis
  participant Gnani as Gnani AI
  participant LLM as Reasoning LLM
  participant Drand as Public drand

  Speaker->>Browser: Grant consent + record 16 kHz answer (<= 28s)
  Browser->>Browser: Save pending WAV locally + compute acoustic telemetry
  Browser->>API: POST /api/gnani/stt (WAV + lang + consent=true)
  API->>Redis: EVAL atomic IP/hour + global/day counters
  API->>Gnani: POST /stt/v3 (prisma-v3.0)
  Gnani-->>API: { transcript, confidence?, truncated? }
  API-->>Browser: { transcript, confidence, durationMs }
  Browser->>API: POST /api/interview/turn (session + transcript + telemetry)
  API->>API: Strip audioWavBase64, id, memberId server-side
  API->>Redis: EVAL atomic counters
  API->>LLM: POST chat/completions (JSON mode)
  LLM-->>API: { nextQuestion, distilledExcerpt }
  API-->>Browser: { nextQuestion, distilledExcerpt }
  Note over Browser,Drand: After 5 turns -> POST /api/interview/compile-chapter (150-250 words)
  Speaker->>Browser: Enter 12+ char passphrase & future unlock date
  Browser->>Drand: Fetch chain info -> compute round >= unlock time
  Browser->>Browser: Derive key (PBKDF2 210k) -> AES-256-GCM -> timelockEncrypt
  Browser-->>Speaker: Download .ninaivosai capsule file
```

### Acoustic telemetry heuristics

Analysis uses 480-sample frames (30 ms at 16 kHz). RMS is clamped to a `-60 dBFS` floor; frames below `-40 dB` count as silence (`maxPauseMs` and `silenceRatio`). Normalized autocorrelation estimates pitch variation (`pitchJitterPct`).

| State | Rule |
| ----- | ---- |
| `hesitant_vulnerable` | `maxPauseMs > 2000` or `silenceRatio > 0.45` |
| `animated_engaged` | Otherwise, `pitchJitterPct > 15` and `silenceRatio < 0.25` |
| `calm_reflective` | All other valid audio |

These labels guide question pacing and TTS speed (`0.9x` for `hesitant_vulnerable`). They do not diagnose health or emotion.

## Server security boundary

All seven routes enforce `Cache-Control: private, no-store` and attach an `X-Request-Id` header. Inputs are parsed with Zod before configuration checks or paid upstream calls. Cross-origin `Origin` headers return HTTP `403`. `next.config.mjs` applies `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`, and a strict `Content-Security-Policy` permitting local VAD WASM/AudioWorklet blobs, `api.drand.sh`, and Vercel Analytics.

Production paid calls require `VERCEL=1`, a valid IP from `x-vercel-forwarded-for` or `x-forwarded-for`, and healthy Upstash Redis `EVAL` responses; any failure fails closed with HTTP `503`. Development (`NODE_ENV !== 'production'`) skips Redis quotas for local testing.

## Capsule cryptographic protocol

`sealHeirloom` (`lib/crypto/heirloom-vault.ts`) validates the bundle and a passphrase of `>= 12` characters, then:

1. Derives a 256-bit AES key using **PBKDF2-SHA256** (`210,000` iterations, random 16-byte salt).
2. Encrypts the JSON bundle with **AES-256-GCM** (random 12-byte IV) authenticating the envelope header (`version`, `algorithm`, `iterations`, `unlockAtUtc`, `round`, `chainHash`, `ivHex`, `saltHex`) as AAD.
3. Timelock-encrypts the AES ciphertext using `tlock-js` against the pinned `drand` mainnet chain (`52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971`, genesis `1692803367`, 3s period):
   `round = Math.max(1, Math.ceil((unlockSeconds - 1692803367) / 3) + 1)`.

`openHeirloom` rejects early timestamps (`TimelockFutureError`), fetches the beacon, reverses timelock encryption, and authenticates/decrypts via AES-GCM (`WrongPassphraseError` on mismatch or metadata tampering).
