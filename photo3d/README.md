# Photo3D — ordinary photos in 3D on a Meta Quest 3

A web page for the Quest browser. It works out how far away everything in a
photo is, then draws it separately for each eye (WebXR). Photos stay in the
browser's storage on the headset; the page's security policy allows no requests
to any other site. After one visit online a service worker keeps everything,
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

    cd photo3d/android && BUILD_NUMBER=2 BUILD_NAME=v2 gradle assembleDebug

This needs the Android SDK (platform 34) and `photo3d-debug.keystore` in that
folder. The key is not in the repository; the owner has it. An APK signed with
any other key will not install over the existing one.
