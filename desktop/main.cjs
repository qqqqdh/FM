'use strict';
const { app, BrowserWindow, protocol } = require('electron');
const path = require('node:path');
if (process.env.TOUCHLINE_TEST_USER_DATA) app.setPath('userData', process.env.TOUCHLINE_TEST_USER_DATA);

protocol.registerSchemesAsPrivileged([
  { scheme: 'touchline', privileges: { standard: true, secure: true, supportFetchAPI: true } }
]);

const windows = new Map();
function createWindow(office = false) {
  const page = office ? 'youth-office.html' : '';
  const existing = windows.get(page);
  if (existing && !existing.isDestroyed()) {
    if(existing.isMinimized()) existing.restore();
    existing.focus();
    return;
  }
  const window = new BrowserWindow({
    width: office ? 1040 : 1440, height: 900, minWidth: office ? 640 : 900, minHeight: 620,
    autoHideMenuBar: true,
    icon: path.join(app.getAppPath(), 'icons', 'icon.ico'),
    // Keep timers running while minimized so batch match simulation does not stall.
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, backgroundThrottling: false }
  });
  windows.set(page,window);
  window.on('closed',()=>windows.delete(page));
  window.webContents.setWindowOpenHandler(({url}) => {
    if(url==='touchline://app/youth-office.html')createWindow(true);
    return {action:'deny'};
  });
  window.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('touchline://app/')) event.preventDefault();
  });
  window.loadURL('touchline://app/'+page);
}

const office = process.argv.includes('--youth-office');
if (!app.requestSingleInstanceLock({office})) {
  app.quit();
} else {
  app.on('second-instance',(_event,_argv,_dir,request)=>app.whenReady().then(()=>createWindow(request?.office===true)));
  app.whenReady().then(() => {
    const port=process.env.TOUCHLINE_TEST_USER_DATA?Number(process.env.TOUCHLINE_TEST_OFFICE_PORT||0):47832;
    require('./office-link.cjs').serveOfficeLink(()=>windows.get(''),port);
    protocol.registerSource('touchline', {
      routes: [{ match: { host: 'app' }, source: { type: 'directory', root: app.getAppPath() } }]
    });
    createWindow(office);
  });
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(office); });
}
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
