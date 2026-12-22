#!/usr/bin/env python3
"""Fetch the two models and store their weights at half precision.

    pip install onnx numpy && python3 models.py

midas.onnx   depth from one photo      MiDaS v2.1 small, MIT
u2netp.onnx  cut the subject out       U2-Net (small), Apache 2.0

The weights become float16 with a Cast back to float32 in front of each one, so
the download halves while the arithmetic stays float32. They are not committed:
the hash below pins exactly what is fetched.
"""
import hashlib, io, os, urllib.request
import numpy as np, onnx
from onnx import TensorProto, helper, numpy_helper

SOURCES = {
    'midas': ('https://github.com/isl-org/MiDaS/releases/download/v2_1/model-small.onnx',
              '2d8c6cb8f415229daf1eb041024208e2608c9f98e17c81cc7c6ecb449c56fd58'),
    'u2netp': ('https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx',
               '309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8'),
}
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'models')


def halve(model):
    g, casts = model.graph, []
    for init in list(g.initializer):
        a = numpy_helper.to_array(init)
        if a.dtype != np.float32 or a.size < 256:
            continue
        g.initializer.remove(init)
        half = np.clip(a, -65504, 65504).astype(np.float16)
        g.initializer.append(numpy_helper.from_array(half, init.name + '_h'))
        casts.append(helper.make_node('Cast', [init.name + '_h'], [init.name], to=TensorProto.FLOAT))
        for i in [i for i in g.input if i.name == init.name]:
            g.input.remove(i)
    nodes = list(g.node)
    del g.node[:]
    g.node.extend(casts + nodes)
    return model


os.makedirs(OUT, exist_ok=True)
for name, (url, want) in SOURCES.items():
    dst = os.path.join(OUT, name + '.onnx')
    if os.path.exists(dst):
        print(name, 'already there')
        continue
    data = urllib.request.urlopen(url, timeout=120).read()
    got = hashlib.sha256(data).hexdigest()
    if got != want:
        raise SystemExit('%s: expected sha256 %s, got %s' % (name, want, got))
    onnx.save(halve(onnx.load(io.BytesIO(data))), dst)
    print(name, os.path.getsize(dst) // 1024, 'KB')
