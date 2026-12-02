import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {paths} from './paths';
export function openDatabase(root?:string){
 const p=paths(root); for(const dir of [p.data,p.skills,p.backups,p.bin,p.cache])fs.mkdirSync(dir,{recursive:true});
 const db=new DatabaseSync(p.db);
 db.exec(`PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;
 CREATE TABLE IF NOT EXISTS sources (id TEXT PRIMARY KEY, label TEXT NOT NULL, url TEXT DEFAULT '', note TEXT DEFAULT '', created_at INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS skills (id TEXT PRIMARY KEY, title_zh TEXT DEFAULT '', summary_zh TEXT DEFAULT '', source_id TEXT DEFAULT '', source_url TEXT DEFAULT '', tags_json TEXT DEFAULT '[]', dep_note TEXT DEFAULT '', user_note TEXT DEFAULT '', content_hash TEXT DEFAULT '', installed_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS agents (id TEXT PRIMARY KEY, name TEXT NOT NULL, icon TEXT NOT NULL DEFAULT '', target_dir TEXT DEFAULT '', native_dirs_json TEXT DEFAULT '[]', protected_names_json TEXT DEFAULT '[]', sort_order INTEGER DEFAULT 0);
 CREATE TABLE IF NOT EXISTS assignments (skill_id TEXT NOT NULL, agent_id TEXT NOT NULL, synced_hash TEXT DEFAULT '', synced_at INTEGER NOT NULL, PRIMARY KEY(skill_id,agent_id), FOREIGN KEY(skill_id) REFERENCES skills(id) ON DELETE CASCADE, FOREIGN KEY(agent_id) REFERENCES agents(id) ON DELETE CASCADE);
 CREATE TABLE IF NOT EXISTS native_notes (agent_id TEXT NOT NULL, skill_name TEXT NOT NULL, title_zh TEXT DEFAULT '', tags_json TEXT DEFAULT '[]', note TEXT DEFAULT '', PRIMARY KEY(agent_id,skill_name));`);
 db.exec('BEGIN IMMEDIATE');
 const columns = db.prepare('PRAGMA table_info(agents)').all();
 if (!columns.some(column => column.name === 'icon')) db.exec("ALTER TABLE agents ADD COLUMN icon TEXT NOT NULL DEFAULT ''");
 db.exec('COMMIT');
 return db;
}
