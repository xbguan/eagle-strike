// One entry per sector in flight order. Each pair of bars is heard over
// four successive roots. Percussion uses K (kick), S (snare), T (tom).
function cue(bpm,mode,lead,chords,phrase,rhythm,description) {
  return {bpm,mode,lead,chords,phrase,rhythm,description}
}

// The counterattack takes the first two bars after the boss loses half its hull.
// Low strings use scale degrees relative to the local bass. A dash leaves a gap.
// The two-bar instrumental answer supports the initial attack and its
// counterattack. The latter swaps the percussion pattern without changing BPM.
function sortie(title,pulse,scenes,finale,counter,instrument,answers,drive,coda) {
  return {pulse,scenes,boss:{title,...finale,counter,instrument,answers:answers.split(' '),drive,coda:coda?.split(' ')}}
}

export const arrangements = [
  // 01 · Valley
  sortie('重翼压境','115-1121',[
    cue(120,'minor','horn','1635','1..35.8. 6.535-21','K-S-K-TS','村口号角从低音跃向高八度，军鼓催动编队。'),
    cue(124,'minor','spiccato','6415','8-58-535 6.4-321-','K-T-S-K-','钟楼旁短弓反复敲出高低两声。'),
    cue(132,'harmonic','brass','1455','1.35-58. 4.68-657','K-SKK-S-','桥面上铜管先停半拍，再连续上冲。'),
    cue(136,'minor','cello','1765','15153-51 74752-75','KT-SKT-S','货场低弦分两组模仿车轮撞轨。'),
    cue(140,'harmonic','strings','6455','6.86-543 4.687.57','K-STK-SS','防线前弦乐收紧音程，末拍军鼓连击。')
  ],cue(152,'harmonic','brass','1625','1-15.878 6-65.327','K-TSKSKT','轰炸机压低机头，铜管把起飞号拆成急促的两次进攻。'),'8.5-3589 8-635.67',
    'horn','--5.3-21 1..-5.78','KTSK-SKK'),

  // 02 · Forest
  sortie('林下铁甲','11-125',[
    cue(118,'dorian','spiccato','1471','5.318. 6-4531','K--S-T','营地短弓轻跳，第二组重音落在军鼓上。'),
    cue(126,'dorian','strings','4735','4.6765 7.5452','K-TS-K','公路转弯处高弦连续回旋。'),
    cue(135,'minor','horn','4615','4-68.6 6-87.5','K-TSST','隘口圆号越过短促的战鼓。')
  ],cue(147,'phrygian','cello','1215','151-21 262-32','KTKKST','履带用两下重击压住低弦，小二度反复逼近。'),'1-2125 2-3236',
    'anvil','-1-15- 1-22--','KTKSTK'),

  // 03 · Fields
  sortie('双尾剪影','1-5152',[
    cue(130,'phrygian','cello','1215','1..21- 2-15..','K--T-K','麦浪低处传来小二度警讯，低弦分成两组三连音，号角只在远处应答。'),
    cue(138,'minor','spiccato','1615','151-85 686-53','K-TKS-','果林中两组跳弓交错咬住军鼓，最后一拍为截击留出空隙。'),
    cue(146,'harmonic','horn','1465','1.5-78 4.8-54','K-SKTK','跑道出现时圆号拉开五度，升导音提前引出双尾截击机的俯冲。')
  ],cue(158,'harmonic','strings','1615','875-18 653-57','KT-KKS','两次高弦俯冲之间留出短空拍，低铜管反向攀升。'),'8-1578 6-5789',
    'lowBrass','--1578 6-53-5','KKSTKT'),

  // 04 · Canal
  sortie('闸门震响','121-115',[
    cue(122,'phrygian','cello','1214','1.215.. 2.326.4','K-T-S--','磨坊水轮以两短一长的七拍转动。'),
    cue(131,'phrygian','spiccato','4121','4-54121 1-21531','K-S-K-T','堤岸上断奏在每组重音后挤入半拍。'),
    cue(140,'minor','brass','6455','6.48.65 4.65.25','K-SKTT-','船闸前铜管压低，战鼓连续敲响。')
  ],cue(148,'phrygian','brass','1241','1-21-51 2-32-62','KKSTK-S','炮台以两次低击起句，短促铜管逐级上移。'),'1.5121- 2.6232-',
    'lowBrass','-11-5.- 2.-2-65','KTKS-KT'),

  // 05 · Foundry
  sortie('钢板回震','11-51121',[
    cue(128,'harmonic','brass','1645','1.15-3.5 6.68-5.3','K-S-KT-S','窑区同音铜管跟着汽锤顿挫。'),
    cue(134,'minor','cello','7165','7474-521 1515-321','KKT-S-T-','煤场的低弦以双重拍回应起落的吊斗。'),
    cue(142,'harmonic','spiccato','4515','4-468654 5-578975','K-TSK-TS','装卸线上短弓逐级拱起，末尾急落。')
  ],cue(150,'harmonic','horn','1615','1.51-151 6.86-657','KK-TKSST','装甲平台的低音一再回到原位，圆号突然跃高。'),'151-318. 686-5687',
    'anvil','-15--5-1 6--661--','KKTSSKTK'),

  // 06 · Railway
  sortie('高速封锁','115-112-15',[
    cue(132,'minor','cello','1375','1.355.3135 3.577.5357','K-T-K-S-T-','矿区低弦用五拍模仿运矿车。'),
    cue(140,'minor','strings','7164','7.5375-357 8.5385-358','K-S-TK-S-T','弯道上每句提前半拍收起，再从高处折返。'),
    cue(146,'harmonic','spiccato','4655','46486-4846 68695-7578','KT-SKT-SKS','道岔前连续短弓与交替鼓点抢拍。')
  ],cue(158,'harmonic','brass','1715','15-1515-31 75-7575-27','KTSKK-TSKS','铁甲专列将五拍切成两段短冲和一段长冲。'),'158-531583 747-527475',
    'cello','--315--531 7-2-57-725','KKSTKSTK-T'),

  // 07 · Estuary
  sortie('雾中舷炮','1-5112',[
    cue(110,'dorian','horn','1734','1...5. 7.52-4','K--T-S','河口圆号拉长低音，背后保留前进的鼓点。'),
    cue(120,'dorian','reed','3417','3-5315 4-6426','K-TS-T','芦苇滩上木管从长音切成跳音。'),
    cue(130,'minor','strings','4165','4.6865 1.3585','K-ST-K','信号灯船上空的高弦逐句抬升。')
  ],cue(144,'minor','brass','1745','1.5-81 7.4-75','KKT-ST','巡洋舰左右交替开炮，短号令在每轮之间留出空拍。'),'1..585 7..524',
    'lowBrass','-5.-13 7..-27','K-SKTS'),

  // 08 · Bays
  sortie('雷区突围','1151-5112',[
    cue(121,'mixolydian','strings','1471','5..5389.. 4..6486.4','K--S-TK--','海湾入口三组三拍，长弦越过波峰。'),
    cue(130,'dorian','horn','1745','1.358-5.3 7.527-4.2','K-TS--KST','外海圆号在第二组末尾收住，军鼓接替。'),
    cue(138,'minor','spiccato','4615','468-86464 686-53685','K-STK-S-T','船坞外沿的短弓和底鼓错开重音。')
  ],cue(153,'harmonic','brass','1655','151-35875 686-87576','KTKS-TKSS','布雷母舰的号令用三连急击起步，最后一组下沉。'),'8-535-878 6-864-565',
    'horn','-51--358. 68-6.8-54','KSKTKK-ST'),

  // 09 · Harbor
  sortie('灯火停航','15211-',[
    cue(112,'minor','reed','1635','8...75 6.535.','K--S--','码头的木管缓慢滑落，低鼓保持三拍。'),
    cue(124,'minor','cello','4175','4.1641 1.5351','KT-S-T','防波堤处低弦用宽音程往返。'),
    cue(134,'harmonic','spiccato','6455','6-8685 4-6575','K-SSKT','夜航时短弓逐拍缩短休止。')
  ],cue(146,'harmonic','horn','1565','8.1-51 7.2-57','KSK-KT','哨戒舰的高低号声轮番起落，第三拍战鼓反击。'),'8-3185 5-2757',
    'chime','-8-51- 7-2-57','KTSTKS'),

  // 10 · Reef
  sortie('干扰源','112-151',[
    cue(127,'dorian','cello','1743','1-151-3 7-747-2','K-T-K-S','礁石间低弦反复发出短短信号。'),
    cue(135,'dorian','spiccato','4157','4-64654 1-53521','K-S-TKS','水道内断弓将信号接成长串。'),
    cue(144,'harmonic','horn','4515','4.6-874 5.7-985','KKT-S-T','电台上空号声逐级升高，强拍成对落下。')
  ],cue(157,'phrygian','spiccato','1214','1-12151 2-23262','KSK-TKS','母舰的电报码由相邻两音急切交替，战鼓打乱尾拍。'),'18-8512 29-9623',
    'horn','-1-511- 2-62--3','K-KSTKT'),

  // 11 · Storm
  sortie('穿过雷眼','111521',[
    cue(135,'harmonic','brass','1564','1.3587 5.2785','KT-STT','雨带里铜管在战鼓声中向上冲。'),
    cue(144,'phrygian','cello','1245','151261 262741','KKTKST','封锁线低弦连奏，小二度逼近重拍。'),
    cue(148,'harmonic','strings','6415','6..865 4.6875','K--SKT','云隙中拉长第一个高音，再俯冲回低音。')
  ],cue(162,'harmonic','brass','1455','185-35 486-57','KTSKKS','巡航机俯冲时铜管冲上八度，后半句由双重鼓推动。'),'8.5789 8.6546',
    'spiccato','-157-5 464-86','KTSSKK'),

  // 12 · Snow
  sortie('冻土震击','11211-51',[
    cue(116,'dorian','cello','1435','1.3.-5.3 4.6.-8.6','K--TK-S-','冻土农庄里每两拍留出一道空隙。'),
    cue(126,'dorian','spiccato','3417','3531-315 4642-426','K-TSK-S-','白桦林中短弓沿同一节奏向上移位。'),
    cue(136,'minor','strings','4765','4.64-864 7.57-975','K-S-KSTS','锯木场的高弦与切分军鼓反复交替。')
  ],cue(148,'phrygian','cello','1216','11-215.1 22-326.2','KK-STK-S','重炮先以两个同音踩实重拍，再用低弦持续施压。'),'1-155121 2-266232',
    'anvil','--1-2-15 2-26-2--','KTKTKSKT'),

  // 13 · Ice
  sortie('冰脊断裂','1-2151',[
    cue(112,'lydian','chime','1251','3..45. 6.92-5','K--K-S','浮冰上的钟琴保留升四级的长音，末拍军鼓打破平静。'),
    cue(124,'lydian','spiccato','2154','2-4624 1-4535','K-SK-T','冰面航路的短弓在四级音前刻意停顿。'),
    cue(134,'dorian','horn','4715','4.6864 7.5274','KT-SKT','破冰港短号从高处下沉，冰面下传来连鼓。')
  ],cue(146,'minor','brass','1642','1..181 6-6862','K-TKKS','破冰舰先用长低音压住节奏，再以三次齐奏撞开浮冰。'),'8-1513 6-8642',
    'chime','--58-1 6.-86-','KTKSST'),

  // 14 · Alpine
  sortie('山巅火网','151125',[
    cue(123,'harmonic','horn','1465','5.18.. 4.686.','K-T-S-','山脚圆号在第三拍拉开长音。'),
    cue(133,'harmonic','spiccato','6415','6-4868 4-6486','KTS-T-','索道上短弓交替爬升，战鼓从弱拍接入。'),
    cue(142,'minor','strings','7145','7.9754 8.9753','K-SKTS','观测台上高弦从九级音快速向下折返。')
  ],cue(154,'harmonic','horn','4515','4-4854 5-5975','K-KSST','火控站用两组向上攀升的短号锁住节拍。'),'86-468 97-579',
    'strings','-468-4 5-975-','KTSKST'),

  // 15 · Blackout
  sortie('午夜电弧','12151211-5',[
    cue(119,'phrygian','chime','1217','8...521.2. 2...621.21','K---TS-K-S','停电街区由一声钟鸣引出低半音回响。'),
    cue(130,'phrygian','cello','1412','151-315-31 414-641-64','K-TSK--TKS','水塔下低弦三音一组，隔拍向远处回荡。'),
    cue(142,'minor','spiccato','7165','747-527475 151-351535','KSK-TK-SKT','车站的短弓模仿并排行驶的轮轴。')
  ],cue(152,'phrygian','brass','2125','262-621215 151-512125','KTKST-KSKS','电力专列两组三音交错，后四音连续撞向下一拍。'),'2.626-2326 1.515-1215',
    'cello','-2--26-265 1-15--5-15','KKTSKSTSKT'),

  // 16 · Delta
  sortie('水上堡垒','11-512',[
    cue(123,'minor','reed','1364','3.15.3 5.37.5','K--ST-','支流汇合时两组三连木管此起彼伏。'),
    cue(132,'minor','spiccato','4175','414-64 151-35','K-TSKS','栈桥上断奏跳回低音，军鼓把两段接起来。'),
    cue(142,'dorian','horn','1465','1.5686 4.6854','KSTK-S','疏散水道里的圆号逐拍上行。')
  ],cue(154,'harmonic','brass','1465','1-8581 4-8684','KKTSKT','浮动要塞的两翼以宽音程对答，低鼓连续压拍。'),'851-35 864-68',
    'lowBrass','-51-35 4.-864','KTKSTK'),

  // 17 · City
  sortie('街垒反击','151112-1',[
    cue(128,'harmonic','brass','1465','5..18.75 4..68.64','K-S-T-KS','坡路上铜管拖长首拍，切分后向上突进。'),
    cue(136,'harmonic','strings','4615','4.68-864 6.86-537','K-TSS-KT','市场穹顶下两次回旋的高弦留下短暂回声。'),
    cue(146,'minor','spiccato','1745','135831-5 752475-2','KST-KSKT','石桥上的短弓沿两侧交错进入。')
  ],cue(156,'harmonic','brass','4155','4-48-684 1-18-578','KSKKT-SS','城防炮口轮番发亮，铜管在两个休止之间蓄力。'),'4.68-846 1.58-853',
    'cello','-486-486 15-83-51','KKSTKS-T'),

  // 18 · Radar
  sortie('回旋频带','1-12115',[
    cue(132,'minor','cello','1634','1-35.-1 6-35.61','K-S-T-K','壕沟里的低弦只发出半截信号。'),
    cue(142,'minor','spiccato','4175','4-68464 1-35853','KT-SK-S','跑道两侧的断弓补上信号缺口。'),
    cue(148,'harmonic','chime','6415','68-6586 46-8757','K-SKSTS','雷达旋转时钟琴往复扫描同一音域。')
  ],cue(162,'phrygian','spiccato','1215','1-21-85 2-32-96','K-TK-TS','圆盘转动时高弦泛音左右应答，七拍低弦用半音交替逼近。'),'851-215 962-326',
    'strings','-158-51 2-629-6','KKSTKTS'),

  // 19 · Port
  sortie('破阵舰首','1151211-',[
    cue(126,'mixolydian','brass','1745','1..5-8.5 7..4-7.5','K-STK--T','仓区的号令下移一级，回到海战主题。'),
    cue(134,'dorian','cello','4176','4146-414 1513-151','KT-KS-TS','船台下低弦紧咬鼓点，模仿装甲钢板的振动。'),
    cue(146,'minor','horn','6455','6.8-6586 4.6-8575','KTS-KTSS','外海防线由圆号快速应答两次。')
  ],cue(158,'minor','brass','1741','1-581-53 7-527-54','KKSTK-SK','护航舰以短促号角冲散队列，两次重拍分隔舷炮。'),'858-1335 757-2447',
    'horn','-1-35.81 7-7.2-54','KTKSKKST'),

  // 20 · Cloud
  sortie('云层巨影','1511-2115',[
    cue(120,'lydian','reed','1526','1..5..9.. 5.798.5.2','K--T--K-S','丘陵上三组木管长音随着风车回转。'),
    cue(130,'lydian','horn','2514','2..4698.6 5..7954.2','K-TK--S-T','云海上圆号越过升四级，收在短促的低音上。'),
    cue(142,'minor','spiccato','7145','752-47572 835-15853','KT-SK-TKS','夜间机场的跑道灯化为三组急促短弓。')
  ],cue(151,'minor','horn','1645','1..58.53- 6..83.65-','K--KT-KST','低音铜管随飞艇起伏，圆号跨过三组重拍，反击时由高弦抢拍。'),'8-853-158 6-683-486',
    'lowBrass','-1.5.-1.5 6..-3.6-3','KKTK-STKS'),

  // 21 · Dawn
  sortie('最后调令','112151-125',[
    cue(134,'dorian','cello','1473','1.531.8..5 4.264.8.64','K-S-KT-S-T','晨雾中低弦逐步堆高，在末拍提前抢入。'),
    cue(144,'minor','spiccato','7164','7-52747527 1-35153581','KTS-KST-KS','油库上方的短弓在低七级和主音间跳转。'),
    cue(150,'harmonic','brass','4155','4.68-64684 1.58-75789','KSKT-SK-TS','联合机场的铜管连续上扬，向高音区集结。')
  ],cue(160,'phrygian','cello','1265','15-2151251 26-3262362','KKSTK-SKTT','调度车把五拍压成前短后长的急促履带声。'),'1-15121531 2-26232642',
    'anvil','-15-1--251 22--6-2-62','KTKTSKSKTS'),

  // 22 · Return
  sortie('钢铁终章','11151251',[
    cue(136,'major','horn','1645','1..35.8. 9.8.653.','K-T-KSST','旧城重现首关起飞号，改用大调和更快的军鼓。'),
    cue(142,'dorian','strings','4615','4.68.654 6.86.531','KT-SK-TS','撤离走廊的高弦两次攀升，再向低音收束。'),
    cue(150,'harmonic','spiccato','6455','686531-6 468757-5','KSKT-KSS','最后防线把起飞号倒转，短弓在尾拍停顿。'),
    cue(154,'minor','brass','1715','1.35.878 7.52.757','K--SKTKS','云隙里的铜管先拉开间距，再将末拍接成齐奏。')
  ],cue(166,'harmonic','lowBrass','1465','1.1-5.21 4.4-8.54','K-T-KTSS','铁砧与低铜管交替踏步，半血后弦乐冲锋，决战号令重现首关的起飞主题。'),'8-531358 8-646875',
    'anvil','-1-1--51 4--44--1','KKSTKTSK','1358-975 4689-578')
]

// Route call, enemy answer and field-drum sticking. Each cell is an eighth.
// Uppercase strokes are accented, lowercase strokes are ghost notes.
// The call returns under a different bass on the approach to the objective.
export const fieldOrders=[
  ['horn',    '1..55.8.', 'lowBrass','1.1-5.21', 'L-r-Lrr-'], // valley / bomber engines
  ['cello',   '1-53-2',   'lowBrass','11-21-',   'L-rR-r'],   // forest / armoured car
  ['horn',    '1..-21',   'brass',   '8-75-1',   'L-rR-l'],   // wheat / twin booms
  ['cello',   '12-55.1',  'lowBrass','1.2.115',  'L-R-lrR'],  // canal gates
  ['lowBrass','1.51-3.5', 'cello',   '11-55-21', 'L-lRR-r-'], // furnaces / platform
  ['cello',   '15-315-315', 'lowBrass','11-211-251','L-rRL-rRll'], // railway
  ['horn',    '5..1..',   'lowBrass','1.55.1',   'L--R-l'],   // fog / broadside
  ['cello',   '1.53.15.3','brass',   '115-658.5','L-rR-rLlr'],// mine belts
  ['horn',    '8.57.2',   'cello',   '15-17-',   'L-lrR-'],   // harbour lights
  ['cello',   '12-11-5',  'horn',    '1-22115',  'Lr-R-Lr'],  // radio carrier
  ['brass',   '15.875',   'strings', '875321',   'LrrRl-'],   // cyclone / dive
  ['horn',    '1..31.5-', 'lowBrass','11-2-611', 'Llr-L-R-'], // birch / tracked artillery
  ['strings', '3.456.',   'horn',    '1..551',   'L--rlR'],   // icebreaker
  ['horn',    '5.18..',   'brass',   '45.58.',   'L-R-lr'],   // mountain fire control
  ['cello',   '1.21.211-5','lowBrass','12-12-1125','Lr-Rl-LrR-'], // night train
  ['cello',   '3.15.3',   'horn',    '15-85-',   'L-lRrr'],   // river fortress
  ['brass',   '5.-18.75', 'lowBrass','4-1.4485', 'L-rR-Lrl'], // street batteries
  ['strings', '1-351-2',  'cello',   '121-215',  'L-Rr-lR'],  // circling scout
  ['horn',    '15..8-75', 'brass',   '1-581-53', 'Lr-RL-rR'], // convoy
  ['strings', '1..5..9..','lowBrass','1..6.53.1','L--RrlR-l'],// airship
  ['cello',   '15-315-215','lowBrass','11-55-1152','LrL-Rrl-LR'], // command vehicle
  ['brass',   '1.35.8.5', 'horn',    '1358-975', 'LlrRLrrL']  // recall the opening call
]
