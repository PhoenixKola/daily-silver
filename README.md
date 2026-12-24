# Daily Silver

An unofficial, Generation II-inspired daily Pokémon battle. Every day has one team, one summit and one official attempt against Trainer Red. It is a static site: no account, no database and no server calls during play, and it works offline after the first visit.

It uses its own browser battle engine. It is not an emulator or a ROM patch, and some mechanics are approximate (DVs and Stat Exp, exact damage rolls, move legality, some edge cases).

## Play

- **Windows:** run `PLAY-ON-WINDOWS.bat`. **macOS/Linux:** run `sh PLAY-ON-MAC-LINUX.sh`. Both need Node.js 18 or newer, fetch any missing sprites once, then open `http://localhost:4182`.
- Or start the server directly with `node tools/server.mjs`. Playing needs no `npm install`.

| Action | Control |
| --- | --- |
| Use a move | Click or tap it, or press `1` to `4` |
| Queue the next move | Choose it while the current turn is still playing |
| Fast-forward | Hold the scene, or hold `Space` |
| Skip the animation | `Esc` or the Skip button |
| Open the party | `P`, or the Party button |

The **practice lab** can undo, retry the same seed and compare moves. None of that is available in the official daily battle. Finished battles can be replayed, saved as a file or shared as an image card.

## Saves

Progress lives in the browser under `daily-silver-v1`. Saves from earlier versions still load. Clearing site storage deletes them, so export a backup from the archive first. The one-attempt rule is local and is not tamper-proof.

## Develop

```sh
npm install              # Playwright and esbuild, for checks and builds only
npm start                # unbundled source at http://localhost:4182
npm test                 # engine, planner, sprite and release tests
npm run smoke            # interface checks in a real browser at five sizes
npm run build            # sprite audit, then the bundled site in dist/
npm run uat:playthrough  # also uat:victory, uat:offline and uat:visual
```

- Set `SERVE_DIR=dist` to run the server, smoke or `uat` checks against the built site.
- Run `npm run manifest` after changing `index.html`, `src/` or `assets/`. It refreshes the offline cache version, and the release test fails without it.
- `npm run build` stops if a required sprite is missing. Upload `dist/` to any static host; Vercel serves it from this repository.

The default roster has 135 species. `node tools/expand-roster.mjs` (or the `EXPAND-TO-251` scripts) adds the rest, using only moves this engine implements.

## Layout

- `src/engine.js`, `src/data.js`: battle rules, species, scoring and saves
- `src/app.js`, `src/ui/`, `src/ui.css`: controller, sheets, result card and interface
- `src/pres/`: turn planner, director, WebGL2 stage and shaders, effects and cinematics
- `src/lab.js`, `src/recorder.js`, `src/moveinfo.js`: practice lab, replay recording, move facts
- `src/sprites.js`, `src/sound.js`: sprite cleanup, synthesized music and effects
- `tools/`, `tests/`: server, build, art and sprite tools, checks

More detail: [visual direction](docs/visual-direction.md), [asset workflow](docs/asset-workflow.md), [asset provenance](docs/asset-provenance.md) and [release checks](docs/release-signoff.md).

## Rights

Pokémon artwork belongs to Nintendo, Creatures and GAME FREAK. The sprites come from PokéAPI's public archive through `tools/download-sprites.mjs`; having access to them is not permission to redistribute them commercially. This is a noncommercial personal fan project.
