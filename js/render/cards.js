// Игральные карты: рисование колоды целиком на canvas, без картинок.
// Карта — { rank, suit } (rank: 2..10, 'J','Q','K','A'; suit: 'S' пики, 'H' червы, 'D' бубны, 'C' трефы)
// или { joker: 1 | 2 } (1 — красный, 2 — чёрный). Рубашка — pkDrawBack.
// Холст рисует в логических единицах 100×140 (масштаб — по ширине w), так что одна функция
// годится и для стола в особняке, и для крупной витрины (previews/cards-preview.html).
// Лица (валет, дама, король, джокер) — эмодзи системного шрифта в нарисованной рамке.

const PK = {
  W: 100, H: 140,                                  // логический размер карты
  RANKS: [2, 3, 4, 5, 6, 7, 8, 9, 10, 'J', 'Q', 'K', 'A'],
  SUITS: ['S', 'H', 'D', 'C'],
  SUIT_NAME: { S: 'пики', H: 'червы', D: 'бубны', C: 'трефы' },
  RANK_NAME: { J: 'валет', Q: 'дама', K: 'король', A: 'туз' },
  FACE: { J: '🤵', Q: '👸', K: '🤴' },             // эмодзи лиц
  JOKER_EMOJI: '🤡',
  COL: {
    paper: '#fbf8ef', paperEdge: '#d9d2bd', ink: '#1c1c22', red: '#c4262e',
    gold: '#c79a2e', goldDark: '#8a6414',
    // четырёхцветная колода: трефы зелёные, бубны синие (легче различать масти)
    four: { S: '#1c1c22', H: '#c4262e', D: '#1f5fb8', C: '#1d7a3c' },
    two: { S: '#1c1c22', H: '#c4262e', D: '#c4262e', C: '#1c1c22' },
    tint: { S: '#e9e9f0', H: '#f8e3e0', D: '#f8e8d6', C: '#e3efe3' },   // фон рамки лица
    back: { base: '#7a1218', dark: '#4d0a0f', line: '#d8b04a' },
  },
  // расстановка значков 2–10: [столбец 0|1|2, доля высоты 0..1]
  PIPS: {
    2: [[1, 0], [1, 1]],
    3: [[1, 0], [1, .5], [1, 1]],
    4: [[0, 0], [2, 0], [0, 1], [2, 1]],
    5: [[0, 0], [2, 0], [1, .5], [0, 1], [2, 1]],
    6: [[0, 0], [2, 0], [0, .5], [2, .5], [0, 1], [2, 1]],
    7: [[0, 0], [2, 0], [1, .25], [0, .5], [2, .5], [0, 1], [2, 1]],
    8: [[0, 0], [2, 0], [1, .25], [0, .5], [2, .5], [1, .75], [0, 1], [2, 1]],
    9: [[0, 0], [2, 0], [0, .333], [2, .333], [1, .5], [0, .667], [2, .667], [0, 1], [2, 1]],
    10: [[0, 0], [2, 0], [1, .165], [0, .333], [2, .333], [0, .667], [2, .667], [1, .835], [0, 1], [2, 1]],
  },
};

// Цвет масти. opt.four — четырёхцветная колода.
function pkSuitColor(suit, four) {
  return (four ? PK.COL.four : PK.COL.two)[suit];
}

// Контур масти в единичном квадрате −0.5…0.5 (центр в 0,0).
function pkSuitPath(g, suit) {
  g.beginPath();
  if (suit === 'H') {
    g.moveTo(0, -.2);
    g.bezierCurveTo(0, -.46, -.5, -.46, -.5, -.12);
    g.bezierCurveTo(-.5, .2, -.1, .3, 0, .48);
    g.bezierCurveTo(.1, .3, .5, .2, .5, -.12);
    g.bezierCurveTo(.5, -.46, 0, -.46, 0, -.2);
  } else if (suit === 'D') {
    g.moveTo(0, -.5);
    g.quadraticCurveTo(.08, -.2, .36, 0);
    g.quadraticCurveTo(.08, .2, 0, .5);
    g.quadraticCurveTo(-.08, .2, -.36, 0);
    g.quadraticCurveTo(-.08, -.2, 0, -.5);
  } else if (suit === 'S') {
    g.moveTo(0, -.5);
    g.bezierCurveTo(.1, -.28, .5, -.08, .5, .16);
    g.bezierCurveTo(.5, .4, .14, .4, .07, .18);
    g.quadraticCurveTo(.07, .38, .18, .5);
    g.lineTo(-.18, .5);
    g.quadraticCurveTo(-.07, .38, -.07, .18);
    g.bezierCurveTo(-.14, .4, -.5, .4, -.5, .16);
    g.bezierCurveTo(-.5, -.08, -.1, -.28, 0, -.5);
  } else {                                          // трефы
    g.moveTo(.25, -.25); g.arc(0, -.25, .25, 0, Math.PI * 2);
    g.moveTo(.5, .12); g.arc(.25, .12, .25, 0, Math.PI * 2);
    g.moveTo(0, .12); g.arc(-.25, .12, .25, 0, Math.PI * 2);
    g.moveTo(0, -.05); g.lineTo(.07, .1); g.lineTo(.2, .5); g.lineTo(-.2, .5); g.lineTo(-.07, .1); g.closePath();
    g.moveTo(.14, .06); g.arc(0, .06, .14, 0, Math.PI * 2);
  }
  g.closePath();
}

// Значок масти размером s с центром (x,y); flip — вверх ногами (нижняя половина карты).
function pkSuit(g, suit, x, y, s, color, flip) {
  g.save();
  g.translate(x, y);
  if (flip) g.rotate(Math.PI);
  g.scale(s, s);
  g.fillStyle = color;
  pkSuitPath(g, suit);
  g.fill();
  g.restore();
}

function pkRoundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

// Индекс в углу: ранг и масть. flip — зеркальный угол внизу справа.
function pkIndex(g, label, suit, color, flip) {
  g.save();
  if (flip) { g.translate(PK.W, PK.H); g.rotate(Math.PI); }
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `700 ${label.length > 1 ? 17 : 21}px Georgia, "Times New Roman", serif`;
  g.fillText(label, 13, 17);
  pkSuit(g, suit, 13, 34, 13, color, false);
  g.restore();
}

// Заготовка карты: бумага, рамка. Возвращает ничего, чертит от (0,0) до (W,H).
function pkPaper(g) {
  pkRoundRect(g, 0, 0, PK.W, PK.H, 7);
  g.fillStyle = PK.COL.paper;
  g.fill();
  g.lineWidth = 1;
  g.strokeStyle = PK.COL.paperEdge;
  g.stroke();
}

// Лицевая карта (валет / дама / король): рамка с позолотой, эмодзи по центру, масти в углах рамки.
function pkFace(g, rank, suit, color) {
  const x = 21, y = 17, w = 58, h = 106;
  // рамка
  pkRoundRect(g, x, y, w, h, 4);
  g.fillStyle = PK.COL.tint[suit];
  g.fill();
  g.lineWidth = 1.6;
  g.strokeStyle = PK.COL.gold;
  g.stroke();
  pkRoundRect(g, x + 3, y + 3, w - 6, h - 6, 2.5);
  g.lineWidth = .7;
  g.strokeStyle = PK.COL.goldDark;
  g.stroke();
  // две половины, как на настоящих картах: верхняя прямая, нижняя перевёрнутая, посередине шов с мастью
  const cx = x + w / 2, cy = y + h / 2;
  g.strokeStyle = PK.COL.goldDark;
  g.globalAlpha = .6;
  g.lineWidth = .7;
  g.beginPath(); g.moveTo(x + 6, cy); g.lineTo(cx - 8, cy); g.moveTo(cx + 8, cy); g.lineTo(x + w - 6, cy); g.stroke();
  g.globalAlpha = 1;
  pkSuit(g, suit, cx, cy, 10, color, false);
  g.font = '40px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#000';
  g.fillText(PK.FACE[rank], cx, cy - 24);
  g.save();
  g.translate(cx, cy);
  g.rotate(Math.PI);
  g.fillText(PK.FACE[rank], 0, -24);
  g.restore();
  // ранг в верхнем левом и нижнем правом углу рамки
  g.fillStyle = color;
  g.font = '700 9px Georgia, serif';
  g.fillText(rank, x + 9, y + 11);
  g.save(); g.translate(x + w - 9, y + h - 11); g.rotate(Math.PI); g.fillText(rank, 0, 0); g.restore();
}

// Туз: одна большая масть, у пикового — с венком.
function pkAce(g, suit, color) {
  const cx = PK.W / 2, cy = PK.H / 2;
  if (suit === 'S') {
    g.strokeStyle = PK.COL.gold;
    g.lineWidth = 1.4;
    g.beginPath(); g.arc(cx, cy, 30, 0, Math.PI * 2); g.stroke();
    g.lineWidth = .6;
    g.strokeStyle = PK.COL.goldDark;
    g.beginPath(); g.arc(cx, cy, 27, 0, Math.PI * 2); g.stroke();
    pkSuit(g, suit, cx, cy, 44, color, false);
  } else {
    pkSuit(g, suit, cx, cy, 46, color, false);
  }
}

// Значки 2–10.
function pkPips(g, rank, suit, color) {
  const cols = [32, 50, 68], y0 = 25, y1 = 115;
  for (const [c, f] of PK.PIPS[rank]) {
    pkSuit(g, suit, cols[c], y0 + (y1 - y0) * f, 19, color, f > .5);
  }
}

// Джокер: клоун в рамке, надпись по краю.
function pkJoker(g, n) {
  const color = n === 1 ? PK.COL.red : PK.COL.ink;
  const x = 22, y = 18, w = 56, h = 104;
  pkRoundRect(g, x, y, w, h, 4);
  g.fillStyle = n === 1 ? '#f8e3e0' : '#e9e9f0';
  g.fill();
  g.lineWidth = 1.6;
  g.strokeStyle = PK.COL.gold;
  g.stroke();
  pkRoundRect(g, x + 3, y + 3, w - 6, h - 6, 2.5);
  g.lineWidth = .7;
  g.strokeStyle = PK.COL.goldDark;
  g.stroke();
  g.font = '40px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#000';
  g.fillText(PK.JOKER_EMOJI, PK.W / 2, PK.H / 2 - 6);
  // звёзды-бубенцы
  g.fillStyle = color;
  g.font = '12px Georgia, serif';
  g.fillText('★', PK.W / 2 - 14, y + 14);
  g.fillText('★', PK.W / 2 + 14, y + 14);
  g.fillText('★', PK.W / 2 - 14, y + h - 14);
  g.fillText('★', PK.W / 2 + 14, y + h - 14);
  // надпись в углах: вертикально
  for (const flip of [false, true]) {
    g.save();
    if (flip) { g.translate(PK.W, PK.H); g.rotate(Math.PI); }
    g.fillStyle = color;
    g.font = '700 10px Georgia, serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const word = 'JOKER';
    for (let i = 0; i < word.length; i++) g.fillText(word[i], 11, 14 + i * 10.5);
    g.restore();
  }
}

// Нарисовать лицевую сторону. g — контекст, (x,y) — левый верхний угол, w — ширина.
// opt: { four: true } — четырёхцветная колода.
function pkDrawCard(g, card, x, y, w, opt) {
  opt = opt || {};
  g.save();
  g.translate(x, y);
  g.scale(w / PK.W, w / PK.W);
  pkPaper(g);
  if (card.joker) {
    pkJoker(g, card.joker);
  } else {
    const color = pkSuitColor(card.suit, opt.four);
    const label = String(card.rank);
    if (card.rank === 'A') pkAce(g, card.suit, color);
    else if (PK.FACE[card.rank]) pkFace(g, card.rank, card.suit, color);
    else pkPips(g, card.rank, card.suit, color);
    pkIndex(g, label, card.suit, color, false);
    pkIndex(g, label, card.suit, color, true);
  }
  g.restore();
}

// Рубашка: бордовая, золотая решётка, в центре медальон «404» (дом района).
function pkDrawBack(g, x, y, w) {
  const B = PK.COL.back;
  g.save();
  g.translate(x, y);
  g.scale(w / PK.W, w / PK.W);
  pkRoundRect(g, 0, 0, PK.W, PK.H, 7);
  g.fillStyle = PK.COL.paper;
  g.fill();
  // поле рубашки с белой каймой
  pkRoundRect(g, 5, 5, PK.W - 10, PK.H - 10, 4);
  g.fillStyle = B.base;
  g.fill();
  g.save();
  pkRoundRect(g, 5, 5, PK.W - 10, PK.H - 10, 4);
  g.clip();
  // ромбовая решётка
  g.strokeStyle = B.line;
  g.globalAlpha = .55;
  g.lineWidth = .8;
  g.beginPath();
  for (let i = -PK.H; i < PK.W + PK.H; i += 12) {
    g.moveTo(i, 0); g.lineTo(i + PK.H, PK.H);
    g.moveTo(i, PK.H); g.lineTo(i + PK.H, 0);
  }
  g.stroke();
  g.globalAlpha = 1;
  // тёмная виньетка у краёв
  const gr = g.createRadialGradient(PK.W / 2, PK.H / 2, 18, PK.W / 2, PK.H / 2, 90);
  gr.addColorStop(0, 'rgba(0,0,0,0)');
  gr.addColorStop(1, 'rgba(0,0,0,.35)');
  g.fillStyle = gr;
  g.fillRect(0, 0, PK.W, PK.H);
  g.restore();
  // золотая внутренняя рамка
  pkRoundRect(g, 9, 9, PK.W - 18, PK.H - 18, 2.5);
  g.lineWidth = 1.2;
  g.strokeStyle = B.line;
  g.stroke();
  // медальон
  const cx = PK.W / 2, cy = PK.H / 2;
  g.fillStyle = B.dark;
  g.beginPath(); g.arc(cx, cy, 24, 0, Math.PI * 2); g.fill();
  g.lineWidth = 1.6; g.strokeStyle = B.line; g.stroke();
  g.lineWidth = .7;
  g.beginPath(); g.arc(cx, cy, 20.5, 0, Math.PI * 2); g.stroke();
  g.fillStyle = B.line;
  g.font = '700 19px Georgia, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('404', cx, cy + 1);
  // четыре масти вокруг медальона
  const R = 35, ord = ['S', 'H', 'D', 'C'];
  for (let i = 0; i < 4; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 2;
    pkSuit(g, ord[i], cx + Math.cos(a) * R * 0.9, cy + Math.sin(a) * R * 1.35, 9, B.line, false);
  }
  g.restore();
}

// Вся колода по порядку: масти (пики, червы, бубны, трефы) × ранги; с jokers — ещё два джокера.
function pkDeck(jokers) {
  const d = [];
  for (const suit of PK.SUITS) for (const rank of PK.RANKS) d.push({ rank, suit });
  if (jokers) d.push({ joker: 1 }, { joker: 2 });
  return d;
}

// Короткое имя карты для подписи («Д♥», «10♠»); для витрины и журнала.
function pkName(card) {
  if (card.joker) return 'Джокер';
  const m = { S: '♠', H: '♥', D: '♦', C: '♣' };
  const r = { J: 'В', Q: 'Д', K: 'К', A: 'Т' }[card.rank] || card.rank;
  return r + m[card.suit];
}
