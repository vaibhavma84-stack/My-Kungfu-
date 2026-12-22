# Photo3D — ordinary photos in 3D on a Meta Quest 3

A web page for the Quest browser. It works out how far away everything in a
photo is, then draws it separately for each eye (WebXR). Photos stay in the
browser's storage on the headset; the page's security policy allows no requests
to any other site, except the wardrobe's optional online button (below). After one visit online a service worker keeps everything,
the depth model included (about 80 MB), so it opens with no signal.

| File | |
|---|---|
| `app/depth-worker.js` | runs the depth model on the GPU (WebGPU), or the CPU if the GPU fails or does not answer in 60 s |
| `app/scene.js` | depth to geometry: photo bent to its depth, cut at outlines, background filled in behind them |
| `app/app.js` | photo list, preview, headset view and controls |
| `app/sw.js` | offline copy. **Bump `V` with `APP_BUILD`** or headsets keep the old page |

Test: `node photo3d/tests/app-test.js` (Playwright; about a minute). It uses a
pretend headset, so comfort and the real Quest GPU still need trying by hand.
`GPU=1` checks the fallback from a graphics chip that never answers.

## Where the big files came from

- `app/model/depth.onnx`: Depth Anything V2 **Small** (Apache-2.0), from Qualcomm
  AI Hub's `depth_anything_v2-onnx-float.zip` v0.70.0, halved by
  `tools/shrink-model.py`. The larger Depth Anything models are non-commercial.
- `app/vendor/`: onnxruntime-web 1.31.1 (MIT), unmodified, from npm.
- `tests/person.png`: NASA portrait of Eileen Collins, public domain, from scikit-image.

## The installable Quest app

`android/` packs `app/` into an APK that serves the page to the headset's own
browser on `localhost:41873`, so nothing is hosted. Never change that port: the
browser files the photos under it. It is built by hand, not by CI:

    cd photo3d/android && BUILD_NUMBER=4 BUILD_NAME=v4 gradle assembleDebug

This needs the Android SDK (platform 34) and `photo3d-debug.keystore` in that
folder. The key is not in the repository; the owner has it. An APK signed with
any other key will not install over the existing one.

## One model from many photos

`make.js` runs it, `model-worker.js` does the work off the page: `sfm.js` finds where
each photo was taken from, `engine.js` measures depth between photos, `dense.js` joins
that with the depth model's estimate into a solid and then slides every surface point to
where the photos agree (`hone`), `paint.js` colours it. Photos that do not belong
together are refused, not forced: see `sound` in `sfm.js`.

    PHOTOS=/folder/of/photos OUT=/tmp node tests/model-test.js      # about ten minutes
    EXPECT=refuse PHOTOS=/unrelated/photos node tests/model-test.js

    node tests/model-vr-test.js                                   # seconds

Measured on computer-made people photographed from 40 places, whose true shape is
known. Full body: half the surface within 3 mm, nine tenths within 10 mm. Face close-up:
1.8 mm and 3.8 mm. Never yet measured on
a real person or run on a real headset. Known weak spots: thin things (straps,
fingers, loose hair) and gaps such as between arm and waist.

A new version must change `APP_BUILD` in `app.js` and `V` in `sw.js` together.

## The wardrobe

`wear.html` dresses a scanned person, or a plain figure. `wear/find.js` finds the head, hair,
neck and skin tone in a finished model; everything below the neck is a ready-made adult
figure, not the person's own body. `wear/dress.js` builds the figure, `form.js` is the smooth
dress form fitted clothes are cut over, `cloth.js` moves the cloth (in `cloth-worker.js`),
`fabric.js` draws the materials, `outfits.js` is the list.

`wear/tailor.js` reads a dress, top, skirt, trousers, two-piece outfit or designer's sketch out
of a picture (front and back may share one page) and suggests backs; `sew.js` sews it, `sewn.js`
holds the pieces sewn without a picture (saris, abayas, coats' scarves).

| File | |
|---|---|
| `wear/wear.js` | the page itself: settings, VR panel, importing one or many pictures |
| `wear/closet.js`, `ui.js` | wardrobe with pictures, saved looks, side by side; questions and locker screens |
| `wear/store.js` | everything kept on the headset, the locker, backup and restore |
| `wear/online.js` | the only code that goes online |
| `wear/studio.js` | backgrounds, catwalk, other models beside, photos and videos |
| `wear/match.js` | body sliders from the widths measured on a scan |

**Locker.** Locked records are sealed with AES-GCM under a random key, itself wrapped with the
password (PBKDF2, 600,000 rounds). The password is stored nowhere: forgotten means lost. A look
that wears a locked garment is locked too. Backups carry sealed records sealed, never the API keys.

**Online button.** Off until the owner enters their own Gemini or OpenAI key, kept in this
browser's storage. Each press asks first, then sends one picture of the garment alone on white.
Only `generativelanguage.googleapis.com` and `api.openai.com` are allowed in `wear.html`'s policy.
The tests use stand-ins; neither service has been tried for real.

`wear/thumbs/` holds a picture of each ready-made outfit, taken with `studio.snap`; a new outfit
needs one, named after its id.

Two things are deliberate and must stay: a see-through fabric or a lowered opacity is
always worn over a solid lining (`style` in `dress.js`), and an imported garment is always
whole cloth from bust to thigh (`FILL`, `SHORT` in `tailor.js`). There are no child figures.

`wear/files.json` lists every file for offline use. Rebuild it when files change;
the test says if it is out of step.

    node tests/wear-test.js                                       # about four minutes, three parts at a time

Never yet tried: a real person's scan, a real photograph of a dress, a real headset.

Sources: ara3d (MIT) with MakeHuman bodies and clothes (CC0) and CMU motion capture, see
`wear/data/LICENSE.txt`; MediaPipe Tasks Vision (Apache-2.0), changed only to remove its usage
logging; three.js r170 (MIT). `tests/dress.jpg` is a picture made by this app.
