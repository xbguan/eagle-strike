"""Bake lot clearances from native resources. Requires Python 3, NumPy and Pillow."""
from pathlib import Path
import json
import math
import struct
import subprocess
import sys
import zlib

import numpy as np
from PIL import Image

root = Path(__file__).resolve().parents[2]
assets = root / 'Assets/World/Resources/FlightWorld'
depth = math.sqrt(.75)
rail = {6: 2324, 15: 3640}
vertex = np.dtype([('x','<i2'),('y','<i2'),('z','<i2'),('shade','u1',(6,)),('tag','u1')])
orders = json.loads(subprocess.check_output([
    'node', '--input-type=module', '-e',
    "import {missions} from './Tools/nativeRules/campaign.mjs'; console.log(JSON.stringify(missions))"
], cwd=root))


def payload(key):
    return zlib.decompress((assets / (key+'.bytes')).read_bytes()[4:], -15)


def layout(n):
    route, ruins = payload('route'+str(n)), payload('damage'+str(n))
    buildings, trees, slopes = [], [], []
    i = j = 0
    for section in range(10):
        centre, count, indices, total = struct.unpack_from('<4i', route, i)
        i += 16
        for _ in range(total):
            x, y, z, _, start, size = struct.unpack_from('<4f2i', route, i)
            w, l, h, angle, tag, length = struct.unpack_from('<4f2i', ruins, j)
            assert tag & 0xffffff == start and (size == length or length == 0)
            buildings.append([x,z,w/2,l/2,h,math.cos(angle),math.sin(angle),tag >> 24,section])
            i += 24
            j += 24 + 12*length
        v = np.frombuffer(route, dtype=vertex, offset=i, count=count)
        i += count*13 + indices*2
        k = np.flatnonzero(v['tag']>=16)[::6]
        r = (v['x'][k+1]-v['x'][k])/32
        trees.append(np.column_stack((v['x'][k]/16+r,centre+v['z'][k]/16+.73*r,r)))
        # A building's original foundation sits at height 24. Include half
        # a terrain cell to keep extensions off slopes and below-water cells.
        step = (v['x'][1]-v['x'][0])/16
        land = v[(v['tag']==0) & (abs(v['y']/32-24)>2)]
        slopes.append(np.column_stack((land['x']/16,centre+land['z']/16,np.full(len(land),step*.61))))
    assert i == len(route) and j == len(ruins)
    return np.array(buildings), np.vstack(trees), np.vstack(slopes)


def lots(order):
    n = order['id']
    b, trees, slopes = layout(n)
    original = b.copy()
    scale = np.ones(len(b))
    if order['naval']:
        return bytes(3*len(b))
    plan = np.asarray(Image.open(assets / f'roads{n}.png'))
    roads = (plan[:,:,3] == 255) & (plan[:,:,0] >= 116)
    targets = [(x,(d-12)/depth,47 if k=='fort' else 40) for d,x,k,*_ in order['targets']]
    obstacles = np.vstack((trees * [1,1,.30], slopes, np.array(targets).reshape(-1,3)))
    obstacles = obstacles[obstacles[:,1].argsort()]
    x,z,w,l,h,c,s,kind,section = b.T
    rail_z = (rail.get(n,-3000)-12.5)/depth
    # The 57.75-unit twin barrels sweep 62.1 from the track centre.
    # Reserve the muzzle rim and eaves beyond each lot's footprint too.
    rail_margin = 80 if n == 6 else 72

    def clearance(i,px,pz):
        # Separating-axis test on both rotated footprints, reserving front
        # steps and eaves. Both neighbours are allowed the same expansion.
        dx,dz = x-px,z-pz
        mask = (abs(dx)<166) & (abs(dz)<166)
        mask[i] = False
        dx,dz = dx[mask],dz[mask]
        a,beta = c[mask],s[mask]
        cos,sin = abs(c[i]*a+s[i]*beta),abs(a*s[i]-c[i]*beta)
        # The city blocks beside the railway include projecting entry steps.
        inset = 15 if n == 15 and abs(rail_z-pz) < 200 else 2
        d = np.maximum.reduce([
            (abs(dx*c[i]-dz*s[i])-inset)/(w[i]+w[mask]*cos+l[mask]*sin),
            (abs(dx*s[i]+dz*c[i])-inset)/(l[i]+l[mask]*cos+w[mask]*sin),
            (abs(dx*a-dz*beta)-inset)/(w[mask]+w[i]*cos+l[i]*sin),
            (abs(dx*beta+dz*a)-inset)/(l[mask]+l[i]*cos+w[i]*sin)
        ])
        room = min(1.70,d.min(initial=2)/1.09,
                   (abs(rail_z-pz)-rail_margin)/(abs(s[i])*w[i]+abs(c[i])*l[i]),
                   (1010-abs(px))/40, (697-abs((section[i]*1024-128)/depth-pz))/40)
        if room <= 1:
            return room
        low,high = np.searchsorted(obstacles[:,1],[pz-105,pz+105])
        tx,tz,r = obstacles[low:high].T
        dx,dz = tx-px,tz-pz
        distance = np.maximum((abs(dx*c[i]-dz*s[i])-r)/w[i],(abs(dx*s[i]+dz*c[i])-r)/l[i])
        room = min(room,distance.min(initial=2))
        if room <= 1:
            return room
        # Paved lanes are opaque. The original building pads have alpha 225.
        ix,iz = int((px+960)*.4),int((pz*depth+640)*.4)
        left,right = max(0,ix-30),min(plan.shape[1],ix+31)
        ys,xs = np.nonzero(roads[np.arange(iz-30,iz+31)%4096,left:right])
        dx,dz = (xs+left+.5)*2.5-960-px,((ys+iz-30+.5)*2.5-640)/depth-pz
        edge = np.maximum(abs(dx*c[i]-dz*s[i])/w[i],abs(dx*s[i]+dz*c[i])/l[i])
        return min(room,edge.min(initial=2))

    # Keep the transverse rail bed clear even where the old block had a house.
    if n in rail:
        blocked = np.flatnonzero((abs(rail_z-z)<rail_margin+abs(s)*w+abs(c)*l) & (abs(x)<880))
        for i in blocked:
            moves = [(a,b) for a in range(-120,121,8) for b in range(-120,121,8)]
            for dx,dz in sorted(moves,key=lambda p:p[0]**2+p[1]**2):
                if abs(z[i]+dz-rail_z)<rail_margin+abs(s[i])*w[i]+abs(c[i])*l[i]:
                    continue
                if clearance(i,x[i]+dx,z[i]+dz)>=1:
                    x[i] += dx
                    z[i] += dz
                    break
            else:
                raise ValueError(f'No rail clearance for route {n}, building {i}')
    houses = (kind==1) & (w<=26) & (l<=26) & (h<85)
    for i in np.flatnonzero(houses):
        scale[i] = max(1,clearance(i,x[i],z[i]))
    code = np.floor((scale-1)*100+.0001).astype('u1')
    result = np.column_stack((code,x-original[:,0],z-original[:,1]))
    assert np.all(abs(result)<=127)
    if n in rail:
        extent = (abs(s)*w+abs(c)*l)*(1+code/100)
        assert np.all(abs(z-rail_z)-extent>=rail_margin)
    print(n, 'resized', np.count_nonzero(code), '/', sum(houses), 'mean growth',
          round(code[houses].mean(),1) if houses.any() else 0, 'rail',np.count_nonzero(result[:,2]))
    return result.astype('i1').tobytes()


rows = [lots(m) for m in orders]
data = b''.join(struct.pack('<i',92+sum(map(len,rows[:j]))) for j in range(23)) + b''.join(rows)
if '--verify' in sys.argv:
    assert payload('plots') == data, 'Stale plots.bytes: rebuild the lot clearances'
else:
    (assets/'plots.bytes').write_bytes(struct.pack('<i',len(data))+zlib.compress(data,9)[2:-4])
