# Blender --background --factory-startup --python Tools/fleet/machining.py
# Local modelling space is right-handed, Y up, engine facing -Z.
import bpy
import json
import math
from pathlib import Path

bpy.ops.wm.read_factory_settings(use_empty=True)
parts = {}

def loft(name, rings, finishes):
  count = len(rings[0])
  faces = []
  for i in range(len(rings)-1):
    for j in range(count):
      a, b = i*count+j, i*count+(j+1)%count
      faces.append([a,b,b+count,a+count])
  mesh = bpy.data.meshes.new(name)
  mesh.from_pydata([v for row in rings for v in row], [], faces)
  assert not mesh.validate()
  mesh.update()
  obj = bpy.data.objects.new(name,mesh)
  bpy.context.collection.objects.link(obj)
  for poly in mesh.polygons:
    poly.use_smooth = True
  mesh.calc_loop_triangles()
  # Split paint boundaries without interrupting the airfoil normals.
  stream, indices, table = [], [], {}
  for triangle in mesh.loop_triangles:
    finish = finishes[triangle.polygon_index//count]
    for index in triangle.vertices:
      key = (index,finish)
      if key not in table:
        v = mesh.vertices[index]
        assert v.normal.length > .99
        table[key] = len(stream)
        stream.append([*[round(t,6) for t in (*v.co,*v.normal)],finish])
      indices.append(table[key])
  parts[name] = [stream,indices]

# Variable-pitch section with a thick root, convex suction face, swept rounded tip.
stations = [
  (.15,.033,.027,45,0),(.245,.04,.022,40,0),(.36,.063,.015,33,-.003),
  (.58,.081,.012,24,-.007),(.77,.078,.009,18,0),(.895,.062,.008,14,.01),
  (.966,.042,.006,12,.018),(.994,.019,.003,11,.026),(1,.001,.0007,11,.028)
]
rings = []
for radius,chord,h,pitch,offset in stations:
  a = math.radians(pitch)
  points = []
  for i in range(8):
    t = -math.tau*i/8
    u = math.cos(t)*chord
    v = math.sin(t)*h*(1-.3*math.cos(t))-.005*math.sin(t)**2
    points.append((offset+u*math.cos(a)-v*math.sin(a),radius,v*math.cos(a)+u*math.sin(a)))
  rings.append(points)
loft("blade",rings,[0x777875,0x323739,0x25292e,0x21252a,0x1c2226,0xe5ac46,0xe5ac46,0xf3c365])

# Radiator scoop with rolled lip, a deeply inset shadowed throat and tapered fairing.
rings = []
for z,w,h in [(.25,.002,.002),(.24,.75,.65),(.018,.82,.76),(0,.88,.88),
              (.015,.97,.98),(.08,1,1),(.52,.9,.8),(.93,.47,.24),(1,.02,.02)]:
  points = []
  for i in range(16):
    t = math.tau*i/16
    points.append((w*math.cos(t),h*math.sin(t),z))
  rings.append(points)
loft("scoop",rings,[0x101418,0x20272a,0x504e47,0xb0ada0,0x848681,0x585e5c,0x666964,0x686e66])
Path(__file__).with_name('machining.json').write_text(json.dumps(parts,separators=(',',':'))+'\n')
