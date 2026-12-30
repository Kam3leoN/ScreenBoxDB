// Pont Preact → composants k3ui (événements custom, icônes Material Symbols).
import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

export function Ms({ nom }: { nom: string }) {
  return <span class="ms notranslate" lang="zxx" data-k3-icon={nom} aria-hidden="true" />;
}

export function ChampK3({
  label, valeur, changer, type = 'text', aide, erreur, multiline, required, autocomplete, minLength, rows,
  disabled, pattern, inputMode, clearable, maxLength, class: c, placeholder,
}: {
  label: string;
  valeur: string;
  changer: (v: string) => void;
  type?: string;
  aide?: string;
  erreur?: string;
  multiline?: boolean;
  required?: boolean;
  autocomplete?: string;
  minLength?: number;
  rows?: number;
  disabled?: boolean;
  pattern?: string;
  inputMode?: string;
  clearable?: boolean;
  maxLength?: number;
  class?: string;
  placeholder?: string;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const lire = (e: Event) => changer(String((e as CustomEvent<{ value: string }>).detail?.value ?? ''));
    el.addEventListener('k3-input', lire);
    return () => el.removeEventListener('k3-input', lire);
  }, [changer]);
  useEffect(() => {
    const el = ref.current as (HTMLElement & { value?: string }) | null;
    if (el && el.value !== valeur) el.value = valeur;
  }, [valeur]);
  return (
    <k3-text-field
      ref={ref}
      variant="outlined"
      label={label}
      value={valeur}
      placeholder={placeholder}
      type={type}
      supporting-text={aide ?? ''}
      error={erreur ?? ''}
      multiline={multiline || undefined}
      required={required || undefined}
      autocomplete={autocomplete}
      min-length={minLength}
      rows={rows}
      disabled={disabled || undefined}
      pattern={pattern}
      inputmode={inputMode}
      clearable={clearable || undefined}
      max-length={maxLength}
      class={c}
    />
  );
}

export function SelectK3({
  label, valeur, changer, options, disabled,
}: { label: string; valeur: string; changer: (v: string) => void; options: [string, string][]; disabled?: boolean }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const lire = (e: Event) => changer(String((e as CustomEvent<{ value: string }>).detail?.value ?? ''));
    el.addEventListener('k3-change', lire);
    return () => el.removeEventListener('k3-change', lire);
  }, [changer]);
  useEffect(() => {
    const el = ref.current as (HTMLElement & { value?: string }) | null;
    if (el && el.value !== valeur) el.value = valeur;
  }, [valeur]);
  return (
    <k3-select ref={ref} variant="outlined" label={label} value={valeur} disabled={disabled || undefined}>
      {options.map(([v, t]) => (
        <k3-menu-item key={v || 'vide'} value={v}>{t}</k3-menu-item>
      ))}
    </k3-select>
  );
}

export function Onglets({
  labels, icons, index, changer,
}: { labels: string; icons?: string; index: number; changer: (i: number) => void }) {
  const ref = useRef<HTMLElement>(null);
  const indexRef = useRef(index);
  indexRef.current = index;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const lire = (e: Event) => {
      const i = Number((e as CustomEvent<{ index: number }>).detail?.index ?? 0);
      if (i !== indexRef.current) changer(i);
    };
    el.addEventListener('k3-change', lire);
    return () => el.removeEventListener('k3-change', lire);
  }, [changer]);
  useEffect(() => {
    const el = ref.current as (HTMLElement & { index?: number }) | null;
    if (el && el.index !== index) el.index = index;
  }, [index]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const poser = () => {
      const root = el.shadowRoot;
      if (!root) return false;
      if (!root.querySelector('[data-defile]')) {
        const s = document.createElement('style');
        s.setAttribute('data-defile', '');
        s.textContent = '.tabs{overflow-x:auto!important;overflow-y:hidden!important}.tab{flex:0 0 auto!important;min-width:max-content!important;white-space:nowrap!important}';
        root.append(s);
        try {
          const feuille = new CSSStyleSheet();
          feuille.replaceSync(s.textContent);
          root.adoptedStyleSheets = [...root.adoptedStyleSheets, feuille];
        } catch { /* feuille construite indisponible */ }
      }
      return true;
    };
    if (poser()) return;
    const t = window.setInterval(() => { if (poser()) window.clearInterval(t); }, 40);
    return () => window.clearInterval(t);
  }, [labels]);
  return <k3-tabs ref={ref} variant="secondary" labels={labels} icons={icons} index={index} />;
}

export function PucesPresence({ valeur, changer }: { valeur: string; changer: (v: string) => void }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const lire = (e: Event) => {
      const d = (e as CustomEvent<{ value?: string; values?: string[] }>).detail;
      const v = d?.value ?? d?.values?.[0];
      if (v) changer(v);
    };
    el.addEventListener('k3-change', lire);
    return () => el.removeEventListener('k3-change', lire);
  }, [changer]);
  return (
    <k3-chip-set ref={ref} selection="single" label="Statut d’activité">
      {PRESENCES.map(([v, t]) => (
        <k3-chip key={v} variant="filter" value={v} selected={valeur === v || undefined}>
          <span class={`pastille pastille-${v}`} aria-hidden="true" />
          {t}
        </k3-chip>
      ))}
    </k3-chip-set>
  );
}

export function GroupeK3({
  nom, valeur, options, changer,
}: { nom: string; valeur: string; options: [string, string][]; changer: (v: string) => void }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const lire = (e: Event) => {
      const vals = (e as CustomEvent<{ values?: string[] }>).detail?.values;
      const v = vals?.[0] ?? '';
      changer(v === '*' ? '' : v);
    };
    el.addEventListener('k3-change', lire);
    return () => el.removeEventListener('k3-change', lire);
  }, [changer]);
  return (
    <k3-button-group ref={ref} variant="connected" selection="single" label={nom} size="sm">
      {options.map(([v, t]) => (
        <k3-button key={v || 'tous'} variant="tonal" value={v || '*'} selected={valeur === v || undefined}>
          {t}
        </k3-button>
      ))}
    </k3-button-group>
  );
}

export function Carte({ titre, children, actions }: { titre?: string; children?: ComponentChildren; actions?: ComponentChildren }) {
  return (
    <k3-card variant="filled">
      {titre && <span slot="headline">{titre}</span>}
      {children}
      {actions && <div slot="actions">{actions}</div>}
    </k3-card>
  );
}

export function statutAvatar(presence: string): string {
  if (presence === 'invisible' || presence === 'offline') return 'offline';
  if (presence === 'idle' || presence === 'dnd' || presence === 'online') return presence;
  return 'offline';
}

export const PRESENCES: [string, string][] = [
  ['online', 'En ligne'],
  ['idle', 'Inactif'],
  ['dnd', 'Ne pas déranger'],
  ['invisible', 'Invisible'],
];

export function BoutonK3({
  children, variant = 'tonal', type = 'button', disabled, loading, onClick, icone, href, class: c, size,
}: {
  children?: ComponentChildren;
  variant?: string;
  type?: 'button' | 'submit';
  disabled?: boolean;
  loading?: boolean;
  onClick?: (e: Event) => void;
  icone?: string;
  href?: string;
  class?: string;
  size?: string;
}) {
  return (
    <k3-button
      variant={variant}
      type={type}
      disabled={disabled || undefined}
      loading={loading || undefined}
      onClick={onClick}
      href={href}
      class={c}
      size={size}
    >
      {icone && <Ms nom={icone} />}
      {children}
    </k3-button>
  );
}
