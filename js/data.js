// «Район 404» — таблицы из data/*.json: машины, полиция, оружие, банды, пешеходы, трафик, предметы.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// =====================================================================
// СУЩНОСТИ
// =====================================================================
// ---------- ТАБЛИЦЫ ИЗ data/*.json ----------
// В файлах — понятные единицы (км/ч, кг, метры), здесь они переводятся во внутренние: px/кадр, масса седана = 1, px.
// Дистанции (range, calm_distance, alert_radius) в файлах — в px до масштаба мира K, как раньше U(…).
const DATA_PXM=10,DATA_KG=1200;                    // 1 м = 10 px (масштаб машин; на реальной карте PXM = 10·WS — при WS = 1 совпадает); масса 1 — седан 1200 кг
const DERR=[],dcheck=(ok,msg)=>{if(!ok)DERR.push(msg);return ok;};
const pickOne=a=>a[R()*a.length|0];
function pickWeighted(w){let tv=0;for(const k in w)tv+=w[k];let r=R()*tv;for(const k in w){r-=w[k];if(r<0)return k;}return Object.keys(w)[0];}
const PAL=DATA.vehicles.palettes;
function colorsOf(c,where){const a=typeof c==='string'?PAL[c]:c;dcheck(Array.isArray(a)&&a.length>0&&a.every(x=>/^#[0-9a-f]{6}$/i.test(x)),where+': нужны цвета #rrggbb или имя палитры, а не '+JSON.stringify(c));return Array.isArray(a)&&a.length?a:['#888888'];}
// окраски машин: каждая — [основной, вторичный]; в файле можно один цвет — тогда оба одинаковые
const HEX=/^#[0-9a-f]{6}$/i;
function paintsOf(c,where){const a=typeof c==='string'?PAL[c]:c;
  const ok=Array.isArray(a)&&a.length>0&&a.every(x=>typeof x==='string'?HEX.test(x):Array.isArray(x)&&x.length===2&&x.every(y=>HEX.test(y)));
  dcheck(ok,where+': нужны окраски "#rrggbb" или ["#основной", "#вторичный"], или имя палитры, а не '+JSON.stringify(c));
  return ok?a.map(x=>typeof x==='string'?[x,x]:x):[['#888888','#888888']];}
const nums=(o,keys,where)=>{for(const k of keys)dcheck(Number.isFinite(o[k]),where+': нет числа «'+k+'»');};
// стрелок (копы, банды, бандиты): поля файла → короткие внутренние имена
function shooter(s,where,gang){const o={hp:s.health,dmg:s.damage,carDmg:s.car_damage,rate:s.fire_interval,range:U(s.range),spread:s.spread,react:s.reaction,speed:s.walk_speed};
  if(gang){o.calm=U(s.calm_distance);o.alert=U(s.alert_radius);}nums(o,Object.keys(o),where+' › shooter');return o;}
// силовой агрегат (js/vehicles.js, ptDrive): общие правила — доли как есть, тяга в м/с², g → м/с²
const PT=(()=>{const p=DATA.vehicles.powertrain||{},w='vehicles.json › powertrain',tg=p.traction_g||{},dn=p.downshift||[];
  const o={eff:p.efficiency,topRpm:p.top_gear_rpm,gov:p.governor,spread:p.gear_spread,lin:p.gear_linear,rev:p.reverse_ratio,tqIdle:p.torque_at_idle,tqPeak:p.torque_peak_at,
    launch:p.launch_rpm,upLight:p.upshift_light,down0:dn[0],down1:dn[1],hold:p.shift_hold_s,ebrake:p.engine_brake,air:p.air_drag,roll:p.rolling,rollTracks:p.rolling_tracks};
  nums(o,Object.keys(o),w);o.traction={};for(const k of['fwd','rwd','awd','tracks']){o.traction[k]=tg[k]*9.81;dcheck(Number.isFinite(o.traction[k]),w+' › traction_g: нет «'+k+'»');}
  return o;})();
// угол передних колёс (js/vehicles.js, steerTf): скорость в px/кадр, на которой он вдвое меньше предельного
const STEER=(()=>{const d=DATA.vehicles.steering||{},o={fade:d.fade_kmh/3.6*DATA_PXM/60,latA:d.lateral_g*9.81*DATA_PXM/3600,cgRear:d.cg_rear};nums(o,['fade','latA','cgRear'],'vehicles.json › steering');return o;})();
// занос и дрифт (js/vehicles.js, carPhysics): пороги — доли максимальной скорости машины, скорости — км/ч → px/кадр
const DRIFT=(()=>{const d=DATA.vehicles.drift||{},w='vehicles.json › drift';
  const o={limit:d.slip_limit,regain:d.regain,ease:d.grip_ease,slideGrip:d.slide_grip,hbGrip:d.handbrake_grip,massGrip:d.mass_grip,yaw:d.yaw_boost,hbYaw:d.handbrake_yaw,
    scrub:d.scrub,hbBrake:d.handbrake_brake,hbMinV:d.handbrake_min_kmh/3.6*DATA_PXM/60,power:d.power_slide,smoke:d.smoke_slip};
  nums(o,Object.keys(o),w);return o;})();
// передаточные числа (об/мин мотора на 1 м/с) и сопротивление воздуха для машины s с мотором e
function ptGearbox(s,e,v){
  // скорость, на которой i-я передача упирается в max_rpm, — доля f от высшей: геометрически (шаг везде одинаков в разах — низкие
  // передачи тесные) и поровну по скорости (шаг одинаков в км/ч), PT.lin — доля второго; первая в любом случае 1/(1+spread×(n−1))
  const vmax=v.max_speed_kmh/3.6,n=e.gears,top=PT.topRpm*e.max/vmax,f0=1/(1+PT.spread*(n-1));
  e.ratios=[];for(let i=0;i<n;i++){const u=n>1?i/(n-1):1,geo=Math.pow(f0,1-u),lin=f0+(1-f0)*u;e.ratios.push(top/((1-PT.lin)*geo+PT.lin*lin));}   // первая — самая короткая
  e.vmax=vmax;e.kg=v.mass_kg;e.cd=PT.air*v.width_m*v.width_m;   // Н на (м/с)²
  e.grip=PT.traction[e.drive];e.rollA=(e.drive==='tracks'?PT.rollTracks:PT.roll)*9.81;   // м/с²
}
// машины: длина/ширина — для коллизий и рисования, mass — в столкновениях (седан = 1); grip — гашение бокового скольжения
// за кадр (меньше — цепче); steer — как быстро руль доходит до упора (1 — мгновенно). Разгоняет машину мотор (engine, ptDrive);
// accel и coast — только у вертолёта
const SPECS={};
// виды урона по машине (vehicles.json › damage_kinds): mass_soak — вычет из урона на единицу массы (js/vehicles.js › carDamageTaken)
const DMG_KINDS={};
for(const[k,v]of Object.entries(DATA.vehicles.damage_kinds||{})){DMG_KINDS[k]={soak:v.mass_soak};nums(DMG_KINDS[k],['soak'],'vehicles.json › damage_kinds › '+k);}
for(const[id,v]of Object.entries(DATA.vehicles.vehicles)){const h=v.handling||{},w='vehicles.json › '+id;
  const s=SPECS[id]={name:t('cars.'+id),role:t('car_roles.'+id),blurb:t('car_blurbs.'+id),w:Math.round(v.length_m*DATA_PXM),h:Math.round(v.width_m*DATA_PXM),acc:h.accel,brake:h.brake,
    max:v.max_speed_kmh/3.6*DATA_PXM/60,turn:h.turn,hp:v.health,seats:v.seats,mass:v.mass_kg/DATA_KG,grip:h.grip,coast:h.coast,steer:h.steer??1,tracks:!!h.tracks,dmgMul:{...v.damage_taken},beep:!!v.reverse_beep,horn:v.horn||'car',emergency:v.emergency||null,colors:paintsOf(v.colors,w+' › colors'),bonus:v.steal_bonus||0,rear:!!v.rear_doors,sideDoors:v.side_doors??4,wheelS:v.right_hand_drive?-1:1,doorX:v.door&&v.door.front_m!=null?v.door.front_m*DATA_PXM:null,doorL:v.door&&v.door.length_m!=null?v.door.length_m*DATA_PXM:null};
  nums(s,['w','h','brake','max','turn','hp','seats','mass','grip','steer'],w);
  // такси (смена на Tab), непробиваемые шины, неон под днищем ([r,g,b] — для света ночью), в трафике только после N пассажиров (unlock)
  for(const k of Object.keys(s.dmgMul))dcheck(k==='*'||k in DMG_KINDS,w+' › damage_taken: нет вида урона «'+k+'» (damage_kinds)');
  s.taxiJob=!!v.taxi_job;s.bpTires=!!v.bulletproof_tires;
  if(v.neon!=null){dcheck(typeof v.neon==='string'&&HEX.test(v.neon),w+' › neon: нужен цвет #rrggbb');s.neon=v.neon;s.neonRGB=[1,3,5].map(i=>parseInt(String(v.neon).slice(i,i+2),16)||0);}
  s.convertible=!!v.convertible;   // бывает без крыши — 50 на 50 (makeCar)
  dcheck(Number.isInteger(s.seats)&&s.seats>=1,w+' › seats: нужно целое число мест ≥ 1 (вместе с водителем)');
  if(v.variants){s.variants={};s.weights={};   // вариации кроме цвета: id → { weight, open_top }; какая — выбирается случайно по весам (makeCar)
    for(const[k,o]of Object.entries(v.variants)){dcheck(o&&Number.isFinite(o.weight)&&o.weight>0,w+' › variants › '+k+': нужен weight > 0');
      s.variants[k]={open:!!(o&&o.open_top)};s.weights[k]=o&&o.weight>0?o.weight:1;}
    dcheck(Object.keys(s.variants).length>0,w+' › variants: пусто');}
  // мотор и автомат (разгон — ptDrive в js/vehicles.js, звук — js/engine.js); у вертолёта записи нет — звук как у седана, разгон свой (heli.js)
  const en=v.engine;
  s.engine=en?{idle:en.idle_rpm,max:en.max_rpm,hp:en.power_hp,nm:en.torque_nm,gears:en.gears,shift:en.shift_s,cyl:en.cylinders,tone:en.tone,rough:en.rough,vol:en.volume,growl:en.growl||0,diesel:en.diesel||0}
    :{idle:750,max:6000,hp:120,nm:170,gears:4,shift:.45,cyl:4,tone:.8,rough:.15,vol:.8,growl:0,diesel:0};
  nums(s.engine,Object.keys(s.engine),w+' › engine');dcheck(s.engine.max>s.engine.idle,w+' › engine: max_rpm должно быть больше idle_rpm');
  s.engine.drive=en?en.drive:'fwd';s.engine.kw=s.engine.hp*.7355;   // л.с. → кВт для расчёта тяги
  dcheck(s.engine.drive in PT.traction,w+' › engine › drive: fwd, rwd, awd или tracks');
  if(v.heli||v.jet)nums(s,['acc','coast'],w+' › handling');else ptGearbox(s,s.engine,v);
  const wc=v.water_cannon;   // лафетный ствол пожарной машины: метры → px, градусы → рад
  if(wc){s.water={range:wc.range_m*DATA_PXM,min:wc.min_range_m*DATA_PXM,arc:wc.arc_deg*PI/180,turn:wc.turn_speed,carPush:wc.car_push,pedPush:wc.ped_push,ext:wc.extinguish_s};
    nums(s.water,Object.keys(s.water),w+' › water_cannon');
    const n=wc.nitrogen;if(n){s.water.nitro={ped:n.ped_chill,car:n.car_chill};nums(s.water.nitro,['ped','car'],w+' › water_cannon › nitrogen');}}
  const cn=v.cannon;   // пушка танка (стреляет только игрок): метры → px, м/с → px/кадр
  if(cn){s.cannon={range:cn.range_m*DATA_PXM,min:cn.min_range_m*DATA_PXM,reload:cn.reload_s,speed:cn.shell_speed_mps*DATA_PXM/60,radius:cn.blast_radius_m*DATA_PXM,
      carDmg:cn.car_damage,mobDmg:cn.mob_damage??cn.car_damage*.6,plDmg:cn.player_damage,push:cn.push,turn:cn.turret_speed,plasma:cn.kind==='plasma',mount:(cn.mount_m??-.5)*DATA_PXM,barrel:(cn.barrel_m??4)*DATA_PXM};
    nums(s.cannon,Object.keys(s.cannon).filter(k=>k!=='plasma'),w+' › cannon');}
  const hl=v.heli;   // вертолёт (js/heli.js): метры → px, м/с → px/кадр, градусы → рад
  if(hl){const g=hl.gun||{};s.heli={spoolUp:hl.spool_up_s,spoolDown:hl.spool_down_s,climb:hl.climb_s,descend:hl.descend_s,liftOff:hl.lift_off,shadow:hl.shadow_m*DATA_PXM,grow:hl.grow,search:hl.land_search_m*DATA_PXM};
    nums(s.heli,Object.keys(s.heli),w+' › heli');
    s.heli.gun={rate:g.interval_s,range:g.range_m*DATA_PXM,speed:g.bullet_speed_mps*DATA_PXM/60,spread:g.spread_deg*PI/180,carDmg:g.car_damage,push:g.push};
    nums(s.heli.gun,Object.keys(s.heli.gun),w+' › heli › gun');
    const ro=hl.roll||{},rk=hl.rockets||{};
    s.heli.roll={accel:ro.accel,max:ro.max_speed,bank:ro.bank_deg*PI/180};
    nums(s.heli.roll,Object.keys(s.heli.roll),w+' › heli › roll');
    s.heli.rockets={ammo:rk.ammo,rate:rk.interval_s,reload:rk.reload_s,speed:rk.speed_mps*DATA_PXM/60,range:rk.range_m*DATA_PXM,
      radius:rk.blast_radius_m*DATA_PXM,carDmg:rk.car_damage,plDmg:rk.player_damage,push:rk.push};
    nums(s.heli.rockets,Object.keys(s.heli.rockets),w+' › heli › rockets');}
  const jt=v.jet;   // боевой самолёт (js/jet.js): км/ч → px/кадр, метры → px. Блок s.heli — только для общих проверок «в воздухе» (heli.js: heliAir, тень)
  if(jt){const kmh=x=>x*DATA_PXM/3.6/60,m=jt.missiles||{};
    s.heli={liftOff:.3,shadow:jt.shadow_m*DATA_PXM,grow:jt.grow};
    s.jet={cruise:kmh(jt.cruise_kmh),burst:kmh(jt.burst_kmh),ramp:jt.turn_up_s,shadow:jt.shadow_m*DATA_PXM,grow:jt.grow};
    const pl=jt.pilot;   // управление игроком (только из консоли разработчика): общий с вертолётом код пушки и ракет берёт их из s.heli
    if(dcheck(pl,w+' › jet › pilot: нужен блок управления')){const g=pl.gun||{},rk=pl.rockets||{};
      Object.assign(s.heli,{spoolUp:pl.spool_up_s,spoolDown:pl.spool_down_s,climb:pl.climb_s,descend:pl.descend_s,search:pl.search_m*DATA_PXM});nums(s.heli,Object.keys(s.heli),w+' › jet › pilot');
      s.heli.gun={rate:g.interval_s,range:g.range_m*DATA_PXM,speed:g.bullet_speed_mps*DATA_PXM/60,spread:g.spread_deg*PI/180,carDmg:g.car_damage,push:g.push};
      s.heli.rockets={ammo:rk.ammo,rate:rk.interval_s,reload:rk.reload_s,speed:rk.speed_mps*DATA_PXM/60,range:rk.range_m*DATA_PXM,radius:rk.blast_radius_m*DATA_PXM,carDmg:rk.car_damage,plDmg:rk.player_damage,push:rk.push};
      nums(s.heli.gun,Object.keys(s.heli.gun),w+' › jet › pilot › gun');nums(s.heli.rockets,Object.keys(s.heli.rockets),w+' › jet › pilot › rockets');
      s.heli.roll={accel:0,max:0,bank:.66};
      s.jet.takeoff=kmh(pl.takeoff_kmh);s.jet.stall=kmh(pl.stall_kmh);s.jet.land=kmh(pl.land_kmh);s.jet.burn=pl.afterburner;s.jet.crash=pl.crash_damage_per_kmh/kmh(1);s.jet.strip=pl.strip_m*DATA_PXM;}
    s.jet.msl={ammo:m.ammo,reload:m.reload_s,rate:m.interval_s,range:m.fire_range_m*DATA_PXM,minRange:m.min_range_m*DATA_PXM,cone:m.fire_cone_deg*PI/180,
      speed:m.speed_mps*DATA_PXM/60,turn:m.turn,life:m.life_s,hit:m.hit_radius_m*DATA_PXM,dmg:m.damage};
    nums(s.jet,Object.keys(s.jet).filter(q=>q!=='msl'),w+' › jet');nums(s.jet.msl,Object.keys(s.jet.msl),w+' › jet › missiles');}}
// огонь: метры → px, проверка обязательных чисел
const FIRE=(()=>{const F=DATA.fire,w='fire.json',pair=(v,k)=>{dcheck(Array.isArray(v)&&v.length===2&&v.every(Number.isFinite)&&v[0]<=v[1],w+' › '+k+': нужно [от, до]');return Array.isArray(v)?v:[1,1];};
  const f=F.fires,b=F.burning,d=F.dispatch,o={n:pair(f.per_explosion,'fires › per_explosion'),r:pair(f.radius_m,'fires › radius_m').map(x=>x*DATA_PXM),scatter:f.scatter_m*DATA_PXM,
    life:pair(f.burn_time_s,'fires › burn_time_s'),water:f.water_to_put_out_s,carDps:f.car_damage_per_s,burn:b.time_s,pedDps:b.ped_damage_per_s,playerDps:b.player_damage_per_s,
    swim:F.swimming.speed,delay:d.delay_s,maxD:d.max_distance_m*DATA_PXM,spawn:pair(d.spawn_distance_m,'dispatch › spawn_distance_m').map(x=>x*DATA_PXM),merge:d.merge_distance_m*DATA_PXM};
  nums(o,['scatter','water','carDps','burn','pedDps','playerDps','swim','delay','maxD','merge'],w);
  dcheck(SPECS.fire&&SPECS.fire.water,w+' › dispatch: нужна машина «fire» с water_cannon в vehicles.json');return o;})();
// подработки (data/jobs.json): парамедик (missions/paramedic.js) и пожарный (missions/firefighter.js).
// Расстояния по карте (где появляются, разброс, секунды за метр) — в метрах карты (PXM), у машины (подъехать, встать у входа) — как размеры машин (DATA_PXM)
const PARA=(()=>{const P=DATA.jobs.paramedic,w='jobs.json › paramedic',m=DATA_PXM;
  const o={vehicle:P.vehicle,cap:P.capacity,spawn:(P.spawn_distance_m||[0,0]).map(x=>x*PXM),start:P.start_time_s,perM:P.time_per_meter_s/PXM,bonus:P.pickup_bonus_s,
    board:P.board_distance_m*m,hosp:P.hospital_radius_m*m,crash:P.crash_penalty_s,back:P.return_time_s};
  nums(o,['cap','start','perM','bonus','board','hosp','crash','back'],w);
  if(dcheck(SPECS[o.vehicle],w+' › vehicle: нет машины «'+o.vehicle+'»'))o.cap=Math.min(o.cap,SPECS[o.vehicle].seats-1);return o;})();
// награда за прохождение уровня L у всех подработок: step × L × (L+1) / 2 (50, 150, 300, 500…)
// пассажир и заказ такси (missions/ride.js): расстояния из метров в пиксели
const RIDEC=(()=>{const D=DATA.jobs.ride,m=PXM;return{spawn:D.spawn_distance_m.map(x=>x*m),waitT:D.wait_s,leave:D.leave_distance_m*m,sit:D.sit_distance_m*m,approach:D.approach_m*m,
  stop:D.stop_m*m,arrive:D.arrive_m*m,exitV:D.exit_speed,maxStars:D.max_stars,base:D.fare_base,perM:D.fare_per_m,kickV:D.kick_speed,kickT:D.kick_delay_s};})();
const levelReward=L=>Math.round((DATA.jobs.level_reward_step||0)*L*(L+1)/2);
const FFJ=(()=>{const F=DATA.jobs.firefighter,w='jobs.json › firefighter',m=DATA_PXM;
  const o={vehicle:F.vehicle,spawn:(F.spawn_distance_m||[0,0]).map(x=>x*PXM),spread:F.spread_m*PXM,start:F.start_time_s,perM:F.time_per_meter_s/PXM,perT:F.time_per_target_s,
    cars:F.cars||[1],victimsL:F.victims_from_level,victims:F.victims_per_car||[1,1],movingL:F.moving_from_level,moving:F.moving_chance,types:F.burning_cars||[],
    back:F.return_time_s};
  nums(o,['spread','start','perM','perT','victimsL','movingL','moving','back'],w);
  dcheck(SPECS[o.vehicle]&&SPECS[o.vehicle].water,w+' › vehicle: нужна машина с water_cannon');
  for(const id of o.types)dcheck(SPECS[id],w+' › burning_cars: нет машины «'+id+'»');return o;})();
// грабитель (missions/burglar.js): расстояния по карте — в метрах карты (PXM), у людей и фургона — как размеры машин (DATA_PXM)
const BURG=(()=>{const B=DATA.jobs.burglar,w='jobs.json › burglar',m=DATA_PXM;
  const o={vehicles:B.vehicles||[],night:B.night_hours||[22,6],morning:B.morning_hour,sellT:B.sell_time_s,pool:B.target_pool,dist:(B.target_distance_m||[0,1e9]).map(x=>x*PXM),
    crates:B.crates_per_store||[1,1],inset:(B.store_crate_inset_m??1.6)*m,doorMin:(B.store_crate_door_min_m??5)*m,gap:(B.store_crate_gap_m??3)*m,cap:B.van_capacity,vanMin:B.van_min_distance_m*m,noticeR:B.cop_notice_m*m,warnT:B.cop_warn_s,rewarnT:B.cop_rewarn_s,lingerT:B.cop_linger_s,copStop:B.cop_approach_m*m,off:B.entrance_offset_m*m,alarmR:B.alarm_radius_m*m,alarmT:B.alarm_time_s,hits:B.alarm_hits,maxMiss:B.alarm_max_misses,zone:B.alarm_zone,
    speed:B.alarm_speed,failStars:B.alarm_fail_stars,carry:B.carry_speed,pickR:B.pickup_radius_m*m,loadR:B.load_radius_m*m,seenStars:B.cop_sight_stars,
    price:B.crate_price,bonus:B.store_bonus,back:B.return_time_s,away:B.away_distance_m*m,
    ak:{gun:B.akimbo.weapon,crates:((DATA.jobs.rewards||[]).find(r=>r.mission==='burglar'&&r.effect.op==='akimbo')||{}).at,rate:B.akimbo.rate_mult,ammo:B.akimbo.ammo_mult,spread:B.akimbo.spread_mult}};   // ak — награда «по-македонски»
  nums(o,['inset','doorMin','gap','morning','sellT','pool','off','alarmR','alarmT','hits','maxMiss','zone','speed','failStars','carry','cap','vanMin','noticeR','warnT','rewarnT','lingerT','copStop','pickR','loadR','seenStars','price','bonus','back','away'],w);nums(o.ak,['crates','rate','ammo','spread'],w+' › akimbo');
  for(const id of o.vehicles)dcheck(SPECS[id],w+' › vehicles: нет машины «'+id+'»');return o;})();
// сейчас ночь для начала смены (night_hours: [с, до), через полночь, если с > до)
const burgNight=()=>{const[a,b]=BURG.night,h=CLOCK.h;return a<=b?h>=a&&h<b:h>=a||h<b;};
// гонки (missions/race.js): правила и трассы; метры карты → px (PXM), трасса — ломаная по осевой дороги
const RACEC=(()=>{const D=DATA.races,w='races.json',r=D.rules,m=PXM;
  const o={cd:r.countdown_s,entryR:r.entry_radius_m*m,entryV:r.entry_speed_max,startR:r.start_radius_m*m,finR:r.finish_radius_m*m,gap:r.grid_row_gap_m*m,cpEvery:r.checkpoint_every_m*m,
    offR:r.off_route_m*m,offT:r.off_route_s,footT:r.on_foot_s,afterT:r.after_winner_s,rub:{lead:r.rubber.lead_m*m,leadK:r.rubber.lead_k,behind:r.rubber.behind_m*m,behindK:r.rubber.behind_k},noTraffic:!!r.no_traffic,races:{}};
  nums(o,['cd','entryR','entryV','startR','finR','gap','cpEvery','offR','offT','footT','afterT'],w);
  for(const[id,q]of Object.entries(D.races)){
    for(const v of q.racers)dcheck(SPECS[v],w+' › '+id+' › racers: нет машины «'+v+'»');
    o.races[id]={id,map:q.map,title:q.title,near:q.entry.near_m.map(x=>x*m),startAt:q.start_at_m*m,racers:q.racers,slot:q.player_slot,skill:q.skill,pay:q.payout,route:q.route_m.map(p=>[p[0]*m,p[1]*m])};}
  return o;})();
// день и ночь (data/daytime.json): метры → px, градусы → радианы, цвета → [r,g,b]; ambient — по возрастанию часа
const DAYTIME=(()=>{const D=DATA.daytime,w='daytime.json',L=D.lights||{},rgb=(h,k)=>{dcheck(typeof h==='string'&&HEX.test(h),w+' › '+k+': нужен цвет #rrggbb');
    const n=parseInt(String(h).slice(1),16)||0;return[n>>16&255,n>>8&255,n&255];};
  const amb=(D.ambient||[]).map((p,i)=>[p[0],rgb(p[1],'ambient['+i+']')]);
  dcheck(amb.length>=2&&amb.every((p,i)=>Number.isFinite(p[0])&&p[0]>=0&&p[0]<24&&(!i||p[0]>amb[i-1][0])),w+' › ambient: часы от 0 до 24 по возрастанию, не меньше двух точек');
  const lt=(k,r='radius_m')=>({r:(L[k]||{})[r]*DATA_PXM,col:L[k]&&L[k].color?rgb(L[k].color,'lights › '+k+' › color'):null});
  const o={dayMin:D.day_minutes,start:D.start_hour,amb,on:D.lights_on_below,
    head:{...lt('headlight','range_m'),spread:(L.headlight||{}).spread_deg*PI/180},tail:lt('taillight'),siren:lt('siren'),fire:lt('fire'),player:lt('player'),neon:lt('neon'),garage:L.garage?lt('garage'):null};   // garage — лампы автомастерской (необязательно)
  {const S=D.sun||{};o.sun={rise:S.sunrise,set:S.sunset,elev:S.max_elevation_deg*PI/180,az0:S.sunrise_azimuth_deg*PI/180,fade:S.fade_deg*PI/180,maxLen:S.max_shadow,col:rgb(S.shadow_color,'sun › shadow_color')};
    nums(o.sun,['rise','set','elev','az0','fade','maxLen'],w+' › sun');dcheck(o.sun.set>o.sun.rise,w+' › sun: закат раньше восхода');}
  nums(o,['dayMin','start','on'],w);for(const k of['head','tail','siren','fire','player','neon'])dcheck(Number.isFinite(o[k].r),w+' › lights › '+k+': нет радиуса');
  return o;})();
// лёгкое метро (data/metro.json, js/metro.js): размеры эстакады и поезда — метры масштаба машин → px, скорости — px/с, ускорения — px/с²;
// ось линии и станции — метры карты, их переводит metro.js (× PXM). Огни — как в DAYTIME: [r,g,b]
const METRO=(()=>{const M=DATA.metro,w='metro.json',V=M.viaduct,T=M.train,L=M.lights,px=DATA_PXM,
    rgb=(h,k)=>{dcheck(typeof h==='string'&&HEX.test(h),w+' › '+k+': нужен цвет #rrggbb');const n=parseInt(String(h).slice(1),16)||0;return[n>>16&255,n>>8&255,n&255];};
  const o={h:V.height_m,edge:V.deck_edge_m*px,track:V.track_spacing_m*px,split:V.split_m*px,pillarStep:V.pillar_step_m,pillarW:V.pillar_size_m*px,
    platL:V.platform_length_m*px,ent:(V.entrance_size_m||[5,3.6]).map(v=>v*px),entH:V.entrance_height_m,hut:(V.hut_size_m||[5,3]).map(v=>v*px),door:(V.door_size_m||[3.4,2.2]).map(v=>v*px),techL:(V.tech_room_m||[7,3.6])[0]*px,techH:(V.tech_room_m||[7,3.6])[1],platW:V.platform_width_m*px,canopyH:V.canopy_height_m,xover:V.crossover_length_m*px,fade:V.fade_alpha,
    secs:T.sections,secL:T.section_length_m*px,trainW:T.width_m*px,vmax:T.max_speed_kmh/3.6*px,acc:T.accel*px,dec:T.decel*px,
    dwell:T.dwell_s,rev:T.reverse_s,headway:T.headway_s,col:{body:T.body,stripe:T.stripe,roof:T.roof,front:T.front,win:T.window},
    head:{r:L.headlight.range_m*px,spread:L.headlight.spread_deg*PI/180,col:rgb(L.headlight.color,'lights › headlight › color')},
    win:{r:L.window.radius_m*px,col:rgb(L.window.color,'lights › window › color')},
    plat:{r:L.platform.radius_m*px,col:rgb(L.platform.color,'lights › platform › color'),step:L.platform.step_m*px},lines:M.lines};
  const so=M.sound||{};o.snd={range:so.range_m*px,vol:so.volume,voices:so.voices,joint:so.rail_joint_m*px,whine:so.whine};   // звук: метры → px
  nums(o.snd,Object.keys(o.snd),w+' › sound');
  const ve=M.vestibule||{};o.vest={run:ve.escalator_run_m*px,escW:ve.escalator_width_m*px,speed:ve.escalator_speed_mps*px,
    npcMax:ve.npc_max,npcSpawn:ve.npc_spawn_s||[2,6],npcAlight:ve.npc_alight||[0,3],streetIn:ve.street_in_s||[4,9],streetR:(ve.street_in_radius_m||40)*px};   // вестибюли: метры → px, скорость — px/с
  nums(o.vest,['run','escW','speed','npcMax','streetR'],w+' › vestibule');
  const po=M.police||{};o.police={chance:po.chance,byStars:po.cops_by_stars,walkIn:po.walk_in_s,max:po.max};   // копы в метро
  nums(o.police,['chance','max'],w+' › police');dcheck(Array.isArray(o.police.byStars)&&Array.isArray(o.police.walkIn),w+' › police: нужны cops_by_stars и walk_in_s');
  const ri=M.ride||{};o.ride={fare:ri.fare,enter:ri.enter_distance_m*px,dodge:ri.fare_dodge_wanted,walk:ri.walk_speed,ghost:ri.ghost_ride_s,scream:ri.scream_s,welcome:ri.welcome_s||3.6};   // поездка игрока
  nums(o.ride,Object.keys(o.ride),w+' › ride');
  nums(o,['h','edge','track','split','pillarStep','pillarW','platL','platW','canopyH','xover','fade','secs','secL','trainW','vmax','acc','dec','dwell','rev','headway'],w);
  for(const[id,ln]of Object.entries(o.lines||{}))dcheck(Array.isArray(ln.path)&&ln.path.length>=2&&Array.isArray(ln.stations)&&ln.stations.length>=1,w+' › lines › '+id+': нужны path (≥ 2 точек) и stations');
  for(const[id,ln]of Object.entries(o.lines||{}))dcheck(ln.start_station==null||ln.stations.some(q=>q.id===ln.start_station),w+' › lines › '+id+' › start_station: нет станции «'+ln.start_station+'»');
  // сцены за окном (js/metroscenes.js): расстояния — метры масштаба машин → px; нет раздела — сцен нет
  const sc=M.scenes;o.scenes=null;
  if(sc){const K=sc.kinds||{},m=v=>v*px;
    o.scenes={chance:sc.random_chance,view:sc.view_share,maxOff:m(sc.max_offset_m),minOff:m(sc.min_offset_m),extra:m(sc.stage_extra_m),dmg:sc.damage,lean:sc.camera_lean,keep:sc.keep_s,maxT:sc.max_s,kinds:{}};
    nums(o.scenes,['chance','view','maxOff','minOff','extra','dmg','lean','keep','maxT'],w+' › scenes');
    for(const[id,k]of Object.entries(K)){const q={...k,w:k.weight,gap:m(k.gap_m||0),behind:m(k.behind_m||0),lead:m(k.lead_m||0),cross:m(k.cross_m||0),v:(k.speed_kmh||0)/3.6*px/60};   // v — px за кадр
      o.scenes.kinds[id]=q;}
    for(const[id,ln]of Object.entries(o.lines||{}))for(const q of ln.scenes||[])
      dcheck(o.scenes.kinds[q.kind]&&q.between.every(b=>ln.stations.some(st=>st.id===b)),w+' › lines › '+id+' › scenes: нет вида «'+q.kind+'» или станций '+q.between.join(', '));}
  return o;})();
// уровни (data/levels.json, js/world/levels.js): высоты — метры как есть, длины — px, скорость — px/с
const LVL=(()=>{const L=DATA.levels,o={join:L.join_m,entry:L.ramp_entry_m*DATA_PXM,sight:L.edge_sight_m*DATA_PXM,speed:L.ramp_speed_mps*DATA_PXM};
  nums(o,Object.keys(o),'levels.json');return o;})();
// край мира (data/edge.json, js/edge.js): расстояние — метры карты → px (PXM, как граница карты), остальное как есть
const EDGE=(()=>{const E=DATA.edge,o={fade:E.fade_m*PXM,alpha:E.max_alpha,textAt:E.text_at,vol:E.volume,ease:E.ease_s};
  nums(o,Object.keys(o),'edge.json');return o;})();
const OVERKILL=DATA.vehicles.instant_explode_overkill??.5;   // ниже −OVERKILL×макс. прочности машина взрывается сразу, без горения
const BRAKING=(()=>{const b=DATA.vehicles.braking||{},q=b.squeal||{},v=x=>x/3.6*DATA_PXM/60;   // стоп-сигналы и визг шин
  const o={hold:b.light_hold_s??.2,power:b.player_power??1,min:v(q.min_kmh??45),full:v(q.full_kmh??110),hz:q.hz??1250,vol:q.volume??.9,voices:q.voices??3,range:(q.range_m??60)*DATA_PXM};
  nums(o,Object.keys(o),'vehicles.json › braking');return o;})();
const ENGSND=(()=>{const e=DATA.vehicles.engine_sound||{},o={voices:e.voices??4,range:(e.range_m??70)*DATA_PXM,vol:e.volume??.35,traffic:e.traffic_volume??.45};   // звук моторов
  nums(o,Object.keys(o),'vehicles.json › engine_sound');
  const b=e.reverse_beep||{};o.beep={hz:b.hz??1150,on:b.on_s??.45,off:b.off_s??.45,vol:b.volume??.5,voices:b.voices??3,range:(b.range_m??60)*DATA_PXM};   // «пик-пик» задним ходом
  nums(o.beep,Object.keys(o.beep),'vehicles.json › engine_sound › reverse_beep');
  const h=e.horn||{},hw='vehicles.json › engine_sound › horn';   // гудок (Shift): две ноты, у грузовых ниже
  o.horn={car:h.car_hz||[420,530],truck:h.truck_hz||[175,220],vol:h.volume??.7,range:(h.range_m??90)*DATA_PXM,hold:h.hold_s??.22};
  nums(o.horn,['vol','range','hold'],hw);for(const k of['car','truck'])dcheck(o.horn[k].length===2&&o.horn[k].every(x=>x>0),hw+' › '+k+'_hz: нужны две ноты, Гц');
  const sr=e.siren||{},sw='vehicles.json › engine_sound › siren',tune=(k,d)=>{const x=sr[k]||d;return{kind:x.kind,lo:x.lo_hz,hi:x.hi_hz,per:x.period_s};};   // сирена: напев по виду служебной машины
  o.siren={vol:sr.volume??.5,range:(sr.range_m??140)*DATA_PXM,voices:sr.voices??2,
    police:tune('police',{kind:'wail',lo_hz:650,hi_hz:1500,period_s:2.6}),ambulance:tune('ambulance',{kind:'two_tone',lo_hz:770,hi_hz:960,period_s:1.1}),fire:tune('fire',{kind:'wail',lo_hz:420,hi_hz:900,period_s:3.6})};
  nums(o.siren,['vol','range','voices'],sw);for(const k of['police','ambulance','fire'])nums(o.siren[k],['lo','hi','per'],sw+' › '+k);
  return o;})();
// машина в воде (js/sink.js): км/ч → px за кадр, метры → px; доли и секунды — как есть
const CARWATER=(()=>{const w=DATA.vehicles.water||{},o={max:w.max_speed_kmh/3.6*DATA_PXM/60,drag:w.drag,frac:w.sink_fraction,time:w.sink_time_s,shore:w.sink_shore_m*DATA_PXM};
  nums(o,Object.keys(o),'vehicles.json › water');return o;})();
// выравнивание по улице на R (vehicles.js › laneAssist)
const LANE_AS=(()=>{const l=DATA.vehicles.lane_assist||{},o={max:l.max_angle_deg*PI/180,margin:l.road_margin_m*DATA_PXM,minV:l.min_speed_kmh/3.6*DATA_PXM/60,look:l.lookahead_m*DATA_PXM,lookS:l.lookahead_s,ease:l.ease};
  nums(o,Object.keys(o),'vehicles.json › lane_assist');return o;})();
// силовые структуры: кто едет в машине, сколько выходит, как одет, чем стреляет (gun; меткость и урон — общие, COP)
const LAW=DATA.law,MAXSTARS=LAW.max_stars,MINOR_MAX=LAW.minor_max_stars;
dcheck(LAW.star_pickup_cooldown>=0,'law.json › star_pickup_cooldown: число секунд ≥ 0');
dcheck(Number.isInteger(MINOR_MAX)&&MINOR_MAX>=0&&MINOR_MAX<=MAXSTARS,'law.json › minor_max_stars: целое от 0 до max_stars');
for(const k of['star_cooldown','lose_star_after_s','cars_by_stars','foot_cap_by_stars'])dcheck(Array.isArray(LAW[k])&&LAW[k].length>MAXSTARS,'law.json › '+k+': нужно '+(MAXSTARS+1)+' чисел (от 0 до '+MAXSTARS+' звёзд)');
dcheck(Number.isInteger(LAW.disguise_max_stars)&&LAW.disguise_max_stars>=0,'law.json › disguise_max_stars: целое ≥ 0');
const UNITS={};
for(const[id,u]of Object.entries(LAW.units)){const w='law.json › units › '+id;dcheck(SPECS[id],w+': нет машины «'+id+'» в vehicles.json');
  UNITS[id]={hp:u.health,crew:u.crew_by_stars||u.crew,cab:u.cab||0,shirt:u.shirt,gun:u.weapon||'pistol',look:u.look||id,   // look — чья форма на бойцах (у джипа — армейская)
    driverGun:u.driver_weapon?{gun:u.driver_weapon.weapon,stars:u.driver_weapon.min_stars}:null};
  dcheck(Array.isArray(UNITS[id].crew)?UNITS[id].crew.length>MAXSTARS:Number.isFinite(UNITS[id].crew),w+': нужен crew (число) или crew_by_stars ('+(MAXSTARS+1)+' чисел)');}
dcheck(UNITS.police&&UNITS.army,'law.json › units: нужны police и army (на них пока ссылается код)');
const LAW_TYPES=Object.keys(UNITS);
const isLaw=type=>LAW_TYPES.includes(type);
for(const d of LAW.dispatch)dcheck(UNITS[d.unit],'law.json › dispatch: нет отряда «'+d.unit+'»');
dcheck(UNITS[LAW.default_unit],'law.json › default_unit: нет отряда «'+LAW.default_unit+'»');
// кого присылают — как в GTA: 4★ спецназ, 5★ ФБР, 6★ армия (иногда танк). rb — для блокпоста: отряды с roadblocks:false пропускаем;
// отряда с max_active уже столько на карте — бросок проверяет следующие строки
function lawType(rb){const s=stars(),r=R();
  for(const d of LAW.dispatch){if(s<d.min_stars||r>=d.chance||rb&&d.roadblocks===false)continue;
    if(d.max_active!=null&&cars.filter(c=>c.type===d.unit&&!c.dead).length>=d.max_active)continue;
    return d.unit;}
  return LAW.default_unit;}
const COP=shooter(LAW.shooter,'law.json');
const SEEN_D=U(LAW.seen_distance);
dcheck(Number.isFinite(SEEN_D)&&SEEN_D>0,'law.json › seen_distance: нужно число больше 0');
// свидетели-силовики, наезды на прохожих, копы против стреляющих бандитов, пешие патрульные (law.json)
const WIT={d:U(LAW.witness.distance),shots:LAW.witness.shots_no_cop},RK=LAW.roadkill,
  CVG={hostile:LAW.cops_vs_gangs.hostile_s,r:U(LAW.cops_vs_gangs.radius),car:U(LAW.cops_vs_gangs.car_reach)},BEAT=LAW.beat;
dcheck(LAW.gain_div_by_stars.length>MAXSTARS&&LAW.gain_div_by_stars.every(v=>v>0),'law.json › gain_div_by_stars: нужно '+(MAXSTARS+1)+' чисел больше 0');
const BLAME_S=LAW.blame_window_s??6;                 // сколько секунд урон от игрока делает его виновником взрыва / пожара
dcheck(Number.isFinite(BLAME_S)&&BLAME_S>=0,'law.json › blame_window_s: нужно число не меньше 0');
// экипаж снаружи (law.json › crew_out): минимум секунд снаружи, сколько игрок должен ехать, чтобы все побежали к машинам, пауза до нового выхода
const CREW_OUT=(()=>{const o=LAW.crew_out||{},r={min:o.min_out_s??4,chase:o.chase_after_s??1.2,again:o.redeploy_after_s??3};
  nums(r,['min','chase','again'],'law.json › crew_out');return r;})();
// подрезание в погоне (law.json › pursuit): скорости — px/кадр, расстояния — px
const PURSUIT=(()=>{const o=LAW.pursuit||{},r={share:o.cut_share??0,minSp:(o.min_speed_kmh??25)/3.6*DATA_PXM/60,lead:o.lead_s??.9,side:(o.side_m??3.2)*DATA_PXM,over:o.overtake??1.25,brake:o.brake??.85,reach:(o.reach_m??90)*DATA_PXM};
  Object.assign(r,{direct:(o.direct_m??48)*DATA_PXM,predict:o.predict_s??1.1,intercept:o.intercept_s??2.6,interceptStars:o.intercept_min_stars??2,interceptMin:(o.intercept_min_m??35)*DATA_PXM,   // умная погоня (js/carai.js)
    surround:(o.surround_m??6)*DATA_PXM,surroundV:(o.surround_speed_kmh??8)/3.6*DATA_PXM/60,surroundReach:(o.surround_reach_m??60)*DATA_PXM,feeler:(o.feeler_m??7)*DATA_PXM,hold:o.role_hold_s??2.5});
  nums(r,['share','minSp','lead','side','over','brake','reach','direct','predict','intercept','interceptStars','interceptMin','surround','surroundV','surroundReach','feeler','hold'],'law.json › pursuit');return r;})();
// умный трафик (traffic.json › ai, js/carai.js): скорости — px/кадр, расстояния — px, время — кадры там, где так проще считать
const AIP=(()=>{const a=DATA.traffic.ai||{},f=a.follow||{},o=a.overtake||{},h=a.threat||{};
  const r={cruise:a.cruise_spread||[1,1],patience:o.patience_s||[1,2],gap:(f.min_gap_m??2.2)*PXM,time:f.time_gap_s??.8,brake:f.brake??.035,chaseGap:(f.chase_gap_m??.8)*PXM,chaseTime:f.chase_time_s??.2,
    ovt:o.enabled!==false,slow:o.slow_ratio??.72,goalSlow:o.goal_slow_ratio??.72,goalTurn:o.goal_turn_mult??1,look:(o.look_m??38)*PXM,rejoin:(o.rejoin_m??3.5)*PXM,boost:o.boost??1.25,cool:o.cooldown_s??4,turnClear:(o.turn_clear_m??22)*PXM,oncMargin:o.oncoming_margin_s??1.2,
    thr:h.enabled!==false,hor:(h.horizon_s??1.4)*60,range:(h.range_m??16)*PXM,emerg:(h.emergency_s??.45)*60,margin:(h.margin_m??.5)*PXM,objects:a.objects!==false};
  dcheck(r.cruise.length===2&&r.cruise.every(v=>Number.isFinite(v)&&v>0)&&r.cruise[0]<=r.cruise[1],'traffic.json › ai › cruise_spread: нужно [мин, макс]');
  dcheck(r.patience.length===2&&r.patience.every(Number.isFinite)&&r.patience[0]<=r.patience[1],'traffic.json › ai › overtake › patience_s: нужно [мин, макс]');
  nums(r,['gap','time','brake','chaseGap','chaseTime','slow','goalSlow','goalTurn','look','rejoin','boost','cool','turnClear','oncMargin','hor','range','emerg','margin'],'traffic.json › ai');return r;})();
// блокпосты (law.json › roadblocks; нет поля — блокпостов нет). Дистанции — px до K, ширина дороги — метры
const RBLK=(()=>{const b=LAW.roadblocks;if(!b)return null;const w='law.json › roadblocks';
  const pair=k=>{const v=b[k];dcheck(Array.isArray(v)&&v.length===2&&v.every(Number.isFinite)&&v[0]<=v[1],w+' › '+k+': нужно [от, до]');return Array.isArray(v)?v:[1,1];};
  dcheck(Array.isArray(b.interval_by_stars)&&b.interval_by_stars.length>MAXSTARS,w+' › interval_by_stars: нужно '+(MAXSTARS+1)+' чисел');
  return{minStars:b.min_stars,every:b.interval_by_stars,max:b.max_active,rank:b.min_rank,minW:b.min_road_width_m,wideW:b.wide_street_width_m,dist:pair('distance').map(U),
    ang:b.ahead_angle_deg*PI/180,cars:pair('cars'),crew:b.crew_per_car,crewMax:b.crew_max,post:U(b.post_radius),spikes:b.spikes_from_stars,flat:b.flat_tire_speed};})();
// ---------- ОРУЖИЕ ----------
// урон по людям и машинам, пауза между выстрелами (с), магазин, перезарядка (с), дальность (px до K),
// разброс (рад), радиус, в котором выстрел слышат и пугаются, патроны в найденном стволе
const WEAPONS={};
for(const[id,g]of Object.entries(DATA.weapons.weapons)){
  WEAPONS[id]=g.melee?{label:t('weapons.'+id),slot:g.slot||1,melee:true,dmg:g.damage??34,carDmg:g.car_damage??0,objDmg:g.object_damage??0,assistR:g.assist_radius??0,assistCone:(g.assist_cone_deg??0)*PI/180,bossMul:g.boss_mult??1}:{label:t('weapons.'+id),slot:g.slot||4,ammoType:g.ammo_type||null,dmg:g.damage,carDmg:g.car_damage,rate:g.fire_interval,clip:g.clip,reload:g.reload,range:U(g.range),spread:g.spread,noise:g.noise,start:g.pickup_ammo,drop:g.drop_ammo??g.clip,dropCrim:g.drop_ammo_criminal??Math.ceil((g.drop_ammo??g.clip)/2),auto:!!g.auto,
    shells:g.shells_per_shot||1,pellets:g.pellets||1,step:(g.pellet_step_deg||0)*PI/180,falloff:!!g.falloff,   // дробовик: веер из pellets дробин через step рад, урон падает до нуля к range
    bfg:g.bfg?(b=>({speed:b.ball_speed_mps*DATA_PXM/60,range:b.ball_range_m*DATA_PXM,rad:b.ball_radius_m*DATA_PXM,blastR:b.blast_radius_m*DATA_PXM,blastCar:b.blast_car_damage,blastPl:b.blast_player_damage,push:b.blast_push,
      delay:b.ray_delay_s,rayR:b.ray_radius_m*DATA_PXM,rayRange:b.ray_range_m*DATA_PXM,rayDmg:b.ray_damage,rayCar:b.ray_car_damage,rayCyber:b.ray_cyber_damage}))(g.bfg):null,   // BFG (bfg.js): шар и лучи, метры → px, скорость — px/кадр
    plasma:g.plasma?(b=>({speed:b.bolt_speed_mps*DATA_PXM/60,rad:b.bolt_radius_m*DATA_PXM,splashR:b.splash_radius_m*DATA_PXM,splashDmg:b.splash_damage_mult,splashCar:b.splash_car_mult}))(g.plasma):null,   // плазмомёт (plasma.js): метры → px, скорость — px/кадр
    spin:g.spin?{stages:g.spin.stages.map(x=>({n:x.shots,rate:x.shots_per_s})),full:g.spin.full_shots_per_s,down:g.spin.spin_down_mult}:null,   // раскрутка стволов (heavy.js): ступени [до скольки секунд раскрутки, выстрелов в секунду]
    rocket:g.rocket?(b=>({speed:b.speed_mps*DATA_PXM/60,range:b.range_m*DATA_PXM,rad:b.radius_m*DATA_PXM,blastR:b.blast_radius_m*DATA_PXM,blastCar:b.blast_car_damage,blastPl:b.blast_player_damage,push:b.blast_push,blastMob:b.blast_mob_damage}))(g.rocket):null,   // базука (heavy.js): метры → px, скорость — px/кадр
    flame:g.flame?(b=>({speed:b.speed_mps*DATA_PXM/60,range:b.range_m*DATA_PXM,rad:b.radius_m*DATA_PXM,chance:b.ignite_chance,floor:b.floor_fire_chance}))(g.flame):null,   // огнемёт (heavy.js)
    freeze:g.freeze?(b=>({speed:b.speed_mps*DATA_PXM/60,range:b.range_m*DATA_PXM,rad:b.radius_m*DATA_PXM,ped:b.ped_chill,car:b.car_chill,mob:b.mob_chill,decay:b.chill_decay_per_s,pedS:b.ped_freeze_s,carS:b.car_freeze_s,mobS:b.mob_freeze_s}))(g.freeze):null,   // фриз (freeze.js)
    npc:g.npc?{dmg:g.npc.damage_mult,burst:g.npc.burst||null,pause:g.npc.pause_mult||1}:null};
  if(g.plasma)nums(WEAPONS[id].plasma,Object.keys(WEAPONS[id].plasma),'weapons.json › '+id+' › plasma');
  if(g.spin)nums(WEAPONS[id].spin,['full','down'],'weapons.json › '+id+' › spin');
  if(g.rocket)nums(WEAPONS[id].rocket,Object.keys(WEAPONS[id].rocket),'weapons.json › '+id+' › rocket');
  if(g.flame)nums(WEAPONS[id].flame,Object.keys(WEAPONS[id].flame),'weapons.json › '+id+' › flame');
  if(g.freeze)nums(WEAPONS[id].freeze,Object.keys(WEAPONS[id].freeze),'weapons.json › '+id+' › freeze');
  if(g.bfg)nums(WEAPONS[id].bfg,Object.keys(WEAPONS[id].bfg),'weapons.json › '+id+' › bfg');
  if(!g.melee)nums(WEAPONS[id],['dmg','carDmg','rate','clip','reload','range','spread','noise','start'],'weapons.json › '+id);}
dcheck(WEAPONS[BURG.ak.gun]&&!WEAPONS[BURG.ak.gun].melee,'jobs.json › burglar › akimbo: нет оружия «'+BURG.ak.gun+'»');
dcheck(WEAPONS.fist&&WEAPONS.pistol,'weapons.json: нужны fist и pistol (на них пока ссылается код)');
const isGun=id=>!!WEAPONS[id]&&!WEAPONS[id].melee;
dcheck(isGun(BEAT.weapon),'law.json › beat › weapon: нет огнестрельного оружия «'+BEAT.weapon+'»');
for(const[id,u]of Object.entries(UNITS))dcheck(isGun(u.gun),'law.json › units › '+id+' › weapon: нет огнестрельного оружия «'+u.gun+'»');
for(const[id,u]of Object.entries(UNITS)){const w='law.json › units › '+id;
  if(u.driverGun)dcheck(isGun(u.driverGun.gun),w+' › driver_weapon: нет огнестрельного оружия «'+u.driverGun.gun+'»');
}
// бонусы за посадку (jobs.json › board_rewards): машина и оружие должны существовать
for(const r of DATA.jobs.board_rewards||[]){const w='jobs.json › board_rewards › '+r.vehicle;dcheck(SPECS[r.vehicle],w+': нет такой машины');
  if(r.effect.op==='give_weapon')dcheck(isGun(r.effect.weapon)&&Number.isFinite(r.effect.ammo),w+': give_weapon — нужно огнестрельное weapon и ammo');
  if(r.effect.op==='armor')dcheck(Number.isFinite(r.effect.value),w+': armor — нужно value');}
for(const[id,u]of Object.entries(UNITS))if(SPECS[id]){const m=Math.max(...[].concat(u.crew))+u.cab;   // экипаж отряда должен помещаться в его машину
  dcheck(m<=SPECS[id].seats,'law.json › units › '+id+': экипаж '+m+' не помещается в машину ('+SPECS[id].seats+' мест, vehicles.json › '+id+' › seats)');}
for(const[id,u]of Object.entries(UNITS))dcheck(UNITS[u.look],'law.json › units › '+id+' › look: нет отряда «'+u.look+'»');
// военная часть (law.json › military_base): солдаты кучками на территории, иногда выезжает джип. Дистанции — px до K
const MBASE=(()=>{const b=LAW.military_base;if(!b)return null;const w='law.json › military_base';
  const g=b.group_size;dcheck(Array.isArray(g)&&g.length===2&&g.every(Number.isInteger)&&g[0]>=1&&g[0]<=g[1],w+' › group_size: нужно [от, до], от ≥ 1');
  dcheck(UNITS[b.jeep],w+' › jeep: нет отряда «'+b.jeep+'»');
  const o={soldiers:b.soldiers,group:Array.isArray(g)?g:[2,3],alert:U(b.alert_radius),leash:U(b.leash),jeep:b.jeep,jeepChance:b.jeep_chance,jeepMax:b.jeep_max,jeepNear:b.jeep_near};
  nums(o,['soldiers','alert','leash','jeepChance','jeepMax','jeepNear'],w);
  const f=b.officer;o.officer=f?{hp:f.health,gun:f.weapon,shirt:f.shirt}:null;
  if(f)dcheck(isGun(f.weapon),w+' › officer › weapon: нет огнестрельного оружия «'+f.weapon+'»');
  return o;})();
// налёт истребителей (law.json › air_strike): игрок на вертолёте в воздухе и в розыске — самолёты охотятся за вертолётом (js/jet.js)
const AIRS=(()=>{const b=LAW.air_strike;if(!b)return null;const w='law.json › air_strike',d=b.spawn_distance_m;
  dcheck(Array.isArray(d)&&d.length===2&&d[0]<=d[1],w+' › spawn_distance_m: нужно [от, до]');dcheck(SPECS[b.unit]&&SPECS[b.unit].jet,w+' › unit: нет самолёта «'+b.unit+'» (блок jet в vehicles.json)');
  const o={stars:b.min_stars,hv:{limit:b.havoc.limit,ped:b.havoc.ped,car:b.havoc.car,decay:b.havoc.decay_per_s},cool:b.cooldown_s,squad:b.squad,max:b.max_active,spawn:(Array.isArray(d)?d:[450,600]).map(x=>x*DATA_PXM),leave:b.leave_after_s,gone:b.despawn_distance_m*DATA_PXM,unit:b.unit};
  nums(o,['stars','cool','squad','max','leave','gone'],w);nums(o.hv,Object.keys(o.hv),w+' › havoc');return o;})();
const STATION_TYPES=LAW.parked_at_station||[];
for(const id of STATION_TYPES)dcheck(UNITS[id],'law.json › parked_at_station: нет отряда «'+id+'»');
// ---------- БАНДЫ ----------
// «Черепа» ездят по городу на спорткарах; внутри 2–3 бандита с пистолетами. Пока не трогаешь — не трогают.
// стрельнул по ним, протаранил, полез в их тачку, задел своих — выскакивают и палят; убежал далеко — успокаиваются.
// мафия: в костюмах и шляпах, стреляют реже, но точнее и больнее, держатся дальше. Механика общая, параметры свои.
// боевой дух (factions.json › morale): после потерь или ранения бандит может отступить (js/gangs.js, moraleLoss / retreatStep)
function morale(m,where){m=m||{};const o={losses:m.losses,chance:m.retreat_chance,below:m.retreat_below_health,time:m.retreat_time,run:m.run_speed,radius:U(m.radius)};
  nums(o,Object.keys(o),where+' › morale');return o;}
const FAC={};
for(const[id,g]of Object.entries(DATA.factions.gangs)){const w='factions.json › gangs › '+id;dcheck(SPECS[g.vehicle],w+': нет машины «'+g.vehicle+'» в vehicles.json');
  FAC[id]={st:shooter(g.shooter||{},w,true),car:g.vehicle,name:t('gangs.'+id),col:g.color||'#ffffff',outfits:colorsOf(g.outfits,w+' › outfits'),
    crew:g.crew||{min:2,extra_chance:0},bailAt:g.bail_at_health??.8,spawnChance:g.car_spawn_chance??0,gun:g.weapon||'pistol',morale:morale(g.morale,w)};
  {const sg=g.street_group||{},sz=sg.size||[2,3];FAC[id].group={min:sz[0],max:Math.max(sz[0],sz[1]),hassle:U(sg.hassle_radius),hassleT:sg.hassle_time};nums(FAC[id].group,['min','max','hassle','hassleT'],w+' › street_group');}   // кучка на тротуаре
  if(SPECS[g.vehicle])dcheck(FAC[id].crew.min+(FAC[id].crew.extra_chance>0)<=SPECS[g.vehicle].seats,w+' › crew: не помещается в «'+g.vehicle+'» ('+SPECS[g.vehicle].seats+' мест)');
  dcheck(isGun(FAC[id].gun),w+' › weapon: нет огнестрельного оружия «'+FAC[id].gun+'»');
  FAC[id].st.band=g.bandana||'#8e3fd6';}
dcheck(FAC.skull,'factions.json › gangs: нужна skull (на неё пока ссылается код)');
// сцены за окном метро (metro.json › scenes): ссылки на банды, отряды и машины — здесь, когда известны FAC и UNITS
if(METRO.scenes)for(const[id,k]of Object.entries(METRO.scenes.kinds)){const ww='metro.json › scenes › kinds › '+id;
  for(const f of[k.gang,...(k.gangs||[])])if(f!=null)dcheck(FAC[f],ww+': нет банды «'+f+'»');
  if(k.law!=null)dcheck(UNITS[k.law]&&SPECS[k.law],ww+' › law: нет отряда с машиной «'+k.law+'»');
  if(k.runner!=null)dcheck(SPECS[k.runner],ww+' › runner: нет машины «'+k.runner+'»');
  for(const v of k.vehicles||[])dcheck(SPECS[v],ww+' › vehicles: нет машины «'+v+'»');
}
const GANG=FAC.skull?FAC.skull.st:{};
// стрельба из окна едущей машины (factions.json › drive_by; js/gangs.js, updDriveBy)
const DRIVE_BY=(()=>{const d=DATA.factions.drive_by||{},w='factions.json › drive_by',o={on:d.enabled??false,bandits:d.bandits??false,minSp:(d.min_speed_kmh??12)/3.6*DATA_PXM/60,range:U(d.range??230),arc:(d.arc_deg??180)*PI/180,
  lean:d.lean_time??.35,seat:d.seat_x??.1,hold:U(d.hold_distance??120),stuck:d.stuck_time??2.5,slow:d.fire_mult??1.5};
  nums(o,['minSp','range','arc','lean','seat','hold','stuck','slow'],w);return o;})();
// бандиты из патруля (Tab): сколько на машину, сколько машин максимум, сколько секунд можно быть вне полицейской машины
const BAN=DATA.factions.bandits;
const VIG=Object.assign(shooter(BAN.shooter||{},'factions.json › bandits'),{crew:BAN.crew_per_car??3,maxCars:BAN.max_cars??4,back:BAN.return_to_car_time??30,vehicles:BAN.vehicles||['sedan']});
for(const tv of VIG.vehicles)dcheck(SPECS[tv],'factions.json › bandits › vehicles: нет машины «'+tv+'»');
VIG.heavy=BAN.heavy_weapons||[];VIG.morale=morale(BAN.morale,'factions.json › bandits');
for(const h of VIG.heavy)dcheck(isGun(h.weapon),'factions.json › bandits › heavy_weapons: нет огнестрельного оружия «'+h.weapon+'»');
// ствол бандита патруля на уровне L: чаще всего пистолет, на поздних уровнях иногда мощнее
function banditGun(L){for(const h of VIG.heavy)if(L>=h.min_level&&R()<h.chance)return h.weapon;return 'pistol';}
// ---------- ПЕШЕХОДЫ, ТРАФИК, ПРЕДМЕТЫ ----------
const PEDS=DATA.peds,SHIRT=colorsOf(PEDS.shirts,'peds.json › shirts'),SKIN=colorsOf(PEDS.skins,'peds.json › skins');
dcheck(Number.isFinite(PEDS.speed_scale)&&PEDS.speed_scale>0,'peds.json › speed_scale: нужно число больше 0');
const FOOT=PEDS.speed_scale||1;                    // множитель скорости всех людей пешком (игрок, прохожие, копы, бандиты)
// нрав прохожих (peds.json › temper): кто даёт сдачи, как бьёт, когда бросает драку (js/peds.js, updBrawler)
const TEMPER=(()=>{const m=PEDS.temper||{},o={fight:m.fight_back_chance,fightArmed:m.fight_back_armed,join:m.join_friend_chance,dmg:m.punch_damage,rate:m.punch_interval,
  reach:U(m.reach),speed:m.chase_speed,time:m.fight_time,giveUp:U(m.give_up_distance),fleeHp:m.flee_below_health,
  reclaim:m.reclaim_chance};nums(o,Object.keys(o),'peds.json › temper');return o;})();
// тела людей (peds.json › body): радиус, в котором люди расталкиваются, и какая доля сдвига достаётся игроку (js/peds.js, bumpPeds)
const BODY=(()=>{const m=PEDS.body||{},o={r:U(m.radius),player:m.player_share};nums(o,Object.keys(o),'peds.json › body');return o;})();
// посадка в машину с анимацией (peds.json › board): подбежать к двери, открыть, выдернуть водителя, сесть (js/player.js, jackTick; общее с NPC — js/boarding.js)
const BOARD=(()=>{const m=PEDS.board||{},o={reach:m.reach_time,reachSpeed:U(m.reach_speed),open:m.door_open_time,pull:m.pull_time,dragV:U(m.drag_max_speed),enter:m.enter_time,crawl:m.crawl_time,settle:m.settle_time,seatBack:m.seat_back,exitV:U(m.exit_speed),queue:m.exit_queue_time,close:m.door_close_time,
  stand:U(m.stand_off),lean:U(m.lean),grab:U(m.grab_distance),giveSide:m.other_door_after,throwV:U(m.throw_speed),tumble:m.tumble_time,lie:m.lie_time,doorX:m.door_front,doorLen:m.door_length,doorAng:m.door_angle_deg*PI/180,rearOpen:m.rear_open_time??.45,rearClose:m.rear_close_time??.6,rearAng:(m.rear_angle_deg??105)*PI/180,rearStay:m.rear_stay_s??1.1};
  nums(o,Object.keys(o),'peds.json › board');return o;})();
// разговоры (peds.json › talk): кто, когда и сколько болтает (js/peds.js, tryChat / tickChat)
const TALK=(()=>{const m=PEDS.talk||{},du=m.duration||[],tu=m.turn||[],o={chance:m.chance,r:U(m.radius),dur0:du[0],dur1:du[1],cd:m.cooldown,turn0:tu[0],turn1:tu[1],
  pair:m.spawn_pair_chance,notice:U(m.notice_radius),noticeT:m.notice_time};nums(o,Object.keys(o),'peds.json › talk');return o;})();
// ---------- КАМЕРА, АВТОПРИБЛИЖЕНИЕ И ПРИЦЕЛ (data/camera.json) ----------
const CAMERA=(()=>{const C=DATA.camera,w='camera.json',A=C.auto_zoom||{},M=C.mouse_move||{};
  nums(A,['stand','walk','stand_delay_s','ease_s','car_slow','car_fast','car_fast_kmh','attacker_hold_s','attacker_margin','attacker_min_zoom'],w+' › auto_zoom');
  nums(M,['dead_zone_px'],w+' › mouse_move');const P=C.presets||{},L=C.zoom_limits||{};nums(L,['min','max'],w+' › zoom_limits');nums(P,['near','mid','far','manual'],w+' › presets');
  return{presets:{near:P.near,mid:P.mid,far:P.far,manual:P.manual},zoomMin:L.min,zoomMax:L.max,dead:M.dead_zone_px,stand:A.stand,walk:A.walk,standDelay:A.stand_delay_s,ease:A.ease_s,carSlow:A.car_slow,carFast:A.car_fast,
    carFastV:A.car_fast_kmh/3.6*DATA_PXM/60,hitHold:A.attacker_hold_s,hitMargin:A.attacker_margin,hitMinZ:A.attacker_min_zoom,
    metroRide:A.metro_ride??1,metroLook:A.metro_look_s??0};})();   // в поезде метро: масштаб «из окна» и взгляд вперёд по ходу
const TRAFFIC=DATA.traffic;
// группы машин (vehicles.json › groups): id → { машина: вес }; случайную машину группы (или нескольких) выбирает carFromGroups (js/parked.js)
const CAR_GROUPS={};
for(const[g,o]of Object.entries(DATA.vehicles.groups||{})){const w='vehicles.json › groups › '+g;CAR_GROUPS[g]={};
  for(const[id,wt]of Object.entries(o.cars||{})){if(dcheck(SPECS[id],w+': нет машины «'+id+'»')&&dcheck(Number.isFinite(wt)&&wt>0,w+' › '+id+': вес должен быть > 0'))CAR_GROUPS[g][id]=wt;}
  dcheck(Object.keys(CAR_GROUPS[g]).length>0,w+': группа пуста');}
// припаркованные машины карты (traffic.json › parked), расстояния — px мира
const PARK=(()=>{const p=TRAFFIC.parked||{spawn_m:100,despawn_m:150},w='traffic.json › parked';
  dcheck(Number.isFinite(p.spawn_m)&&p.spawn_m>0&&Number.isFinite(p.despawn_m)&&p.despawn_m>p.spawn_m,w+': нужны числа 0 < spawn_m < despawn_m');
  dcheck(p.fill==null||(Number.isFinite(p.fill)&&p.fill>=0&&p.fill<=1),w+': fill — число 0…1');
  return{spawn:p.spawn_m*DATA_PXM,despawn:p.despawn_m*DATA_PXM,fill:p.fill==null?1:p.fill};})();
const POP=TRAFFIC.population||{cars:20,peds:38};   // сколько машин и людей держать вокруг игрока (traffic.json › population)
for(const tv in TRAFFIC.civilian_cars)dcheck(SPECS[tv],'traffic.json › civilian_cars: нет машины «'+tv+'»');
// сколько пассажиров у гражданской машины: веса для 0, 1, 2… (traffic.json › passengers)
const PAX_W=Object.fromEntries((TRAFFIC.passengers||[1]).map((w,i)=>[i,w]));
// машины, которые открывает такси (jobs.json › rewards, op unlock_car): сколько пассажиров нужно довезти
for(const r of DATA.jobs.rewards||[])if(r.effect.op==='unlock_car'){const s=SPECS[r.effect.car];if(dcheck(s,'jobs.json › rewards: нет машины «'+r.effect.car+'»'))s.unlock={rides:r.at};}
for(const id in SPECS)if(SPECS[id].unlock)dcheck(TRAFFIC.civilian_cars[id]>0,'vehicles.json › '+id+' › unlock: машины нет в traffic.json › civilian_cars — открывать нечего');
for(const f in TRAFFIC.street_gangs.factions)dcheck(FAC[f],'traffic.json › street_gangs: нет банды «'+f+'»');
const PICK=DATA.pickups;
dcheck(WEAPONS[PICK.ammo_box.weapon],'pickups.json › ammo_box: нет оружия «'+PICK.ammo_box.weapon+'»');
for(const[grp,ids]of[['cars',Object.keys(SPECS)],['car_roles',Object.keys(SPECS)],['car_blurbs',Object.keys(SPECS)],['weapons',Object.keys(WEAPONS)],['gangs',Object.keys(FAC)],['gang_bail',Object.keys(FAC)]])
  for(const id of ids)dcheck(I18N.def.map.has(grp+'.'+id),'locales/'+I18N.def.id+'.xml: нет строки <'+grp+'> › '+id);
dcheck(t.list('wanted.by_stars').length>MAXSTARS,'locales: в <wanted> › by_stars нужно '+(MAXSTARS+1)+' строк');
// ---------- ОБЪЕКТЫ-АССЕТЫ КАРТЫ (data/objects.json, экземпляры — CityMap objects[], код — js/objects.js) ----------
// Размеры ассета — метры масштаба машин → px (× DATA_PXM); скорость сноса — км/ч → px/кадр; цвета света — [r,g,b].
// parseObjAsset(raw, где, ошибка) разбирает и ассет из каталога, и его копию с переопределениями экземпляра (props).
const OBJVIEW=(()=>{const v=DATA.objects.view||{},s=v.shadow||{};return{par:v.parallax_per_m??.006,sa:s.alpha??.22};})();
// деревья (objects.json › trees, код — js/trees.js): ствол — доля кроны; прочность и скорость сноса — для кроны ref_crown_m (м карты),
// у дерева крупнее/мельче — пропорционально; скорость сноса — км/ч → px/кадр, как у объектов
const TREEDEF=(()=>{const T=DATA.objects.trees||{},C=T.colors||{},w='objects.json › trees';
  const o={trunk:T.trunk_ratio??.12,ref:T.ref_crown_m??3,hp:T.hp??300,carV:(T.car_kmh??45)/3.6*DATA_PXM/60,carDmg:T.car_damage??10,slow:T.car_slow??.55,
    fall:T.fall_s??1.1,debris:T.debris&&T.debris.length?T.debris:['#2d6b27','#6b4a2b'],
    col:{trunk:C.trunk||'#5b3d22',stump:C.stump||'#8a6440',crown:C.crown||'#2a6224',light:C.light||'#3a7e31'}};
  nums(o,['trunk','ref','hp','carV','carDmg','slow','fall'],w);return o;})();
function parseObjAsset(A,w,bad=dcheck){
  const m=DATA_PXM,rgb=h=>{const n=parseInt(String(h).slice(1),16)||0;return[n>>16&255,n>>8&255,n&255];};
  const cols=A.colors||{},paint=(v,k)=>{if(v==null)return null;if(v[0]==='$'){bad(cols[v.slice(1)],w+' › '+k+': нет цвета «'+v.slice(1)+'» в colors');return cols[v.slice(1)]||'#ff00ff';}
    bad(HEX.test(v),w+' › '+k+': нужен цвет #rrggbb или $имя');return v;};
  const KINDS=['circle','rect','line','poly','pole'];
  const shapes=(L,k)=>(Array.isArray(L)?L:[]).map((S,i)=>{const kind=KINDS.find(q=>Array.isArray(S[q])),wk=w+' › '+k+'['+i+']';
    if(!bad(kind,wk+': нужна одна из фигур '+KINDS.join(', ')))return null;
    return{kind,v:S[kind],fill:paint(S.fill,k+'['+i+'].fill'),stroke:paint(S.stroke,k+'['+i+'].stroke'),lw:S.lw??.1,r:S.r||0,h:S.h_m||0,glow:!!S.glow};}).filter(Boolean);
  const o={name:A.name||'',shadow:!!A.shadow,draw:shapes(A.draw,'draw'),col:null,brk:null,light:null};
  bad(o.draw.length,w+' › draw: нужна хотя бы одна фигура');
  const C=A.collider;
  if(C){const at=C.at_m||[0,0];o.col={box:C.shape==='box',r:(C.r_m||0)*m,hw:(C.size_m||[0,0])[0]*m/2,hh:(C.size_m||[0,0])[1]*m/2,ox:at[0]*m,oy:at[1]*m};
    bad(o.col.box?o.col.hw>0&&o.col.hh>0:o.col.r>0,w+' › collider: нужен r_m (circle) или size_m (box)');
    o.col.rad=o.col.box?Math.hypot(o.col.hw,o.col.hh):o.col.r;}
  const B=A.breakable;
  if(B){bad(B.hp>0,w+' › breakable › hp: нужно число больше 0');
    o.brk={hp:B.hp,carV:B.car_kmh==null?null:B.car_kmh/3.6*DATA_PXM/60,carDmg:B.car_damage||0,slow:B.car_slow??.8,bullets:B.bullets!==false,boom:B.explosions!==false,
      debris:B.debris&&B.debris.length?B.debris:['#777777'],respawn:B.respawn!==false,solid:!!B.solid,impact:B.fall!=='object',draw:B.draw?shapes(B.draw,'breakable › draw'):null};}
  const L=A.light;
  if(L){const at=Array.isArray(L.at_m)&&Array.isArray(L.at_m[0])?L.at_m:[L.at_m||[0,0]];
    bad(HEX.test(L.color||''),w+' › light › color: нужен цвет #rrggbb');bad(L.radius_m>0,w+' › light › radius_m: нужно число больше 0');
    bad((L.on_from==null)===(L.on_to==null),w+' › light: on_from и on_to задаются вместе');
    o.light={at:at.map(p=>[p[0]*m,p[1]*m]),r:(L.radius_m||1)*m,col:rgb(L.color),a:L.intensity??1,from:L.on_from,to:L.on_to,flicker:L.flicker||0};}
  return o;}
const OBJASSETS={};
dcheck(DATA.objects.format==='r404-objects'&&DATA.objects.version===1,'objects.json: нужен format "r404-objects", version 1');
for(const id in DATA.objects.objects)OBJASSETS[id]=parseObjAsset(DATA.objects.objects[id],'objects.json › '+id);
// кибердемон (data/cyberdemon.json, js/cyberdemon.js): метры → px, скорости — px/кадр (как у ракет вертолёта)
const CYBER=(()=>{const C=DATA.cyberdemon,f=C.fire,r=C.rocket,s=C.spawn,w='cyberdemon.json',m=DATA_PXM;
  const o={hp:C.hp,rad:C.radius_m*m,speed:C.speed_mps*m/60,turn:C.turn_rad_s,reward:C.reward,rewardCar:C.reward_car,stompDmg:C.stomp.car_damage_s,stompPush:C.stomp.push,
    charge:s.charge_s,decay:s.decay_s,floor:s.skull_floor,minD:s.min_m*m,maxD:s.max_m*m,portal:s.portal_s,
    range:f.range_m*m,stand:f.stand_m*m,burst:f.burst,gap:f.burst_gap_s,reload:f.reload_s,aim:f.aim_deg*PI/180,lead:f.lead,spread:f.spread_deg*PI/180,
    copMul:C.cop_damage_mul,
    melee:{range:C.melee.range_m*m,chase:C.melee.chase_m*m,arc:C.melee.arc_deg*PI/180,swing:C.melee.swing_s,cooldown:C.melee.cooldown_s,dmg:C.melee.damage,carDmg:C.melee.car_damage,push:C.melee.push},   // ближняя атака когтями
    rk:{speed:r.speed_mps*m/60,range:r.range_m*m,radius:r.blast_radius_m*m,carDmg:r.car_damage,plDmg:r.player_damage,push:r.push,demon:true}};
  nums(o,Object.keys(o).filter(k=>k!=='rk'&&k!=='melee'&&k!=='rewardCar'),w);nums(o.melee,Object.keys(o.melee),w+' › melee');nums(o.rk,Object.keys(o.rk).filter(k=>k!=='demon'),w+' › rocket');return o;})();
// ад (data/hell.json, js/hell.js): метры → px, скорости — px/с (в аду шаг по времени dt, а не по кадру)
const HELLC=(()=>{const C=DATA.hell,m=DATA_PXM,w='hell.json',mobs={};
  for(const[id,s]of Object.entries(C.mobs)){const sh=s.shot,me=s.melee,ch=s.charge,rm=s.ram,sm=s.summon,en=s.enrage,
    o={hp:s.hp,r:s.radius_m*m,speed:s.speed_mps*m,turn:s.turn_rad_s,sight:s.sight_m*m,ai:s.ai,fly:!!s.fly,drop:s.drop_chance||0,
      melee:me?{range:me.range_m*m,dmg:me.damage,cd:me.cooldown_s}:null,
      shot:sh?{kind:sh.kind,dmg:sh.damage,speed:(sh.speed_mps||0)*m,cd:sh.cooldown_s,wind:sh.wind_s,range:sh.range_m*m,keep:sh.keep_m*m,count:sh.count||1,fan:(sh.fan_deg||0)*PI/180,
        spread:(sh.spread_deg||0)*PI/180,rad:(sh.radius_m||.5)*m,col:sh.color||'orange'}:null,
      charge:ch?{range:ch.range_m*m,mul:ch.speed_mult,time:ch.time_s,cd:ch.cooldown_s}:null,
      ram:rm?{dmg:rm.damage,cd:rm.cooldown_s,bounce:rm.bounce_s}:null,
      summon:sm?{mob:sm.mob,n:sm.count,at:sm.at_hp}:null,enrage:en?{at:en.at_hp,speed:en.speed_mult,cd:en.cooldown_mult}:null};
    nums(o,['hp','r','speed','turn','sight','drop'],w+' › '+id);if(o.shot)nums(o.shot,['dmg','speed','cd','wind','range','keep','rad'],w+' › '+id+' › shot');
    if(sm)dcheck(C.mobs[sm.mob],w+' › '+id+' › summon: нет врага «'+sm.mob+'»');
    mobs[id]=o;}
  const rows=C.map,o={cell:C.cell_m*m,lava:C.lava_damage_s,gateOn:C.gate_opens_on,startGun:C.start_gun,reward:C.reward,drops:C.drops,pick:C.pickups,mobs,rows,w:rows[0].length,h:rows.length};
  dcheck(rows.every(r=>r.length===o.w),w+' › map: все строки должны быть одной длины');
  for(const id of[o.gateOn,o.startGun.gun,o.pick.gun,o.pick.ammo_gun])dcheck(WEAPONS[id],w+': нет оружия «'+id+'»');
  for(const k of['@','G','B','E'])dcheck(rows.filter(r=>r.includes(k)).length===1&&rows.join('').split(k).length===2,w+' › map: символ «'+k+'» должен встречаться ровно один раз');
  o.peace={greet:C.peace?C.peace.greet_delay_s:0};
  nums(o,['cell','lava','w','h'],w);return o;})();
if(DERR.length){dataFail(DERR.join('\n'));throw new Error('data: '+DERR.join('; '));}
// смена языка на лету (boot.js › setLang): названия, которые собраны из переводов один раз при запуске
I18N.hooks.push(()=>{
  for(const id in SPECS)Object.assign(SPECS[id],{name:t('cars.'+id),role:t('car_roles.'+id),blurb:t('car_blurbs.'+id)});
  for(const id in WEAPONS)WEAPONS[id].label=t('weapons.'+id);
  for(const id in FAC)FAC[id].name=t('gangs.'+id);});
