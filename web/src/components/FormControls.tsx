import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { useI18n } from '../i18n/context';
import { ElementBadge, type ElementBadgeTone } from './ElementBadge';
import { InfoTooltip } from './InfoTooltip';

interface CardProps {
  id?: string;
  title?: string;
  description?: string;
  tooltip?: string;
  tooltipTone?: 'info' | 'warning';
  icon?: ComponentChildren;
  elementSymbol?: string;
  elementNumber?: string | number;
  elementTone?: ElementBadgeTone;
  actions?: ComponentChildren;
  noPadding?: boolean;
  children: ComponentChildren;
  className?: string;
}

export function Card({
  id,
  title,
  description,
  tooltip,
  tooltipTone = 'info',
  icon,
  elementSymbol,
  elementNumber,
  elementTone = 'emerald',
  actions,
  noPadding = false,
  children,
  className = '',
}: CardProps) {
  return (
    <section id={id} class={`glass-card min-w-0 scroll-mt-20 overflow-hidden ${className}`}>
      {(title || actions) && (
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-lab-200/85 bg-lab-50/75 px-4 py-3 dark:border-lab-800/90 dark:bg-lab-950/60 sm:px-5">
          <div class="flex min-w-0 flex-1 items-center gap-3">
            {elementSymbol ? (
              <ElementBadge
                symbol={elementSymbol}
                number={elementNumber}
                tone={elementTone}
                size="md"
              />
            ) : (
              icon && (
                <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-brand-500/25 bg-brand-500/10 text-brand-700 dark:border-brand-400/25 dark:bg-brand-500/15 dark:text-brand-300">
                  {icon}
                </div>
              )
            )}
            <div class="min-w-0 flex-1">
              {title && (
                <span class="flex flex-wrap items-center gap-1.5">
                  <h2 class="break-words text-sm font-extrabold tracking-tight text-lab-950 dark:text-lab-50 sm:text-[15px]">
                    {title}
                  </h2>
                  {tooltip && <InfoTooltip content={tooltip} tone={tooltipTone} />}
                </span>
              )}
              {description && (
                <p class="mt-0.5 text-xs leading-relaxed text-lab-500 dark:text-lab-400">
                  {description}
                </p>
              )}
            </div>
          </div>
          {actions && <div class="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div class={noPadding ? '' : 'p-4 sm:p-5'}>{children}</div>
    </section>
  );
}

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  tooltip?: string;
  tooltipTone?: 'info' | 'warning';
  disabled?: boolean;
}

export function ToggleSwitch({
  checked,
  onChange,
  label,
  description,
  tooltip,
  tooltipTone = 'info',
  disabled = false,
}: ToggleSwitchProps) {
  return (
    <label
      class={`group relative flex cursor-pointer items-center justify-between gap-4 rounded-md border border-s-2 px-3.5 py-2.5 transition-[border-color,background-color] duration-150 ${
        checked
          ? 'border-lab-200/90 border-s-brand-500 bg-brand-500/[0.045] dark:border-lab-800 dark:border-s-brand-400 dark:bg-brand-500/[0.07]'
          : 'border-lab-200/80 border-s-lab-300 bg-lab-50/60 hover:border-lab-300 dark:border-lab-800/90 dark:border-s-lab-700 dark:bg-lab-950/50 dark:hover:border-lab-700'
      } ${disabled ? 'cursor-not-allowed opacity-55' : ''}`}
    >
      <div class="min-w-0">
        <span class="inline-flex items-center gap-1.5">
          <span class="text-[13px] font-semibold text-lab-900 dark:text-lab-50">{label}</span>
          {tooltip && <InfoTooltip content={tooltip} tone={tooltipTone} />}
        </span>
        {description && (
          <div class="mt-0.5 text-xs text-lab-500 dark:text-lab-400">{description}</div>
        )}
      </div>

      {/* Rectangular Precision Rocker Switch */}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => !disabled && onChange(!checked)}
        class={`relative inline-flex h-6 w-12 shrink-0 items-center rounded-[5px] border transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-brand-500/40 ${
          checked
            ? 'border-brand-500 bg-brand-600/90 dark:border-brand-400 dark:bg-brand-600'
            : 'border-lab-300 bg-lab-200 dark:border-lab-700 dark:bg-lab-850'
        }`}
      >
        <span
          class={`inline-flex h-4 w-5 transform items-center justify-center rounded-[3px] bg-white shadow-sm transition-transform duration-200 ${
            checked
              ? 'ltr:translate-x-[23px] rtl:-translate-x-[23px]'
              : 'ltr:translate-x-[3px] rtl:-translate-x-[3px]'
          }`}
        >
          <span
            class={`h-2 w-0.5 rounded-full transition-colors ${
              checked ? 'bg-brand-500' : 'bg-lab-300 dark:bg-lab-400'
            }`}
          />
        </span>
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
  tooltip?: string;
  tooltipTone?: 'info' | 'warning';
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
  tooltip,
  tooltipTone = 'info',
  error,
  type = 'text',
  mono = false,
  ltr = false,
  disabled = false,
  rightSlot,
}: TextInputProps) {
  return (
    <div class="space-y-1.5">
      <span class="flex items-center justify-between gap-2">
        <span class="inline-flex items-center gap-1.5">
          <label class="text-xs font-semibold text-lab-700 dark:text-lab-200">{label}</label>
          {tooltip && <InfoTooltip content={tooltip} tone={tooltipTone} />}
        </span>
        {rightSlot}
      </span>
      <input
        type={type}
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        dir={ltr ? 'ltr' : undefined}
        onInput={(e) => onChange((e.currentTarget as HTMLInputElement).value)}
        class={`input-field ${mono ? 'font-mono text-xs sm:text-sm' : ''} ${
          error ? 'border-rose-500 focus:border-rose-500 focus:shadow-[inset_0_-2px_0_0_#f43f5e]' : ''
        }`}
      />
      {error && <p class="text-xs font-medium text-rose-500">{error}</p>}
      {!error && hint && <p class="text-xs text-lab-500 dark:text-lab-400">{hint}</p>}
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
  tooltip?: string;
  tooltipTone?: 'info' | 'warning';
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
  tooltip,
  tooltipTone = 'info',
  error,
  disabled = false,
}: NumberInputProps) {
  return (
    <div class="space-y-1.5">
      <span class="inline-flex items-center gap-1.5">
        <label class="block text-xs font-semibold text-lab-700 dark:text-lab-200">{label}</label>
        {tooltip && <InfoTooltip content={tooltip} tone={tooltipTone} />}
      </span>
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
        class={`input-field font-mono tabular-nums ${
          error ? 'border-rose-500 focus:border-rose-500 focus:shadow-[inset_0_-2px_0_0_#f43f5e]' : ''
        }`}
      />
      {error && <p class="text-xs font-medium text-rose-500">{error}</p>}
      {!error && hint && <p class="text-xs text-lab-500 dark:text-lab-400">{hint}</p>}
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
  tooltip?: string;
  tooltipTone?: 'info' | 'warning';
  error?: string;
  disabled?: boolean;
}

export function SelectInput({
  label,
  value,
  onChange,
  options,
  hint,
  tooltip,
  tooltipTone = 'info',
  error,
  disabled = false,
}: SelectInputProps) {
  return (
    <div class="space-y-1.5">
      <span class="inline-flex items-center gap-1.5">
        <label class="block text-xs font-semibold text-lab-700 dark:text-lab-200">{label}</label>
        {tooltip && <InfoTooltip content={tooltip} tone={tooltipTone} />}
      </span>
      <select
        value={value}
        disabled={disabled}
        onChange={(e) => onChange((e.currentTarget as HTMLSelectElement).value)}
        class={`input-field ${
          error ? 'border-rose-500 focus:border-rose-500 focus:shadow-[inset_0_-2px_0_0_#f43f5e]' : ''
        }`}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      {error && <p class="text-xs font-medium text-rose-500">{error}</p>}
      {!error && hint && <p class="text-xs text-lab-500 dark:text-lab-400">{hint}</p>}
    </div>
  );
}

interface TagListInputProps {
  label: string;
  values: string[];
  onChange: (values: string[]) => void;
  placeholder?: string;
  hint?: string;
  tooltip?: string;
  tooltipTone?: 'info' | 'warning';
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
  tooltip,
  tooltipTone = 'info',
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
      <span class="flex items-center justify-between gap-2">
        <span class="inline-flex items-center gap-1.5">
          <label class="text-xs font-semibold text-lab-700 dark:text-lab-200">{label}</label>
          {tooltip && <InfoTooltip content={tooltip} tone={tooltipTone} />}
        </span>
        <span class="badge-pill border border-lab-200 bg-lab-100/90 font-mono tabular-nums text-lab-700 dark:border-lab-700 dark:bg-lab-850 dark:text-lab-300">
          {values.length} {t('itemsCount')}
        </span>
      </span>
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
          error ? 'border-rose-500 focus:border-rose-500 focus:shadow-[inset_0_-2px_0_0_#f43f5e]' : ''
        }`}
      />
      {error && <p class="text-xs font-medium text-rose-500">{error}</p>}
      {!error && hint && <p class="text-xs text-lab-500 dark:text-lab-400">{hint}</p>}
    </div>
  );
}

interface PortSelectorProps {
  label: string;
  ports: readonly number[];
  selected: number[];
  onChange: (next: number[]) => void;
  hint?: string;
  tooltip?: string;
  tooltipTone?: 'info' | 'warning';
  error?: string;
  disabled?: boolean;
}

export function PortSelector({
  label,
  ports,
  selected,
  onChange,
  hint,
  tooltip,
  tooltipTone = 'info',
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
      <span class="inline-flex items-center gap-1.5">
        <label class="block text-xs font-semibold text-lab-700 dark:text-lab-200">{label}</label>
        {tooltip && <InfoTooltip content={tooltip} tone={tooltipTone} />}
      </span>
      <div class="flex flex-wrap gap-1.5">
        {ports.map((port) => {
          const isActive = selectedSet.has(port);
          return (
            <button
              key={port}
              type="button"
              disabled={disabled}
              onClick={() => togglePort(port)}
              class={`lab-preset-btn tabular-nums ${
                isActive
                  ? 'border-brand-500 bg-brand-600/15 text-brand-800 dark:border-brand-400 dark:bg-brand-500/20 dark:text-brand-200'
                  : 'border-lab-300 bg-white text-lab-600 hover:border-brand-400 dark:border-lab-700 dark:bg-lab-950/70 dark:text-lab-400 dark:hover:border-brand-500'
              } ${disabled ? 'cursor-not-allowed opacity-50' : ''}`}
            >
              <span
                class={`h-1.5 w-1.5 rounded-full transition-colors ${
                  isActive ? 'bg-brand-500 dark:bg-brand-400' : 'bg-lab-300 dark:bg-lab-700'
                }`}
              />
              <span>{port}</span>
            </button>
          );
        })}
      </div>
      {error && <p class="text-xs font-medium text-rose-500">{error}</p>}
      {!error && hint && <p class="text-xs text-lab-500 dark:text-lab-400">{hint}</p>}
    </div>
  );
}
