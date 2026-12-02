import { app, BrowserWindow, ipcMain, shell, dialog } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {SkillManager} from '../src/core/sync-engine';
import type {Agent,SkillInput} from '../src/core/types';

const allSkillRoot = process.env.ALL_SKILL_HOME || path.join(os.homedir(), '.all-skill');
const cacheRoot = path.join(allSkillRoot, 'cache');
fs.mkdirSync(cacheRoot, { recursive: true });
app.setPath('userData', cacheRoot);
app.setPath('sessionData', path.join(cacheRoot, 'session'));
app.setAppLogsPath(path.join(cacheRoot, 'logs'));

let win:BrowserWindow|null=null;let manager:SkillManager;let watcher:fs.FSWatcher|undefined;let timer:ReturnType<typeof setTimeout>|undefined;
const statePath=path.join(allSkillRoot,'data','window-state.json');
function readState(){try{const b=JSON.parse(fs.readFileSync(statePath,'utf8'));if([b.width,b.height,b.x,b.y].every(Number.isFinite)&&b.width>=800&&b.height>=600)return b}catch{}return {width:1260,height:820}}
function saveState(){if(!win||win.isDestroyed())return;fs.writeFileSync(statePath,JSON.stringify({...win.getNormalBounds(),maximized:win.isMaximized()}))}

app.whenReady().then(async()=>{
 manager=new SkillManager(allSkillRoot);
 const state=readState();
 win=new BrowserWindow({...state,minWidth:900,minHeight:620,backgroundColor:'#f8fafc',title:'Skill-Manager',autoHideMenuBar:true,webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}});
 win.removeMenu();if(state.maximized)win.maximize();
 const openExternal=async(url:string)=>{const parsed=new URL(url);if(!['https:','http:'].includes(parsed.protocol))throw new Error('仅支持 HTTP/HTTPS 链接');await shell.openExternal(url)};
 win.webContents.setWindowOpenHandler(({url})=>{void openExternal(url).catch(()=>{});return {action:'deny'}});
 win.webContents.on('will-navigate',(event)=>event.preventDefault());
 const handlers:Record<string,(...args:any[])=>unknown>={
  snapshot:()=>manager.snapshot(),scan:()=>manager.scanSyncDiffs(),native:()=>manager.scanNativeSkills(),
  updateSkill:(id:string,input:SkillInput)=>manager.updateSkill(id,input),deleteSkill:(id:string)=>manager.deleteSkill(id),
  assign:(s:string,a:string,on:boolean)=>on?manager.assignSkill(s,a):manager.unassignSkill(s,a),assignGroup:(s:string,a:string,on:boolean)=>manager.assignSourceGroup(s,a,on),
  assignMany:(ids:string[],a:string,on:boolean)=>manager.assignSkills(ids,a,on),
  adopt:(a:string,s:string)=>manager.adoptExternalSkill(a,s),pull:(s:string,a:string)=>manager.pullToMaster(s,a),restore:(s:string,a:string)=>manager.restoreFromMaster(s,a),
  adoptScatter:(s:string)=>manager.adoptScatter(s),cleanScatter:(s:string)=>manager.cleanScatter(s),
  saveAgent:(a:Agent)=>manager.saveAgent(a),deleteAgent:(id:string)=>manager.deleteAgent(id),
  saveSource:(id:string,label:string,url:string,note?:string)=>manager.saveSource(id,label,url,note),deleteSource:(id:string)=>manager.deleteSource(id),
  saveNative:(a:string,s:string,input:any)=>manager.saveNativeNote(a,s,input),
  openPath:async(p:string)=>{const error=await shell.openPath(p);if(error)throw new Error(error)},openExternal,
  pickFolder:async()=>{const r=await dialog.showOpenDialog(win!,{properties:['openDirectory','createDirectory']});return r.canceled?null:r.filePaths[0]},
  preview:(p:string)=>{if(path.basename(p)!=='SKILL.md')throw new Error('仅支持 SKILL.md 预览');return fs.readFileSync(p,'utf8')}
 };
 ipcMain.handle('manager',async(event,action:string,...args:unknown[])=>{if(event.sender!==win?.webContents||!Object.hasOwn(handlers,action))throw new Error('无效调用');const result=await handlers[action](...args);if(!['snapshot','scan','native','preview','pickFolder','openPath','openExternal'].includes(action))win?.webContents.send('db-changed');return result});
 watcher=fs.watch(manager.p.data,(_event,filename)=>{if(!filename||!/^all-skill\.db(?:-wal|-shm)?$/.test(String(filename)))return;clearTimeout(timer);timer=setTimeout(()=>{if(win&&!win.isDestroyed())win.webContents.send('db-changed')},200)});
 win.on('close',saveState);win.on('closed',()=>{win=null});
 if(process.env.VITE_DEV_SERVER_URL)await win.loadURL(process.env.VITE_DEV_SERVER_URL);else await win.loadFile(path.join(__dirname,'../dist/index.html'));
}).catch(error=>{dialog.showErrorBox('启动失败',String(error));app.quit()});
app.on('window-all-closed',()=>app.quit());
app.on('before-quit',()=>{clearTimeout(timer);watcher?.close();manager?.close()});
