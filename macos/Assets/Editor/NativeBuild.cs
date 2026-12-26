using System;
using System.IO;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEngine;
using UnityEngine.Rendering;

public static class NativeBuild {
  public static void Smoke() {
    using(var r=new Rules("")) {
      if (r.Menu.jobs.Length!=22 || r.Menu.jobs[1].access!="locked") throw new Exception("Campaign access");
      r.Change(1,0);
      foreach (Mission job in r.Menu.jobs) {
        r.Start(job.id,0);
        for(int i=0;i<240;i++) r.Tick(1.0/60,100,600,false,0,0,true);
        if(Mathf.Abs(r.Frame.player.x-100)>1 || r.Frame.time<3.99f) throw new Exception(job.title);
      }
      foreach (int route in new[]{1,2,3}) {
        r.Start(1,route);
        r.Tick(1.0/60,0,650,true,0,0,false);
      }
      r.Change(3,0);
      using(var saved=new Rules(r.Save())) {
        if(saved.Menu.parts!=80 || saved.Menu.plane.gun!=11) throw new Exception("Persistence");
      }
    }
    Debug.Log("NATIVE_RULES_OK 22 missions, side, survival, daily, upgrade, persistence");
  }
  static void RunTool(string tool,string arguments) {
    var info=new System.Diagnostics.ProcessStartInfo(tool,arguments) {
      WorkingDirectory=Path.GetDirectoryName(Application.dataPath),
      UseShellExecute=false,RedirectStandardError=true
    };
    using(var process=System.Diagnostics.Process.Start(info)) {
      string errors=process.StandardError.ReadToEnd();
      process.WaitForExit();
      if(process.ExitCode!=0)throw new Exception(tool+" exited "+process.ExitCode+" "+errors);
    }
  }
  static void InstallPlugins(string app) {
    string plugins=Path.Combine(app,"Contents","PlugIns");
    Directory.CreateDirectory(plugins);
    string lib=Path.Combine(plugins,"libEagleRadio.dylib");
    RunTool("/usr/bin/clang","-fobjc-arc -fblocks -dynamiclib -O2 -arch x86_64 -arch arm64 "+
      "-mmacosx-version-min=12.0 -framework AVFoundation -framework Foundation -framework AVFAudio "+
      "-Wl,-install_name,@rpath/libEagleRadio.dylib Tools/audio/EagleRadio.m -o \""+lib+"\"");
    // Seal nested code before signing the outer app.
    RunTool("/usr/bin/codesign","--force --sign - --timestamp=none \""+lib+"\"");
    RunTool("/bin/bash","Tools/update/install.sh \""+app+"\"");
    RunTool("/usr/bin/codesign","--force --sign - --timestamp=none \""+app+"\"");
    RunTool("/usr/bin/codesign","--verify --deep --strict \""+app+"\"");
  }
  public static void Build() {
    Smoke();
    PlayerSettings.SetUseDefaultGraphicsAPIs(BuildTarget.StandaloneOSX,false);
    PlayerSettings.SetGraphicsAPIs(BuildTarget.StandaloneOSX,new[]{GraphicsDeviceType.Metal});
    PlayerSettings.SetApplicationIdentifier(UnityEditor.Build.NamedBuildTarget.Standalone,"com.reefstrike.eagle");
    string folder=Environment.GetEnvironmentVariable("EAGLE_BUILD_DIR");
    if(string.IsNullOrEmpty(folder))folder=Path.Combine(Path.GetTempPath(),"EagleStrike-"+Guid.NewGuid().ToString("N"));
    Directory.CreateDirectory(folder);
    var report=BuildPipeline.BuildPlayer(new BuildPlayerOptions {
      scenes=new[]{"Assets/Scenes/SampleScene.unity"},
      locationPathName=folder+"/Eagle Strike.app",target=BuildTarget.StandaloneOSX,options=BuildOptions.None
    });
    if(report.summary.result!=BuildResult.Succeeded) throw new Exception("Mac build "+report.summary.result);
    InstallPlugins(report.summary.outputPath);
    Debug.Log("NATIVE_BUILD_OK "+report.summary.totalSize+" "+report.summary.outputPath);
  }
}
