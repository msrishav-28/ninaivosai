# API reference

Authoritative contract reference for the Next.js server routes under `app/api/`, matching `lib/product-contracts.ts` and `lib/server/*`. The API is an application backend for the Ninaivosai web client—there is no user account system; production paid routes rely on atomic Upstash Redis admission limits.

## Common behavior

- **Headers on every API response:** `Cache-Control: private, no-store` and `X-Request-Id` (echoing a sanitized incoming `x-request-id` or generating a UUID).
- **Origin guard:** If an `Origin` header is present and does not match the request URL's origin, the route fails with HTTP `403` (`INVALID_INPUT`). Note: non-browser HTTP clients can omit `Origin`, so production spending protection relies on Upstash Redis quotas.
- **Validation order:** Untrusted inputs, byte bounds, and consent fields are validated before checking environment secrets or consuming rate-limit quotas.
- **Runtime & timeouts:** All six paid routes export `runtime = 'nodejs'` and `maxDuration = 60`. Upstream calls combine client disconnect (`req.signal`) with bounded timeouts (`25s` per Gnani attempt, `30s` for reasoning, `4s` for Upstash Redis).
- **Gnani retry policy:** Only HTTP `429` from Gnani retries once after `1500 ms`.
- **Payload size bounds:**
  - JSON routes: `1,500,000` UTF-8 bytes maximum (`Content-Length` and streaming byte cap -> HTTP `413`).
  - Multipart routes (`stt`, `voice-clone/embedding`): `1,200,000` bytes maximum (`Content-Length` and streaming byte cap -> HTTP `413`).

## Endpoints

| Method | Path | Input | Success response |
| ------ | ---- | ----- | ---------------- |
| `GET` | `/api/health` | None | Configuration presence flags + ISO timestamp |
| `POST` | `/api/gnani/stt` | Multipart WAV (`<= 28s`), `lang`, `consent='true'` | `{ transcript, confidence, durationMs }` |
| `POST` | `/api/gnani/voice-clone/embedding` | Multipart 3 WAVs (`5-28s` total), `consent='true'` | `{ embedding, shape: [1, 768], dtype: 'torch.bfloat16' }` |
| `POST` | `/api/gnani/tts` | JSON `{ text, lang, tone? }` | Streamed `audio/wav` (`<= 15 MB`) |
| `POST` | `/api/gnani/voice-clone/synthesize` | JSON `{ text, lang, tone?, embedding, consent: true }` | Streamed `audio/wav` (`<= 15 MB`) |
| `POST` | `/api/interview/turn` | JSON session + `latestTranscript` + `telemetry` | `{ nextQuestion, distilledExcerpt }` |
| `POST` | `/api/interview/compile-chapter` | JSON session with exactly 5 turns | `{ title, letter, language }` (`150-250` words) |

## `GET /api/health`

Returns HTTP `200` with `ok: true`, boolean flags (`gnaniConfigured`, `geminiConfigured`, `publicLimitsConfigured`), and `timestamp`. Checks environment variable presence only—makes zero upstream network calls and never verifies live provider credits or model availability.

## `POST /api/gnani/stt`

Multipart form fields (bounded at `1,200,000` bytes):

| Field | Requirement |
| ----- | ----------- |
| `lang` | One of the 10 `SupportedLanguageSchema` codes |
| `consent` | Exact string `'true'` (checked before reading WAV bytes) |
| `audio` | `File`, `46`–`896,044` bytes (up to `28s`), 44-byte RIFF/WAVE header, PCM (`format=1`), mono (`1`), `16000 Hz`, `byteRate=32000`, `blockAlign=2`, `16-bit`, matching chunk sizes |

Forwards `audio_file`, `model=prisma-v3.0`, `language_code`, and `format=transcribe` to Gnani `/stt/v3`.

- Returns `{ transcript, confidence: number | null, durationMs }`.
- Returns `422 STT_EMPTY` if transcript is blank.
- Returns `502 GNANI_UPSTREAM_ERROR` if Gnani sets `truncated: true`.

## `POST /api/gnani/voice-clone/embedding`

Multipart form fields (bounded at `1,200,000` bytes):

- `consent`: exact string `'true'`
- `audio`: **exactly 3** `File` entries matching the STT WAV format, with combined PCM duration between `5` and `28` seconds (`160,000`–`896,000` PCM bytes).

Concatenates the three PCM payloads under a recalculated 44-byte RIFF header (`calibration.wav`) and forwards to Gnani `/api/v1/tts/voice-clone/embeddings`. Accepts either direct `{ embedding, shape, dtype }` or nested `{ data: { voice_clone_embedding } }` upstream shapes and returns normalized `{ embedding, shape: [1, 768], dtype: 'torch.bfloat16' }`.

## `POST /api/gnani/tts` and `POST /api/gnani/voice-clone/synthesize`

Both validate `text` (`1`–`6,000` trimmed chars) and `lang` (`SupportedLanguageSchema`), normalize spoken numbers/dates/currency/titles via `normalizeTextForGnaniTTS`, and call Gnani `/api/v1/tts/inference` requesting `44100 Hz` mono 16-bit `linear_pcm` WAV.

- **`/api/gnani/tts`:** Accepts `{ text, lang, tone? }`. Uses `model: 'timbre-v3.0'`, `voice: 'Avinash'`, `language: lang`, and `speed: 0.9` for `hesitant_vulnerable` (else `1`).
- **`/api/gnani/voice-clone/synthesize`:** Accepts `CloneRequestSchema` (`TtsRequestSchema` extended with `embedding` and `consent: true`). Uses `model: 'vachana-vc-v1'` and `speaker_embedding`. Note: `tone` is accepted by the inherited schema but is not forwarded to `vachana-vc-v1`.
- **Streamed WAV response:** Upstream WAVs (`44`–`15,000,000` bytes with valid `RIFF`/`WAVE` headers) are validated completely before headers are emitted, then streamed in chunks `<= 65,536` bytes with `Content-Type: audio/wav`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`, and no `Content-Length` header.

## `POST /api/interview/turn` and `POST /api/interview/compile-chapter`

- **Session limits:** `recipientName` (`1`–`120` chars), `question` (`1`–`2,000` chars), `turns` (`0`–`5` for `/turn`; **exact length `5`** for `/compile-chapter`), `transcript` (`1`–`8,000` chars), `distilledExcerpt` (`<= 2,000` chars), `audioWavBase64` (`<= 1,200,000` chars).
- **Server-side audio & ID stripping:** Both routes pass input through `sanitizeSessionForReasoning()`, which strips `audioWavBase64`, `id`, and `memberId` before sending JSON to the reasoning LLM. Raw voice audio never reaches the reasoning provider.
- **`/api/interview/turn`:** Adds `latestTranscript` and `telemetry` (`rmsDb`, `maxPauseMs`, `silenceRatio`, `pitchJitterPct`, `durationSeconds`, `acousticState`). Returns `{ nextQuestion, distilledExcerpt }`.
- **`/api/interview/compile-chapter`:** Returns `{ title, letter, language }`. Verifies `result.language === input.lang` and checks `150 <= wordCount <= 250` using `Intl.Segmenter(input.lang, { granularity: 'word' })`. Translation reuses this route with the target `lang`.

### Supported language codes & interview modes

- **Languages (10):** `en-IN`, `hi-IN`, `ta-IN`, `kn-IN`, `te-IN`, `ml-IN`, `mr-IN`, `bn-IN`, `gu-IN`, `pa-IN`.
- **Modes (7):** `childhood_roots`, `life_wisdom`, `turning_point`, `love_and_family`, `cross_lingual_bridge`, `milestone_letter`, `gratitude_unsaid`.

## Error envelope and status codes

Every error returns `{ ok: false, code, message }` with `Cache-Control: private, no-store` and `X-Request-Id`. Upstream bodies, keys, and stack traces are never exposed.

| Code | HTTP status | Meaning |
| ---- | ----------- | ------- |
| `INVALID_INPUT` | `400` / `403` / `413` | Schema/WAV/consent error (`400`), Origin mismatch (`403`), oversized JSON or multipart body (`413`) |
| `STT_EMPTY` | `422` | Blank transcript returned by STT |
| `RATE_LIMITED` | `429` | Upstash per-IP hourly (`60`) or global daily (`500`) quota reached (`Retry-After` set) |
| `GNANI_RATE_LIMIT` | `429` | Gnani returned `429` twice (initial + one `1500 ms` retry) |
| `INTERNAL_ERROR` | `500` | Unhandled server exception (logged as structured JSON with `requestId`) |
| `GNANI_UPSTREAM_ERROR` | `502` | Gnani upstream error, truncated STT, invalid WAV, or malformed JSON |
| `GEMINI_UPSTREAM_ERROR` | `502` | Reasoning upstream failure, invalid JSON, wrong language, or letter outside `150-250` words |
| `CONFIG_MISSING` | `503` | Missing/invalid server credentials, non-HTTPS/invalid base URL, or unavailable Upstash Redis in production |
| `TIMELOCK_FUTURE` | Browser only | Declared in `ErrorCodeSchema`; thrown locally by `TimelockFutureError` |
| `CRYPTO_FAILURE` | Browser only | Declared in `ErrorCodeSchema`; browser decryption errors throw `WrongPassphraseError` |
