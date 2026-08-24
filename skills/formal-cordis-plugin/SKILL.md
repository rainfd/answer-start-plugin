# Formalize a Dynamic Cordis Plugin

## Goal

Convert a validated `cordis_define`/`cordis_run` plugin into a persistent DSH plugin without losing behavior.

## Required workflow

1. **Inspect the target**
   - Read the exact current Package source with `cordis_inspect_self(pluginId, packageId)`.
   - Identify whether the feature is Host, Client, or both.
   - Query the real Services, Events, Builtins, and Slots before rewriting the source.

2. **Preserve the proven behavior**
   - Copy the current successful Package behavior, not an earlier failed version.
   - Keep lifecycle cleanup for every style, Slot registration, listener, timer, and RPC.
   - Remove temporary diagnostics and audit Tools from the production package; move them into tests.

3. **Create a persistent package**
   - Put the package in its own Git repository or the DSH source workspace.
   - Provide the package manifest, formal Host/Client entrypoints, and the build output expected by the DSH loader.
   - Register the package through the intended Profile/Bundle composition; do not rely on a dynamic Package ID.
   - Do not edit a shipped preset. For a user preset, copy it into the user preset root before changing its composition.

4. **Validate composition before claiming success**
   - Run the composition mount check (`standingKeyFor(id)` where the roster service is available).
   - Confirm every package resolves, every configured row activates, and no Service is accidentally published in the process-global realm.
   - Confirm the Client entry is discoverable by the loader and its built artifact exists.

5. **Test in layers**
   - **Static test:** manifest, exports, entrypoint syntax, and required Slot identifiers.
   - **Lifecycle test:** missing optional dependencies no-op safely; registration and styles are disposed on stop/update.
   - **Behavior test:** multiple answers map to their own first assistant body, never to `turn-tail` or the next turn.
   - **Real browser test:** load the built package in DSH Web, click every button in a multi-answer conversation, measure the actual scroll container, and assert the selected node is the current answer's first body node.

6. **Only then activate**
   - Start the persistent package in a fresh DSH process/profile.
   - Verify load, use, and expected behavior after restart.
   - Keep the dynamic Package available only as a rollback/reference until the persistent package passes the browser test.

## Hard acceptance criteria

A conversion is not complete if it only reports `cordis_run: completed successfully`. It must also prove:

- the persistent composition loads;
- the browser Client activates;
- the UI control is present;
- a multi-answer test passes for every answer;
- the target is the first `assistant-step` of the same turn;
- the scroll operation affects the real conversation scrollport;
- no target is closer to the next turn;
- unloading removes the plugin's effects.

## Failure handling

- If Host or Client activation fails, inspect the exact failed Package diagnostics before defining a correction.
- If an audit is empty, malformed, or only validates rendering, treat it as unverified and fix the test harness.
- If a test passes by targeting a tail/action node, reject the test and strengthen the target-kind assertion.
- Never claim a persistent install when the code only exists in a dynamic current process.

## Current feature-specific invariant

For the answer-start button, resolve the button's containing chat anchor, find the preceding user row, select the first `assistant-step` before that turn's `turn-tail`, and scroll the nearest actually scrollable ancestor to that node with a 16px top margin.
