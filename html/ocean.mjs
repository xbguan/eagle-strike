import * as T from 'three'

// A tileable height field, its two derivatives and fine turbulence in one lookup.
function swells() {
  const n = 512
  let seed = 276483
  const random = () => (seed = Math.imul(seed,1664525)+1013904223 >>> 0) / 4294967296
  const map = new Float32Array(n*n)
  const data = new Uint8ClampedArray(n*n*4)
  const smooth = a => a*a*(3-2*a)
  const at = (x,z) => map[(x & (n-1))+n*(z & (n-1))]
  for (let size=4; size<=256; size*=2) {
    const grid = Float32Array.from({length:size*size},random)
    const value = (x,z) => grid[(x%size)+size*(z%size)]
    for (let z=0;z<n;z++) {
      const y = Math.floor(z*size/n), v = smooth(z*size/n-y)
      for (let x=0;x<n;x++) {
        const i = Math.floor(x*size/n), u = smooth(x*size/n-i)
        const a = value(i,y)*(1-u)+value(i+1,y)*u
        const b = value(i,y+1)*(1-u)+value(i+1,y+1)*u
        map[x+z*n] += (a*(1-v)+b*v-.5) / Math.sqrt(size)
      }
    }
  }
  for (let z=0;z<n;z++) {
    for (let x=0;x<n;x++) {
      const i = 4*(x+z*n)
      data[i] = 128 + 1200*(at(x+1,z)-at(x-1,z))
      data[i+1] = 128 + 1200*(at(x,z+1)-at(x,z-1))
      data[i+2] = 128 + 351*at(x,z)
      data[i+3] = random()*255
    }
  }
  const tex = new T.DataTexture(new Uint8Array(data.buffer),n,n)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.generateMipmaps = tex.needsUpdate = true
  return tex
}

export function ocean(bank,depth) {
  // Linear colours for deep water, shoals and reflected sky. Both quality
  // settings use the same palette, coastline and moving wave crests.
  const palettes={
    valley:[.029,.067,.071, .094,.114,.078, .80,.78,.65],
    canal:[.034,.068,.067, .091,.129,.087, .67,.73,.68],
    estuary:[.006,.029,.046, .046,.100,.084, .26,.46,.61],
    sea:[.007,.067,.119, .053,.286,.258, .96,.91,.71],
    harbor:[.004,.022,.053, .022,.074,.102, .89,.54,.34],
    reef:[.004,.050,.097, .033,.284,.255, .86,.93,.82],
    storm:[.026,.064,.088, .059,.142,.149, .44,.57,.63],
    ice:[.026,.075,.104, .097,.212,.232, .74,.87,.94],
    delta:[.011,.055,.070, .104,.157,.113, .72,.83,.80],
    port:[.007,.052,.094, .041,.129,.143, .91,.79,.61]
  }
  const deep=new T.Vector3(),shore=new T.Vector3(),sky=new T.Vector3()
  function palette(theme) {
    const p=palettes[theme] || palettes.valley
    deep.set(p[0],p[1],p[2])
    shore.set(p[3],p[4],p[5])
    sky.set(p[6],p[7],p[8])
  }
  palette('valley')
  // The valley uses a local mask. Other waterways cover the full route.
  const waves=swells()
  const mask=new Uint8Array(512*2048*2)
  // Bake the static shelf into the free coast channel. The moving swells
  // remain independent of the ground, even on economical settings.
  const shelfX=Uint16Array.from({length:512},(_,col)=>Math.floor((col*4-1022)*.00058*512)&511)
  function shelfRow(row,d) {
    const z=Math.floor(d/depth*.00058*512)&511
    const data=waves.image.data
    for(let col=0;col<512;col++) mask[2*(row*512+col)+1]=data[4*(z*512+shelfX[col])+2]
  }
  function valleyMask(){
    for(let row=0;row<512;row++) shelfRow(row,2954+row*4)
    for(let i=0;i<512*512;i++) {
      const x=(i%512-255.5)*4, d=2952+(Math.floor(i/512)+.5)*4
      mask[i*2]=Math.min(255,Math.max(0,-2*bank(x,d)))
    }
  }
  valleyMask()
  const coast = new T.DataTexture(mask,512,2048,T.RGFormat)
  coast.magFilter=coast.minFilter=T.LinearFilter
  coast.needsUpdate=true
  const sea = new T.Mesh(new T.PlaneGeometry(2300,1600), new T.ShaderMaterial({
    lights:true,
    uniforms: {
      ...T.UniformsUtils.clone(T.UniformsLib.lights),
      deep:{value:deep}, shore:{value:shore}, sky:{value:sky},
      simpleWater:{value:false}, tide:{value:0}, time:{value:0}, offset:{value:0}, coast:{value:coast}, depth:{value:depth}, waves:{value:waves}
    },
    vertexShader: `
      #include <common>
      #include <shadowmap_pars_vertex>
      varying vec2 plane;
      void main(){
        plane=position.xy;
        vec3 transformedNormal=normalMatrix*normal;
        vec4 worldPosition=modelMatrix*vec4(position,1.);
        worldPosition.y+=.12;
        #include <shadowmap_vertex>
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      #include <common>
      #include <packing>
      #include <bsdfs>
      #include <lights_pars_begin>
      #include <shadowmap_pars_fragment>
      #include <shadowmask_pars_fragment>
      uniform bool simpleWater;
      uniform vec3 deep,shore,sky;
      uniform float time,offset,depth,tide;
      uniform sampler2D waves,coast;
      varying vec2 plane;
      void main(){
        vec2 p=plane+vec2(0.,offset);
        vec2 uv=vec2(p.x+1024.,p.y*depth-2952.)/vec2(2048.,8192.);
        if(tide>0.) uv.y=fract((p.y*depth+640.)/10240.);
        vec2 bed=texture2D(coast,uv).rg;
        float d=bed.r*127.5,shelf=bed.g;
        vec4 a=texture2D(waves,p*vec2(.00127,.0024)+vec2(.005,.016)*time);
        vec4 b=texture2D(waves,mat2(.8,.6,-.6,.8)*p*vec2(.0021,.0045)-vec2(.002,.019)*time);
        // Broad swell and cross wind remain in sync during a quality change.
        vec2 slope=(a.rg-.5)*1.23+(b.rg-.5)*.87;
        float chop=a.b*.64+b.b*.36;
        float foam=b.b;
        if(!simpleWater) {
          vec4 c=texture2D(waves,p*vec2(.0037,.007)+.018*time+a.rg*.013);
          slope+=(c.rg-.5)*.54;
          chop=mix(chop,c.b,.13);
          foam=mix(b.b,c.b,.78);
        }
        vec3 water=deep*(.52+.96*shelf);
        float white=0.;
        // The centre channel needs neither the surf fields nor the sand bars.
        if(d<125.) {
          float sand=d*(.91+.19*shelf)+9.*(chop-.5);
          float bank=1.-smoothstep(3.,116.,sand);
          float shelfEdge=smoothstep(7.,39.,sand)*(1.-smoothstep(51.,116.,sand));
          float shallows=1.-smoothstep(0.,43.,sand);
          water=mix(water,shore,bank);
          water*=1.-.38*shallows*smoothstep(.03,.85,foam+.45*b.b);
          float surf=sin(sand*.373+time*2.12+7.*a.b+3.*b.b)*.5+.5;
          white=smoothstep(.57,.96,foam*.85+surf*.53+.39*exp(-d*.1));
          white*=(1.-smoothstep(1.,31.,d))*(.53+.5*smoothstep(.26,.79,a.b));
          if(!simpleWater) {
            float bar=smoothstep(.44,.8,shelf+.12*sin(d*.12+shelf*7.));
            water*=mix(1.,.76+.56*bar,shelfEdge);
            if(tide==2.) {
              float coral=smoothstep(.52,.76,shelf+.19*sin(.042*p.x+shelf*15.+.026*p.y));
              water=mix(water,vec3(.019,.093,.095),shelfEdge*coral*.66);
            }
            if(tide==1. || tide==2. || tide==4.) {
              float breaker=sin(d*.2+time*1.68+chop*2.2+5.*shelf);
              white+=shelfEdge*smoothstep(.67,.99,breaker)*smoothstep(.34,.71,foam)*.38;
            }
          }
        }
        water*=.69+.55*chop+.18*slope.x+.37*slope.y;
        water+=vec3(.037,.052,.064)*smoothstep(-.11,.48,slope.y+.19*slope.x);
        vec2 delta=(plane-vec2(-470.,580.))/vec2(770.,1400.);
        vec2 reflected=delta+slope*vec2(1.27,2.5);
        float sparkle=exp(-dot(reflected,reflected)*46.);
        float shine=exp(-dot(delta,delta)*2.9);
        water+=sky*(sparkle*.41+shine*(.032+.069*chop));
        white+=smoothstep(.78,1.14,chop+.38*slope.y)*.31;
        water=mix(water,vec3(.74,.85,.81),clamp(white*(tide>0. && tide<5. ? .49 : .20),0.,1.));
        // Shade the water directly, avoiding a second screen-sized blended pass.
        water=mix(water,vec3(0.,.00972,.0331),.57*(1.-getShadowMask()));
        gl_FragColor=vec4(water,1.);
        #include <colorspace_fragment>
      }`
  }))
  sea.receiveShadow=true
  sea.rotation.x = -Math.PI/2
  sea.setBanks=(profile,tide,inlet,theme)=>{
    palette(theme)
    sea.material.uniforms.tide.value=tide
    if(!profile) valleyMask()
    else if(tide>0) {
      for(let row=0;row<2048;row++) {
        const d=row*5-637.5
        shelfRow(row,d)
        const west=profile(-1,d),east=profile(1,d)
        for(let col=0;col<512;col++){
          const x=col*4-1022
          // The braided channel has water on the far side of the islands.
          // Reuse the geometry function so the foam follows both banks.
          let distance=Math.min(x+west,east-x)
          if (inlet && distance<0) distance=Math.max(distance,-inlet(x,d,x<0 ? west : east))
          mask[2*(row*512+col)]=Math.max(0,Math.min(255,2*distance))
        }
      }
    }
    coast.needsUpdate=true
  }
  return sea
}
