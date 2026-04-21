# Product Describer

Hi Ben, thanks for the task. 

Original code is in `product-describer-original.ts`

Fixed code is in `product-describer.ts`.

## Issues I found and how I fixed them
- **`response.content[0].text` assumed the first block is text.** With tool use (which I moved to), the first block isn't always text, and even without tools a future `thinking` block would break this. Switched to `.find(b => b.type === "tool_use")` and a guard that throws with the `stop_reason` so failures are debuggable.
- **`JSON.parse` on raw model output is fragile.** The model can wrap JSON in ```` ```json ```` fences, add a preamble, or just malform it under pressure. Swapped free-form JSON for a **tool call** with a JSON Schema — the API enforces the shape, so I get a structured object back instead of parsing prose.
- **No validation of the parsed result.** Even with a tool call, I don't want a `string` where I expected an enum to leak into downstream code. Added a `zod` schema that mirrors the tool schema and `.parse()`s the tool input. Belt and braces, but cheap.
- **`max_tokens: 100` was way too low.** A headline + 160-char description + 3 bullets + tag + tool-call overhead doesn't fit. The model would get cut off mid-JSON, which is probably why it "worked sometimes". Bumped to 1024.
- **No system prompt.** The instructions were crammed into the user message, which mixes the *rules* (persistent) with the *input* (per-product). Moved all the style/format rules into a system prompt; the user message is now just `Product: ... Specs: ...`.
- **`processBatch` ran serially in a `for` loop.** Three sequential API calls for independent inputs is wasted wall time. Switched to `Promise.all` with per-item try/catch so one bad product doesn't kill the whole batch. Results are a discriminated union (`{ status: "ok", ... } | { status: "error", ... }`) so the caller can handle partial failures.
- **No retries on transient errors.** The SDK has this built in — added `maxRetries: 3` on the client. Free win.
- **No check for the API key.** If `ANTHROPIC_API_KEY` isn't set, the SDK throws a confusing error deep in the stack. Added an early check in `main()` with a clear message and `exit(1)`.
- **`tool_choice` wasn't forced.** Without `tool_choice: { type: "tool", name: "..." }` the model *can* decide to reply with text instead of calling the tool. Forcing it removes that whole failure mode.

## The system prompt, and why it looks like that

```
You are a marketing copywriter for a specialist retailer of thermal imaging,
night vision, and precision optics equipment (hunting, wildlife observation,
security, outdoor professionals).

Turn product specs into crisp, benefit-led marketing copy. Always respond by
calling the emit_product_copy tool.

Style:
- Lead with the benefit, not the spec. "Spot game at 1800m in full darkness"
  beats "1800m laser rangefinder".
- Confident and specific. Avoid filler like "cutting-edge", "state-of-the-art",
  "revolutionary".
- No emoji, no exclamation marks, no ALL CAPS.
- Don't invent features that aren't in the specs.

Hard limits (these are enforced programmatically — exceeding them will reject
your output):
- headline: max 60 characters — aim for 50 to leave headroom
- description: max 160 characters — aim for 140 to leave headroom
- bulletPoints: exactly 3 items, each roughly 3-8 words
- tag: exactly one of "thermal", "night-vision", "optics", "accessory"

Count characters carefully. It is better to be short than to exceed the limit.

Tag guidance: a device that combines categories (e.g. thermal with a built-in
rangefinder) should be tagged by its primary function.
```

A few deliberate choices in there:

- **Context about the domain.** "Marketing copywriter for thermal/night vision gear" gives the model a register to write in. Without it I got generic SaaS-flavoured copy.
- **A concrete example of benefit-led vs spec-led.** One example beats three adjectives. The "Spot game at 1800m…" line moved output quality more than any other edit.
- **Ban the filler words explicitly.** "Cutting-edge" and "revolutionary" were showing up in nearly every first draft. Negative examples work.
- **"Aim for 50/140 to leave headroom."** Models often land *just* over the limit when you give them the exact number. Asking for the soft target and telling them the hard limit is enforced gave me consistently compliant output.
- **"It is better to be short than to exceed the limit."** Resolves the ambiguity when the model has to choose between trimming and going over.
- **Tag guidance for edge cases.** The Pulsar Axion is both thermal and has a rangefinder — without guidance the model flip-flopped between `thermal` and `optics`. One line fixed it.

## Things I tried that didn't work

- **First pass: free-form JSON + regex to strip ```` ``` ```` fences.** Worked most of the time, failed maybe 1 in 10 runs on malformed JSON or extra commentary. Tool use with a schema is strictly better — not sure why I didn't start there.
- **Tried `max_tokens: 512` first.** Still got truncated bullet points occasionally on the longer product. 1024 is overkill but the cost difference is negligible for this use case and the reliability is worth it.
- **Tried putting character limits as `"max 60 chars"` without the "aim for 50" hint.** Model consistently produced 58-62 char headlines, occasionally 61. Soft target + hard limit framing fixed it.
- **Considered a Zod `.refine()` to enforce the character limits as a validation step and retry on failure.** Decided against it for this size of task — the tool schema's `maxLength` plus the prompt guidance is catching it in practice, and a retry loop felt like over-engineering for three products. Would add it if this were running at scale.

## What I'd do differently with more time

- **Evals.** Right now I eyeballed ~10 runs across the three products and they looked good. For anything real I'd want a small eval set (maybe 20-30 products across all four tags) scoring character-limit compliance, tag correctness, and a rubric for "benefit-led vs spec-dump". Would let me change the prompt and actually know if it got better.
- **Structured error handling with retries on validation failures.** If the Zod parse fails (hasn't happened yet, but it could), currently the whole item errors. A cleaner version would retry once with the validation error fed back to the model.
- **Streaming for interactive use.** Not needed for batch, but if this fed into a CMS where a human is waiting, streaming the tool-call deltas would feel snappier.
- **Observability.** Log token usage per call, `stop_reason`, which items failed. For a batch of 3 it's fine; for a batch of 3000 you want to know the 2% failure mode.
- **Prompt caching.** The system prompt is static and decent-sized — caching it would cut costs meaningfully on large batches.
- **Extract the prompt and tool schema into their own files.** At ~30 lines of prompt it's still readable inline, but it'll grow.

## Time spent

- Reading the task, understanding the file, listing issues: **~15 min**
- First pass fix (JSON parsing, typo, batch parallelism): **~20 min**
- Switching to tool use and the Zod schema: **~15 min**
- Iterating on the system prompt: **~35 min**
- Write-up: **~20 min**

Total: roughly **1h 45m**.

## Setup

Install dependencies:

```bash
npm install
```

Configure environment variables:

Create a `.env` file in the project root:

```env
ANTHROPIC_API_KEY=your_anthropic_api_key
```

---

## Running the project

```bash
npm start
```

This runs:

```bash
tsx -r dotenv/config product-describer.ts
```

So it will:

* load environment variables from `.env`
* execute `product-describer.ts`

---

## Package scripts

```json
"scripts": {
  "start": "tsx -r dotenv/config product-describer.ts"
}
```

---

## Dependencies

### Runtime dependencies

* `@anthropic-ai/sdk`
* `dotenv`
* `zod`

### Dev dependencies

* `@types/node`
* `tsx`
* `typescript`

---

## Notes

* Run `npm install` before starting the project.
* Make sure `ANTHROPIC_API_KEY` is present in `.env`.
* Start the project with `npm start`.
