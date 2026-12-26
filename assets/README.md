# App art

Run `npm run tvos:art` to regenerate all three apps’ art after changing the fly or the Lab bench.
To review just one set outside the checkout, use
`npm run tvos:art -- --out /tmp/flies-art --only web/`. The filter matches a path prefix in this
directory. Omit it to render everything.

[The generator](../scripts/art.ts) opens [the print camera](../apps/web/src/art.ts) in headless
Chromium. It uses the game’s fly model, wing motion and Lab bench. Each image gets four samples
per pixel. The larger icons also render at twice their output dimensions to keep the compound
eyes and fine legs clear.

- The icons show the red eyes and open wings against a blue-green ground. The dark appearance
  keeps the same pose. On Apple TV the ground holds the fly’s shadow, so focus can lift the fly
  away from it. The tab icon faces forward so both eyes read at 16 pixels.
- The launch images open on the 2.5 mm fly at its starting point on the Lab bench, in fixed
  noon light. The live clock and weather can differ. iPhone and iPad crop the same square
  to fill the screen in either orientation.
- Top Shelf looks across the bench in morning light. The half-millimetre marks in the
  foreground belong to the bench’s calibration strip. Both widths share the same centre.
  The web link preview leaves room for a square crop.

| Files | Use | Pixels |
| --- | --- | --- |
| `tv-icon/<size>/1-ground.png`, `tv-icon/<size>/2-fly.png` | Back to front, opaque ground and transparent fly | 400×240, 800×480, 1280×768 |
| `top-shelf/standard/` | Top Shelf | 1920×720, 3840×1440 |
| `top-shelf/wide/` | Wide Top Shelf | 2320×720, 4640×1440 |
| `splash/` | Apple TV launch | 1920×1080, 3840×2160 |
| `ios/icon.png`, `ios/icon-dark.png` | iPhone and iPad icons | 1024×1024 |
| `ios/launch.png` | iPhone and iPad launch | 2048×2048 |
| `web/icon-192.png`, `web/icon-512.png` | Web app icons | 192×192, 512×512 |
| `web/icon-maskable-512.png` | The whole fly fits inside the central 80% diameter circle | 512×512 |
| `web/apple-touch-icon.png` | Home Screen bookmark | 180×180 |
| `web/favicon.png` | Browser tab | 64×64 |
| `web/preview.png` | Link preview | 1200×630 |

The [tvOS](../scripts/tvosAssets.ts) and [iOS](../scripts/iosAssets.ts) builds assemble the Apple
asset catalogs. The [web build](../scripts/webBuild.ts) hashes the web images and lists the install
icons in the app manifest.

## Shelf pictures

After a scene or its lighting changes, run `npm run tvos:art -- --postcards`.
This redraws the four 640×360 JPEGs in [postcards](../apps/web/src/ui/postcards/)
from fixed views of the live scenes. Use `--out /tmp/flies-postcards` to review
a set separately. The two older room fixtures keep their own pictures.
The free build includes only the Lab bench picture.

## Store captures

`npm run store:shots -- --out /tmp/flies-release --verify` builds one snapshot of the app and captures seven in-game screenshots
per device. The iPhone set is portrait (1320×2868). The three landscape sets are iPad
(2752×2064) and Apple TV (1920×1080 and 3840×2160). Add `--only web` for the separate
Lab bench web set. See [capture instructions](../docs/release-art/captures.md).
