'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('touchline',{
  query:(name,args)=>ipcRenderer.invoke('core','query',name,args),
  command:(name,args,revision)=>ipcRenderer.invoke('core','command',name,args,revision),
  listen:fn=>ipcRenderer.on('core-event',(_,event)=>fn(event))
});
