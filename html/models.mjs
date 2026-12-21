import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute,
  Group, Mesh, MeshPhongMaterial, SphereGeometry, CanvasTexture, CubeTexture, SRGBColorSpace, AddOperation
} from 'three'

const silver = 0xcad0cf
const steel = 0x859094
const ink = 0x1b2126
const navy = 0x273744
const red = 0xb6261f
const amber = 0xe4aa45
const orange = 0xcd5724
const armor = 0x515a55
const sides = [-1, 1]
const pi = Math.PI

// Bake static parts to one vertex-coloured mesh, leaving moving parts independent.
export class Parts {
  shapes = []

  add(geometry, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    if (rz) geometry.rotateZ(rz)
    if (rx) geometry.rotateX(rx)
    if (ry) geometry.rotateY(ry)
    geometry.translate(x, y, z)
    this.shapes.push([geometry, new Color(color)])
  }

  box(color, x, y, z, w, h, d, ry = 0, rx = 0, rz = 0) {
    this.add(new BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz)
  }

  drum(color, x, y, z, radius, height, top = radius, rx = 0, steps = 12) {
    this.add(new CylinderGeometry(top, radius, height, steps), color, x, y, z, rx)
  }

  oval(color, x, y, z, a, b, c) {
    this.add(new SphereGeometry(1, 14, 8).scale(a, b, c), color, x, y, z)
  }

  // Loft a series of rings. The final column in each row gives the next panel colour.
  shell(rows, count, point) {
    const geometry = new BufferGeometry()
    const vertices = []
    const faces = []
    for (const row of rows) {
      for (let i = 0; i < count; i++) vertices.push(...point(row, i / count * 2 * pi))
    }
    for (let j = 0; j < rows.length - 1; j++) {
      for (let i = 0; i < count; i++) {
        const a = j * count + i
        const b = j * count + (i + 1) % count
        faces.push(a, b, b + count, a, b + count, a + count)
      }
    }
    geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
    geometry.setIndex(faces)
    geometry.computeVertexNormals()
    // Share each ring between panels. Only a change of paint needs a second
    // copy, with the same normals so the reflection crosses the seam.
    const normals = Array.from(geometry.attributes.normal.array)
    const colors = []
    for (let j=0;j<rows.length;j++) {
      const paint=rows[Math.min(j,rows.length-2)].at(-1)
      const color=new Color(paint)
      for (let i=0;i<count;i++) colors.push(color.r,color.g,color.b)
    }
    for (let j=1;j<rows.length-1;j++) {
      if (rows[j-1].at(-1)===rows[j].at(-1)) continue
      const start=j*count, offset=vertices.length/3-start
      const color=new Color(rows[j-1].at(-1))
      for (let i=start;i<start+count;i++) {
        vertices.push(vertices[i*3],vertices[i*3+1],vertices[i*3+2])
        normals.push(normals[i*3],normals[i*3+1],normals[i*3+2])
        colors.push(color.r,color.g,color.b)
      }
      for (let k=(j-1)*count*6;k<j*count*6;k++) {
        if (faces[k]>=start) faces[k]+=offset
      }
    }
    geometry.setIndex(faces)
    geometry.setAttribute('position',new Float32BufferAttribute(vertices,3))
    geometry.setAttribute('normal',new Float32BufferAttribute(normals,3))
    geometry.setAttribute('color',new Float32BufferAttribute(colors,3))
    this.add(geometry,silver)
  }

  mount(parent, name, gloss = 28) {
    const positions = []
    const normals = []
    const colors = []
    const faces = []
    for (const [geometry, color] of this.shapes) {
      const { position, normal, color: tint } = geometry.attributes
      const indices = geometry.index?.array
      const offset=positions.length/3
      for (let i=0;i<(indices?.length ?? position.count);i++) faces.push(offset+(indices ? indices[i] : i))
      for (let i=0;i<position.count;i++) {
        positions.push(position.getX(i), position.getY(i), position.getZ(i))
        normals.push(normal.getX(i), normal.getY(i), normal.getZ(i))
        if (tint) colors.push(tint.getX(i), tint.getY(i), tint.getZ(i))
        else colors.push(color.r, color.g, color.b)
      }
    }
    const geometry = new BufferGeometry()
    geometry.setIndex(faces)
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
    geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3))
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
    const material = new MeshPhongMaterial({
      vertexColors: true, shininess: gloss, specular: gloss > 50 ? 0xb3e2ff : 0x494e52
    })
    const mesh = new Mesh(geometry, material)
    mesh.name = name
    parent.add(mesh)
    return mesh
  }
}

function propeller(root, x, z, radius, paint) {
  const parts = new Parts()
  for (let i = 0; i < 3; i++) {
    const angle = 2 * pi * i / 3
    for (const [t, length, width, color] of [[.46, .84, .14, ink], [.94, .12, .11, amber]]) {
      parts.box(color, -Math.sin(angle) * t * radius, Math.cos(angle) * t * radius,
        0, radius * width, length * radius, .48, 0, 0, angle)
    }
  }
  parts.oval(paint, 0, 0, -.65, radius * .23, radius * .23, radius * .29)
  parts.drum(silver, 0, 0, -radius * .31, .52, 1, .52, pi / 2)
  const rotor = parts.mount(root, 'propeller')
  rotor.position.set(x, 0, z)
  rotor.userData.radius = radius
}

function wings(body, side, bomber, compact) {
  const base = armor
  const tip = orange
  const trim = ink
  const sweep = bomber ? 0 : 5
  const span = bomber ? 62 : 38
  // Span, chord centre, half chord, upper surface height, thickness, paint.
  const sections = [
    [0, -3, 12, .1, 2.6, base], [.3, -4, 11.4, .6, 2.2, base],
    [.43, -4, 10.7, .82, 1.9, trim], [.46, -4, 10.5, .87, 1.9, base],
    [.48, -4, 10.4, .91, 1.85, tip], [.55, -4, 10, 1, 1.8, base],
    [.57, -4, 9.9, 1.05, 1.75, trim], [.59, -4, 9.8, 1.08, 1.7, base],
    [.83, -3.6, 8.4, 1.52, 1.35, steel], [.84, -3.6, 8.3, 1.53, 1.35, base],
    [.87, -3.5, 8, 1.6, 1.3, tip], [.94, -3.2, 7.1, 1.75, 1, tip],
    [.98, -3, 5.4, 1.82, .75, tip], [1, -3, 5, 1.9, .48, tip],
    [1, -3, 0, 1.9, .01, tip]
  ]
  body.shell(sections, compact ? 10 : 24, ([t, mid, chord, top, thick], a) => [
    side * span * t, top + thick * (Math.cos(a) - 1), mid + t * sweep + side * chord * Math.sin(a)
  ])

  // Inlaid roundel with a paired swept chevron.
  const x = side * span * .71
  const z = -4 + sweep * .71
  const r = 3.65
  // A 7-pixel insignia does not need 40 sides in a crowded formation.
  body.drum(ink, x, 1.38, z, r, .42, r, 0, compact ? 10 : 40)
  body.drum(orange, x, 1.62, z, r * .82, .14, r * .82, 0, compact ? 10 : 40)
  body.drum(trim, x, 1.73, z, r * .66, .15, r * .66, 0, compact ? 10 : 32)
  for (const sign of sides) {
    body.box(orange, x + sign * r * .22, 1.83, z, r * .79, .16, r * .26, -sign * .64)
  }

  // Narrow aileron seams, fasteners and paired gun ports.
  for (let i = 0; i < 10; i++) {
    const t = .49 + i * .047
    const px = t * side * span
    const pz = 3.18 + t * sweep - (t - .49) * 3.6
    const y = .4 + (t - .49) * 2.3
    body.box(steel, px, y, pz, span * .048, .21, .16, side * (3.6 - sweep) / span)
  }
  if (!bomber) {
    for (const offset of [16, 19]) {
      body.drum(ink, side * offset, -1, -13 + sweep * .4, .69, 7, .69, pi / 2)
      body.drum(steel, side * offset, -1, -16 + sweep * .4, .8, .61, .8, pi / 2)
    }
  }
  if (compact) body.box(side===1 ? 0x15ffa5 : 0xff6b5a,side*(span-.6),1.68,-4+sweep,1,1,2)
  else body.oval(side === 1 ? 0x15ffa5 : 0xff6b5a, side * (span - .6), 1.68, -4 + sweep, .54, .55, 1.1)

  const tail = bomber ? 26 : 15
  body.shell([
    [0, 27, 6, base], [.57, 28.5, 5.2, trim], [.68, 29, 4.8, base],
    [.8, 29.5, 4.4, tip], [.95, 30, 3.9, tip], [1, 30, 2.5, tip], [1, 30, 0, tip]
  ], compact ? 6 : 12, ([t, mid, chord], a) => [side * tail * t, 2 + .8 * Math.cos(a), mid + side * chord * Math.sin(a)])

  const finX = side * (tail - 3)
  body.shell([
    [1, 27, 7, 1.3, trim], [7, 29, 5, .85, trim], [8, 29.4, 4.9, .76, base],
    [9, 29.8, 4.7, .7, tip], [12, 31, 3.9, .42, tip], [12, 31, 0, .1, tip]
  ], compact ? 6 : 14, ([h, mid, chord, thick], a) => [finX + thick * Math.sin(a), h, mid + chord * Math.cos(a)])
}

function aircraft(root, body, kind) {
  const bomber = kind === 'bomber'
  const compact = kind === 'formation'
  const base = armor
  const trim = ink
  const paint = orange
  const axis = ([z, r, h, y], a) => [Math.cos(a) * r, y + Math.sin(a) * h, z]
  for (const side of sides) wings(body, side, bomber, compact)
  body.shell([
    [-31, .1, .1, 0, ink], [-30.8, 5.7, 5.9, 0, paint],
    [-29, 6.7, 7, 0, paint], [-22, 7.1, 7.3, 0, silver],
    [-21, 7.2, 7.4, 0, trim], [-19, 7.4, 7.5, 0, base],
    [-15, 7.5, 7.8, 0, base], [-14.8, 7.5, 7.8, 0, steel],
    [-14.5, 7.5, 7.8, 0, base], [-6, 7.5, 8, 0, base],
    [6, 6.4, 7, .4, base], [11, 5.4, 6, .8, trim],
    [14, 4.8, 5.6, .95, base], [15, 4.6, 5.4, 1, paint],
    [18, 4, 4.8, 1.14, base], [26, 2.4, 3.2, 1.55, base],
    [33, 1.8, 2.3, 1.7, trim], [36, .1, .1, 2, trim]
  ], compact ? 12 : 28, axis)
  body.shell([
    [-18.7, 3.1, 1.32, 6.9, trim], [-14, 4.2, 1.46, 7.2, trim],
    [-7, 5.1, 1.73, 7, trim], [1, 4.8, 1.6, 6.8, trim],
    [7, 3.3, 1.5, 6.39, trim], [10.1, 1.22, 1.4, 6.1, trim], [10.85, .1, .1, 6, trim]
  ], compact ? 12 : 28, axis)
  body.box(trim, 0, 7.6, -18.59, 6, 1.23, .28)
  const glass = new Parts()
  const blue = 0x402e24
  const light = 0x9f9275
  glass.shell([
    [-14, .3, .3, 7, trim], [-12.6, 3.6, 2.2, 7, light],
    [-10.2, 4.2, 3.7, 7, trim], [-9.45, 4.35, 3.96, 7, blue],
    [-6, 4.55, 4.5, 7, blue], [-1, 4.45, 4.5, 7, trim],
    [-.35, 4.42, 4.48, 7, blue], [3, 4.04, 4, 6.8, blue],
    [6.5, 3.05, 2.8, 6.6, trim], [10.5, .15, .18, 6.5, trim]
  ], compact ? 10 : 24, axis)
  if (compact) glass.box(0xd3f7ff,-2.6,10.57,-5.3,.72,.8,5.8)
  else glass.oval(0xd3f7ff, -2.6, 10.57, -5.3, .38, .45, 3.4)
  glass.mount(root, 'canopy', 95)
  for (const side of sides) {
    for (let i = 0; i < 6; i++) {
      body.box(ink, side * 6.35, 4.1, -19 + i * 1.24, 1.38, 1.4, .82, 0, 0, side * -.52)
    }
    if (bomber) {
      const x = side * 17
      body.oval(armor, x, 0, -7, 5.5, 5.5, 16)
      body.drum(ink, x, 0, -17, 5.2, 10, 5.5, pi / 2)
      body.drum(paint, x, 0, -21, 5.3, 3, 5.3, pi / 2)
      body.drum(steel, x, 0, -23, 2, 2, 2, pi / 2)
      propeller(root, x, -24, 10, amber)
    }
  }
  if (bomber) {
    body.oval(0x264864, 0, 0, -30, 5.5, 5.7, 6)
    body.drum(ink, 0, 7, 15, 4.6, 2)
    body.oval(steel, 0, 8, 15, 4, 2.9, 4)
    for (const side of sides) body.drum(ink, side * 1.4, 9, 21, .58, 9, .58, pi / 2)
  } else {
    body.drum(steel, 0, 0, -31.3, 2.4, 2.6, 2.4, pi / 2)
    propeller(root, 0, -33, 13.5, amber)
  }
  root.rotation.y = pi
}

function turret(body, x, y, z, size, barrels) {
  const s = size / 20
  body.drum(ink, x, y + 2 * s, z, size, 4 * s)
  body.drum(orange, x, y + 5 * s, z, size * .91, 3 * s)
  body.drum(armor, x, y + 13 * s, z, size, 14 * s, 16 * s, 0, 8)
  body.box(steel, x, y + 20 * s, z, 24 * s, 2 * s, 17 * s)
  body.drum(ink, x - 5 * s, y + 22 * s, z - 4 * s, 5 * s, 2 * s)
  body.drum(armor, x - 5 * s, y + 23 * s, z - 4 * s, 4 * s, 2 * s)
  body.box(orange, x + 6 * s, y + 21.5 * s, z, 4 * s, 1.2 * s, 17 * s)
  for (let i = 0; i < barrels; i++) {
    const bx = x + (i - (barrels - 1) / 2) * 10 * s
    body.drum(ink, bx, y + 13 * s, z + 20 * s, 4.7 * s, 15 * s, 4 * s, pi / 2)
    body.drum(steel, bx, y + 13 * s, z + 38 * s, 3 * s, 23 * s, 2.7 * s, pi / 2)
    body.drum(orange, bx, y + 13 * s, z + 46 * s, 3.6 * s, 3 * s, 3.6 * s, pi / 2)
    body.drum(ink, bx, y + 13 * s, z + 50 * s, 3.7 * s, 5 * s, 3.7 * s, pi / 2)
  }
}

function tank(root,body,heavy=false) {
  for (const s of sides) {
    body.box(ink, s * 21, 6, 0, 12, 12, 53)
    for (let i = -5; i <= 5; i++) body.box(armor, s * 21, 12, i * 4.8, 12, 2, 2.8)
    body.box(orange, s * 21, 14, 17, 12, 2, 6)
    body.box(0x777457,s*14,19,-18,5,4,12)
    body.drum(ink,s*9,22,-19,1.5,5)
    body.box(steel,s*16,18,4,1.1,1.2,17)
    body.box(amber, s * 12, 13, 25, 5, 5, 4)
  }
  body.box(armor, 0, 11, 0, 34, 12, 50)
  body.box(steel, 0, 16, -1, 30, 5, 42)
  for (let i = -1; i <= 1; i++) body.box(ink, 0, 18, -17 + i * 3, 19, 3, 1.8)
  const gun=new Parts()
  if (heavy) {
    for (const side of sides) {
      // Segmented skirt plates over the tracks, with a recessed vision slot.
      for (let i=-2;i<=2;i++) {
        body.box(0x746852,side*24,13,i*11,14,11,10)
        body.box(steel,side*28,19,i*11,1.3,1,7)
      }
      body.box(amber,side*24,19,13,13,1.5,4)
      gun.box(ink,side*15,13,0,9,10,24)
      gun.box(0x97866b,side*15,19,0,9,3,22)
      gun.box(ink,side*15,21,4,6,1.5,2)
    }
  }
  turret(gun,0,0,0,heavy ? 18 : 14,heavy ? 2 : 1)
  gun.mount(root,'turret').position.set(0,17,2)
}

function flameBunker(root,body) {
  // Reinforced concrete shell, twin fuel drums and a rotating pressure nozzle.
  body.box(0x565448,0,4,0,78,9,65)
  body.box(0x918877,0,15,0,68,20,54)
  body.box(ink,0,23,0,69,4,55)
  body.box(0xb7ae98,0,27,0,74,5,61)
  for (const s of sides) {
    for (const z of [-23,0,23]) body.box(0x766e62,s*34,14,z,6,22,6)
    body.drum(ink,s*25,30,-4,9,3)
    body.drum(0x953c29,s*25,36,-4,7,20,7,pi/2)
    for (const z of [-11,3]) body.drum(steel,s*25,36,z,7.6,2,7.6,pi/2)
    for (let i=0;i<4;i++) body.box(ink,s*(10+5*i),30,21,2.6,1.4,11)
  }
  body.drum(ink,0,31,0,17,4)
  const gun=new Parts()
  gun.drum(armor,0,4,0,14,9,11,0,8)
  gun.box(amber,0,9,-2,6,1.4,17)
  gun.drum(steel,0,5,15,4,19,4,pi/2)
  gun.drum(ink,0,5,26,6,9,5,pi/2)
  gun.drum(orange,0,5,31,5,3,5,pi/2)
  gun.mount(root,'turret').position.set(0,33,0)
}

function fort(body) {
  body.drum(0x656767, 0, 5, 0, 41, 10, 39, 0, 8)
  body.drum(0xb9b7aa, 0, 11, 0, 39, 3, 38, 0, 8)
  body.drum(ink, 0, 13, 0, 31, 2)
  for (let i = 0; i < 8; i++) {
    const a = (i + .5) * pi / 4
    body.box(armor, Math.sin(a) * 33, 17, Math.cos(a) * 33, 25, 10, 7, a)
    body.box(orange, Math.sin(a) * 33, 22, Math.cos(a) * 33, 12, 2, 7, a)
  }
  turret(body, 0, 14, -4, 22, 2)
}

// Four radial engines, a glazed nose and twin fins on a high aspect ratio wing.
// Leave the burnt bearing and splintered feed mechanism in the hull when
// the gun is torn away. The removable mesh pivots at the HUD bracket.
function removableTurret(root,body,x,base,z,size,barrels,air=false,reversed=false) {
  const y=base+size*.6
  const pivotZ=((air ? 6 : -19)+.5*y)/Math.cos(pi/6)
  const side=Math.sign(x)
  const bearingX=reversed ? -x : x
  const bearingZ=reversed ? -z : z
  body.drum(ink,bearingX,base+.5,bearingZ,size,2)
  body.drum(0x392922,bearingX,base+1.3,bearingZ,size*.68,2)
  body.drum(ink,bearingX,base+2,bearingZ,size*.49,2)
  for(let i=0;i<5;i++){
    const a=i*2.5
    body.box(i%2 ? 0x825337 : armor,bearingX+size*.7*Math.cos(a),base+2,
      bearingZ+size*.7*Math.sin(a),size*.22,4,size*.12,-a,.21,side*.47)
  }
  const gun=new Parts()
  turret(gun,0,base-y,z-pivotZ,size,barrels)
  const unit=gun.mount(root,side<0 ? 'leftBattery' : 'rightBattery',36)
  unit.position.set(bearingX,y,reversed ? -pivotZ : pivotZ)
  if(reversed) unit.rotation.y=pi
}

function fortress(root, body) {
  const slate = 0x48534e, moss = 0x777860, light = 0x969a84
  const brass = 0xe69939, glass = 0x344b56
  const section = ([z,r,h,y],a) => [r*Math.cos(a),y+h*Math.sin(a),z]
  body.shell([
    [-86,.1,.1,-2,ink],[-83,9,10,-2,glass],[-79,13,14,-1,ink],
    [-78,13.5,14.5,-1,glass],[-71,16,17,-1,ink],[-69,16.5,17.6,-1,light],
    [-63,17,18,0,moss],[-41,18.5,20,0,slate],[-14,19,21,0,moss],
    [18,18,20,1,moss],[43,15,17,2,slate],[63,12,13,3,ink],
    [65,11.6,12.6,3,brass],[71,10.5,11.4,3,ink],[73,10,11,3,moss],
    [91,6.8,8,4,moss],[102,5,6,5,ink],[108,.3,.3,5,ink]
  ],36,section)
  body.shell([
    [-63,1,1,14,ink],[-59,9,4,15,glass],[-50,13,11,15,steel],
    [-48,13.5,11.3,15,glass],[-38,14,11.7,15,ink],[-36,14,11.7,15,glass],
    [-28,13,11,15,ink],[-26,13,11,15,slate],[-8,6,6,15,slate]
  ],28,section)
  body.box(steel,0,23,-55,1.8,1.5,13,0,-.62)
  body.box(slate,0,26.45,-38,1.6,1,22)
  body.box(steel,0,10,-79,1.7,1,21,0,-.72)
  for (const [z,y] of [[-11,20],[36,18]]) {
    body.drum(ink,0,y,z,10,3,10,0,20)
    body.oval(steel,0,y+2,z,9,6,9)
    body.oval(glass,0,y+3,z,7,6,8)
    for (const side of sides) body.drum(ink,side*3,y+6,z-10,1.1,19,1,pi/2)
  }
  for (const side of sides) {
    removableTurret(root,body,side*111,17,15,13,2,true,true)
    body.drum(ink,side*4,1,-85,1.6,18,1.4,pi/2)
    body.drum(ink,side*3,5,106,1.3,19,1,pi/2)
    body.shell([
      [0,-41,33,0,10,moss],[25,-41,32,0,9.6,moss],[52,-39,28,1,8.4,slate],
      [85,-35,23,3,7.4,moss],[112,-31,19,5,6.2,moss],[135,-27,17,7,5,light],
      [138,-26,17,7,5,moss],[163,-21,14,9,4,ink],[166,-20,14,9,4,brass],
      [173,-18,12,10,3,orange],[178,-14,9,10,2,orange],[180,-9,4,10,1,orange],
      [180,-3,-3,10,0,orange]
    ],28,([x,z0,z1,y,h],a) => {
      const u = .5 + side*.5*Math.sin(a)
      return [side*x,y+h*Math.cos(a)*(1.4-.91*u),z0+(z1-z0)*u]
    })
    body.oval(side>0 ? 0x47edb4 : 0xff644a,side*180,10,-7,1,1.1,3.2)
    for (const [offset,z,y] of [[52,-57,1],[111,-47,5]]) {
      const x = offset*side
      body.shell([
        [0,1,ink],[1,11,ink],[3,13.8,brass],[8,14,orange],
        [10,14,slate],[20,13.8,moss],[22,14.6,ink],[25,13,steel],
        [26,13,slate],[43,12,moss],[60,9,slate],[74,.1,slate]
      ],24,([dz,r],a) => [x+r*Math.cos(a),y+r*Math.sin(a),z+dz])
      for (let i=0;i<16;i++) {
        const angle = pi*i/8
        body.box(steel,x+6*Math.cos(angle),y+6*Math.sin(angle),z,8,1.6,1.6,0,0,angle)
        body.box(armor,x+14*Math.cos(angle),y+14*Math.sin(angle),z+21,1,4,6,0,0,angle)
      }
      body.drum(steel,x,y,z,4,5,4,pi/2)
      body.oval(ink,x,y+12,z+14,5,3,7)
      body.oval(slate,x,y+13,z+17,5,3,6)
      for (const sign of sides) body.drum(ink,x+sign*10,y+9,z+28,1.7,10,1.8,pi/2)
      propeller(root,x,z-4,25,brass)
    }
    body.shell([
      [0,84,18,moss],[36,88,15,moss],[54,90,13,ink],
      [57,90,12,brass],[65,90,10,orange],[68,90,6,orange],[69,90,0,orange]
    ],16,([x,z,d],a)=>[x*side,7+x*.04+2.8*Math.cos(a),z+d*side*Math.sin(a)])
    body.shell([
      [0,88,16,3,slate],[12,89,16,3,slate],[28,94,13,2.4,moss],
      [34,96,12,2,ink],[36,97,11,1.9,brass],[41,99,9,1,brass],[42,100,0,.1,brass]
    ],18,([y,z,d,w],a)=>[side*48+w*Math.sin(a),y,z+d*Math.cos(a)])
  }
  root.rotation.y = pi
}

// Flattened cross-sections give ships a flared bow, a broad deck and a narrow keel.
function keel(body, sections, color, height, base, lengthwise=false) {
  const rounded = x => Math.sign(x)*Math.abs(x)**.33
  body.shell(sections.map(([x,w])=>[x,w,color]),32,([x,w],a)=>{
    const y=rounded(Math.cos(a))
    const r=w*rounded(Math.sin(a))*(.88+.12*y)
    const h=base+height*(y+1)*.5
    return lengthwise ? [-r,h,x] : [x,h,r]
  })
}

function pilothouse(body,x,y,z,k) {
  const box=(color,h,w,d,r)=>body.box(color,x,y+h*k,z,w*k,d*k,r*k)
  box(armor,8,49,16,26)
  box(steel,16,57,3,30)
  box(navy,21,48,8,26)
  for (let i=-4;i<=4;i++) body.box(silver,x+i*5.7*k,y+21*k,z,1.2*k,8*k,27*k)
  box(steel,26,52,3,29)
  box(armor,29,28,4,18)
  body.drum(ink,x,y+43*k,z,1.8*k,28*k,1*k)
  box(ink,47,27,1.4,1.4)
  box(orange,57,2,2,2)
  for (const side of sides) {
    body.box(steel,x+side*11*k,y+38*k,z,1.1*k,15*k,1.1*k)
    body.oval(0xc9c7af,x+side*17*k,y+28*k,z,4*k,4*k,4*k)
  }
}

function patrolBoat(body) {
  const hull=[[-39,0],[-38,13],[-34,17],[9,18],[23,14],[35,6],[41,0]]
  keel(body,hull,navy,11,-3,true)
  keel(body,hull,0x827d68,3,8,true)
  pilothouse(body,0,10,-7,.47)
  turret(body,0,10,17,8,1)
  for(const s of sides) {
    body.drum(steel,s*13,14,-9,2.8,31,2.8,pi/2)
    body.drum(ink,s*13,14,7,2.8,2,2.8,pi/2)
    body.box(orange,s*8,11,-30,10,1,4)
  }
}

function submarine(root,body) {
  const slate=0x455861, trim=0xa4b4b2
  const hull=[
    [-46,.1,ink],[-44,2,steel],[-42,2.4,navy],[-34,5,slate],[-23,8.8,slate],
    [-14,10.3,navy],[-13,10.4,slate],[20,10.4,slate],[28,10,trim],
    [29,9.9,orange],[32,9.4,navy],[38,7.9,navy],[42,5,navy],[44,.1,ink]
  ]
  body.shell(hull,24,([z,r],a)=>[r*Math.cos(a),.79*r*Math.sin(a),z])
  // Stern rudder, dive planes and the flood ports alongside the deck.
  body.box(navy,0,6,-35,1.8,10,8)
  body.box(steel,0,11,-35,2,1,8)
  for (const s of sides) {
    body.box(slate,s*10,1,-35,13,1.4,6,-s*.17)
    body.box(steel,s*14,1,21,12,1.4,6,-s*.21)
    body.box(orange,s*19,1.1,20,2,1.5,6,-s*.21)
    for(let z=-14;z<19;z+=4) body.box(ink,s*7,6,z,1.8,.7,2.6)
  }
  body.box(0x657374,0,7.8,1,10,1.2,45)
  for (const z of [-16,17]) {
    body.drum(ink,0,8.6,z,3.6,.65)
    body.drum(steel,0,9,z,2.8,.5)
  }
  // Streamlined sail, bridge rim and twin masts.
  body.box(slate,0,11,2,7,9,11)
  body.oval(slate,0,10.8,7,3.5,5,4)
  body.oval(navy,0,10,-4,3.5,5,6)
  body.box(trim,0,15.6,2,7.6,1,12)
  body.box(ink,0,16.2,2,5.8,.6,10)
  body.drum(steel,-1.6,19,-1,.65,7)
  body.drum(ink,0,21,3,1.1,11)
  body.drum(trim,0,24,3,1.15,1.6)
  body.box(steel,0,26.4,4,2.4,2.2,4)
  body.box(amber,0,26.4,6,1.9,1.4,.6)

  // A thin outline above the opaque sea retains the submerged hull's footprint.
  const trace=new Parts()
  trace.shell(hull.map(([z,r])=>[z,r,0x031a24]),12,
    ([z,r],a)=>[r*Math.cos(a),.02*r*Math.sin(a),z])
  const shadow=trace.mount(root,'submergedHull')
  shadow.material.transparent=true
  shadow.material.depthWrite=false
  shadow.material.specular.setScalar(0)
  shadow.material.opacity=0
}

function warship(root,body,carrier) {
  const hull=[[-178,0],[-174,25],[-156,40],[-119,46],[82,46],[118,40],[143,31],[166,14],[180,0]]
  keel(body,hull,0x833f31,6,-4)
  keel(body,hull,navy,16,2)
  keel(body,hull,0x918471,4,18)
  for (const side of sides) {
    for (let i=-6;i<=5;i++) {
      const x=i*21
      body.box(ink,x,14,side*45,12,3,2)
      body.box(steel,x,23,side*44,1.2,7,1.2)
    }
    body.box(silver,-10,26,side*44,246,1,1)
    for (const x of [-107,89]) {
      body.drum(steel,x,18,side*43,12,10)
      turret(body,x,22,side*44,9,2)
    }
  }
  if (carrier) {
    body.box(steel,-7,25,0,328,5,95)
    body.box(0x605f59,-7,28,0,325,2,91)
    for(let x=-166;x<155;x+=6) body.box(0x464b47,x,29.05,0,.86,.24,90)
    for (const s of sides) {
      body.box(0xe5dcc2,-7,29.4,5+s*26,320,.46,2)
      for (const x of [-156,142]) body.box(amber,x,29.5,5+s*12,16,.5,3,s*.55)
    }
    for(let x=-164;x<149;x+=13) body.box(silver,x,29.4,5,7,.5,1.6)
    for(let x=-100;x<-60;x+=7) body.box(ink,x,29.9,5,1,.8,52)
    pilothouse(body,23,29,-34,.94)
    for(const s of sides) removableTurret(root,body,s*99,30,0,16,2)
    for (const x of [-106,-66,76,116]) {
      const z=x<0 ? -33 : 36
      body.oval(armor,x,33,z,15,3,3)
      body.box(steel,x+3,34,z,7,2,23)
      body.box(steel,x-10,34,z,4,1.5,11)
      body.oval(navy,x+2,36,z,4,2,2)
      body.box(orange,x+13,33,z,3,6,5)
    }
  } else {
    body.box(armor,-10,25,0,185,7,59)
    pilothouse(body,32,28,-6,1)
    for (const x of [-54,-22]) {
      body.drum(armor,x,41,-7,12,26,10)
      body.drum(orange,x,52,-7,11,4)
      body.drum(ink,x,57,-7,11,6)
    }
    for (const s of sides) {
      removableTurret(root,body,s*121,22,-2,23,3)
      turret(body,s*78,28,-8,18,2)
      for (const x of [-45,0,45]) turret(body,x,27,s*29,10,2)
      body.box(amber,s*151,22.5,0,6,1,37)
      body.drum(steel,s*158,23,0,5,3)
    }
  }
}

function crawler(root,body) {
  body.box(ink,0,14,0,298,26,91)
  body.box(0x666752,0,29,0,276,14,83)
  for(const side of sides) {
    const z=side*44
    for (const x of [-84,84]) {
      body.box(ink,x,13,z,152,24,22)
      for(let i=-6;i<=6;i++) {
        body.box(0x646964,x+11.5*i,25,z,8,4,22)
        body.box(steel,x+11.5*i,27,z,3,2,20)
      }
      body.box(armor,x,31,z,139,6,19)
      for(let j=-2;j<=2;j++) body.box(0x867e64,x+j*24,35,z,22,3,18)
      body.box(orange,x+side*48,37,z,13,2,18)
    }
    body.box(steel,side*143,26,0,35,15,56)
    body.drum(armor,side*150,33,-9,14,14)
    body.drum(ink,side*150,42,-9,11,4)
    body.box(0xe9b660,side*153,29,28,10,6,4)
    removableTurret(root,body,side*100,36,-3,24,2)
    for(let i=0;i<8;i++) body.box(ink,side*61,36,-26+i*7,17,2,4)
    for(let k=-1;k<=1;k++) body.drum(armor,side*43,39+k*4,-29,5,18,5,pi/2)
  }
  turret(body,0,36,-4,34,3)
  body.box(navy,0,71,-19,27,7,8)
  body.box(steel,0,75,-19,31,2,9)
}

function railBattery(root,body) {
  for(const s of sides) {
    body.box(ink,0,12,s*19,347,6,7)
    for(let x=-162;x<=162;x+=24) {
      body.drum(ink,x,12,s*25,11,6,11,pi/2)
      body.drum(steel,x,12,s*28,7,2,7,pi/2)
    }
    const x=s*119
    body.box(0x583f35,x,22,0,98,12,56)
    body.box(0x7b725b,x,30,0,96,12,53)
    for(let j=-3;j<=3;j++) body.box(armor,x+j*14,29,25,4,18,5)
    body.box(orange,x,27,28,88,3,2)
    removableTurret(root,body,x,36,0,24,3)
    for(const sign of sides) body.box(steel,x+sign*39,38,0,13,5,46)
  }
  body.box(armor,0,22,0,128,14,61)
  body.drum(ink,0,40,0,19,49,19,pi/2)
  body.box(0x725541,0,43,0,109,31,50)
  for(const x of [-38,-12,12,38]) {
    body.drum(ink,x,59,0,10,14)
    body.drum(steel,x,65,0,11,3)
    body.drum(ink,x,67,0,8,2)
    body.box(amber,x,45,25,14,9,1.2)
  }
  for (let i=-5;i<=5;i++) body.box(steel,i*10,59,0,2,2,48)
}

function bastion(root,body) {
  const concrete=0x978c72
  body.box(0x635c53,0,11,0,331,22,84)
  body.box(concrete,0,24,0,319,9,76)
  for(let i=-7;i<=7;i++) {
    body.box(0x68655a,i*20,12,43,9,25,7)
    body.box(ink,i*20,30,27,18,5,8)
    body.box(concrete,i*20,35,27,18,5,8)
  }
  for(const side of sides) {
    const x=side*124
    body.drum(0x706c61,x,16,0,51,32,43,0,8)
    body.drum(concrete,x,34,0,44,6,44,0,8)
    body.drum(ink,x,37,0,32,2)
    for(let i=0;i<12;i++) {
      const a=i*pi/6
      body.box(armor,x+Math.sin(a)*36,40,Math.cos(a)*36,16,9,6,a)
    }
    removableTurret(root,body,x,39,0,26,2)
    turret(body,side*63,28,-7,14,2)
    for(let k=-2;k<=2;k++) body.box(ink,side*35,30,k*8,15,4,5)
  }
  pilothouse(body,0,28,-13,1.22)
  turret(body,0,28,16,16,2)
}

function flyingWing(root,body) {
  for (const s of sides) {
    removableTurret(root,body,s*87,9,9,12,2,true)
    body.shell([
      [0,65,-53,18,navy],[24,50,-42,12,0x535e67],[51,34,-27,10,armor],
      [89,14,-36,8,0x535e67],[114,4,-45,6,armor],[148,-17,-52,5,steel],
      [152,-18,-53,4,ink],[158,-20,-53,4,orange],[175,-30,-57,3,amber],[180,-43,-43,0,amber]
    ],28,([x,front,rear,h],a)=>{
      const u=.5+s*.5*Math.sin(a)
      return [x*s,h*Math.cos(a)*(.55+.91*u)+.031*x,rear+(front-rear)*u]
    })
    for(const k of [49,106]) {
      const z=k===49 ? 1 : -17
      body.shell([
        [-42,1,ink],[-39,9,ink],[-34,11,steel],[-31,12,navy],[-12,13,armor],
        [25,12,orange],[30,11,amber],[31,10,ink],[32,1,ink]
      ],22,([d,r],a)=>[s*k+r*Math.cos(a),7+r*Math.sin(a),z+d])
      body.drum(steel,s*k,7,z+32,4,5,1,pi/2)
      body.box(navy,s*k,16,z-13,9,8,12)
      body.box(steel,s*k,20,z-13,2,1,11)
    }
    body.shell([[0,-34,19,3,navy],[18,-44,14,2,steel],[22,-46,12,1.6,orange],[28,-49,7,.3,amber]],
      18,([y,z,d,w],a)=>[s*(74+y*.27)+w*Math.sin(a),y+4,z+d*Math.cos(a)])
  }
  body.oval(armor,0,4,5,19,20,66)
  body.oval(ink,0,19,26,13,12,29)
  body.oval(0x4a7f94,0,21,27,12,11,25)
  body.box(steel,0,32,23,1.5,1,32)
  for(const s of sides) body.drum(ink,s*11,8,51,2,37,2,pi/2)
}

// A compact swept-wing scout. The whole aircraft is one opaque draw call.
function wingman(body) {
  const gold=0xffba36
  body.shell([
    [-17,.12,gold],[-14,2.4,gold],[-11,3.1,steel],[-9,3.2,silver],
    [2,2.8,steel],[8,1.75,gold],[10,1.5,silver],[15,.36,navy]
  ],12,([z,r],a)=>[r*Math.cos(a),r*Math.sin(a),z])
  body.oval(0x234961,0,2.7,-3,2.1,1.8,5)
  for (const s of sides) {
    body.shell([
      [0,-4,7,silver],[8,-1,5,silver],[11,1,4,navy],
      [13,2,3.6,gold],[18,4,2,gold],[19,5,0,gold]
    ],8,([x,z,d],a)=>[x*s,x*.08+.73*Math.cos(a),z+s*d*Math.sin(a)])
    body.shell([[0,10,4,steel],[6,13,2,gold],[8,14,0,gold]],8,
      ([x,z,d],a)=>[x*s,1+.5*Math.cos(a),z+s*d*Math.sin(a)])
    body.box(navy,s*6,0,-6,.68,.75,6)
  }
  body.shell([[0,10,5,navy],[4,12,3,gold],[6,14,0,gold]],8,
    ([y,z,d],a)=>[.49*Math.sin(a),y,z+d*Math.cos(a)])
}

// Neutral sheet metal receives the printed atlas. Trim and hardware keep their own colours.
const finishes=[
  undefined,
  [0xffffff,0xdadada,0xe7ac49,0xd4ceb0],
  [0xffffff,0xdadada,0xe95832,0xe8e9de]
]

function gunship(root, body) {
  const olive = 0x687262
  const axis = ([z, r, h, y], a) => [r * Math.cos(a), y + h * Math.sin(a), z]
  // Raised tail boom, transmission fairing and tandem cockpit.
  body.shell([
    [-57,.1,.1,7,ink], [-55,2,3,7,olive], [-48,2.3,3,6,amber],
    [-44,2.5,3.2,6,ink], [-42,2.7,3.2,6,olive], [-21,5,5,2,armor],
    [-12,10,8,1,olive], [0,12,11,0,olive], [17,10,8,-1,armor],
    [24,7,6,-2,ink], [27,.2,.2,-2,ink]
  ],16,axis)
  body.shell([
    [4,3,2,8,ink], [8,7,5,7,0x41647a], [13,8,6,5,ink],
    [14,8,6,5,0x284456], [21,6,5,2,0x71909a], [25,.1,.1,1,ink]
  ],12,axis)
  body.box(olive,0,7,-50,28,1.6,6)
  body.box(armor,0,11,-52,2.8,15,8,0,-.37)
  body.box(amber,0,18,-55,3,2,8)
  for (const side of sides) {
    body.box(ink,side*10,-9,2,1.7,2,33)
    for (const z of [-8,12]) body.box(steel,side*8,-6,z,1.4,10,2,0,0,side*.47)
    body.drum(armor,side*9,5,-6,4,20,4.8,pi/2,10)
    body.drum(ink,side*9,5,-16,3.1,4,3.5,pi/2,10)
    body.drum(ink,side*9,5,4,3.5,1,3.4,pi/2,10)
    body.box(olive,side*19,0,0,28,3.4,11,side*.07)
    body.box(ink,side*28,.1,-.6,3,4,12)
    const pod = new Parts()
    pod.drum(ink,0,0,-2,5.5,15,6.5,pi/2,10)
    pod.drum(orange,0,0,-1,6.3,7,6.6,pi/2,10)
    pod.drum(amber,0,0,3,6.6,1.7,6.6,pi/2,10)
    for (const x of [-2.4,2.4]) {
      pod.drum(steel,x,0,7,1.55,5,1.55,pi/2,8)
      pod.drum(ink,x,0,9,1.9,2,1.9,pi/2,8)
    }
    pod.mount(root,side<0 ? 'leftPod' : 'rightPod').position.set(side*34,0,2)
  }
  body.drum(ink,0,12,-2,4,6,2.4)
  body.drum(steel,0,16,-2,3,5,3)
  const blades = new Parts()
  for (let i=0;i<4;i++) {
    const a = i*pi/2
    for (const [r,length,width,color] of [[5,8,2,steel],[28,38,3.3,ink],[49,4,3.3,amber]]) {
      blades.box(color,Math.sin(a)*r,0,Math.cos(a)*r,width,.65,length,a)
    }
  }
  const hub = blades.mount(root,'rotorHub')
  hub.position.set(0,17,-2)
  hub.material.transparent = true
  hub.material.opacity = .55
  hub.material.depthWrite = false
}

function strikeFlight(body, lead) {
  const base = lead ? 0x505963 : 0x6d776e
  const trim = lead ? amber : orange
  const span = lead ? 45 : 35
  const axis = ([z, r, h, y], a) => [r*Math.cos(a),y+h*Math.sin(a),z]
  body.shell([
    [-30,.1,.1,1,ink], [-28,2.8,3,1,base], [-18,4.2,4,1,trim],
    [-14,5,4.5,1,ink], [-13,5.2,4.6,1,base], [-3,7,6,0,base],
    [12,6,5.7,0,base], [19,4.6,4.4,0,trim], [23,3,3,0,trim], [28,.1,.1,0,ink]
  ],16,axis)
  body.shell([
    [-8,.1,.1,5,ink], [-3,3.6,3.2,6,0x293b48], [7,4.2,4,5,steel],
    [8,4.1,4,5,0x42627c], [13,3,2.7,5,ink], [16,.1,.1,4,ink]
  ],12,axis)
  for (const side of sides) {
    body.shell([
      [0,1,13,base], [.38,-1,10,base], [.58,-5,8,ink],
      [.61,-5.4,7.8,trim], [.71,-7,7,base], [.86,-9,6,trim],
      [.97,-11,4,trim], [1,-12,.1,trim]
    ],12,([t,z,chord],a) => [
      side*t*span, t*2+(2.1-1.5*t)*Math.cos(a), z+side*chord*Math.sin(a)
    ])
    body.box(base,side*8,1,-23,17,1.8,7,side*.24)
    if (lead) {
      body.box(base,side*13,5,-24,2,11,7,0,-.42,-side*.19)
      body.box(trim,side*14,10,-26,2,2,7,0,-.42,-side*.19)
      body.drum(ink,side*15,0,15,1.4,10,1.4,pi/2,8)
    }
    const x = side*(lead ? 15 : 10)
    body.drum(steel,x,0,-3,3.6,24,4.4,pi/2,10)
    body.drum(base,x,0,-2,4.2,19,4.6,pi/2,10)
    body.drum(ink,x,0,-16,2.6,3,3.3,pi/2,10)
    body.drum(ink,x,0,9,3,1,3,pi/2,10)
  }
  if (!lead) {
    body.box(base,0,6,-24,2.3,12,8,0,-.5)
    body.box(trim,0,11,-27,2.4,2,8,0,-.5)
  }
}

function mobileLauncher(root, body) {
  const field = 0x737154
  body.box(armor,0,10,0,34,13,58)
  body.box(field,0,16,20,31,15,16)
  body.box(ink,0,20,27,29,6,4,0,-.28)
  body.box(field,0,20,28,2,7,3,0,-.28)
  body.box(field,0,24,19,32,2.4,16)
  body.box(ink,0,16,-7,25,3,36)
  for (const side of sides) {
    const x = side*20
    body.box(ink,x,6,0,10,12,54)
    for (let z=-24;z<=24;z+=6) body.box(armor,x,12,z,10,2,4)
    body.box(field,x,13,17,11,3,16)
    body.box(amber,side*12,13,29,5,3,2)
    body.box(steel,side*12,22,-20,3,13,14)
    body.box(orange,side*12,29,-22,3,2,6)
  }
  // The pivot is above the rear axle so the missile clears the cab as it rises.
  const rack = new Parts()
  rack.box(armor,0,0,18,22,4,40)
  const missile = new Parts()
  for (const side of sides) {
    rack.box(steel,side*9,2,18,2,4,40)
    rack.box(ink,side*9,4,12,2,2,7)
    rack.box(amber,side*9,4,18,2,2,4)
    rack.box(ink,side*9,4,24,2,2,7)
    missile.box(orange,side*6,7,5,5,2,10)
  }
  missile.drum(ink,0,7,1,4,5,5,pi/2)
  missile.drum(silver,0,7,18,5,30,5,pi/2)
  missile.drum(ink,0,7,28,5.1,3,5.1,pi/2)
  missile.drum(orange,0,7,38,5,10,.1,pi/2)
  const pivot = rack.mount(root,'rack')
  pivot.position.set(0,28,-24)
  missile.mount(pivot,'missile')
}

// Resolve animated meshes once per clone. Reset all poses on pool reuse.
export function animateEnemyModel(model, enemy, time) {
  if (model.name==='director') {
    model.scanner ??= model.getObjectByName('scanner')
    model.scanner.rotation.y=time*1.4
  } else if (model.name==='tank' || model.name==='siege' || model.name==='burner') {
    model.turret ??= model.getObjectByName('turret')
    model.turret.rotation.y=(enemy.aimAngle ?? 0)-(enemy.angle ?? 0)
  } else if (model.name==='submarine') {
    const dive=enemy.dive ?? 0
    model.hull ??= model.getObjectByName('body')
    model.trace ??= model.getObjectByName('submergedHull')
    model.hull.position.y=-25*dive
    model.trace.visible=dive>0
    model.trace.material.opacity=.6*Math.min(1,dive*2.5)-.15*dive
  } else if (model.name==='rotor') {
    model.hub ??= model.getObjectByName('rotorHub')
    model.leftPod ??= model.getObjectByName('leftPod')
    model.rightPod ??= model.getObjectByName('rightPod')
    model.hub.rotation.y = time*13
    model.leftPod.visible = (enemy.pods?.[0]?.hp ?? 1)>0
    model.rightPod.visible = (enemy.pods?.[1]?.hp ?? 1)>0
  } else if (model.name==='launcher') {
    model.rack ??= model.getObjectByName('rack')
    model.missile ??= model.rack.getObjectByName('missile')
    const turn=(enemy.aimAngle ?? 0)-(enemy.angle ?? 0)
    const deploy=enemy.deploy || 0
    model.rack.rotation.set(-.5*deploy,Math.atan2(Math.sin(turn),Math.cos(turn))*deploy,0,'YXZ')
    model.missile.visible = !enemy.fired
  }
}

// These detachable batteries sit above blackened sockets. Their projected
// centres and gun tips line up with the targeting reticles and muzzle flashes.
function battery(root,parts,side,span,y) {
  const unit=parts.mount(root,side<0 ? 'leftBattery' : 'rightBattery',36)
  unit.position.set(side*span,y,(6+.5*y)/.866)
  return unit
}

function surveyDisc(root,body) {
  const profile=[
    [0,35,0x345369],[14,33,0x203142],[22,27,ink],[24,24,steel],
    [31,24,0x605951],[38,19,navy],[64,18,ink],[68,20,steel],
    [72,20,0x616a70],[95,14,0x48545a],[121,9,steel],[130,7,ink],
    [135,6,0xb8582c],[142,5,0x595f5e],[156,2,steel],[161,0,ink],
    [157,-4,0x576368],[113,-13,navy],[71,-18,ink],[0,-20,ink]
  ]
  body.shell(profile,64,([r,h],a)=>[r*Math.cos(a),h,.535*r*Math.sin(a)])
  // The narrow clockwise index and counterweight revolve around the glass blister.
  const scanner=new Parts()
  scanner.drum(0x544939,0,0,0,34,3,33,0,40)
  scanner.drum(ink,0,1,0,31,3,31,0,40)
  for (let i=0;i<24;i++) {
    const a=i*pi/12
    scanner.box(i%6 ? steel : amber,31*Math.sin(a),3,31*Math.cos(a),i%6 ? 2 : 5,1.4,6,a)
    const r=148
    body.box(i%3 ? ink : 0x92cfcf,r*Math.sin(a),4,.535*r*Math.cos(a),5,2,3,Math.atan2(Math.sin(a)*.535,Math.cos(a)))
  }
  for(let i=0;i<36;i++){
    const a=i*pi/18
    scanner.box(i%9===0 ? 0x8bc9cc : i%3===0 ? 0xab7f4b : 0x4d575c,
      51*Math.sin(a),.5,51*Math.cos(a),i%9===0 ? 7 : 4,2,i%3===0 ? 16 : 10,a)
  }
  scanner.box(amber,0,4,30,5,3,10)
  scanner.box(0x9eeaff,0,5,30,3,2,8)
  scanner.box(navy,0,4,-27,14,3,8)
  const dial=new Group()
  dial.scale.z=.535
  root.add(dial)
  scanner.mount(dial,'scanner').position.y=20
  for (const s of sides) {
    body.drum(ink,s*102,16,20,20,9,18)
    body.drum(0x453933,s*102,20,20,14,4,12)
    for(let i=0;i<7;i++) body.box(navy,s*(74+i*7),17-i*.37,-12,3,3,12,s*.27)
    const pod=new Parts()
    pod.drum(0x693729,0,0,0,17,7,17)
    pod.drum(steel,0,5,0,16,6,14)
    pod.drum(ink,0,8,0,13,2)
    pod.oval(0x558c9c,0,9,0,10,7,10)
    for (const side of sides) {
      pod.drum(navy,side*6,0,17,4,23,3,pi/2)
      pod.drum(steel,side*6,0,31,2,15,2,pi/2)
      pod.drum(orange,side*6,0,35,3,4,3,pi/2)
    }
    battery(root,pod,s,102,25)
    body.drum(ink,s*8,13,46,4,23,4,pi/2)
  }
}

function rigidAirship(root,body) {
  // Broadside view of a ribbed envelope, cruciform stern fins and an underslung bridge.
  body.shell([
    [-161,2,navy],[-145,17,0x727a75],[-123,27,0x8c9087],[-98,36,0xacaa93],
    [-93,38,0x883c24],[-86,40,0xbbb69f],[-49,48,0x9c9b8e],[6,52,0xb6b4a5],
    [61,51,0xada999],[99,46,0xa09e91],[125,39,0x838884],[140,32,0x883c24],
    [145,29,0xa98e65],[155,22,0x626d6d],[163,12,navy],[167,.2,ink]
  ],32,([x,r],a)=>[x,r*Math.cos(a),r*Math.sin(a)])
  for (const s of sides) {
    body.box(0x70685c,0,4,46*s,124,4,5)
    body.box(ink,s*81,26,41,14,6,5)
    body.box(amber,s*81,29,41,8,2,3)
    body.box(navy,s*93,36,35,5,3,34,-s*.65)
  }
  body.box(ink,0,-1,49,133,18,12)
  body.box(0x665f53,0,9,51,94,18,15)
  body.box(steel,0,18,51,78,3,16)
  for(let i=-5;i<=5;i++) body.box(0x1d3136,6*i,12,59,4,6,1.5)
  turret(body,0,18,46,11,2)
  body.box(navy,-148,19,0,27,55,4,0,0,.36)
  body.box(orange,-157,46,0,26,4,4)
  for (const s of sides) {
    body.box(navy,-145,0,34*s,36,5,47,-s*.47)
    body.box(0xab542e,-155,0,55*s,36,6,6,-s*.47)
    for (const i of [0,1]) {
      const x=s*(92+35*i)
      body.box(navy,x,21,24,5,11,62)
      body.box(steel,x,28,21,3,3,48)
    }
    body.box(ink,s*122,27,26,56,11,28)
    body.box(0x4c3f36,s*122,33,26,43,3,23)
    turret(body,s*64,24,38,10,2)
    const engine=new Parts()
    engine.shell([[-27,4,ink],[-25,10,orange],[-21,12,navy],[-14,13,steel],[10,13,armor],
      [18,12,ink],[23,11,orange],[26,9,navy],[29,1,ink]],
    16,([x,r],a)=>[x,r*Math.cos(a),r*Math.sin(a)])
    for (let i=-2;i<3;i++) engine.box(ink,i*5,12,0,2,2,10)
    engine.drum(ink,0,0,24,5,26,4,pi/2)
    engine.drum(orange,0,0,35,5,4,5,pi/2)
    const unit=battery(root,engine,s,122,42)
    const blades=new Parts()
    blades.add(new CylinderGeometry(3,5,12,8),steel,0,0,0,0,0,pi/2)
    for (let i=0;i<3;i++) {
      const a=i*2*pi/3
      blades.box(ink,0,10*Math.cos(a),10*Math.sin(a),3,20,3,0,a)
      blades.box(amber,0,20*Math.cos(a),20*Math.sin(a),3,4,3,0,a)
    }
    blades.mount(unit,'fan').position.x=-29
  }
}

function siegeWalker(root,body) {
  // Dark central spine is left standing after the shoulders and chest plates break away.
  body.box(ink,0,8,3,135,41,50)
  body.box(0x51483d,0,32,8,91,38,58)
  body.box(steel,0,50,12,70,12,48)
  body.box(navy,0,50,36,56,17,18)
  body.box(0xdc6f34,0,53,44,41,7,5)
  body.box(0xffdfa1,0,54,46,21,3,3)
  body.drum(ink,0,31,2,29,51,26,0,12)
  body.drum(orange,0,57,2,22,4,19)
  body.drum(amber,0,60,2,13,3,12)
  body.drum(ink,0,22,48,12,32,11,pi/2)
  body.drum(steel,0,22,55,14,9,14,pi/2)
  const cap=new Parts()
  cap.drum(ink,0,57,1,31,4,30,0,8)
  cap.box(armor,0,60,1,57,13,44)
  cap.box(0x87887a,0,67,9,46,3,21)
  cap.box(ink,0,67,-11,46,3,12)
  for(let i=-3;i<=3;i++) cap.box(steel,i*6,69,-11,3,2,12)
  cap.box(orange,0,69,9,7,2,21)
  for(const s of sides){
    cap.box(0x4d4e44,s*15,69,12,12,3,11)
    cap.box(amber,s*15,71,15,8,2,2)
    cap.drum(ink,s*17,71,7,3.5,3,3,0,8)
    body.box(0x958473,s*26,52,37,9,16,18,-s*.3)
    body.box(0x655c52,s*17,27,46,7,15,23,-s*.22)
    body.box(steel,s*27,9,35,5,15,18,0,.32)
  }
  cap.mount(root,'breastplate')
  const guards=new Parts()
  for (const s of sides) {
    body.box(ink,s*86,23,13,65,22,31)
    body.box(steel,s*78,31,11,14,14,7)
    body.box(steel,s*78,31,23,14,14,7)
    body.box(0x533d2b,s*76,32,18,6,16,33)
    body.box(0x797767,s*53,30,26,28,23,27,s*.12,.36)
    body.box(ink,s*53,35,37,18,9,9,s*.12)
    body.box(amber,s*53,37,42,13,4,3,s*.12)
    body.drum(navy,s*108,19,16,24,20,20,0,8)
    body.drum(0x5c3c2b,s*108,29,16,14,2)
    body.box(armor,s*54,28,0,31,35,53,s*.16)
    body.drum(ink,s*50,40,2,13,12)
    for (let i=0;i<3;i++) body.box(orange,s*50,47,-4+i*6,16,2,3)
    guards.box(0x868371,s*53,49,3,34,11,66,.12*s,0,-s*.15)
    guards.box(0x9d462b,s*53,56,18,32,2,8,.12*s,0,-s*.15)
    guards.box(ink,s*53,56,-10,19,2,24)
    for(let i=0;i<4;i++) guards.box(steel,s*53,57,-18+i*5,19,3,2)
    guards.box(ink,s*53,55,7,31,3,3)
    guards.box(0x928775,s*53,53,26,25,6,8,.1*s,.55)
    for (const edge of sides) {
      guards.box(0xa49b82,s*(53+edge*13),57,-8,3,3,31)
      for (const z of [-21,3,20]) guards.drum(ink,s*(53+edge*12),59,z,1.8,2,1.6,0,6)
    }
    const arm=new Parts()
    arm.box(ink,0,0,0,51,26,39)
    arm.drum(armor,0,9,-4,29,17,25,0,8)
    arm.box(0x868474,0,19,-5,37,4,26)
    arm.box(0xb3542b,0,22,-6,8,2,27)
    arm.box(ink,0,22,-19,27,3,4)
    arm.box(steel,0,19,12,30,5,4)
    for (const edge of sides) {
      arm.box(0x45483c,edge*11,22,-4,9,3,19)
      for(let i=0;i<4;i++) arm.box(ink,edge*11,24,-11+i*4,7,1,2)
      arm.drum(ink,edge*17,22,-15,1.8,2,1.6,0,6)
      arm.drum(ink,edge*17,22,5,1.8,2,1.6,0,6)
      arm.box(0x797060,edge*22,17,-4,6,7,18)
    }
    arm.box(ink,s*21,5,3,8,14,35)
    for (const dir of sides) {
      arm.drum(ink,dir*10,0,19,8,21,7,pi/2)
      arm.drum(steel,dir*10,0,30,5,15,5,pi/2)
      arm.drum(orange,dir*10,0,35,7,5,7,pi/2)
      arm.drum(ink,dir*10,0,39,7,4,7,pi/2)
    }
    battery(root,arm,s,108,39)
    const leg=new Parts()
    leg.box(ink,0,0,0,30,29,34)
    leg.box(armor,0,-6,16,37,15,46)
    leg.box(0x847e6a,0,9,12,36,18,27)
    for (let i=-1;i<=1;i++) leg.box(steel,i*12,-7,37,10,13,13)
    leg.drum(ink,0,16,13,14,5,12,0,8)
    leg.drum(0xab8c55,0,19,13,9,4,7,0,8)
    for(const edge of sides) {
      leg.box(ink,edge*14,18,12,5,5,21)
      leg.box(steel,edge*14,21,11,3,3,16)
    }
    leg.mount(root,s<0 ? 'leftStep' : 'rightStep').position.set(s*52,-10,18)
  }
  guards.mount(root,'shoulders')
}

// Match the native orthographic battery projection. Keep the authored depth
// and recompute from the unloaded joint every frame to prevent cumulative drift.
export function alignBossBatteries(model, enemy) {
  const frame=model.leftBattery.parent
  const inverse=model.inverse ??= model.quaternion.clone()
  inverse.copy(model.quaternion).invert()
  const frameInverse=model.frameInverse ??= frame.quaternion.clone().invert()
  for (let i=0;i<2;i++) {
    const unit=i ? model.rightBattery : model.leftBattery
    const x=enemy.mounts[i].offset
    const rest=unit.rest ??= unit.position.clone()
    const p=unit.position.copy(rest).applyQuaternion(frame.quaternion).applyQuaternion(model.quaternion)
    const dy=6-enemy.angle*x+.5*p.y-.8660254*p.z
    p.set(x,p.y-.5*dy,p.z+.8660254*dy).applyQuaternion(inverse).applyQuaternion(frameInverse)
  }
}

export function animateBossModel(model, enemy, time) {
  const left=model.leftBattery ??= model.getObjectByName('leftBattery')
  const right=model.rightBattery ??= model.getObjectByName('rightBattery')
  left.visible=enemy.mounts[0].hp>0
  right.visible=enemy.mounts[1].hp>0
  const phase=enemy.phase
  if (model.name==='disc') {
    model.scanner ??= model.getObjectByName('scanner')
    model.scanner.rotation.y=time*(phase===1 ? 1.4 : 2.2)
  } else if (model.name==='airship') {
    left.fan ??= left.getObjectByName('fan')
    right.fan ??= right.getObjectByName('fan')
    left.fan.rotation.x=time*23
    right.fan.rotation.x=-time*23
  } else if (model.name==='mech') {
    model.guards ??= model.getObjectByName('shoulders')
    model.plate ??= model.getObjectByName('breastplate')
    model.leftStep ??= model.getObjectByName('leftStep')
    model.rightStep ??= model.getObjectByName('rightStep')
    model.guards.visible=phase<2
    model.plate.visible=phase<3
    const stride=time*4.5
    const lateral=13*Math.cos((enemy.age || 0)*.78*(enemy.drive || 1))*Math.cos(stride)
    model.leftStep.position.x=-52-lateral
    model.rightStep.position.x=52+lateral
    const lift=Math.sin(stride)
    model.leftStep.position.y=-10+Math.max(0,lift)*10
    model.rightStep.position.y=-10+Math.max(0,-lift)*10
    model.leftStep.position.z=18-Math.cos(stride)*12
    model.rightStep.position.z=18+Math.cos(stride)*12
  }
}

export function makeModel(kind, airframe=0, paint=0) {
  const model = new Group()
  const frame = new Group()
  model.name = kind
  model.add(frame)
  const parts = new Parts()
  if (kind === 'tank') tank(frame,parts)
  else if (kind === 'siege') tank(frame,parts,true)
  else if (kind === 'burner') flameBunker(frame,parts)
  else if (kind === 'disc') surveyDisc(frame,parts)
  else if (kind === 'airship') rigidAirship(frame,parts)
  else if (kind === 'mech') siegeWalker(frame,parts)
  else if (kind === 'rotor') gunship(frame,parts)
  else if (kind === 'launcher') mobileLauncher(frame,parts)
  else if (kind === 'leader' || kind === 'raider') strikeFlight(parts,kind==='leader')
  else if (kind === 'director') {
    fort(parts)
    // A rotating open-frame rangefinder behind the elevated twin guns.
    parts.drum(steel,0,27,-24,3,33)
    const array=new Parts()
    for (const side of sides) array.box(ink,0,side*6,0,34,2,3)
    for (let j=-4;j<=4;j++) array.box(0xb3b39a,j*4,0,0,1.3,11,2)
    array.box(orange,0,8,0,5,2,3)
    array.mount(frame,'scanner').position.set(0,44,-24)
  } else if (kind === 'courier') {
    aircraft(frame,parts,'fighter')
    for (const side of sides) {
      const x=side*20
      parts.oval(0x3a5149,x,-2,1,5,5,16)
      parts.box(0xd4ae58,x,2,1,9,2,11)
      for (const z of [-3,5]) parts.box(ink,x,3.3,z,10,1.1,1.2)
      parts.box(0xf3e4be,side*11,3,3,5,1.6,16)
    }
  } else if (kind === 'fort') fort(parts)
  else if (kind === 'boss') fortress(frame, parts)
  else if (kind === 'boat') patrolBoat(parts)
  else if (kind === 'submarine') submarine(frame,parts)
  else if (kind === 'ship' || kind === 'carrier') warship(frame,parts,kind==='carrier')
  else if (kind === 'heavy-tank') crawler(frame,parts)
  else if (kind === 'heavy-fort') bastion(frame,parts)
  else if (kind === 'train') railBattery(frame,parts)
  else if (kind === 'wing') flyingWing(frame,parts)
  else if (kind==='wingman') wingman(parts)
  else if (kind==='player' && airframe) squadron(frame,parts,airframe,finishes[paint])
  else if (kind==='player') interceptor(frame,parts,finishes[paint])
  else aircraft(frame, parts, kind)
  const hull = parts.mount(frame, 'body')
  if (typeof document !== 'undefined' && kind!=='wingman' && kind!=='formation') weather(hull, kind, airframe, paint)
  return model
}

// Torn outer wing, with a bent spar and an exposed rib at the fracture.
// The whole wreckage batch shares this geometry and material.
export function wreckPanel() {
  const sheet=new Parts()
  sheet.shell([
    [-9,-6,5,1.1,0x414443],[-7,-6,5,1.25,0x64665c],[3,-4,4,.82,0x383631],
    [4,-3.7,4,.8,0xb35124],[8,-2,3,.48,0x733720],[9,0,2,.15,0x2b2521]
  ],8,([x,z0,z1,h],a)=>[x,h*Math.cos(a)+Math.max(0,x)*.34,z0+(z1-z0)*(.5+.5*Math.sin(a))])
  sheet.box(0x282a2c,-8,0,0,1.4,2.6,11)
  sheet.box(0xc5bca6,-10,.3,-3,6,.6,.63,.08,.18,-.19)
  sheet.box(0x19191a,-1,.65,2,14,.67,2.2,.07,0,.09)
  return sheet.mount(new Group(),'wreckage',16)
}

// A reflected horizon, pale cloud band and sun glint for the curved canopy.
let sky
function reflection() {
  if (sky) return sky
  const faces = []
  const size = 96
  for (let face = 0; face < 6; face++) {
    const map = document.createElement('canvas')
    map.width = map.height = size
    const ctx = map.getContext('2d')
    const pixels = ctx.createImageData(size,size)
    for (let i = 0; i < size*size; i++) {
      const a = ((i%size)+.5)*2/size-1, b = (Math.floor(i/size)+.5)*2/size-1
      let [x,y,z] = [[-1,-b,-a],[1,-b,a],[-a,1,b],[-a,-1,-b],[-a,-b,1],[a,-b,-1]][face]
      const length = Math.hypot(x,y,z)
      x /= length
      y /= length
      z /= length
      const horizon = Math.exp(-((y-.065)**2)*130)
      const cloud = Math.exp(-((y-.34+.047*Math.sin(12*x+7*z)+.021*Math.cos(24*z))**2)*113)
      const glint = Math.max(0, -.54*x+.76*y-.36*z)**54
      const light = horizon*148 + cloud*113 + glint*210
      const k = Math.max(0,y)
      pixels.data.set([24+38*k+light,38+74*k+light,49+106*k+light,255],i*4)
    }
    ctx.putImageData(pixels,0,0)
    faces.push(map)
  }
  sky = new CubeTexture(faces)
  sky.colorSpace = SRGBColorSpace
  sky.needsUpdate = true
  return sky
}

// Original single-seat naval interceptor. Span and hardpoints match the combat footprint.
const interceptorStock=[0xe1e4e0,silver,red]
function interceptor(root, body, [alloy,silver,red]=interceptorStock) {
  const section = ([z, r, h, y], a) => [r * Math.cos(a), y + h * Math.sin(a), z]
  const oxide = 0x793a29
  const cowl = 0x3f453a
  body.shell([
    [-31.65,.1,.1,0,ink], [-31.5,5.45,5.4,0,red], [-31,6.1,6.05,0,red],
    [-30,6.55,6.5,0,red], [-28,6.7,6.6,0,red], [-24.8,6.8,6.7,0,oxide],
    [-24.6,6.78,6.69,0,silver], [-24,6.8,6.7,0,alloy], [-21,6.86,6.8,0,steel],
    [-20.6,6.7,6.7,0,ink], [-19.6,6.1,6.1,0,steel], [-19,6.25,6.44,0,silver],
    [-13,6.4,6.9,.12,alloy], [-7,6.15,7.12,.22,alloy], [2,5.55,6.45,.38,silver],
    [8,4.68,5.72,.49,alloy], [15,3.67,4.71,.66,navy], [16,3.54,4.56,.74,alloy],
    [17,3.42,4.44,.81,red], [19.75,3.1,4.17,.92,alloy], [21,2.96,3.98,1,navy],
    [22,2.88,3.8,1.12,silver], [29,2.06,2.98,1.23,alloy],
    [34,1.43,1.72,1.5,steel], [36.5,.1,.16,1.74,ink]
  ], 44, section)

  // Intake, annular radiator, overlapping cooling gills and exhaust pipes.
  body.drum(ink,0,0,-31.6,5.12,.35,5.12,pi/2,32)
  body.drum(steel,0,0,-31.95,2.25,1,2.8,pi/2,24)
  for (let i=0;i<22;i++) {
    const a=i*pi/11, x=Math.cos(a), y=Math.sin(a)
    body.box(i%3===0 ? 0xa2a7a4 : 0x7d8787,x*6.62,y*6.59,-20.22,.55,1.82,2.8,0,0,a)
    body.box(armor,x*4.16,y*4.16,-31.84,1.97,.58,.33,0,0,a)
  }
  propeller(root,0,-33,13.5,red)
  body.shell([
    [-24,.08,.1,6.64,cowl],[-22,2.26,.63,6.31,cowl],[-17,3.72,1.4,5.91,cowl],
    [-12,3.96,1.51,6.1,ink],[-10,3.98,1.61,6.1,ink],[1,4.04,1.21,6.16,ink],
    [6,3.55,1.26,5.77,steel],[11,.07,.13,5.96,steel]
  ], 28, section)
  for (const side of sides) {
    for (let i=0;i<5;i++) {
      body.box(ink,side*5.69,2.76,-18.6+i*1.23,1.16,1.67,1.04,0,0,side*.42)
      body.box(0x795c4b,side*6.03,2.83,-18.84+i*1.23,1.09,1.4,.7,side*.36,0,side*.42)
    }
    // Tapered semi-elliptic wings. The leading edge is rounder than the thin trailing edge.
    const wing = [
      [0,-17,12,-.75,2.15,alloy],[6,-17,10,-.83,1.95,alloy],[10,-16.8,8,-.84,1.74,silver],
      [14,-16.6,6.94,-.59,1.53,alloy],[21,-15.8,6.2,.14,1.45,alloy],
      [29,-14.7,5.18,1.03,1.2,silver],[36,-13.28,4.6,1.79,1,alloy],
      [41,-12.04,4,2.36,.85,navy],[41.53,-11.88,3.9,2.42,.84,alloy],
      [42,-11.72,3.7,2.47,.81,red],[44,-10.84,3.13,2.68,.74,red],
      [46,-9.38,1.95,2.9,.55,red],[46.8,-7.66,.33,2.98,.4,red],
      [47,-6.5,-1.3,3,.23,red],[47,-4,-4,3,0,red]
    ]
    body.shell(wing,32,([x,z0,z1,y,h],a) => {
      const u = .5 + side*.5*Math.sin(a)
      return [side*x,y+h*Math.cos(a)*(1.4-.91*u),z0+(z1-z0)*u]
    })
    body.oval(silver,side*5.46,-.42,-1.52,2.08,2.15,14.6)
    body.oval(0x505650,side*9.3,-.82,-16.4,2.43,1.06,1.08)
    body.oval(ink,side*9.3,-.82,-16.74,1.95,.74,1.04)
    for (const x of [15.2,17.3,19.4]) {
      body.drum(ink,x*side,-.45,-16,.5,4.8,.5,pi/2)
      body.drum(steel,x*side,-.45,-18.3,.61,.72,.61,pi/2)
      body.drum(ink,x*side,-.45,-18.7,.37,.2,.37,pi/2)
    }
    body.oval(side>0 ? 0x5bf2b8 : 0xff7262,side*46.77,3,-6.53,.23,.31,.91)
    body.shell([
      [0,26.8,7,alloy],[3,27,6.7,alloy],[10,28.5,5.33,silver],[14,29.36,4.2,alloy],
      [15.8,29.74,3.56,red],[17,30,2.76,red],[17.52,30,1.66,red],[17.8,30,0,red]
    ],18,([x,z,d],a)=>[x*side,2+x*.055+.66*Math.cos(a),z+d*side*Math.sin(a)])
  }
  body.shell([
    [1,26.2,9.7,1.26,alloy],[5,28.2,7.5,.94,alloy],[7,29.8,6.2,.74,navy],
    [8,30.34,5.7,.65,silver],[10.2,31.4,4.92,.48,red],[13,32.5,4,.27,red],
    [14.1,33,2.92,.16,red],[14.3,33.8,0,.01,red]
  ],24,([y,z,d,w],a)=>[w*Math.sin(a),y,z+d*Math.cos(a)])
  pilotStation(root,body,section)
}

// Each airframe has its own planform. Rows run root to tip, with leading and
// trailing edges, dihedral, airfoil thickness and a colour for the next panel.
function squadron(root,body,id,finish) {
  const [base,shadow,marking,trim]=finish ?? [
    null,
    [0xa03420,0x762316,0xf2c54a,0xe4dbbb],
    [0x29506b,0x112a43,0xf5d06f,0xc8d7dd],
    [0x84814f,0x505334,0xd66926,0xcdbb89],
    [0x8b968d,0x515e5e,0xe7bd56,0xd5d7c7],
    [0x32374a,0x1a1f2e,0xc65432,0x929aad]
  ][id]
  const swift=id===1, gull=id===2, gunship=id===3, twin=id>=4, owl=id===5
  const axis=([z,r,h,y],a)=>[r*Math.cos(a),y+h*Math.sin(a),z]
  if (twin) {
    const tail=owl ? 17 : 39
    body.shell([
      [-33,.1,.1,0,ink],[-31,3.6,3.5,.1,marking],[-26,5.8,5.3,.2,shadow],
      [-23,6.7,6.3,.4,base],[-15,7.2,7.4,.4,base],[-10,7.2,7.6,.5,shadow],
      [0,7.1,7.5,.55,base],[10,6.4,6.1,.8,base],[tail*.86,2.3,2.8,1.6,trim],
      [tail,.3,.3,1.8,ink]
    ],36,axis)
    for (const s of sides) {
      for (const x of [2.1,4.4]) {
        body.drum(ink,x*s,1,-31,.68,x===2.1 ? 15 : 10,.64,pi/2)
        body.drum(steel,x*s,1,x===2.1 ? -37 : -35,.84,1.1,.84,pi/2)
      }
      body.oval(shadow,s*6,0,-6,3.6,4,14)
      body.box(trim,s*6,3.9,-8,1,1,8)
    }
    if (!owl) {
      body.drum(ink,0,5,14,4.1,2)
      body.oval(0x445967,0,6,14,3.7,3.4,4.7)
      for (const s of sides) body.drum(ink,s*1.1,7,21,.36,10,.36,pi/2)
    }
  } else {
    const r=swift ? 4.7 : gunship ? 7.3 : 6.6
    body.shell([
      [-33,.1,.1,0,ink],[-32,r*.92,r*.92,0,marking],[-31,r,r,0,marking],
      [-29,r,r,0,shadow],[-22,r,r,0,trim],[-21,r*1.02,r*1.02,0,shadow],
      [-19,6,6.2,.1,base],[-11,6.1,7,.1,base],[-6,6.1,7.2,.2,base],
      [2,5.8,6.4,.4,shadow],[7,5.2,5.8,.55,base],[14,4,4.7,.8,trim],
      [15,3.8,4.5,.88,shadow],[18,3.4,4.2,1,marking],[21,3,3.9,1.2,base],
      [31,2,2.5,1.5,base],[37,.3,.3,2,ink]
    ],40,axis)
    body.drum(ink,0,0,-32,r*.78,1,r*.73,pi/2,24)
    for(let i=0;i<18;i++) {
      const a=i*pi/9
      body.box(steel,Math.cos(a)*r*.53,Math.sin(a)*r*.53,-32.5,r*.34,.41,.45,0,0,a)
      body.box(shadow,Math.cos(a)*r,Math.sin(a)*r,-21,.72,1.49,2.4,0,0,a)
    }
    propeller(root,0,-33.6,swift ? 12 : 14,marking)
    body.oval(shadow,0,-4,-20,3.4,4.4,8)
    body.oval(ink,0,-6.2,-25,2.4,1.6,1.6)
  }
  const profiles=[
    null,
    [[0,-16,10,-1,2,base],[8,-16,8,-.9,1.7,shadow],[13,-15,7,0,1.55,base],
      [21,-13,5.6,.9,1.4,base],[32,-9.8,3.5,2.1,1,trim],[33,-9.4,3.4,2.3,.95,shadow],
      [34,-9,3.25,2.5,.89,marking],[38,-7.5,2.1,3.1,.63,marking],[38.5,-7,1.5,3.15,.45,marking],
      [38.5,-2,-2,3.15,0,marking]],
    [[0,-17,10,.4,2.6,base],[7,-17,8,.1,1.9,shadow],[14,-17,7,-3,1.68,base],
      [17,-16.7,6.6,-3,1.54,ink],[18,-16.4,6.4,-2.6,1.5,base],[27,-14,5.7,.6,1.23,base],
      [37,-11,4,4.4,.95,trim],[39,-10.2,3.4,5.2,.9,shadow],[42,-9,2.6,6.3,.83,marking],
      [45,-7.4,1,7.4,.67,marking],[47,-3,-3,8.3,0,marking]],
    [[0,-19,12,-1,2.6,shadow],[10,-19,11,-1,2.45,base],[18,-18,10,-.4,2.1,base],
      [25,-17,8,.4,1.9,shadow],[36,-15,6,1.7,1.62,base],[39,-14.8,5.8,2,1.5,trim],
      [41,-14.2,5.5,2.2,1.4,marking],[45,-13,5,2.6,1.1,marking],[46,-11,3,2.7,.82,shadow],
      [46,-5,-5,2.7,0,shadow]],
    [[0,-18,12,0,3,base],[16,-18,12,0,2.6,shadow],[23,-17,10,.9,2.3,base],
      [27,-16,9,1.2,2,base],[38,-12,7,1.9,1.42,trim],[40,-11,6.7,2,1.32,shadow],
      [44,-9,6,2.4,1.19,marking],[48,-7,5,2.8,.86,marking],[49,-5,2,3,.51,marking],
      [49,-2,-2,3,0,marking]],
    [[0,-20,9,1,2.1,shadow],[13,-18,9,.45,2,base],[20,-16,8,.8,1.8,shadow],
      [28,-12,7,1.2,1.52,base],[38,-8,6,1.8,1.24,trim],[39,-7,5.9,1.9,1.1,shadow],
      [43,-5,5.5,2.2,.97,marking],[46,-3,5,2.4,.82,marking],[48,0,4,2.6,.45,marking],
      [48,2,2,2.6,0,marking]]
  ]
  for (const s of sides) {
    const profile=profiles[id]
    body.shell(profile,32,([x,z0,z1,y,h],a)=>{
      const u=.5+s*.5*Math.sin(a)
      return [s*x,y+h*Math.cos(a)*(1.4-.91*u),z0+(z1-z0)*u]
    })
    const [tip,z,,y]=profile.at(-1)
    body.oval(s>0 ? 0x5bf2b8 : 0xff7262,s*(tip-.24),y,z,.37,.4,.85)
    if (twin) {
      const x=s*17
      const engineTail=owl ? 38 : 17
      body.shell([
        [-26,.1,ink],[-25.8,5,marking],[-23,5.6,shadow],[-16,5.8,base],[-14,5.95,trim],
        [-13,5.9,shadow],[-11,5.6,base],[4,4.6,base],[11,3.2,base],
        [engineTail-4,owl ? 1.95 : 2.45,shadow],[engineTail,.3,steel]
      ],32,([z,r],a)=>[x+r*Math.cos(a),Math.max(0,z*.07)+r*Math.sin(a),z])
      body.drum(ink,x,0,-25.8,4.2,.38,4.1,pi/2)
      propeller(root,x,-26.8,12.4,marking)
      for(let j=0;j<18;j++) {
        const a=j*pi/9
        body.box(steel,x+Math.cos(a)*3.2,Math.sin(a)*3.2,-26,1.42,.47,.48,0,0,a)
        body.box(shadow,x+Math.cos(a)*5.73,Math.sin(a)*5.73,-14,.87,1.24,2.3,0,0,a)
      }
      for(const q of sides) body.drum(ink,x+q*4,3,-9,.69,8,.57,pi/2)
      if (owl) {
        body.box(trim,x,2,23,4.7,4.5,1)
        body.box(marking,x,2,25,4.4,4.25,2.7)
      }
    } else {
      for (let j=0;j<5;j++) body.box(ink,s*5.83,2.1,-18.1+j*1.2,1.14,1.42,.76,.31*s,0,.27*s)
      if (gunship) {
        const x=s*17
        body.oval(shadow,x,-1.25,-10,3.35,3.63,18)
        body.drum(ink,x,-1.1,-26,1.8,11,1.75,pi/2)
        body.drum(steel,x,-1.1,-34,1.2,13,.93,pi/2)
        body.drum(ink,x,-1.1,-40,1.46,5,1.3,pi/2)
        for(let j=0;j<3;j++) body.box(silver,x,-1.1,-38.6-j,3,.42,.46)
      } else {
        const x0=gull ? 22 : 15
        const y0=gull ? -1.1 : .32
        for(let i=0;i<3;i++) {
          body.drum(ink,s*(x0+1.55*i),y0,-15,.48,6,.41,pi/2)
          body.drum(steel,s*(x0+1.55*i),y0,-17.8,.55,.67,.55,pi/2)
        }
        if (gull) {
          body.drum(shadow,s*17.5,-2.7,-5,.53,21,.53,pi/2)
          body.oval(0xc9c4b3,s*13,-5.4,-6,2,2,10)
          body.box(steel,s*13,-3.8,-6,1.4,1,5)
        }
      }
    }
    const half=owl ? 21 : swift ? 14 : 18
    const tail=owl ? 32 : 29
    body.shell([[0,tail,6,base],[half*.65,tail+1,5,base],[half*.8,tail+1.3,4.2,trim],
      [half*.89,tail+2,3.6,marking],[half,tail+2,2,marking],[half,tail+2,0,marking]],
      18,([x,z,d],a)=>[x*s,2.6+x*.028+.8*Math.cos(a),z+d*s*Math.sin(a)])
    if (s===1 || owl) {
      const x=owl ? s*17 : 0
      body.shell([[1,tail-3,9.4,1.25,base],[6,tail,7.5,.92,base],[8,tail+1,6.5,.83,shadow],
        [10,tail+2,5.5,.64,marking],[13,tail+3,4,.54,marking],[15,tail+3,2,.22,trim],[15.4,tail+3,0,.1,trim]],
        22,([h,z,d,w],a)=>[x+w*Math.sin(a),h,z+d*Math.cos(a)])
    }
  }
  pilotStation(root,body,axis)
}

function pilotStation(root,body,section) {
  // Cockpit sill, seat, pilot, armour and transparent windscreen.
  body.oval(0x161f21,0,7,-1,3.42,1.04,9.43)
  body.box(0x493d2d,0,8.42,2.65,3.7,2.68,1.1,0,.19)
  body.oval(0x6a5138,0,8.04,.9,2.4,1.12,1.74)
  body.oval(0xb7a381,0,9.26,.02,1.52,1.45,1.61)
  body.oval(ink,0,9.45,-1.14,1.39,.53,.69)
  body.box(steel,0,9,-6.68,.81,.88,.42)
  const canopy = [
    [-10.3,.5,.39,7.5,ink],[-9.5,2.31,1.45,7.16,ink],[-6.35,3.45,3.98,7.04,ink],
    [-2.4,3.8,4.67,7.02,ink],[1.85,3.75,4.38,6.97,ink],[4.68,3.38,3.7,6.81,ink],
    [7.11,2.63,2.51,6.46,ink],[9.8,.41,.5,6.12,ink]
  ]
  const cover = new Parts()
  cover.shell(canopy.map(row=>[...row.slice(0,4),0x327191]),36,section)
  const glass=cover.mount(root,'canopy',103)
  glass.material.transparent=true
  glass.material.opacity=.57
  if (typeof document !== 'undefined') {
    glass.material.envMap = reflection()
    glass.material.combine = AddOperation
    glass.material.reflectivity = .61
  }
  glass.material.depthWrite=false
  for (const i of [1,2,4,6]) {
    const [z,w,h,y] = canopy[i]
    body.shell([[-.17,navy],[.06,silver],[.22,navy],[.24,navy]].map(([d,c],j)=>[z+d,w+(j===3 ? 0 : .18),h+(j===3 ? 0 : .18),y,c]),32,section)
  }
  body.box(steel,0,9.71,-7.91,.34,.3,4.27,0,-.68)
  body.box(navy,0,7.66,11.2,.29,4.78,.76,0,.22)
}

function livery(c,size,paint,id) {
  c.save()
  c.translate(size/2,size/2)
  c.scale(size/100,size/100)
  c.fillStyle=paint===1 ? '#798052' : '#23496b'
  c.fillRect(-50,-50,100,100)
  if (paint===1) {
    // Offset overlapping swaths of olive, spruce and earth across the wing roots.
    c.rotate(.48)
    for (let i=-3;i<=3;i++) {
      const x=i*24+id*4-9
      c.fillStyle=i%2 ? '#394831' : '#354734'
      c.beginPath()
      c.moveTo(x,-61)
      for (let y=-61;y<60;y+=30) {
        c.bezierCurveTo(x-21,y+15,x+17,y+12,x,y+30)
      }
      for (let y=59;y>-61;y-=30) {
        c.bezierCurveTo(x+27,y-14,x+1,y-16,x+12,y-30)
      }
      c.fill()
      for (let j=-2;j<=2;j++) {
        c.save()
        c.translate(x+14+5*Math.sin(i+j),j*23+6*Math.cos(i-j))
        c.rotate(i*2-j*.7)
        c.fillStyle=(i+j)%3 ? '#776046' : '#ae9967'
        c.beginPath()
        c.moveTo(-12,-1)
        c.bezierCurveTo(-9,-9,-3,-1,2,-5)
        c.bezierCurveTo(9,-10,14,0,8,3)
        c.bezierCurveTo(-3,1,-8,10,-12,-1)
        c.fill()
        c.restore()
      }
    }
  } else {
    // Faded blue leading edges, dark spine and paired recognition bands.
    for (const s of sides) {
      c.save()
      c.scale(s,1)
      c.fillStyle='#142c47'
      c.fillRect(0,-38,4.8,76)
      c.fillStyle='#48799b'
      c.beginPath()
      c.moveTo(7,-34)
      c.lineTo(50,-34)
      c.lineTo(50,-4)
      c.lineTo(7,-13)
      c.fill()
      c.rotate(-.15)
      const x=id===1 ? 15 : id>=4 ? 22 : 18
      c.fillStyle='#d4dfdf'
      c.fillRect(x,-15,2.4,27)
      c.fillRect(x+3.4,-15,.82,27)
      c.restore()
    }
    c.fillStyle='#9ebdcb'
    c.fillRect(-22,28,44,1.6)
  }
  c.restore()
}

// Project a shared top-down paint atlas across the merged airframe. The baked
// luminance doubles as a fine relief map for seams, rivet heads and worn paint.
function weather(mesh, kind, airframe, paint) {
  const plane = kind === 'player'
  const printed = plane && finishes[paint]
  const heavy = kind === 'boss' || kind === 'wing'
  const large = ['ship','carrier','heavy-tank','heavy-fort','train','disc','airship','mech'].includes(kind)
  const range = plane ? 100 : heavy || large ? 368 : 132
  const tile = document.createElement('canvas')
  const size = plane ? (printed ? 768 : airframe ? 1024 : 1536) : heavy ? 1024 : large ? 768 : 256
  tile.width = tile.height = size
  const c = tile.getContext('2d')
  let seed=13
  const random=()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296
  if (printed) livery(c,size,paint,airframe)
  const pixels=printed ? c.getImageData(0,0,size,size) : c.createImageData(size,size)
  for(let i=0;i<pixels.data.length;i+=4) {
    const shade=215+random()*39
    if (printed) {
      for (let j=0;j<3;j++) pixels.data[i+j]+=shade-237
    } else pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=shade
    pixels.data[i+3]=255
  }
  c.putImageData(pixels,0,0)
  c.translate(size/2,size/2)
  c.scale(size/range,size/range)
  function line(x,y,u,v,w,color) {
    c.strokeStyle=color
    c.lineWidth=w
    c.beginPath()
    c.moveTo(x,y)
    c.lineTo(u,v)
    c.stroke()
  }
  function seam(x,y,u,v,major=false) {
    const stroke = major ? .2 : .081
    line(x+.1,y+.1,u+.1,v+.1,stroke,'#ffffffdd')
    line(x,y,u,v,stroke,major ? '#21292cce' : '#23262583')
    const steps=Math.floor(Math.hypot(x-u,y-v)/.77)
    for(let i=0;i<steps;i++) {
      const a=x+(u-x)*i/steps+.23, b=y+(v-y)*i/steps+.23
      c.fillStyle='#202526ba'
      c.fillRect(a,b,.13,.13)
      c.fillStyle='#fff'
      c.fillRect(a+.07,b+.07,.09,.09)
    }
  }
  if(plane) {
    for(const side of sides) {
      c.save()
      c.scale(side,1)
      // Stamped alloy catches more sky on the leading edge. Darken the
      // joint beneath the fuselage and the area behind the gun ports.
      const joint=c.createLinearGradient(4,0,13,0)
      joint.addColorStop(0,'#071524cc')
      joint.addColorStop(.3,'#0e21396e')
      joint.addColorStop(1,'#1b304300')
      c.fillStyle=joint
      c.fillRect(4,-17,9,29)
      const skin=c.createLinearGradient(0,-17,0,9)
      skin.addColorStop(0,'#17253852')
      skin.addColorStop(.21,'#ffe5b834')
      skin.addColorStop(.48,'#e2eaf300')
      skin.addColorStop(.8,'#21344a33')
      skin.addColorStop(1,'#10273887')
      c.fillStyle=skin
      c.fillRect(8,-17,40,26)
      for (const x of [10,14,21,29,36]) {
        c.fillStyle=x===14 || x===29 ? '#2636441d' : '#eef9ff16'
        c.fillRect(x,-12, x===10 ? 4 : x===21 ? 8 : x===36 ? 5 : 7,14)
      }
      for (const x of [15.2,17.3,19.4]) {
        const soot=c.createLinearGradient(0,-17,0,-6)
        soot.addColorStop(0,'#21160eaa')
        soot.addColorStop(1,'#151e2400')
        c.fillStyle=soot
        c.fillRect(x-.53,-17,1.06,11)
      }
      // Wing skin, ammunition hatches and flap hinges.
      for(const x of [6.9,9.8,13.9,20.9,25.5,29,35.8,41.13,44]) seam(x,-17,x,8)
      seam(7,-12,44,-8.65)
      seam(7,-3.8,44,-2.98)
      seam(7,3.8,23,1.8,true)
      seam(23,1.8,44,.1,true)
      seam(23,1.8,23,8,true)
      seam(2.7,30.03,18,30.64,true)
      for (const x of [6,10.7,14.8]) seam(x,21,x,34)
      for(const z of [-27,-24.7,-16,-12,7.2,10.7,14.5,16.7,21.2,24,27,32]) seam(0,z,z>9 ? 4.6 : 6.5,z)
      for(const x of [14.4,16.5,18.6]) {
        c.fillStyle='#333c404f'
        c.fillRect(x,-8.9,1.55,4.2)
        c.fillStyle='#252e34'
        c.fillRect(x+.3,-8.47,.92,1.7)
      }
      for (const x of [8.1,11.6,23.9,39.2]) {
        c.strokeStyle='#222829b3'
        c.lineWidth=.12
        c.beginPath()
        c.arc(x,-6,1.15,0,pi*2)
        c.stroke()
        c.fillStyle='#442b2366'
        c.fillRect(x-.46,-6.2,.92,.4)
      }
      // Engine soot, chipped leading edges and wing walk.
      for (let i=0;i<700;i++) {
        const x=5+random()*3.8
        const z=-18+random()*9
        line(x,z,x+random()*2,z+random()*21,.055,'#28251d0a')
      }
      for(let i=0;i<1200;i++) {
        const x=10+random()*36
        const z=-17.4+(x-10)**2*.0047+random()**3*2
        line(x,z,x+.27,z+.073,.13,random()<.6 ? '#322f2396' : '#fffefb')
      }
      c.fillStyle='#353933c5'
      c.fillRect(7.12,-2.9,2.1,9.2)
      for(let i=0;i<90;i++) {
        const x=7.2+random()*1.75
        const z=-2.82+random()*8.9
        line(x,z,x+.3,z-.2,.09,'#bcbec082')
      }
      c.restore()
    }
    const badge=airframe===1 ? 27 : 32
    const offset=[-4.9,-3.6,-3,-5,-2.4,-1][airframe]
    const light=airframe || printed
    c.fillStyle=light ? '#efead7' : '#172633'
    c.beginPath()
    c.arc(-badge,offset,5.6,0,pi*2)
    c.fill()
    c.fillStyle=light ? '#142737' : '#f0eee3'
    c.beginPath()
    for(let i=0;i<10;i++){
      const a=i*pi/5, r=i%2 ? 2.08 : 5
      c.lineTo(-badge+Math.sin(a)*r,offset-Math.cos(a)*r)
    }
    c.fill()
    c.fillStyle=light ? '#ffffff' : '#252c30'
    c.font='bold 10px Arial'
    c.fillText(['27','09','52','41','68','13'][airframe],badge-5.7,offset+3.6,11.8)
    c.fillStyle=light ? '#ffde99' : '#783a28'
    for(let i=0;i<5;i++) c.fillRect(badge-5.35+i*2.35,offset+4.25,1.94,.26)
    if (!printed && (airframe===3 || airframe===4)) {
      for (let i=0;i<50;i++) {
        const x=(random()-.5)*90, z=(random()-.5)*70
        c.fillStyle=i%2 ? '#42371544' : '#ded4ad2a'
        c.beginPath()
        c.ellipse(x,z,5+random()*6,3+random()*3,-.65,0,2*pi)
        c.fill()
      }
    }
  } else if (heavy) {
    for (const side of sides) {
      c.save()
      c.scale(side,1)
      // Repainted panels, flap hinges, cowling soot and unit chevrons.
      for (let x=21;x<170;x+=9) {
        line(x,-42,x,33,.62,'#171e207d')
        line(x+.55,-42,x+.55,33,.48,'#ffffff80')
        c.fillStyle=random()<.5 ? '#19202b25' : '#ffffff17'
        c.fillRect(x,-33,9,48)
      }
      line(18,18,178,5,1.6,'#182323ab')
      line(18,19,178,6,.7,'#ffffefae')
      line(18,-29,178,-14,.9,'#20232470')
      line(6,90,68,94,1.2,'#151b21b0')
      for (let z=-62;z<105;z+=9) line(0,z,18,z,.74,'#1c282b80')
      for (const [x,z] of [[52,-57],[111,-47]]) {
        for (const sign of sides) {
          for (let i=0;i<90;i++) {
            const px=x+sign*(10+random()*6)
            line(px,z+25,px+sign*random()*5,z+32+random()*54,1,'#14120914')
          }
        }
      }
      c.fillStyle='#172127'
      c.beginPath()
      c.arc(149,-4,10.6,0,2*pi)
      c.fill()
      for (const sign of sides) line(149,-9,149+sign*7,0,3.7,'#ffb241')
      c.restore()
    }
  } else if (kind==='disc') {
    c.save()
    c.scale(1,.535)
    for (const r of [29,40,64,74,102,121,132,143,155]) {
      c.beginPath()
      c.arc(0,0,r,0,2*pi)
      c.lineWidth=.9
      c.strokeStyle='#11191acc'
      c.stroke()
    }
    for(let i=0;i<48;i++){
      const a=i*pi/24,x=Math.cos(a),z=Math.sin(a)
      line(66*x,66*z,156*x,156*z,.92,'#141b20ae')
      line(66*x+.72,66*z+.72,156*x+.72,156*z+.72,.44,'#fce5cac2')
    }
    c.restore()
  } else if (kind==='airship') {
    for(let x=-156;x<165;x+=19) {
      line(x,-62,x,62,.5,'#1b1c1b65')
      line(x+.7,-62,x+.7,62,.4,'#fef6dea3')
      c.fillStyle=random()<.5 ? '#241d1413' : '#fef7d217'
      c.fillRect(x,-57,19,114)
    }
    for(let z=-48;z<=48;z+=6) {
      c.beginPath()
      c.moveTo(-162,0)
      c.bezierCurveTo(-78,1.24*z,115,1.54*z,168,0)
      c.strokeStyle='#1d232955'
      c.lineWidth=.74
      c.stroke()
    }
    for (let i=0;i<240;i++){
      const y=8+random()*30
      const x=95+random()*48
      line(x,y,x-random()*43,y+random()*1.5,1.5,'#251b1208')
    }
    c.fillStyle='#292f30'
    c.font='bold 23px Arial'
    c.fillText('73',30,6)
  } else if (large) {
    for (let x=-180;x<=180;x+=12) {
      line(x,-70,x,71,.61,'#181b2272')
      line(x+.6,-70,x+.6,71,.48,'#ffffff6b')
      for (let z=-62;z<62;z+=7) {
        c.fillStyle=random()<.5 ? '#23190b2c' : '#fff2c920'
        c.fillRect(x,z,12,7)
      }
    }
    for (let z=-62;z<62;z+=7) line(-180,z,180,z,.53,'#2c251a78')
  } else {
    for(let x=-60;x<=60;x+=6) line(x,-60,x,60,.54,'#12131580')
    for(let z=-60;z<=60;z+=9) line(-60,z,60,z,.57,'#333d3f87')
  }
  for(let i=0;i<(plane ? 14500 : 2200);i++) {
    const x=(random()-.5)*range, z=(random()-.5)*range*.8
    line(x,z,x+random()*.4,z+random()**3*1.42,.045+random()*.12, random()<.69 ? '#46392f67' : '#ffffffcf')
  }
  if (printed) {
    c.fillStyle='#ebebeb'
    c.fillRect(-50,-50,5,5)
  }
  const texture = new CanvasTexture(tile)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy=4
  const {position:xyz,color}=mesh.geometry.attributes, uv=[]
  for(let i=0;i<xyz.count;i++) {
    // Sample the neutral corner for unpainted fittings and coloured trim.
    if (printed && (color.getX(i)!==color.getY(i) || color.getY(i)!==color.getZ(i))) uv.push(.025,.975)
    else uv.push(.5+xyz.getX(i)/range,.5-xyz.getZ(i)/range)
  }
  mesh.geometry.setAttribute('uv',new Float32BufferAttribute(uv,2))
  mesh.material.map=texture
  if(plane) {
    mesh.material.bumpMap=texture
    mesh.material.bumpScale=.21
    mesh.material.envMap=reflection()
    mesh.material.combine=AddOperation
    mesh.material.reflectivity=printed ? .116 : .19
    mesh.material.specular.setHex(printed ? 0x737578 : 0x909aa4)
    mesh.material.shininess=printed ? 23 : 39
  }
}
