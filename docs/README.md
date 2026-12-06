# Documentation index

Current documentation for **Ninaivosai**, verified against the codebase on 6 December 2026. Automated local checks (`23` test files, `133` tests, type check, Next.js `16.5.0` production build, and `pnpm audit` with `0` advisories) pass; live external provider acceptance remains pending credential configuration.

| Audience | Guide | Contents |
| -------- | ----- | -------- |
| New visitors | [Project overview](../README.md) | Capabilities, tech stack, architecture overview, quick start, and status |
| Families and speakers | [User guide](USER_GUIDE.md) | End-to-end user flow, voice calibration, 5-turn interview, sealing, and opening |
| Everyone | [Privacy and data handling](PRIVACY.md) | Local vs external boundaries, Gemini Free Tier disclosure, capsule cryptography |
| Contributors | [Developer guide](DEVELOPMENT.md) | Setup, toolchain, module ownership, browser storage, tests, and workflow |
| Integrators | [API reference](API.md) | Endpoints, Zod schemas, payload caps, WAV formats, headers, and error codes |
| Maintainers | [Architecture](../ARCHITECTURE.md) | Component/sequence diagrams, trust boundaries, telemetry math, and protocol |
| Maintainers | [Decision records](ADR.md) | Architectural and free-tier trade-off records |
| Operators | [Deployment guide](DEPLOYMENT.md) | Vercel Hobby + Upstash Free setup, security headers, smoke checks, rollback |
| Operators | [Operations runbook](RUNBOOK.md) | 3am failure triage (`503`, `429`, `502`), log correlation, and rollback |
| Release owners | [Release checklist](../RELEASE_CHECKLIST.md) | Automated verification evidence and remaining live acceptance gates |

## Provider notes

- Provider contract research lives in [Gnani development notes](research/GNANI_NOTES.md) (summarizing the 38 reviewed Gnani speech docs; not live acceptance evidence).

## Documentation standards

- Plain text status labels and **zero emojis** across all Markdown files.
- Windows CRLF line endings and UTF-8 encoding.
- Describe verified code behavior accurately; mark unverified live checks explicitly.
- Keep API keys, personal transcripts, recordings, and real passphrases out of documentation and examples.
