using System;
using System.Collections.Generic;
using System.IO;
using UnityEngine;

// Build once per catalogue entry. Masonry shares the hull draw, both loaders
// ride the existing traverse joint and share one extra draw with its material.
internal sealed class GunDetail
{
  const int Stride = 36;
  readonly MemoryStream stream = new MemoryStream();
  readonly BinaryWriter writer;
  readonly List<int> indices = new List<int>();

  GunDetail() { writer = new BinaryWriter(stream); }

  void Vertex(Vector3 p,Vector3 n,int rgb)
  {
    writer.Write(p.x); writer.Write(p.y); writer.Write(p.z);
    writer.Write(n.x); writer.Write(n.y); writer.Write(n.z);
    writer.Write((byte)(rgb>>16)); writer.Write((byte)(rgb>>8)); writer.Write((byte)rgb); writer.Write((byte)255);
    writer.Write(.5f+p.x/132); writer.Write(.5f+p.z/132);
  }

  void Quad(Vector3 a,Vector3 b,Vector3 c,Vector3 d,int rgb)
  {
    int start = (int)stream.Position/Stride;
    var normal = Vector3.Cross(b-a,d-a).normalized;
    Vertex(a,normal,rgb); Vertex(b,normal,rgb); Vertex(c,normal,rgb); Vertex(d,normal,rgb);
    indices.Add(start); indices.Add(start+1); indices.Add(start+2);
    indices.Add(start); indices.Add(start+2); indices.Add(start+3);
  }

  void Sides(Vector3 p,Vector3 offset,Vector3 u,Vector3 v,int rgb)
  {
    var a=p+offset;
    Quad(a-u-v,a+u-v,a+u+v,a-u+v,rgb);
    a=p-offset;
    Quad(a+u-v,a-u-v,a-u+v,a+u+v,rgb);
  }

  void Block(float x,float y,float z,float w,float h,float d,int rgb)
  {
    var p=new Vector3(x,y,z);
    var a=Vector3.right*(w*.5f);
    var b=Vector3.up*(h*.5f);
    var c=Vector3.forward*(d*.5f);
    Sides(p,a,b,c,rgb); Sides(p,b,c,a,rgb); Sides(p,c,a,b,rgb);
  }

  // The lower storey and the burned-out upper floor persist after a roof
  // strike. Separate lintels, jambs and sills leave actual openings to the
  // interior. Use recessed brick courses on the visible face of the piers.
  void Mill(float deck,bool fuel)
  {
    Block(0,2,0,77,5,63,0x665b50);
    Block(0,6,0,72,5,59,0x8b4e39);
    Block(0,8,0,74,2,61,0xb9a58b);
    Block(0,deck*.5f,27,71,deck,5,0x733e2e);
    Block(0,deck-4,-27,71,5,5,0x8b4733);
    for(int i=-2;i<=2;i++){
      float x=16*i;
      Block(x,deck*.5f,-27,7,deck-1,6,0xa05a42);
      Block(x,deck-5,-30.5f,8,1.5f,2,0xb99a77);
      for(int j=0;j<4;j++){
        float y=10+j*2.5f;
        int tone=(j+i)%2==0?0x713625:0xb56c4d;
        Quad(new Vector3(x-3,y,-30.1f),new Vector3(x-3,y+1,-30.1f),
             new Vector3(x+2,y+1,-30.1f),new Vector3(x+2,y,-30.1f),tone);
      }
      if(i==2)continue;
      Block(x+8,deck*.5f,-20,11,deck-2,1,0x222629);
      Block(x+8,deck*.5f,-27,1.2f,deck-3,1,0x423f37);
      Block(x+8,deck*.5f+2,-27,10,1.1f,1,0x4a4a41);
    }
    // Blackened lower floor, splintered joists and a remaining roof rim.
    Block(0,deck-12,0,71,2,52,0x211f1e);
    Block(0,deck-2,26,71,4,8,0x8a7666);
    Block(0,deck-2,-27,71,4,7,0x977f6a);
    for(int side=-1;side<=1;side+=2){
      Block(side*33,deck*.5f,0,6,deck,55,0x8e4931);
      Block(side*32,deck-1,0,10,3,60,0x8c7867);
      Block(side*18,deck-5,side*9,24,2,3,0x44332a);
      Block(side*14,deck-7,side*15,3,3,18,0x59453a);
      Block(side*10,deck-9,0,2,1.6f,49,0x352f2c);
      for(int i=0;i<6;i++)
        Block(side*(27-i%3),deck-3-i%2,side*(i*7-19),4+i%3,4,5,i%2==0?0x5b392f:0x714939);
      if(fuel)Block(side*29,deck+1,23,8,6,9,0x774134);
    }
  }

  void Roof(float deck,string key)
  {
    bool fuel=key=="burner",machine=key=="twinMG";
    Block(0,deck-1,0,56,2,48,0x66645a);
    for(int i=-3;i<=3;i++)
      Block(i*8,deck+.3f,0,1,1,45,0x888574);
    Block(0,deck+.5f,26,64,3,4,0xb19e84);
    for(int side=-1;side<=1;side+=2){
      Block(side*34,deck+1,0,5,4,59,0xa45a3e);
      Block(side*34,deck+3,0,6,1.6f,59,0xb4a58a);
      if(machine){
        // Elevated steel parapet with splayed corners below the gun sweep.
        Block(side*26,deck+2,-23,12,6,8,0x6c7259);
        Block(side*28,deck+3,12,7,7,15,0x555d4a);
        Block(side*28,deck+7,12,6,1,16,0xa79162);
      }else if(fuel){
        // The sprayer traverses inside this opening. The outer two brick
        // piers support a lintel and a cut-away steel observation roof.
        Block(side*27,deck+10,-19,14,20,5,0xa45233);
        Block(side*32,deck+9,-6,5,18,27,0x8b4732);
        Block(side*28,deck+19,-7,16,3,29,0x616764);
        Block(side*25,deck+7,14,9,12,12,0x8f3723);
        Block(side*25,deck+10,14,9.5f,2,12.5f,0x353939);
        Block(side*25,deck+13,14,10,2,13,0x63564a);
      }else{
        Block(side*24,deck+3,16,10,6,12,0x6e613c);
        Block(side*24,deck+6,16,11,1,2,0xb6a174);
        Block(side*24,deck+6,12,11,1,2,0x393a2b);
      }
    }
    if(fuel){
      Block(0,deck+22,-19,69,4,6,0xb99c7d);
      Block(0,deck+2,-19,36,4,6,0x9c8567);
      Block(0,deck+24,-17,70,2,11,0x4c5553);
    }else if(machine){
      Block(0,deck+1,-7.55f,37,2,36,0x41463b);
    }
  }

  public static bool Emplacement(string key,ref byte[] vertices,ref int[] triangles,out byte[] cover,out int[] faces)
  {
    cover=null;faces=null;
    if(key!="burner" && key!="twinMG" && key!="roofRocket")return false;
    float deck=key=="twinMG"?28:24;
    var baseWork=new GunDetail();
    baseWork.Mill(deck,key=="burner");
    vertices=baseWork.stream.ToArray();
    triangles=baseWork.indices.ToArray();
    var lid=new GunDetail();
    lid.Roof(deck,key);
    cover=lid.stream.ToArray();
    faces=lid.indices.ToArray();
    return true;
  }

  // A ring of cut limestone blocks. The opening is empty all the way
  // through the masonry, including the reveal visible from the aircraft.
  void Arch(float x,float y,float z,float radius,float width,float depth)
  {
    const int steps=11;
    Vector3 Stone(int i,float r,float d){
      double a=i*Math.PI/steps;
      return new Vector3(x+r*(float)Math.Cos(a),y+r*(float)Math.Sin(a),z+d);
    }
    for(int i=0;i<steps;i++){
      float outer=radius+width;
      int color=i==steps/2?0xf1d7a6:i%2==0?0xc4b496:0x9b907e;
      var a=Stone(i,radius,0);var b=Stone(i+1,radius,0);
      var c=Stone(i+1,outer,0);var d=Stone(i,outer,0);
      var h=Vector3.forward*depth;
      Quad(a,b,c,d,color);
      Quad(d+h,c+h,b+h,a+h,color);
      Quad(d,c,c+h,d+h,color);
      Quad(a,a+h,b+h,b,0x685f50);
    }
  }

  void Belfry()
  {
    const float x=-24,z=20;
    Block(x,19,z,23,38,22,0xb5a588);
    Block(x,37,z,26,4,24,0xe2cea5);
    Block(x,50,z+8,21,23,3,0x373432);
    for(int s=-1;s<=1;s+=2){
      Block(x+10*s,48,z,4,23,23,0xc9b896);
      Block(x+10*s,52,z-10,6,3,5,0xe0cfa6);
    }
    Arch(x,53,z-12,8,3,4);
    Block(x,60,z,24,5,22,0xb5a586);
    // Bronze bell with a flared lip, an exposed clapper and a timber yoke.
    Block(x,56,11,17,2,4,0x644632);
    Block(x,48,10,2,14,2,0x3a3229);
    Block(x,40,8,3,3,3,0x624933);
    Vector3 Bell(int i,float r,float h) {
      double a=i*Math.PI/6;
      return new Vector3(x+r*(float)Math.Sin(a),h,10+r*(float)Math.Cos(a));
    }
    void Cast(float a,float h,float b,float top,int tone) {
      for(int i=0;i<12;i++)Quad(Bell(i,a,h),Bell(i+1,a,h),Bell(i+1,b,top),Bell(i,b,top),tone);
    }
    Cast(7,42,7,44,0xedc36a);
    Cast(7,44,4,48,0xaa803b);
    Cast(4,48,3,53,0xc39649);
    Cast(3,53,.8f,55,0xe3b963);
    Block(x,63,z,28,3,25,0x665c4d);
    // Hipped slate spire, with a short copper finial.
    for(int i=0;i<4;i++){
      Vector3 Corner(int k,float r,float y) => new Vector3(x+(k%4<2?-r:r),y,z+(k%4==0||k%4==3?-r:r));
      Quad(Corner(i,14,64),Corner(i+1,14,64),Corner(i+1,1.5f,84),Corner(i,1.5f,84),i%2==0?0x415568:0x566c75);
    }
    Block(x,87,z,2,10,2,0xc8ab6c);
    Block(x,88,z,9,2,2,0xe4bf77);
  }

  public static void Chapel(out byte[] stone,out int[] walls,out byte[] tiles,out int[] gable)
  {
    var shell=new GunDetail();
    shell.Block(0,2,0,78,5,64,0x766e61);
    shell.Block(0,12,26,72,23,7,0x908675);
    shell.Block(0,12,-24,70,24,6,0xa39279);
    shell.Block(0,11,-28,16,17,3,0x4b392b);
    shell.Block(0,11,-30,1.4f,17,1,0x322819);
    shell.Arch(0,13,-31,8,3,4);
    shell.Block(0,9,0,67,2,48,0x211f1c);
    for(int s=-1;s<=1;s+=2){
      shell.Block(33*s,13,0,7,25,57,0xb5aa94);
      shell.Block(31*s,22,0,10,4,58,0xd1bd9c);
      shell.Block(33*s,13,-27,8,26,9,0xd8c6a8);
      shell.Block(29*s,11,-30,4,18,6,0x958976);
      shell.Block(20*s,12,-28,8,13,2,0x36464d);
      shell.Block(20*s,13,-29,1,14,2,0xd6b68a);
      shell.Arch(20*s,14,-30,4,2,3);
      shell.Block(17*s,17,6*s,24,3,4,0x493b31);
      shell.Block(10*s,14,0,3,3,44,0x47352b);
      shell.Block(22*s,19,-16*s,13,4,9,0x635644);
    }
    shell.Belfry();
    stone=shell.stream.ToArray();
    walls=shell.indices.ToArray();

    var roof=new GunDetail();
    roof.Block(0,23,0,56,2,48,0x79715c);
    // The hearth sits behind this arch. Its sill and jambs are outside
    // the sprayer's full 118 degree traverse and the gunner's sightline.
    roof.Arch(0,34,-25.5f,18,3,2);
    roof.Block(0,25,-21,40,3,5,0xc8b897);
    for(int s=-1;s<=1;s+=2){
      roof.Block(26*s,32,-20,16,16,5,0xa8987b);
      roof.Block(20*s,34,-23,6,3,6,0xe9cea0);
      roof.Block(32*s,33,-7,6,22,25,0xbdb198);
      roof.Block(32*s,45,-7,9,3,26,0x566475);
    }
    // Narrow pitched nave behind the open battery, leaving the ruined
    // central bay visible when the upper masonry and tiles fall away.
    roof.Block(9,28,19,47,10,21,0x978974);
    for(int s=-1;s<=1;s+=2){
      var ridge=new Vector3(9,49,7);
      var eave=new Vector3(9+s*26,32,7);
      var span=new Vector3(0,0,26);
      var u=(ridge-eave)*.5f;
      var normal=new Vector3(s*17,26,0).normalized;
      var p=(ridge+eave+span)*.5f;
      roof.Sides(p,normal,u*s,span*.5f,s<0?0x596d7a:0x425768);
      roof.Sides(p,u,span*.5f*s,normal,0x353f47);
      roof.Sides(p,span*.5f,normal,u*s,0x6c7270);
      for(int j=1;j<=4;j++){
        var tile=eave+(ridge-eave)*(j*.2f);
        roof.Block(tile.x,tile.y+1,20,1.5f,1.2f,26,0x6b7c80);
      }
    }
    roof.Block(9,50,20,3,3,27,0x9e946f);
    tiles=roof.stream.ToArray();
    gable=roof.indices.ToArray();
  }

  // Tapered steel pipe along local +Z. Its front rim is the traverse pivot.
  void Tube(float z,float end,float radius,float rear,int color)
  {
    Vector3 Rim(int i,float r,float d)
    {
      double a=i*Math.PI/6;
      return new Vector3((float)Math.Sin(a)*r,(float)Math.Cos(a)*r,d);
    }
    for(int i=0;i<12;i++)
      Quad(Rim(i,radius,z),Rim(i,rear,end),Rim(i+1,rear,end),Rim(i+1,radius,z),color);
  }

  public static void Searchlight(string part,ref Vector3 position,ref byte[] vertices,ref int[] triangles)
  {
    var light=new GunDetail();
    if(part=="body"){
      light.Block(0,2,0,46,5,39,0x544f40);
      light.Block(0,5,0,35,3,33,0x333b36);
      light.Block(0,9,0,22,8,22,0x546357);
      for(int side=-1;side<=1;side+=2){
        light.Block(side*18,6,12,8,8,13,0x62604b);
        light.Block(side*18,10,12,9,1,14,0x898368);
        light.Block(side*18,10,12,3,1.5f,15,0x384339);
      }
    }else{
      position=new Vector3(0,24,0);
      light.Block(0,-11,0,36,4,13,0x455248);
      for(int side=-1;side<=1;side+=2){
        light.Block(side*16,-5,0,4,17,8,0x637063);
        light.Block(side*18,0,0,3,6,6,0x393f38);
      }
      light.Tube(-14,-11,14,14,0x35403c);
      light.Tube(-11,9,13,13,0x697366);
      light.Tube(9,13,13,7,0x484f45);
      light.Tube(13,13,7,0,0x363c31);
      light.Tube(-14,-14,0,12,0xfff8d1);
      light.Tube(-14,-14,12,0,0xfff8d1);
      for(int i=-2;i<=2;i++)
        light.Block(0,i*4,-14.2f,22-Mathf.Abs(i)*2,.7f,1,0x8e9177);
    }
    vertices=light.stream.ToArray();
    triangles=light.indices.ToArray();
  }

  void Projector(bool rocket)
  {
    Tube(0,0,3.8f,5.2f,0xd5a752);
    Tube(0,3,5.2f,5.2f,rocket?0x9b552b:0xc44e20);
    Tube(3,3,.25f,4.9f,0x181a18);
    Tube(3,24,4.5f,4.5f,rocket?0x7e854e:0x67736f);
    Tube(5,7,5,5,0x2d322c);
    Tube(14,16,5,5,0x32382c);
    Tube(24,28,4.5f,6,0x444b44);
    Tube(28,28,6,.1f,0x1d2320);
    Block(0,-8,13,5,11,5,0x393f36);
    Block(0,-13,13,12,2,12,0x454942);
    Block(0,4.5f,10,1.5f,3,3,0x282c29);
    if(!rocket){
      Tube(9,12,4.9f,4.9f,0xbc6132);
      Block(-5,-6,21,2,13,3,0x373b32);
    }
  }

  public static void Weapon(string key,string part,ref Vector3 position,ref byte[] vertices,ref int[] triangles)
  {
    if(key=="longGun"){
      var battery=new GunDetail();
      battery.stream.Write(vertices,0,vertices.Length);
      battery.indices.AddRange(triangles);
      for(int side=-1;side<=1;side+=2){
        battery.Block(side*5.5f,14.3f,-64,4.6f,4.6f,26,0x484f48);
        battery.Block(side*5.5f,14.3f,-75,6,6,6,0x303833);
        battery.Block(side*5.5f,14.3f,-69,5,5,2,0xc1ad76);
        battery.Block(side*14,11,-14,13,19,3,0x655f4f);
      }
      vertices=battery.stream.ToArray();
      triangles=battery.indices.ToArray();
      return;
    }
    if(key!="burner" && key!="twinMG" && key!="roofRocket")return;
    var gun=new GunDetail();
    if(part=="loadedRocket"){
      gun.Tube(-6,1,.15f,3.7f,0xe1622d);
      gun.Tube(1,3,3.7f,3.7f,0xf1cc7f);
    }else if(key=="twinMG"){
      // A translation along the camera ray lifts the twin barrels onto the
      // roof without shifting either projected muzzle by a single pixel.
      position+=new Vector3(0,20,-10/.8660254f);
      gun.stream.Write(vertices,0,vertices.Length);
      gun.indices.AddRange(triangles);
      for(int s=-1;s<=1;s+=2){
        gun.Block(s*14,17,-6,8,6,10,0x575d4b);
        gun.Block(s*13,21,-5,11,2,14,0x8b906d);
        gun.Block(s*10,22,-6,2,1,12,0xa9a888);
      }
      gun.Block(0,20,-9,18,3,7,0x61684f);
    }else{
      position=new Vector3(0,38,-19/.8660254f);
      gun.Projector(key=="roofRocket");
    }
    vertices=gun.stream.ToArray();
    triangles=gun.indices.ToArray();
  }

  // Partition complete baked primitives, including the machine gunner's
  // sleeves. Keep unfamiliar replacement meshes intact instead of doubling
  // the crew. The original gun vertices and muzzle sockets never move.
  public static bool Crew(string key,byte[] vertices,ref int[] triangles,out byte[] people,out int[] faces)
  {
    people=null; faces=null;
    bool single=key=="twinMG" || key=="fieldMG" || key=="vacantMG";
    int expected=single?940:key=="fort"||key=="longGun"?1108:key=="director"?1184:key=="burner"?304:key=="roofRocket"?216:0;
    if(expected==0 || vertices.Length!=expected*Stride)return false;
    var crew=new GunDetail();
    if(key=="burner" || key=="roofRocket")crew.NozzleOperator();
    else
    {
      var remap=new int[expected];
      void Transfer(int first,int count)
      {
        int start=(int)crew.stream.Position/Stride;
        crew.stream.Write(vertices,first*Stride,count*Stride);
        for(int j=0;j<count;j++)remap[first+j]=start+j+1;
      }
      if(single){Transfer(64,180); Transfer(268,24); Transfer(616,24);}
      else {Transfer(188,180); Transfer(648,180);}
      var metal=new List<int>(triangles.Length);
      for(int i=0;i<triangles.Length;i+=3)
      {
        int a=remap[triangles[i]],b=remap[triangles[i+1]],c=remap[triangles[i+2]];
        if(a==0 && b==0 && c==0)
        {
          metal.Add(triangles[i]);metal.Add(triangles[i+1]);metal.Add(triangles[i+2]);
        }
        else if(a>0 && b>0 && c>0)
        {
          crew.indices.Add(a-1);crew.indices.Add(b-1);crew.indices.Add(c-1);
        }
        else return false;
      }
      triangles=metal.ToArray();
      for(int side=-1;side<=1;side+=2)
      {
        if(single)crew.Block(side*4,11,12,1.5f,6,9,0x9e895f);
        else
        {
          crew.Block(side*16.5f,16,1,3,4,9,0x656d50);
          crew.Block(side*16.5f,16,-3,2.5f,3,3,0x9e815e);
          crew.Block(side*13,18,5,2,4,9,0x94845f);
        }
      }
    }
    // Kneeling ammunition handler at the belt feed or launch tube.
    if((single && key!="vacantMG") || key=="roofRocket"){
      var loader=new GunDetail();
      loader.NozzleOperator();
      int offset=(int)crew.stream.Position/Stride;
      var data=loader.stream.ToArray();
      using(var r=new BinaryReader(new MemoryStream(data))){
        for(int i=0;i<data.Length/Stride;i++){
          var point=new Vector3(r.ReadSingle()-24,r.ReadSingle()+(single?13:0),r.ReadSingle()-4);
          var normal=new Vector3(r.ReadSingle(),r.ReadSingle(),r.ReadSingle());
          int rgb=(r.ReadByte()<<16)|(r.ReadByte()<<8)|r.ReadByte();
          r.ReadByte();r.ReadSingle();r.ReadSingle();
          crew.Vertex(point,normal,rgb);
        }
      }
      foreach(int index in loader.indices)crew.indices.Add(offset+index);
      crew.Block(-10,single?12:-2,6,9,3,4,0xa48954);
    }
    people=crew.stream.ToArray();
    faces=crew.indices.ToArray();
    return true;
  }

  // Riflemen use the same vertex stream and scale as the fixed gun crews.
  // The upper body pivots at the belt. The muzzle is 18 forward, 18 high.
  public static void Rifleman(string part,out byte[] vertices,out int[] triangles)
  {
    var man=new GunDetail();
    if(part=="body")man.RifleTeamKit();
    else if(part=="leftStep" || part=="rightStep"){
      man.Block(0,-2,0,3.8f,6,4.5f,0x535941);
      man.Block(part=="leftStep"?-1.8f:1.8f,-2,0,1,3,3,0x736e52);
    }else{
      man.Block(0,-1.5f,0,3.4f,4.6f,3.7f,0x585943);
      man.Block(0,-2.5f,0,3.6f,2,4,0x786848);
      man.Block(0,-4,-1,3.7f,2.4f,6,0x302b23);
    }
    vertices=man.stream.ToArray();
    triangles=man.indices.ToArray();
  }

  void RifleTeamKit()
  {
    // Field tunic, belt, canvas pack, blanket roll, webbing and pouches.
    Block(0,4,0,8,10,5,0x697553);
    Block(0,1,0,9,1.8f,6,0x473821);
    Block(0,5,3.5f,7,7,3.4f,0x766344);
    Block(0,8.5f,3.8f,10,2.4f,3.6f,0x928366);
    for(int side=-1;side<=1;side+=2){
      Block(side*2.7f,8.6f,3.8f,1,2.6f,4,0x423722);
      Block(side*2.7f,5.2f,-2.5f,1.1f,8.3f,1.1f,0xbaa16a);
      Block(side*2.7f,1.5f,-3.3f,3,2.6f,1.8f,0x77603e);
    }
    Block(0,11,-1,5.3f,5,5.6f,0xc99b71);
    Block(0,11,-3.8f,1.1f,1.2f,1.1f,0xb6835e);
    // Rolled brim, flared skirt and tapered crown of a pressed steel helmet.
    Vector3 Rim(int i,float r,float y){
      double a=i*Math.PI/5;
      return new Vector3((float)Math.Sin(a)*r,y,(float)Math.Cos(a)*r*1.1f-1);
    }
    for(int i=0;i<10;i++){
      Quad(Rim(i,4.2f,12),Rim(i+1,4.2f,12),Rim(i+1,4.2f,12.7f),Rim(i,4.2f,12.7f),0x292d27);
      Quad(Rim(i,4.2f,12.7f),Rim(i+1,4.2f,12.7f),Rim(i+1,3.5f,13.5f),Rim(i,3.5f,13.5f),0x858b76);
      Quad(Rim(i,3.5f,13.5f),Rim(i+1,3.5f,13.5f),Rim(i+1,2.5f,15.5f),Rim(i,2.5f,15.5f),0x616956);
    }
    for(int i=1;i<9;i+=2)
      Quad(Rim(0,2.5f,15.5f),Rim(i,2.5f,15.5f),Rim(i+1,2.5f,15.5f),Rim(i+2,2.5f,15.5f),0x899077);
    // The off hand supports the fore-end, the trigger hand stays near the stock.
    for(int side=-1;side<=1;side+=2){
      float reach=side<0?9:5;
      Block(side*4.6f,7,-reach*.5f,3.5f,3.7f,reach+2,0x717e5b);
      Block(side*3.5f,7, -reach,4,3,3,0x83886a);
      Block(side*1.4f,7.5f,-reach,2.5f,2.2f,2.5f,0xc29264);
    }
    Block(0,8,-6,2.1f,2.5f,9,0x794627);
    Block(0,8.6f,-7,1.6f,1.8f,7,0x383d38);
    Block(0,8,-13.5f,1.5f,1.5f,8,0x282e2c);
    Block(0,8,-17,2,2,2,0x444640);
    Block(0,9.3f,-15,1,1.6f,1,0x808877);
  }

  void NozzleOperator()
  {
    // Kneel beside the pivot, left hand on the front grip. Keep the
    // helmet offset from the tube so both silhouettes read from above.
    Block(9,-3,16,8,10,6,0x606d4c);
    Block(9,-2,19,7,7,3,0x857442);
    Block(9,-6,16,9,2,7,0x433e2a);
    Block(9,3,15,5,5,5,0xbf926d);
    Block(6,-1,11,3,3,10,0x71815d);
    Block(5,-1,6,3,3,3,0xc0996f);
    Block(13,-1,13,3,3,7,0x71815d);
    Block(10,-1,10,6,3,3,0xb89471);
    for(int s=-1;s<=1;s+=2){
      Block(9+s*2.5f,-1,16,1.3f,6,6.5f,0xb8a478);
      Block(9+s*2.5f,-8,16+s*2,4,5,8,0x505941);
      Block(9+s*2.5f,-11,16+s*5,4,5,4,0x4e5842);
      Block(9+s*2.5f,-13,16+s*6,4,2,6,0x312e29);
    }
    // Flared steel helmet with a separate rolled rim.
    Vector3 Ring(int i,float radius,float height)
    {
      double a=i*Math.PI/4;
      return new Vector3(9+(float)Math.Sin(a)*radius,height-7,15+(float)Math.Cos(a)*radius);
    }
    for(int i=0;i<8;i++)
    {
      Quad(Ring(i,4,11),Ring(i+1,4,11),Ring(i+1,4,12),Ring(i,4,12),0x333632);
      Quad(Ring(i,4,12),Ring(i+1,4,12),Ring(i+1,2.6f,14.5f),Ring(i,2.6f,14.5f),0x717967);
    }
    for(int i=1;i<7;i+=2)Quad(Ring(0,2.6f,14.5f),Ring(i,2.6f,14.5f),
      Ring(i+1,2.6f,14.5f),Ring(i+2,2.6f,14.5f),0x79816d);
  }
}
