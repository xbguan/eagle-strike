Shader "FlightWorld/Landscape"
{
  Properties
  {
    _Cover ("Terrain atlas", 2D) = "white" {}
    _Plan ("District plan", 2D) = "gray" {}
    _Leaves ("Crown density", 2D) = "white" {}
    _Shelf ("Seabed", 2D) = "white" {}
    _Waves ("Wind and swells", 2D) = "gray" {}
  }
  SubShader
  {
    Tags {"RenderType"="Opaque" "RenderPipeline"="UniversalPipeline" "Queue"="Geometry+10"}
    Cull Off
    HLSLINCLUDE
    #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
    #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"
    TEXTURE2D(_Cover); SAMPLER(sampler_Cover);
    TEXTURE2D(_Plan); SAMPLER(sampler_Plan);
    TEXTURE2D(_Leaves); SAMPLER(sampler_Leaves);
    TEXTURE2D(_Shelf); SAMPLER(sampler_Shelf);
    TEXTURE2D(_Waves); SAMPLER(sampler_Waves);
    CBUFFER_START(UnityPerMaterial)
      float4 _ScrollClock;
      float4 _Climate;
      float4 _Meadow;
      float4 _BlastLight;
      float _Mission;
    CBUFFER_END
    struct InputVertex {
      float4 pos : POSITION;
      float3 normal : NORMAL;
      float4 color : COLOR;
    };
    struct SurfaceDataFlight {
      float4 pos : SV_POSITION;
      float3 local : TEXCOORD0;
      float3 world : TEXCOORD1;
      float3 normal : TEXCOORD2;
      half3 tint : TEXCOORD3;
      float3 atlas : TEXCOORD4;
      half bounce : TEXCOORD5;
      #if defined(_MAIN_LIGHT_SHADOWS)
        float3 shadowPos : TEXCOORD6;
      #endif
    };
    // Only the live crown tiles sway. Both passes share the same bend,
    // in route space so scrolling alone cannot accelerate the wind.
    float3 bendCrown(float3 p, uint tag)
    {
      #if !defined(_FLIGHT_SOIL) && !defined(_FLIGHT_SEA)
        if(tag>=16 && tag<80) {
          float t=_ScrollClock.y;
          float breeze=sin(.011*p.x+.008*p.z+t*1.65)+.37*sin(.028*p.z-t*2.61);
          p.x+=breeze*((tag&2)!=0?.68:.13);
        }
      #endif
      return p;
    }
    half pulse(float3 world)
    {
      float2 offset=float2(world.x,world.z*.8660254+world.y*.5)-_BlastLight.xy;
      half falloff=saturate(1-dot(offset,offset)*_BlastLight.z);
      return _BlastLight.w*falloff*falloff;
    }
    SurfaceDataFlight vert(InputVertex v)
    {
      SurfaceDataFlight o;
      uint tag=(uint)(v.color.a*255+.5);
      o.local=bendCrown(v.pos.xyz,tag);
      o.world=TransformObjectToWorld(o.local);
      o.pos=TransformWorldToHClip(o.world);
      // The single directional shadow matrix is affine. Cascades still
      // select their matrix per fragment, including across a split.
      #if defined(_MAIN_LIGHT_SHADOWS)
        o.shadowPos=TransformWorldToShadowCoord(o.world+float3(0,.21,0)).xyz;
      #endif
      o.normal=TransformObjectToWorldNormal(v.normal);
      o.tint=2*v.color.rgb*v.color.rgb;
      o.bounce=pulse(o.world);
      // The exporter reserves 16..79 for crowns. Ground stores occlusion
      // above this range, leaving 255 for the water plane.
      // 254 marks the subdivided earth. RGB carries basin, lifted lip
      // and soil coverage. Both the depth and shadow passes use its geometry.
      if(tag==254) {
        o.atlas=float3(v.color.rg,-v.color.b);
        o.tint=1.;
        return o;
      }
      if(tag>=96 && tag<255) {
        o.tint=(.83+1.17*o.tint)*(1.-(tag-96)/255.);
        o.atlas=0;
        return o;
      }
      uint tile=((tag>>2)+12)&15;
      float2 corner=float2(tag&1,(tag>>1)&1);
      o.atlas=float3((float2(tile&3,tile>>2)+lerp(.015,.985,corner))*.25,
                    tag==255 ? 3. : tag>=80 ? 2.25 : tag>=16 ? 2. : tag==2 ? 1.25 : (float)tag);
      return o;
    }
    half3 tileColor(float2 uv, float2 corner)
    {
      float2 t=1-abs(frac(.5*uv)*2-1);
      return SAMPLE_TEXTURE2D(_Cover,sampler_Cover,corner+.009+t*.482).rgb;
    }
    half3 ground(float3 p, half3 n, half3 tint)
    {
      float2 field=float2(dot(p.xz,float2(.8,.6)),dot(p.xz,float2(-.6,.8)));
      float2 jitter=3*float2(sin(p.z*.029),cos(p.x*.021));
      half3 grass=tileColor((field+jitter)*.0021+.44,float2(0,.5));
      half3 soil=tileColor((p.xz+jitter)*.0057,float2(.5,0));
      half3 stone=tileColor((p.xz+float2(-.51*p.z,.44*p.x+1.31*p.y))*.006,float2(.5,.5));
      half4 plan=SAMPLE_TEXTURE2D(_Plan,sampler_Plan,
                    float2(.5+p.x/1920.,1-(640+p.z*.8660254)/10240.));
      half grade=1-abs(n.y);
      half cliff=max(smoothstep(.04,.36,grade),smoothstep(40,78,p.y-grass.g*54));
      half sand=1-smoothstep(4,22,p.y+grass.g*16-soil.r*7);
      half pave=smoothstep(.61,.93,plan.a);
      half3 fieldTint=lerp(half3(1,1,1),plan.rgb*4.35,smoothstep(.15,.49,plan.a));
      half dry=smoothstep(.07,.31,grass.r+.29*soil.r-.6*grass.b);
      half3 meadow=lerp(half3(.52,.94,.89),half3(.89,1.06,.67),dry);
      half3 base=grass*meadow*fieldTint*_Meadow.rgb;
      half3 farm=soil*half3(1.25,1.04,.7)*fieldTint;
      half cultivated=smoothstep(.04,.4,plan.r-plan.b);
      base=lerp(base,farm,cultivated*.45);
      UNITY_BRANCH if(_Mission==3 || _Mission==20) {
        // Narrow sweeps of backlight rolling across mature grain.
        float swell=dot(field,float2(.037,.021))+_ScrollClock.y*1.56+soil.g*2.;
        half wave=saturate(.69*sin(swell)+.42*sin(1.84*swell+.36));
        base+=base*half3(.23,.17,.054)*wave*wave*cultivated;
      }
      base=lerp(base,plan.rgb*(.26+soil*.98+.89*grass.g),pave);
      half wet=1-smoothstep(1,10,p.y+soil.g*6);
      base=lerp(base,soil*lerp(half3(1.1,1.05,.87),half3(.49,.61,.66),wet),sand);
      half seam=frac(.096*p.y+.004*p.x+.003*p.z+.51*stone.g);
      stone*=1.-.24*smoothstep(.13,.44,grade)*(1.-smoothstep(.02,.31,abs(seam-.5)));
      base=lerp(base,stone*half3(.87,.97,1.04),cliff);
      UNITY_BRANCH if(_Climate.x>0.) {
        half drift=.12*sin((p.z+.47*p.x)*.088+grass.g*19+soil.r*6);
        half snow=smoothstep(.28,.94,_Climate.x+grass.g*1.6+drift-grade*1.43);
        half3 ice=half3(.48,.58,.72)*(.5+grass.r+soil.g*.61+.29*drift);
        base=lerp(base,ice,snow*_Climate.x*(1-.84*pave));
      }
      return base*tint;
    }
    half3 water(float2 local)
    {
      float t=_ScrollClock.y;
      float2 p=local+float2(0,_ScrollClock.x);
      float north=p.y*.8660254;
      // Repeat sampling keeps the UV derivative smooth at each naval lap.
      // The river is a cropped shelf and must be addressed once per lap.
      float route=(north+640)/10240.;
      float coast=_Mission==1 ? saturate((frac(route)*10240.-3592)/2048.) : route;
      float2 uv=float2(.5+p.x/2048.,coast);
      half d=sqrt(SAMPLE_TEXTURE2D(_Shelf,sampler_Shelf,uv).r)*127.5;
      half3 a=sqrt(SAMPLE_TEXTURE2D(_Waves,sampler_Waves,p*float2(.00127,.0024)+float2(.005,.016)*t).rgb);
      float2 q=float2(.8*p.x-.6*p.y,.6*p.x+.8*p.y);
      half3 b=sqrt(SAMPLE_TEXTURE2D(_Waves,sampler_Waves,q*float2(.0021,.0045)-float2(.002,.019)*t).rgb);
      half3 c=sqrt(SAMPLE_TEXTURE2D(_Waves,sampler_Waves,p*float2(.0037,.007)+.018*t+a.rg*.013).rgb);
      half2 slope=(a.rg-.49)*1.24+(b.rg-.49)*.87+(c.rg-.49)*.52;
      half chop=a.b*.55+b.b*.32+c.b*.13;
      half fresh=_Mission==1 || _Mission==4 || _Mission==16;
      half3 deep=lerp(half3(.006,.057,.096),half3(.027,.061,.061),fresh);
      half3 shallows=lerp(half3(.044,.212,.208),half3(.099,.131,.095),fresh);
      half sand=d+10*(chop-.5);
      half3 sea=lerp(shallows,deep,smoothstep(2,99,sand));
      sea*=.71+.54*chop+.19*slope.x+.34*slope.y;
      half surf=.5+.5*sin(sand*.361+t*1.94+7*a.b+3*b.b);
      half foam=smoothstep(.64,1.04,.85*c.b+.53*surf+.42*exp(-d*.1))*(1-smoothstep(0,34,d));
      float2 delta=(local-float2(-433,453))/float2(804,1340);
      float2 reflected=delta+slope*float2(1.42,2.4);
      half sun=.45*exp(-45*dot(reflected,reflected))+.06*exp(-2.9*dot(delta,delta));
      sea+=half3(.88,.83,.73)*sun;
      sea+=half3(.042,.066,.077)*smoothstep(-.12,.49,slope.y+.19*slope.x);
      sea=lerp(sea,half3(.61,.83,.87),foam*.58);
      return sea+half3(.023,.026,.034)*_Climate.w;
    }
    half4 frag(SurfaceDataFlight i) : SV_Target
    {
      half3 n=normalize(i.normal);
      #if defined(_MAIN_LIGHT_SHADOWS)
        Light sun=GetMainLight(float4(i.shadowPos,0));
      #else
        Light sun=GetMainLight(TransformWorldToShadowCoord(i.world+float3(0,.21,0)));
      #endif
      half shadow=sun.shadowAttenuation;
      half3 base;
      #if defined(_FLIGHT_SEA)
        base=water(i.local.xz)*(.37+.63*shadow);
        // The sea is a single quad; evaluate its reflection per pixel.
        base+=half3(.59,.23,.048)*pulse(i.world)*(.4+base.g*4);
      #else
        #if !defined(_FLIGHT_SOIL)
        UNITY_BRANCH if(i.atlas.z>1.5) {
          half2 mask=SAMPLE_TEXTURE2D(_Leaves,sampler_Leaves,i.atlas.xy).rg;
          clip(mask.r-.1936);
          mask.g=sqrt(mask.g);
          half3 leaves=SAMPLE_TEXTURE2D(_Cover,sampler_Cover,i.atlas.xy*.481+.009).rgb;
          half light=dot(leaves,half3(.28,.63,.09));
          // Scorched crowns retain their atlas corners but shed their snow.
          half burn=step(2.125,i.atlas.z);
          half ice=smoothstep(.34,1.05,mask.g+1.46*light)*_Climate.x*(1.-burn);
          base=(leaves*.91+half3(.005,.01,.004))*(.54+mask.g)*i.tint;
          base=lerp(base,half3(.43,.53,.62),ice);
          base=lerp(base,base*half3(.82,.42,.26)+half3(.015,.009,.006)*mask.g,burn);
          half2 crown=frac(i.atlas.xy*4)-.5;
          base*=(.46+.83*smoothstep(.05,.78,mask.g+light))*
                (1.09+.39*crown.y-.26*crown.x-.83*dot(crown,crown));
        } else {
          half3 dust=tileColor((i.local.xz+i.local.y*float2(.37,.7))/127.,float2(.5,0));
          base=i.tint*(.58+.8*dust);
          // Double-sided facades may have either winding in the route data.
          if(dot(n,half3(0,.866,-.5))<0) n=-n;
          // Fresh fractures and burnt metal expose bare material through snow.
          half charred=step(1.125,i.atlas.z);
          half frost=_Climate.x*smoothstep(.76,.95,n.y)*(1.-charred);
          base+=half3(.08,.11,.14)*frost;
          base*=lerp(1.,.68+.86*dust.g,charred);
        }
        #else
          base=ground(i.local,n,i.tint);
          // Natural detail is not periodic. Blend only at the last edge of a
          // lap, using exactly the local coordinates of the incoming section.
          float north=i.local.z*.8660254;
          UNITY_BRANCH if(north>9504.) {
            float3 next=i.local-float3(0,0,10240./.8660254);
            base=lerp(base,ground(next,n,i.tint),smoothstep(9504.,9600.,north));
          }
          UNITY_BRANCH if(i.atlas.z<0.) {
            half soot=saturate(i.atlas.x);
            half lip=saturate(i.atlas.y);
            half3 gravel=tileColor((i.local.xz+float2(i.local.z*.30,i.local.y*.72))*.021,float2(.5,.5));
            half3 clay=half3(.095,.060,.035)*(.53+3.6*gravel);
            half3 cinders=half3(.010,.0075,.006)+gravel*.081;
            half3 soil=lerp(clay,cinders,saturate(.24+soot));
            soil+=lip*(lerp(half3(.15,.092,.043),half3(.32,.34,.36),_Climate.x)*(.31+gravel*3.65));
            half cover=saturate(-i.atlas.z*1.55-.23+gravel.g*.66);
            base=lerp(base,soil,cover);
          }
        #endif
        half facing=saturate(dot(n,sun.direction));
        half3 ambient=lerp(half3(.25,.26,.29),half3(.34,.41,.53),saturate(n.y));
        half3 warm=lerp(half3(1.26,1.17,.98),half3(1.47,.92,.60),_Climate.z);
        base*=ambient+warm*facing*shadow;
      #endif
      half cloud=SAMPLE_TEXTURE2D(_Waves,sampler_Waves,
                           (i.world.xz+float2(10*_ScrollClock.y,_ScrollClock.x+7*_ScrollClock.y))*.00051).b;
      base*=1.06-.43*smoothstep(.17,.71,cloud);
      base*=lerp(half3(1,1,1),half3(.37,.51,.75),_Climate.y);
      half luma=dot(base,half3(.2126,.7152,.0722));
      half dry=1.-saturate(_Climate.x+_Climate.y+.65*_Climate.z);
      half land=1.-step(2.5,i.atlas.z);
      base=lerp(base,luma.xxx,.34*dry*land);
      base*=1.-land*dry*(.11+.32*saturate(luma));
      base=lerp(base,half3(.38,.44,.50),saturate(.027+.026*dry*land-i.local.y*.00025));
      #if !defined(_FLIGHT_SEA)
        base+=half3(1,.41,.09)*i.bounce*(base*1.25+.095);
      #endif
      return half4(base,1);
    }
    struct ShadowDataFlight {
      float4 pos : SV_POSITION;
      float3 crown : TEXCOORD0;
    };
    ShadowDataFlight shadowVert(InputVertex v)
    {
      ShadowDataFlight o;
      uint tag=(uint)(v.color.a*255+.5);
      o.pos=TransformObjectToHClip(bendCrown(v.pos.xyz,tag));
      uint tile=((tag>>2)+12)&15;
      float2 corner=float2(tag&1,(tag>>1)&1);
      o.crown=float3((float2(tile&3,tile>>2)+lerp(.015,.985,corner))*.25,
                     tag>=16 && tag<96 ? 1. : 0.);
      return o;
    }
    half4 shadowFrag(ShadowDataFlight i) : SV_Target
    {
      #if !defined(_FLIGHT_SOIL)
      UNITY_BRANCH if(i.crown.z>.5) clip(SAMPLE_TEXTURE2D(_Leaves,sampler_Leaves,i.crown.xy).r-.2);
      #endif
      return 0;
    }
    ENDHLSL
    Pass
    {
      Name "Landscape"
      Tags {"LightMode"="UniversalForwardOnly"}
      HLSLPROGRAM
      #pragma target 3.5
      #pragma vertex vert
      #pragma fragment frag
      #pragma multi_compile_local _ _FLIGHT_SOIL _FLIGHT_SEA
      #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE _MAIN_LIGHT_SHADOWS_SCREEN
      #pragma multi_compile_fragment _ _SHADOWS_SOFT
      ENDHLSL
    }
    Pass
    {
      Name "TerrainShadow"
      Tags {"LightMode"="ShadowCaster"}
      ColorMask 0
      ZWrite On
      Offset 1,1
      HLSLPROGRAM
      #pragma target 3.5
      #pragma vertex shadowVert
      #pragma fragment shadowFrag
      #pragma multi_compile_local _ _FLIGHT_SOIL
      ENDHLSL
    }
  }
}
