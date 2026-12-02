import React, { useRef, useState } from "react";
import {
  Plus,
  Check,
  X,
  Edit3,
  Save,
  FileText,
  FolderOpen,
  ExternalLink,
  MoreHorizontal,
  Trash2,
} from "lucide-react";
import type { Skill, Snapshot, SkillInput } from "../core/types";
import { Button, Field, SearchBox, tags, useDialogFocus } from "./ui";

export type SkillDraft = Pick<
  Skill,
  | "title_zh"
  | "summary_zh"
  | "source_id"
  | "source_url"
  | "dep_note"
  | "user_note"
> & { source_label: string };
export function makeDraft(skill: Skill, data: Snapshot): SkillDraft {
  return {
    title_zh: skill.title_zh,
    summary_zh: skill.summary_zh,
    source_id: skill.source_id,
    source_url: skill.source_url,
    dep_note: skill.dep_note,
    user_note: skill.user_note,
    source_label:
      data.sources.find((s) => s.id === skill.source_id)?.label ?? "",
  };
}
export function SkillDetail({
  skill,
  data,
  draft,
  narrow,
  busy,
  onDraft,
  onCancel,
  onSave,
  onTags,
  onClose,
  onDelete,
  onPreview,
  onOpen,
  onSource,
}: {
  skill: Skill;
  data: Snapshot;
  draft?: SkillDraft;
  narrow: boolean;
  busy: boolean;
  onDraft: (draft: SkillDraft) => void;
  onCancel: () => void;
  onSave: (input: SkillInput) => void;
  onTags: (tags: string[]) => void;
  onClose: () => void;
  onDelete: () => void;
  onPreview: () => void;
  onOpen: () => void;
  onSource: (url: string) => void;
}) {
  const ref = useRef<HTMLElement>(null);
  useDialogFocus(ref, onClose, narrow);
  const [picker, setPicker] = useState(false),
    [query, setQuery] = useState("");
  const selectedTags = tags(skill.tags_json);
  const allTags = [
    ...new Set(data.skills.flatMap((s) => tags(s.tags_json))),
  ].sort((a, b) => a.localeCompare(b));
  const candidates = allTags.filter((t) =>
    t.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const newTag = query.trim();
  const source = data.sources.find((s) => s.id === skill.source_id);
  const url = skill.source_url || source?.url || "";
  let sourceLabel = source?.label || skill.source_id || url;
  const github = /^https?:\/\/github\.com\/([^/]+\/[^/#?]+)/i.exec(url);
  if (github) sourceLabel = github[1].replace(/\.git$/, "");
  const field = (key: keyof SkillDraft, label: string, area = false) => (
    <Field
      label={label}
      value={draft![key]}
      area={area}
      onChange={(value) => onDraft({ ...draft!, [key]: value })}
    />
  );
  const panel = (
    <section
      ref={ref}
      tabIndex={-1}
      className="skill-detail"
      role={narrow ? "dialog" : "region"}
      aria-modal={narrow || undefined}
      aria-label={"技能详情 " + skill.id}
    >
      <header>
        <h2>{skill.id}</h2>
        <Button icon={X} onClick={onClose}>
          关闭
        </Button>
      </header>
      <div className="detail-scroll">
        <div className="detail-actions">
          <Button icon={FileText} onClick={onPreview}>
            预览原文
          </Button>
          <Button icon={FolderOpen} onClick={onOpen}>
            打开目录
          </Button>
        </div>
        {draft ? (
          <div className="detail-form">
            {field("title_zh", "中文标题")}
            {field("summary_zh", "简介", true)}
            <label className="field">
              <span>来源 ID</span>
              <input
                aria-label="来源 ID"
                list="detail-sources"
                value={draft.source_id}
                onChange={(e) => {
                  const source = data.sources.find(
                    (s) => s.id === e.target.value,
                  );
                  onDraft({
                    ...draft,
                    source_id: e.target.value,
                    source_label: source?.label ?? draft.source_label,
                    source_url: source?.url ?? draft.source_url,
                  });
                }}
              />
              <datalist id="detail-sources">
                {data.sources.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </datalist>
            </label>
            {field("source_label", "来源名称")}
            {field("source_url", "来源链接")}
            {field("dep_note", "依赖", true)}
            {field("user_note", "备注", true)}
          </div>
        ) : (
          <>
            {skill.title_zh && skill.title_zh !== skill.id && (
              <h3 className="detail-title">{skill.title_zh}</h3>
            )}
            {skill.summary_zh && (
              <section className="detail-section">
                <h3>简介</h3>
                <p>{skill.summary_zh}</p>
              </section>
            )}
            <section className="detail-section">
              <h3>标签</h3>
              <div className="tags">
                {selectedTags.map((t) => (
                  <span key={t}>
                    {t}
                    <button
                      disabled={busy}
                      aria-label={"移除标签 " + t}
                      onClick={() =>
                        onTags(selectedTags.filter((x) => x !== t))
                      }
                    >
                      <X size={12} />
                    </button>
                  </span>
                ))}
                <Button
                  icon={Plus}
                  onClick={() => setPicker(!picker)}
                  aria-expanded={picker}
                >
                  添加标签
                </Button>
              </div>
              {picker && (
                <div className="tag-picker">
                  <div className="tag-picker-head">
                    <SearchBox
                      value={query}
                      onChange={setQuery}
                      label="搜索或创建标签"
                    />
                    <Button
                      icon={Check}
                      onClick={() => {
                        setPicker(false);
                        setQuery("");
                      }}
                    >
                      完成
                    </Button>
                  </div>
                  <div className="tag-options">
                    {candidates.map((t) => (
                      <button
                        key={t}
                        disabled={busy}
                        role="checkbox"
                        aria-checked={selectedTags.includes(t)}
                        onClick={() =>
                          onTags(
                            selectedTags.includes(t)
                              ? selectedTags.filter((x) => x !== t)
                              : [...selectedTags, t],
                          )
                        }
                      >
                        <span>{t}</span>
                        {selectedTags.includes(t) && <Check size={14} />}
                      </button>
                    ))}
                    {newTag && !allTags.includes(newTag) && (
                      <Button
                        icon={Plus}
                        disabled={busy}
                        onClick={() => {
                          onTags([...selectedTags, newTag]);
                          setQuery("");
                        }}
                      >
                        创建「{newTag}」
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </section>
            {skill.dep_note && (
              <section className="detail-section">
                <h3>依赖</h3>
                <p>{skill.dep_note}</p>
              </section>
            )}
            {skill.user_note && (
              <section className="detail-section">
                <h3>备注</h3>
                <p>{skill.user_note}</p>
              </section>
            )}
            {sourceLabel && (
              <section className="detail-section">
                <h3>来源</h3>
                {url ? (
                  <button className="source-link" onClick={() => onSource(url)}>
                    <ExternalLink size={16} />
                    <span>{sourceLabel} ↗</span>
                  </button>
                ) : (
                  <span>{sourceLabel}</span>
                )}
              </section>
            )}
          </>
        )}
      </div>
      <footer>
        {draft ? (
          <>
            <Button disabled={busy} onClick={onCancel}>
              取消
            </Button>
            <Button
              icon={Save}
              variant="primary"
              disabled={busy}
              onClick={() => onSave(draft)}
            >
              保存
            </Button>
          </>
        ) : (
          <>
            <details className="more-menu">
              <summary aria-label="更多操作">
                <MoreHorizontal size={19} />
              </summary>
              <Button
                icon={Trash2}
                variant="danger"
                disabled={busy}
                onClick={onDelete}
              >
                删除技能
              </Button>
            </details>
            <Button
              icon={Edit3}
              onClick={() => onDraft(makeDraft(skill, data))}
            >
              编辑
            </Button>
          </>
        )}
      </footer>
    </section>
  );
  return narrow ? (
    <div
      className="detail-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {panel}
    </div>
  ) : (
    panel
  );
}
