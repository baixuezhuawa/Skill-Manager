import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Bot,
  Code,
  Terminal,
  Sparkles,
  Cpu,
  Globe,
  X,
  Search,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Agent, Skill } from "../core/types";

export const tags = (json: string): string[] => JSON.parse(json);
export const join = (root: string, ...parts: string[]) =>
  [root.replace(/[\\/]$/, ""), ...parts].join("/");
export const iconOptions = {
  bot: Bot,
  code: Code,
  terminal: Terminal,
  sparkles: Sparkles,
  cpu: Cpu,
  globe: Globe,
};
export function AgentIcon({ agent }: { agent: Pick<Agent, "name" | "icon"> }) {
  const Icon = iconOptions[agent.icon as keyof typeof iconOptions];
  return (
    <span className="agent-icon" aria-hidden="true">
      {Icon ? (
        <Icon size={20} />
      ) : (
        agent.icon || agent.name.slice(0, 1).toUpperCase()
      )}
    </span>
  );
}
export function Button({
  icon: Icon,
  children,
  onClick,
  variant = "",
  disabled = false,
  title,
  ...props
}: {
  icon?: LucideIcon;
  children: React.ReactNode;
  variant?: string;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={"button " + variant}
      onClick={onClick}
      disabled={disabled}
      title={title}
      {...props}
    >
      {Icon && <Icon size={15} aria-hidden="true" />}
      {children}
    </button>
  );
}
export function useDialogFocus(
  ref: React.RefObject<HTMLElement | null>,
  onClose: () => void,
  active = true,
) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!active) return;
    const previous = document.activeElement as HTMLElement | null;
    const panel = ref.current!;
    const focusable = () =>
      [
        ...panel.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), textarea, select, a[href], [tabindex="0"]',
        ),
      ].filter((el) => el.getClientRects().length);
    (focusable()[0] ?? panel).focus();
    const listener = (e: KeyboardEvent) => {
      const dialogs = document.querySelectorAll('[aria-modal="true"]');
      if (dialogs[dialogs.length - 1] !== panel) return;
      if (e.key === "Escape") {
        e.preventDefault();
        close.current();
      }
      if (e.key === "Tab") {
        const items = focusable(),
          first = items[0],
          last = items[items.length - 1];
        if (!first) {
          e.preventDefault();
          panel.focus();
        } else if (
          e.shiftKey &&
          (document.activeElement === first ||
            !panel.contains(document.activeElement))
        ) {
          e.preventDefault();
          last.focus();
        } else if (
          !e.shiftKey &&
          (document.activeElement === last ||
            !panel.contains(document.activeElement))
        ) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", listener);
    return () => {
      document.removeEventListener("keydown", listener);
      if (previous?.isConnected) previous.focus();
    };
  }, [active, ref]);
}
export function Modal({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLElement>(null);
  useDialogFocus(ref, onClose);
  return (
    <div
      className="overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={"modal " + (wide ? "wide" : "")}
      >
        <header>
          <h2>{title}</h2>
          <Button onClick={onClose} icon={X}>
            关闭
          </Button>
        </header>
        {children}
      </section>
    </div>
  );
}
export function Field({
  label,
  value,
  onChange,
  area = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  area?: boolean;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {area ? (
        <textarea
          aria-label={label}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input
          aria-label={label}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </label>
  );
}
export function SearchBox({
  value,
  onChange,
  label = "搜索技能",
}: {
  value: string;
  onChange: (value: string) => void;
  label?: string;
}) {
  return (
    <div className="search">
      <Search size={16} aria-hidden="true" />
      <input
        aria-label={label}
        placeholder="搜索"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}
export function matchesSkill(skill: Skill, search: string) {
  return [skill.id, skill.title_zh, skill.summary_zh, ...tags(skill.tags_json)]
    .join(" ")
    .toLowerCase()
    .includes(search.trim().toLowerCase());
}

export function ErrorNotice({
  message,
  onClose,
}: {
  message: string;
  onClose: () => void;
}) {
  const [target, setTarget] = useState<Element | null>(null);
  useLayoutEffect(() => {
    const dialogs = document.querySelectorAll('[aria-modal="true"]');
    setTarget(dialogs[dialogs.length - 1] ?? document.querySelector("main"));
  });
  if (!message || !target) return null;
  return createPortal(
    <div role="alert" className="error">
      {message}
      <Button icon={X} onClick={onClose}>
        关闭
      </Button>
    </div>,
    target,
  );
}
