"""Rebuild the rounded glass rim with Blender 5 in background mode."""
import json
import math
from pathlib import Path

import bpy

vertices = []
faces = []
# Four loops form the front, outside, back and inside of the rim.
for inset, depth in [(0, .034), (0, -.034), (.045, -.034), (.045, .034)]:
    for corner, (x, y) in enumerate([(1, 1), (-1, 1), (-1, -1), (1, -1)]):
        for step in range(13):
            angle = math.pi / 2 * (corner + step / 12)
            radius = .12 - inset
            vertices.append((x * 1.42 + radius * math.cos(angle),
                             y * .92 + radius * math.sin(angle), depth))

for loop in range(4):
    for i in range(52):
        a = loop * 52
        b = (loop + 1) % 4 * 52
        j = (i + 1) % 52
        faces.append((a + i, b + i, b + j, a + j))

mesh = bpy.data.meshes.new("Carrier rim")
mesh.from_pydata(vertices, [], faces)
rim = bpy.data.objects.new("Cifrado", mesh)
bpy.context.collection.objects.link(rim)
bevel = rim.modifiers.new("Polished edges", "BEVEL")
bevel.width = .012
bevel.segments = 3
evaluated = rim.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
evaluated.calc_loop_triangles()
data = {
    "positions": [round(v, 5) for vertex in evaluated.vertices for v in vertex.co],
    "indices": [v for tri in evaluated.loop_triangles for v in tri.vertices],
}
Path(__file__).with_name("rim.json").write_text(json.dumps(data, separators=(",", ":")))
