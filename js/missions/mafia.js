// «Район 404» — мафия особняка: две сюжетные партии подряд (бильярд, потом покер), ход миссий — data/story.json (mafia_billiards, mafia_poker).
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
// Здесь только «клей» между сюжетом и столами: шаг `call` включает сюжетную партию (`MAF.mode`), стол сам сообщает исход
// (`mafiaBilResult` из бильярда, `mafiaPokerCheck` из покера) — через `close_s` секунд после победы стол закрывается (`mafiaTableTick`)
// и поднимается флаг миссии (`bil_won` / `poker_won`, его ждёт шаг `wait_flag`): кат-сцена начнётся уже без окна стола. Проигрыш миссию не обрывает: партию можно начать заново (R у бильярда, «в лобби» у покера),
// а у разорившегося игрока дон одалживает на вход (`mafiaLoan`). Числа — data/billiards.json › mission, data/poker.json › mission.
// Расстановка особняка (комнаты, столы, метки `mafia.*`) — tools/mansion.py.
'use strict';
const MAF={mode:null,closeT:0,flag:null};                         // mode: 'bil' | 'poker' — идёт сюжетная партия; flag — что поднять, когда стол закроется
const mafiaOn=m=>MAF.mode===m&&!!STORY.main;                      // партия засчитывается, только пока идёт миссия (смерть и арест её сбрасывают)
function mafiaBilliardsBegin(){MAF.mode='bil';MAF.closeT=0;MAF.flag=null;}
function mafiaPokerBegin(){MAF.mode='poker';MAF.closeT=0;MAF.flag=null;mafiaLoan();}
function mafiaEnd(){MAF.mode=null;MAF.closeT=0;MAF.flag=null;}
// дон одалживает на вход за покерный стол, если у игрока меньше, чем на самый маленький
function mafiaLoan(){
  const D=pokD(),S=D.stakes.find(q=>q.id===D.mission.loan_stake)||D.stakes[0];
  if(money<S.buyin){const n=S.buyin-money;money+=n;toast(t('story.mafia_loan',{n}),'#9fe8ff',3.2);}
}
// исход бильярдной партии (из bilSettle): won — выиграл игрок
function mafiaBilResult(won){
  if(!mafiaOn('bil'))return;
  if(won){MAF.flag='bil_won';MAF.closeT=bilD().mission.close_s;}
  else toast(t('story.mafia_bil_lost'),'#ffb27a',3.4);
}
// раздача кончилась (из pokFinish): добрались до цели — флаг и закрытие стола
function mafiaPokerCheck(){
  if(!mafiaOn('poker')||!POK.players.length||MAF.closeT>0)return;
  const M=pokD().mission;
  if(POK.players[0].chips>=POK.buyin*M.goal_mult){MAF.flag='poker_won';MAF.closeT=M.close_s;}
}
// из billiardsTick / pokerTick (пока стол открыт): закрыть стол после победы, одолжить разорившемуся
function mafiaTableTick(){
  if(MAF.closeT>0&&(MAF.closeT-=dt)<=0){MAF.closeT=0;if(BIL.on)billiardsClose();if(POK.on)pokerClose();if(MAF.flag)storyFlag(MAF.flag);MAF.flag=null;return;}
  if(mafiaOn('poker')&&POK.on&&(POK.phase==='over'||POK.phase==='lobby'))mafiaLoan();
}
// строка цели на столе покера (из pokHelp)
const mafiaPokerGoal=()=>mafiaOn('poker')&&POK.stake?POK.buyin*pokD().mission.goal_mult:0;
