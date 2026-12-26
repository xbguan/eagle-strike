Shader "EagleStrike/AirframeAlloy"
{
  Properties
  {
    _Skin ("Paint and panel seams", 2D) = "white" {}
    _Gloss ("Finish", Float) = 28
    _Glass ("Canopy", Float) = 0
    _Rotor ("Propeller radius", Float) = 0
    _Char ("Burn", Float) = 0
    _Flash ("Impact", Float) = 0
    _Impact ("Strike centre", Vector) = (0,0,0,0)
    _Tone ("Livery adjustment", Float) = 0
    _Opacity ("Opacity", Float) = 1
    [HideInInspector] _Src ("Source", Float) = 1
    [HideInInspector] _Dst ("Destination", Float) = 0
    [HideInInspector] _DepthWrite ("Depth", Float) = 1
  }
  SubShader
  {
    Tags { "RenderPipeline"="UniversalPipeline" "RenderType"="Opaque" "Queue"="Geometry" }
    HLSLINCLUDE
      #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
      CBUFFER_START(UnityPerMaterial)
        float _Gloss;
        float _Glass;
        float _Rotor;
        float _Flash;
        float4 _Impact;
        float _Tone;
        float _Char;
        float _Opacity;
      CBUFFER_END
      float _EagleHangar;
    ENDHLSL

    Pass
    {
      Name "Airframe"
      Tags { "LightMode"="UniversalForwardOnly" }
      Cull Back
      ZWrite [_DepthWrite]
      Blend [_Src] [_Dst]
      HLSLPROGRAM
      #pragma target 3.5
      #pragma vertex AlloyVertex
      #pragma fragment AlloyFragment
      #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE
      #pragma multi_compile_fragment _ _SHADOWS_SOFT
      #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"

      TEXTURE2D(_Skin);
      SAMPLER(sampler_Skin);

      struct Vertex
      {
        float4 position : POSITION;
        float3 normal : NORMAL;
        half4 color : COLOR;
        float2 uv : TEXCOORD0;
      };
      struct Fragment
      {
        float4 clip : SV_POSITION;
        float3 world : TEXCOORD0;
        half3 normal : TEXCOORD1;
        half3 paint : TEXCOORD2;
        float2 uv : TEXCOORD3;
        half3 rotor : TEXCOORD4;
      };

      Fragment AlloyVertex(Vertex input)
      {
        Fragment o;
        o.world = TransformObjectToWorld(input.position.xyz);
        o.clip = TransformWorldToHClip(o.world);
        o.normal = TransformObjectToWorldNormal(input.normal);
        o.paint = input.color.rgb * input.color.rgb;
        o.uv = input.uv;
        o.rotor = half3(input.position.xy / max(_Rotor, 1.0), input.color.a);
        if (_EagleHangar > .5 && input.color.a < .5h) o.clip = float4(0,0,0,1);
        return o;
      }

      // Project the bay's two 24-unit window grids onto the curved glass.
      half3 EnvironmentLight(half3 ray, float3 world, half finish, half glass)
      {
        if (_EagleHangar > .5)
        {
          bool side = ray.x < ray.z;
          float3 direction = side ? ray.zyx : ray;
          float3 origin = side ? world.zyx : world;
          float2 wall = origin.xy + direction.xy * ((96.35 + origin.z) / max(.08, -direction.z));
          half2 fade = saturate((float2(120, 21) - abs(wall - float2(0, 41))) * .27);
          half width = saturate(-direction.z * 4.0h) * fade.x * fade.y;
          half2 bars = abs(frac((wall - float2(0, 20.5)) / float2(24, 6.7)) - .5);
          half panes = saturate((.45h - bars.x) * 10) * saturate((.49h - bars.y) * 12);
          // Brushed alloy picks up broad mullions. Only the canopy shows
          // the four separate panes inside each bay of the north wall.
          half window = abs(frac((wall.x - 2.59) / 4.72) - .5);
          half divider = smoothstep(.39h,.49h,window) * glass;
          half glazing = panes * (1.0h - .63h * divider);
          half metal = lerp(.62h,.29h + .62h * glazing,finish * finish);
          half3 floorLight = lerp(half3(.095,.08,.065), half3(.095,.15,.21), saturate(.5h + ray.y));
          half strip = saturate(1.0h - abs(wall.y-25.5) * .45h) * saturate((.35h-bars.x)*15);
          half3 workLight = half3(.53,.32,.13) * strip * width;
          return floorLight + workLight + width * lerp(metal,.22h + glazing,glass) * half3(.71,.9,1.04);
        }
        half horizon = saturate(1.0h - abs(ray.y - .045h) * 6.5h);
        half3 sky = lerp(half3(.12,.09,.065), half3(.31,.54,.79), saturate(.43h + ray.y * 1.8h));
        sky *= 1.0h - .42h * saturate(ray.y);
        half drift = .054h * sin(dot(ray.xz, half2(12,7))) + .022h * cos(24 * ray.z);
        half cloud = saturate(1.0h - abs(ray.y - .34h + drift) * (5 + glass * 2));
        return sky + horizon * horizon * half3(.94,.89,.77) + cloud * cloud * finish * half3(.54,.59,.62);
      }

      half4 AlloyFragment(Fragment i) : SV_Target
      {
        if (i.rotor.z < .5h)
        {
          half r = length(i.rotor.xy);
          half2 dir = i.rotor.xy / max(r, .001h);
          // Three lobes tied to the actual blade rotation, with painted tips.
          half sweep = saturate(.5h + .5h * dir.y * (4 * dir.y * dir.y - 3));
          half gleam = saturate(2 * dir.x * dir.y);
          half3 blade = lerp(half3(.042,.053,.068), half3(.91,.62,.16), smoothstep(.86h,.94h,r));
          half a = .11h + .32h * sweep * sweep * sweep + .12h * gleam;
          return half4(blade + .49h * gleam * gleam, a * smoothstep(.2h,.27h,r) * (1 - smoothstep(.974h,1.0h,r)));
        }
        half3 pattern = SAMPLE_TEXTURE2D(_Skin, sampler_Skin, i.uv).rgb;
        half3 baseColor = i.paint * pattern;
        if (_Tone<0.) baseColor = half3(.227,.922,.687) * pattern;
        else if (_Tone>0.) baseColor *= _Tone;
        half3 view = GetWorldSpaceNormalizeViewDir(i.world);
        half3 n = SafeNormalize(i.normal);
        // Extract fine relief from the painted seams in the local surface tangent plane.
        float3 dx = ddx(i.world), dy = ddy(i.world);
        float3 s = cross(dy, n), t = cross(n, dx);
        float det = dot(dx, s);
        float h = dot(pattern, float3(.22, .69, .09));
        float2 relief = float2(ddx(h), ddy(h));
        float3 slope = relief.x * s + relief.y * t;
        n = SafeNormalize(n - slope * (.11 * sign(det) / max(abs(det), .045)));

        // The factory finish uses neutral aluminium panels and coloured trim.
        // Only bright, broken edges in the atlas catch light as exposed chips.
        half peak = max(baseColor.r, max(baseColor.g, baseColor.b));
        half chroma = peak - min(baseColor.r, min(baseColor.g, baseColor.b));
        half neutral = saturate(1.16h * peak - 3.6h * chroma);
        half factory = saturate((_Gloss - 24.0h) * .067h);
        half edge = saturate((abs(relief.x) + abs(relief.y) - .035) * 4.0);
        half chip = edge * smoothstep(.68h, .94h, h);
        half bareMetal = saturate(neutral * (1.48h * factory) + chip * .64h) * (1.0h - _Glass);
        half finish = lerp(.54h, 1.0h, saturate(h * 1.4h)) - .15h * edge;

        Light sun = GetMainLight(TransformWorldToShadowCoord(i.world));
        half3 halfway = SafeNormalize(view + sun.direction);
        half diffuse = saturate(dot(n, sun.direction));
        // Convert the authored Phong exponent to a GGX distribution.
        // A finite sun disc keeps the highlight stable on sub-pixel panels.
        float gloss = _Gloss * (finish + .56h * bareMetal + .82h * _Glass);
        float alpha2 = max(.016, 2.0 / (gloss + 2.0));
        float nh = saturate(dot(n, halfway));
        float lobe = 1.0 - nh * nh * (1.0 - alpha2);
        half glint = (alpha2 * alpha2) / (lobe * lobe);
        half grazing = 1.0h - saturate(dot(n, view));
        half rim = grazing * grazing;
        rim *= rim * grazing;
        half3 reflected = reflect(-view, n);
        half3 sky = EnvironmentLight(reflected, i.world, finish, _Glass);
        half3 ambient = max(SampleSH(n), half3(.12,.15,.19)) + half3(.085,.09,.11) * saturate(n.y);
        half3 direct = sun.color * sun.shadowAttenuation;
        half3 color = baseColor * (ambient + direct * (diffuse * .62h));
        // Trade diffuse colour for reflection at grazing incidence. Keep
        // the canopy's existing transparency so the cockpit remains visible.
        half sheen = saturate((_Gloss - 12.0h) * .037h);
        half reflection = finish * (.076h * sheen + .24h * bareMetal + .51h * _Glass);
        reflection = lerp(reflection, .35h + .28h * bareMetal + .60h * _Glass, rim);
        color *= 1.0h - .24h * bareMetal - .37h * _Glass - .21h * rim;
        color += sky * reflection;
        half specular = .095h + .19h * sheen + .49h * bareMetal + 1.38h * _Glass;
        color += direct * (glint * diffuse * specular * finish);
        // Restrict the impact to a patch of metal in flight coordinates.
        // Preserve dark camouflage, glazing and the opposite battery on sustained fire.
        if (_Flash>0.) {
          float2 pixel = float2(i.world.x,400.-i.world.z*.8660254-i.world.y*.5);
          float2 offset = pixel-_Impact.xy;
          half light = _Impact.z>0. ? .055h+.945h*saturate(1.-dot(offset,offset)/2304.) : 1.;
          color += half3(1.,.48,.17) * (_Flash*light*(1.-.75h*_Glass));
        }
        half opacity = _Opacity;
        if (_Rotor > 0 && _EagleHangar < .5)
          opacity *= lerp(1.0h, .36h, smoothstep(.19h, .26h, length(i.rotor.xy)));
        color *= 1.0h-.9h*saturate(_Char);
        return half4(color, opacity);
      }
      ENDHLSL
    }
    Pass
    {
      Name "ShadowCaster"
      Tags { "LightMode"="ShadowCaster" }
      ZWrite On
      ZTest LEqual
      ColorMask 0
      HLSLPROGRAM
      #pragma target 3.5
      #pragma vertex ShadowPassVertex
      #pragma fragment ShadowPassFragment
      #pragma multi_compile_vertex _ _CASTING_PUNCTUAL_LIGHT_SHADOW
      #include "Packages/com.unity.render-pipelines.universal/Shaders/ShadowCasterPass.hlsl"
      ENDHLSL
    }
  }
}
