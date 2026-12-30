// Pont Preact → composants k3ui (événements custom, icônes Material Symbols).
import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

/** Icône Material Symbols, sûre face aux traducteurs : glyphe tiré de data-k3-icon, aucun texte. */
export function Ms({ nom, slot, taille, class: c }: { nom: string; slot?: string; taille?: 'petite' | 'grande'; class?: string }) {
  const t = taille === 'petite' ? ' ms-sm' : taille === 'grande' ? ' ms-lg' : '';
  return <span class={`ms notranslate${t}${c ? ' ' + c : ''}`} translate={false} lang="zxx" data-k3-icon={nom} aria-hidden="true" slot={slot} />;
}

/** Écoute un événement k3 sur l'élément, avec le dernier gestionnaire reçu. */
function useK3<T extends HTMLElement>(evenement: string, f: (e: CustomEvent) => void) {
  const ref = useRef<T>(null);
  const fRef = useRef(f);
  fRef.current = f;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const lire = (e: Event) => fRef.current(e as CustomEvent);
    el.addEventListener(evenement, lire);
    return () => el.removeEventListener(evenement, lire);
  }, [evenement]);
  return ref;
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
  const ref = useK3<HTMLElement & { value?: string }>('k3-input', (e) => changer(String(e.detail?.value ?? '')));
  useEffect(() => {
    const el = ref.current;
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

/** Barre de recherche M3 (pilule, loupe, effacement). */
export function RechercheK3({ valeur, changer, nom }: { valeur: string; changer: (v: string) => void; nom: string }) {
  const ref = useK3<HTMLElement & { value?: string }>('k3-input', (e) => changer(String(e.detail?.value ?? '')));
  useEffect(() => {
    const el = ref.current;
    if (el && el.value !== valeur) el.value = valeur;
  }, [valeur]);
  return <k3-search ref={ref} class="recherche" placeholder={nom} value={valeur} />;
}

export function SelectK3({
  label, valeur, changer, options, disabled,
}: { label: string; valeur: string; changer: (v: string) => void; options: [string, string][]; disabled?: boolean }) {
  const ref = useK3<HTMLElement & { value?: string }>('k3-change', (e) => changer(String(e.detail?.value ?? '')));
  useEffect(() => {
    const el = ref.current;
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
  const indexRef = useRef(index);
  indexRef.current = index;
  const ref = useK3<HTMLElement & { index?: number }>('k3-change', (e) => {
    const i = Number(e.detail?.index ?? 0);
    if (i !== indexRef.current) changer(i);
  });
  useEffect(() => {
    const el = ref.current;
    if (el && el.index !== index) el.index = index;
  }, [index]);
  useEffect(() => {
    // k3-tabs n'a pas de variante défilante : sur petit écran, les onglets défilent au lieu de s'écraser.
    const el = ref.current;
    if (!el) return;
    const poser = () => {
      const root = el.shadowRoot;
      if (!root) return false;
      if (!root.querySelector('[data-defile]')) {
        const s = document.createElement('style');
        s.setAttribute('data-defile', '');
        s.textContent = '.tabs{overflow-x:auto!important;overflow-y:hidden!important;scrollbar-width:none}.tab{flex:0 0 auto!important;min-width:max-content!important;white-space:nowrap!important}';
        root.append(s);
      }
      return true;
    };
    if (poser()) return;
    const t = window.setInterval(() => { if (poser()) window.clearInterval(t); }, 40);
    return () => window.clearInterval(t);
  }, [labels]);
  return <k3-tabs ref={ref} variant="secondary" labels={labels} icons={icons} index={index} />;
}

/** Puces de filtre à choix unique ; une puce choisie se retire d'un second clic. */
export function PucesK3({
  nom, valeur, options, changer, defile, class: c,
}: {
  nom: string;
  valeur: string;
  options: { valeur: string; texte: ComponentChildren; desactive?: boolean; titre?: string; image?: string }[];
  changer: (v: string) => void;
  defile?: boolean;
  class?: string;
}) {
  return (
    <k3-chip-set label={nom} class={`puces${defile ? ' puces-defile k3-scroll k3-scroll--x' : ''}${c ? ' ' + c : ''}`}>
      {options.map((o) => (
        <k3-chip
          key={o.valeur || 'tous'}
          variant="filter"
          value={o.valeur}
          selected={valeur === o.valeur || undefined}
          disabled={o.desactive || undefined}
          title={o.titre}
          has-icon={o.image ? true : undefined}
          onClick={() => !o.desactive && changer(valeur === o.valeur ? '' : o.valeur)}
        >
          {o.image && <img slot="icon" src={o.image} alt="" class="puce-image" />}
          {o.texte}
        </k3-chip>
      ))}
    </k3-chip-set>
  );
}

export function PucesPresence({ valeur, changer }: { valeur: string; changer: (v: string) => void }) {
  const ref = useK3<HTMLElement>('k3-change', (e) => {
    const d = e.detail as { value?: string; values?: string[] };
    const v = d?.value ?? d?.values?.[0];
    if (v) changer(v);
  });
  return (
    <k3-chip-set ref={ref} selection="single" label="Statut d’activité">
      {PRESENCES.map(([v, t]) => (
        <k3-chip key={v} variant="filter" value={v} selected={valeur === v || undefined} has-icon>
          <span slot="icon" class={`pastille-presence pastille-${v}`} aria-hidden="true" />
          {t}
        </k3-chip>
      ))}
    </k3-chip-set>
  );
}

/** Groupe de boutons connectés, pour deux à cinq choix exclusifs. */
export function GroupeK3({
  nom, valeur, options, changer,
}: { nom: string; valeur: string; options: [string, string][]; changer: (v: string) => void }) {
  const ref = useK3<HTMLElement>('k3-change', (e) => {
    const v = (e.detail as { values?: string[] })?.values?.[0] ?? '';
    changer(v === '*' ? '' : v);
  });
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
  children, variant = 'tonal', type = 'button', disabled, loading, onClick, icone, href, class: c, size, slot, externe,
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
  slot?: string;
  /** Lien vers un autre site : nouvel onglet, sans référent. */
  externe?: boolean;
}) {
  return (
    <k3-button
      target={externe ? '_blank' : undefined}
      rel={externe ? 'noopener noreferrer' : undefined}
      variant={variant}
      type={type}
      disabled={disabled || undefined}
      loading={loading || undefined}
      onClick={onClick}
      href={href}
      class={c}
      size={size}
      slot={slot}
    >
      {icone && <Ms nom={icone} slot="icon" />}
      {children}
    </k3-button>
  );
}

export function BoutonIconeK3({
  icone, nom, onClick, href, disabled, variant = 'standard', class: c, slot,
}: { icone: string; nom: string; onClick?: (e: Event) => void; href?: string; disabled?: boolean; variant?: string; class?: string; slot?: string }) {
  const aller = href ? () => void (location.hash = href.replace(/^#/, '')) : onClick;
  return (
    <k3-icon-button variant={variant} label={nom} title={nom} disabled={disabled || undefined} class={c} slot={slot} onClick={aller}>
      <Ms nom={icone} />
    </k3-icon-button>
  );
}
