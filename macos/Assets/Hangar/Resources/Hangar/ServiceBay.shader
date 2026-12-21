Shader "EagleStrike/ServiceBay"
{
  SubShader
  {
    Tags { "RenderPipeline"="UniversalPipeline" "RenderType"="Opaque" }
    Pass
    {
      Tags { "LightMode"="UniversalForwardOnly" }
      HLSLPROGRAM
      #pragma vertex BayVertex
      #pragma fragment BayFragment
      #pragma target 3.5
      #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE
      #pragma multi_compile_fragment _ _SHADOWS_SOFT
      #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
      #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"

      struct Vertex
      {
        float4 position : POSITION;
        float3 normal : NORMAL;
        half4 color : COLOR;
        float2 finish : TEXCOORD0;
      };
      struct Fragment
      {
        float4 pos : SV_POSITION;
        float3 world : TEXCOORD0;
        half3 normal : TEXCOORD1;
        half3 tint : TEXCOORD2;
        float finish : TEXCOORD3;
      };

      Fragment BayVertex(Vertex v)
      {
        Fragment o;
        o.world=TransformObjectToWorld(v.position.xyz);
        o.pos=TransformWorldToHClip(o.world);
        o.normal=TransformObjectToWorldNormal(v.normal);
        o.tint=v.color.rgb*v.color.rgb;
        o.finish=v.finish.x;
        return o;
      }

      float grain(float2 p)
      {
        float3 q=frac(float3(p.xyx)*float3(.1031,.11369,.13787));
        q+=dot(q,q.yzx+19.17);
        return frac((q.x+q.y)*q.z);
      }

      float stains(float2 p)
      {
        float2 i=floor(p), f=frac(p);
        f=f*f*(3.-2.*f);
        return lerp(lerp(grain(i),grain(i+float2(1,0)),f.x),
                    lerp(grain(i+float2(0,1)),grain(i+1.),f.x),f.y);
      }

      half4 BayFragment(Fragment i) : SV_Target
      {
        float3 p=i.world;
        half3 n=i.normal;
        if(i.finish>1.)
        {
          float cloud=stains((p.xx+p.zy+float2(0,p.y))*.055);
          return half4(i.tint*(i.finish-.59)*(.8+.3*cloud),1.);
        }
        float2 xz=p.xz;
        half3 view=GetWorldSpaceNormalizeViewDir(p);
        Light sun=GetMainLight(TransformWorldToShadowCoord(p));
        float3 reflected=reflect(-view,n);
        float gleam=pow(saturate(dot(reflected,sun.direction)),37.);
        half3 ambient=max(SampleSH(n),half3(.098,.14,.19));
        half3 beam=sun.color*sun.shadowAttenuation*saturate(dot(n,sun.direction));
        float2 tint=abs(xz);
        half3 color=i.tint*(ambient+beam*.35);
        if(p.y<.14)
        {
          // Cold daylight through the high northern glazing and its steel mullions.
          float dirt=stains(xz*.083)*.44+stains(xz*.54)*.31+stains(xz*2.9)*.25;
          float windowX=p.x-p.z*.61;
          float frame=abs(frac(windowX/24.)-.5)*24.;
          float pool=smoothstep(.7,3.6,frame)*saturate(1.-abs(p.z+42.)*.024);
          float light=saturate(1.-length(xz*float2(.009,.011)));
          float edge=smoothstep(0.,11.,min(p.x,p.z)+91.);
          float underPlane=exp(-dot(xz*float2(.033,.076),xz*float2(.033,.076)));
          float underHull=exp(-dot(xz*float2(.103,.038),xz*float2(.103,.038)));
          float ao=(1.-.68*max(underPlane,underHull))*(.5+.5*edge);
          color=i.tint*(ambient+.34*beam+pool*half3(.41,.55,.72)+light*.2);
          if(i.finish<0.)
          {
            float2 joint=abs(frac(xz/16.+.5)-.5)*16.;
            float seam=smoothstep(.025,.135,min(joint.x,joint.y));
            color*=lerp(.55,1.,seam)*(.69+.49*dirt+.13*grain(floor(xz/16.)));
            float skid=abs(abs(p.x)-17.+.27*sin(p.z*.32));
            color*=1.-saturate(1.-skid*.57)*.41*step(2.,p.z)*dirt;
          }
          else color*=.64+.55*dirt;
          // Glazed wall reflection, softened by heavy wear in the concrete.
          float2 h=p.xz+reflected.xz*((-96.-p.z)/min(-.025,reflected.z));
          float streak=pow(saturate(1.-abs(frac(h.x/24.)-.5)*2.),2.);
          float wet=smoothstep(.38,.82,dirt);
          color+=(.023+.067*wet)*streak*saturate(-reflected.z)*half3(.46,.68,.93);
          color=(color+gleam*beam*.22)*ao;
        }
        else
        {
          float key=saturate(i.finish);
          float rim=pow(1.-saturate(dot(view,n)),3.);
          color+=key*(beam*gleam*.37+rim*half3(.053,.083,.103));
          color*=lerp(.61,1.,smoothstep(0.,3.,p.y));
        }
        return half4(color,1.);
      }
      ENDHLSL
    }
  }
}
