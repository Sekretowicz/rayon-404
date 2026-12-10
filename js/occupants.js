// «Район 404» — люди в машинах: единственное место, где записано, кто внутри.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- КТО СИДИТ ----------
// c.people — места: 0 — водитель, 1 — рядом с ним, дальше — сзади (у армейского грузовика после UNITS.army.cab — кузов).
// Сидящий — тот же объект, что и пешеход в peds, только пока он в машине, в peds его нет: внешность, здоровье, оружие,
// сторона (cop / gang / bandit) переживают посадку и выход. Никто не появляется «из ниоткуда» при высадке и не пропадает
// при взрыве. p.rider — пассажир по заданию (такси, скорая, сюжет): его не выкидывает тот, кто садится за руль.
// Игрок в списке не значится: за рулём — c.driver='player', пассажиром — c.pass и место c.plSeat.
// c.driver говорит, кто управляет ('ai' | 'player' | null); при 'ai' место 0 занято.
// машина, которой игрок управляет: пассажиром — нет (пушка, смены, гудок и прочее «водительское» — только отсюда)
const drivenCar=()=>player.car&&!player.car.pass?player.car:null;
const carPeople=c=>(c.people||[]).filter(Boolean);
const carArmed=c=>carPeople(c).filter(p=>p.gang||p.bandit||p.chaser).length;   // бандиты и банда внутри (p.chaser — преследователи налёта на склад, missions/heist.js)
const carCops=c=>carPeople(c).filter(p=>p.cop).length;
// сколько силовиков положено машине по штату (law.json › units) при нынешних звёздах — столько садится при появлении
function lawSeats(type,spec){const u=UNITS[type]||UNITS.police,n=Array.isArray(u.crew)?u.crew[stars()]:u.crew;return Math.min(spec.seats,n+(u.cab||0));}
function lawPerson(type){const k=UNITS[type]?type:'police',u=UNITS[k];
  return Object.assign(mkPed(0,0),{cop:true,unit:k,uni:k==='police',hp:u.hp,shirt:u.shirt,gun:u.gun,cd:COP.react+R()*.6,aim:false,flash:0,det:0,da:0});}
function banditPerson(L){return Object.assign(mkPed(0,0),{bandit:true,gun:banditGun(L),hp:VIG.hp,cd:VIG.react+R()*.9,aim:false,flash:0,det:0,da:0});}
// новая машина (из makeCar): с водителем-ИИ — экипаж по штату или водитель с пассажирами (traffic.json › passengers), без него — пустая
function seatCrew(c){
  c.people=Array(c.spec.seats).fill(null);
  if(c.driver!=='ai')return c;
  const n=c.police?Math.max(1,lawSeats(c.type,c.spec)):1+Math.min(+pickWeighted(PAX_W),c.spec.seats-1);   // у танка штат 0, но кто-то за рычагами
  for(let i=0;i<n;i++)c.people[i]=c.police?lawPerson(c.type):mkPed(c.x,c.y);
  return c;
}
// посадить именно этих людей (вместо прежних)
function carFill(c,list){c.people=Array(Math.max(c.spec.seats,list.length)).fill(null);list.forEach((p,i)=>c.people[i]=p);c.gm=null;}
// отдать машину водителю-ИИ: за рулём обязательно кто-то есть
function carSetAI(c){c.driver='ai';if(!c.people[0])c.people[0]=c.police?lawPerson(c.type):mkPed(c.x,c.y);}
// свободное место, начиная с from (место игрока-пассажира занято); -1 — нет
function carFreeSeat(c,from=0){for(let i=from;i<c.spec.seats;i++)if(!c.people[i]&&!(c.pass&&c.plSeat===i))return i;return -1;}
// усадить p на свободное место (миссия может набить сверх мест — тогда в конец). Из peds убирает вызывающий
function carSeat(c,p,from=0){let i=carFreeSeat(c,from);if(i<0)i=Math.max(from,c.people.length);c.people[i]=p;return i;}
// пешеход p садится в машину c
function pedBoard(c,p,from){const i=peds.indexOf(p);if(i>=0)peds.splice(i,1);return carSeat(c,p,from);}
// человек с места i выходит в точку x,y и снова становится пешеходом; null — место пустое. now — без анимации выхода
function carOut(c,i,x,y,now){
  const p=c.people[i];if(!p)return null;
  c.people[i]=null;if(c.gm===p)c.gm=null;
  Object.assign(p,{x,y,vx:0,vy:0,z:0,lv:null,up:false,e:-1,boarded:false,bseat:null,nearT:0,rider:false,chat:null,reclaim:null,flee:0,fight:0,aim:false,gest:0,punch:0,lie:false,tumble:0});
  if(p.cop){p.car=c;p.out=0;}
  peds.push(p);
  if(now)p.exit=null;else exitFx(c,p,i);        // выбирается через дверь (boarding.js); now — выбросило сразу
  return p;
}
// игрок садится за руль, а внутри кто-то остался (не пассажиры задания) — выбираются наружу
function carEvict(c){
  c.people.forEach((o,i)=>{if(!o||o.rider)return;
    let[x,y]=exitSpot(c,i,8);if(solidCircle(x,y,5)){x=c.x;y=c.y;}
    const p=carOut(c,i,x,y);if(!p.cop&&!outArmed(p)){p.flee=6;p.fx=player.x;p.fy=player.y;}});
}
// машина взорвалась: все, кто внутри, остаются лежать рядом
function carBurn(c){
  for(let i=0;i<c.people.length;i++){
    const p=carOut(c,i,c.x+(R()-.5)*50,c.y+(R()-.5)*40,true);
    if(p)Object.assign(p,{dead:true,cop:false,skin:'#3a2a20',a:R()*7,dt:0});}
}
