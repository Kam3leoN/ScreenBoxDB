// Briques communes : icônes, boutons, champs, dialogues, messages, états, jauges.
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { type ErreurAppel, nb, octets as _o } from './api';
import { BoutonIconeK3, BoutonK3, ChampK3, GroupeK3, Ms, PucesK3, SelectK3 } from './k3';

/** Icône Material Symbols à la taille voulue (24 par défaut). */
export function Icone({ nom, taille = 24 }: { nom: string; taille?: number }) {
  return (
    <span class="icone" style={{ '--t': `${taille}px` }}>
      <Ms nom={nom} />
    </span>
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
  externe?: boolean;
  onClick?: (e: Event) => void;
};
export function Bouton({ icone, genre = 'tonal', occupe, children, class: c, disabled, type = 'button', href, externe, onClick }: PropsBouton) {
  return (
    <BoutonK3
      icone={icone}
      variant={VARIANT[genre] ?? 'tonal'}
      type={type}
      disabled={disabled}
      loading={occupe}
      href={href}
      externe={externe}
      class={`${c ?? ''} ${genre === 'danger' ? 'k3-danger' : ''}`.trim()}
      onClick={onClick}
    >
      {children != null && <span class="libelle">{children}</span>}
    </BoutonK3>
  );
}
export function BoutonIcone({ icone, nom, danger, class: c, disabled, onClick, href }: { icone: string; nom: string; danger?: boolean; class?: string; disabled?: boolean; onClick?: (e: Event) => void; href?: string }) {
  return <BoutonIconeK3 icone={icone} nom={nom} disabled={disabled} class={`${c ?? ''} ${danger ? 'k3-danger' : ''}`.trim()} onClick={onClick} href={href} />;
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
    let stop = false;
    let clos = false;
    const close = (e: Event) => {
      // k3-select / k3-menu émettent aussi k3-close-end : sans ce filtre, choisir un système fermait tout le dialogue.
      if (e.target !== d || stop || clos) return;
      clos = true;
      fermerRef.current();
    };
    d.addEventListener('k3-close-end', close);
    d.addEventListener('k3-close', close);
    void customElements.whenDefined('k3-dialog').then(() => {
      if (!stop) return d.show?.();
    });
    return () => {
      stop = true;
      d.removeEventListener('k3-close-end', close);
      d.removeEventListener('k3-close', close);
      void d.hide?.();
    };
  }, []);
  return (
    <k3-dialog ref={ref} size={large ? 'large' : 'standard'} close-action={false}>
      <span slot="headline">{titre.replace(/ ([?!:;»])/g, '\u00a0$1')}</span>
      <div class="dialogue">{children}</div>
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
            class="formulaire"
            onSubmit={(e) => {
              e.preventDefault();
              if (!q.mot || saisie === q.mot) q.finir(true);
            }}
          >
            <div class="texte k3-body-medium">{q.texte}</div>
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
        <k3-loading-indicator contained />
        <div>
          <strong class="k3-headline-small">ScreenBox DB</strong>
          <p class="k3-body-medium doux">{texte}</p>
        </div>
      </div>
    </div>
  );
}
export function Attente({ lignes = 6 }: { lignes?: number }) {
  return (
    <div class="attente" role="status" aria-label="Chargement">
      {Array.from({ length: lignes }, (_, i) => (
        <k3-skeleton key={i} animation="wave" block />
      ))}
    </div>
  );
}
export const ALPHAS = ['', '0', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'] as const;
/** Filtre par initiale ; les lettres sans résultat restent visibles mais inactives. */
export function Alphas({
  valeur, changer, lettres, bas,
}: { valeur: string; changer: (v: string) => void; lettres?: Record<string, number>; bas?: boolean }) {
  const n = (a: string) => (lettres ? (lettres[a] ?? 0) : undefined);
  return (
    <PucesK3
      nom={bas ? 'Filtrer par lettre, bas de page' : 'Filtrer par lettre'}
      class={`alphas${bas ? ' alphas-bas' : ''}`}
      defile
      valeur={valeur}
      changer={changer}
      options={ALPHAS.map((a) => {
        const c = n(a);
        return {
          valeur: a,
          texte: a === '' ? 'Tous' : a === '0' ? '#' : a,
          desactive: c === 0 && a !== '' && valeur !== a,
          titre: c == null ? undefined : `${nb(c)} résultat${c > 1 ? 's' : ''}`,
        };
      })}
    />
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
      <span class="vide-icone">
        <Ms nom={icone} taille="grande" />
      </span>
      <h2 class="k3-title-large">{titre}</h2>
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

/** Consommation face au plafond : barre M3 ondulée, ton d'alerte au-delà de 75 %. */
export function Jauge({ nom, valeur, plafond, limite, ecrire = _o }: { nom: string; valeur: number; plafond: number; limite: number; ecrire?: (n: number) => string }) {
  const part = Math.min(1, valeur / plafond);
  const etat = part >= 1 ? 'pleine' : part >= 0.75 ? 'haute' : '';
  return (
    <k3-progress
      class={`jauge ${etat}`}
      shape="wavy"
      value={part}
      label={nom}
      show-percent
      supporting-text={`${ecrire(valeur)} sur ${ecrire(plafond)} · gratuit jusqu’à ${ecrire(limite)}`}
      aria-valuetext={`${ecrire(valeur)} sur ${ecrire(plafond)}`}
    />
  );
}
