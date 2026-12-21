Shader "Flight/Particles"
{
    Properties { _MainTex ("Atlas", 2D) = "white" {} }
    SubShader
    {
        Tags { "Queue"="Transparent+280" "RenderType"="Transparent" }
        Pass
        {
            Tags { "LightMode"="SRPDefaultUnlit" }
            ZWrite Off ZTest LEqual Cull Off
            Blend One OneMinusSrcAlpha
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            TEXTURE2D(_MainTex);
            SAMPLER(sampler_MainTex);
            struct In
            {
                float3 pos : POSITION;
                float3 uv : TEXCOORD0;
                float4 launch : TEXCOORD1;
                half4 tint : COLOR;
            };
            struct Varying
            {
                float4 pos : SV_POSITION;
                float3 uv : TEXCOORD0;
                half4 tint : COLOR;
            };
            Varying vert(In v)
            {
                Varying o;
                // Horizontal drag and a ballistic vertical arc, in flight coordinates.
                // Non-ballistic quads have zero velocity and age.
                float age = v.launch.w;
                float travel = age / (1.0 + 1.25 * age);
                v.pos.x += v.launch.x * travel;
                v.pos.z -= v.launch.y * travel * 1.15470054;
                v.pos.y += (v.launch.z - 780.0 * age) * age;
                o.pos = TransformObjectToHClip(v.pos);
                o.uv = v.uv;
                o.tint = v.tint;
                return o;
            }
            half4 frag(Varying i) : SV_Target
            {
                half4 c = SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.uv.xy) * i.tint;
                return half4(c.rgb * c.a, c.a * i.uv.z);
            }
            ENDHLSL
        }
    }
}
