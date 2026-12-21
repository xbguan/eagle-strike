import assert from 'node:assert/strict'
import { readFileSync,writeFileSync } from 'node:fs'

const source=readFileSync(new URL('../../../html/effects.mjs',import.meta.url),'utf8')
const start=source.indexOf('const tau =')
const end=source.indexOf('function glow(stops)',start)
assert.ok(start>=0 && end>start,'Unable to locate the HTML sprite baker')

class ImageData {
  constructor(w,h) {
    this.data=new Uint8ClampedArray(w*h*4)
  }
}

// Capture the full RGBA layer before the HTML canvas crops its transparent edges.
const document={
  createElement() {
    const tile={getContext:()=>({putImageData:image=>tile.data=image.data})}
    return tile
  }
}
const bake=Function('document','ImageData',source.slice(start,end)+'\nreturn bakeSprites()')
const tiles=bake(document,ImageData)
const path=new URL('../../Assets/Effects/Resources/FlightAtlas.bytes',import.meta.url)
const existing=readFileSync(path)
const stride=512*4
const prefix=768*stride
const atlas=Buffer.alloc(1536*stride)
assert.ok([prefix,1280*stride,1408*stride,atlas.length].includes(existing.length),'Unexpected atlas size')
atlas.set(existing.subarray(0,prefix))

// Project a tilted hemisphere with 16 fabric gores, stitched skirt and apex vent.
// The last tile is the crate. Its stencil is drawn separately for legibility.
function airDrop(panel) {
  const tile=new ImageData(120,120)
  const canvas=[219,212,180], webbing=[101,98,75]
  const wood=[145,103,60], plate=[38,48,45], hinge=[69,73,61]
  for(let y=0;y<120;y++)for(let x=0;x<120;x++){
    const i=(y*120+x)*4
    const noise=((x*73+y*37+x*y*17)%101-50)*.0014
    let material,shade
    if(panel) {
      const u=(x-59.5)/56, v=1.045-y/80
      const z=Math.sqrt(Math.max(0,1-u*u-v*v))
      const h=.937*v+.35*z, front=.937*z-.35*v
      const angle=Math.atan2(u,front)*8/Math.PI
      const gore=Math.round(angle), fold=angle-gore
      const seam=Math.abs(fold)*2
      const lip=h+.062*seam*seam
      if(z===0 || lip<0)continue
      const vent=Math.hypot(u,front)
      material=Math.abs(gore)%4===2 ? panel : canvas
      const sun=Math.max(0,.73*h-.49*u+.43*z-.33*fold)
      shade=.52+.63*sun-.29*seam**4+noise
      if(seam>.91)shade*=.62
      if(lip<.055)shade*=.55
      if(vent<.215) {
        material=webbing
        shade=vent<.145 ? .32 : vent<.18 ? 1.58 : .84
      }
    } else {
      const d=Math.abs(x-59.5)
      const edge=Math.min(x,119-x,y,119-y)
      material=wood
      shade=(y%17===0 ? .56 : .96)+.12*Math.cos(y*2+x*.046)+noise
      if(d<36&&y>21&&y<97){material=plate;shade=1.22-.006*y+noise}
      if(d>38&&d<48){material=webbing;shade=d<41?1.66:1.08+noise}
      if(d>47&&Math.abs(y-59.5)>44){material=hinge;shade=1.25+noise}
      if(d>50&&d<55&&Math.abs(Math.abs(y-59.5)-52)<2)shade=2.6
      if(edge<4)shade=.29
      else if(y<10)shade=1.59
      else if(y>110)shade=.54
    }
    for(let k=0;k<3;k++)tile.data[i+k]=material[k]*shade
    tile.data[i+3]=255
  }
  return tile
}
tiles.drop=[[135,146,99],[96,138,161],[179,81,44],null].map(airDrop)
// A shoe and a three-toed sole pressed into soil or packed snow.
function imprint(kind) {
  const tile=new ImageData(120,120),boot=kind>=2,snow=kind%2
  const lip=snow?[240,248,255]:[169,133,89], bed=snow?[65,88,115]:[37,25,18]
  for(let y=0;y<120;y++)for(let x=0;x<120;x++){
    const i=(y*120+x)*4
    const grit=((x*73+y*37+x*y*17)%101-50)/50
    const u=Math.abs(x-59.5),v=Math.abs(y-59.5)
    const edge=(boot?Math.min(49-u,48-v,85-u-v):44-v)+2*Math.sin(x*.27+y*.13)+grit*3
    if(edge< -7)continue
    const groove=boot ? (y>84?Math.abs(u-16)<4:y%24<9) : Math.abs(x-35-v*.64)<18
    const raised=edge<=0 || (!groove && (boot?y%24<13:Math.abs(x-35-v*.64)<26))
    const tint=raised?lip:bed,light=(groove?.6:1)+.24*grit
    for(let k=0;k<3;k++)tile.data[i+k]=tint[k]*light
    tile.data[i+3]=Math.min(1,(edge+7)/6)*(raised?148:groove?218:152)
  }
  return tile
}
tiles.imprint=[0,1,2,3].map(imprint)
const layers=['crater','scorch','dirt','smoke','drop','imprint']
for(const [row,name] of layers.entries()) {
  for(let col=0;col<4;col++) {
    const {data}=tiles[name][col]
    assert.equal(data.length,120*120*4)
    let visible=0
    for(let i=3;i<data.length;i+=4) if(data[i]) visible++
    assert.ok(name==='drop'&&col===3 ? visible===120*120 : visible>0&&visible<120*120,`Invalid alpha in ${name} ${col}`)
    const offset=prefix+(128*row+4)*stride+(128*col+4)*4
    for(let y=0;y<120;y++) {
      atlas.set(data.subarray(y*480,(y+1)*480),offset+y*stride)
    }
  }
}
if(!atlas.equals(existing)) writeFileSync(path,atlas)
