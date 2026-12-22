"""Halve the published float model: weights kept as float16, computed as float32,
so it runs on any browser GPU or CPU. usage: shrink.py in.onnx out.onnx"""
import sys, numpy as np, onnx
from onnx import numpy_helper as nh, helper as h, TensorProto as T
m = onnx.load(sys.argv[1]); g = m.graph; casts = []
print([(i.name, [d.dim_value for d in i.type.tensor_type.shape.dim]) for i in g.input], [o.name for o in g.output], [(o.domain, o.version) for o in m.opset_import], len(g.node))
for t in list(g.initializer):
    if t.data_type == T.FLOAT and np.prod(t.dims) > 256:
        a = nh.to_array(t); assert np.abs(a).max() < 6e4, t.name
        g.initializer.remove(t); g.initializer.append(nh.from_array(a.astype(np.float16), t.name + '_h'))
        casts.append(h.make_node('Cast', [t.name + '_h'], [t.name], to=T.FLOAT))
for c in reversed(casts): g.node.insert(0, c)
del g.value_info[:]
onnx.checker.check_model(m); onnx.save(m, sys.argv[2])
