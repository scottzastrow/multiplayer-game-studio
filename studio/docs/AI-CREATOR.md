# AI Creator revisions and isolated tests

On `feat/ai-creator-adjuncts`, following Studio `c6f0da7` and Engine
`9d272ce`, Creator still uses kit 0.6.0 and the unchanged companion API 1.
No migration or new Engine capability is required.

- `src/creator.js` owns the active target and a five-entry revision history.
  A pending response belongs to one editor instance, level and request.
  Closing the draft, switching games or stopping aborts the request. A
  conflicting Inspector edit blocks applying the stale draft.
- `extensions/creator-draft.js` prioritizes selected and bound references,
  checks the whole proposed set before Apply, and runs a separate constrained
  session for synthetic frames. The game never loads a native JS module from
  the user. The simulation covers just one file and a short sample.
- `extensions/creator-generation.mjs` bounds revision inputs before quota
  reservation. The client sends at most 32 zone and 32 image IDs, and two
  earlier requests of 600 characters each. A revision may include up to 8 KiB
  of source and 16 KiB of declaration JSON. The hosted request body is limited
  to 64,000 bytes and serialized provider input to 48,000 bytes. Keep the
  existing smaller limit for ordinary help. Simulated replies and transient
  requests never enter the Assistance messages table. No AI credentials are
  needed for the checks.

Run `npm run studio:creator:test` and `npm run studio:assistance:test`.
The handoff tests include the Creator suite. For browser verification use a
disposable hosted workspace, a mock identity and a simulated provider. Revise
a per-second score, undo the draft, apply it twice, override points in
Inspector, save, reopen, play and inspect the downloaded game ZIP for one
script with the correct settings. Check a wrong ID, a missing capability,
Stop and conflicting Inspector edits. Simulated replies do not establish
provider quality or multiplayer acceptance.
