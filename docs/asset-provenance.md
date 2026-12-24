# Asset provenance

Generated art was made with OpenAI image generation through the project-local Codex bridge (`tools/codex-imagegen/`, ChatGPT sign-in, no API key). Codex does not report its internal image model, so none is claimed here.

| Asset | Source | Use |
| --- | --- | --- |
| `assets/art/summit/terrain-night.webp`, `terrain-dawn.webp` | Generated, processed | Battle and home scenery; the dawn version is for victory. |
| `assets/art/summit/foreground.webp` | Generated, keyed to alpha | Near layer on wide screens. |
| `assets/art/summit/moon.webp` | Generated, keyed to alpha | Moon in the sky. |
| `assets/art/summit/challenger.webp`, `rival.webp` | Generated, keyed to alpha | Opening and distant figures. Original designs, not franchise artwork. |
| `assets/art/fx/*.webp` | Generated 2026-11-15, sliced into equal cells | Shapes that `src/pres/fx.js` and `conditions.js` scale, rotate and fade. |
| `assets/art/daily-silver-mark-{96,192,512}.png` | Generated 2026-11-04 | Insignia and app icons. |
| `assets/fonts/` | Saira, SIL Open Font License 1.1 (`assets/fonts/OFL.txt`) | Interface typeface, served locally. |
| `assets/sprites/crystal/{front,back}/*.png` | Crystal-era sprites from PokéAPI's archive | Third-party franchise artwork. Files are unchanged; backdrop cleanup happens at load time. Unofficial, noncommercial. |
| Sky, aurora, snow, mist and lighting | `src/pres/shaders.js` and `src/pres/` | Drawn in code. |
| Music and effects | `src/sound.js` | Synthesized with Web Audio; no recordings or samples. |

Summit art was processed with `tools/art-key.py`, effect sheets with `tools/art-lab.mjs`. Prompts, the generation log and the style notes stay local and are git-ignored.

The earlier PNG summit and effect files were removed in 5.0. They remain in the Git history.
