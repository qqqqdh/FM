'use strict';
const { app, BrowserWindow, protocol } = require('electron');
const path = require('node:path');
if (process.env.TOUCHLINE_TEST_USER_DATA) app.setPath('userData', process.env.TOUCHLINE_TEST_USER_DATA);

protocol.registerSchemesAsPrivileged([
  { scheme: 'touchline', privileges: { standard: true, secure: true, supportFetchAPI: true } }
]);

function createWindow() {
  const window = new BrowserWindow({
    width: 1440, height: 900, minWidth: 900, minHeight: 620,
    autoHideMenuBar: true,
    icon: path.join(app.getAppPath(), 'icons', 'icon.ico'),
    // Keep timers running while minimized so batch match simulation does not stall.
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, backgroundThrottling: false }
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('touchline://app/')) event.preventDefault();
  });
  window.loadURL('touchline://app/');
}

app.whenReady().then(() => {
  protocol.registerSource('touchline', {
    routes: [{ match: { host: 'app' }, source: { type: 'directory', root: app.getAppPath() } }]
  });
  createWindow();
});
app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
