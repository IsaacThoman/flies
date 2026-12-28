# Capturing flies for the store

Run `npm run brain:fetch` if the packed connectome is missing. Set
`CHROMIUM_PATH` to a local Chromium if needed. Capture outside the checkout.

```sh
npm run store:shots -- --list
npm run store:shots -- --out /tmp/flies-release --verify
npm run store:shots -- --only web --out /tmp/flies-web --verify
```

Each device gets eight scenes in order. The first introduces the fly. Inside,
Eyes, Rewind, Feather and Brain show what the instrument can do. Shelf shows the
places available on that device. Dusk closes with the interface at rest.
Use `--only tv-1080/04` to repeat just the TV Rewind frame.

| Set | Pixel dimensions | Presentation |
| --- | --- | --- |
| iphone-6.9 | 1320 × 2868 | Portrait at 3× with safe areas |
| ipad-13 | 2752 × 2064 | Landscape at 2× with the split bench |
| tv-1080 | 1920 × 1080 | Remote, TV world and overlay buffers |
| tv-4k | 3840 × 2160 | Same buffers, 4K output |
| web | 1920 × 1080 | Lab bench only, requested separately |

Each fresh page uses the production renderer, body, eyes and 166,700-neuron
WASM brain. The driver selects light, framing and tools. A seeded brain runs
synchronously at a fixed 60 Hz frame cadence, with each eye sample completed
before the next step. Rewind needs an actual recorded take-off after throwing
the ball. If repeated attempts fail, the capture fails. A JSON record beside
each PNG describes the observed state. The TV shots reproduce the presentation
in Chromium and cannot establish performance on a device.

Verification repeats each shot in a new page and requires identical records,
the specified dimensions and opaque RGB. If two PNGs differ, it accepts GPU
rounding of at most three levels per channel in at most 0.01% of pixels.
A larger difference fails verification. The error reports the changed area
and a temporary folder containing both frames and their matching record.
Compare with the [art review criteria](rubric.md) at full size and thumbnail
size before uploading. Retain the approved files outside the source tree.
