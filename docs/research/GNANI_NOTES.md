# Gnani development notes

Reviewed 15 November 2026 using ego-browser. These are research notes summarizing the reviewed Gnani documentation pages, not a replacement for the application's [API contract](../API.md) or [architecture](../../ARCHITECTURE.md).

## Scope and evidence

Reviewed the 38 distinct Gnani documentation pages directly linked in `guide.md`, each as a rendered webpage and its `.md` representation, plus the plain-text documentation index. The eight quick-start combinations of service and transport were also opened in the webpage's tabs. Markdown exposes examples and schemas that may not appear in the currently selected webpage tab; the two representations are not byte-equivalent.

The index lists further documentation beyond the guide's direct links. Those secondary links are discovery pointers, not a claim that every page on the entire Gnani site was reviewed. Dashboard, Discord, and Mintlify links were not treated as API documentation. No accounts were configured, examples executed, private data uploaded, messages sent, or paid APIs called. Documentation availability does not establish live acceptance.

The original `guide.md` is a user-supplied provider export and remains unchanged. Prefer detailed model and endpoint references over its broad introductory claims. Recheck the relevant live reference before changing an integration; provider docs and account entitlements can change.

## Separate the three products

| Product                    | Boundary                                                                              | Ninaivosai implication                                                                      |
| -------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Speech APIs                | `https://api.vachana.ai`, authenticated with `X-API-Key-ID`                           | This is our current STT, TTS, and voice-cloning integration.                                |
| Agent Builder              | Hosted agent console, knowledge bases, calls, actions, and analytics                  | Future hosted-agent option; not required to run the current app.                            |
| Agent Builder Platform API | `https://api.inya.ai/platform`, authenticated with `x-api-key` and scoped permissions | A different integration. Do not reuse Speech API auth, responses, or configuration blindly. |

Platform responses wrap results with status, request identity, and response data. Agent configuration and conversations use separate permission scopes. Keep telephony connection status, business disposition, optional model-produced disposition text, and transcript analytics distinct. A future Platform integration should discover supported configurations and validate prompts before creating/updating agents. See reading-log entries 1–3.

## Current Speech API contract reminders

### STT: select model and output style explicitly

Our route sends multipart `audio_file`, `model=prisma-v3.0`, one `language_code`, and `format=transcribe` to `POST /stt/v3`. The path's `v3` is an API version; it does not select Prisma v3.0. Omitting the model selects Prisma v2.5 in the reviewed documentation.

Prisma v3.0 returns one transcript string. It supports native-script output, code mixing, automatic detection, and context hints. It does not translate speech or provide model-level diarization on REST/realtime. These are different from Batch pipeline features.

The provider permits REST recordings up to 30 seconds and several compressed formats. Our mono, 16 kHz, 16-bit PCM WAV contract and 28-second cap are intentional application restrictions. Do not loosen validation merely because the upstream accepts more formats.

| Output style    | Meaning on Prisma v3.0                                                              |
| --------------- | ----------------------------------------------------------------------------------- |
| `verbatim`      | Native-script rendering with numbers generally written as words                     |
| `transcribe`    | Conventional written output, with English words in Latin and numeric symbols/digits |
| `codemix`       | English words remain Latin while numbers generally remain spoken words              |
| `transliterate` | Entire output in Latin letters; not offered on Batch                                |

Defaults depend on language and transport; retaining our explicit format avoids accidental migration changes. v2.5's separate inverse-text-normalization settings do not transfer directly to v3.0. In particular, `itn_native_numerals` has no effect and `output.literal` is not returned on v3.0.

A fixed language or list is a hint on v3.0, not a strict output-language lock. `detected_language_code` is based on transcript script and can differ from the requested language. It is absent for empty/unclassifiable text and transliteration. Short Hindi/Marathi utterances can be ambiguous. See entries 4–8 and 23.

### Context hints: useful future experiment, not an automatic improvement

REST/realtime v3.0 documentation describes `keyterms` (up to 200), `topic` (up to 1,600 characters), `previous_text` (last 600 characters used), and `speaker_names` (one to four). These could help family names and places, but do not establish speaker identity or diarization. Reject provider tag-marker syntax in context. Evaluate representative recordings with and without hints before adopting them.

Batch has stricter rules: topic minimum 30 characters, limited context combinations, and no previous-text or substitution support. Never copy its validator into REST or vice versa. Entry 9 is the source for Batch-specific limits.

### TTS: keep voice, model, and language compatible

Our standard narration uses `POST /api/v1/tts/inference`, model `timbre-v3.0`, voice `Avinash`, explicit language, and speed 0.9 for hesitant pacing or 1 otherwise. The reviewed catalog includes Avinash in v3.0, so the introductory recommendation of v2.5 does not establish a defect in this choice.

The catalog lists 13 v3.0 voices and 42 v2.5 voices. Voices belong to their model; mixing catalogs fails. Every listed v3.0 voice covers the ten-language set. Our 44.1 kHz mono, two-byte PCM WAV request fits the detailed TTS format table. Other containers need different decoding and response handling.

The provider references disagree about automatic normalization and warn about raw numbers/identifiers. Preserve our existing local normalizer until speech tests support a deliberate change. Audit dates, money, abbreviations, native digits, and any future use of expressive audio tags. Do not infer translation from the TTS language parameter. See entries 10–13.

### Cloning: reuse the embedding, preserve consent

Calibration is two steps: obtain an embedding once for a consenting speaker, then reuse it for synthesis. The reference recommends 5–30 seconds of clean reference speech; our three clips combined into 5–28 seconds fit that interval.

`POST /api/v1/tts/voice-clone/embeddings` accepts multipart `audio_file`. Its documented nested response contains `data.voice_clone_embedding`, including an embedding string, shape `[1, 768]`, and dtype `torch.bfloat16`. Our parser also accepts a direct embedding object. Neither should be replaced with a fabricated tensor.

Cloned REST synthesis uses the same inference path with `speaker_embedding` and `vachana-vc-v1`. The reviewed cloned request contract does not require a catalog voice or the standard TTS language field. Translation belongs in our separate letter-compilation flow before synthesis. An embedding is sensitive reusable speaker data. Keep consent and storage disclosures explicit. See entries 14–17.

### Errors and retries

Provider failures have several shapes: STT envelopes, authentication/rate-limit details, validation lists, timeout bodies, flat synthesis errors, and stream messages. Status and endpoint context matter; one universal upstream JSON parser is unsafe.

Keep secrets and raw upstream responses out of browser errors. Provider request IDs can support diagnosis, but transcripts, embeddings, and keys must not be logged as a side effect. A supplied correlation ID is supported by STT documentation; our proxy currently does not expose that diagnostic feature.

The provider error reference recommends broader transient-error backoff. Our current contract intentionally retries only HTTP 429, once after 1500 ms. Extending it would require a deliberate timeout, spending, and concurrency review. Current mappings reduce other upstream errors to safe application errors. A single-flight UI lock remains per JavaScript instance, not an account-wide queue. See entry 24.

## Future transports and long recordings

### Realtime STT

The reviewed realtime endpoint is `wss://api.vachana.ai/stt/v3/stream`. It takes raw signed 16-bit mono PCM, not a WAV file, in 1,024-byte frames paced to the source rate. At 16 kHz each frame spans 32 ms; at 8 kHz it spans 64 ms. The configured sample rate must match the actual audio.

The protocol distinguishes connection confirmation, speech/processing events, completed transcript events, settings updates, and errors. `commit` can finalize an utterance without waiting for silence. Do not assume token-by-token partial results. Model/language/context setup and VAD parameters need transport-specific validation.

Server-side VAD controls are not our browser VAD controls. The reviewed silence-close range is 100–2000 ms, while our interview permits a four-second pause to avoid cutting off reflective speakers. A streaming migration needs an explicit turn-assembly policy to preserve this behavior. Session length is documented as 15 minutes, with configurable idle timeout and account-dependent concurrency caps.

Browser WebSocket cannot attach the required custom authentication headers. A future live pipeline needs a trusted server bridge and hosting that supports its connection lifetime; do not put provider keys in the client or assume our short serverless routes are a persistent WebSocket server. See entry 8.

### SSE and realtime synthesis

TTS and clone SSE use `POST /api/v1/tts/sse`. Consume ordered base64 audio chunks, completion, and error events. Account for fragmented SSE framing, cancellation, and container reconstruction. OGG is described as one completed output chunk, so requesting it does not guarantee progressive playback.

Realtime synthesis uses `wss://api.vachana.ai/api/v1/tts`. The detailed reference describes JSON-wrapped base64 `data.audio` with start/audio/complete messages. Keep standard and cloned payloads distinct. Confirm the actual service protocol before implementing because quick-start prose conflicts with the detailed reference.

Our existing WAV helper validates the complete bounded upstream response before returning a chunked HTTP stream. That is not provider SSE or immediate progressive synthesis. A future latency improvement needs both server and browser playback changes. See entries 11, 12, 16, 17, and 23.

### Batch import

Batch follows create, explicitly start, poll, list files, then download transcript URLs. Creation alone does not schedule transcription. Handle all terminal states, including partial failure and cancellation; an HTTP-successful status request is not proof that every file succeeded.

The detailed Batch reference distinguishes upload routes: direct multipart supports 100 files, 10 MB each; presigned upload supports larger files; cloud-storage limits differ. Its per-file audio-duration cap is four hours. Transcript URLs expire after one hour; polling guidance starts at ten seconds. Broad cloud-folder prefixes can unexpectedly enqueue and bill many files.

Webhooks are best-effort; retain reconciliation through polling. The current app has neither durable background jobs nor long-recording upload storage. A future archival-import feature needs those foundations and a revised privacy/retention model. Batch diarization and provider sentiment must not be confused with our local acoustic heuristics. See entries 9, 20, and 21.

## SDKs and hosted-agent features

| Area                                              | Working notes                                                                                                                                                                                               | Adoption boundary                                                                                                                                                         |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| LiveKit, entry 18                                 | Python plugin supports REST/realtime STT and REST/SSE/realtime TTS, version-dependent model options, turn flush, and reconnection behavior. API-key-only auth replaces older organization/user identifiers. | Evaluate only for a separately designed live-agent service. Not a package to add to the Next.js browser bundle.                                                           |
| Pipecat, entry 19                                 | Five service classes separate transports. Reviewed requirements are Python 3.11+, Pipecat 1.5+ within 1.x, and a compatible Gnani core SDK. Output decoding is narrower than the raw provider API.          | Check exact installed plugin version and constraints before using examples. Groq in an example does not replace our reasoning configuration.                              |
| Knowledge base and agent setup, entries 25–26     | Upload or import trusted content, train and verify it, then link it to an agent with explicit role, voice, and model settings.                                                                              | Family content would leave our current local-draft boundary; not an automatic extension of the browser vault.                                                             |
| Testing and phone whitelist, entries 27–28        | Chat tests logic, browser voice tests the audio path, phone tests telephony. Test calls require number verification.                                                                                        | No calls or OTP flows were initiated during this research. These are not prerequisites for our current browser interview.                                                 |
| SMS, entry 29                                     | Twilio integration uses private credentials plus an SMS-capable sender or messaging service, with on-call/post-call actions and template variables.                                                         | Capsule download is not scheduled delivery. A delivery product needs consent, scheduling, failure handling, and a separate design.                                        |
| Dynamic context, entry 31                         | Dynamic-message API returns greeting text and user context with a documented ten-second timeout. Test and deployed variable population differ.                                                              | Do not move private family records into a new API just to personalize prompts. Resolve the ending-message contradiction below first.                                      |
| Language switching, entry 32                      | Agent language configuration and the language-switch prompt must stay aligned. Structured routing is separate from speech recognition.                                                                      | Our current explicit language picker remains the supported flow. Test actual speaker utterances before adding automatic switching.                                        |
| Dispositions, entry 33                            | Define a fixed output schema, allowed values, precedence, and a transcript boundary for post-call extraction.                                                                                               | Useful prompt-design pattern; collection/callback business codes do not belong in family interviews.                                                                      |
| DTMF, entry 34                                    | Toggle plus exact prompt signals control digit capture and timeout.                                                                                                                                         | Telephony-specific; not a substitute for capsule passphrases, authentication, or browser input controls.                                                                  |
| Advanced ASR, entry 35                            | Distinguish initial silence, end silence, segmentation, maximum speech, interruption, and noise thresholds.                                                                                                 | Retain elder-friendly pacing. The console settings do not configure our local VAD wrapper.                                                                                |
| Conversation/agent/action logs, entries 30, 36–37 | Conversation content, aggregate metrics, and downstream-action results answer different debugging questions.                                                                                                | Hosted recordings/transcripts and integration payload logs would change our privacy boundary. Never claim these are automatically available for our custom REST pipeline. |
| Support, entry 38                                 | Reproduction steps, request identity, and sanitized screenshots help escalation.                                                                                                                            | Do not submit keys, family audio, or transcripts without explicit authorization.                                                                                          |

The podcast, analytics, and compliance examples are architectural patterns, not dependencies or measured performance guarantees for this application. Preserve session identity and deduplication across reconnects; keep alert delivery from blocking transcript consumption. Any durable delivery must also account for process shutdown and retries. Emotional or compliance labels in examples are not validated diagnoses or legal guarantees.

## Conflicts and gaps to remember

| Observation                                                                                                     | Sources             | Decision for future work                                                                                   |
| --------------------------------------------------------------------------------------------------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------- |
| Intro says ten Indian languages plus English; model and TTS catalog enumerate ten total.                        | Entries 1, 4–5, 13  | Preserve our approved ten codes. Do not expand claims from introductory copy.                              |
| Intro recommends v2.5, while detailed references explicitly support v3.0 and its own voices.                    | Entries 1, 10–13    | No automatic downgrade. Validate the chosen model/voice on the actual account.                             |
| Quick-start VC realtime prose says binary PCM; detailed realtime VC reference says JSON/base64 messages.        | Entries 17, 23      | Use endpoint-specific reference as a starting hypothesis; capture a live protocol fixture before shipping. |
| Dynamic-variable prose includes Ending Message, but a later support list excludes it.                           | Entry 31            | Treat ending-message substitution as unverified until confirmed.                                           |
| Podcast/call-analytics examples list additional locales; main STT references enumerate our ten-code set.        | Entries 7, 9, 20–21 | Keep model-specific language validation. Example lists do not override it.                                 |
| Call-analytics example caps diarization at two speakers; detailed Batch config permits a larger upper bound.    | Entries 9, 21       | Do not generalize a two-party example into a global API limit.                                             |
| Examples sometimes describe all Batch transcription as verbatim, while current v3.0 has explicit output styles. | Entries 9, 21       | Distinguish v2.5 ITN from v3.0 model-produced formatting.                                                  |
| REST cloning's format table and generic validation examples differ on some audio ranges.                        | Entry 15            | Keep our current conservative 44.1 kHz mono PCM WAV format; validate changes against the live endpoint.    |

## Follow-up backlog, not implemented changes

1. Complete the deferred real-speaker acceptance tests with privately configured credentials. Documentation review cannot close that gate.
2. Implemented 15 November: provider `truncated: true` is rejected with a shorter-answer instruction. A regression fixture verifies that incomplete transcripts are not returned as successful answers.
3. Consider preserving detected-language metadata and providing a language-mismatch recovery path. Do not automatically translate or overwrite the original transcript.
4. Evaluate consented names/place keyterms against baseline recognition; measure improvement rather than assume it.
5. Audition a gentler compatible interviewer voice with real speakers. Avinash is catalog-valid; persona descriptions alone do not establish best fit.
6. If lower latency is needed, design SSE playback and cancellation together. Treat a WebSocket bridge or Python agent service as an architectural change.
7. If long recordings become a requirement, design Batch job persistence, quotas, storage, and deletion before adding an upload control.
8. Improve safe operational diagnostics only after deciding what request metadata can be retained without collecting family content.

No implementation change, provider migration, deployment, or live acceptance was performed during this review. The session's baseline `pnpm build` failed to fetch the four configured Google Fonts; this is recorded as a validation limitation, not a documentation regression. No code tests were added for these research notes.

## Owner-supplied reference reviewed 15 November 2026

The owner supplied `GNANI_REFERENCE.md`, written for a separate application. Its direct Prisma/Timbre pipeline supports retaining Ninaivosai's own turn controller; Agent Builder, student scoring, gateway migrations and that application's internal links are outside this repository. Its reported successful REST and WebSocket probes are third-party project observations, not Ninaivosai acceptance evidence. Approximate concurrency and quoted credits do not establish this account's capacity, prices, billing cap or retention policy. Keep server-only keys, bounded calls, application admission limits and actual speaker/provider acceptance. No dashboard login, paid call or runtime migration was performed merely by reading that reference.
