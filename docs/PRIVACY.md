# Privacy and data handling

This document explains where data is processed, what stays in your browser, and what external providers see. It is an honest engineering boundary description—not a legal certification or zero-retention guarantee.

## Data flow boundary

```mermaid
flowchart LR
  subgraph Device["User Browser (Local Only)"]
    Mic["Mic Capture + Silero VAD + Acoustic Telemetry"]
    IDB["IndexedDB & localStorage (Unencrypted working drafts)"]
    Crypto["Web Crypto AES-256-GCM + tlock-js Sealing"]
  end

  subgraph Server["Stateless Next.js API Proxy (No Archive DB)"]
    Guard["Origin Check + Zod Validation + Audio Stripping"]
    Quota["Upstash Redis (HMAC-SHA256 IP Hash + Daily Counter)"]
  end

  subgraph External["Third-Party Services"]
    Gnani["Gnani AI (Speech-to-Text, Embeddings, TTS, Voice Clone)"]
    Reasoning["Reasoning Provider (Default: Gemini 3.8 Flash)"]
    Drand["Public drand Beacon (Timelock Public Keys / Rounds)"]
  end

  Mic --> IDB
  IDB --> Crypto
  IDB -- "Consented audio/text" --> Guard
  Guard -- "Hashed IP only (no content)" --> Quota
  Guard -- "WAV / Embedding / Text" --> Gnani
  Guard -- "Transcript + Telemetry ONLY (audioWavBase64 stripped)" --> Reasoning
  Crypto -- "Round info / beacon" --> Drand
```

## What happens where

| Activity | Where it runs | Stored on our server? |
| -------- | ------------- | --------------------- |
| Microphone capture, VAD, acoustic metrics | User browser | No |
| Family profiles, drafts, pending WAVs, embeddings | Browser `localStorage` and `IndexedDB` | No |
| Speech transcription and voice embedding creation | Gnani AI via server proxy | No (processed in memory) |
| Follow-up questions, letter compilation, translation | Reasoning provider via server proxy | No (processed in memory; raw audio stripped server-side) |
| Interviewer speech and cloned narration | Gnani AI via server proxy | No (streamed in memory) |
| Capsule encryption, sealing, and decryption | User browser + public `drand` beacon | No |
| Rate-limit counters (production) | Upstash Redis | HMAC-SHA256 hashed IP + UTC counts only; zero archive data |
| Usage telemetry (production) | Vercel Analytics | Technical page metrics only; no family content sent intentionally |

## External AI provider terms (important free-tier notice)

- **Google Gemini Free Tier (`gemini-3.8-flash`):** Under Google's published Gemini API Free Tier terms, inputs and outputs sent on the Free Tier **may be used by Google to improve its products**. The Paid Tier excludes API inputs from product-improvement training.
- **Audio isolation:** The backend server explicitly strips `audioWavBase64`, `id`, and `memberId` from every interview request before calling the reasoning provider, so **voice recordings are never sent to Gemini**—only transcript text, theme/language, and numeric acoustic metrics.
- **Gnani AI:** Receives consented WAV clips for transcription/embeddings and text/embeddings for speech synthesis. Gnani retention is governed by Gnani AI's service terms.
- **Operators:** If you deploy Ninaivosai for privacy-sensitive families, either disclose Free Tier terms clearly or configure a Paid Tier / non-training OpenAI-compatible reasoning key in Vercel environment variables.

## Consent and AI disclosure

- Real microphone controls require an explicit consent checkbox (`consent=true`). Users must record their own voice or obtain the speaker's consent.
- Exported bundles include an `aiDisclosure` field distinguishing authentic human voice answers from AI-assisted interview questions, compiled/translated text, and optional AI-cloned narration.
- Transcripts, translations, and synthesized voices can contain errors and should be reviewed by a fluent listener.
- Acoustic states (`hesitant_vulnerable`, `calm_reflective`, `animated_engaged`) are deterministic signal heuristics, not medical or emotional diagnoses.

## Local browser storage and capsule security

- **Working drafts are unencrypted at rest:** Profiles (`ninaivosai-real-members-v1` in `localStorage`) and drafts/clips/embeddings (`ninaivosai-drafts` in `IndexedDB`) are readable to anyone with access to the unlocked device or browser profile.
- **Origin-scoped:** `localhost`, preview URLs, and production domains each keep separate browser storage. Clearing browser site data deletes unsaved drafts permanently.
- **Exported `.ninaivosai` capsules:** Encrypted in the browser using **PBKDF2-SHA256 (210,000 iterations)**, random 16-byte salt, random 12-byte IV, **AES-256-GCM** with authenticated metadata (AAD), and **tlock-js** timelock encryption pinned to the public `drand` mainnet chain.
- **Readable header fields:** `unlockAtUtc`, `round`, `chainHash`, `ivHex`, `saltHex`, `authTagHex`, and algorithm metadata remain readable in the JSON envelope so the vault can verify and unlock the file; all letter text, transcripts, embeddings, and recordings are encrypted inside `timelock`.
- **No passphrase recovery:** Passphrases must be at least 12 characters. A forgotten passphrase cannot be recovered, and future timelocks require the public `drand` beacon to publish the target round.

## Server logs and rate-limit identifiers

- API responses include a random `X-Request-Id` correlation header and `Cache-Control: private, no-store`.
- Server error logs emit structured JSON with `timestamp`, `requestId`, `method`, `path`, `status`, `code`, and `durationMs` only—never API keys, IP addresses, transcripts, audio, or embeddings.
- In Vercel production, paid endpoints hash the client IP with `QUOTA_HASH_SECRET` (HMAC-SHA256) before storing hourly counters in Upstash Redis; counters expire at hour/day UTC boundaries.

## Demonstrations

`/demo` and `/` landing previews use fictional data and legacy preview helpers (`lib/local-crypto.ts`, `lib/voice-synth.ts`) and are completely isolated from `/vault` and production capsule encryption (`lib/crypto/heirloom-vault.ts`).
