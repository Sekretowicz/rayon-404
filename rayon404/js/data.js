// «Район 404» — таблицы из data/*.json: машины, полиция, оружие, банды, пешеходы, трафик, предметы.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// =====================================================================
// СУЩНОСТИ
// =====================================================================
// ---------- ТАБЛИЦЫ ИЗ data/*.json ----------
// В файлах — понятные единицы (км/ч, кг, метры), здесь они переводятся во внутренние: px/кадр, масса седана = 1, px.
// Дистанции (range, calm_distance, alert_radius) в файлах — в px до масштаба мира K, как раньше U(…).
const DATA_PXM=10,DATA_KG=1200;                    // 1 м = 10 px (масштаб реальной карты); масса 1 — седан 1200 кг
const DERR=[],dcheck=(ok,msg)=>{if(!ok)DERR.push(msg);return ok;};
const pickOne=a=>a[R()*a.length|0];
function pickWeighted(w){let t=0;for(const k in w)t+=w[k];let r=R()*t;for(const k in w){r-=w[k];if(r<0)return k;}return Object.keys(w)[0];}
const PAL=DATA.vehicles.palettes;
function colorsOf(c,where){const a=typeof c==='string'?PAL[c]:c;dcheck(Array.isArray(a)&&a.length>0&&a.every(x=>/^#[0-9a-f]{6}$/i.test(x)),where+': нужны цвета #rrggbb или имя палитры, а не '+JSON.stringify(c));return Array.isArray(a)&&a.length?a:['#888888'];}
const nums=(o,keys,where)=>{for(const k of keys)dcheck(Number.isFinite(o[k]),where+': нет числа «'+k+'»');};
// стрелок (копы, банды, бандиты): поля файла → короткие внутренние имена
function shooter(s,where,gang){const o={hp:s.health,dmg:s.damage,carDmg:s.car_damage,rate:s.fire_interval,range:U(s.range),spread:s.spread,react:s.reaction,speed:s.walk_speed};
  if(gang){o.calm=U(s.calm_distance);o.alert=U(s.alert_radius);}nums(o,Object.keys(o),where+' › shooter');return o;}
// машины: длина/ширина — для коллизий и рисования, mass — в столкновениях (седан = 1); grip — гашение бокового скольжения
// за кадр (меньше — цепче); coast — накат без газа (ближе к 1 — дольше катится); steer — как быстро руль доходит до упора (1 — мгновенно)
const SPECS={};
for(const[id,v]of Object.entries(DATA.vehicles.vehicles)){const h=v.handling||{},w='vehicles.json › '+id;
  const s=SPECS[id]={name:t('cars.'+id),role:t('car_roles.'+id),w:Math.round(v.length_m*DATA_PXM),h:Math.round(v.width_m*DATA_PXM),acc:h.accel,brake:h.brake,
    max:v.max_speed_kmh/3.6*DATA_PXM/60,turn:h.turn,hp:v.health,mass:v.mass_kg/DATA_KG,grip:h.grip,coast:h.coast,steer:h.steer??1,colors:colorsOf(v.colors,w+' › colors'),bonus:v.steal_bonus||0};
  nums(s,['w','h','acc','brake','max','turn','hp','mass','grip','coast','steer'],w);}
const REPAINT=colorsOf(DATA.vehicles.repaint_palette||'civilian','vehicles.json › repaint_palette');
const DELIVERY=DATA.vehicles.delivery_reward||{base:120,per_condition:150};
// силовые структуры: кто едет в машине, сколько выходит, как одет; оружие пока у всех — пистолет (COP)
const LAW=DATA.law,MAXSTARS=LAW.max_stars;
for(const k of['star_cooldown','cars_by_stars','foot_cap_by_stars'])dcheck(Array.isArray(LAW[k])&&LAW[k].length>MAXSTARS,'law.json › '+k+': нужно '+(MAXSTARS+1)+' чисел (от 0 до '+MAXSTARS+' звёзд)');
const UNITS={};
for(const[id,u]of Object.entries(LAW.units)){const w='law.json › units › '+id;dcheck(SPECS[id],w+': нет машины «'+id+'» в vehicles.json');
  UNITS[id]={hp:u.health,crew:u.crew_by_stars||u.crew,cab:u.cab||0,shirt:u.shirt};
  dcheck(Array.isArray(UNITS[id].crew)?UNITS[id].crew.length>MAXSTARS:Number.isFinite(UNITS[id].crew),w+': нужен crew (число) или crew_by_stars ('+(MAXSTARS+1)+' чисел)');}
dcheck(UNITS.police&&UNITS.army,'law.json › units: нужны police и army (на них пока ссылается код)');
const LAW_TYPES=Object.keys(UNITS);
const isLaw=type=>LAW_TYPES.includes(type);
for(const d of LAW.dispatch)dcheck(UNITS[d.unit],'law.json › dispatch: нет отряда «'+d.unit+'»');
dcheck(UNITS[LAW.default_unit],'law.json › default_unit: нет отряда «'+LAW.default_unit+'»');
function lawType(){const s=stars(),r=R();   // кого присылают — как в GTA: 4★ спецназ, 5★ ФБР, 6★ армия
  for(const d of LAW.dispatch)if(s>=d.min_stars&&r<d.chance)return d.unit;return LAW.default_unit;}
const COP=shooter(LAW.shooter,'law.json');
// ---------- ОРУЖИЕ ----------
// урон по людям и машинам, пауза между выстрелами (с), магазин, перезарядка (с), дальность (px до K),
// разброс (рад), радиус, в котором выстрел слышат и пугаются, патроны в найденном стволе
const WEAPONS={};
for(const[id,g]of Object.entries(DATA.weapons.weapons)){
  WEAPONS[id]=g.melee?{label:t('weapons.'+id),melee:true}:{label:t('weapons.'+id),dmg:g.damage,carDmg:g.car_damage,rate:g.fire_interval,clip:g.clip,reload:g.reload,range:U(g.range),spread:g.spread,noise:g.noise,start:g.pickup_ammo};
  if(!g.melee)nums(WEAPONS[id],['dmg','carDmg','rate','clip','reload','range','spread','noise','start'],'weapons.json › '+id);}
dcheck(WEAPONS.fist&&WEAPONS.pistol,'weapons.json: нужны fist и pistol (на них пока ссылается код)');
// ---------- БАНДЫ ----------
// «Черепа» ездят по городу на спорткарах; внутри 2–3 бандита с пистолетами. Пока не трогаешь — не трогают.
// стрельнул по ним, протаранил, полез в их тачку, задел своих — выскакивают и палят; убежал далеко — успокаиваются.
// мафия: в костюмах и шляпах, стреляют реже, но точнее и больнее, держатся дальше. Механика общая, параметры свои.
const FAC={};
for(const[id,g]of Object.entries(DATA.factions.gangs)){const w='factions.json › gangs › '+id;dcheck(SPECS[g.vehicle],w+': нет машины «'+g.vehicle+'» в vehicles.json');
  FAC[id]={st:shooter(g.shooter||{},w,true),car:g.vehicle,name:t('gangs.'+id),col:g.color||'#ffffff',outfits:colorsOf(g.outfits,w+' › outfits'),
    crew:g.crew||{min:2,extra_chance:0},bailAt:g.bail_at_health??.8,spawnChance:g.car_spawn_chance??0};
  FAC[id].st.band=g.bandana||'#8e3fd6';}
dcheck(FAC.skull,'factions.json › gangs: нужна skull (на неё пока ссылается код)');
const GANG=FAC.skull?FAC.skull.st:{};
// бандиты из патруля (V): сколько на машину, сколько машин максимум, сколько секунд можно быть вне полицейской машины
const BAN=DATA.factions.bandits;
const VIG=Object.assign(shooter(BAN.shooter||{},'factions.json › bandits'),{crew:BAN.crew_per_car??3,maxCars:BAN.max_cars??4,back:BAN.return_to_car_time??30,vehicles:BAN.vehicles||['sedan']});
for(const t of VIG.vehicles)dcheck(SPECS[t],'factions.json › bandits › vehicles: нет машины «'+t+'»');
// ---------- ПЕШЕХОДЫ, ТРАФИК, ПРЕДМЕТЫ ----------
const PEDS=DATA.peds,SHIRT=colorsOf(PEDS.shirts,'peds.json › shirts'),SKIN=colorsOf(PEDS.skins,'peds.json › skins');
const TRAFFIC=DATA.traffic;
for(const t in TRAFFIC.civilian_cars)dcheck(SPECS[t],'traffic.json › civilian_cars: нет машины «'+t+'»');
for(const f in TRAFFIC.street_gangs.factions)dcheck(FAC[f],'traffic.json › street_gangs: нет банды «'+f+'»');
const PICK=DATA.pickups;
dcheck(WEAPONS[PICK.ammo_box.weapon],'pickups.json › ammo_box: нет оружия «'+PICK.ammo_box.weapon+'»');
for(const[grp,ids]of[['cars',Object.keys(SPECS)],['car_roles',Object.keys(SPECS)],['weapons',Object.keys(WEAPONS)],['gangs',Object.keys(FAC)],['gang_bail',Object.keys(FAC)]])
  for(const id of ids)dcheck(I18N.def.map.has(grp+'.'+id),'locales/'+I18N.def.id+'.xml: нет строки <'+grp+'> › '+id);
dcheck(t.list('wanted.by_stars').length>MAXSTARS,'locales: в <wanted> › by_stars нужно '+(MAXSTARS+1)+' строк');
if(DERR.length){dataFail(DERR.join('\n'));throw new Error('data: '+DERR.join('; '));}
