// Редактор зданий — панель сверху, привязка кнопок, запуск.
'use strict';
function bindUI() {
  $('#bSearch').oninput = renderPicker; $('#bKind').onchange = renderPicker; $('#bOnly').onchange = renderPicker;
  const cmd = {
    undo: () => undo(-1), redo: () => undo(1), save, download: () => download(docText()),
    walk: () => { if (!S.site) return; S.walk ? walkStop() : walkStart(); }, check: () => { if (S.site) check(); },
    openMapFile: () => $('#mapFile').click(), openPlans: () => $('#plansFile').click(),
  };
  for (const b of document.querySelectorAll('[data-cmd]')) b.onclick = () => cmd[b.dataset.cmd]();
  $('#mapFile').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { S.map = JSON.parse(await f.text()); S.mapId = f.name.replace(/\.citymap\.json$|\.json$/, ''); S.doc = { format: 'r404-interiors', version: 2, map: S.mapId, buildings: {}, sites: {} }; indexBuildings(); renderPicker(); closeSite(); toast('Карта «' + S.mapId + '»: зданий ' + S.bList.length); } catch (err) { toast('Не карта: ' + err.message); } e.target.value = ''; };
  $('#plansFile').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { const d = JSON.parse(await f.text()); if (d.format !== 'r404-interiors') throw new Error('нужен format "r404-interiors"'); d.buildings = d.buildings || {}; d.sites = d.sites || {}; S.doc = d; S.dirty = true; updDirty(); renderPicker(); closeSite(); toast('Планов зданий: ' + Object.keys(d.buildings).length + ', площадок: ' + Object.keys(d.sites).length); } catch (err) { toast('Не файл планов: ' + err.message); } e.target.value = ''; };
  window.addEventListener('beforeunload', e => { if (S.dirty) { e.preventDefault(); e.returnValue = ''; } });
  setTool('select'); renderProps();
}
boot();
