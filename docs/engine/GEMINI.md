# Gemini: what was checked, and how to set it up

Checked against Google's documentation on **2026-12-10** (the `ai.google.dev/gemini-api/docs/*` pages, which now redirect to `aistudio.google.com/docs/*`). Check again before spending: Google changes models and prices often. Items marked *(summary)* were read from a summary of a long page rather than word for word.

## Models to use

| Role | Model id | Status | Why |
|---|---|---|---|
| Designer | `gemini-3.8-flash` | stable | The current stable Flash. Images in, function calling, thinking levels low/medium/high (default medium). 1M tokens in, 65k out. |
| Reviewer | `gemini-3.5-flash-lite` | stable | The current stable Flash-Lite. Images in, structured (JSON) output, thinking default minimal. |
| Designer, cheaper comparison | `gemini-3.5-flash-lite` | stable | To see how far the cheapest model gets. |
| Designer, previous Flash | `gemini-3.6-flash` | stable | Same price as 3.8 Flash; only for comparison. |

Not offered by the engine: the Gemini 4 family (`gemini-4-hydrogen` costs twice 3.8 Flash's current price; `neon` and `carbon` cost as much as Sonnet and Opus), preview models, and `gemini-2.5-*` (deprecated or closed to new users). `gemini-4-argon` stops on 2026-12-15.

## Prices (paid tier, standard, dollars per million tokens)

| Model | Input | Output (thinking is billed as output) | Cached input |
|---|---|---|---|
| `gemini-3.8-flash` until 2026-12-31 | 0.75 | 3.75 | 0.075 |
| `gemini-3.8-flash` **from 2027-01-01** | **1.50** | **7.50** | **0.15** |
| `gemini-3.6-flash` | same as 3.8 Flash, same change | | |
| `gemini-3.5-flash-lite` | 0.30 | 2.50 | 0.03 |
| For comparison: Claude Sonnet 5.5 | 2 | 10 | 0.10 |
| For comparison: Claude Opus 5.5 | 4 | 20 | 0.20 |
| For comparison: Claude Haiku 5.5 | 0.10 | 0.50 | 0.01 (assumed) |

**The 3.8 Flash price doubles on 1 January.** After that it costs 75% of Sonnet's price, not 37%. Any benchmark run in December must be judged at the January price too; the extension's table and the server's both switch on that date by themselves. Haiku 5.5 is cheaper than both Gemini models per token.

Other facts that matter: implicit caching is on by default for 3.8 Flash (prompts of 4,096 tokens or more, cached input at a 90% discount, no storage fee); requests that fail with an HTTP error are not billed; a response stopped for safety bills its input; Google Search grounding is billed separately (the engine never turns it on, and the server refuses it).

## Wire format the adapter relies on (`src/engine/providers/gemini.ts`)

- `POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`, key in the `x-goog-api-key` header.
- `tools: [{ functionDeclarations: [{ name, description, parameters }] }]` with lowercase JSON Schema types; `toolConfig.functionCallingConfig.mode` `AUTO` or `ANY`.
- A call comes back as a part `{ functionCall: { name, args, id } }`. The first call of a step carries `thoughtSignature`; it must go back exactly as it came or the next request fails with 400. The adapter returns the model's content unchanged, so it does.
- Results go back as one `user` content with a `functionResponse: { name, response, id }` part per call, in the calls' order.
- `generationConfig.thinkingConfig.thinkingLevel`; `usageMetadata` with `promptTokenCount` (cached tokens included), `cachedContentTokenCount`, `candidatesTokenCount`, `thoughtsTokenCount`.
- Structured output for the reviewer: `generationConfig.responseMimeType: "application/json"` and `responseJsonSchema`.

**To confirm in the first live smoke test** (each is a one-request check; a 400 names the field):
1. *(summary)* Pictures inside a tool result are sent as `functionResponse.parts[].inlineData`. If Gemini rejects that, the designer's `look` tool fails with a clear error while everything else works; the fix is to send the picture as a separate part (one place in `toContents`).
2. `candidatesTokenCount` does not already include thinking. The docs treat the two as separate billed amounts; the first real `usageMetadata` will show whether `total = prompt + candidates + thoughts`.
3. `responseJsonSchema` is accepted by `gemini-3.5-flash-lite` together with an image.

## Data use

- **Free tier:** Google uses prompts and responses to improve its products, and people may read them. Never send real users' pages or screenshots through a free-tier key. Free tier is fine for the fixture page and for public pages you browse signed out.
- **Paid tier** (a project with billing set up): prompts and responses are not used to improve products; they are logged for a limited time for abuse detection only.
- Google's terms require the paid tier for apps offered to people in the EEA, Switzerland or the UK.
- Before real users: add Google to the privacy policy and the Chrome Web Store data disclosure.

## Setting it up (the owner does these; nothing here was done for you)

**Never paste the key into a chat with an AI, a commit, a screenshot or an issue.** It goes into one field in the extension's Settings (development) or one Secret Manager command (server).

1. **Make a project and a key.** Open https://aistudio.google.com/apikey signed in to the Google account that should own this. Accept the terms. AI Studio may have made a default project and key: do not use it for this. Choose **Create API key**, and create it in a **new project** named for example `web-whimsy-dev` (not the Firebase project `web-whimsy`: keep test spend and quotas apart from production). Copy the key once.
2. **Restrict the key.** On the API keys page click the **Unrestricted** label next to the key, **Add restrictions**, **Restrict to Gemini API only**, **Restrict key**. If the key is ever exposed, delete it on that page and make a new one.
3. **Decide free or paid.** For the first smoke test on the fixture page the free tier is enough. For anything on real sites, set up billing: on the API keys or Projects page choose **Set up billing** next to the project, pick or create a billing account, and add prepaid credit. The minimum is $5; that also puts the project in Tier 1. Credits are not refundable and expire after 12 months. **$5 to $10 is plenty** for the whole pilot.
4. **Cap the spend at Google.** In AI Studio open **Spend**, **Monthly spend cap**, **Edit spend cap**, and set a small cap (for example $10). With prepay, do not turn on auto-reload: when the credit is gone, requests fail (HTTP 402) instead of charging more. Tier 1 also has a ceiling of $250 a month. These are Google's controls; the extension's own per-request limit works independently of them.
5. **Put the key in the extension (development build).**
   ```sh
   npm run build
   ```
   Load `dist/` at `chrome://extensions` (Developer mode, Load unpacked). Open the side panel, **Settings**, **Design engine (development)**. Choose Designer **Gemini**, model `gemini-3.8-flash`. Paste the key into **Gemini API key**, **Save key**. Leave the reviewer off for now. Keep "Most it may cost" at $0.60 or lower.
6. **Smoke test** (a few cents at most).
   - First, with Designer set to **Mock**: tick "Make chat designs with the design engine", open any public page, ask for "a calm green meadow". A green theme appears and the session shows under "What the last sessions used" at $0. This proves the engine without Gemini.
   - Then Designer **Gemini**: ask for "Make it pink" on a public page. Expect: the page changes while it works, a reply in the chat, and a session line with tokens and a cost of a cent or less.
   - Ask for something with artwork ("cozy cottagecore") and press **Stop** half way: the page goes back to how it was.
   - **Export JSON** and search the file for the first characters of your key: it must not be there.
   - If a request fails, the chat shows Google's message (for example "API key not valid", or a field name). The key itself is never shown.
7. **Reviewer.** Set Visual reviewer **Gemini**, model `gemini-3.5-flash-lite`, tick the consent box, and repeat one artwork prompt. The session line should show 1 or more reviews.
8. **Run the pilot** in `BENCHMARK.md`, export, and run the report. Compare the total with AI Studio's **Usage** page.

### The server (only when accounts should use Gemini)

Not needed for benchmarking in a development build.

```sh
cd server
firebase functions:secrets:set GEMINI_KEY      # paste a key from a PAID project made for production
firebase deploy --only functions
```

Until there is a real key, set the secret to the word `unset` (the deploy needs the secret to exist). The route `POST /ai/gemini` then refuses politely. The server only passes on `gemini-3.8-flash`, `gemini-3.6-flash` and `gemini-3.5-flash-lite`, bills them from `server/src/core/money.ts`, refuses Google's own tools (search, code execution, URL reading) and anything that is not a picture sent as bytes.

## Going back

Untick "Make chat designs with the design engine". To remove the key: clear the field and Save key; delete the key in AI Studio.
