using UnityEngine;

public sealed partial class Sortie {
  bool assaultSelected;
  static readonly string[] medalTitles={"无伤","零投弹","双拆","精准两击","擦弹五次","强袭无救援"};
  static string MedalNames(int mask){
    string result="";
    for(int i=0;i<medalTitles.Length;i++)if((mask&(1<<i))!=0)
      result+=(result.Length>0?" · ":"")+medalTitles[i];
    return result;
  }

  // Route notes connect each sortie to the next, without promising outcomes.
  static readonly string[] dispatches={
    "河谷是唯一的补给线。赶在重型轰炸机抵达前穿过村庄。",
    "车队绕进松林。守住山口，给侦察机留一条回家的路。",
    "农田深处藏着一座机场。林线尽头就是他们的跑道。",
    "闸门挡住了补给船。沿着水道找到重炮的射击死角。",
    "煤烟遮住了高架线。找到装甲平台，切断矿区的输送线。",
    "专列就要进站。铁路边的信号站能迫使它减速。",
    "信标船最后一次发报来自河口。别让雾吞掉护航机。",
    "海湾出口已被布雷。给扫雷船打开一条进港通道。",
    "暮色里的灯火来自防波堤。外海还有人等着领航。",
    "电台藏在群礁背面。低空穿过西侧水道，寻找天线。",
    "航道被暴雨封锁。云层撕开的瞬间，看清突入的巡航机。",
    "前哨失去联络。沿着雪地的履带印找到重炮阵地。",
    "冰层正在开裂。沿着碎冰航迹追上敌军的破冰舰。",
    "索道尽头是火控站。穿过雪线，掩护山下的撤离队。",
    "钟声响过，整条街区陷入黑暗。沿铁轨寻找供电专列。",
    "最后一批渡船即将离岸。抢在浮堡之前飞抵河口。",
    "红瓦下还有居民。认准城防炮位，给石桥留下通路。",
    "林间跑道发来微弱电波。击破侦察节点，结束静默。",
    "船厂在转移装甲舰。利用堤岸掩护，先拆掉它的舷炮。",
    "飞艇穿过云海直奔机场。别让它赶在机队之前到达。",
    "天亮前只有一次机会。破坏油库限制机动，或切断通信压制炮火。",
    "最后一支车队驶过旧城。守住撤离走廊，把所有人带回家。"
  };
  void PilotRecord(){
    int medals=0,stars=0,cleared=0;
    foreach(var job in menu.jobs){
      stars+=job.stars;
      if(job.stars>0)cleared++;
      for(int mask=job.medals;mask>0;mask>>=1)medals+=mask&1;
    }
    string rank=stars>=66?"联队长":stars>=45?"中队长":stars>=24?"上尉":stars>=9?"中尉":cleared>0?"少尉":"飞行学员";
    Box(126,724,473,1,Rgb(0xbdd8dd,.28f));
    Letter(127,736,483,32,rank+"    /    "+menu.chapters[selected.chapter]+"     ·     勋章  "+medals+" / 132",17,gold,true);
  }

  void OrderStrip(Mission m,bool locked,bool practice,bool attack){
    if(!locked){
      if(Tab(744,258,146,42,"首领训练 ›",18,cloud,ink)){Launch(m.id,5);return;}
      if(!practice&&Tab(902,258,156,42,attack?"✓ 强袭行动":"强袭行动",18,attack?ink:gold,attack?gold:ink,menu.index!=3))
        assaultSelected=!assaultSelected;
    }
    Box(744,312,714,62,Rgb(0x05141e,.82f));
    Box(744,312,3,62,attack?gold:sea);
    Text(759,315,695,27,dispatches[m.id-1],16,cloud);
    string order=attack?m.operation+"  /  "+m.tactic+"  ·  首领反击「"+m.gambit+"」":
      locked?"侦察报告  /  航线尚未开放":practice?"自由练习和首领训练均不计入战绩":"首领训练不计战绩    ·    强袭行动可削弱首领首击或夺取空投";
    Text(759,342,695,27,order,16,attack?gold:sea,true);
    if(m.medals!=0||m.chain>0){
      Text(761,801,689,31,"最高连击 "+m.chain+"    "+MedalNames(m.medals),16,gold);
    }
  }

  static readonly string[] bombOrders={
    "楼顶火箭兵 · 现在可投弹",
    "窗口喷火器 · 现在可投弹",
    "双联机枪楼 · 现在可投弹"
  };
  static readonly string[] gunOrders={
    "楼顶火箭兵 · 发射前扫射屋顶",
    "窗口喷火器 · 横移扫射屋顶",
    "双联机枪楼 · 横移躲开点射"
  };
  static int EmplacementIndex(in Actor unit){
    if(unit.hp<=0||unit.y<0||unit.y>700||unit.roofBroken||unit.suppressed)return -1;
    if(unit.model=="roofRocket"&&!unit.fired)return 0;
    if(unit.model=="burner"&&(unit.jet.reach>0||unit.y<148))return 1;
    return unit.model=="twinMG"?2:-1;
  }
  static string FlightOrder(FlightFrame f){
    // Replace only a matching identification, never a lock, an active flame lane or an order.
    string order=f.message;
    if(!f.assault||f.boss||f.status!="playing")return order;
    int match=order=="屋顶火箭 · 横移或投弹摧毁"?0:order=="窗口喷火 · 横移或投弹摧毁"?1:
      order=="机枪楼 · 横移避开点射"?2:-1;
    if(match<0&&!string.IsNullOrEmpty(order))return order;
    bool ready=f.player.bombs>0&&(f.bombs==null||f.bombs.Length==0)&&f.warnings.Length==0;
    if(!ready)return match<0?order:gunOrders[match];
    foreach(var unit in f.units){
      if(!unit.@lock||unit.jet.active)continue;
      int index=EmplacementIndex(unit);
      if(index>=0&&(match<0||match==index))return bombOrders[index];
    }
    return match<0?order:gunOrders[match];
  }

  int streak=-1,nearMiss=-1,precise=-1;
  string runningScore;
  void FlightIntel(FlightFrame f,float centre,float top,float width){
    if(f.assault){
      if(streak!=f.chain||nearMiss!=f.graze||precise!=f.precision){
        streak=f.chain;nearMiss=f.graze;precise=f.precision;
        runningScore="强袭   × "+streak+"    擦弹 "+nearMiss+"    精准 "+precise;
      }
      Letter(centre<500?1252:48,centre<500?100:196,340,26,runningScore,16,gold,true);
    }
    if(f.boss&&lastBoss.capacity>0){
      for(int i=0;i<2;i++){
        float x=centre+(i==0?-115:7);
        int hp=i==0?lastBoss.port:lastBoss.starboard;
        Box(x,top+94,108,23,panel);
        Text(x+4,top+94,46,22,i==0?"左炮":"右炮",14,hp>0?cloud:sea,true);
        if(hp>0){
          Box(x+42,top+103,58,6,Rgb(0x405261));
          Box(x+42,top+103,58*Mathf.Clamp01((float)hp/lastBoss.capacity),6,gold);
        }else Text(x+42,top+94,60,22,"已摧毁",14,sea);
      }
    }
    if(callIndex<0||f.time>=callEnd)return;
    float edge=radioRight?1070:48;
    float y=740;
    foreach(var w in f.warnings){
      if(w.kind!="sweep"&&w.kind!="zone"&&w.kind!="line"&&w.kind!="fuse")continue;
      float left=800+(w.x-w.rx)*1.125f,right=800+(w.x+w.rx)*1.125f;
      if(left>edge+492||right<edge-12)continue;
      float low=(w.y-w.ry)*1.125f-12,high=(w.y+w.ry)*1.125f+12;
      if(high>=y&&low<=y+47)y=low-47;
    }
    if(y<365)return;
    Box(edge,y,480,47,Rgb(0x03131e,.81f));
    Box(edge,y,3,47,sea);
    Text(edge+14,y,88,47,operators[callIndex/10],17,sea,true);
    Text(edge+104,y,373,47,transmission,17,cloud,true);
  }
}
