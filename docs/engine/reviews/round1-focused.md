## Findings

1. **High — Layout and hide capabilities are granted site-wide by keyword.**  
   [src/engine/scope.ts](/C:/dev/whimsyweb/src/engine/scope.ts:42), [src/engine/ops.ts](/C:/dev/whimsyweb/src/engine/ops.ts:86)  
   Asking “hide Shorts” sets `hide: true` for the entire session. The model can then hide any known group or use custom CSS to hide unrelated elements. Likewise, “move the sidebar right” grants layout changes across the site. Negated requests such as “do not hide navigation” also match the keyword. A prompt-injected page or reviewer can steer the model toward exercising those broad capabilities. **Impact:** the trusted boundary does not enforce the requested target or constraint. Bind structural permissions to explicitly authorized targets and operations, and handle negation; reject structural changes outside that scope.

   I disagree with decision 7 in [DECISIONS.md](/C:/dev/whimsyweb/docs/engine/DECISIONS.md): keyword rules can be a conservative classifier, but the current global booleans do not implement the documented targeted authorization.

2. **High — Custom CSS can change layout through existing CSS variables.**  
   [src/engine/scope.ts](/C:/dev/whimsyweb/src/engine/scope.ts:76), [src/engine/cssPolicy.ts](/C:/dev/whimsyweb/src/engine/cssPolicy.ts:85)  
   Custom properties fall through to `style`. On a site using `width: var(--sidebar-width)`, a model can submit `.sidebar { --sidebar-width: 0px }` without layout permission. Similar variables can control visibility, stacking, or pointer behavior. The property classifier sees only the variable assignment, not its use. Quality checks are limited to sampled visible elements and cannot enforce the capability on all states. Reject arbitrary custom-property writes unless their effects are known, or restrict them to extension-owned variables with fixed visual-only consumers.

3. **High — Sessions are bound to an origin, not the document that was inspected.**  
   [src/background/engineHost.ts](/C:/dev/whimsyweb/src/background/engineHost.ts:65), [src/background/index.ts](/C:/dev/whimsyweb/src/background/index.ts:1223)  
   Start a session on `/products`, let it preview, then navigate the same tab to `/account` on the same origin while the model is thinking. `tabNow()` still accepts the tab; subsequent scene reads, previews, and potentially screenshots operate on the new document. The commit path also does not verify the original document identity. A reload or same-origin SPA navigation has the same issue. **Impact:** data from an unintended page can reach the provider, and a draft can be applied or saved after its inspected page is gone. Bind every call and the final commit to a document/navigation identity, invalidate on navigation—including relevant SPA route changes—and terminate the session.

4. **High — Screenshot masking misses frames and shadow DOM.**  
   [src/content/engineCalls.ts](/C:/dev/whimsyweb/src/content/engineCalls.ts:31), [src/content/engineCalls.ts](/C:/dev/whimsyweb/src/content/engineCalls.ts:34)  
   The mask stylesheet and `querySelectorAll` operate only in the top document. A visible payment field inside a cross-origin iframe, or a password/input inside a shadow root, is neither detected nor masked, yet `captureVisibleTab` includes its pixels. The designer’s screenshot tool does not require reviewer consent. **Impact:** typed secrets can be sent to a provider despite the stated masking and sensitive-field guarantees. Inspect and mask every accessible frame and shadow root; refuse capture where visible embedded content cannot be inspected or reliably masked.

5. **High — Hand edits to engine-owned elements can be overwritten during a session.**  
   [src/background/index.ts](/C:/dev/whimsyweb/src/background/index.ts:1251), [src/background/index.ts](/C:/dev/whimsyweb/src/background/index.ts:1260)  
   Begin a refinement, then use Edit Mode to change an element whose edit ID belonged to the engine at session start. At commit, every ID in `ownAtStart` is filtered out of the latest edits, including the newly changed hand edit, and the session’s compiled version replaces it. Capturing a separate undo version does not preserve the hand edit in the current result. Reconcile the final draft against the latest saved edits, comparing each engine-owned edit to its starting value; preserve changed or deleted hand edits and resolve collisions explicitly.

6. **High — Image generation is outside the session budget and ledger.**  
   [src/engine/orchestrator.ts](/C:/dev/whimsyweb/src/engine/orchestrator.ts:518), [src/background/index.ts](/C:/dev/whimsyweb/src/background/index.ts:1114)  
   When raster generation is enabled, the designer can call `paint_picture` repeatedly. Those calls neither reserve nor settle `Budget`, and do not create session request records. A session with a small dollar limit can therefore spend beyond it while the displayed ledger omits that cost. Reserve a conservative image cost before each call, settle actual or worst-case cost afterward, and include it in the session ledger.

7. **Medium — “Worst-case” token reservation is not a hard spending limit.**  
   [src/engine/ledger.ts](/C:/dev/whimsyweb/src/engine/ledger.ts:171), [src/engine/providers/gemini.ts](/C:/dev/whimsyweb/src/engine/providers/gemini.ts:75)  
   `chars / 2.5` and 2,600 tokens per image are estimates, not upper bounds for arbitrary text and image inputs. Actual usage can exceed the reserved amount, and `settle` accepts that overrun. Additionally, missing Gemini usage fields become zero, so a successful response without usage can be recorded as free rather than settling at the reservation. Use a provider-supported token count or defensible upper bounds, account for image dimensions and model rules, and treat missing usage as unknown. Report the limit as an estimate if a hard bound cannot be enforced.

8. **Medium — Gemini response-body failures release the server hold at zero cost.**  
   [server/src/core/ai.ts](/C:/dev/whimsyweb/server/src/core/ai.ts:109), [server/src/core/ai.ts](/C:/dev/whimsyweb/server/src/core/ai.ts:314)  
   If Google returns HTTP 200 but the connection fails while `res.json()` reads the body, the exception is not converted to `Broke`. `paid` settles the hold at zero even though Google may have processed and billed the request. Missing usage metadata similarly produces zero token cost. Settle these indeterminate successful-response failures conservatively, and distinguish absent usage from a legitimate zero-token report.

9. **Medium — The pseudo-element exception permits structural changes without layout permission.**  
   [src/engine/cssPolicy.ts](/C:/dev/whimsyweb/src/engine/cssPolicy.ts:82)  
   A rule such as `.item::before { content: "large content"; position: static; width: 900px }` is treated as an engine-owned decoration even if the site already uses that pseudo-element. The exception allows layout properties without requiring absolute positioning or decoration capability. It can add in-flow content or replace a site’s existing pseudo-element, moving or obscuring content. Permit pseudo-element placement only for explicitly owned decorations, enforce out-of-flow positioning and non-interactivity, and avoid overwriting existing site pseudo-elements.

10. **Medium — Decoration keyword detection is broken for refinements.**  
    [src/engine/scope.ts](/C:/dev/whimsyweb/src/engine/scope.ts:39)  
    The regular expression contains literal control characters where word boundaries appear intended, and `w*` instead of `\w*`. For an existing design, a request such as “decorate it with ornaments” can therefore leave `decorate` false unless it independently matches the add-element expression. The engine refuses the requested artwork. Correct the expression and cover refinement requests with tests.

11. **Medium — Sandbox memory exhaustion has no enforceable containment.**  
    [src/sandbox/main.ts](/C:/dev/whimsyweb/src/sandbox/main.ts:65), [src/engine/kit.ts](/C:/dev/whimsyweb/src/engine/kit.ts)  
    Model code can allocate aggressively before the wall-clock timer fires. Terminating a worker after a timeout does not impose a heap ceiling, and the documentation’s assertion that only the sandbox frame is affected is not guaranteed by this implementation. **Impact:** a malicious or accidental allocation can exhaust browser-process or system memory and disrupt the extension or browser. Use an execution environment with an enforceable memory limit, or disable arbitrary computation until such a boundary is available.

    I disagree with decision 8 in [DECISIONS.md](/C:/dev/whimsyweb/docs/engine/DECISIONS.md) insofar as the sandbox page and worker are treated as sufficient resource isolation. They provide useful privilege and timeout boundaries, but they do not satisfy the specification’s memory cap.

12. **Low — Failed or cancelled requests are omitted from displayed spending totals.**  
    [src/engine/ledger.ts](/C:/dev/whimsyweb/src/engine/ledger.ts:137), [src/engine/orchestrator.ts](/C:/dev/whimsyweb/src/engine/orchestrator.ts:226)  
    The budget conservatively settles an interrupted request at its reservation, but its ledger record has `usd: null`; `totalsOf` adds zero. The displayed total and CSV can therefore show substantially less than the amount used to enforce the budget. Record the conservative charge separately from reported actual cost and display both with uncertainty.

The review is **not complete across every requested file and test**. These findings are based on static inspection; I did not run a browser, live-provider calls, or tests, and I did not modify files. In particular, the remaining adapter wire-format details, SVG sanitization, and all classic-pipeline compatibility paths need a further pass before treating this as a complete round-one audit.