using System.Collections.Generic;
using System.IO;
using UnityEngine;
using UnityEngine.Rendering;

// Aircraft and batteries share immutable meshes. Only joints and damage are instance state.
public sealed class FlightFleet : MonoBehaviour
{
  sealed class Part
  {
    public string name;
    public int parent;
    public Vector3 position, scale;
    public Quaternion rotation;
    public Mesh mesh, chapel;
    public Material skin;
  }

  readonly Dictionary<string,Part[]> catalog = new Dictionary<string,Part[]>();
  Shader alloy;
  static readonly int flashId = Shader.PropertyToID("_Flash");
  static readonly int impactId = Shader.PropertyToID("_Impact");
  static readonly int toneId = Shader.PropertyToID("_Tone");
  static readonly int opacityId = Shader.PropertyToID("_Opacity");
  MaterialPropertyBlock pulse;
  static readonly int hangarId = Shader.PropertyToID("_EagleHangar");
  bool inHangar;
  public bool InHangar
  {
    get => inHangar;
    set { inHangar = value; Shader.SetGlobalFloat(hangarId, value ? 1f : 0f); }
  }

  static Vector3 Vector(BinaryReader reader) =>
    new Vector3(reader.ReadSingle(), reader.ReadSingle(), reader.ReadSingle());

  // Append the swept area on both sides of the rotor in its existing draw.
  // Zero vertex alpha distinguishes this quad from the modelled blades.
  static float RotorSweep(ref byte[] vertices, ref int[] triangles)
  {
    int start = vertices.Length / 36;
    float radius = 0;
    for (int i = 0; i < vertices.Length; i += 36)
    {
      float x = System.BitConverter.ToSingle(vertices, i);
      float y = System.BitConverter.ToSingle(vertices, i + 4);
      radius = Mathf.Max(radius, x*x + y*y);
    }
    radius = Mathf.Sqrt(radius);
    System.Array.Resize(ref vertices, vertices.Length + 4 * 36);
    using (var writer = new BinaryWriter(new MemoryStream(vertices)))
    {
      for (int i = 0; i < 4; i++)
      {
        writer.BaseStream.Position = (start + i) * 36;
        writer.Write((i & 1) == 0 ? -radius : radius);
        writer.Write(i < 2 ? -radius : radius);
        writer.BaseStream.Position += 12;
        writer.Write(1f);
      }
    }
    int offset = triangles.Length;
    int[] quad = { 0,1,2, 2,1,3, 2,1,0, 3,1,2 };
    System.Array.Resize(ref triangles, offset + quad.Length);
    for (int i = 0; i < quad.Length; i++) triangles[offset+i] = start + quad[i];
    return radius;
  }

  // See Tools/fleet/export.mjs for the 36-byte interleaved vertex layout.
  static Mesh BuildMesh(string name,byte[] vertices,int[] triangles)
  {
    var mesh = new Mesh { name = name };
    mesh.SetVertexBufferParams(vertices.Length / 36,
      new VertexAttributeDescriptor(VertexAttribute.Position, VertexAttributeFormat.Float32, 3),
      new VertexAttributeDescriptor(VertexAttribute.Normal, VertexAttributeFormat.Float32, 3),
      new VertexAttributeDescriptor(VertexAttribute.Color, VertexAttributeFormat.UNorm8, 4),
      new VertexAttributeDescriptor(VertexAttribute.TexCoord0, VertexAttributeFormat.Float32, 2));
    mesh.SetVertexBufferData(vertices, 0, 0, vertices.Length);
    mesh.triangles = triangles;
    mesh.UploadMeshData(true);
    return mesh;
  }

  Part[] Load(string key)
  {
    if (catalog.TryGetValue(key, out var known)) return known;
    if (!alloy) alloy = Resources.Load<Shader>("Airframes/Alloy");
    if(key=="infantry"){
      var fabric=new Material(alloy){name="infantry"};
      fabric.SetFloat("_Gloss",8);
      Part Joint(string name,int parent,float x,float y){
        GunDetail.Rifleman(name,out var vertices,out var triangles);
        return new Part{name=name,parent=parent,position=new Vector3(x,y,0),scale=Vector3.one,
          rotation=Quaternion.identity,mesh=BuildMesh("infantry/"+name,vertices,triangles),skin=fabric};
      }
      return catalog[key]=new[]{Joint("body",-1,0,10),Joint("leftStep",0,-2,0),Joint("rightStep",0,2,0),
        Joint("leftBoot",1,0,-5),Joint("rightBoot",2,0,-5)};
    }
    // The fixed site uses the launcher's material slots and hierarchy only.
    // Replace all three vehicle meshes before creating any GPU resources.
    string source=key=="roofRocket"?"launcher":key=="fieldMG"||key=="vacantMG"?"twinMG":key=="lamp"||key=="longGun"?"fort":key;
    var asset = Resources.Load<TextAsset>("Airframes/" + source);
    if (!asset || !alloy) throw new InvalidDataException("Missing flight resources for " + key);
    using (var r = new BinaryReader(new MemoryStream(asset.bytes)))
    {
      var parts = new Part[r.ReadInt32()];
      Part gunners = null, roof = null;
      for (int i = 0; i < parts.Length; i++)
      {
        var p = parts[i] = new Part();
        p.name = r.ReadString();
        p.parent = r.ReadInt32();
        p.position = Vector(r);
        p.rotation = new Quaternion(r.ReadSingle(), r.ReadSingle(), r.ReadSingle(), r.ReadSingle());
        p.scale = Vector(r);
        int count = r.ReadInt32();
        if (count == 0) continue;
        int indices = r.ReadInt32();
        float opacity = r.ReadSingle(), gloss = r.ReadSingle();
        bool mapped = r.ReadInt32() != 0;
        var vertices = r.ReadBytes(count * 36);
        var triangles = new int[indices];
        for (int k = 0; k < indices; k++) triangles[k] = r.ReadUInt16();
        float radius = p.name == "propeller" ? RotorSweep(ref vertices, ref triangles) : 0;
        if (key=="roofRocket" && p.name=="rack") p.name="turret";
        if (key=="roofRocket" && p.name=="missile") p.name="loadedRocket";
        if(key=="lamp")GunDetail.Searchlight(p.name,ref p.position,ref vertices,ref triangles);
        if (p.name == "body" && GunDetail.Emplacement(key,ref vertices,ref triangles,out var lid,out var lidFaces))
          roof=new Part { name="roofCover",parent=i,scale=Vector3.one,rotation=Quaternion.identity,
            mesh=BuildMesh(key+"/roofCover",lid,lidFaces) };
        if (p.name == "turret" && GunDetail.Crew(key,vertices,ref triangles,out var people,out var faces))
          gunners = new Part { name = "gunners", parent = i, scale = Vector3.one, rotation = Quaternion.identity,
            mesh = BuildMesh(key + "/gunners",people,faces) };
        if (p.name=="turret" || p.name=="loadedRocket")
          GunDetail.Weapon(key,p.name,ref p.position,ref vertices,ref triangles);
        var mesh = p.mesh = BuildMesh(key + "/" + p.name,vertices,triangles);
        if(key=="burner" && p.name=="body"){
          GunDetail.Chapel(out var stone,out var walls,out var tiles,out var gable);
          p.chapel=BuildMesh("chapel/body",stone,walls);
          roof.chapel=BuildMesh("chapel/roofCover",tiles,gable);
        }

        var mat = p.skin = new Material(alloy) { name = mesh.name };
        if (mapped)
        {
          // New airframes bake their livery into the vertices and share the
          // existing neutral panel and rivet sheet, including its mip levels.
          bool fittings = key=="diver" || key=="rangefinder" || key=="cutter" ||
                          key=="minelayer" || key=="ambush" || key=="buoy";
          var paint = Resources.Load<Texture2D>("Airframes/" + (fittings?"fighter":source) + "-skin");
          if (!paint) throw new InvalidDataException("Missing aircraft finish " + key);
          paint.wrapMode = TextureWrapMode.Clamp;
          paint.anisoLevel = 4;
          mat.SetTexture("_Skin", paint);
        }
        mat.SetFloat("_Gloss", gloss);
        mat.SetFloat("_Rotor", radius);
        mat.SetFloat("_Glass", p.name == "canopy" ? 1f : 0f);
        mat.SetFloat(opacityId, opacity);
        if (opacity < 1 || radius > 0)
        {
          mat.SetInt("_Src", (int)BlendMode.SrcAlpha);
          mat.SetInt("_Dst", (int)BlendMode.OneMinusSrcAlpha);
          mat.SetInt("_DepthWrite", 0);
          mat.renderQueue = (int)RenderQueue.Transparent;
        }
      }
      if (gunners != null || roof != null)
      {
        int next=parts.Length;
        System.Array.Resize(ref parts,next+(gunners!=null?1:0)+(roof!=null?1:0));
        if(gunners!=null){
          gunners.skin=parts[gunners.parent].skin;
          parts[next++]=gunners;
        }
        if(roof!=null){
          roof.skin=parts[roof.parent].skin;
          parts[next]=roof;
        }
      }
      catalog.Add(key, parts);
      return parts;
    }
  }

  public GameObject Create(string kind, int aircraft = 0, int paint = 0)
  {
    string key = kind == "player" ? "player-" + aircraft + "-" + paint : kind;
    Part[] parts = Load(key);
    var root = new GameObject(kind);
    var pose = root.AddComponent<FlightPose>();
    var nodes = new Transform[parts.Length];
    for (int i = 0; i < parts.Length; i++)
    {
      var p = parts[i];
      var child = new GameObject(p.name);
      var joint = nodes[i] = child.transform;
      joint.SetParent(p.parent < 0 ? root.transform : nodes[p.parent], false);
      joint.localPosition = p.position;
      joint.localRotation = p.rotation;
      joint.localScale = p.scale;
      if (!p.mesh) continue;
      var filter=child.AddComponent<MeshFilter>();
      filter.sharedMesh=p.mesh;
      if(p.chapel)pose.RegisterChapel(p.name,filter,p.mesh,p.chapel);
      var surface = child.AddComponent<MeshRenderer>();
      surface.sharedMaterial = p.skin;
      surface.lightProbeUsage = LightProbeUsage.Off;
      surface.reflectionProbeUsage = ReflectionProbeUsage.Off;
      if (p.skin.renderQueue >= (int)RenderQueue.Transparent)
        surface.shadowCastingMode = ShadowCastingMode.Off;
      pose.Register(p.name, joint, surface);
    }
    return root;
  }

  public void SetMounts(GameObject obj, bool left, bool right)
  {
    var pose = obj.GetComponent<FlightPose>();
    if (pose.left) pose.left.SetActive(left);
    if (pose.right) pose.right.SetActive(right);
  }

  public void Animate(GameObject obj, float time, float flash, float deploy, bool fired, float dive, int phase,
    float tone=0, Actor boss=default, Cue[] impacts=null)
  {
    var pose = obj.GetComponent<FlightPose>();
    if (pose.turret) pose.Recoil(boss,time,impacts);
    if (boss.kind=="infantry") pose.March(boss,time,impacts);
    if (pose.payload || pose.signal || pose.netL) pose.Deploy(boss,time);
    foreach (var prop in pose.props)
    {
      float angle = InHangar ? (prop.localPosition.x > 0 ? -.34f : .31f) : time * 43f;
      prop.localRotation = Quaternion.AngleAxis(angle * Mathf.Rad2Deg, Vector3.forward);
    }
    if (pose.rotor) pose.rotor.localRotation = Quaternion.AngleAxis(-time * 13f * Mathf.Rad2Deg, Vector3.up);
    if (pose.rack)
    {
      pose.rack.localRotation = Quaternion.AngleAxis(.5f * deploy * Mathf.Rad2Deg, Vector3.right);
      pose.missile.SetActive(!fired);
    }
    if (pose.scanner) pose.scanner.localRotation = Quaternion.AngleAxis(-time * (phase < 2 ? 1.4f : 2.2f) * Mathf.Rad2Deg, Vector3.up);
    if (pose.fanL)
    {
      pose.fanL.localRotation = Quaternion.AngleAxis(-time * 23f * Mathf.Rad2Deg, Vector3.right);
      pose.fanR.localRotation = Quaternion.Inverse(pose.fanL.localRotation);
    }
    if (pose.guard)
    {
      pose.guard.SetActive(phase < 2);
      pose.plate.SetActive(phase < 3);
      float stride = time * 4.5f;
      float dx = 13 * Mathf.Cos(time * .78f) * Mathf.Cos(stride);
      float dy = 10 * Mathf.Sin(stride), dz = 12 * Mathf.Cos(stride);
      pose.stepL.localPosition = new Vector3(-52 - dx, -10 + Mathf.Max(0, dy), -18 + dz);
      pose.stepR.localPosition = new Vector3(52 + dx, -10 + Mathf.Max(0, -dy), -18 - dz);
    }
    if (pulse == null) pulse = new MaterialPropertyBlock();
    bool hit = flash > .025f;
    bool heavy = boss.kind=="boss";
    if (hit != pose.hit || pose.tone != tone || (heavy && hit))
    {
      if(heavy && hit && (!pose.hit || flash>.068f)){
        pose.impact=Vector2.zero;
        if(impacts!=null)foreach(var e in impacts){
          if(e.type!="hit"||e.kind!="boss")continue;
          pose.impact=new Vector2(e.x-boss.x,Mathf.Clamp(e.y-boss.y,-45,45));
          break;
        }
      }
      pose.hit = hit;
      pose.tone = tone;
      pulse.Clear();
      pulse.SetFloat(toneId,tone);
      if(hit){
        if(heavy){
          pulse.SetVector(impactId,new Vector4(boss.x+pose.impact.x,boss.y+pose.impact.y,1,0));
          pulse.SetFloat(flashId,.32f*Mathf.Clamp01((flash-.025f)*20));
        }else pulse.SetFloat(flashId,.28f);
      }
      foreach (var surface in pose.surfaces) surface.SetPropertyBlock(hit || tone!=0 ? pulse : null);
    }
    if (pose.signal)
    {
      float charge = Mathf.Clamp01(boss.charge);
      float glow = pose.reflector ? .08f+charge*charge :
        charge*(.64f+.49f*Mathf.Sin(18*charge+24*charge*charge));
      pulse.Clear();
      pulse.SetFloat(flashId,glow+(hit?.28f:0));
      pulse.SetFloat(toneId,tone);
      pose.signal.SetPropertyBlock(pulse);
    }
    if (pose.trace)
    {
      pose.hull.localPosition = Vector3.down * (25 * dive);
      pose.trace.enabled = dive > 0;
      if (dive > 0)
      {
        pulse.Clear();
        pulse.SetFloat(opacityId, .6f * Mathf.Min(1, dive * 2.5f) - .15f * dive);
        pose.trace.SetPropertyBlock(pulse);
      }
    }
  }

  // A twin battery cannot fire within 95 units of the pilot. The projected
  // midpoint must be closer than 89, leaving room for BOTH 5.5-unit offsets.
  static float MuzzleRange(Actor car,Pilot pilot)
  {
    float x=car.x+57.75f*Mathf.Sin(car.aimAngle)-pilot.x;
    float y=car.y+(57.75f*Mathf.Cos(car.aimAngle)-4)*.8660254f-14.15f-pilot.y;
    return Mathf.Sqrt(x*x+y*y);
  }

  public void SeparateGuns(FlightFrame frame,Dictionary<int,GameObject> active)
  {
    Actor first=default,second=default;
    Transform a=null,b=null;
    foreach(var unit in frame.units){
      if(unit.model!="railGun"||!active.TryGetValue(unit.id,out var obj))continue;
      var cradle=obj.GetComponent<FlightPose>().cradle;
      if(!cradle)continue;
      if(!a){first=unit;a=cradle;}
      else {second=unit;b=cradle;break;}
    }
    if(!a)return;
    // Always return a surviving car or a reused joint to its firing pose.
    float elevation=0;
    if(b){
      float spacing=second.x-first.x;
      float reach=(Mathf.Sin(first.aimAngle)-Mathf.Sin(second.aimAngle))*Mathf.Sign(spacing)*57.75f;
      float risk=reach+40-Mathf.Abs(spacing);
      if(risk>0){
        float range=Mathf.Max(MuzzleRange(first,frame.player),MuzzleRange(second,frame.player));
        elevation=Mathf.SmoothStep(0,56,risk/21)*Mathf.SmoothStep(0,1,(89-range)/16);
        if(elevation>0)foreach(var cue in frame.events)
          if(cue.type=="salvo"&&(cue.source==first.id||cue.source==second.id)){elevation=0;break;}
      }
    }
    var rotation=Quaternion.AngleAxis(elevation,Vector3.right);
    a.localRotation=rotation;
    if(b)b.localRotation=rotation;
  }

  void OnDestroy()
  {
    foreach (var parts in catalog.Values)
      foreach (var p in parts)
        if (p.mesh)
        {
          Destroy(p.mesh);
          if(p.chapel)Destroy(p.chapel);
          if (p.parent < 0 || p.skin != parts[p.parent].skin) Destroy(p.skin);
        }
  }
}
