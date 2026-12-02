import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SkillManagerCore, compareFiles } from '../src/core/sync-engine';
import { computeSkillHash } from '../src/core/hash';
import { parseFrontmatter } from '../src/core/frontmatter';
import type { Agent } from '../src/core/types';

let temp: string;
let core: SkillManagerCore;

function skill(parent: string, id = 'example', body = 'original\n') {
  const dir = path.join(parent, id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'SKILL.md'), '---\nname: example\ndescription: A useful skill\n---\n' + body);
  return dir;
}

function agent(id = 'alpha', extra: Partial<Agent> = {}) {
  const row: Agent = { id, name: id, target_dir: path.join(temp, id), native_dirs_json: '[]', protected_names_json: '[]', sort_order: 0, ...extra };
  core.upsertAgent(row);
  return row;
}

function cli(...args: string[]) {
  return spawnSync(process.execPath, ['--no-warnings', path.resolve('dist-cli/all-skill-cli.mjs'), ...args], {
    encoding: 'utf8', env: { ...process.env, ALL_SKILL_HOME: core.p.root, ALL_SKILL_SCATTER_DIR: core.scatterDir },
  });
}

beforeEach(() => {
  temp = fs.mkdtempSync(path.join(os.tmpdir(), 'all-skill-test-'));
  process.env.ALL_SKILL_HOME = path.join(temp, 'home');
  process.env.ALL_SKILL_SCATTER_DIR = path.join(temp, 'scatter');
  core = new SkillManagerCore();
});

const previousHome = process.env.ALL_SKILL_HOME;
const previousScatter = process.env.ALL_SKILL_SCATTER_DIR;
afterEach(() => {
  core?.close();
  if (previousHome === undefined) delete process.env.ALL_SKILL_HOME;
  else process.env.ALL_SKILL_HOME = previousHome;
  if (previousScatter === undefined) delete process.env.ALL_SKILL_SCATTER_DIR;
  else process.env.ALL_SKILL_SCATTER_DIR = previousScatter;
  if (temp) fs.rmSync(temp, { recursive: true, force: true });
});

describe('content and metadata', () => {
  it('hashes paths and bytes consistently regardless of file creation order', () => {
    const a = skill(path.join(temp, 'one'));
    const b = skill(path.join(temp, 'two'));
    fs.writeFileSync(path.join(a, 'z.txt'), 'z');
    fs.writeFileSync(path.join(a, 'a.txt'), 'a');
    fs.writeFileSync(path.join(b, 'a.txt'), 'a');
    fs.writeFileSync(path.join(b, 'z.txt'), 'z');
    fs.writeFileSync(path.join(b, 'Thumbs.db'), 'ignored');
    expect(computeSkillHash(a)).toBe(computeSkillHash(b));
    fs.renameSync(path.join(b, 'a.txt'), path.join(b, 'b.txt'));
    expect(computeSkillHash(a)).not.toBe(computeSkillHash(b));
  });

  it('parses BOM, CRLF, quotes, inline comments and block descriptions', () => {
    expect(parseFrontmatter('\uFEFF---\r\nname: "a"\r\ndescription: >-\r\n  first\r\n  second\r\n---\r\n')).toEqual({ name: 'a', description: 'first second' });
    expect(parseFrontmatter("---\nname: 'it''s'\ndescription: plain # comment\n---\n")).toEqual({ name: "it's", description: 'plain' });
    expect(parseFrontmatter('---\nname: a\ndescription: |\n  first\n  second\n---\n').description).toBe('first\nsecond');
    expect(parseFrontmatter('No frontmatter')).toEqual({ name: '', description: '' });
  });

  it('upserts clean copies, preserves omitted metadata and updates metadata independently', () => {
    const dir = skill(path.join(temp, 'download'));
    expect(core.upsertSkillFromDir(dir).summary_zh).toBe('A useful skill');
    const first = core.upsertSkillFromDir(dir, { title_zh: '中文', tags: ['开发'], source_id: 'repo', source_label: '仓库', source_url: 'https://example.com', dep_note: 'node', user_note: 'note' });
    fs.writeFileSync(path.join(core.master('example'), 'obsolete'), 'old');
    const second = core.upsertSkillFromDir(dir);
    expect(fs.existsSync(path.join(core.master('example'), 'obsolete'))).toBe(false);
    expect(second).toMatchObject({ title_zh: '中文', tags_json: '["开发"]', dep_note: 'node', installed_at: first.installed_at });
    fs.appendFileSync(path.join(core.master('example'), 'SKILL.md'), 'unsynced edit');
    const updated = core.updateSkillMeta('example', { summary_zh: '摘要', tags_json: '[]', source_id: 'other', source_label: '另一来源', source_url: 'https://other.example', user_note: '' });
    expect(updated).toMatchObject({ summary_zh: '摘要', title_zh: '中文', content_hash: first.content_hash, user_note: '' });
    expect(core.sources().find(s => s.id === 'other')?.label).toBe('另一来源');
    expect(core.getSnapshot()).toMatchObject({ root: core.p.root, assignments: [] });
    expect(() => core.upsertSkillFromDir(temp)).toThrow('SKILL.md');
    expect(() => core.upsertSkillFromDir(dir, { tags_json: '{}' })).toThrow();
  });
});

describe('assignment and synchronization', () => {
  it('preflights a multi-selection before writing copies or assignments', () => {
    const a = agent('alpha', { protected_names_json: '["protected"]' });
    core.upsertSkillFromDir(skill(path.join(temp, 'download'), 'first'));
    core.upsertSkillFromDir(skill(path.join(temp, 'download'), 'protected'));
    expect(() => core.assignSkills(['first', 'protected'], a.id, true)).toThrow('保护');
    expect(core.assignments()).toEqual([]);
    expect(fs.existsSync(path.join(a.target_dir, 'first'))).toBe(false);
    core.upsertSkillFromDir(skill(path.join(temp, 'download'), 'second'));
    core.assignSkills(['first', 'second', 'first'], a.id, true);
    expect(core.assignments().map(row => row.skill_id)).toEqual(['first', 'second']);
    expect(computeSkillHash(path.join(a.target_dir, 'second'))).toBe(core.skill('second').content_hash);
    core.assignSkills(['first', 'second'], a.id, false);
    expect(core.assignments()).toEqual([]);
  });

  it('only changes group assignments counted by the batch action', () => {
    const a = agent();
    core.upsertSkillFromDir(skill(path.join(temp, 'download'), 'first'), { source_id: 'repo', assignAgents: [a.id] });
    core.upsertSkillFromDir(skill(path.join(temp, 'download'), 'second'), { source_id: 'repo' });
    const file = path.join(a.target_dir, 'first', 'SKILL.md');
    fs.appendFileSync(file, 'local edit');
    core.assignSourceGroup('repo', a.id, true);
    expect(fs.readFileSync(file, 'utf8')).toContain('local edit');
    expect(core.assignments()).toHaveLength(2);
  });
  it('assigns explicitly, unassigns, and toggles an entire source group', () => {
    const a = agent();
    const b = agent('beta');
    core.upsertSkillFromDir(skill(path.join(temp, 'download')), { source_id: 'repo', assignAgents: ['alpha'] });
    core.upsertSkillFromDir(skill(path.join(temp, 'download'), 'second'), { source_id: 'repo' });
    expect(core.assignments()).toHaveLength(1);
    core.assignSourceGroup('repo', 'beta', true);
    expect(core.assignments()).toHaveLength(3);
    expect(computeSkillHash(path.join(b.target_dir, 'example'))).toBe(core.skill('example').content_hash);
    core.assignSourceGroup('repo', 'beta', false);
    expect(fs.existsSync(path.join(b.target_dir, 'second'))).toBe(false);
    core.unassignSkill('example', 'alpha');
    expect(fs.existsSync(path.join(a.target_dir, 'example'))).toBe(false);
    expect(core.assignments()).toEqual([]);
    // Group disable must not delete unmanaged matching folders.
    skill(b.target_dir);
    core.assignSourceGroup('repo', 'beta', false);
    expect(fs.existsSync(path.join(b.target_dir, 'example'))).toBe(true);
  });

  it('detects and adopts external skills while skipping hidden directories', () => {
    const a = agent();
    skill(a.target_dir, 'external');
    skill(a.target_dir, '.hidden');
    expect(core.scanSyncDiffs().map(d => [d.kind, d.skill_id])).toEqual([['external_new', 'external']]);
    core.adoptExternalSkill('alpha', 'external');
    expect(core.assignments()).toHaveLength(1);
    expect(core.scanSyncDiffs()).toEqual([]);
  });

  it('pulls modifications with a backup, resyncs peers and restores local modifications', () => {
    const a = agent();
    const b = agent('beta');
    core.upsertSkillFromDir(skill(path.join(temp, 'download')), { assignAgents: ['alpha', 'beta'] });
    fs.appendFileSync(path.join(a.target_dir, 'example', 'SKILL.md'), 'changed\n');
    fs.writeFileSync(path.join(a.target_dir, 'example', 'added.txt'), 'new\n');
    const diff = core.scanSyncDiffs()[0];
    expect(diff).toMatchObject({ kind: 'modified', agent_id: 'alpha' });
    expect(diff.files.find(f => f.path === 'SKILL.md')?.text).toContain('+changed');
    const oldHash = core.skill('example').content_hash;
    core.pullToMaster('example', 'alpha');
    const backup = fs.readdirSync(core.p.backups)[0];
    expect(computeSkillHash(path.join(core.p.backups, backup))).toBe(oldHash);
    expect(core.skill('example').content_hash).not.toBe(oldHash);
    expect(computeSkillHash(path.join(b.target_dir, 'example'))).toBe(core.skill('example').content_hash);
    expect(core.scanSyncDiffs()).toEqual([]);
    fs.writeFileSync(path.join(a.target_dir, 'example', 'stray.txt'), 'stray');
    core.restoreFromMaster('example', 'alpha');
    expect(fs.existsSync(path.join(a.target_dir, 'example', 'stray.txt'))).toBe(false);
    expect(core.scanSyncDiffs()).toEqual([]);
  });

  it('detects missing assigned folders or SKILL.md and restores them', () => {
    const a = agent();
    core.upsertSkillFromDir(skill(path.join(temp, 'download')), { assignAgents: ['alpha'] });
    fs.rmSync(path.join(a.target_dir, 'example'), { recursive: true });
    expect(core.scanSyncDiffs()[0].kind).toBe('missing');
    core.restoreFromMaster('example', 'alpha');
    fs.rmSync(path.join(a.target_dir, 'example', 'SKILL.md'));
    expect(core.scanSyncDiffs()[0].kind).toBe('missing');
    core.restoreFromMaster('example', 'alpha');
    expect(core.scanSyncDiffs()).toEqual([]);
  });

  it('backs up deleted skills and cleans assigned copies and agent records', () => {
    const a = agent();
    core.upsertSkillFromDir(skill(path.join(temp, 'download')), { assignAgents: ['alpha'] });
    core.deleteSkill('example');
    expect(core.skills()).toEqual([]);
    expect(core.assignments()).toEqual([]);
    expect(fs.existsSync(path.join(a.target_dir, 'example'))).toBe(false);
    expect(fs.readdirSync(core.p.backups).some(n => n.startsWith('example_deleted_'))).toBe(true);
    core.upsertSkillFromDir(skill(path.join(temp, 'download')), { assignAgents: ['alpha'] });
    core.deleteAgent('alpha');
    expect(core.agents()).toEqual([]);
    expect(core.assignments()).toEqual([]);
    expect(fs.existsSync(path.join(a.target_dir, 'example'))).toBe(false);
  });

  it('reports added, removed and binary files without decoding binary content', () => {
    const a = skill(path.join(temp, 'one'));
    const b = skill(path.join(temp, 'two'));
    fs.writeFileSync(path.join(a, 'removed.txt'), 'gone');
    fs.writeFileSync(path.join(b, 'added.txt'), 'new');
    fs.writeFileSync(path.join(b, 'binary'), Buffer.from([0, 255]));
    expect(compareFiles(a, b)).toEqual(expect.arrayContaining([
      expect.objectContaining({ path: 'removed.txt', kind: 'removed' }),
      expect.objectContaining({ path: 'added.txt', kind: 'added' }),
      { path: 'binary', kind: 'added', text: undefined },
    ]));
  });
});

describe('Agent icons and legacy databases', () => {
  it('persists icon edits and preserves an icon when a legacy caller omits it', () => {
    const a = agent('alpha', { icon: 'terminal' });
    expect(core.agent(a.id).icon).toBe('terminal');
    const { icon, ...legacy } = a;
    core.saveAgent({ ...legacy, name: 'renamed' });
    expect(core.agent(a.id)).toMatchObject({ name: 'renamed', icon: 'terminal' });
    core.saveAgent({ ...legacy, icon: '' });
    expect(core.agent(a.id).icon).toBe('');
  });

  it('adds the icon column to an existing database without losing Agent configuration', () => {
    const root = path.join(temp, 'legacy');
    fs.mkdirSync(path.join(root, 'data'), { recursive: true });
    const db = new DatabaseSync(path.join(root, 'data', 'all-skill.db'));
    db.exec("CREATE TABLE agents (id TEXT PRIMARY KEY, name TEXT NOT NULL, target_dir TEXT DEFAULT '', native_dirs_json TEXT DEFAULT '[]', protected_names_json TEXT DEFAULT '[]', sort_order INTEGER DEFAULT 0); INSERT INTO agents VALUES ('old', 'Old Agent', '', '[]', '[]', 2)");
    db.close();
    const migrated = new SkillManagerCore(root, core.scatterDir);
    try {
      expect(migrated.agent('old')).toMatchObject({ name: 'Old Agent', icon: '', sort_order: 2 });
      migrated.saveAgent({ ...migrated.agent('old'), icon: 'code' });
    } finally { migrated.close(); }
    const reopened = new SkillManagerCore(root, core.scatterDir);
    try { expect(reopened.agent('old').icon).toBe('code'); }
    finally { reopened.close(); }
  });
});

describe('scatter and native skills', () => {
  it('adopts scatter without assigning, and cleans named or all skills only', () => {
    skill(core.scatterDir, 'scattered');
    expect(core.scanSyncDiffs()[0].kind).toBe('scatter');
    core.adoptScatter('scattered');
    expect(core.skills().map(s => s.id)).toEqual(['scattered']);
    expect(core.assignments()).toEqual([]);
    expect(fs.existsSync(path.join(core.scatterDir, 'scattered'))).toBe(false);
    skill(core.scatterDir, 'one');
    skill(core.scatterDir, 'two');
    fs.mkdirSync(path.join(core.scatterDir, 'unrelated'));
    core.cleanScatter('one');
    expect(fs.existsSync(path.join(core.scatterDir, 'two'))).toBe(true);
    core.cleanScatter();
    expect(fs.readdirSync(core.scatterDir)).toEqual(['unrelated']);
    expect(() => core.cleanScatter('../escape')).toThrow();
  });

  it('scans native directories and protected folders and joins saved notes', () => {
    const native = path.join(temp, 'native');
    skill(native, 'builtin');
    const direct = skill(path.join(temp, 'direct'), 'single');
    const a = agent('alpha', { native_dirs_json: JSON.stringify([native, direct, native]), protected_names_json: '["protected"]' });
    skill(a.target_dir, 'protected');
    core.saveNativeNote('alpha', 'builtin', { title_zh: '内置技能', tags: ['原生'], note: '备注' });
    const rows = core.scanNativeSkills();
    expect(rows.map(n => n.skill_name)).toEqual(['builtin', 'protected', 'single']);
    expect(rows[0]).toMatchObject({ title_zh: '内置技能', tags_json: '["原生"]', note: '备注', description: 'A useful skill' });
    expect(core.scanSyncDiffs()).toEqual([]);
    core.upsertSkillFromDir(skill(path.join(temp, 'download'), 'protected'));
    expect(() => core.assignSkill('protected', 'alpha')).toThrow('保护');
    expect(() => core.upsertAgent({ ...a, target_dir: core.p.root })).toThrow();
  });
});

describe('bundled CLI', () => {
  it('runs upsert, list, sources and agents with metadata JSON and explicit assignment', () => {
    agent();
    const dir = skill(path.join(temp, 'download'));
    const metadata = path.join(temp, 'metadata.json');
    fs.writeFileSync(metadata, JSON.stringify({ title_zh: '文件标题', source_id: 'repo', source_label: '仓库', assignAgents: ['alpha'] }));
    const result = cli('upsert', '--dir', dir, '--json', metadata, '--title-zh', '命令标题', '--tags', '开发,工具');
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({ ok: true, skill: { title_zh: '命令标题', tags_json: '["开发","工具"]' } });
    expect(core.assignments()).toEqual([]);
    expect(JSON.parse(cli('list', '--json').stdout)).toHaveLength(1);
    expect(JSON.parse(cli('sources', '--json').stdout)[0]).toMatchObject({ id: 'repo', label: '仓库' });
    expect(JSON.parse(cli('agents', '--json').stdout)[0].id).toBe('alpha');
    const assigned = cli('upsert', '--dir', dir, '--json', '{"summary_zh":"摘要"}', '--assign', 'alpha');
    expect(assigned.status, assigned.stderr).toBe(0);
    expect(core.assignments()).toHaveLength(1);
  });

  it('cleans named and all scatter folders, and returns nonzero on invalid input', () => {
    skill(core.scatterDir, 'one');
    skill(core.scatterDir, 'two');
    expect(cli('clean-scatter', '--name', 'one').status).toBe(0);
    expect(fs.readdirSync(core.scatterDir)).toEqual(['two']);
    expect(JSON.parse(cli('clean-scatter', '--all').stdout)).toEqual({ ok: true });
    expect(fs.readdirSync(core.scatterDir)).toEqual([]);
    expect(cli('clean-scatter').status).toBe(0);
    const bad = cli('upsert', '--dir', temp);
    expect(bad.status).toBe(1);
    expect(JSON.parse(bad.stderr)).toMatchObject({ ok: false });
    expect(cli('clean-scatter', '--name', '../escape').status).toBe(1);
  });
});
