// Briques communes : icônes, champs, dialogues, messages, jauges.
import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { type ErreurAppel, octets as _o } from './api';

const FICHIERS = import.meta.glob('./icones/*.svg', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
export function Icone({ nom, taille = 24 }: { nom: string; taille?: number }) {
  const svg = FICHIERS[`./icones/${nom}.svg`] ?? '';
  return (
    <span class="icone" aria-hidden="true" style={{ '--t': `${taille}px` }} dangerouslySetInnerHTML={{ __html: svg }} />
  );
}

type PropsBouton = Omit<JSX.IntrinsicElements['button'], 'icon'> & {
  icone?: string;
  genre?: 'plein' | 'tonal' | 'contour' | 'texte' | 'danger';
  occupe?: boolean;
  children?: ComponentChildren;
};
export function Bouton({ icone, genre = 'tonal', occupe, children, class: c, disabled, ...p }: PropsBouton) {
  return (
    <button type="button" {...p} class={`bouton ${genre} ${c ?? ''}`} disabled={disabled || occupe} aria-busy={occupe}>
      {occupe ? <span class="rond" aria-hidden="true" /> : icone && <Icone nom={icone} taille={20} />}
      {children}
    </button>
  );
}
export function BoutonIcone({ icone, nom, danger, class: c, ...p }: { icone: string; nom: string; danger?: boolean; class?: string } & Omit<JSX.IntrinsicElements['button'], 'class'>) {
  return (
    <button type="button" {...p} class={`bouton-icone ${danger ? 'danger' : ''} ${c ?? ''}`} aria-label={nom} title={nom}>
      <Icone nom={icone} />
    </button>
  );
}

type PropsChamp = { nom: string; valeur: string; changer: (v: string) => void; aide?: string; erreur?: string; class?: string };
export function Champ({ nom, valeur, changer, aide, erreur, class: c, ...p }: PropsChamp & Omit<JSX.IntrinsicElements['input'], 'class' | 'value'>) {
  const id = useId();
  return (
    <div class={`champ ${erreur ? 'fautif' : ''} ${c ?? ''}`}>
      <label for={id}>{nom}</label>
      <input
        {...(p as object)}
        id={id}
        value={valeur}
        aria-invalid={!!erreur}
        aria-describedby={aide || erreur ? id + 'a' : undefined}
        onInput={(e) => changer(e.currentTarget.value)}
      />
      {(erreur || aide) && <small id={id + 'a'}>{erreur || aide}</small>}
    </div>
  );
}
export function Zone({ nom, valeur, changer, lignes = 5 }: PropsChamp & { lignes?: number }) {
  const id = useId();
  return (
    <div class="champ zone">
      <label for={id}>{nom}</label>
      <textarea id={id} rows={lignes} value={valeur} onInput={(e) => changer(e.currentTarget.value)} />
    </div>
  );
}
export function Choix({ nom, valeur, changer, options, class: c }: PropsChamp & { options: [string, string][] }) {
  const id = useId();
  return (
    <div class={`champ choix ${c ?? ''}`}>
      <label for={id}>{nom}</label>
      <select id={id} value={valeur} onChange={(e) => changer(e.currentTarget.value)}>
        {options.map(([v, t]) => (
          <option key={v} value={v}>
            {t}
          </option>
        ))}
      </select>
      <Icone nom="keyboard_arrow_down" taille={20} />
    </div>
  );
}
export function Coche({ nom, coche, partiel, changer }: { nom: string; coche: boolean; partiel?: boolean; changer: (v: boolean) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = !!partiel;
  });
  return (
    <label class="coche">
      <input ref={ref} type="checkbox" checked={coche} aria-label={nom} onChange={(e) => changer(e.currentTarget.checked)} />
      <span aria-hidden="true">
        <Icone nom="check" taille={18} />
      </span>
    </label>
  );
}

export function Dialogue({ titre, fermer, children, large }: { titre: string; fermer: () => void; children: ComponentChildren; large?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      class={large ? 'large' : ''}
      aria-labelledby={id}
      onCancel={(e) => (e.preventDefault(), fermer())}
      onClick={(e) => e.target === ref.current && fermer()}
    >
      <div class="dialogue">
        <h2 id={id}>{titre.replace(/ ([?!:;»])/g, '\u00a0$1')}</h2>
        {children}
      </div>
    </dialog>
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
    const t = setTimeout(() => poserM(null), m.action ? 9000 : m.erreur ? 7000 : 4000);
    return () => clearTimeout(t);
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
              <Champ nom={`Écrivez ${q.mot}`} valeur={saisie} changer={saisir} autocomplete="off" autocapitalize="characters" spellcheck={false} />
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
      <div class="messages" role="status" aria-live="polite">
        {m && (
          <div class={`message ${m.erreur ? 'erreur' : ''}`}>
            <span>{m.texte}</span>
            {m.action && (
              <button
                type="button"
                onClick={() => {
                  m.action!.faire();
                  poserM(null);
                }}
              >
                {m.action.nom}
              </button>
            )}
            <BoutonIcone icone="close" nom="Fermer le message" onClick={() => poserM(null)} />
          </div>
        )}
      </div>
    </>
  );
}

// ---------------------------------------------------------------- états

export function Attente({ lignes = 6 }: { lignes?: number }) {
  return (
    <div class="attente" role="status" aria-label="Chargement">
      {Array.from({ length: lignes }, (_, i) => (
        <span key={i} />
      ))}
    </div>
  );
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
