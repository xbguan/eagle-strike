using UnityEngine;

public sealed partial class Sortie {
  const float OpeningDuration=3.15f;
  float openingTime=-1;
  bool openingSkipped;

  float OpeningEase(float start,float end){
    return Mathf.SmoothStep(0,1,(openingTime-start)/(end-start));
  }

  void StartOpening(){
    ThemeTexture("Emblem");
    openingTime=0;
    sound.Levels(0,0);
    sound.Opening();
    Preview();
  }

  void AdvanceOpening(float dt,bool skip){
    float previous=openingTime;
    openingTime+=Mathf.Min(.08f,dt);
    if(skip||openingTime>=OpeningDuration){openingSkipped=skip;EndOpening();return;}
    if(previous<.54f&&openingTime>=.54f)sound.Play("runway",1,-240);
    float gain=OpeningEase(0,.42f)*(1-OpeningEase(2.25f,OpeningDuration));
    sound.Levels(.2f*musicLevel*OpeningEase(0,1.13f),.2f*effectsLevel*gain);
    sound.Draw(openingTime,false,.5f*(1-OpeningEase(.65f,2.44f)));
    Preview();
  }

  void EndOpening(){
    openingTime=-1;
    sound.Menu(0);
    ApplyLevels();
    Preview();
  }

  // Dolly past the lead. All offsets decay to the current live briefing
  // pose, including its idle motion, without swapping models or cameras.
  void OpeningPose(ref float distance){
    float approach=1-OpeningEase(0,2.42f);
    float pass=Mathf.Sin(Mathf.PI*OpeningEase(.05f,2.56f));
    float drift=1-OpeningEase(.48f,2.81f);
    var lens=cam.transform;
    distance=Mathf.Lerp(distance,0,approach);
    hero.transform.position+=lens.right*(-585*approach)+lens.up*(-353*approach+39*pass)
      -lens.forward*(160*approach+155*pass);
    hero.transform.rotation*=Quaternion.Euler(5*pass,-10*approach,-41*pass);
    for(int i=0;i<formation.Length;i++){
      float trail=1-OpeningEase(.28f+.32f*i,2.36f+.33f*i);
      formation[i].transform.position-=(lens.right*(348+i*148)+lens.up*(252+i*70))*trail;
      formation[i].transform.rotation*=Quaternion.Euler(0,0,(i==0?27:-18)*trail);
    }
    cam.fieldOfView+=5*approach;
    lens.rotation*=Quaternion.Euler(0,0,-8*drift);
  }

  void OpeningGui(){
    if(Event.current.type!=EventType.Repaint)return;
    float reveal=OpeningEase(1.15f,2.5f);
    HomeBackdrop(reveal);
    float cloudPass=OpeningEase(0,2.16f);
    GUI.color=new Color(1,1,1,1-cloudPass);
    GUI.DrawTexture(new Rect(545-1240*cloudPass,-270+930*cloudPass,1570,720),mist);
    GUI.DrawTexture(new Rect(-475-780*cloudPass,124+850*cloudPass,1400,670),mist);
    GUI.color=Color.white;
    Box(0,0,1600,900,Rgb(0x061421,1-OpeningEase(0,.52f)));
    float matte=1-OpeningEase(2.18f,OpeningDuration);
    Box(0,0,1600,65*matte,ink);
    Box(0,900-65*matte,1600,65*matte,ink);
    float title=OpeningEase(1.46f,2.49f);
    Graphic("Emblem",85-62*(1-title),111+14*(1-title),547,224,title);
    float line=OpeningEase(1.27f,2.31f);
    Box(129+426*OpeningEase(2.45f,3.03f),348,426*line*(1-OpeningEase(2.45f,3.03f)),3,Rgb(0xffbd45,line));
    Text(1200,844,348,40,"按任意键或点击跳过",16,Rgb(0xd8e1e3,OpeningEase(.42f,.87f)*(1-OpeningEase(2,2.43f))),false,TextAnchor.MiddleRight);
    if(openingTime>2.63f){
      panelOpacity=OpeningEase(2.63f,OpeningDuration);
      HomeControls();
      panelOpacity=1;
    }
  }
}
