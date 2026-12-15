'use strict';
const SAVE_KEY = 'touchline-save-v3';
let saveDatabase, saveToken;
const archiveKey = SAVE_KEY + '-archive';
const playerPools = ['players','academy','aiAcademy','retiredPlayers'];
// The engine appends settled records, except transfers which are newest first. Player histories
// are finalized at season rollover. Imports, upgrades on load and new seasons start a fresh archive.
const historyTables = ['transfers','auctionHistory','directorSeasons','coachSeasons','reserveSeasons','economyLog','promotionPlayoffs','promotionHistory'];
let committedArchive = null, pendingSaveWrites = 0;
function splitCareer(raw, previous, token) {
  const career = {...raw}, tables = [];
  const fresh = !previous || previous.owner !== raw || previous.season !== raw.season;
  const base = fresh ? {id:token, owner:raw, season:raw.season, tables:new Map(), players:new Map()} : previous;
  const archive = fresh ? {id:token,tables:{},histories:new Map()} : null;
  for (const key of historyTables) {
    const rows = raw[key];
    if (!Array.isArray(rows) || !rows.length) continue;
    const newestFirst = key === 'transfers';
    if (fresh) {
      base.tables.set(key,{rows,length:rows.length,edge:newestFirst ? rows[0] : rows.at(-1)});
      archive.tables[key] = rows;
    }
    const saved = base.tables.get(key);
    if (!saved || rows !== saved.rows || rows.length < saved.length) continue;
    const added = rows.length - saved.length;
    if (rows[newestFirst ? added : saved.length-1] !== saved.edge) continue;
    career[key] = newestFirst ? rows.slice(0,added) : rows.slice(saved.length);
    tables.push(key);
  }
  for (const key of playerPools) {
    if (!Array.isArray(raw[key])) continue;
    career[key] = raw[key].map(p => {
      if (!Array.isArray(p.history) || !p.history.length) return p;
      if (fresh) {
        base.players.set(p.id,{rows:p.history,length:p.history.length});
        archive.histories.set(p.id,p.history);
      }
      const saved = base.players.get(p.id);
      if (p.history !== saved?.rows || p.history.length !== saved.length) return p;
      return {...p,history:p.id};
    });
  }
  return {base,archive,record:{autosaveFormat:1,archiveId:base.id,career,tables}};
}
function joinCareer(record, archive) {
  if (!archive || archive.id !== record.archiveId || !(archive.histories instanceof Map)) throw new Error('시즌 기록을 불러올 수 없습니다.');
  const career = record.career;
  for (const key of record.tables) {
    const past = archive.tables[key], recent = career[key];
    if (!historyTables.includes(key) || !Array.isArray(past) || !Array.isArray(recent)) throw new Error('구단 기록을 불러올 수 없습니다.');
    career[key] = key === 'transfers' ? recent.concat(past) : past.concat(recent);
  }
  for (const key of playerPools) {
    for (const p of career[key] || []) {
      if (typeof p.history !== 'number') continue;
      if (p.history !== p.id || !archive.histories.has(p.id)) throw new Error('선수 기록을 불러올 수 없습니다.');
      p.history = archive.histories.get(p.id);
    }
  }
  return career;
}
function openSaveDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('touchline', 3);
    request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains('saves')) request.result.createObjectStore('saves'); };
    request.onerror = () => reject(request.error);
    let blocked = false;
    request.onblocked = () => { blocked = true; reject(new Error('다른 게임 탭을 닫고 다시 시도하세요.')); };
    request.onsuccess = () => {
      if (blocked) { request.result.close(); return; }
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
  });
}
function saveRecord(mode, raw) {
  return new Promise((resolve, reject) => {
    const transaction = saveDatabase.transaction('saves', mode), store = transaction.objectStore('saves');
    const version = store.get(SAVE_KEY + '-revision'), token = mode === 'readwrite' ? crypto.getRandomValues(new Uint32Array(4)).join('-') : null;
    let failure, archiveRead, nextArchive = null;
    // Queue put() immediately to snapshot this call's state; abort the whole transaction on a stale revision.
    let request;
    if (mode === 'readwrite') {
      // Until all earlier writes commit, another queued write may still replace the archive or abort.
      try {
        if (Array.isArray(raw?.players)) {
          const split = splitCareer(raw,pendingSaveWrites ? null : committedArchive,token);
          nextArchive = split.base;
          if (split.archive) store.put(split.archive,archiveKey);
          request = store.put(split.record,SAVE_KEY);
        } else {
          store.delete(archiveKey);
          request = store.put(raw,SAVE_KEY);
        }
        store.put(token, SAVE_KEY + '-revision');
      } catch (error) { transaction.abort(); reject(error); return; }
      pendingSaveWrites++;
      version.onsuccess = () => {
        if ((version.result ?? null) !== saveToken) {
          failure = new Error('다른 탭에서 커리어를 저장했습니다.');
          failure.name = 'SaveConflictError';
          transaction.abort();
        }
      };
    } else {
      request = store.get(SAVE_KEY);
      request.onsuccess = () => {
        if (request.result?.autosaveFormat === 1) archiveRead = store.get(archiveKey);
      };
    }
    transaction.oncomplete = () => {
      if (mode === 'readwrite') { pendingSaveWrites--; saveToken = token; committedArchive = nextArchive; }
      else if (saveToken === undefined) saveToken = version.result ?? null;
      try { resolve(archiveRead ? joinCareer(request.result,archiveRead.result) : request.result); }
      catch (error) { reject(error); }
    };
    transaction.onabort = () => {
      if (mode === 'readwrite') pendingSaveWrites--;
      reject(failure || transaction.error || new Error('저장 실패'));
    };
  });
}
