// Briques communes : icônes, champs, dialogues, messages, jauges.
import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { type ErreurAppel, octets as _o } from './api';
import { BoutonK3, ChampK3, GroupeK3, Ms, SelectK3 } from './k3';

const FICHIERS = import.meta.glob('./icones/*.svg', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
export function Icone({ nom, taille = 24 }: { nom: string; taille?: number }) {
  const svg = FICHIERS[`./icones/${nom}.svg`] ?? '';
  return (
    <span class="icone" aria-hidden="true" style={{ '--t': `${taille}px` }} dangerouslySetInnerHTML={{ __html: svg }} />
  );
}

const VARIANT: Record<string, string> = { plein: 'filled', tonal: 'tonal', contour: 'outlined', texte: 'text', danger: 'filled' };

type PropsBouton = {
  icone?: string;
  genre?: 'plein' | 'tonal' | 'contour' | 'texte' | 'danger';
  occupe?: boolean;
  children?: ComponentChildren;
  class?: string;
  disabled?: boolean;
  type?: 'button' | 'submit';
  href?: string;
  onClick?: (e: Event) => void;
};
export function Bouton({ icone, genre = 'tonal', occupe, children, class: c, disabled, type = 'button', href, onClick }: PropsBouton) {
  return (
    <BoutonK3
      icone={icone}
      variant={VARIANT[genre] ?? 'tonal'}
      type={type}
      disabled={disabled}
      loading={occupe}
      href={href}
      class={`${c ?? ''} ${genre === 'danger' ? 'k3-danger' : ''}`.trim()}
      onClick={onClick}
    >
      {children}
    </BoutonK3>
  );
}
export function BoutonIcone({ icone, nom, danger, class: c, disabled, onClick }: { icone: string; nom: string; danger?: boolean; class?: string; disabled?: boolean; onClick?: (e: Event) => void }) {
  return (
    <k3-icon-button variant="standard" label={nom} disabled={disabled || undefined} class={`${c ?? ''} ${danger ? 'k3-danger' : ''}`.trim()} onClick={onClick}>
      <Ms nom={icone} />
    </k3-icon-button>
  );
}

type PropsChamp = { nom: string; valeur: string; changer: (v: string) => void; aide?: string; erreur?: string; class?: string };
export function Champ({
  nom, valeur, changer, aide, erreur, class: c, type, required, disabled, autocomplete, pattern, inputMode, maxLength,
  placeholder,
}: PropsChamp & { type?: string; required?: boolean; disabled?: boolean; autocomplete?: string; pattern?: string; inputMode?: string; maxLength?: number; spellcheck?: boolean; autocapitalize?: string; placeholder?: string }) {
  return (
    <ChampK3
      label={nom}
      valeur={valeur}
      changer={changer}
      aide={aide}
      erreur={erreur}
      class={c}
      type={type}
      required={required}
      disabled={disabled}
      autocomplete={autocomplete}
      pattern={pattern}
      inputMode={inputMode}
      maxLength={maxLength}
      placeholder={placeholder}
    />
  );
}
export function Zone({ nom, valeur, changer, lignes = 5 }: PropsChamp & { lignes?: number }) {
  return <ChampK3 label={nom} valeur={valeur} changer={changer} multiline rows={lignes} />;
}
export function Choix({ nom, valeur, changer, options, disabled }: PropsChamp & { options: [string, string][]; disabled?: boolean }) {
  return <SelectK3 label={nom} valeur={valeur} changer={changer} options={options} disabled={disabled} />;
}
export function Coche({ nom, coche, partiel, changer }: { nom: string; coche: boolean; partiel?: boolean; changer: (v: boolean) => void }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current as (HTMLElement & { checked?: boolean; indeterminate?: boolean }) | null;
    if (!el) return;
    el.checked = coche;
    el.indeterminate = !!partiel;
    const lire = (e: Event) => changer(Boolean((e as CustomEvent<{ checked?: boolean }>).detail?.checked ?? (e as CustomEvent).detail));
    el.addEventListener('k3-change', lire);
    return () => el.removeEventListener('k3-change', lire);
  }, [coche, partiel, changer]);
  return <k3-checkbox ref={ref} checked={coche || undefined} indeterminate={partiel || undefined} aria-label={nom} />;
}

export function Dialogue({ titre, fermer, children, large }: { titre: string; fermer: () => void; children: ComponentChildren; large?: boolean }) {
  const ref = useRef<HTMLElement>(null);
  const fermerRef = useRef(fermer);
  fermerRef.current = fermer;
  useEffect(() => {
    const d = ref.current as (HTMLElement & { show?: () => Promise<boolean>; hide?: () => Promise<boolean> }) | null;
    if (!d) return;
    void d.show?.();
    const close = () => fermerRef.current();
    d.addEventListener('k3-close-end', close);
    return () => {
      d.removeEventListener('k3-close-end', close);
      void d.hide?.();
    };
  }, []);
  return (
    <k3-dialog ref={ref} headline={titre.replace(/ ([?!:;»])/g, '\u00a0$1')} size={large ? 'large' : 'standard'} close-action={false}>
      {children}
    </k3-dialog>
  );
}

// ---------------------------------------------------------------- confirmation et messages

interface Question {
  titre: string;
  texte: ComponentChildren;
  action: string;
  danger?: boolean;
  /** Mot à recopier avant de pouvoir continuer. */
  mot?: string;
}
let demander: (q: Question) => Promise<boolean> = async () => false;
let dire: (m: Message) => void = () => undefined;
interface Message {
  texte: string;
  action?: { nom: string; faire: () => void };
  erreur?: boolean;
}
export const confirmer = (q: Question) => demander(q);
/** Dialogue de suppression : « Êtes-vous sûr de vouloir supprimer … ? » */
export const confirmerSuppression = (quoi: string, texte: string, extra: Partial<Question> = {}) =>
  confirmer({
    titre: `Êtes-vous sûr de vouloir supprimer ${quoi} ?`,
    texte,
    action: extra.action ?? 'Supprimer',
    danger: true,
    ...extra,
  });
export const annoncer = (texte: string, action?: Message['action']) => dire({ texte, action });
export const signaler = (e: unknown) => dire({ texte: (e as Error)?.message || 'Une erreur est survenue.', erreur: true });

export function Hotes() {
  const [q, poserQ] = useState<(Question & { finir: (v: boolean) => void }) | null>(null);
  const [m, poserM] = useState<Message | null>(null);
  const [saisie, saisir] = useState('');
  useEffect(() => {
    demander = (question) =>
      new Promise((ok) => {
        saisir('');
        poserQ({
          ...question,
          finir: (v) => {
            poserQ(null);
            ok(v);
          },
        });
      });
    dire = poserM;
  }, []);
  useEffect(() => {
    if (!m) return;
    const k3 = (globalThis as unknown as { K3UI?: { snackbar?: { show: (o: Record<string, unknown>) => Promise<boolean> } } }).K3UI;
    void k3?.snackbar?.show({
      message: m.texte,
      variant: m.erreur ? 'error' : 'inverse',
      duration: m.action ? 9000 : m.erreur ? 7000 : 4000,
      dismissible: true,
      action: m.action?.nom,
      onAction: m.action?.faire,
      icon: m.erreur ? 'error' : 'check_circle',
    }).finally(() => poserM(null));
  }, [m]);
  return (
    <>
      {q && (
        <Dialogue titre={q.titre} fermer={() => q.finir(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!q.mot || saisie === q.mot) q.finir(true);
            }}
          >
            <div class="texte">{q.texte}</div>
            {q.mot && (
              <Champ nom={`Écrivez ${q.mot}`} valeur={saisie} changer={saisir} autocomplete="off" />
            )}
            <div class="actions">
              <Bouton genre="texte" onClick={() => q.finir(false)}>
                Annuler
              </Bouton>
              <Bouton type="submit" genre={q.danger ? 'danger' : 'plein'} disabled={!!q.mot && saisie !== q.mot}>
                {q.action}
              </Bouton>
            </div>
          </form>
        </Dialogue>
      )}
    </>
  );
}

// ---------------------------------------------------------------- états

export function Chargement({ texte = 'Chargement' }: { texte?: string }) {
  return (
    <div class="ouverture">
      <div class="charge" role="status" aria-live="polite">
        <span class="charge-forme" aria-hidden="true" />
        <div>
          <strong>ScreenBox DB</strong>
          <p>{texte}</p>
        </div>
      </div>
    </div>
  );
}
export function Attente({ lignes = 6 }: { lignes?: number }) {
  return (
    <div class="attente" role="status" aria-label="Chargement">
      {Array.from({ length: lignes }, (_, i) => (
        <span key={i} />
      ))}
    </div>
  );
}
export const ALPHAS = ['', '0', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'] as const;
export function Alphas({
  valeur, changer, lettres, bas,
}: { valeur: string; changer: (v: string) => void; lettres?: Record<string, number>; bas?: boolean }) {
  const n = (a: string) => (lettres ? (lettres[a] ?? 0) : undefined);
  return (
    <div class={`alphas ${bas ? 'alphas-bas' : ''}`} role="toolbar" aria-label={bas ? 'Filtrer par lettre, bas de page' : 'Filtrer par lettre'}>
      {ALPHAS.map((a) => {
        const c = n(a);
        const vide = c === 0 && a !== '';
        return (
          <button
            key={a || 'tous'}
            type="button"
            aria-pressed={valeur === a}
            disabled={vide}
            title={c == null ? undefined : `${c} résultat${c > 1 ? 's' : ''}`}
            onClick={() => changer(a)}
          >
            <span>{a === '' ? 'Tous' : a === '0' ? '#' : a}</span>
            {c != null && <small>{c}</small>}
          </button>
        );
      })}
    </div>
  );
}
export function GroupeConnecte({
  nom, valeur, options, changer,
}: { nom: string; valeur: string; options: [string, string][]; changer: (v: string) => void }) {
  return <GroupeK3 nom={nom} valeur={valeur} options={options} changer={changer} />;
}
export function lettreDe(nom: string) {
  const n = nom.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return /^[a-z]/.test(n) ? n[0]!.toUpperCase() : '0';
}
export function comptesLettres(noms: string[]) {
  const lettres: Record<string, number> = { '': noms.length };
  for (const nom of noms) {
    const l = lettreDe(nom);
    lettres[l] = (lettres[l] ?? 0) + 1;
  }
  return lettres;
}
export function Vide({ icone, titre, children }: { icone: string; titre: string; children?: ComponentChildren }) {
  return (
    <div class="vide">
      <span class="pastille">
        <Icone nom={icone} taille={32} />
      </span>
      <h2>{titre}</h2>
      {children}
    </div>
  );
}
export function Panne({ erreur, recharger }: { erreur: ErreurAppel; recharger: () => void }) {
  return (
    <Vide icone={erreur.statut === 0 ? 'cloud_off' : 'warning'} titre={erreur.statut === 0 ? 'Hors ligne' : 'Chargement impossible'}>
      <p>{erreur.message}</p>
      <Bouton genre="plein" onClick={recharger}>
        Réessayer
      </Bouton>
    </Vide>
  );
}

export function Jauge({ nom, valeur, plafond, limite, ecrire = _o }: { nom: string; valeur: number; plafond: number; limite: number; ecrire?: (n: number) => string }) {
  const part = Math.min(1, valeur / plafond);
  const etat = part >= 1 ? 'pleine' : part >= 0.75 ? 'haute' : '';
  return (
    <div class={`jauge ${etat}`}>
      <div class="jauge-tete">
        <span>{nom}</span>
        <strong>{(part * 100).toLocaleString('fr-FR', { maximumFractionDigits: part < 0.1 ? 1 : 0 })} %</strong>
      </div>
      <div
        class="jauge-piste"
        role="meter"
        aria-label={nom}
        aria-valuemin={0}
        aria-valuemax={plafond}
        aria-valuenow={Math.min(valeur, plafond)}
        aria-valuetext={`${ecrire(valeur)} sur ${ecrire(plafond)}`}
      >
        <span class="onde" style={{ width: `max(10px, ${part * 100}%)` }} />
        <span class="reste" />
      </div>
      <small>
        {ecrire(valeur)} sur {ecrire(plafond)} · gratuit jusqu’à {ecrire(limite)}
      </small>
    </div>
  );
}
