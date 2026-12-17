import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { useI18n } from '../i18n/context';

interface CardProps {
  title?: string;
  description?: string;
  icon?: ComponentChildren;
  actions?: ComponentChildren;
  children: ComponentChildren;
  className?: string;
}

export function Card({ title, description, icon, actions, children, className = '' }: CardProps) {
  return (
    <section class={`glass-card min-w-0 overflow-hidden p-4 sm:p-6 ${className}`}>
      {(title || actions) && (
        <div class="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div class="flex min-w-0 flex-1 items-start gap-3">
            {icon && (
              <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-500/10 text-brand-600 dark:bg-brand-400/15 dark:text-brand-400">
                {icon}
              </div>
            )}
            <div class="min-w-0 flex-1">
              {title && (
                <h2 class="break-words text-base font-bold text-slate-900 dark:text-white">
                  {title}
                </h2>
              )}
              {description && (
                <p class="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {description}
                </p>
              )}
            </div>
          </div>
          {actions && <div class="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}

export function ToggleSwitch({
  checked,
  onChange,
  label,
  description,
  disabled = false,
}: ToggleSwitchProps) {
  return (
    <label
      class={`flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-slate-200/70 bg-slate-50/60 px-4 py-3 transition hover:border-slate-300 dark:border-slate-800/80 dark:bg-slate-950/40 dark:hover:border-slate-700 ${
        disabled ? 'cursor-not-allowed opacity-60' : ''
      }`}
    >
      <div class="min-w-0">
        <div class="text-sm font-semibold text-slate-800 dark:text-slate-100">{label}</div>
        {description && (
          <div class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{description}</div>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => !disabled && onChange(!checked)}
        class={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-brand-500/40 ${
          checked ? 'bg-brand-600' : 'bg-slate-300 dark:bg-slate-700'
        }`}
      >
        <span
          class={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
            checked
              ? 'ltr:translate-x-6 rtl:-translate-x-6'
              : 'ltr:translate-x-1 rtl:-translate-x-1'
          }`}
        />
      </button>
    </label>
  );
}

interface TextInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  hint?: string;
  error?: string;
  type?: 'text' | 'password' | 'url';
  mono?: boolean;
  ltr?: boolean;
  disabled?: boolean;
  rightSlot?: ComponentChildren;
}

export function TextInput({
  label,
  value,
  onChange,
  placeholder,
  hint,
  error,
  type = 'text',
  mono = false,
  ltr = false,
  disabled = false,
  rightSlot,
}: TextInputProps) {
  return (
    <div class="space-y-1.5">
      <div class="flex items-center justify-between gap-2">
        <label class="text-xs font-semibold text-slate-700 dark:text-slate-300">{label}</label>
        {rightSlot}
      </div>
      <input
        type={type}
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        dir={ltr ? 'ltr' : undefined}
        onInput={(e) => onChange((e.currentTarget as HTMLInputElement).value)}
        class={`input-field ${mono ? 'font-mono text-xs sm:text-sm' : ''} ${
          error ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/20' : ''
        }`}
      />
      {error && <p class="text-xs font-medium text-rose-500">{error}</p>}
      {!error && hint && <p class="text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
    </div>
  );
}

interface NumberInputProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  hint?: string;
  error?: string;
  disabled?: boolean;
}

export function NumberInput({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  hint,
  error,
  disabled = false,
}: NumberInputProps) {
  return (
    <div class="space-y-1.5">
      <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300">{label}</label>
      <input
        type="number"
        dir="ltr"
        value={Number.isFinite(value) ? value : 0}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onInput={(e) => {
          const parsed = Number((e.currentTarget as HTMLInputElement).value);
          onChange(Number.isFinite(parsed) ? parsed : 0);
        }}
        class={`input-field font-mono ${
          error ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/20' : ''
        }`}
      />
      {error && <p class="text-xs font-medium text-rose-500">{error}</p>}
      {!error && hint && <p class="text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
    </div>
  );
}

interface SelectOption {
  value: string;
  label: string;
}

interface SelectInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  hint?: string;
  error?: string;
  disabled?: boolean;
}

export function SelectInput({
  label,
  value,
  onChange,
  options,
  hint,
  error,
  disabled = false,
}: SelectInputProps) {
  return (
    <div class="space-y-1.5">
      <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300">{label}</label>
      <select
        value={value}
        disabled={disabled}
        onChange={(e) => onChange((e.currentTarget as HTMLSelectElement).value)}
        class={`input-field ${
          error ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/20' : ''
        }`}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      {error && <p class="text-xs font-medium text-rose-500">{error}</p>}
      {!error && hint && <p class="text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
    </div>
  );
}

interface TagListInputProps {
  label: string;
  values: string[];
  onChange: (values: string[]) => void;
  placeholder?: string;
  hint?: string;
  error?: string;
  rows?: number;
}

export function parseTagList(raw: string): string[] {
  return raw
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function TagListInput({
  label,
  values,
  onChange,
  placeholder,
  hint,
  error,
  rows = 4,
}: TagListInputProps) {
  const { t } = useI18n();
  const [rawText, setRawText] = useState(() => values.join('\n'));

  useEffect(() => {
    const parsedLocal = parseTagList(rawText);
    const same =
      parsedLocal.length === values.length &&
      parsedLocal.every((item, idx) => item === values[idx]);
    if (!same) {
      setRawText(values.join('\n'));
    }
  }, [values]);

  return (
    <div class="space-y-1.5">
      <div class="flex items-center justify-between gap-2">
        <label class="text-xs font-semibold text-slate-700 dark:text-slate-300">{label}</label>
        <span class="badge-pill bg-slate-200/80 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
          {values.length} {t('itemsCount')}
        </span>
      </div>
      <textarea
        rows={rows}
        dir="ltr"
        value={rawText}
        placeholder={placeholder}
        onInput={(e) => {
          const nextRaw = (e.currentTarget as HTMLTextAreaElement).value;
          setRawText(nextRaw);
          onChange(parseTagList(nextRaw));
        }}
        class={`input-field font-mono text-xs leading-relaxed ${
          error ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/20' : ''
        }`}
      />
      {error && <p class="text-xs font-medium text-rose-500">{error}</p>}
      {!error && hint && <p class="text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
    </div>
  );
}

interface PortSelectorProps {
  label: string;
  ports: readonly number[];
  selected: number[];
  onChange: (next: number[]) => void;
  hint?: string;
  error?: string;
  disabled?: boolean;
}

export function PortSelector({
  label,
  ports,
  selected,
  onChange,
  hint,
  error,
  disabled = false,
}: PortSelectorProps) {
  const selectedSet = new Set(selected);

  const togglePort = (port: number) => {
    if (disabled) return;
    if (selectedSet.has(port)) {
      onChange(selected.filter((p) => p !== port));
    } else {
      onChange([...selected, port]);
    }
  };

  return (
    <div class="space-y-2">
      <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300">{label}</label>
      <div class="flex flex-wrap gap-2">
        {ports.map((port) => {
          const isActive = selectedSet.has(port);
          return (
            <button
              key={port}
              type="button"
              disabled={disabled}
              onClick={() => togglePort(port)}
              class={`rounded-xl border px-3.5 py-1.5 font-mono text-xs font-semibold transition-all ${
                isActive
                  ? 'border-brand-500 bg-brand-600 text-white shadow-sm shadow-brand-600/25'
                  : 'border-slate-300 bg-white text-slate-700 hover:border-brand-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-brand-500'
              } ${disabled ? 'cursor-not-allowed opacity-50' : ''}`}
            >
              {port}
            </button>
          );
        })}
      </div>
      {error && <p class="text-xs font-medium text-rose-500">{error}</p>}
      {!error && hint && <p class="text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
    </div>
  );
}
