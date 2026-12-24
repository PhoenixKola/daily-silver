# Release checks: 5.0.0

Checked on 2026-12-24 with Playwright's Chromium on Windows.

| Check | Result |
| --- | --- |
| `npm test` | 83 passed |
| `npm run smoke`, source and `SERVE_DIR=dist` | Passed: five sizes, Back, move queue, fast-forward, resume, undo, reduced motion |
| `npm run build` | Passed, including the sprite audit |
| `uat:playthrough`, `uat:victory`, `uat:offline`, `uat:visual` on `dist` | Passed with no page errors |
| Automated accessibility scan (axe-core) at 1440, 390 and 320px wide | One moderate note left: the background canvas sits outside a landmark |
| 40 consecutive loads of `dist` | 0.4 to 1.6 s each, none stalled |

Throttled phone profile (1.6 Mbps, CPU slowed 4×): ready in 4.9 s with 16 requests and 619 KB. The previous release took 7.2 to 7.5 s with 46 requests and 1394 KB.

## Not tested

- Firefox, Safari and physical phones or tablets.
- Screen readers. The automated scan cannot judge text drawn over the moving scene, which was only checked by eye.
- Sound quality. Playback runs without errors, but nobody has reviewed the mix by ear.
- Frame rate on low-end graphics hardware.
- The optional 251-species expansion.
