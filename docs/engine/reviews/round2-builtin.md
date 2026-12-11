codex
The new Gemini endpoint can substantially underestimate the cost reserved for a request, allowing charges to exceed the user's available balance.

Review comment:

- [P1] Count non-image data fields in the Gemini cost hold — C:\dev\whimsyweb\server\src\core\ai.ts:275-275
  When a Gemini function call or response contains a string property named `data`, this excludes that text from the input estimate even though Google processes it as prompt content. A caller can therefore submit a large function argument or result while reserving only a small hold, then incur a charge exceeding the available balance. Exclude only the base64 payload inside a validated image attachment, not every property named `data`.
The new Gemini endpoint can substantially underestimate the cost reserved for a request, allowing charges to exceed the user's available balance.

Review comment:

- [P1] Count non-image data fields in the Gemini cost hold — C:\dev\whimsyweb\server\src\core\ai.ts:275-275
  When a Gemini function call or response contains a string property named `data`, this excludes that text from the input estimate even though Google processes it as prompt content. A caller can therefore submit a large function argument or result while reserving only a small hold, then incur a charge exceeding the available balance. Exclude only the base64 payload inside a validated image attachment, not every property named `data`.
EXIT 0
