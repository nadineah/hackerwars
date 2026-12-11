## Findings

1. **High — Target permissions can be applied to unrelated selectors.**  
   [scope.ts](/C:/dev/whimsyweb/src/engine/scope.ts:132), [cssPolicy.ts](/C:/dev/whimsyweb/src/engine/cssPolicy.ts:75), [ops.ts](/C:/dev/whimsyweb/src/engine/ops.ts:111)

   For “hide Shorts,” a rule such as `#shorts, #checkout { display:none }` passes the target test because it checks the entire selector list for a substring. The same problem occurs with selectors such as `body:has(#shorts) #checkout`, and a group can pass because an ancestor selector or its label contains the target word. The resulting saved CSS can hide or move unrelated controls.

   Check every selector independently and bind permission to the selector’s **subject**, using parsed selector structure and verified scene targets. Reject structural rules where the subject cannot be resolved confidently. Add tests for selector lists, relational pseudo-classes, attributes, and ancestor names.

   I disagree with [DECISIONS.md](/C:/dev/whimsyweb/docs/engine/DECISIONS.md)’s decision 7 insofar as it describes the current keyword binding as conservative enforcement. Substring matching model-controlled selector text does not establish that the affected element is the named target.

2. **High — Keyframes bypass layout and hide policy.**  
   [cssPolicy.ts](/C:/dev/whimsyweb/src/engine/cssPolicy.ts:69), [validate.ts](/C:/dev/whimsyweb/src/shared/validate.ts:48), [scope.ts](/C:/dev/whimsyweb/src/engine/scope.ts:182)

   `checkCss` skips keyframe rules, while the sanitizer allows them and `animation` is classified as style on a non-broad selector. A styling-only request can therefore emit `@keyframes vanish { to { visibility:hidden } } #checkout { animation:vanish 1s forwards }`, or animate `transform`, dimensions, or other structural properties. The effect can start after the immediate quality check.

   Validate declarations inside keyframes against the capability of every selector using the animation, or prohibit structural properties in engine keyframes. Account for animation shorthands and delayed or infinite animations.

3. **High — Screenshot masking fails open at traversal limits.**  
   [engineCalls.ts](/C:/dev/whimsyweb/src/content/engineCalls.ts:45), [engineCalls.ts](/C:/dev/whimsyweb/src/content/engineCalls.ts:85)

   `rootsOf` stops discovering shadow roots after 20,000 elements or 400 roots and stops descending frames after two levels, but returns no indication that discovery was incomplete. `privateShowing` accepts an accessible same-origin frame even when its document was not traversed. A visible password or ordinary typed field in an undiscovered shadow root or third-level frame can therefore be captured and sent to the designer or reviewer without detection or masking.

   Return a completeness flag and refuse screenshots whenever a traversal limit is reached or an accessible visible frame cannot be traversed. Test nested frames and roots beyond both limits in a real browser.

   This also contradicts the guarantee in decision 14 of [DECISIONS.md](/C:/dev/whimsyweb/docs/engine/DECISIONS.md) that a screenshot is refused when showing content cannot be checked.

4. **High — The ornament exception can alter a site’s existing pseudo-elements.**  
   [cssPolicy.ts](/C:/dev/whimsyweb/src/engine/cssPolicy.ts:82)

   Any `::before` or `::after` rule with one `position:absolute` declaration is treated as an engine ornament, even when it addresses an existing site pseudo-element. For example, `.required::before { position:absolute; content:none; width:0 }` can remove a site’s required-field indicator without hide permission. Multiple `position` declarations can also satisfy the absolute check while a later declaration controls the actual position.

   Do not infer ownership from a pseudo-element selector. Restrict the exception to engine-owned decoration targets, or apply normal site-part restrictions to custom CSS pseudo-elements. Evaluate the effective declaration after cascade and importance.

5. **High — The document check is not atomic with commit.**  
   [index.ts](/C:/dev/whimsyweb/src/background/index.ts:1217), [index.ts](/C:/dev/whimsyweb/src/background/index.ts:1223), [index.ts](/C:/dev/whimsyweb/src/background/index.ts:1347)

   The session checks `still()` before `pageTargets` and before waiting for the storage queue. If the tab navigates while either await is pending, the queued callback can still save the design for the old document. This is particularly visible when another queued write is slow. Also, [engineCalls.ts](/C:/dev/whimsyweb/src/content/engineCalls.ts:19) excludes the URL fragment, so hash-routed SPA navigation is not detected.

   Recheck the bound document immediately before the commit within the queued operation, include fragment navigation where it identifies a route, and test navigation while the queue is blocked. A page-to-worker navigation signal or generation token can reduce the remaining check-to-write race.

6. **Medium — Stop can leave newly stored artwork behind.**  
   [orchestrator.ts](/C:/dev/whimsyweb/src/engine/orchestrator.ts:337), [orchestrator.ts](/C:/dev/whimsyweb/src/engine/orchestrator.ts:350), [index.ts](/C:/dev/whimsyweb/src/background/index.ts:1109), [index.ts](/C:/dev/whimsyweb/src/background/index.ts:1434)

   Artwork is written to local storage during the session. If Stop occurs while `host.picture` or `storeArt` is pending, execution can still store one or more records before the next `stopped()` check. A cancelled session does not reach the successful commit’s garbage collection. The painted-picture path likewise waits for a paid, non-cancellable operation and stores its result after Stop.

   Track records created by each session, check cancellation after each awaited operation and before the next side effect, and clean unreferenced session records in the session’s finalization path. Keep accounting for a painting that the provider may already have billed.

7. **Medium — Gemini settlement can release the hold after a billed response.**  
   [ai.ts](/C:/dev/whimsyweb/server/src/core/ai.ts:108), [ai.ts](/C:/dev/whimsyweb/server/src/core/ai.ts:313)

   After Google returns a successful response, JSON parse failure is converted to `Broke(worst)`, but an exception from starting or writing the downstream response is not. `paid` then settles a generic exception at zero, even though Google has already answered and may bill the server. A disconnected client at that point can therefore leave provider spend outside the user and daily accounting.

   Once a successful upstream response is received, preserve either its parsed cost or the reserved worst case across **all** downstream failures. Test a throwing/disconnected output after upstream success.

8. **Medium — Scene construction can become expensive on large pages.**  
   [scene.ts](/C:/dev/whimsyweb/src/content/scene.ts:171), [scene.ts](/C:/dev/whimsyweb/src/content/scene.ts:207)

   Each scene walks and measures page elements, then runs a full `document.querySelectorAll` for every distinct candidate selector. The latter is materialized before `slice(0, 999)`, so the slice does not bound selector evaluation or allocation. Preview builds another scene after each batch. A large page with many distinct groups can produce long content-script tasks and repeated large allocations.

   Bound the number of candidates before querying, avoid materializing complete matches when only a threshold is needed, and yield or use incremental work between bounded chunks. Measure with a large real-browser fixture rather than jsdom alone.

9. **Medium — Saved group selectors can expand beyond the checked elements.**  
   [scene.ts](/C:/dev/whimsyweb/src/content/scene.ts:207), [draft.ts](/C:/dev/whimsyweb/src/engine/draft.ts:161)

   Breadth is checked when the scene is built, but the saved edit retains a live selector. On an SPA, later matching elements can appear after preview and receive a hide or layout edit without being included in the original check; a site-wide design can also apply that selector on other pages with different semantics.

   For structural edits, persist a narrowly verified target strategy and revalidate match count and identity before application, including on subsequent pages and DOM changes. Refuse or disable a structural edit when its selector broadens unexpectedly.

10. **Low — Concurrent ledger writes can lose sessions.**  
    [ledger.ts](/C:/dev/whimsyweb/src/engine/ledger.ts:194)

    `saveLedger` performs an unqueued read-modify-write. Two sessions finishing together can both read the same list and overwrite one another’s appended record. This makes cost and benchmark reporting incomplete, especially in the two-tab case.

    Serialize ledger updates through a shared queue or store each session under its own key and aggregate on read.

## Coverage and limits

This was a **partial review**, not a complete audit of the requested scope. I inspected the current implementations or relevant portions of `scope.ts`, `cssPolicy.ts`, `ops.ts`, `draft.ts`, `orchestrator.ts`, `ledger.ts`, `providers/gemini.ts`, `content/engineCalls.ts`, `content/scene.ts`, `background/engineHost.ts`, the engine commit and artwork paths in `background/index.ts`, `server/src/core/ai.ts`, and the shared CSS sanitizer. I read the available output of the specification and engine documents, but the combined specification output was truncated, so I cannot claim to have read the entire specification. I did not run tests or modify files.

I did **not** complete review of the remaining `src/engine/**` modules and provider adapters; `content/quality.ts`, `drafting.ts`, and engine changes in `content/index.ts`; `background/providers.ts`; `sandbox/main.ts`; `offscreen/main.ts`; `shared/secrets.ts`, `storage.ts`, and `types.ts`; `sidepanel/EngineSettings.tsx`; `server/src/core/money.ts` and `server/src/index.ts`; the specified scripts; or the `tests/engine-*.test.ts` files. The findings above should not be interpreted as a clean result for those areas.