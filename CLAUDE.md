# Lanternhold

Read `docs/HANDOFF.md` first. It covers where the code lives, the release steps and house rules.

All Lanternhold work (game, wiki, AWS backend, promotion, itch.io, player feedback) happens in John's Claude project **Lanternhold**, not in the Born 2 Game project. Keep `docs/HANDOFF.md` current when something lasting changes.

- Ship changes bundled: collect John's asks into one numbered release (see PATCH_NOTES in `lanternhold/ui.js`), test together, ship once with one summary. Only urgent fixes ship alone.
- Before each release run `python3 lanternhold/stamp.py`; check the wiki with `node lanternhold-wiki/build.js && rm -rf lanternhold-wiki/out`.
- Before each release also run `sh tests/run.sh --ui` (edge-case sweep) and `node tests/landed.js --pr <release PR>` (every bundled PR really landed). When a player finds a new kind of bug, add a case to `tests/`.
- Merging to `main` publishes the live site. AWS (infra/) changes deploy separately and need John's go.
