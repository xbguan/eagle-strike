using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

// One dynamic mesh, one premultiplied pass. HDR emission stays additive
// while smoke, debris and casings occlude the layers beneath them.
public sealed class FlightEffects : MonoBehaviour
{
    struct Particle
    {
        public float X,Y,Vx,Vy,Vh,Size,Age,Life,Spin,Turn;
        public int Type, Seed, Material;
        public bool Anchored,Fresh;
    }

    const int Max = 4096;
    const int AtlasHeight=1536;
    const int Glow=20, Ring=21, Disc=22, Solid=23;
    const int Foam=0, Dirt=1, Smoke=2, Flame=3, Soot=4, Shock=5, Shard=6, Spray=7, Panel=8, Strike=9;
    const float Tau = 2*Mathf.PI;
    const int ParticleCount=768;
    readonly Particle[] particles = new Particle[ParticleCount];
    // Match POSITION, COLOR, TEXCOORD0, TEXCOORD1 in a single 56-byte stream.
    struct Vertex
    {
        public Vector3 position;
        public Color tint;
        public Vector3 uv;
        public Vector4 launch;
        public Vertex(Vector3 position,Color tint,Vector3 uv,Vector4 launch=default)
        {
            this.position=position;
            this.tint=tint;
            this.uv=uv;
            this.launch=launch;
        }
    }
    readonly List<Vertex> points = new List<Vertex>(4*Max);
    // All quads share one immutable index buffer, even when the live count changes.
    int submitted=-1;
    public int SpriteCount => submitted/4;
    readonly int[] firstByType=new int[Strike+1], following=new int[ParticleCount];
    float wind, gust, clock;
    Mesh mesh;
    Material material;
    Texture2D atlas;
    float lastDistance, muzzle, beam, wound, lastTime=-1;
    int next;
    public int BatteryMarks {get; private set;}
    uint seed=747;
    static readonly Color Hot = new Color(2.5f,1.7f,.56f);
    static readonly Color Fire = new Color(2,.25f,.016f);
    static readonly Color Blue = new Color(.2f,1,1.9f);
    static readonly Color Iron = new Color(.046f,.038f,.031f);
    static readonly Color Steel = new Color(.32f,.39f,.42f);

    void Awake()
    {
        var go = new GameObject("Flight effects");
        go.transform.SetParent(transform,false);
        var renderer = go.AddComponent<MeshRenderer>();
        renderer.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
        renderer.receiveShadows = false;
        renderer.sortingOrder = 200;
        mesh = new Mesh { name="Batched flight effects" };
        mesh.MarkDynamic();
        mesh.SetVertexBufferParams(4*Max,
            new VertexAttributeDescriptor(VertexAttribute.Position,VertexAttributeFormat.Float32,3,0),
            new VertexAttributeDescriptor(VertexAttribute.Color,VertexAttributeFormat.Float32,4,0),
            new VertexAttributeDescriptor(VertexAttribute.TexCoord0,VertexAttributeFormat.Float32,3,0),
            new VertexAttributeDescriptor(VertexAttribute.TexCoord1,VertexAttributeFormat.Float32,4,0));
        var indices=new ushort[Max*6];
        for(int j=0;j<Max;j++){
            int k=j*6,v=j*4;
            indices[k]=indices[k+3]=(ushort)v;
            indices[k+1]=(ushort)(v+1);
            indices[k+2]=indices[k+4]=(ushort)(v+2);
            indices[k+5]=(ushort)(v+3);
        }
        mesh.SetIndexBufferParams(indices.Length,IndexFormat.UInt16);
        mesh.SetIndexBufferData(indices,0,0,indices.Length);
        mesh.bounds=new Bounds(Vector3.zero,Vector3.one*4800);
        mesh.subMeshCount=1;
        SetVisibleVertices(0);
        go.AddComponent<MeshFilter>().sharedMesh = mesh;
        atlas = new Texture2D(512,AtlasHeight,TextureFormat.RGBA32,true,false);
        atlas.wrapMode = TextureWrapMode.Clamp;
        atlas.SetPixelData(Resources.Load<TextAsset>("FlightAtlas").bytes,0);
        atlas.Apply(true,true);
        material = new Material(Resources.Load<Shader>("FlightFX"));
        material.SetTexture("_MainTex",atlas);
        renderer.sharedMaterial = material;
    }

    public void ResetFlight()
    {
        System.Array.Clear(particles,0,particles.Length);
        BatteryMarks=0;
        clock=0;
        lastTime = -1;
        lastDistance = muzzle = beam = wound = 0;
        head=used=mistHead=mistCount=markCount=Splashes=Craters=0;
        imprintCount=TreadPairs=Footprints=vehicleCount=0;
        contactModel=null;
        OnRails=false;
        next = rewardIndex = 0;
        System.Array.Clear(Rewards,0,Rewards.Length);
        if(mesh) SetVisibleVertices(0);
    }

    void SetVisibleVertices(int count)
    {
        if(count==submitted)return;
        var range=new SubMeshDescriptor(0,count/4*6,MeshTopology.Triangles) {
            bounds=mesh.bounds,vertexCount=count
        };
        mesh.SetSubMesh(0,range,MeshUpdateFlags.DontRecalculateBounds|MeshUpdateFlags.DontValidateIndices);
        submitted=count;
    }

    float Rand()
    {
        seed = unchecked(seed*1664525u+1013904223u);
        return (seed>>8)/16777216f;
    }

    void Sprite(int id,float x,float y,float w,float h,float angle,Color c,float opacity=1,bool light=false,float height=300,
        Vector4 launch=default,float roll=0)
    {
        if(opacity<=0 || points.Count>=4*Max) return;
        float pad=(w+h)*.5f;
        if(launch.w==0 && (Mathf.Abs(x)>730+pad || y< -pad || y>810+pad)) return;
        var p = FlightSpace.At(x,y,height);
        float co=1,si=0;
        if(angle!=0){co=Mathf.Cos(angle);si=Mathf.Sin(angle);}
        // Plane perpendicular to the orthographic camera, anchored at the requested height.
        Vector3 right = new Vector3(co,-.5f*si,-.8660254f*si)*(w*.5f);
        Vector3 down = new Vector3(-si,-.5f*co,-.8660254f*co)*(h*.5f);
        if(roll!=0)
            down=down*Mathf.Cos(roll)+new Vector3(0,.8660254f,-.5f)*(h*.5f*Mathf.Sin(roll));
        if(height<100){
            // Ground decals lie flat. Preserve the orthographic footprint and depth-test against aircraft.
            right.z+=right.y*.57735027f;
            down.z+=down.y*.57735027f;
            right.y=down.y=0;
        }
        float u=(128*(id%4)+5f)/512f,v=(128*(id/4)+5f)/AtlasHeight;
        float u2=u+118f/512f,v2=v+118f/AtlasHeight,a=light?0:1;
        c.a *= Mathf.Clamp01(opacity);
        points.Add(new Vertex(p-right-down,c,new Vector3(u,v,a),launch));
        points.Add(new Vertex(p+right-down,c,new Vector3(u2,v,a),launch));
        points.Add(new Vertex(p+right+down,c,new Vector3(u2,v2,a),launch));
        points.Add(new Vertex(p-right+down,c,new Vector3(u,v2,a),launch));
    }

    void Add(int type,float x,float y,float size,float life,float speed=0,float delay=0,bool anchored=false,int materialId=0)
    {
        float a=Rand()*Tau;
        particles[next] = new Particle {
            Type=type, X=x, Y=y, Size=size, Age=-delay, Life=life, Anchored=anchored, Fresh=true, Seed=(int)(Rand()*4), Material=materialId,
            Turn=a, Spin=Rand()*2-1, Vx=Mathf.Cos(a)*speed, Vy=Mathf.Sin(a)*speed,
            Vh=type==Spray ? life*780 : type==Shard || type==Panel ? 135+Rand()*245 : 0
        };
        next=(next+1)%particles.Length;
    }

    struct GroundMark
    {
        public float X,North,Radius,Age;
        public int Variant,Material;
        public bool Crater,Crash;
    }
    // Store the map position, never integrate the scroll into these anchors.
    // A crater is terrain history. Expire only when its entire footprint has left the view.
    GroundMark[] marks=new GroundMark[128];
    int markCount;
    public int Craters {get;private set;}
    public bool HasCrater(float x,float y)
    {
        for(int i=0;i<markCount;i++){
            ref var m=ref marks[i];
            if(m.Crater&&Mathf.Abs(x-m.X)<.01f&&Mathf.Abs(y-(lastDistance-m.North))<.01f)return true;
        }
        return false;
    }
    public struct Reward { public float X,Y,Age; public string Text; }
    public readonly Reward[] Rewards=new Reward[16];
    int rewardIndex;
    public int Splashes {get;private set;}
    void Stamp(Cue e,float radius,float distance,float delay=0,int materialId=0)
    {
        if(markCount==marks.Length)System.Array.Resize(ref marks,marks.Length*2);
        marks[markCount++]=new GroundMark{
            X=e.x,North=distance-e.y,Age=-delay,Radius=radius,Variant=((int)Mathf.Abs(e.x*7+e.y*13))%4,Material=materialId,
            Crater=e.type=="blast"||e.type=="crash"||e.bossType=="mech",Crash=e.type=="crash"
        };
    }
    struct Imprint {
        public float X,North,Angle;
        public bool Foot;
    }
    // A crawler retraces the same 544-unit corridor. Merge returning shoe
    // impressions, including when the scrolling map stops during a boss fight.
    readonly Imprint[] imprints=new Imprint[128];
    // Ground vehicles move on a short cross-road apron. Keep one strip per
    // chassis, including after it parks, is bombed or leaves the actor pool.
    struct VehicleStrip { public int id; public float north,first,last; }
    readonly VehicleStrip[] vehicles=new VehicleStrip[32];
    int vehicleCount;
    int imprintCount,contactId,routeId;
    bool seaRoute;
    string contactModel;
    float contactX,contactNorth,contactTime;
    public int TreadPairs {get;private set;}
    public int Footprints {get;private set;}
    public bool OnRails {get;private set;}
    public void SelectSurface(int id,bool naval){
        routeId=id;
        seaRoute=naval;
    }

    void Press(float x,float north,float angle,bool foot)
    {
        float gap=foot?8:1;
        for(int i=0;i<imprintCount;i++){
            ref var old=ref imprints[i];
            if(old.Foot==foot&&Mathf.Abs(old.X-x)<gap&&Mathf.Abs(old.North-north)<gap)return;
        }
        if(imprintCount==imprints.Length)return;
        imprints[imprintCount++]=new Imprint{X=x,North=north,Angle=angle,Foot=foot};
    }

    void Contact(Actor b,float time)
    {
        if(b.model=="train"){
            // The rail bed in roads6 and roads15 is centred at duration*95+498.
            // Only polish the rails under the running gear. No soil impressions.
            if(routeId!=6&&routeId!=15)return;
            OnRails=true;
            for(int s=-1;s<=1;s+=2){
                float y=b.y-1.5f+s*17;
                Sprite(Solid,b.x,y,368,2,0,Steel,.75f,height:25);
                for(int end=-1;end<=1;end++)
                    Sprite(Solid,b.x+end*171,y,20,1.2f,0,Color.white,.81f,height:25);
            }
            return;
        }
        if(b.model!="mech"&&b.model!="heavy-tank")return;
        float north=lastDistance-b.y;
        if(contactId==b.id&&contactModel==b.model&&time>contactTime){
            float dx=b.x-contactX,dn=north-contactNorth;
            if(b.model=="heavy-tank"&&Mathf.Abs(dx)>.0001f){
                // Both track runs are 44 units off centre. Stamp at the trailing
                // edge at the actual 11.5 unit link pitch, independent of FPS.
                const float pitch=11.5f;
                int step=dx>0?1:-1;
                int from=Mathf.FloorToInt(contactX/pitch),to=Mathf.FloorToInt(b.x/pitch);
                for(int j=from;j!=to;j+=step){
                    float centre=(step>0?j+1:j)*pitch;
                    float t=(centre-contactX)/dx;
                    Press(centre-step*14*pitch,contactNorth+t*dn,0,false);
                }
            }else if(b.model=="mech"&&dx*dx+dn*dn>.00001f){
                // Match FlightFleet's raised foot. Positive sine lifts the left
                // shoe, which plants at the odd half-cycle; the right at even.
                const float halfStride=Mathf.PI/4.5f;
                int start=Mathf.FloorToInt(contactTime/halfStride)+1;
                for(int k=start;k*halfStride<=time;k++){
                    float at=k*halfStride,t=(at-contactTime)/(time-contactTime);
                    float side=(k&1)==1?-1:1;
                    float lateral=side*(52+13*Mathf.Cos(at*.78f)*side);
                    // At heel strike the local foot is 18+12 units forward;
                    // its sole is centred a further 16 units towards the toes.
                    float co=Mathf.Cos(b.angle),si=Mathf.Sin(b.angle);
                    Press(contactX+dx*t+lateral*co+46*si,
                        contactNorth+t*dn-.8660254f*(46*co-lateral*si),-b.angle,true);
                }
            }
        }
        contactId=b.id;
        contactModel=b.model;
        contactX=b.x;
        contactNorth=north;
        contactTime=time;
    }

    void GroundTravel(FlightFrame f)
    {
        OnRails=false;
        if(seaRoute)return;
        bool moving=false;
        if(f.units!=null)foreach(var b in f.units){
            if(b.kind=="boss"&&b.hp>0){
                Contact(b,f.time);
                moving=true;
            }else if(b.kind=="tank"&&b.driveSpeed>0&&b.hp>0){
                int i=0;
                while(i<vehicleCount&&vehicles[i].id!=b.id)i++;
                if(i==vehicles.Length)continue;
                float trail=b.x-Mathf.Sign(b.angle)*20;
                if(i==vehicleCount)vehicles[vehicleCount++]=new VehicleStrip{id=b.id,north=lastDistance-b.y,first=trail};
                vehicles[i].last=trail;
            }
        }
        if(!moving)contactModel=null;
        int kept=0,snow=routeId==12||routeId==14?1:0;
        for(int i=0;i<vehicleCount;i++){
            var strip=vehicles[i];
            float y=lastDistance-strip.north;
            if(y>845)continue;
            vehicles[kept++]=strip;
            float span=strip.last-strip.first;
            float length=Mathf.Abs(span);
            for(float edge=0;edge<length;edge+=7){
                float width=Mathf.Min(7,length-edge);
                float x=strip.first+Mathf.Sign(span)*(edge+.5f*width);
                for(int s=-1;s<=1;s+=2)
                    Sprite(44+snow,x,y+s*17,width+.3f,7,0,Color.white,.73f,height:25);
            }
        }
        vehicleCount=kept;
        kept=0;
        Footprints=TreadPairs=0;
        for(int i=0;i<imprintCount;i++){
            var mark=imprints[i];
            float y=lastDistance-mark.North;
            if(y>855)continue;
            imprints[kept++]=mark;
            if(mark.Foot){
                Footprints++;
                Sprite(46+snow,mark.X,y,46,53,mark.Angle,Color.white,.89f,height:25);
            }else{
                TreadPairs++;
                for(int s=-1;s<=1;s+=2)
                    Sprite(44+snow,mark.X,y+s*38.105f,11.7f,24,0,Color.white,.95f,height:25);
            }
        }
        imprintCount=kept;
    }

    void GroundEffects(float dt)
    {
        Craters=0;
        int kept=0;
        for(int n=0;n<markCount;n++){
            var m=marks[n];
            float y=lastDistance-m.North,x=m.X,r=m.Radius;
            if(y>800+1.08f*r)continue;
            m.Age+=dt;
            marks[kept++]=m;
            if(m.Age<0)continue;
            if(m.Crater){
                Craters++;
                // The terrain mesh owns the floor, burnt lip and rim. Keep the depression visible.
                if(!m.Crash)continue;
            } else Sprite(28+m.Variant,x,y,2.2f*r,1.84f*r,0,Color.white,.78f,height:36);
            if(m.Crash){
                float angle=m.Variant*1.7f;
                Sprite(Solid,x,y,1.1f*r,.23f*r,angle,Iron,height:38);
                Sprite(Disc,x,y,.43f*r,r,angle+.16f,Iron,height:38);
            }
            float linger=m.Material==5?10:m.Material==2?8:m.Material==4?3:6;
            float fade=Mathf.Clamp01(1-m.Age/linger)*Mathf.Clamp01(m.Age*1.65f);
            if(fade<=0)continue;
            FireColumn(x,y,Mathf.Clamp(r/58,.46f,1.21f),m.Age+m.Variant*.41f,fade,m.Material);
        }
        markCount=kept;
    }

    void FireColumn(float x,float y,float k,float age,float fade,int materialId=0)
    {
        // Reverse depth order: wind shears the high, cooler layers over the hot base.
        bool fuel=materialId==5,stack=materialId==4;
        float phase=age*(fuel?.59f:.49f);
        float tilt=wind+gust*.13f+Mathf.Sin(x*.17f)*7;
        int layers=fuel?10:stack?6:8;
        int first=(int)(phase*layers);
        for(int layer=layers-1;layer>=0;layer--){
            // Keep older puffs behind younger puffs even as the cycle wraps.
            int j=(layer+layers-first%layers)%layers;
            float t=(phase+(float)j/layers)%1;
            float roll=age*.72f+j*2.4f;
            float size=k*(36+(fuel?119:95)*t);
            float drift=t*k*(tilt*(1.62f+.92f*t)+19*Mathf.Sin(roll+t*3));
            float rise=k*t*((fuel?177:135)-18*t+15*Mathf.Cos(roll));
            float glow=Mathf.Clamp01(1-t*2.8f);
            Color tint=stack?new Color(.85f,.89f,.93f):new Color(1+glow*1.42f,1+.15f*glow,1-.28f*glow);
            if(fuel)tint*=Color.Lerp(Color.white,new Color(.44f,.42f,.41f),t);
            Sprite((stack?32:t<.23f?8:36)+(j&3),x+drift,y-rise,size,size*.94f,roll,
                tint,fade*(1-t*t)*Mathf.Clamp01(t*17)*.91f);
        }
        if(stack)return;
        float flutter=.86f+.13f*Mathf.Sin(age*27+x);
        Sprite(Glow,x,y,k*94,k*81,0,Fire,fade*flutter*.66f,true);
        for(int j=0;j<4;j++){
            float t=(age*2.1f+j*.25f)%1;
            Sprite(j,x+k*t*wind*.48f,y-32*k*t,k*(29+14*t),k*(34+31*t)*flutter,.24f*gust,Color.white,fade*(1-t));
        }
    }

    // Structural collapse arrives from the world before Draw updates lastDistance.
    public void Collapse(float x,float y,float size,int materialId,int order,float distance)
    {
        if(order>=14)return;
        float delay=.045f+.037f*Mathf.Min(order,10);
        float r=Mathf.Clamp(size,12,62);
        if(materialId==6){
            Add(Foam,x,y,0,1.35f,0,delay,true);
            for(int j=0;j<8;j++)Add(Spray,x,y,18+Rand()*14,.55f+Rand()*.21f,120+Rand()*105,delay,true);
            return;
        }
        // The route tags distinguish brick, timber, metal, stacks and fuel tanks.
        bool timber=materialId==2,steel=materialId==3,fuel=materialId==5;
        if(order<6)Stamp(new Cue{x=x,y=y},r*.96f,distance,delay,materialId);
        for(int j=0;j<5;j++){
            float a=(j+Rand()*.3f)*Tau/5;
            float dx=Mathf.Cos(a)*r*.35f,dy=Mathf.Sin(a)*r*.23f;
            Add(fuel?Soot:j==0?Smoke:Dirt,x+dx,y+dy,r*(1.3f+Rand()),1.11f+Rand()*.54f,r*3.5f,delay+j*.019f,true,materialId);
        }
        if(steel||timber||fuel)for(int j=0;j<(steel?8:4);j++)
            Add(Shard,x,y,1+Rand()*1.7f,.28f+Rand()*.35f,steel?252:146,delay+j*.015f,true);
        if(fuel&&order<6){
            float second=delay+.29f;
            Add(Shock,x,y,r*2.26f,.34f,0,second,true);
            for(int j=0;j<3;j++)
                Add(Flame,x+(j-1)*r*.25f,y-5*j,r*1.67f,.54f,r,second+.07f*j,true);
        }
        if(order<3&&materialId!=4){
            Add(Flame,x,y,r*1.58f,.49f,8,delay,true);
            Add(Soot,x,y,r*2,.79f+Rand(),r,delay+.04f,true);
        }
    }

    void Breakup(Cue e)
    {
        float scale=e.scale>0?e.scale:1;
        bool disc=e.bossType=="disc",ship=e.bossType=="ship"||e.bossType=="carrier";
        bool mech=e.bossType=="mech",zeppelin=e.bossType=="airship";
        bool plane=e.bossType=="plane"||e.bossType=="wing";
        int n=mech?4:6;
        for(int i=0;i<=n;i++){
            bool center=i==n;
            float sign=(i&1)==0?-1:1;
            float delay=center?.78f:mech?(i<2?.12f:.45f)+sign*.11f:i*(disc||zeppelin?.116f:.148f);
            float a=i*Tau/n;
            float x=e.x+scale*(center?0:disc?112*Mathf.Cos(a):zeppelin?-125+50*i:mech?sign*(i<2?108:50):sign*(130-24*i));
            float y=e.y+scale*(center?0:disc?51*Mathf.Sin(a):zeppelin?14*Mathf.Sin(a):mech?(i<2?10:26):-i*4);
            if(plane||disc||zeppelin){
                if(plane){
                    x=e.x+(center?0:sign*(111-i*15)*scale);
                    y=e.y;
                }
                x+=28*delay;
                y+=26*delay+78*delay*delay;
            }
            float r=scale*(center?105:44+i*4);
            for(int j=0;j<4;j++){
                float dx=(Rand()-.5f)*r,dy=(Rand()-.5f)*r;
                Add(Flame,x+dx,y+dy,r*1.37f,.49f,r,delay+j*.023f,e.ground);
                Add(Smoke,x+dx,y+dy,r*1.55f,1.55f,r,delay+.05f,e.ground);
                Add(ship?Spray:Shard,x,y,ship?22:4,.63f,120+Rand()*165,delay);
            }
            Add(Shock,x,y,r*1.55f,.29f,0,delay);
        }
    }

    public void SurfaceStrike(float x,float y)
    {
        Event(new Cue{type="hit",x=x,y=y,size=12});
    }

    void Event(Cue e)
    {
        float x=e.x,y=e.y;
        if(e.type=="hurt"){
            wound=.31f;
            if(!string.IsNullOrEmpty(e.weapon)){
                float sx=x-9*Mathf.Sin(e.heading),sy=y-9*Mathf.Cos(e.heading);
                int sparks=e.weapon=="shell"?13:8;
                for(int i=0;i<sparks;i++){
                    float angle=e.heading+((i&1)==0?1:-1)*(.42f+Rand()*1.18f);
                    float speed=154+Rand()*270;
                    int index=next;
                    Add(Shard,sx,sy,2,.17f+.14f*Rand());
                    particles[index].Vx=Mathf.Sin(angle)*speed;
                    particles[index].Vy=Mathf.Cos(angle)*speed-42;
                    particles[index].Vh=0;
                }
            }
        }
        if(e.points>0){
            Rewards[rewardIndex]=new Reward{X=e.x,Y=e.y,Text="+"+e.points};
            rewardIndex=(rewardIndex+1)%Rewards.Length;
        }
        if(e.kind=="infantry" && (e.type=="hit"||e.type=="explode")){
            Add(Dirt,x,y,12,.28f,24,0,true);
            if(e.type=="explode")Add(Dirt,x,y,21,.48f,19,.23f,true);
            return;
        }
        switch(e.type)
        {
            case "fire": muzzle=.058f; return;
            case "laser": beam=.10f; return;
            case "roof":
                Add(Shock,x,y,58,.21f);
                for(int i=0;i<5;i++){
                    Add(Soot,x+(i-2)*7,y,29+Rand()*14,.91f,42,.028f*i,true);
                    Add(Shard,x,y,3,.44f,146+Rand()*70);
                }
                return;
            case "airburst":
                Add(Flame,x,y,47,.112f);
                Add(Shock,x,y,e.size*1.92f,.19f);
                for(int i=0;i<12;i++)Add(Shard,x,y,2.3f,.19f,130+Rand()*160);
                for(int i=0;i<6;i++){
                    float angle=Tau*i/6;
                    Add(Soot,x+19*Mathf.Cos(angle),y+16*Mathf.Sin(angle),31+Rand()*15,.78f+Rand()*.46f,22,.046f);
                }
                return;
            case "salvo":
                float span=e.kind=="infantry"?10:e.pattern=="missile"||e.pattern=="lock"?41:e.weapon=="shell"?33:e.weapon=="tracer"?17:24;
                float mx=Mathf.Sin(e.heading)*span,my=Mathf.Cos(e.heading)*span;
                Add(Flame,x,y,span*.83f,.093f);
                Add(Flame,x+mx*.46f,y+my*.46f,span*.49f,.075f);
                Add(Smoke,x+mx*.67f,y+my*.67f,span,.25f,23,.035f);
                if(e.pattern=="pod"){
                    Add(Shock,x+mx*.3f,y+my*.3f,19,.105f);
                    for(int i=0;i<3;i++)Add(Shard,x+mx*.4f,y+my*.4f,1.7f,.14f,95);
                }
                return;
            case "hit":
                if(e.pattern=="ricochet"){
                    Add(Strike,x,y,12,.082f);
                    for(int i=0;i<3;i++){
                        Add(Shard,x,y,1.1f,.105f+Rand()*.08f,90);
                        ref var chip=ref particles[(next+particles.Length-1)%particles.Length];
                        chip.Vx=(i==0?-1:1)*(118+Rand()*124);
                        chip.Vy=-30-Rand()*122;
                    }
                    return;
                }
                Add(Strike,x,y,e.size>24?32:20,.12f);
                ref var hit=ref particles[(next+particles.Length-1)%particles.Length];
                hit.Seed=e.weapon=="wing"?1:e.weapon=="tail"?2:e.weapon=="laser"?3:e.weapon=="flame"?4:0;
                for(int i=0;i<2;i++) Add(Shard,x,y,1.4f,.13f,70+Rand()*120);
                return;
            case "pickup": case "power": Add(Shock,x,y,51,.3f); return;
            case "lose": case "blast": case "explode": case "chain": case "crash": case "hurt":
                break;
            default: return;
        }
        if(e.type=="explode"&&e.kind=="boss"&&e.bossType!=null)Breakup(e);
        bool crash=e.type=="crash";
        bool water=e.kind=="boat" || ((crash || e.type=="blast") && !e.ground);
        float radius=e.type=="blast"?126:Mathf.Clamp(e.size*1.16f,23,158);
        int count=radius>70 ? 10 : 5;
        if(!water&&(e.ground || e.kind=="tank" || e.kind=="fort" || e.kind=="depot" || e.bossType=="mech"))
            Stamp(e,e.type=="blast"?106:crash?radius*1.35f:Mathf.Min(106,radius),lastDistance);
        if(e.type=="explode" && (e.kind=="fighter" || e.kind=="bomber")){
            // A short engine flash leaves the rolling hull visible. Detached
            // wings and a full fireball belong to a mid-air breakup.
            if(e.falling){
                Add(Shock,x,y,radius,.18f);
                Add(Flame,x,y,radius*.74f,.22f);
                Add(Smoke,x,y,radius*.69f,.64f,42);
                for(int i=0;i<7;i++)Add(Shard,x,y,2+Rand()*2,.31f+Rand()*.27f,86+Rand()*145);
                return;
            }
            for(int i=0;i<6;i++)
                Add(Panel,x,y,radius*(.32f+.27f*Rand()),.69f+.28f*Rand(),145+Rand()*210);
        }
        if(water)
        {
            Splashes++;
            Add(Foam,x,y,0,1.55f);
            float k=Mathf.Clamp(radius/95,.61f,1);
            Add(Flame,x,y,radius*.85f,.32f);
            for(int i=0;i<count*3;i++){
                Add(Spray,x,y,k*(21+Rand()*29),.59f+Rand()*.31f,56+Rand()*185,Rand()*.11f);
                ref var droplet=ref particles[(next+particles.Length-1)%particles.Length];
                float arc=(Rand()-.5f)*(i<9?.4f:2.1f);
                droplet.Vx=k*Mathf.Sin(arc)*298;
                droplet.Vy=-k*Mathf.Cos(arc)*(i<9?310:110);
            }
            for(int i=0;i<count+5;i++) Add(Foam,x,y,k*(40+Rand()*44),1.3f+Rand()*.5f,k*(91+Rand()*182),Rand()*.13f);
            if(e.kind!="boat") return;
        }
        Add(Shock,x,y,radius*1.9f,.38f);
        // Only a destroyed mount cooks off. Pods and intercepted missiles
        // share the chain cue but must not trigger the delayed burst.
        if(e.type=="chain" && e.kind=="mount"){
            const float delay=.23f;
            float size=radius*.66f;
            Add(Shock,x+8,y-6,size*1.9f,.38f,0,delay);
            for(int i=0;i<4;i++){
                Add(Flame,x+8,y-6,size*(1+.45f*Rand()),.44f,size*1.35f,delay+i*.019f);
                Add(Smoke,x+8,y-6,size*1.42f,1.94f,size*1.6f,delay+i*.027f);
            }
        }
        float r=Mathf.Min(94,radius);
        int lobes=e.ground?12:radius>55?9:5;
        for(int i=0;i<lobes;i++)
        {
            float dx=(Rand()-.5f)*r*.64f,dy=(Rand()-.5f)*r*.46f;
            bool late=i>=lobes*2/3;
            // Water impacts return above. A burning boat also leaves oily smoke.
            Add(late?Soot:Smoke,x+dx,y+dy,r*(.94f+Rand()*.9f),
                (late?1.35f:1.92f)+Rand()*.84f,r*(1.2f+Rand()),late?.09f+Rand()*.16f:Rand()*.045f,e.ground);
            if(i<Mathf.Min(7,count))Add(Flame,x+dx,y+dy,r*(.85f+Rand()*.78f),.33f+Rand()*.39f,r*1.35f,.019f*i,e.ground);
            if(e.ground&&i<7)Add(Dirt,x+dx,y+dy,r*1.26f,.62f+Rand()*.45f,r*3.5f,.009f*i,true);
        }
        if(!water) for(int i=0;i<count*3;i++)
            Add(Shard,x,y,1.5f+Rand()*3,.24f+Rand()*.65f,90+Rand()*255);
    }

    void Plume(ref Particle p,float dt,float scroll)
    {
        p.Age+=dt;
        if(p.Age>=p.Life) return;
        if(!p.Fresh)p.Y+=p.Anchored||p.Type==Foam||p.Type==Spray?scroll:scroll*.55f;
        p.Fresh=false;
        if(p.Age<=0)return;
        dt=Mathf.Min(dt,p.Age);
        float t=p.Age/p.Life,a=1-t;
        if(p.Type<Shard&&p.Type!=Foam)
        {
            p.X+=p.Vx*dt;
            p.Y+=p.Vy*dt;
            float drag=Mathf.Exp(-dt*4);
            p.Vx*=drag;p.Vy*=drag;
            if(p.Type==Smoke||p.Type==Soot){
                float roll=Mathf.Sin(3.2f*p.Age+2*p.Turn);
                p.X+=dt*(wind*(.55f+t)+p.Spin*25+roll*16);
                p.Y-=dt*((p.Anchored?86:58)*(1.29f-.64f*t)+p.Spin*27);
            }else if(p.Type==Flame){
                p.Y-=dt*29;
                p.X+=dt*wind*.36f;
            }else if(p.Type==Dirt){
                p.Y+=dt*(67*t-45);
                p.X+=dt*wind*.4f;
            }
        }
        p.Turn+=p.Spin*dt;
        float x=p.X,y=p.Y,r=p.Size;
        switch(p.Type)
        {
            case Dirt:
                r*=.48f+1.38f*Mathf.Sqrt(t);
                Color dust=p.Material==2?new Color(1.08f,.81f,.59f):
                    p.Material==4?new Color(.98f,1,1.12f):
                    p.Material==0&&routeId>=12&&routeId<=14?new Color(1.42f,1.75f,2.12f):Color.white;
                Sprite(32+p.Seed,x,y,r,r*.68f,p.Turn,dust,.72f*(1-t*t)*Mathf.Clamp01(p.Age*15));
                break;
            case Foam:
                if(r==0){
                    float spread=216*Mathf.Sqrt(t);
                    Sprite(Ring,x,y,spread,.64f*spread,0,Color.white,.36f*a);
                    break;
                }
                float drift=p.Age/(1+2.7f*p.Age);
                Sprite(16+p.Seed,x+p.Vx*drift,y+p.Vy*drift*.6f,r*(1.15f+t),r*(.76f+t*.63f),p.Turn,new Color(.84f,.97f,1.08f),.91f*(1-t*t));

                break;
            case Smoke: case Soot:
                r*=.62f+1.72f*Mathf.Sqrt(t);
                float alpha=(1-t*t)*Mathf.Clamp01(p.Age*15);
                float heat=Mathf.Clamp01(1-p.Age/.73f);
                // Use the same ray-marched density field in both the ember and cool stages.
                float brightness=.87f+.057f*p.Seed;
                var tone=new Color(brightness+2.5f*heat,brightness+heat*.24f,brightness-.24f*heat);
                bool lit=heat>.56f&&p.Type==Smoke;
                if(lit)tone=new Color(.89f+.34f*heat,.9f,.85f);
                Sprite((lit?8:36)+p.Seed,x,y,r*(1+.08f*gust),r*(1-.13f*t),p.Turn,tone,alpha*(p.Type==Soot?.66f:.92f));
                break;
            case Flame:
                r*=.46f+Mathf.Sin(Mathf.PI*Mathf.Sqrt(t));
                Sprite(p.Seed,x,y,r,r*(1.05f+.32f*t),p.Turn+p.Spin*t*1.7f,new Color(1+.86f*a,.88f+.8f*a*a,.64f+.81f*a*a),Mathf.Min(1,a*2.5f));
                Sprite(Glow,x,y,1.45f*r,1.45f*r,0,t<.22f?Hot:Fire,.46f*a*a,true);
                break;
            case Shock:
                r*=2*Mathf.Sqrt(t);
                Sprite(Ring,x,y,r,r*.85f,0,Hot,a*a*.39f,true);
                if(t<.51f)Sprite(Glow,x,y,p.Size*1.68f,p.Size*.23f,0,Hot,(1-1.96f*t)*.86f,true);
                Sprite(Glow,x,y,r*1.58f,r*1.4f,0,Hot,a*a*a,true);
                break;
            case Strike:
                // Keep the hot impact above smoke and debris, below the targeting brackets.
                Color tint=p.Seed==1?Mint:p.Seed==2?Violet:p.Seed==3?Blue:p.Seed==4?Fire:Hot;
                Sprite(Glow,x,y,r*2.4f,r*1.9f,0,tint,a,true);
                Sprite(Disc,x,y,r*1.6f*a,3.2f*a,0,Color.white,a,true);
                float radius=r*(.26f+.86f*Mathf.Sqrt(t));
                for(int i=0;i<8;i++){
                    float theta=p.Turn+i*2.4f,distance=radius*(.58f+.13f*(i%4));
                    Sprite(Disc,x+distance*Mathf.Cos(theta),y+distance*Mathf.Sin(theta),
                        3+distance*.83f*a,1.7f,theta,(i&1)==0?tint:Color.white,a,true);
                }
                break;
            case Spray: case Shard: case Panel:
                var launch=new Vector4(p.Vx,p.Vy,p.Vh,p.Age);
                float drag=1+1.25f*p.Age;
                float angle=Mathf.Atan2(p.Vy-.5f*(p.Vh-1560*p.Age)*drag*drag,p.Vx);
                if(p.Type==Spray) {
                    float spread=r*(.72f+t*.81f);
                    Sprite(16+p.Seed,x,y,spread,spread*(2.65f-.76f*t),angle+Tau/4,Color.white,1-t*t,launch:launch);
                    if(p.Seed<2)Sprite(16+((p.Seed+1)&3),x+wind*p.Age*.45f,y-9*t,spread*1.4f,spread*2.38f,
                        -.23f*gust,new Color(.74f,.93f,1),a*.62f,launch:launch);
                }
                else if(p.Type==Panel)
                {
                    float roll=p.Seed+p.Age*(10+8*p.Spin);
                    float glint=Mathf.Max(0,Mathf.Cos(roll-.57f));
                    Color metal=Color.Lerp(Iron,Steel,glint)+Color.white*(glint*glint*glint*glint*.36f);
                    metal.a=1;
                    Sprite(Solid,x,y,r,r*.47f,p.Turn*5,metal,1-t*t,launch:launch,roll:roll);
                    Sprite(Solid,x,y,r*.18f,r*.48f,p.Turn*5,Fire,a,launch:launch,roll:roll);
                }
                else
                {
                    Sprite(Solid,x,y,r*2,r,p.Turn*6,Iron,a,launch:launch);
                    Sprite(Disc,x,y,r*(3+4*a),r*.75f,angle,t<.33f?Hot:Fire,a,true,launch:launch);
                }
                break;
        }
    }

    static readonly Color Mint=new Color(.15f,1.34f,.74f);
    static readonly Color Violet=new Color(1.34f,.49f,1.48f);
    static readonly Color Rose=new Color(1.84f,.08f,.35f);

    void Wake(Actor ship,float time)
    {
        bool submarine=ship.model=="submarine";
        float dive=submarine?Mathf.Clamp01(ship.dive):0;
        float wash=Mathf.Clamp01(1-dive*2.5f)*(.38f+.62f*Mathf.Clamp01(ship.driveSpeed/7));
        for(int i=0;i<12&&wash>0;i++){
            float y=(i*9+time*74)%107;
            float x=(submarine?10:19)+y*.21f+Mathf.Sin(i*7+y*.14f)*3;
            float side=(i&1)==0?-1:1;
            Sprite(16+(i&3),ship.x+x*side+(20-y)*Mathf.Tan(ship.angle)/.8660254f,ship.y+20-y,10+y*.24f,26+y*.24f,
                .28f*side,Color.white,.52f*(1-y/107)*wash,height:1);
        }
        if(!submarine)return;
        // Follow the actual projected centre line, including the turn into the channel.
        float dx=Mathf.Sin(ship.angle),dy=.8660254f*Mathf.Cos(ship.angle);
        float yaw=-Mathf.Atan2(dx,dy);
        float surge=4*dive*(1-dive);
        for(int side=-1;side<=1;side+=2){
            float bx=ship.x+dx*28+side*9*Mathf.Cos(ship.angle);
            float by=ship.y+dy*28-side*7.8f*dx;
            Sprite(16+(side+1),bx,by,10+surge*11,31,yaw+.23f*side,Color.white,
                (.54f*wash+.86f*surge)*(.9f+.1f*Mathf.Sin(7*time)),height:2);
        }
        if(dive<=0)return;
        // Preserve the outline of the dive planes and the mast when the hull is below water.
        float depth=Mathf.Clamp01((dive-.32f)*2);
        Color shadow=new Color(.002f,.018f,.026f);
        Sprite(Disc,ship.x,ship.y,22,82,yaw,shadow,.52f*depth,height:2);
        Sprite(Disc,ship.x+dx*21,ship.y+dy*21,42,7,yaw,shadow,.65f*depth,height:2);
        Sprite(Disc,ship.x-dx*35,ship.y-dy*35,33,6,yaw,shadow,.6f*depth,height:2);
        float mx=ship.x+dx*4,my=ship.y+dy*4;
        Sprite(Disc,mx,my-3,4,9,0,Iron,depth,height:6);
        Sprite(Solid,mx,my-7,6,2,yaw,Color.white,depth,height:7);
        for(int i=0;i<15;i++){
            float a=(i*.373f+time*.89f)%1;
            float along=Mathf.Cos(i*7)*31-a*19;
            float x=ship.x+dx*along+Mathf.Sin(i*13.2f+a)*(8+a*6);
            float y=ship.y+dy*along;
            Sprite(Ring,x,y,3+5*a,2+4*a,0,Color.white,(.14f*dive+.72f*surge)*(1-a),height:3);
        }
        for(int i=0;i<3;i++){
            float a=(i/3f+time*.52f)%1,r=7+75*a;
            Sprite(Ring,mx,my-a*6,r,.78f*r,0,Color.white,.8f*Mathf.Clamp01(dive/.7f)*(1-a),height:3);
        }
    }

    void Countdown(float x,float y,float radius,float progress,Color accent)
    {
        int count=Mathf.CeilToInt(progress*32);
        for(int i=0;i<count;i++){
            float a=(i+.5f)*Tau/32-Tau*.25f;
            float px=x+Mathf.Cos(a)*radius,py=y+Mathf.Sin(a)*radius;
            Sprite(Solid,px,py,4,radius*.21f,a,Iron,.87f);
            Sprite(Solid,px,py,2,radius*.21f,a,accent);
        }
    }

    void FlameLane(Actor u,float time)
    {
        var j=u.jet;
        float dx=j.dx,dy=j.dy;
        if(!j.active){
            float alpha=.55f+.42f*j.heat;
            for(int side=-1;side<=1;side+=2){
                float vx=dx*j.reach+side*dy*(j.width-9);
                float vy=dy*j.reach-side*dx*(j.width-9);
                float angle=Mathf.Atan2(vy,vx);
                for(int i=0;i<12;i++){
                    float a=(i+.33f)/12;
                    Sprite(Solid,u.x+side*dy*9+a*vx,u.y-side*dx*9+a*vy,
                        j.reach*.055f,2.5f,angle,Hot,alpha);
                }
            }
            Sprite(Solid,u.x+dx*j.reach,u.y+dy*j.reach,j.width*2,2,Mathf.Atan2(-dx,dy),Hot,alpha);
            float d=72-j.heat*36;
            Sprite(Ring,u.x,u.y,d,d,0,Hot,alpha);
            Sprite(Glow,u.x+dx*24,u.y+dy*24,20+j.heat*38,20+j.heat*38,0,Fire,alpha,true);
            return;
        }
        int count=Mathf.Max(2,Mathf.CeilToInt(j.reach/11));
        for(int i=count;i>=0;i--){
            float a=(float)i/count,r=9+(j.width-9)*a;
            float curl=Mathf.Sin(time*24-a*14)*r*.21f;
            float x=u.x+dx*j.reach*a+dy*curl,y=u.y+dy*j.reach*a-dx*curl;
            Sprite((i+(int)(time*21))%4,x,y,r*2.46f,r*2.46f,0,Color.white,.82f-.24f*a);
            if(i%3==0)Sprite(Glow,x,y,r*1.26f,r*1.26f,0,Hot,.64f,true);
        }
        Sprite(Glow,u.x+dx*18,u.y+dy*18,34,34,0,Hot,.95f,true);
    }

    void FireControl(Actor u,Pilot p)
    {
        float charge=u.charge;
        if(u.kind=="infantry"){
            if(charge>0){
                float x=u.x+18*Mathf.Sin(u.aimAngle),y=u.y+15.588457f*Mathf.Cos(u.aimAngle)-9;
                Sprite(Glow,x,y,12+9*charge,12+9*charge,0,Fire,charge,true);
            }
            return;
        }
        if(u.model=="vacantMG")return;
        if(u.cargo)for(int i=0;i<2;i++)for(int side=-1;side<=1;side+=2){
            Sprite(Solid,u.x+side*4,u.y-41+8*i,11,6,side*.55f,Iron);
            Sprite(Solid,u.x+side*4,u.y-41+8*i,10,3,side*.55f,Blue);
        }
        if(u.model=="launcher"||u.model=="roofRocket"){
            if(charge>0||u.arming&&u.deploy>0)
                Countdown(u.x,u.y,33-charge*9,charge>0?charge:u.deploy,charge>.76f?Color.white:Hot);
            if(charge>0)Sprite(Glow,u.x,u.y,14+24*charge,14+24*charge,0,Fire,.88f,true);
            return;
        }
        if(u.span<=0){
            if(charge<=0)return;
            float d=52-34*charge;
            Sprite(Glow,u.x,u.y,30+34*charge,30+34*charge,0,Fire,charge,true);
            Sprite(Ring,u.x,u.y,d,d,0,Hot,charge);
            return;
        }
        bool pod=u.model=="rotor";
        if(!pod&&charge>0){
            Sprite(Glow,u.x,u.y+39,22+32*charge,22+32*charge,0,Fire,Mathf.Sqrt(charge),true);
            Countdown(u.x,u.y+39,22-10*charge,charge,charge>.76f?Color.white:Hot);
            for(int side=-1;side<=1;side+=2){
                float guide=u.x+side*(8+39*(1-charge));
                Sprite(Solid,guide,u.y+38.5f,10,4,-side*.862f,Iron,charge);
                Sprite(Solid,guide,u.y+38.5f,9,2,-side*.862f,Hot,charge);
            }
        }
        for(int side=-1;side<=1;side+=2){
            int health=side<0?u.port:u.starboard;
            if(health<=0)continue;
            float x=u.x+side*u.span,y=u.y+(pod?12:u.altitude>100||u.model=="mech"?6-u.angle*side*u.span:-19);
            bool aligned=p.y>y+24&&Mathf.Abs(Mathf.Abs(p.x-x)-17)<(pod?15.01f:37);
            Color c=aligned?Mint:Hot;
            if(pod){
                Sprite(Solid,x,y-26,24,5,0,Iron);
                for(int k=0;k<health;k++)Sprite(Solid,x-7+7*k,y-26,6,3,0,health==1&&!aligned?Fire:c);
                if(charge>0){
                    float angle=Mathf.Atan2(u.aimY-y,u.aimX-x),length=14+charge*40;
                    Sprite(Solid,x+Mathf.Cos(angle)*length*.5f,y+Mathf.Sin(angle)*length*.5f,length,2,angle,Hot,charge);
                    Sprite(Glow,x,y,14+20*charge,14+20*charge,0,Fire,charge,true);
                }
                continue;
            }
            bool pulse=u.model=="disc"&&side==u.pulseSide;
            if(pulse){
                float diameter=44-12*charge;
                Sprite(Ring,x,y-5,diameter,diameter,0,charge>.68f?Hot:Blue);
                Sprite(Disc,x,y-5,4+8*charge,4+8*charge,0,Color.white);
            }
            if(charge>0&&(pulse||u.missiles||u.model=="mech"))
                Sprite(Glow,x,u.y+39,18+28*charge,18+28*charge,0,u.missiles?Fire:Hot,.3f+.7f*charge,true);
            for(int dir=-1;dir<=1;dir+=2){
                float edge=x+dir*(aligned?20:24);
                Sprite(Solid,edge,y,4,16,0,Iron);
                Sprite(Solid,edge,y,2,16,0,c);
                Sprite(Solid,edge-dir*2.5f,y-8,6,2,0,c);
                if(aligned)Sprite(Solid,edge-dir*2.5f,y+8,6,2,0,c);
            }
            float fraction=health/(float)Mathf.Max(1,u.capacity);
            int before=points.Count;
            Sprite(Solid,x,y-21,39,7,0,Iron);
            Sprite(Solid,x-18+18*fraction,y-21,36*fraction,4,0,fraction<=.25f?Fire:c);
            for(int i=-1;i<=1;i++)Sprite(Solid,x+i*9,y-21,1,4,0,Iron,.8f);
            if(u.kind=="boss"&&points.Count==before+20&&y>=21&&y<821&&Mathf.Abs(x)<FlightSpace.Width*.5f)
                BatteryMarks++;
        }
    }

    void BatterySmoke(Actor boss,float time)
    {
        if(boss.model=="mech"){
            for(int side=-1;side<=1;side+=2){
                // FlightFleet lifts the left foot on the positive half of this stride.
                float a=2*((time*4.5f/Tau+(side<0?0:.5f))%1)-1;
                if(a>=0){
                    float foot=52+13*Mathf.Cos(time*.78f)*Mathf.Cos(time*4.5f);
                    Sprite(32,boss.x+side*(foot+22*a),boss.y+33+8*a,44+a*38,18+30*a,0,Color.white,.46f*(1-a));
                }
            }
            if(boss.phase==3)Sprite(Glow,boss.x,boss.y-28,67+16*Mathf.Cos(time*13),58,0,Hot,.74f,true);
        }
        if(boss.left&&boss.right){
            if(boss.phase>=2)FireColumn(boss.x-111,boss.y+13,.83f,time,Mathf.Clamp01((.5f-(float)boss.hp/Mathf.Max(1,boss.maxHp))*6));
            if(boss.phase>=3)FireColumn(boss.x+52,boss.y+19,.64f,time+.35f,.93f);
            return;
        }
        float span=boss.span;
        for(int side=-1;side<=1;side+=2){
            if(side<0?boss.left:boss.right)continue;
            float x=boss.x+side*span;
            float y=boss.y+(boss.altitude>100||boss.model=="mech"?6-boss.angle*side*span:-19);
            Sprite(30,x,y,60,60,0,Color.white,.78f);
            FireColumn(x,y,.68f,time+(side<0?0:.28f),.93f);
        }
    }

    void FlightMark(Actor unit,float time)
    {
        float x=unit.x,y=unit.y;
        if(unit.kind=="tank"&&unit.driveSpeed>0){
            float dir=Mathf.Sign(unit.angle),load=Mathf.Clamp01(unit.driveSpeed/26);
            for(int side=-1;side<=1;side+=2){
                float width=unit.driveSpeed*.21f;
                Sprite(Solid,x-dir*(24+.5f*width),y+side*18,width,5,0,Iron,.36f,height:29);
                for(int i=0;i<3;i++){
                    float age=(time*2.8f+i/3f+side*.1f+1)%1;
                    Sprite(32+i,x-dir*(24+age*18),y+side*18-age*9,10+age*22,10+age*22,age,
                        new Color(.72f,.61f,.45f),.42f*load*(1-age),height:31);
                }
            }
        }else if(unit.kind=="escort"){
            float hp=Mathf.Clamp01((float)unit.hp/Mathf.Max(1,unit.maxHp));
            Color c=unit.hp==1?Hot:Mint;
            Sprite(Solid,x,y+32,42,6,0,Iron);
            Sprite(Solid,x-20+20*hp,y+32,40*hp,3,0,c);
            for(int side=-1;side<=1;side+=2){
                Sprite(Solid,x+side*4,y-35,12,5,.64f*side,Iron);
                Sprite(Solid,x+side*4,y-35,11,2,.64f*side,c);
            }
        }else if(unit.model=="rotor"){
            for(int side=-1;side<=1;side+=2){
                if(side<0?unit.left:unit.right)continue;
                for(int i=0;i<3;i++){
                    float t=(time*1.4f+i/3f+(side<0?0:.18f))%1;
                    Sprite(36+i,x+side*34-13*t,y+5-37*t,16+18*t,17+19*t,.38f*t,Color.white,.84f*(1-t));
                }
            }
        }else if(!unit.broken&&(unit.model=="leader"||unit.model=="raider")){
            float dx=Mathf.Sin(unit.angle),dy=Mathf.Cos(unit.angle);
            if(unit.model=="raider"){
                Sprite(Glow,x-33*dx,y-33*dy,16,16,0,Hot,.85f,true);
                return;
            }
            for(int side=-1;side<=1;side+=2){
                Sprite(Solid,x-33*dx+side*4,y-33*dy-2,12,5,-side*.52f,Iron);
                Sprite(Solid,x-33*dx+side*4,y-33*dy-2,10,2,-side*.52f,Hot);
            }
        }
    }

    // Rewind from the current tangent, not the initial firing direction.
    // Positive turns are clockwise from the vertical in combat coordinates.
    static void Rewind(Shot s,float straight,float bend,out Vector2 endpoint,out Vector2 velocity)
    {
        endpoint=new Vector2(s.x-s.vx*straight,s.y-s.vy*straight);
        velocity=new Vector2(s.vx,s.vy);
        if(bend<=0)return;
        float a=s.turn*bend,sn=Mathf.Sin(a),cs=Mathf.Cos(a);
        velocity=new Vector2(s.vx*cs-s.vy*sn,s.vy*cs+s.vx*sn);
        endpoint.x+=(s.vy-velocity.y)/s.turn;
        endpoint.y+=(velocity.x-s.vx)/s.turn;
    }

    // Share the end edges between segments. The centre row of the glow tile
    // supplies the transverse falloff, vertex alpha fades along the flight path.
    void Trail(Shot s,float crowd)
    {
        float exposure,width,haze;
        Color tint;
        string kind=s.pattern=="follow"?s.weapon:s.pattern??s.weapon;
        switch(kind){
            case "pod":
                // The puffs stay at their release positions as the shell flies on.
                float speedPod=Mathf.Sqrt(s.vx*s.vx+s.vy*s.vy);
                if(speedPod<=0)return;
                float travel=s.age*speedPod;
                int last=(int)(travel/13);
                for(int i=0;i<(crowd>.6f?3:4)&&last>i;i++){
                    int step=last-i;
                    float d=travel-step*13,f=d/52;
                    float side=((step&1)==0?1:-1)*(1+5*f);
                    float x=s.x-(s.vx*d+s.vy*side)/speedPod;
                    float y=s.y-(s.vy*d-s.vx*side)/speedPod;
                    float size=10+16*f;
                    Sprite(36+(step&3),x,y,size,size,step,Color.white,.47f*(1-f));
                    Sprite(Disc,x,y,4-2*f,2,step,Hot,.88f*(1-f),true);
                }
                return;
            case "tracer": exposure=.4f;width=6;haze=0;tint=Rose;break;
            case "burst": exposure=.265f;width=5;haze=0;tint=Rose;break;
            case "arc": exposure=.53f;width=12;haze=.68f;tint=Fire;break;
            case "shell": exposure=.57f;width=14;haze=.75f;tint=Fire;break;
            case "sweep": exposure=.31f;width=7;haze=.27f;tint=Fire;break;
            case "missile": exposure=.63f;width=19;haze=1;tint=Hot;break;
            case "lock": exposure=.5f;width=17;haze=.97f;tint=Fire;break;
            default: exposure=.38f;width=10;haze=.32f;tint=new Color(2,.52f,.04f);break;
        }
        float speed=Mathf.Sqrt(s.vx*s.vx+s.vy*s.vy);
        if(speed<=0)return;
        float maxLength=kind=="missile"?194:kind=="lock"?179:137;
        float duration=Mathf.Min(s.age,Mathf.Min(exposure*(1-.22f*crowd),maxLength/speed));
        if(speed*duration<7)return;
        width*=1-.1f*crowd;
        float straight=s.turn==0?duration:Mathf.Clamp(s.age-s.turnTime,0,duration);
        float bend=duration-straight;
        int steps=bend>0?Mathf.Max(2,Mathf.CeilToInt(Mathf.Abs(bend*s.turn)/.08f)):0;
        Vector3 start=FlightSpace.At(s.x,s.y,300);
        Vector3 edge=new Vector3(s.vy,.5f*s.vx,.8660254f*s.vx)*(width/speed);
        tint.a=.72f;
        Vector3 lo=new Vector3(5f/512,.55f,0),hi=new Vector3(123f/512,.55f,0);
        for(int i=straight>0?0:1;i<=steps;i++){
            if(points.Count>=4*Max)return;
            float dt=i==0?0:bend*i/steps;
            Rewind(s,straight,dt,out var end,out var velocity);
            float fraction=(straight+dt)/duration;
            Vector3 finish=FlightSpace.At(end.x,end.y,300);
            Vector3 side=new Vector3(velocity.y,.5f*velocity.x,.8660254f*velocity.x)*(width/speed);
            points.Add(new Vertex(start-edge,tint,lo));
            points.Add(new Vertex(start+edge,tint,hi));
            tint.a=.72f*(1-fraction);
            points.Add(new Vertex(finish+side,tint,hi));
            points.Add(new Vertex(finish-side,tint,lo));
            start=finish;edge=side;
        }
        if(haze<=0)return;
        int puffs=kind=="missile"?7:kind=="lock"?4:2;
        for(int i=0;i<puffs;i++){
            float f=(i+.5f)/puffs,dt=duration*f;
            Rewind(s,Mathf.Min(dt,straight),Mathf.Max(0,dt-straight),out var pos,out _);
            float r=width*(.92f+1.4f*f);
            Sprite(4+((i+(int)(s.age*27))&3),pos.x,pos.y,r,r,i,Color.white,haze*.51f*(1-f));
        }
    }

    void Projectile(Shot s)
    {
        float angle=Mathf.Atan2(s.vy,s.vx);
        float dx=Mathf.Cos(angle),dy=Mathf.Sin(angle),x=s.x,y=s.y;
        bool missile=s.pattern=="missile" || s.weapon=="r";
        bool shell=s.weapon=="shell", flak=s.weapon=="flak";
        float r=s.enemy?(shell?7:flak?6:4.8f):s.weapon=="heavy" || s.weapon=="c"?4:2.6f;
        float length=s.enemy?(shell?29:flak?20:34):31;
        Color color=s.enemy?(missile || s.pattern=="lock"?new Color(2,.025f,.23f):flak?new Color(2,.33f,.035f):Fire):Hot;
        if(!s.enemy&&!missile){
            Color tracer=s.weapon=="tail"?Violet:s.weapon=="wing"||s.weapon=="w"?Mint:
                s.weapon=="heavy"||s.weapon=="c"?Blue:Hot;
            float len=s.weapon=="c"?41:s.weapon=="heavy"?21:25;
            Sprite(Disc,x-dx*len*.5f,y-dy*len*.5f,len+4,r*2,angle,Iron,.51f);
            Sprite(Disc,x-dx*len*.5f,y-dy*len*.5f,len,r,angle,tracer);
            Sprite(Disc,x-dx*4,y-dy*4,12,r*.68f,angle,Color.white,.93f,true);
            Sprite(Glow,x,y,21,13,angle,tracer,.6f,true);
            return;
        }
        if(s.pattern=="pod"){
            Sprite(Glow,x-7*dx,y-7*dy,38,24,angle,Fire,.85f,true);
            Sprite(Disc,x,y,22,13,angle,Iron);
            Sprite(Disc,x,y,19,9,angle,Steel);
            Sprite(Disc,x+4*dx,y+4*dy,13,10,angle,Fire);
            Sprite(Disc,x+6*dx+dy,y+6*dy-dx,7,5,angle,Hot,.96f,true);
            Sprite(Glow,x+5*dx,y+5*dy,27,21,angle,Fire,.72f,true);
            return;
        }
        if(s.pattern=="fuse"){
            Sprite(Disc,x,y,24,9,angle,Iron);
            Sprite(Disc,x,y,20,6,angle,Steel);
            Sprite(Disc,x+dx*6,y+dy*6,8,6,angle,Hot);
            Sprite(Glow,x-12*dx,y-12*dy,38,16,angle,Fire,.92f,true);
            return;
        }
        if(s.pattern=="arc"||s.pattern=="follow")color=Rose;
        if(s.pattern=="sweep")color=new Color(1.9f,.55f,.09f);
        if(missile)
        {
            if(!s.enemy)for(int i=1;i<=8;i++)
            {
                float d=16+i*10;
                Sprite(4+i%4,x-dx*d,y-dy*d,12+i*4,12+i*4,i,Color.white,.45f-i*.047f);
            }
            Sprite(Disc,x,y,31,10,angle,Iron);
            Sprite(Disc,x,y,27,6,angle,Steel);
            Sprite(Disc,x+dx*9,y+dy*9,11,6,angle,Fire);
            Sprite(Glow,x-dx*15,y-dy*15,54,20,angle,Hot,1,true);
            Sprite(Glow,x,y,63,49,angle,color,.64f,true);
            return;
        }
        if(s.enemy)
        {
            Sprite(Disc,x,y,2.9f*r,2.5f*r,angle,Iron,.99f);
            Sprite(Disc,x,y,r*2.36f,r*2,angle,color);
            if(flak) Sprite(Ring,x,y,3.2f*r,3.2f*r,0,Hot,.8f);
        }
        Sprite(Glow,x-dx*length*.4f,y-dy*length*.4f,length*1.85f,r*3,angle,color,.9f,true);
        Sprite(Disc,x-dx*r*.63f,y-dy*r*.63f,r*3.2f,r,angle,s.enemy?Hot:Color.white,.97f,true);
        Sprite(Glow,x,y,r*5,r*5,angle,color,.8f,true);
    }

    void Pickup(Shot s,float time)
    {
        bool repair=s.kind=="repair",power=s.kind=="power";
        Color c=repair?new Color(.08f,1,.45f):power?Blue:Hot;
        float x=s.x,y=s.y;
        // Rotate the entire rig around the pickup centre. Each pair of risers
        // converges on one of the two webbing straps across the ammunition box.
        float phase=time*2.24f+x*.013f;
        float bank=.126f*Mathf.Sin(phase)+.023f*Mathf.Sin(phase*2.36f);
        float sin=Mathf.Sin(bank),cos=Mathf.Cos(bank);
        float drop=62+1.25f*Mathf.Cos(phase*2);
        Sprite(Glow,x,y,86,86,0,c,.47f+.1f*Mathf.Sin(time*7),true);
        for(int side=-1;side<=1;side+=2){
            float anchor=x+side*15;
            for(int j=0;j<4;j++){
                float u=side*(j==0?6.4f:j==1?18.3f:j==2?27.4f:32.6f);
                float v=drop-(j==0?21:j==1?19:j==2?16:12);
                float dx=x+cos*u+sin*v-anchor,dy=sin*u-cos*v+16;
                float length=Mathf.Sqrt(dx*dx+dy*dy),angle=Mathf.Atan2(dy,dx);
                Sprite(Solid,anchor+.5f*dx,y-16+.5f*dy,length,2,angle,Iron,.72f);
                Sprite(Solid,anchor+.5f*dx,y-16+.5f*dy,length,1,angle,new Color(.88f,.8f,.61f));
            }
        }
        Sprite(repair?40:power?41:42,x+sin*drop,y-cos*drop,76,49,bank,Color.white);
        Sprite(Solid,x+2,y+3,41,40,0,Iron,.73f);
        Sprite(43,x,y,42,39,0,Color.white);
        for(int side=-1;side<=1;side+=2)Sprite(Solid,x+side*15,y,1.5f,32,0,c,.67f);
        if(power) {
            for(int j=0;j<2;j++)for(int side=-1;side<=1;side+=2)
                Sprite(Solid,x+side*4,y-5+8*j,11,3,side*.55f,c);
        } else if(repair) {
            Sprite(Solid,x,y,6,17,0,c);
            Sprite(Solid,x,y,17,6,0,c);
        } else {
            Sprite(Disc,x-2,y+2,15,15,0,c);
            Sprite(Solid,x+5,y-5,8,5,-Tau/8,c);
            Sprite(Solid,x+7,y-7,10,3,Tau/8,c);
            Sprite(Disc,x-5,y,5,2,-Tau/8,Color.white);
        }
    }

    void Warning(WarningMark m,float time)
    {
        float x=m.x,y=m.y,r=m.rx,p=m.progress,a=m.opacity;
        Color signal=p>.76f?Hot:new Color(1.7f,.29f,.08f);
        switch(m.kind)
        {
            case "fuse":
                Sprite(Ring,x,y,2.24f*r,2.24f*r,0,Iron,.86f);
                Sprite(Ring,x,y,2.20f*r,2.20f*r,0,signal,.79f);
                for(int i=0;i<12;i++){
                    float turn=i*Tau/12-Tau/4;
                    float lengthLeft=i<12*p?7:2.5f;
                    Sprite(Solid,x+r*Mathf.Cos(turn),y+r*Mathf.Sin(turn),lengthLeft,3,turn,signal,.94f);
                }
                return;
            case "ray":
                float length=Mathf.Sqrt(r*r+m.ry*m.ry);
                if(length<1) return;
                float angle=Mathf.Atan2(m.ry,r);
                for(float d=(time*90)%19;d<length;d+=19)
                {
                    float px=x+r*d/length,py=y+m.ry*d/length;
                    Sprite(Solid,px,py,12,4,angle,Iron,.8f);
                    Sprite(Solid,px,py,11,2,angle,signal);
                }
                return;
            case "lock":
                Sprite(Ring,x,y,r*2.24f,r*2.24f,0,signal);
                for(int i=0;i<4;i++)
                {
                    float turn=i*Tau/4,px=x+r*Mathf.Cos(turn),py=y+r*Mathf.Sin(turn);
                    Sprite(Solid,px,py,14,5,turn,Iron,.85f);
                    Sprite(Solid,px,py,12,2.5f,turn,signal);
                }
                return;
            case "sweep": case "line":
                bool sweep=m.kind=="sweep";
                Sprite(Solid,x,y,2*r,2*m.ry,0,Fire,.16f*a);
                if(!sweep && p>=1) Sprite(Glow,x,y,3*r,2300,0,Hot,a,true);
                for(int i=-1;i<=1;i+=2)
                {
                    float bx=sweep?x:x+i*r,by=sweep?y+i*m.ry:y;
                    Sprite(Solid,bx,by,sweep?2*r:5,sweep?5:2*m.ry,0,Iron,.44f*a);
                    float half=sweep?r:m.ry;
                    for(float d=-half+(time*54)%26;d<half;d+=26)
                        Sprite(Solid,sweep?bx+d:bx,sweep?by:by+d,16,2.4f,sweep?0:Tau/4,signal,a);
                }
                return;
            case "arrow":
                float width=8+13*p;
                for(int i=-1;i<=1;i++)
                {
                    Sprite(Solid,x+r*width/2,y+i*19,width+3,11,0,Iron,a);
                    Sprite(Solid,x+r*width/2,y+i*19,width,8,0,signal,a);
                    float cx=x+r*(57+i*20+p*44);
                    for(int j=-1;j<=1;j+=2)
                    {
                        float slope=-r*j*.88f;
                        Sprite(Solid,cx,y+j*6,19,6,slope,Iron,a);
                        Sprite(Solid,cx,y+j*6,17,3,slope,signal,a);
                    }
                }
                return;
            case "cache": case "source": case "fuel": case "radio":
                for(int i=0;i<4;i++)
                {
                    float turn=i*Tau/4+time*.7f;
                    float px=x+r*Mathf.Cos(turn),py=y+r*Mathf.Sin(turn);
                    Sprite(Solid,px,py,6,r*.58f,turn,Iron,.9f);
                    Sprite(Solid,px,py,3,r*.54f,turn,m.kind=="cache"?new Color(.19f,1,.56f):Hot);
                }
                Sprite(Solid,x,y+r+7,54,7,0,Iron);
                Sprite(Solid,x-26*p,y+r+7,52*(1-p),4,0,Hot);
                if(m.kind=="fuel" || m.kind=="radio")
                {
                    // Drum or antenna above the two diversion objectives.
                    float top=y-r-16;
                    Sprite(Disc,x,top,30,30,0,Iron);
                    if(m.kind=="fuel")
                    {
                        Sprite(Solid,x,top,11,16,0,Hot);
                        for(int i=-1;i<=1;i+=2) Sprite(Solid,x,top+i*4,11,2,0,Iron);
                    }
                    else
                    {
                        Sprite(Solid,x,top,2,16,0,Hot);
                        for(int i=-1;i<=1;i+=2) Sprite(Solid,x+i*4,top-3,2,11,i*.86f,Hot);
                    }
                }
                return;
            case "storm": case "zone":
                bool storm=m.kind=="storm";
                if(storm && p>=1)
                {
                    float prev=x;
                    for(int i=1;i<=17;i++)
                    {
                        float px=x+i*4+Mathf.Sin(i*47+x)*22,dx=px-prev;
                        float turn=Mathf.Atan2(-48,dx),span=Mathf.Sqrt(dx*dx+48*48)+2;
                        float cx=(prev+px)/2,cy=y-(i-.5f)*48;
                        Sprite(Solid,cx,cy,span,11,turn,Blue,.57f*a,true);
                        Sprite(Solid,cx,cy,span,3,turn,Color.white,a);
                        prev=px;
                    }
                }
                Sprite(Disc,x,y,2*r,2*m.ry,0,storm?Blue:Fire,.21f*a);
                Sprite(Ring,x,y,2.24f*r,2.24f*m.ry,0,storm?Blue:Fire,a);
                for(int i=0;i<36*p;i++)
                {
                    float turn=Tau*((i+.5f)/36-.25f);
                    Sprite(Solid,x+(r+4)*Mathf.Cos(turn),y+(m.ry+4)*Mathf.Sin(turn),
                        3,(r+4)*.17f,turn,Hot,a);
                }
                return;
        }
    }

    static readonly Vector3[] tips={
        new Vector3(46,2.9f,-1.95f),new Vector3(38,3.1f,-2.1f),new Vector3(45,7.4f,-1),
        new Vector3(46,2.7f,-3),new Vector3(49,3,-2),new Vector3(48,2.6f,-4)
    };
    struct Trace {
        public Vector2 left,right,engine;
        public float time,strength;
        public bool damage;
    }
    readonly Trace[] paths=new Trace[48];
    Trace current;
    int head,used;
    static Vector2 Project(Vector3 p)=>new Vector2(p.x,400-.8660254f*p.z-.5f*p.y);
    // A short-lived pair of soft puffs stays where the turning wings passed.
    // No connection to a recycled airframe or to the next formation.
    struct WingMist {
        public Vector2 left,right;
        public float time,angle,opacity;
    }
    readonly WingMist[] mist=new WingMist[72];
    int mistHead,mistCount;
    public void EnemyWingTips(Transform plane,Actor unit,float steering,float time){
        float step=time-lastTime;
        if(step<=0||step>.05f||unit.broken||unit.hp<=0||unit.fall>0)return;
        float load=Mathf.InverseLerp(.29f,.77f,Mathf.Abs(steering));
        if(load<=0)return;
        float span=unit.model=="leader"?45:35;
        ref var puff=ref mist[mistHead];
        puff.left=Project(plane.TransformPoint(new Vector3(-span,2,12)));
        puff.right=Project(plane.TransformPoint(new Vector3(span,2,12)));
        puff.time=clock;
        puff.angle=-unit.angle;
        puff.opacity=.19f*load*Mathf.Min(1.6f,step*60);
        mistHead=(mistHead+1)%mist.Length;
        mistCount=Mathf.Min(mistCount+1,mist.Length);
    }
    void DrawWingMist(){
        for(int i=0;i<mistCount;i++){
            ref var puff=ref mist[(mistHead+mist.Length-1-i)%mist.Length];
            float age=clock-puff.time;
            if(age>=.22f){mistCount=i;break;}
            float t=age/.22f,fade=1-t;
            float x=wind*age*.52f,y=age*43;
            for(int side=-1;side<=1;side+=2){
                Vector2 p=side<0?puff.left:puff.right;
                Sprite(Glow,p.x+x+side*t*t*3,p.y+y,9+12*t,22+6*t,puff.angle,
                    new Color(.81f,.9f,1),puff.opacity*fade*fade,height:106);
            }
        }
    }
    public void WingTips(Transform plane,int index){
        Vector3 tip=tips[index];
        current.right=Project(plane.TransformPoint(tip));
        tip.x=-tip.x;
        current.left=Project(plane.TransformPoint(tip));
        current.engine=Project(plane.TransformPoint(new Vector3(index>=4?-17:-5,2,-7)));
    }
    void Vortex(Vector2 a,Vector2 b,float age,float opacity){
        Vector2 d=b-a;
        float len=d.magnitude;
        if(len<.01f||len>84)return;
        Vector2 p=(a+b)*.5f;
        float angle=Mathf.Atan2(d.y,d.x);
        Sprite(Solid,p.x,p.y,len+.35f,1+age*6,angle,new Color(.83f,.93f,1),opacity);
        Sprite(Disc,p.x,p.y,len*1.5f,3+age*19,angle,new Color(.86f,.92f,1),opacity*.31f);
    }
    void Condensation(FlightFrame f){
        var p=f.player;
        if(p.hp<=0)return;
        bool changed=used==0||paths[head].time!=f.time;
        if(changed){
            current.time=f.time;
            current.strength=Mathf.InverseLerp(.09f,.64f,Mathf.Abs(p.renderBank));
            current.damage=p.hp<=.35f*p.maxHp;
            head=(head+1)%paths.Length;
            paths[head]=current;
            used=Mathf.Min(used+1,paths.Length);
        }
        Trace recent=paths[head];
        for(int i=1;i<used;i++){
            Trace old=paths[(head-i+paths.Length)%paths.Length];
            float age=f.time-old.time;
            if(age>.48f)break;
            Vector2 drift=Vector2.up*(age*462);
            old.left+=drift;old.right+=drift;
            float fade=1-age/.32f;
            if(fade>0&&old.strength>.01f){
                float alpha=.42f*old.strength*fade*fade;
                Vortex(old.left,recent.left,age,alpha);
                Vortex(old.right,recent.right,age,alpha);
            }
            if(old.damage&&(i&1)==1){
                var q=old.engine+drift*.72f;
                Sprite(8+(i/2)%4,q.x+wind*age*.31f,q.y,12+age*79,17+age*86,age*2,Color.white,.58f-age*1.18f);
                if(age<.11f)Sprite(((int)(f.time*17)+i)&3,q.x,q.y,13,17+age*34,age,Color.white,.76f-6*age);
            }
            recent=old;
        }
    }

    void SupportFire(FlightFrame f)
    {
        var p=f.player;
        var s=f.support;
        float x=p.x,y=p.y-30;
        float pulse=Mathf.Clamp01(1-(s.interval-s.cooldown)/.07f);
        switch(s.weapon){
            case "flame":
                for(int i=0;i<18;i++){
                    float t=(f.time*2.75f+i/18f)%1;
                    float r=7+32*t;
                    float px=x+t*(21*Mathf.Sin(i*2.4f)+6*Mathf.Cos(32*f.time+i));
                    float py=y-t*s.range;
                    Sprite(i&3,px,py,r*2,r*3.2f,.25f*Mathf.Sin(i+t),Color.white,.72f*(1-t*t*t));
                    Sprite(Glow,px,py,r*1.06f,r*2.8f,0,Hot,1-t,true);
                }
                Sprite(Glow,x,y-10,22,52,0,Hot,1,true);
                break;
            case "laser":
                if(s.cooldown<.3f){
                    float k=1-s.cooldown/.3f;
                    Sprite(Glow,x,y,12+32*k,12+32*k,0,Blue,.93f,true);
                    Sprite(Ring,x,y,49-36*k,49-36*k,0,Mint,.9f);
                }
                break;
            case "wing":
                if(pulse>0&&f.units!=null)foreach(var a in f.units)if(a.kind=="wingman")
                    Sprite(Glow,a.x,a.y-17,20,32,0,Blue,pulse,true);
                break;
            case "tail":
                Sprite(Disc,x,p.y+23,11,11,0,Iron);
                Sprite(Disc,x,p.y+23,5,5,0,Violet);
                Sprite(Glow,x,p.y+26,18,24,0,Hot,pulse,true);
                break;
        }
    }

    void Shield(Actor u,bool ready)
    {
        float x=u.x,y=u.y-43;
        Color c=ready?Mint:Hot;
        Sprite(Ring,u.x,u.y,67,60,0,c,.55f,true);
        Sprite(Solid,x,y-2,20,14,0,Iron);
        Sprite(Solid,x,y+4,12,12,Tau/8,Iron);
        Sprite(Solid,x,y-9,21,2,0,c);
        for(int side=-1;side<=1;side+=2){
            Sprite(Solid,x+side*9.5f,y-3,2,13,.08f*side,c);
            Sprite(Solid,x+side*4.5f,y+7,14,2,-.72f*side,c);
        }
        if(ready){
            Sprite(Solid,x-3,y+1,7,2.6f,.74f,c);
            Sprite(Solid,x+2,y-1,11,2.6f,-.88f,c);
        }else{
            Sprite(Solid,x,y-3,2.4f,6,0,c);
            Sprite(Disc,x,y+3,3.5f,3.5f,0,c);
        }
    }

    // Contact with the same stationary 14-unit core as the browser HUD. Solve the
    // remaining circular segment first, then continue along its final tangent.
    static double Contact(Shot s,double dx,double dy,double speed2)
    {
        double vx=s.vx,vy=s.vy,elapsed=0;
        if(s.turn!=0&&s.age<s.turnTime){
            double speed=System.Math.Sqrt(speed2),rate=System.Math.Abs(s.turn);
            double radius=speed/rate,cross=(dx*vy-dy*vx)*System.Math.Sign(s.turn)/speed;
            double gap=dx*dx+dy*dy-196,b=-2*(dx*vx+dy*vy)/rate;
            double disc=b*b-gap*(gap+4*radius*(radius+cross));
            elapsed=s.turnTime-s.age;
            if(b>0&&disc>=0){
                double t=2*System.Math.Atan(gap/(b+System.Math.Sqrt(disc)))/rate;
                if(t<=elapsed)return t;
            }
            if(elapsed>=.42)return double.PositiveInfinity;
            double turn=s.turn*elapsed,sn=System.Math.Sin(turn),cs=System.Math.Cos(turn);
            vx=s.vx*cs+s.vy*sn;
            vy=s.vy*cs-s.vx*sn;
            dx+=(s.vy-vy)/s.turn;
            dy+=(vx-s.vx)/s.turn;
        }
        double closing=-dx*vx-dy*vy;
        if(closing<=0)return double.PositiveInfinity;
        double delta=closing*closing-speed2*(dx*dx+dy*dy-196);
        return delta<0?double.PositiveInfinity:elapsed+(closing-System.Math.Sqrt(delta))/speed2;
    }

    void Core(FlightFrame f)
    {
        var p=f.player;
        float x=p.x,y=p.y,nearest=260*260,bearing=0;
        double deadline=.42;
        if(f.shots!=null)foreach(var s in f.shots){
            if(!s.enemy)continue;
            float dx=s.x-x,dy=s.y-y,gap=dx*dx+dy*dy;
            nearest=Mathf.Min(nearest,gap);
            float speed2=s.vx*s.vx+s.vy*s.vy;
            double reach=14+deadline*System.Math.Sqrt(speed2);
            if(gap<=196||gap>reach*reach||speed2==0)continue;
            double time=Contact(s,dx,dy,speed2);
            if(time<p.invuln||time>=deadline)continue;
            bearing=Mathf.Atan2(dy,dx);
            deadline=time;
        }
        if(deadline<.42){
            float r=23+(float)deadline*30;
            for(int i=-4;i<=4;i++){
                float a=bearing+i*.1f;
                float tx=x+r*Mathf.Cos(a),ty=y+r*Mathf.Sin(a);
                Sprite(Solid,tx,ty,5,.11f*r, a,Iron);
                Sprite(Solid,tx,ty,2.7f,.11f*r,a,deadline<.19?Fire:Hot);
            }
        }
        if(p.invuln>0){
            Sprite(Ring,x,y,41,41,0,Iron);
            float fraction=Mathf.Clamp01(p.invuln/Mathf.Max(.01f,f.recovery));
            for(int i=0;i<40*fraction;i++){
                float a=i*(Tau/40)-Tau/4;
                Sprite(Solid,x+18*Mathf.Cos(a),y+18*Mathf.Sin(a),2.6f,3.1f,a,wound>0?Fire:Mint);
            }
        }
        float alpha=p.invuln>0?1:.44f+.56f*Mathf.Clamp01((260-Mathf.Sqrt(nearest))/140);
        Sprite(Disc,x,y,18,18,0,Iron,alpha);
        Sprite(Disc,x,y,15,15,0,wound>0?Fire:Mint,alpha);
        Sprite(Disc,x,y,10,10,0,Iron,alpha);
        Sprite(Disc,x,y,5,5,0,Color.white,alpha);
    }

    void BombSight(float x,float y,Color color,bool empty,bool falling)
    {
        float radius=falling?14:11,alpha=empty?.74f:.97f;
        for(int pass=0;pass<2;pass++){
            bool dark=pass==0;
            Color ink=dark?Iron:color;
            float stroke=dark?4.5f:2;
            if(dark)Sprite(Ring,x,y,radius*2-2,radius*2-2,0,Iron,alpha);
            float d=radius*2+(dark?3:0);
            Sprite(Ring,x,y,d,d,0,ink,alpha);
            for(int side=-1;side<=1;side+=2){
                Sprite(Solid,x+side*(radius+1),y,10,stroke,0,ink,alpha);
                Sprite(Solid,x,y+side*(radius+.5f),stroke,9,0,ink,alpha);
            }
            if(empty)Sprite(Solid,x,y,25,stroke,-Tau/8,ink,alpha);
            else Sprite(Disc,x,y,dark?7:4,dark?7:4,0,ink,alpha);
        }
    }

    public void Draw(FlightFrame f,float dt)
    {
        BatteryMarks=0;
        if(f==null) return;
        float scroll=lastTime<0?0:f.distance-lastDistance;
        lastDistance=f.distance;
        if(f.time!=lastTime && f.events!=null) foreach(var e in f.events) Event(e);
        lastTime=f.time;
        points.Clear();
        for(int i=0;i<Rewards.Length;i++)if(Rewards[i].Text!=null){
            Rewards[i].Age+=dt;
            if(Rewards[i].Age>=.84f)Rewards[i].Text=null;
        }
        clock+=dt;
        gust=Mathf.Sin(clock*.89f)+.54f*Mathf.Sin(clock*1.71f);
        wind=-28+12*gust;
        GroundTravel(f);
        GroundEffects(dt);
        DrawWingMist();
        // Rebuild a compact set of depth bins in a single traversal of the particle pool.
        for(int type=0;type<=Strike;type++)firstByType[type]=-1;
        for(int i=particles.Length-1;i>=0;i--){
            ref var particle=ref particles[i];
            if(particle.Age>=particle.Life)continue;
            following[i]=firstByType[particle.Type];
            firstByType[particle.Type]=i;
        }
        for(int type=0;type<=Strike;type++)
            for(int i=firstByType[type];i>=0;i=following[i])Plume(ref particles[i],dt,scroll);
        if(f.warnings!=null) foreach(var mark in f.warnings) Warning(mark,f.time);
        var p=f.player;
        wound=Mathf.Max(0,wound-dt);
        bool ready=p.bombs>0&&(f.bombs==null||f.bombs.Length==0);
        bool targeted=false,armored=false;
        Condensation(f);
        if(f.units!=null) foreach(var u in f.units)
        {
            if(u.kind=="boat"&&u.model!="buoy")Wake(u,f.time);
            else if(u.kind=="boss")BatterySmoke(u,f.time);
            else if(u.fall<=0)FlightMark(u,f.time);
            if(u.fall>0){
                for(int i=10;i>=0;i--){
                    float age=i*.045f;
                    if(age>u.fall)continue;
                    float x=u.x-age*(u.drift+u.spin*48*(u.fall-age*.5f));
                    float y=u.y-age*(124+190*(u.fall-age*.5f));
                    float r=(u.kind=="bomber"?29:18)+i*4;
                    x+=wind*age*.42f;
                    Sprite(8+i%4,x,y,r,r,u.spin*age*3,new Color(.58f,.54f,.5f),.85f-.077f*i);
                    if(i<3)Sprite((i+(int)(f.time*20))%4,x,y,r*.9f,r*.9f,u.spin*u.fall,Color.white,1-i*.26f);
                }
            }
            if(ready&&u.@lock){targeted=true;armored|=u.armored;}
            if(u.grounded&&u.fall<=0&&u.kind!="infantry"){
                float radius=u.kind=="tank"?32:42;
                for(int side=-1;side<=1;side+=2){
                    float edge=u.x+side*radius;
                    Sprite(Solid,edge,u.y-4,2,16,0,Fire);
                    Sprite(Solid,edge-3.5f*side,u.y-12,7,2,0,Hot);
                }
            }
            if(u.armored)Shield(u,ready&&u.@lock);
            if(u.fall<=0&&!u.roofBroken)FireControl(u,p);
            if(u.jet.reach>0)FlameLane(u,f.time);
        }
        if(f.status=="playing")SupportFire(f);
        if(f.status=="playing"&&p.hp>0&&(f.bombs==null||f.bombs.Length==0))
        {
            Color c=!ready?new Color(.57f,.61f,.66f):armored?Mint:targeted?Hot:new Color(1,.92f,.67f);
            BombSight(p.x,Mathf.Max(32,p.y-300),c,!ready,false);
        }
        if(f.bombs!=null) foreach(var b in f.bombs) {
            float y=b.y+b.vy*b.life, r=29+142*b.life;
            int steps=Mathf.Max(8,Mathf.RoundToInt(Tau*r/22));
            for(int i=0;i<steps;i++){
                float a=i*Tau/steps;
                Sprite(Solid,b.x+r*Mathf.Cos(a),y+r*Mathf.Sin(a),2.4f,16,a,Hot,.94f);
            }
            BombSight(b.x,y,Hot,false,true);
            Sprite(Disc,b.x,b.y+20,8,42,0,Hot,.48f);
            Sprite(Glow,b.x,b.y,47,49,0,Hot,.57f,true);
            Sprite(Disc,b.x,b.y,12,24,0,Iron);
            Sprite(Disc,b.x-2,b.y,3,18,0,Steel);
            Sprite(Solid,b.x,b.y+11,11,4,0,Hot);
        }
        if(f.pickups!=null) foreach(var s in f.pickups) Pickup(s,f.time);
        if(muzzle>0)
        {
            for(int i=-1;i<=1;i+=2)
                Sprite(Glow,p.x+i*17,p.y-30,21,40,0,Hot,muzzle/.058f,true);
            muzzle-=dt;
        }
        if(beam>0)
        {
            Sprite(Disc,p.x,p.y-430,5,800,0,Blue,beam*10,true);
            beam-=dt;
        }
        if(f.shots!=null)foreach(var s in f.shots)if(!s.enemy)Projectile(s);
        if(f.shots!=null){
            int count=0;
            foreach(var s in f.shots)if(s.enemy)count++;
            float crowd=Mathf.Clamp01((count-24)/38f);
            foreach(var s in f.shots)if(s.enemy)Trail(s,crowd);
        }
        if(f.status=="playing")Core(f);
        if(f.shots!=null)foreach(var s in f.shots)if(s.enemy)Projectile(s);
        int vertices=points.Count;
        if(vertices>0){
            const MeshUpdateFlags flags=MeshUpdateFlags.DontRecalculateBounds;
            mesh.SetVertexBufferData(points,0,0,vertices,0,flags);
        }
        SetVisibleVertices(vertices);
    }

    void OnDestroy()
    {
        if(mesh) Destroy(mesh);
        if(material) Destroy(material);
        if(atlas) Destroy(atlas);
    }
}
