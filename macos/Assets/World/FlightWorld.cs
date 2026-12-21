using System;
using System.IO;
using System.IO.Compression;
using UnityEngine;
using UnityEngine.Rendering;

// Orthographic flight coordinates. The +Z axis goes north along the route.
public sealed partial class FlightWorld : MonoBehaviour
{
  const float Depth = .8660254f;
  const float Loop = 10240f;
  const string Folder = "FlightWorld/";
  static readonly int Clock = Shader.PropertyToID("_ScrollClock");
  static readonly int Climate = Shader.PropertyToID("_Climate");

  sealed class Site
  {
    public float x, y, z, radius;
    public float width, length, height, cs, sn;
    public int first, count, hits, ruin, material;
    public bool collapsed;
  }

  sealed class Section
  {
    public Mesh mesh;
    public MeshRenderer renderer;
    public Transform root;
    public Vector3[] vertices, normals;
    public Color32[] colors;
    public Site[] sites;
    public int canopy;
    public float[] burns;
    public Vector3[] original;
    public Color32[] pigment;
    public Vector3[] shading;
    public bool changed;
    public Relief relief;
    int low=int.MaxValue,high,restoreFirst=int.MaxValue,restoreEnd;
    public void Touch(int first,int count) {
      if(count<=0)return;
      low=Math.Min(low,first);
      high=Math.Max(high,first+count);
      restoreFirst=Math.Min(restoreFirst,first);
      restoreEnd=Math.Max(restoreEnd,first+count);
    }
    // Excavation only edits indices and its own relief mesh. Don't upload
    // untouched terrain, houses and crowns when a crater wraps off screen.
    public void RestoreDamage() {
      if(restoreFirst>=restoreEnd)return;
      int count=restoreEnd-restoreFirst;
      Array.Copy(original,restoreFirst,vertices,restoreFirst,count);
      Array.Copy(shading,restoreFirst,normals,restoreFirst,count);
      Array.Copy(pigment,restoreFirst,colors,restoreFirst,count);
      low=restoreFirst;
      high=restoreEnd;
      restoreFirst=int.MaxValue;
      restoreEnd=0;
    }
    public void Upload() {
      if(high<=low)return;
      const MeshUpdateFlags flags=MeshUpdateFlags.DontRecalculateBounds;
      mesh.SetVertexBufferData(vertices,low,low,high-low,0,flags);
      mesh.SetVertexBufferData(normals,low,low,high-low,1,flags);
      mesh.SetVertexBufferData(colors,low,low,high-low,2,flags);
      low=int.MaxValue;
      high=0;
    }
    public float struck;
  }

  readonly Section[] sections = new Section[10];
  Section sea;
  [NonSerialized] public Action<string,float,float> damageSound;
  Material land;
  byte[] debris;
  readonly Mesh[] templates=new Mesh[3];
  readonly Section[] wrecks=new Section[16];
  readonly float[] anchors=new float[16], wreckHeight=new float[16];
  int wreckIndex;
  Texture2D district, shelf;
  int activeId;
  bool damaged;

  static int Short(byte[] b, int p) => (short)(b[p] | b[p+1] << 8);

  Section Make(string label, Mesh mesh)
  {
    var o = new GameObject(label);
    o.transform.SetParent(transform, false);
    o.AddComponent<MeshFilter>().sharedMesh = mesh;
    var r = o.AddComponent<MeshRenderer>();
    r.sharedMaterial = land;
    r.lightProbeUsage = LightProbeUsage.Off;
    r.reflectionProbeUsage = ReflectionProbeUsage.Off;
    r.motionVectorGenerationMode = MotionVectorGenerationMode.ForceNoMotion;
    return new Section {root=o.transform, mesh=mesh, renderer=r};
  }

  // The imported building vertex intervals are exclusive to their owners.
  // Ground vertices can be welded, while every roof keeps its own damage span.
  Section ReadSection(int id, byte[] b, ref int cursor)
  {
    var centre = BitConverter.ToInt32(b,cursor);
    var n = BitConverter.ToInt32(b,cursor+4);
    int triangles = BitConverter.ToInt32(b,cursor+8);
    var sites = new Site[BitConverter.ToInt32(b,cursor+12)];
    cursor += 16;
    for (int j=0; j<sites.Length; j++, cursor+=24) {
      sites[j] = new Site {
        x=BitConverter.ToSingle(b,cursor), y=BitConverter.ToSingle(b,cursor+4),
        z=BitConverter.ToSingle(b,cursor+8), radius=BitConverter.ToSingle(b,cursor+12),
        first=BitConverter.ToInt32(b,cursor+16), count=BitConverter.ToInt32(b,cursor+20)
      };
    }
    var v = new Vector3[n];
    var normals = new Vector3[n];
    var tint = new Color32[n];
    for(int k=0; k<n; k++,cursor+=13) {
      v[k] = new Vector3(Short(b,cursor)/16f,Short(b,cursor+2)/32f,centre+Short(b,cursor+4)/16f);
      normals[k] = new Vector3(b[cursor+6]-128,b[cursor+7]-128,b[cursor+8]-128)*(1f/127f);
      tint[k] = new Color32(b[cursor+9],b[cursor+10],b[cursor+11],b[cursor+12]);
    }
    var ids = new ushort[triangles];
    Buffer.BlockCopy(b,cursor,ids,0,triangles*2);
    cursor += triangles*2;
    var mesh = new Mesh {name="Ground "+id};
    mesh.MarkDynamic();
    mesh.SetVertexBufferParams(n,
      new VertexAttributeDescriptor(VertexAttribute.Position,VertexAttributeFormat.Float32,3,0),
      new VertexAttributeDescriptor(VertexAttribute.Normal,VertexAttributeFormat.Float32,3,1),
      new VertexAttributeDescriptor(VertexAttribute.Color,VertexAttributeFormat.UNorm8,4,2));
    mesh.SetVertexBufferData(v,0,0,n,0);
    mesh.SetVertexBufferData(normals,0,0,n,1);
    mesh.SetVertexBufferData(tint,0,0,n,2);
    mesh.SetTriangles(ids,0,false);
    // Positions use route coordinates, while the transform scrolls from zero.
    // Include outlying crowns and the full vertical range of collapsed sites.
    mesh.bounds=new Bounds(new Vector3(0,128,centre),new Vector3(2050,400,1480));
    var s = Make(mesh.name,mesh);
    s.sites=sites;
    s.vertices=v;
    s.normals=normals;
    s.colors=tint;
    InitRelief(s,ids);
    return s;
  }

  // Accumulate nearby crowns and foundations on the finest route grid.
  // Wrap rows across the flight loop so adjacent sections agree at seams.
  const int Columns=121, Rows=640;
  static void Shade(float[] shade,float x,float z,float reach,float strength)
  {
    float u=(x+960)/16, v=(z*Depth+640)/16, r=reach/16;
    for(int j=Mathf.CeilToInt(v-r);j<=v+r;j++) {
      int row=((j+Rows)%Rows)*Columns;
      for(int i=Mathf.Max(0,Mathf.CeilToInt(u-r));i<Columns && i<=u+r;i++) {
        float falloff=1-((i-u)*(i-u)+(j-v)*(j-v))/(r*r);
        if(falloff>0) shade[row+i]=Mathf.Max(shade[row+i],strength*falloff*falloff);
      }
    }
  }

  void BakeContacts()
  {
    var shade=new float[Columns*Rows];
    foreach(var s in sections) {
      foreach(var site in s.sites)
        Shade(shade,site.x,site.z,site.radius*1.32f+15,.51f);
      for(int k=0;k+5<s.vertices.Length;k++) {
        if(s.colors[k].a<16) continue;
        // Each crown is a six-vertex quad, extending from -.73r to +.91r.
        var a=s.vertices[k];
        float r=(s.vertices[k+1].x-a.x)*.5f;
        Shade(shade,a.x+r,a.z+.73f*r,16+1.22f*r,.42f);
        k+=5;
      }
    }
    foreach(var s in sections) {
      for(int k=0;k<s.vertices.Length && s.colors[k].a==0;k++) {
        var p=s.vertices[k];
        int i=Mathf.Clamp(Mathf.RoundToInt((p.x+960)/16),0,Columns-1);
        int j=Mathf.RoundToInt((p.z*Depth+640)/16);
        s.colors[k].a=(byte)(96+Mathf.RoundToInt(255*shade[((j+Rows)%Rows)*Columns+i]));
      }
      s.mesh.SetVertexBufferData(s.colors,0,0,s.colors.Length,2);
    }
  }

  static byte[] RouteData(string id)
  {
    var asset = Resources.Load<TextAsset>(Folder+id);
    if (!asset) throw new InvalidDataException("Missing terrain "+id);
    var packed = asset.bytes;
    Resources.UnloadAsset(asset);
    var raw = new byte[BitConverter.ToInt32(packed,0)];
    using (var input = new MemoryStream(packed,4,packed.Length-4))
    using (var stream = new DeflateStream(input,CompressionMode.Decompress)) {
      int p=0;
      while(p<raw.Length) {
        int n=stream.Read(raw,p,raw.Length-p);
        if(n==0) throw new EndOfStreamException();
        p+=n;
      }
    }
    return raw;
  }

  void CreateSea()
  {
    Color32 tag = new Color32(0,0,0,255);
    var mesh = new Mesh {
      name="Strait",
      vertices=new[]{new Vector3(-1100,0,-800),new Vector3(-1100,0,800),
        new Vector3(1100,0,800),new Vector3(1100,0,-800)},
      normals=new[]{Vector3.up,Vector3.up,Vector3.up,Vector3.up},
      colors32=new[]{tag,tag,tag,tag},
      triangles=new[]{0,1,2,0,2,3}
    };
    sea=Make(mesh.name,mesh);
    sea.renderer.shadowCastingMode=ShadowCastingMode.Off;
  }

  public void Select(int id, string theme, bool naval)
  {
    if(!land) {
      var shader=Resources.Load<Shader>(Folder+"Landscape");
      if(!shader) throw new InvalidDataException("Missing terrain shader");
      land=new Material(shader);
      land.SetTexture("_Cover",Resources.Load<Texture2D>(Folder+"cover"));
      land.SetTexture("_Leaves",Resources.Load<Texture2D>(Folder+"leaves"));
      land.SetTexture("_Waves",Resources.Load<Texture2D>(Folder+"sea"));
      CreateSea();
      CreateFragments();
      LoadWreck(0,"depot");
      LoadWreck(1,"tank");
      LoadWreck(2,"fort");
      for(int j=0;j<wrecks.Length;j++) wrecks[j]=Make("Wreck",templates[0]);
    }
    if(activeId!=id || damaged) {
      var bytes=RouteData("route"+id);
      debris=RouteData("damage"+id);
      int index=0;
      int at=0;
      for(int i=0;i<sections.Length;i++) {
        var old=sections[i];
        sections[i]=ReadSection(i,bytes,ref at);
        var s=sections[i];
        foreach(var site in s.sites) {
          site.width=BitConverter.ToSingle(debris,index);
          site.length=BitConverter.ToSingle(debris,index+4);
          site.height=BitConverter.ToSingle(debris,index+8);
          float turn=BitConverter.ToSingle(debris,index+12);
          site.cs=Mathf.Cos(turn);
          site.sn=Mathf.Sin(turn);
          int count=BitConverter.ToInt32(debris,index+20);
          int tag=BitConverter.ToInt32(debris,index+16);
          site.material=tag>>24;
          if(site.material<1||site.material>7)
            throw new InvalidDataException("Re-export materials using Tools/world/damage.mjs");
          if((tag&0xffffff)!=site.first || count!=(site.material==7 ? 0 : site.count))
            throw new InvalidDataException("Damage span mismatch");
          index+=24;
          site.ruin=count==0 ? -1 : index;
          index+=count*12;
        }
        while(s.canopy<s.colors.Length && s.colors[s.canopy].a<16) s.canopy++;
        // The first river crossing has a second geometry batch after the trees.
        int end=s.canopy;
        while(end<s.colors.Length && s.colors[end].a>=16) end++;
        if((end-s.canopy)%6!=0) throw new InvalidDataException("Canopy alignment");
        s.burns=new float[(end-s.canopy)/6];
        if(old==null) continue;
        old.renderer.enabled=false;
        ReleaseRelief(old);
        Destroy(old.mesh);
        Destroy(old.root.gameObject);
      }
      if(at!=bytes.Length || index!=debris.Length) throw new InvalidDataException("Terrain length mismatch");
      BakeContacts();
      // Keep the clean section ready before combat, never clone it during a hit.
      foreach(var s in sections) {
        s.original=(Vector3[])s.vertices.Clone();
        s.shading=(Vector3[])s.normals.Clone();
        s.pigment=(Color32[])s.colors.Clone();
      }
      if(activeId!=id) {
        var next=Resources.Load<Texture2D>(Folder+"roads"+id);
        land.SetTexture("_Plan",next);
        if(district && district!=next) Resources.UnloadAsset(district);
        district=next;
        if(shelf) Resources.UnloadAsset(shelf);
        shelf=(naval || id==1 || id==4) ? Resources.Load<Texture2D>(Folder+"shelf"+id) : null;
        land.SetTexture("_Shelf",shelf);
        land.SetFloat("_Mission",id);
      }
      activeId=id;
      damaged=false;
    }
    sea.renderer.enabled=naval || id==1 || id==4;
    float snow=id==14 ? .95f : id==12 ? .72f : id==13 ? .83f : 0;
    float night=theme=="night" ? 1 : theme=="storm" ? .62f : theme=="harbor" ? .45f : 0;
    float dusk=theme=="sunset" ? .95f : theme=="dawn" ? .55f : theme=="cloud" ? .4f : 0;
    float chill=theme=="reef" ? -1 : theme=="ice" ? 1 : theme=="storm" ? .65f : 0;
    land.SetVector(Climate,new Vector4(snow,night,dusk,chill));
    var meadow=theme=="forest" || theme=="dawn" ? new Vector4(.67f,.94f,1.13f,0) :
               theme=="farm" || theme=="cloud" ? new Vector4(1.19f,1.04f,.78f,0) :
               theme=="mill" || theme=="rail" ? new Vector4(.96f,.79f,.76f,0) :
               naval || theme=="canal" ? new Vector4(.72f,1.03f,1.21f,0) : Vector4.one;
    land.SetVector("_Meadow",meadow);
    foreach(var w in wrecks) if(w!=null) w.renderer.enabled=false;
    CraterVertices=0;CraterDepth=CraterLip=0;
    ClearFragments();
    Draw(0,0);
  }

  public void Draw(float distance,float time)
  {
    if(!land) return;
    for(int j=0;j<wrecks.Length;j++) {
      var wreck=wrecks[j];
      if(wreck==null||!wreck.renderer.enabled) continue;
      float z=(anchors[j]-distance)/Depth;
      if(z < -650 || z > 700) wreck.renderer.enabled=false;
      else {
        var p=wreck.root.localPosition;
        p.z=z;
        wreck.root.localPosition=p;
      }
    }
    DrawFragments(distance,time);
    land.SetVector(Clock,new Vector4(distance/Depth,time,0,0));
    for(int i=0;i<sections.Length;i++) {
      var s=sections[i];
      if(s.changed && Mathf.Abs(distance-s.struck)>Loop*.5f) {
        s.RestoreDamage();
        Array.Clear(s.burns,0,s.burns.Length);
        foreach(var site in s.sites) {site.hits=0;site.collapsed=false;}
        s.changed=false;
        ResetRelief(s);
      }
      float centre=i*1024-128;
      float offset=distance-Loop*Mathf.Round((distance-centre)/Loop);
      bool active=Mathf.Abs(offset-centre)<1120;
      if(s.renderer.enabled!=active) s.renderer.enabled=active;
      if(s.relief!=null && s.relief.renderer.enabled!=(active&&s.relief.positions.Count>0))
        s.relief.renderer.enabled=active&&s.relief.positions.Count>0;
      if(!active) continue;
      s.root.localPosition=new Vector3(0,0,-offset/Depth);
      s.Upload();
    }
  }

  static void ReadDamage(byte[] data,int j,float z,Vector3[] v,Vector3[] n,Color32[] c,int k) {
    v[k]=new Vector3(Short(data,j)/16f,Short(data,j+2)/32f,z+Short(data,j+4)/16f);
    n[k]=new Vector3(data[j+6]-128,data[j+7]-128,data[j+8]-128)*(1f/127f);
    c[k]=new Color32(data[j+9],data[j+10],data[j+11],2);
  }

  void LoadWreck(int type,string kind) {
    byte[] b=RouteData("wreck"+kind);
    int count=b.Length/12;
    var v=new Vector3[count];
    var n=new Vector3[count];
    var c=new Color32[count];
    var indices=new int[count];
    for(int k=0;k<count;k++) {
      ReadDamage(b,k*12,0,v,n,c,k);
      indices[k]=k;
    }
    templates[type]=new Mesh{name=kind,vertices=v,normals=n,colors32=c,triangles=indices};
  }

  void Change(Section s,float distance) {
    s.struck=distance;
    damaged=s.changed=true;
  }

  void FellTrees(Section s,float x,float north,float radius,float distance,float offset) {
    for(int j=0;j<s.burns.Length;j++) {
      int k=s.canopy+6*j;
      var source=s.original;
      var a=source[k];
      float r=(source[k+1].x-a.x)*.5f;
      if(Mathf.Abs(x-a.x-r)>=radius)continue;
      var root=a+new Vector3(r,-.68f*r,.73f*r);
      float dx=x-root.x,dz=north-root.z*Depth-root.y*.5f;
      float burn=1-(dx*dx+dz*dz)/(radius*radius);
      if(burn<=s.burns[j]) continue;
      Change(s,distance);
      if(burn>.31f && s.burns[j]<=.31f)
        Scatter(root+(distance-offset)/Depth*Vector3.forward,8,r*.86f,r*1.25f,Mathf.Atan2(-dz,-dx),3,0);
      s.burns[j]=burn;
      SeatCrown(s,k,root,burn);
    }
  }

  void SeatCrown(Section s,int k,Vector3 root,float burn) {
    s.Touch(k,6);
    float ash=Mathf.Sqrt(1-.99f*burn),red=Mathf.Sqrt(1-.92f*burn);
    float floor=CraterOffset(s,root.x,root.z);
    for(int i=k;i<k+6;i++) {
      var v=s.original[i];
      v+=Vector3.Scale(root-v,new Vector3(.58f,.94f,.52f))*burn;
      // An upright tree is rigid around its root. A flattened crown follows the bowl.
      v.y+=burn<.3f ? floor : Mathf.Lerp(floor,CraterOffset(s,v.x,v.z),burn);
      s.vertices[i]=v;
      var c=s.pigment[i];
      byte tile=burn>.31f?(byte)(80+(c.a&15)):c.a;
      s.colors[i]=new Color32((byte)(c.r*red),(byte)(c.g*ash),(byte)(c.b*ash),tile);
    }
  }

  float MapOffset(float x,float z) {
    float north=z*Depth;
    int lap=Mathf.FloorToInt((north+640)/Loop);
    int section=Mathf.Clamp(Mathf.FloorToInt((north+640-lap*Loop)/1024),0,9);
    return CraterOffset(sections[section],x,z-lap*Loop/Depth);
  }

  // Re-seat existing ruins after overlapping impacts using pristine source coordinates.
  void SeatRuins(float x,float north,float reach,float distance) {
    for(int n=0;n<sections.Length;n++){
      var s=sections[n];
      float dz=north-Loop*Mathf.Round((distance-n*1024+128)/Loop);
      if(Mathf.Abs(dz-n*1024+128)>reach+704)continue;
      foreach(var site in s.sites){
        if(!site.collapsed||site.ruin<0||site.material==6)continue;
        if(Mathf.Abs(site.x-x)<=reach+2*site.radius && Mathf.Abs(dz-site.z*Depth)<=reach+2*site.radius+90)
          PlaceRuins(s,site);
      }
      for(int j=0;j<s.burns.Length;j++){
        int k=s.canopy+6*j;
        var a=s.original[k];
        if(Mathf.Abs(a.x-x)>reach+70||Mathf.Abs(dz-a.z*Depth)>reach+120)continue;
        float r=(s.original[k+1].x-a.x)*.5f;
        var root=a+new Vector3(r,-.68f*r,.73f*r);
        if(Mathf.Abs(root.x-x)>reach+r)continue;
        if(s.burns[j]==0&&CraterOffset(s,root.x,root.z)==0)continue;
        Change(s,distance);
        SeatCrown(s,k,root,s.burns[j]);
      }
    }
    for(int j=0;j<wrecks.Length;j++){
      if(!wrecks[j].renderer.enabled)continue;
      var pos=wrecks[j].root.localPosition;
      pos.y=wreckHeight[j]+MapOffset(pos.x,anchors[j]/Depth);
      wrecks[j].root.localPosition=pos;
    }
    for(int j=0;j<activePieces;j++)SeatPiece(ref pieces[j]);
  }

  public void Blast(float x,float y,float distance,float size,string type=null,string kind=null) {
    if(!land) return;
    if(type=="explode") {
      if(kind=="boat"||kind=="boss")return;
      int j=wreckIndex;
      wreckIndex=(j+1)%wrecks.Length;
      var w=wrecks[j];
      w.mesh=templates[kind=="depot"?0:kind=="tank"?1:2];
      w.root.GetComponent<MeshFilter>().sharedMesh=w.mesh;
      w.renderer.enabled=true;
      float north=400+distance-y;
      float height=activeId==1 && Mathf.Abs(north%Loop-3990)<18?28.5f:24.3f;
      anchors[j]=north-height*.5f;
      wreckHeight[j]=height;
      w.root.localPosition=new Vector3(x,height+MapOffset(x,anchors[j]/Depth),(anchors[j]-distance)/Depth);
      return;
    }
    int order=0;
    bool strafe=type=="strafe" || (type==null && size==12);
    bool crash=type=="crash" || (type==null && (size==27 || size==44));
    float radius=strafe ? 12 : Mathf.Max(6,size*(crash ? .88f : .48f));
    Site nearest=null;
    Section section=null;
    float best=float.MaxValue,hitX=0,hitZ=0;
    for(int j=0;j<sections.Length;j++) {
      var s=sections[j];
      if(!s.renderer.enabled) continue;
      float d=distance-Loop*Mathf.Round((distance-j*1024+128)/Loop);
      if(!strafe) FellTrees(s,x,400+d-y,radius,distance,d);
      foreach(var site in s.sites) {
        if(site.collapsed || (strafe && site.ruin<0)) continue;
        float dx=x-site.x;
        if(Mathf.Abs(dx)>radius+(site.width+site.length)*.5f) continue;
        float dz=(y-400-d+site.z*Depth+site.y*.5f)/Depth;
        float a=dx*site.cs+dz*site.sn,b=dz*site.cs-dx*site.sn;
        float u=Mathf.Clamp(a,-site.width*.5f,site.width*.5f);
        float v=Mathf.Clamp(b,-site.length*.5f,site.length*.5f);
        float gap=(a-u)*(a-u)+(b-v)*(b-v);
        if(gap>radius*radius) continue;
        if(!strafe) {
          Change(s,distance);
          Collapse(s,site,distance,order++);
        } else if(gap<best) {
          best=gap;
          nearest=site;
          section=s;
          hitX=site.x+u*site.cs-v*site.sn;
          hitZ=site.z-u*site.sn-v*site.cs;
        }
      }
    }
    if(nearest==null) return;
    Change(section,distance);
    if(++nearest.hits>=(nearest.width*nearest.length>3000 ? 4 : 3)) {
      Collapse(section,nearest,distance,0);
      return;
    }
    damageSound?.Invoke("hit",12,hitX);
    section.Touch(nearest.first,nearest.count);
    float nearZ=hitZ+Loop*Mathf.Round((distance-hitZ*Depth)/Loop)/Depth;
    // A strafe is a probe. Emit feedback only at the confirmed impact.
    if(effects)effects.SurfaceStrike(hitX,400+distance-nearZ*Depth-(nearest.y+nearest.height*.7f)*.5f);
    Scatter(new Vector3(hitX,nearest.y,nearZ),nearest.material,4,nearest.height*.7f,0,3,0);
    float range=Mathf.Max(16,nearest.radius*(.48f/.42f));
    for(int k=nearest.first;k<nearest.first+nearest.count;k++) {
      var p=section.vertices[k];
      float dx=hitX-p.x,dz=hitZ-p.z;
      float burn=Mathf.Clamp01(1.3f-(dx*dx+dz*dz)/(range*range))*Mathf.Clamp01((p.y-nearest.y)/nearest.height);
      if(burn<=0) continue;
      p.y-=(p.y-nearest.y)*burn*(nearest.hits==1 ? .19f : .41f);
      section.vertices[k]=p;
      var c=section.colors[k];
      float ember=((k-nearest.first)/3%11==0 ? .49f : .026f)*burn*32512.5f;
      float keep=1-.96f*burn;
      c.r=(byte)Mathf.Sqrt(c.r*c.r*keep+ember);
      c.g=(byte)Mathf.Sqrt(c.g*c.g*keep+ember*.24f);
      c.b=(byte)Mathf.Sqrt(c.b*c.b*keep+ember*.05f);
      section.colors[k]=c;
    }
  }

  void Collapse(Section s,Site site,float distance,int order) {
    site.collapsed=true;
    s.Touch(site.first,site.count);
    if(site.ruin<0) {
      Array.Clear(s.vertices,site.first,site.count);
      return;
    }
    float size=Mathf.Min(58,Mathf.Sqrt(site.width*site.length)+2);
    float z=site.z+Loop*Mathf.Round((distance-site.z*Depth)/Loop)/Depth;
    float y=400+distance-z*Depth-site.y*.5f;
    if(order==0)damageSound?.Invoke("chain",size,site.x);
    if(effects)effects.Collapse(site.x,y,size,site.material==6,order,distance);
    Scatter(new Vector3(site.x,site.y,z),site.material,size*.33f,site.height,.7f*order,order<4?12:5,.04f*Math.Min(order,10));
    PlaceRuins(s,site);
  }

  void PlaceRuins(Section s,Site site) {
    s.Touch(site.first,site.count);
    for(int i=0;i<site.count;i++) {
      int k=site.first+i;
      ReadDamage(debris,site.ruin+i*12,site.z,s.vertices,s.normals,s.colors,k);
      if(site.material!=6) {
        var p=s.vertices[k];
        s.vertices[k].y+=CraterOffset(s,p.x,p.z);
      }
    }
  }

  void OnDestroy()
  {
    foreach(var s in sections) if(s!=null) {ReleaseRelief(s);Destroy(s.mesh);}
    if(fragments!=null)Destroy(fragments.mesh);
    if(sea!=null) Destroy(sea.mesh);
    foreach(var mesh in templates) if(mesh) Destroy(mesh);
    if(land) Destroy(land);
  }
}
