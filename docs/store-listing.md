# Flies — English App Store draft

## Name

Flies

## Subtitle

One fly. 166,700 neurons.

## Promotional text

What does a ball look like to a fruit fly? See the light reaching each eye, then rewind a few seconds of activity in its simulated nervous system.

## Description

Drop a grain of sugar in front of a fruit fly. Will it stop for a taste?

Try something bitter. Brush its back with a feather, stir the air or send a ball past its eyes. You choose what the fly encounters. Its simulated nervous system supplies the movement commands. Sometimes it just keeps walking.

Slide closer. At Inside, the body turns to glass and you can watch activity spread through the nervous system. Tap a nerve to follow it as the fly walks. In Focus, step through the layers of the brain and nerve cord. At Eyes, two maps show the light reaching the facets of each compound eye.

The Trace keeps the last few seconds in view. Look above the line for your tools and changes in sensation, and below it for what the fly did. Rewind to see which groups of neurons fired. The fly carries on in the background.

Start at a lab bench. Take the fly out to a garden table or watch it explore a windowsill. Turn the light down to dusk. Leave the fly alone and the controls slip away.

Flies is silent. The simulation runs on your device, with 166,700 simplified neurons wired from a fruit fly’s mapped connections. The app models hunger, sleep pressure and background visual activity separately. A body reflex helps keep the wings beating after take-off. About explains how the model works and where it falls short.

Connectome and anatomy adapted from the FlyEM male CNS project, HHMI Janelia Research Campus and collaborators (CC BY 4.0). Full credits and licences are in About.

## Keywords

fruit fly,connectome,neuroscience,simulation,biology,brain,insect,vision,nature,quiet

## What's new

Pick a structure in the brain or nerve cord. Follow it as the fly moves, turn it around, then open Rewind to see its recent activity. The eye maps open only when you choose Eyes.

## Price and availability

Set the US price to **$0.99** in App Store Connect. Confirm territories and local pricing before submission.

| Edition | Worlds |
| --- | --- |
| iPhone and iPad | Lab bench, Garden table, Windowsill and Café table |
| Apple TV | Lab bench, Garden table and Windowsill |
| Free web edition | Lab bench |

Leave Café table out of Apple TV materials unless a 30-minute run starting hot holds at least 30 fps at the shipping picture quality. Keep web captures separate from the paid apps.

## URLs and contact fields

| Field | Owner to supply |
| --- | --- |
| Support URL | <support URL> |
| Marketing URL | <marketing URL> |
| Privacy policy URL | <privacy policy URL> |
| App Review contact | <review contact name>, <contact email>, <review contact phone with country code> |

## App Review notes

Open Flies to meet one simulated fruit fly. No sign-in, demo credentials or in-app purchases are needed. The app bundles its brain data. It is silent by design.

On iPhone or iPad, drag with one finger to turn the camera. Tap a tool in the Tray, then tap the world to drop sugar or bitter food or send the ball. Hold to stroke with Feather or blow with Air. Move the Fader up to Inside and Focus, or down through Place to the Shelf. Tap a structure to follow it, pinch to magnify it and tap empty space to return. Tap the eye to open Eyes. Open the Trace above the tools to rewind the recording.

On Apple TV, press left or right to choose a tool and the centre to use it. Hold the centre for Feather or Air. Press up to go closer, down to pull back. In Focus, press left or right to inspect a structure or up again to open Eyes. Play/Pause opens rewind and returns to the live view. Back leaves the selected structure first. From Inside, Focus or Eyes it returns to Fly. Back from Fly opens the Shelf.

Rewind shows recorded signals while the scene continues. The fly may respond differently on each attempt. The Shelf has the world selector, light control and About, including credits and licences.

## Submission checks

- Replace the contact and URL placeholders, publish the completed policy and supply its text for Apple TV. Reconcile the signed builds with the [questionnaire draft](app-store-answers.md).
- Use the update text only for a subsequent version. Check [Apple’s version fields](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information/) and verify the review instructions on the submitted builds. Add steps for any optional iCloud or WeatherKit features enabled there.
- Run `npm run store:shots -- --list` to inspect the set. After integration, run `npm run store:shots -- --out /tmp/flies-release --verify` with a fresh external directory. Inspect the PNGs against the shipping layouts. Keep the JSON records for review. These are fixed-step browser captures of the game, with simulated screen insets and the TV layout. They provide no hardware or usability measurements.
- Check [Apple’s screenshot specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/) before upload. Use portrait iPhone, landscape iPad and the two TV sizes. Upload just the approved PNGs.
