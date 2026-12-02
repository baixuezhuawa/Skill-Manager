import type {SkillInput,Agent,NativeSkill,Snapshot,SyncDiff} from '../core/types';
export interface Commands {
 snapshot: {args:[];result:Snapshot}; scan:{args:[];result:SyncDiff[]}; native:{args:[];result:NativeSkill[]};
 updateSkill:{args:[string,SkillInput];result:unknown}; deleteSkill:{args:[string];result:unknown};
 assign:{args:[string,string,boolean];result:unknown}; assignGroup:{args:[string,string,boolean];result:unknown};
 assignMany:{args:[string[],string,boolean];result:unknown};
 adopt:{args:[string,string];result:unknown}; pull:{args:[string,string];result:unknown}; restore:{args:[string,string];result:unknown};
 adoptScatter:{args:[string];result:unknown}; cleanScatter:{args:[string];result:unknown};
 saveAgent:{args:[Agent];result:unknown}; deleteAgent:{args:[string];result:unknown};
 saveSource:{args:[string,string,string,string?];result:unknown};deleteSource:{args:[string];result:unknown};
 saveNative:{args:[string,string,{title_zh:string;tags_json:string;note:string}];result:unknown};
 openPath:{args:[string];result:unknown}; openExternal:{args:[string];result:unknown}; pickFolder:{args:[];result:string|null}; preview:{args:[string];result:string};
}
export interface ManagerApi {invoke<K extends keyof Commands>(action:K,...args:Commands[K]['args']):Promise<Commands[K]['result']>;onChanged(callback:()=>void):()=>void}
declare global {interface Window {skillManager:ManagerApi}}
