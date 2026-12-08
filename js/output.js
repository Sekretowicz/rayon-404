// «Район 404» — граница между миром и выводом: звук и видимые эффекты, которые вызывает симуляция, можно выключить целиком.
// Обычный скрипт: грузится по порядку из js/boot.js, после всех файлов с этими функциями (см. js/README.md).
//
// Правило: мир → вывод только в одну сторону. Функции из списка ничего не меняют в мире и ничего ему не возвращают,
// поэтому без них (сервер, проверка симуляции) мир считается так же. Новый звук — функция sfx…, он попадёт сюда сам.
'use strict';
const OUT={on:true};
{const extra=['pedHitSfx','carCrashSfx','puff','addFloat'];
  const names=Object.keys(window).filter(n=>(/^sfx[A-Z]/.test(n)&&n!=='sfxChannel')||extra.includes(n));   // sfxChannel отвечает «играть ли» — это часть самого звука
  for(const n of names){const f=window[n];if(typeof f!=='function')continue;
    window[n]=function(...a){if(OUT.on)return f.apply(this,a);};}}
