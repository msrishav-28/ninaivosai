# User guide

Ninaivosai helps you record family memories, turn five spoken answers into a keepsake letter, optionally narrate it in a calibrated voice, and download an encrypted time capsule.

Live speech processing requires the site operator to configure external voice and reasoning credentials. When a provider is unavailable, the real vault reports the error and keeps your local recording intact on your device.

## End-to-end user flow

```mermaid
flowchart TD
  Start["Open /vault (Empty local archive)"] --> Add["1. Add Storyteller Profile"]
  Add --> Consent["2. Review & Check Voice Consent"]
  Consent --> Calib["3. Calibrate Voice (Optional: 3 clips, 5-28s total)"]
  Calib --> Interview["4. Start 5-Turn Guided Interview (/vault/interview)"]
  Consent --> Interview
  Interview --> Answer["Record 16 kHz answer (auto-stops after 4s silence or 28s max)"]
  Answer --> TurnAPI["Transcribe + Generate Adaptive Follow-Up Question"]
  TurnAPI -- "Turns < 5" --> Answer
  TurnAPI -- "5 turns complete" --> Compile["5. Compile 150-250 Word Memory Letter"]
  Compile --> Translate["Optional: Translate Letter to Recipient Language"]
  Compile --> Narrate["Optional: Generate Cloned Voice Narration"]
  Translate --> Narrate
  Compile --> Seal["6. Choose Passphrase (12+ chars) & Future Unlock Date"]
  Narrate --> Seal
  Seal --> Download["7. Download .ninaivosai File + Store Passphrase Separately"]
  Download --> Unlock["Later: Upload .ninaivosai + Passphrase after Unlock Date (requires drand beacon)"]
```

## Before you begin

Use a private device with a microphone and a modern browser. Microphone capture requires HTTPS on a deployed site (`localhost` works during local testing).

Record only your own voice or record with the speaker's explicit permission. Select the consent checkbox before recording. Speak clearly in a quiet room using the language you selected.

| Route | Purpose |
| ----- | ------- |
| `/` | Editorial product overview with labelled illustrative samples |
| `/vault` | Real personal archive (starts empty; stored locally in this browser) |
| `/vault/interview` | Five-answer voice interview room |
| `/demo` | Fictional profiles and simulated controls for design preview |

The theme toggle switches between **Sunlit** and **Candlelit** modes and remembers your preference in this browser. Custom dropdowns support arrow keys, `Home`, `End`, `Enter`, `Escape`, and first-letter typeahead.

## Step 1: Add a storyteller

1. Open **Family Archive** in `/vault`.
2. Enter the storyteller's name and relationship.
3. Select **Add family member**.
4. Choose **Open voice studio**, or select the storyteller in **Voice Lab** or **Biographer**.

Profiles live only in this browser. There are no user accounts, cloud backups, or cross-device sync.

## Step 2: Calibrate a voice (optional)

1. Open **Voice Lab** and choose the storyteller.
2. Check the voice recording and processing consent box.
3. Record three clear passages (up to eight seconds each—for example, a childhood memory, someone you love, and a piece of advice). Combined speech must last between 5 and 28 seconds.
4. Select **Stop recording** to end a clip early; speak for at least two seconds per clip.
5. Wait for the status to show `[1 x 768]`.

Clips are saved locally before the server call. If calibration fails after the third clip, select **Retry voice calibration**.

To audition your calibrated voice, choose a language, enter text in that language, and select **Generate narration in my voice**. Language selection controls pronunciation; it does not translate text typed in Voice Lab.

The homepage quick studio saves calibration under the `my-voice` identity; use its **Continue to voice interview** link to interview under that voice.

## Step 3: Record five interview answers

1. Open **Biographer**, pick the storyteller and theme, and select **Start voice interview**.
2. Confirm consent, enter the recipient's name (up to 120 characters), select the interview language, and select **Begin interview**.
3. Listen to the spoken question (or use the manual player/text if browser autoplay is blocked).
4. Select **Record answer** and speak naturally. Recording stops automatically after four seconds of silence, at 28 seconds maximum, or when you click **Stop & complete turn**.
5. Review the transcript and distilled excerpt. Repeat until all five answers are saved.
6. Select **Compile memory letter**.

If transcription or question generation fails, select **Retry saved answer** to reuse your saved local recording without re-recording. Returning to the same storyteller and theme restores your in-progress session.

Acoustic labels (`hesitant_vulnerable`, `calm_reflective`, `animated_engaged`) are audio pacing measurements (loudness, pauses, and pitch variation)—not medical or emotional diagnoses.

## Step 4: Translate, narrate, and seal

1. In **Capsule Vault**, review **Your recorded capsule**.
2. *(Optional)* Choose a recipient language and select **Create letter in recipient language**. Ask a fluent speaker to review the translation. Translating replaces the current letter and clears previous cloned narration.
3. *(Optional)* Confirm consent and select **Generate cloned narration** (requires a saved calibration for the same storyteller). You can also seal authentic original voice answers without cloned narration.
4. Enter a passphrase of at least **12 characters** and choose an unlock date and time (picked in your local time, stored in UTC).
5. Select **Seal capsule**, then **Download `.ninaivosai`**.
6. Save backups of the `.ninaivosai` file and share the passphrase through a separate trusted channel.

Only the most recently compiled bundle is shown in **Capsule Vault**. Download your `.ninaivosai` file before compiling a new interview.

## Step 5: Open a sealed capsule

1. Open **Capsule Vault** and scroll to **Open & verify a capsule**.
2. Upload a real `.ninaivosai` file downloaded from `/vault`.
3. Enter the passphrase and select **Decrypt capsule**.
4. Once the unlock timestamp has passed and the public `drand` beacon round is published, you can read the letter and play original answers and any cloned narration.

You cannot open a future-locked capsule early even with the right passphrase, and a lost passphrase cannot be recovered. Demo exports from `/demo` cannot be opened in the real vault.

## Supported languages

| Language | Code | Language | Code |
| -------- | ---- | -------- | ---- |
| English | `en-IN` | Malayalam | `ml-IN` |
| Hindi | `hi-IN` | Marathi | `mr-IN` |
| Tamil | `ta-IN` | Bengali | `bn-IN` |
| Kannada | `kn-IN` | Gujarati | `gu-IN` |
| Telugu | `te-IN` | Punjabi | `pa-IN` |

## Troubleshooting

| Problem | What to do |
| ------- | ---------- |
| Microphone blocked | Allow microphone access in browser settings and ensure you are on HTTPS or `localhost`. |
| Buttons disabled | Confirm the consent checkbox and wait for any active recording or request to finish. |
| Service not configured (`503`) | Ask the site operator to configure server keys and Upstash limits. |
| Rate limit reached (`429`) | Wait for the retry interval; your local audio recording remains safely on your device. |
| No speech recognized (`422`) | Speak closer to the microphone in a quieter space and record again. |
| Saved answer failed | Click **Retry saved answer** instead of recording over your memory. |
| Capsule still locked | Check your system clock, the selected UTC unlock time, and internet access to `api.drand.sh`. |
| Wrong passphrase or corrupt file | Verify the exact passphrase and use an intact backup file. |

Read [Privacy and data handling](PRIVACY.md) before preserving sensitive family recordings.
