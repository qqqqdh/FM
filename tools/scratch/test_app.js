const fs = require('fs');
const jsdom = require('jsdom');
const { JSDOM } = jsdom;
const dom = new JSDOM(`<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"></head><body><div id="modal"></div><div id="app"></div></body></html>`, { runScripts: 'dangerously' });
const window = dom.window;
global.document = window.document;
global.window = window;

const fakeIndexedDB = require('fake-indexeddb');
global.indexedDB = fakeIndexedDB;
global.localStorage = { getItem: () => null, setItem: () => {} };
global.requestAnimationFrame = (cb) => cb();
global.fetch = () => Promise.resolve({ text: () => Promise.resolve('') });

const FM = require('./engine.js');
global.FM = FM;
global.$ = (s) => document.querySelector(s);
global.$$ = (s) => Array.from(document.querySelectorAll(s));

window.FM = FM;
window.$ = global.$;
window.$$ = global.$$;

const s = JSON.parse(fs.readFileSync('../touchline-2026-R0-codex.json', 'utf8'));
window.saveRecord = async () => s;

try {
  const code = fs.readFileSync('./app.js', 'utf8');
  window.eval(code);
  setTimeout(() => {
     console.log('App HTML:', document.getElementById('app').innerHTML.substring(0, 200));
  }, 1000);
} catch(e) {
  console.log('Error in app.js:', e);
}
