using System;
using UnityEngine;

// Isolated mission 1 replay only. Inspect the mesh actually submitted to Metal.
public static class WorldCheck {
  static void Require(bool ok,string message) {
    if(!ok) throw new InvalidOperationException("World check: "+message);
  }

  static bool Same(Color32 a,Color32 b) => a.r==b.r && a.g==b.g && a.b==b.b && a.a==b.a;

  public static void CheckSections(FlightWorld world) {
    int count=0;
    foreach(var filter in world.GetComponentsInChildren<MeshFilter>()){
      var mesh=filter.sharedMesh;
      if(!mesh||!mesh.name.StartsWith("Ground "))continue;
      var bounds=mesh.bounds;
      var points=mesh.vertices;
      for(int j=0;j<points.Length;j++)
        if(!bounds.Contains(points[j]))throw new InvalidOperationException($"Culled {mesh.name} {points[j]} outside {bounds}");
      count++;
    }
    Require(count==10,"route sections");
  }

  public static void Run(FlightWorld world) {
    Require(Array.IndexOf(Environment.GetCommandLineArgs(),"-flightCheck")>=0,"test mode required");
    Mesh ground=null;
    MeshFilter fragments=null;
    foreach(var filter in world.GetComponentsInChildren<MeshFilter>())
      if(filter.name=="Shattered masonry and timber")fragments=filter;
    Require(fragments!=null,"debris mesh missing");
    var fragmentRenderer=fragments.GetComponent<MeshRenderer>();
    var effects=world.effects;
    var damageSound=world.damageSound;
    string sound=null;
    foreach(var filter in world.GetComponentsInChildren<MeshFilter>())
      if(filter.name=="Ground 0" && filter.GetComponent<MeshRenderer>().enabled) ground=filter.sharedMesh;
    Require(ground!=null,"opening sector missing");
    var clean=ground.vertices;
    var colors=ground.colors32;
    // A three-hit house on the west bank, then a tree south of the road.
    const int first=11045,end=11345,tree=16475;
    Require(clean.Length>tree+5 && colors[first].a==1 && colors[tree].a>=16 && colors[tree].a<96,"route fixture");
    try {
      world.effects=null;
      world.damageSound=(name,size,x)=>sound=name;
      for(int hit=1;hit<=3;hit++) {
        sound=null;
        world.Blast(-238.581f,389.847f,0,12,"strafe");
        Require(sound==(hit==3?"chain":"hit"),"building sound");
        world.Draw(0,0);
        var pos=ground.vertices;
        var tint=ground.colors32;
        int dents=0;
        for(int i=0;i<pos.Length;i++) {
          if(i<first || i>=end) {
            Require(pos[i]==clean[i] && Same(tint[i],colors[i]),"stray geometry write");
            continue;
          }
          Require(tint[i].a==(hit<3?1:2),"collapse threshold");
          if(pos[i].y<clean[i].y && !Same(tint[i],colors[i])) dents++;
        }
        Require(dents>0,"unchanged house");
      }
      Require(fragmentRenderer.enabled,"missing fragments");
      var chips=fragments.sharedMesh;
      var point=chips.vertices[0];
      world.Draw(0,.15f);
      Require(chips.vertices[0].y>point.y,"fragment flight");
      world.Draw(0,1.25f);
      var settled=chips.vertices[0];
      world.Draw(8,1.5f);
      Require(Mathf.Abs(chips.vertices[0].z-settled.z+8/.8660254f)<.002f,"fragment map drift");
      world.Draw(0,1.6f);
      world.Blast(-55.469f,459.337f,0,220,"blast");
      world.Draw(0,0);
      var fallen=ground.vertices;
      Require(fallen[tree].y<clean[tree].y && ground.colors32[tree].g<colors[tree].g,"canopy shock");
      world.Blast(-55.469f,459.337f,0,220,"blast");
      world.Draw(0,0);
      Require(ground.vertices[tree]==fallen[tree],"tree drift");
    } finally {
      world.effects=effects;
      world.damageSound=damageSound;
      world.Draw(10240,0);
      world.Draw(0,0);
    }
    Require(!fragmentRenderer.enabled,"debris on replay");
    var restored=ground.vertices;
    var restoredTint=ground.colors32;
    for(int i=0;i<clean.Length;i++)
      Require(restored[i]==clean[i] && Same(restoredTint[i],colors[i]),"sector reset");
    Debug.Log("NATIVE_WORLD_OK house, collapse, impact sound, adjacent spans, canopy, repeat blast, airborne debris, settling, reset");
  }
}
