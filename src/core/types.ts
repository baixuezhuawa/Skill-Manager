export interface Skill {
    id: string;
    title_zh: string;
    summary_zh: string;
    source_id: string;
    source_url: string;
    tags_json: string;
    dep_note: string;
    user_note: string;
    content_hash: string;
    installed_at: number;
    updated_at: number;
}
export interface Source {
    id: string;
    label: string;
    url: string;
    note: string;
    created_at: number;
}
export interface Agent {
    id: string;
    name: string;
    icon?: string;
    target_dir: string;
    native_dirs_json: string;
    protected_names_json: string;
    sort_order: number;
}
export interface Assignment {
    skill_id: string;
    agent_id: string;
    synced_hash: string;
    synced_at: number;
}
export interface NativeSkill {
    agent_id: string;
    skill_name: string;
    path: string;
    title_zh: string;
    tags_json: string;
    note: string;
    description: string;
}
export interface FileDiff {
    path: string;
    kind: 'added' | 'removed' | 'changed';
    text?: string;
}
export interface SyncDiff {
    kind: 'external_new' | 'modified' | 'missing' | 'scatter';
    skill_id: string;
    agent_id: string;
    path: string;
    files: FileDiff[];
}
export interface Snapshot {
    skills: Skill[];
    sources: Source[];
    agents: Agent[];
    assignments: Assignment[];
    root: string;
}
export type SkillInput = Partial<Omit<Skill, 'id' | 'installed_at' | 'updated_at' | 'content_hash'>> & {
    source_label?: string;
    tags?: string[];
    assignAgents?: string[];
};
