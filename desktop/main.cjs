'use strict';
const { app, BrowserWindow, protocol, ipcMain, dialog } = require('electron');
const path = require('node:path');
if (process.env.TOUCHLINE_TEST_USER_DATA) app.setPath('userData', process.env.TOUCHLINE_TEST_USER_DATA);

const useGo=app.isPackaged||!process.argv.includes('--legacy');
if(useGo&&!process.env.TOUCHLINE_TEST_USER_DATA)app.setPath('userData',path.join(app.getPath('appData'),'TOUCHLINE-Go'));
function connectCore(){
  const Core=require('./core.cjs');
  const core=new Core(path.join(app.getPath('userData'),'career'),event=>{
    for(const win of windows.values())if(!win.isDestroyed())win.webContents.send('core-event',event);
  });
  ipcMain.handle('core',async(event,type,name,args={},revision)=>{
    const frame=event.senderFrame;
    if(frame!==event.sender.mainFrame||!['touchline://app/desktop/go.html','touchline://app/desktop/go.html#youth'].includes(frame.url))throw Error('허용되지 않은 창');
    if(type==='command'&&name==='backup'){
      const result=await dialog.showSaveDialog(BrowserWindow.fromWebContents(event.sender),{defaultPath:'Touchline-'+Date.now()+'.tlgo',filters:[{name:'TOUCHLINE Go',extensions:['tlgo']}]});
      if(result.canceled)return {canceled:true};
      const reply=await core.request('command','backup',{},revision);
      if(!reply.error)await require('node:fs/promises').copyFile(path.join(core.dir,'export.tlgo'),result.filePath);
      return reply;
    }
    if(type==='command'&&['new','import','restore'].includes(name)){
      let source='';
      if(name!=='new'){
        const choice=await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender),{properties:['openFile'],filters:[name==='restore'?{name:'TOUCHLINE Go',extensions:['tlgo']}:{name:'TOUCHLINE 0.3.25',extensions:['json']}]});
        if(choice.canceled)return {canceled:true};
        source=choice.filePaths[0];
      }
      return core.create(source,Number(args.club),Date.now()>>>0,revision,name);
    }
    if(name==='create')throw Error('잘못된 요청');
    return core.request(type,name,args,revision);
  });
  app.on('before-quit',()=>core.close());
}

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
    webPreferences: { ...(useGo?{preload:path.join(__dirname,"preload.cjs")} : {}),nodeIntegration: false, contextIsolation: true, sandbox: true, backgroundThrottling: false }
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
  window.loadURL('touchline://app/'+(useGo?'desktop/go.html'+(office?'#youth':''):page));
}

const office = process.argv.includes('--youth-office');
if (!app.requestSingleInstanceLock({office})) {
  app.quit();
} else {
  app.on('second-instance',(_event,_argv,_dir,request)=>app.whenReady().then(()=>createWindow(request?.office===true)));
  app.whenReady().then(() => {
    const port=process.env.TOUCHLINE_TEST_USER_DATA?Number(process.env.TOUCHLINE_TEST_OFFICE_PORT||0):47832;
    if(useGo)connectCore();else require('./office-link.cjs').serveOfficeLink(()=>windows.get(''),port);
    protocol.registerSource('touchline', {
      routes: [{ match: { host: 'app' }, source: { type: 'directory', root: app.getAppPath() } }]
    });
    createWindow(office);
  });
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(office); });
}
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
