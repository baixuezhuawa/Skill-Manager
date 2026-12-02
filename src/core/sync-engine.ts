import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { openDatabase } from './db';
import { paths, childPath, validId, assertNoLinks, skillDirs, overlaps } from './paths';
import { computeSkillHash, readSkillFiles } from './hash';
import { parseFrontmatter } from './frontmatter';
import type { Skill, Source, Agent, Assignment, SkillInput, SyncDiff, FileDiff, NativeSkill, Snapshot } from './types';
// Stage a complete copy before moving the old destination out of the way.
export function replaceFolder(from: string, to: string) {
    if (path.resolve(from) === path.resolve(to))
        return;
    if (overlaps(from, to))
        throw new Error('源目录和目标目录不能互相包含');
    assertNoLinks(from);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    const stage = to + '.stage-' + randomUUID(), old = to + '.old-' + randomUUID();
    let moved = false;
    try {
        fs.cpSync(from, stage, { recursive: true });
        if (fs.existsSync(to)) {
            assertNoLinks(to);
            fs.renameSync(to, old);
            moved = true;
        }
        fs.renameSync(stage, to);
    }
    catch (e) {
        if (moved && !fs.existsSync(to))
            fs.renameSync(old, to);
        throw e;
    }
    finally {
        fs.rmSync(stage, { recursive: true, force: true });
    }
    if (moved)
        fs.rmSync(old, { recursive: true, force: true });
}
export class SkillManagerCore {
    readonly p;
    readonly db;
    constructor(root?: string, readonly scatterDir = process.env.ALL_SKILL_SCATTER_DIR || path.join(os.homedir(), '.agents', 'skills')) {
        this.p = paths(root);
        this.db = openDatabase(root);
    }
    close() {
        this.db.close();
    }
    skills() {
        return this.db.prepare('SELECT * FROM skills ORDER BY id').all() as unknown as Skill[];
    }
    sources() {
        return this.db.prepare('SELECT * FROM sources ORDER BY label,id').all() as unknown as Source[];
    }
    agents() {
        return this.db.prepare('SELECT * FROM agents ORDER BY sort_order,id').all() as unknown as Agent[];
    }
    assignments() {
        return this.db.prepare('SELECT * FROM assignments ORDER BY skill_id,agent_id').all() as unknown as Assignment[];
    }
    getSnapshot(): Snapshot {
        return this.snapshot();
    }
    upsertSkillFromDir(dir: string, input: SkillInput = {}) {
        return this.upsert(dir, input);
    }
    upsertAgent(input: Agent) {
        this.saveAgent(input);
    }
    snapshot(): Snapshot {
        return { skills: this.skills(), sources: this.sources(), agents: this.agents(), assignments: this.assignments(), root: this.p.root };
    }
    skill(id: string) {
        validId(id);
        const s = this.db.prepare('SELECT * FROM skills WHERE id=?').get(id) as unknown as Skill | undefined;
        if (!s)
            throw new Error('技能不存在：' + id);
        return s;
    }
    agent(id: string) {
        validId(id);
        const a = this.agents().find(a => a.id === id);
        if (!a)
            throw new Error('平台不存在：' + id);
        return a;
    }
    master(id: string) {
        return childPath(this.p.skills, id);
    }
    target(skillId: string, agentId: string) {
        const a = this.agent(agentId);
        if (!a.target_dir)
            throw new Error('平台未配置分配目录');
        if ((JSON.parse(a.protected_names_json) as string[]).includes(skillId))
            throw new Error('技能名称受保护：' + skillId);
        const dir = childPath(a.target_dir, skillId);
        if (overlaps(this.p.root, dir))
            throw new Error('平台目录不能与主库根目录重叠');
        return dir;
    }
    saveSource(id: string, label: string, url = '', note?: string) {
        if (!id.trim())
            throw new Error('来源 ID 不能为空');
        this.db.prepare(`INSERT INTO sources(id,label,url,note,created_at) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET label=excluded.label,url=excluded.url,note=COALESCE(?,sources.note)`).run(id, label, url, note ?? '', Date.now(), note ?? null);
    }
    deleteSource(id: string) {
        if (this.skills().some(s => s.source_id === id))
            throw new Error('来源仍被技能使用');
        this.db.prepare('DELETE FROM sources WHERE id=?').run(id);
    }
    saveAgent(input: Agent) {
        validId(input.id);
        if (!input.name.trim())
            throw new Error('请输入平台名称');
        for (const key of ['native_dirs_json', 'protected_names_json'] as const) {
            const a = JSON.parse(input[key]);
            if (!Array.isArray(a) || a.some(x => typeof x !== 'string'))
                throw new Error('无效目录或保护名称列表');
        }
        if (input.target_dir) {
            input = { ...input, target_dir: path.resolve(input.target_dir) };
            if (overlaps(this.p.root, input.target_dir))
                throw new Error('平台目录不能与主库重叠');
            for (const a of this.agents())
                if (a.id !== input.id && a.target_dir && overlaps(a.target_dir, input.target_dir))
                    throw new Error('平台分配目录不能重叠');
        }
        const old = this.agents().find(a => a.id === input.id);
        if (old && this.assignments().some(x => x.agent_id === input.id)) {
            if (path.resolve(old.target_dir) !== path.resolve(input.target_dir))
                throw new Error('请先取消此平台全部分配，再修改分配目录');
            if (this.assignments().some(x => x.agent_id === input.id && JSON.parse(input.protected_names_json).includes(x.skill_id)))
                throw new Error('已分配技能不能设为受保护名称');
        }
        if (input.icon !== undefined && typeof input.icon !== 'string')
            throw new Error('图标必须是字符串');
        this.db.prepare(`INSERT INTO agents(id,name,icon,target_dir,native_dirs_json,protected_names_json,sort_order) VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,icon=excluded.icon,target_dir=excluded.target_dir,native_dirs_json=excluded.native_dirs_json,protected_names_json=excluded.protected_names_json,sort_order=excluded.sort_order`).run(input.id, input.name, input.icon ?? old?.icon ?? '', input.target_dir, input.native_dirs_json, input.protected_names_json, input.sort_order || 0);
    }
    deleteAgent(id: string) {
        for (const a of this.assignments().filter(a => a.agent_id === id))
            this.unassignSkill(a.skill_id, id);
        this.db.prepare('DELETE FROM native_notes WHERE agent_id=?').run(id);
        this.db.prepare('DELETE FROM agents WHERE id=?').run(id);
    }
    upsert(dir: string, input: SkillInput = {}) {
        dir = path.resolve(dir);
        const id = validId(path.basename(dir));
        if (!fs.existsSync(path.join(dir, 'SKILL.md')))
            throw new Error('缺少 SKILL.md');
        assertNoLinks(dir);
        this.validateMeta(input);
        for (const agentId of input.assignAgents ?? [])
            this.target(id, agentId);
        const previous = this.skills().find(s => s.id === id);
        const fm = parseFrontmatter(fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8'));
        const master = this.master(id);
        if (path.resolve(dir) !== path.resolve(master)) {
            if (previous)
                this.backup(id);
            replaceFolder(dir, master);
        }
        const now = Date.now();
        const row: Skill = { id, title_zh: previous?.title_zh ?? fm.name, summary_zh: previous?.summary_zh ?? fm.description, source_id: '', source_url: '', tags_json: '[]', dep_note: '', user_note: '', ...previous, content_hash: computeSkillHash(master), installed_at: previous?.installed_at ?? now, updated_at: now };
        for (const key of ['title_zh', 'summary_zh', 'source_id', 'source_url', 'dep_note', 'user_note', 'tags_json'] as const)
            if (input[key] !== undefined)
                row[key] = input[key]!;
        if (input.tags)
            row.tags_json = JSON.stringify(input.tags);
        const tags = JSON.parse(row.tags_json);
        if (!Array.isArray(tags) || tags.some(x => typeof x !== 'string'))
            throw new Error('标签必须是字符串列表');
        if (row.source_id) {
            const old = this.sources().find(s => s.id === row.source_id);
            this.saveSource(row.source_id, input.source_label ?? old?.label ?? row.source_id, input.source_url ?? old?.url ?? '');
        }
        this.db.prepare(`INSERT INTO skills(id,title_zh,summary_zh,source_id,source_url,tags_json,dep_note,user_note,content_hash,installed_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET title_zh=excluded.title_zh,summary_zh=excluded.summary_zh,source_id=excluded.source_id,source_url=excluded.source_url,tags_json=excluded.tags_json,dep_note=excluded.dep_note,user_note=excluded.user_note,content_hash=excluded.content_hash,updated_at=excluded.updated_at`).run(row.id, row.title_zh, row.summary_zh, row.source_id, row.source_url, row.tags_json, row.dep_note, row.user_note, row.content_hash, row.installed_at, row.updated_at);
        for (const agentId of input.assignAgents ?? [])
            this.assignSkill(id, agentId);
        return this.skill(id);
    }
    private validateMeta(input: SkillInput) {
        for (const key of ['title_zh', 'summary_zh', 'source_id', 'source_label', 'source_url', 'dep_note', 'user_note', 'tags_json'] as const)
            if (input[key] !== undefined && typeof input[key] !== 'string')
                throw new Error(key + ' 必须是字符串');
        for (const list of [input.tags, input.assignAgents, input.tags_json === undefined ? undefined : JSON.parse(input.tags_json)])
            if (list !== undefined && (!Array.isArray(list) || list.some(x => typeof x !== 'string')))
                throw new Error('标签和平台必须是字符串列表');
    }
    updateSkill(id: string, input: SkillInput) {
        return this.updateSkillMeta(id, input);
    }
    updateSkillMeta(id: string, input: SkillInput) {
        this.skill(id);
        this.validateMeta(input);
        const keys = ['title_zh', 'summary_zh', 'source_id', 'source_url', 'tags_json', 'dep_note', 'user_note'] as const;
        const fields: Record<string, string | number> = { updated_at: Date.now() };
        for (const key of keys)
            if (input[key] !== undefined)
                fields[key] = input[key]!;
        if (input.tags !== undefined)
            fields.tags_json = JSON.stringify(input.tags);
        if (input.source_id && input.source_label !== undefined) {
            const old = this.sources().find(s => s.id === input.source_id);
            this.saveSource(input.source_id, input.source_label, input.source_url ?? old?.url ?? '');
        }
        this.db.prepare(`UPDATE skills SET ${Object.keys(fields).map(key => key + '=?').join(',')} WHERE id=?`).run(...Object.values(fields), id);
        return this.skill(id);
    }
    assignSkill(skillId: string, agentId: string) {
        const s = this.skill(skillId);
        const target = this.target(skillId, agentId);
        replaceFolder(this.master(skillId), target);
        this.db.prepare(`INSERT INTO assignments(skill_id,agent_id,synced_hash,synced_at) VALUES(?,?,?,?) ON CONFLICT(skill_id,agent_id) DO UPDATE SET synced_hash=excluded.synced_hash,synced_at=excluded.synced_at`).run(skillId, agentId, s.content_hash, Date.now());
    }
    unassignSkill(skillId: string, agentId: string) {
        this.skill(skillId);
        const target = this.target(skillId, agentId);
        if (!this.assignments().some(a => a.skill_id === skillId && a.agent_id === agentId))
            return;
        if (fs.existsSync(target)) {
            assertNoLinks(target);
            fs.rmSync(target, { recursive: true, force: true });
        }
        this.db.prepare('DELETE FROM assignments WHERE skill_id=? AND agent_id=?').run(skillId, agentId);
    }
    assignSourceGroup(sourceId: string, agentId: string, enabled: boolean) {
        const assigned = new Set(this.assignments().filter(a => a.agent_id === agentId).map(a => a.skill_id));
        this.assignSkills(this.skills().filter(s => s.source_id === sourceId && assigned.has(s.id) !== enabled).map(s => s.id), agentId, enabled);
    }
    assignSkills(skillIds: string[], agentId: string, enabled: boolean) {
        const ids = [...new Set(skillIds)];
        for (const id of ids) {
            this.skill(id);
            const target = this.target(id, agentId);
            if (enabled) {
                if (!fs.existsSync(path.join(this.master(id), 'SKILL.md')))
                    throw new Error('主库缺少 SKILL.md：' + id);
                assertNoLinks(this.master(id));
            }
            if (fs.existsSync(target)) assertNoLinks(target);
        }
        for (const id of ids)
            enabled ? this.assignSkill(id, agentId) : this.unassignSkill(id, agentId);
    }
    backup(id: string, suffix = '') {
        const master = this.master(id);
        if (!fs.existsSync(master))
            return '';
        const dest = path.join(this.p.backups, `${id}_${suffix}${Date.now()}_${randomUUID().slice(0, 8)}`);
        fs.cpSync(master, dest, { recursive: true });
        return dest;
    }
    deleteSkill(id: string) {
        this.skill(id);
        this.backup(id, 'deleted_');
        for (const a of this.assignments().filter(a => a.skill_id === id))
            this.unassignSkill(id, a.agent_id);
        fs.rmSync(this.master(id), { recursive: true, force: true });
        this.db.prepare('DELETE FROM skills WHERE id=?').run(id);
    }
    scanSyncDiffs(scatterDirOverride?: string): SyncDiff[] {
        const result: SyncDiff[] = [];
        const all = this.skills();
        for (const a of this.agents().filter(a => a.target_dir)) {
            const protectedNames: string[] = JSON.parse(a.protected_names_json);
            const assigned = this.assignments().filter(x => x.agent_id === a.id);
            for (const id of skillDirs(a.target_dir).filter(id => !protectedNames.includes(id))) {
                const dir = childPath(a.target_dir, id), s = all.find(s => s.id === id);
                if (!s)
                    result.push({ kind: 'external_new', skill_id: id, agent_id: a.id, path: dir, files: [] });
                else if (computeSkillHash(dir) !== s.content_hash)
                    result.push({ kind: 'modified', skill_id: id, agent_id: a.id, path: dir, files: compareFiles(this.master(id), dir) });
            }
            for (const row of assigned)
                if (!protectedNames.includes(row.skill_id) && !fs.existsSync(path.join(a.target_dir, row.skill_id, 'SKILL.md')))
                    result.push({ kind: 'missing', skill_id: row.skill_id, agent_id: a.id, path: childPath(a.target_dir, row.skill_id), files: [] });
        }
        const scatter = scatterDirOverride ?? this.scatterDir;
        for (const id of skillDirs(scatter))
            result.push({ kind: 'scatter', skill_id: id, agent_id: '', path: childPath(scatter, id), files: [] });
        return result;
    }
    adoptExternalSkill(agentId: string, skillName: string) {
        if (this.skills().some(s => s.id === skillName))
            throw new Error('主库已存在同名技能');
        const dir = this.target(skillName, agentId);
        const s = this.upsert(dir);
        this.db.prepare('INSERT INTO assignments VALUES(?,?,?,?)').run(skillName, agentId, s.content_hash, Date.now());
        return s;
    }
    pullToMaster(skillId: string, agentId: string) {
        this.skill(skillId);
        const from = this.target(skillId, agentId);
        if (!fs.existsSync(path.join(from, 'SKILL.md')))
            throw new Error('外部副本缺少 SKILL.md');
        assertNoLinks(from);
        this.backup(skillId);
        replaceFolder(from, this.master(skillId));
        this.upsert(this.master(skillId));
        const ids = new Set([...this.assignments().filter(a => a.skill_id === skillId).map(a => a.agent_id), agentId]);
        for (const id of ids)
            this.assignSkill(skillId, id);
    }
    restoreFromMaster(skillId: string, agentId: string) {
        this.assignSkill(skillId, agentId);
    }
    scatterPath(id: string) {
        const dir = childPath(this.scatterDir, id);
        if (overlaps(this.scatterDir, this.p.root) || this.agents().some(a => a.target_dir && overlaps(a.target_dir, this.scatterDir)))
            throw new Error('散落目录与主库或平台目录重叠');
        return dir;
    }
    adoptScatter(skillName: string) {
        if (this.skills().some(s => s.id === skillName))
            throw new Error('主库已存在同名技能，请先比较后清理');
        const s = this.upsert(this.scatterPath(skillName));
        this.cleanScatter(skillName);
        return s;
    }
    cleanScatter(skillName?: string) {
        for (const id of skillName ? [validId(skillName)] : skillDirs(this.scatterDir)) {
            const dir = this.scatterPath(id);
            if (fs.existsSync(dir)) {
                if (!fs.existsSync(path.join(dir, 'SKILL.md')))
                    throw new Error('目标不是技能目录');
                assertNoLinks(dir);
                fs.rmSync(dir, { recursive: true, force: true });
            }
        }
    }
    scanNativeSkills(): NativeSkill[] {
        const result: NativeSkill[] = [];
        for (const a of this.agents()) {
            const dirs = new Set<string>();
            for (const dir of JSON.parse(a.native_dirs_json) as string[]) {
                if (fs.existsSync(path.join(dir, 'SKILL.md')))
                    dirs.add(path.resolve(dir));
                else
                    for (const id of skillDirs(dir))
                        dirs.add(childPath(dir, id));
            }
            if (a.target_dir)
                for (const id of JSON.parse(a.protected_names_json) as string[]) {
                    const p = childPath(a.target_dir, id);
                    if (fs.existsSync(path.join(p, 'SKILL.md')))
                        dirs.add(p);
                }
            for (const dir of dirs) {
                const id = path.basename(dir);
                const note = this.db.prepare('SELECT * FROM native_notes WHERE agent_id=? AND skill_name=?').get(a.id, id);
                const fm = parseFrontmatter(fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8'));
                result.push({ agent_id: a.id, skill_name: id, path: dir, title_zh: '', tags_json: '[]', note: '', description: fm.description, ...note });
            }
        }
        return result.sort((a, b) => a.agent_id.localeCompare(b.agent_id) || a.skill_name.localeCompare(b.skill_name) || a.path.localeCompare(b.path));
    }
    saveNativeNote(agentId: string, name: string, input: {
        title_zh: string;
        tags?: string[];
        tags_json?: string;
        note: string;
    }) {
        this.agent(agentId);
        validId(name);
        const tags = input.tags ?? JSON.parse(input.tags_json ?? '[]');
        if (!Array.isArray(tags) || tags.some(x => typeof x !== 'string'))
            throw new Error('标签必须是字符串列表');
        this.db.prepare(`INSERT INTO native_notes VALUES(?,?,?,?,?) ON CONFLICT(agent_id,skill_name) DO UPDATE SET title_zh=excluded.title_zh,tags_json=excluded.tags_json,note=excluded.note`).run(agentId, name, input.title_zh, JSON.stringify(tags), input.note);
    }
}
// Retain the entry point used by the Electron IPC layer.
export { SkillManagerCore as SkillManager };
export function compareFiles(master: string, live: string): FileDiff[] {
    const a = fs.existsSync(master) ? readSkillFiles(master) : new Map<string, Buffer>(), b = readSkillFiles(live);
    const out: FileDiff[] = [];
    for (const name of [...new Set([...a.keys(), ...b.keys()])].sort()) {
        const x = a.get(name), y = b.get(name);
        if (x && y && x.equals(y))
            continue;
        const kind = !x ? 'added' : !y ? 'removed' : 'changed';
        const text = [x, y].every(z => !z || (z.length < 256000 && !z.includes(0))) ? '--- a/' + name + '\n+++ b/' + name + '\n' + lineDiff(x?.toString('utf8') ?? '', y?.toString('utf8') ?? '') : undefined;
        out.push({ path: name, kind, text });
    }
    return out;
}
function lineDiff(before: string, after: string) {
    const a = before.split(/\r?\n/), b = after.split(/\r?\n/);
    let prefix = 0;
    while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix])
        prefix++;
    let endA = a.length, endB = b.length;
    while (endA > prefix && endB > prefix && a[endA - 1] === b[endB - 1]) {
        endA--;
        endB--;
    }
    return [`@@ -${prefix + 1},${endA - prefix} +${prefix + 1},${endB - prefix} @@`, ...a.slice(prefix, endA).map(l => '-' + l), ...b.slice(prefix, endB).map(l => '+' + l)].join('\n');
}
