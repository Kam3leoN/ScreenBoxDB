// Compte fusionné : profil, sécurité, amis, listes, membres, liste noire.
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { api, compte, envoyerAvatar, poserCsrf, useApi } from './api';
import { annoncer, Attente, Panne, signaler } from './composants';
import { BoutonK3, ChampK3, Ms, Onglets, PucesPresence, SelectK3, statutAvatar } from './k3';

const ROLES: [string, string][] = [['admin', 'Administrateur'], ['premium', 'Premium'], ['membre', 'Membre']];

const ONGLETS_MEMBRE = [
  ['profil', 'Profil', 'person'],
  ['securite', 'Sécurité', 'lock'],
  ['amis', 'Amis', 'group'],
  ['favoris', 'Favoris', 'favorite'],
  ['souhaits', 'Souhaits', 'bookmark'],
] as const;
const ONGLETS_ADMIN = [
  ...ONGLETS_MEMBRE,
  ['membres', 'Membres', 'manage_accounts'],
  ['noire', 'Liste noire', 'block'],
] as const;

export function Compte({ onglet }: { onglet?: string }) {
  const admin = compte.role === 'admin';
  const onglets = admin ? ONGLETS_ADMIN : ONGLETS_MEMBRE;
  const ids = onglets.map((o) => o[0]);
  const actuel = ids.includes(onglet as typeof ids[number]) ? onglet! : 'profil';
  const index = Math.max(0, ids.indexOf(actuel as typeof ids[number]));
  const aller = (i: number) => {
    const id = ids[i] ?? 'profil';
    location.hash = id === 'profil' ? '#/compte' : `#/compte/${id}`;
  };
  return (
    <>
      <Onglets
        labels={onglets.map((o) => o[1]).join(',')}
        icons={onglets.map((o) => o[2]).join(',')}
        index={index}
        changer={aller}
      />
      {actuel === 'profil' && <Profil />}
      {actuel === 'securite' && <Securite />}
      {actuel === 'amis' && <Amities />}
      {actuel === 'favoris' && <ListeJeux genre="favori" titre="Favoris" />}
      {actuel === 'souhaits' && <ListeJeux genre="souhait" titre="Liste de souhaits" />}
      {actuel === 'membres' && admin && <Membres />}
      {actuel === 'noire' && admin && <ListeNoire />}
    </>
  );
}

function Profil() {
  const { donnees, erreur, recharger } = useApi('compte');
  const [nom, poserNom] = useState('');
  const [email, poserEmail] = useState('');
  const [bio, poserBio] = useState('');
  const [presence, poserPresence] = useState('online');
  const [occupe, attendre] = useState(false);
  const [survol, poserSurvol] = useState(false);
  const [vu, poserVu] = useState(() => Date.now());
  const fichier = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!donnees) return;
    poserNom(donnees.nom ?? '');
    poserEmail(donnees.email ?? '');
    poserBio(donnees.bio ?? '');
    poserPresence(donnees.presence ?? 'online');
  }, [donnees]);
  if (erreur) return <Panne erreur={erreur} recharger={recharger} />;
  if (!donnees) return <Attente />;
  const envoyer = async (f: File | Blob) => {
    attendre(true);
    try {
      await envoyerAvatar(f);
      poserVu(Date.now());
      recharger();
      annoncer('Avatar mis à jour.');
    } catch (x) {
      signaler(x);
    }
    attendre(false);
  };
  const prendre = (liste: FileList | null) => {
    const f = liste?.[0];
    if (f) void envoyer(f);
  };
  return (
    <div class="k3-layout-grid compte-grille">
      <k3-card variant="filled" class="k3-col-span-4 compte-hero">
        <div
          class={`avatar-depot ${survol ? 'survol' : ''}`}
          onDragOver={(e) => { e.preventDefault(); poserSurvol(true); }}
          onDragLeave={() => poserSurvol(false)}
          onDrop={(e) => { e.preventDefault(); poserSurvol(false); prendre(e.dataTransfer?.files ?? null); }}
          onPaste={(e) => prendre(e.clipboardData?.files ?? null)}
        >
          <k3-avatar
            size="lg"
            name={donnees.nom || donnees.identifiant}
            src={donnees.avatar ? `${donnees.avatar}?t=${vu || donnees.avatar}` : ''}
            status={statutAvatar(presence)}
          />
          <p>Glissez une image, collez-la, ou choisissez un fichier. PNG, JPEG ou WebP, 1 Mo.</p>
          <input ref={fichier} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => prendre(e.currentTarget.files)} />
          <BoutonK3 icone="upload" onClick={() => fichier.current?.click()} disabled={occupe}>Changer l’avatar</BoutonK3>
        </div>
        <p class="doux">{donnees.identifiant} · {ROLES.find((r) => r[0] === donnees.role)?.[1] ?? donnees.role}{donnees.proprietaire ? ' · propriétaire' : ''}</p>
      </k3-card>
      <form
        class="k3-col-span-8 compte-form"
        onSubmit={async (e) => {
          e.preventDefault();
          attendre(true);
          try {
            await api('PUT', 'compte', { nom, bio, presence, ...(email ? { email } : {}) });
            recharger();
            annoncer('Profil enregistré.');
          } catch (x) {
            signaler(x);
          }
          attendre(false);
        }}
      >
        <k3-card variant="filled">
          <span slot="headline">Profil</span>
          <ChampK3 label="Nom" valeur={nom} changer={poserNom} autocomplete="name" />
          <ChampK3 label="E-mail" valeur={email} changer={poserEmail} type="email" autocomplete="email" />
          <ChampK3 label="Bio" valeur={bio} changer={poserBio} multiline rows={3} aide="280 caractères au plus." />
          <p class="presence-label">Statut</p>
          <PucesPresence valeur={presence} changer={poserPresence} />
          <div slot="actions">
            <BoutonK3 type="submit" variant="filled" icone="save" loading={occupe}>Enregistrer</BoutonK3>
          </div>
        </k3-card>
      </form>
    </div>
  );
}

function Securite() {
  const [actuel, poserActuel] = useState('');
  const [nouveau, poserNouveau] = useState('');
  const [confirm, poserConfirm] = useState('');
  const [occupe, attendre] = useState(false);
  return (
    <form
      class="compte-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (nouveau !== confirm) return signaler(new Error('Les deux mots de passe ne correspondent pas.'));
        attendre(true);
        try {
          const r = await api('POST', 'compte/motdepasse', { actuel, nouveau });
          poserCsrf(r.csrf);
          poserActuel('');
          poserNouveau('');
          poserConfirm('');
          annoncer('Mot de passe modifié. Les autres sessions sont fermées.');
        } catch (x) {
          signaler(x);
        }
        attendre(false);
      }}
    >
      <k3-card variant="filled">
        <span slot="headline">Mot de passe</span>
        <ChampK3 label="Mot de passe actuel" valeur={actuel} changer={poserActuel} type="password" autocomplete="current-password" required />
        <ChampK3 label="Nouveau mot de passe" valeur={nouveau} changer={poserNouveau} type="password" autocomplete="new-password" required minLength={10} aide="10 caractères au moins." />
        <ChampK3 label="Confirmation" valeur={confirm} changer={poserConfirm} type="password" autocomplete="new-password" required />
        <div slot="actions">
          <BoutonK3 type="submit" variant="filled" icone="lock" loading={occupe}>Enregistrer le mot de passe</BoutonK3>
        </div>
      </k3-card>
    </form>
  );
}

function Amities() {
  const { donnees, erreur, recharger } = useApi('amis');
  const [q, poserQ] = useState('');
  const [trouves, poserTrouves] = useState<any[]>([]);
  if (erreur) return <Panne erreur={erreur} recharger={recharger} />;
  if (!donnees) return <Attente />;
  const chercher = async (v: string) => {
    poserQ(v);
    if (v.trim().length < 2) return poserTrouves([]);
    try {
      poserTrouves((await api('GET', `amis/cherche?q=${encodeURIComponent(v.trim())}`)).membres ?? []);
    } catch (x) {
      signaler(x);
    }
  };
  const agir = (p: Promise<unknown>) => p.then(() => { recharger(); poserTrouves([]); poserQ(''); }, signaler);
  const ligne = (m: any, actions: ComponentChildren) => (
    <li key={m.id} class="membre-ligne">
      <k3-avatar size="sm" name={m.nom || m.identifiant} src={m.avatar ?? ''} status={statutAvatar(m.presence ?? 'offline')} />
      <span class="deux"><strong>{m.nom || m.identifiant}</strong><small>{m.identifiant}</small></span>
      <span class="rangee">{actions}</span>
    </li>
  );
  return (
    <div class="compte-stack">
      <k3-card variant="filled">
        <span slot="headline">Amis</span>
        <ChampK3 label="Chercher un membre" valeur={q} changer={chercher} aide="Identifiant ou nom, deux caractères au moins." />
        {trouves.length > 0 && (
          <ul class="liste">
            {trouves.map((m) => ligne(m, <BoutonK3 icone="add" onClick={() => agir(api('POST', 'amis', { identifiant: m.identifiant }))}>Ajouter</BoutonK3>))}
          </ul>
        )}
      </k3-card>
      {donnees.recues.length > 0 && (
        <k3-card variant="filled">
          <span slot="headline">Demandes reçues</span>
          <ul class="liste">
            {donnees.recues.map((m: any) => ligne(m, (
              <>
                <BoutonK3 variant="filled" icone="check" onClick={() => agir(api('POST', `amis/${m.id}/accepter`))}>Accepter</BoutonK3>
                <BoutonK3 icone="close" onClick={() => agir(api('POST', `amis/${m.id}/refuser`))}>Refuser</BoutonK3>
              </>
            )))}
          </ul>
        </k3-card>
      )}
      {donnees.envoyees.length > 0 && (
        <k3-card variant="filled">
          <span slot="headline">Demandes envoyées</span>
          <ul class="liste">
            {donnees.envoyees.map((m: any) => ligne(m, <BoutonK3 icone="close" onClick={() => agir(api('DELETE', `amis/${m.id}`))}>Annuler</BoutonK3>))}
          </ul>
        </k3-card>
      )}
      <k3-card variant="filled">
        <span slot="headline">Liste d’amis</span>
        {!donnees.amis.length ? <p class="doux">Aucun ami pour le moment.</p> : (
          <ul class="liste">
            {donnees.amis.map((m: any) => ligne(m, <BoutonK3 icone="delete" onClick={() => agir(api('DELETE', `amis/${m.id}`))}>Retirer</BoutonK3>))}
          </ul>
        )}
      </k3-card>
    </div>
  );
}

function ListeJeux({ genre, titre }: { genre: 'favori' | 'souhait'; titre: string }) {
  const { donnees, erreur, recharger } = useApi('compte/listes');
  const [q, poserQ] = useState('');
  const [trouves, poserTrouves] = useState<any[]>([]);
  if (erreur) return <Panne erreur={erreur} recharger={recharger} />;
  if (!donnees) return <Attente />;
  const liste = genre === 'favori' ? donnees.favoris : donnees.souhaits;
  const chercher = async (v: string) => {
    poserQ(v);
    if (v.trim().length < 2) return poserTrouves([]);
    try {
      poserTrouves((await api('GET', `compte/jeux?q=${encodeURIComponent(v.trim())}`)).jeux ?? []);
    } catch (x) {
      signaler(x);
    }
  };
  return (
    <div class="compte-stack">
      <k3-card variant="filled">
        <span slot="headline">{titre}</span>
        <ChampK3 label="Chercher un jeu" valeur={q} changer={chercher} aide="Titre, deux caractères au moins." />
        {trouves.length > 0 && (
          <ul class="liste">
            {trouves.map((j) => (
              <li key={j.id} class="membre-ligne">
                <span class="deux"><strong>{j.titre}</strong><small>{j.systeme_id}{j.annee ? ` · ${j.annee}` : ''}</small></span>
                <BoutonK3 icone="add" onClick={() => api('POST', 'compte/listes', { jeu: j.id, genre }).then(() => { recharger(); poserTrouves([]); poserQ(''); }, signaler)}>
                  Ajouter
                </BoutonK3>
              </li>
            ))}
          </ul>
        )}
        {!liste.length ? <p class="doux">Aucun jeu dans cette liste.</p> : (
          <ul class="liste">
            {liste.map((j: any) => (
              <li key={j.id} class="membre-ligne">
                <span class="deux"><strong>{j.titre}</strong><small>{j.systeme_id}{j.annee ? ` · ${j.annee}` : ''}</small></span>
                <BoutonK3 icone="delete" onClick={() => api('DELETE', `compte/listes/${j.id}/${genre}`).then(recharger, signaler)}>Retirer</BoutonK3>
              </li>
            ))}
          </ul>
        )}
      </k3-card>
    </div>
  );
}

function Membres() {
  const { donnees, erreur, recharger } = useApi('membres');
  if (erreur) return <Panne erreur={erreur} recharger={recharger} />;
  if (!donnees) return <Attente />;
  return (
    <k3-card variant="filled">
      <span slot="headline">Comptes</span>
      <p class="doux">Chacun crée son compte depuis l’écran de connexion. Désactiver un compte l’inscrit aussi sur la liste noire.</p>
      <ul class="liste membres">
        {donnees.membres.map((m: any) => (
          <li key={m.id} class="membre-ligne">
            <k3-avatar size="sm" name={m.nom || m.identifiant} src={m.avatar ?? ''} status={statutAvatar(m.presence ?? 'offline')} />
            <span class="deux">
              <strong>{m.nom || m.identifiant}</strong>
              <small>{m.identifiant}{m.email ? ` · ${m.email}` : ''} · {ROLES.find((r) => r[0] === m.role)?.[1]}{m.proprietaire ? ' · propriétaire' : ''}{m.actif ? '' : ' · désactivé'}</small>
            </span>
            {!m.proprietaire && (
              <span class="rangee">
                <SelectK3 label="Rôle" valeur={m.role} changer={(role) => api('PUT', `membres/${m.id}`, { role }).then(recharger, signaler)} options={ROLES} />
                <BoutonK3 onClick={() => api('PUT', `membres/${m.id}`, { actif: !m.actif }).then(recharger, signaler)}>
                  {m.actif ? 'Désactiver' : 'Réactiver'}
                </BoutonK3>
                {m.actif && (
                  <BoutonK3 variant="outlined" icone="block" onClick={() => api('POST', 'liste-noire', { membre: m.id, motif: 'Bloqué par l’administrateur' }).then(recharger, signaler)}>
                    Bloquer
                  </BoutonK3>
                )}
              </span>
            )}
          </li>
        ))}
      </ul>
    </k3-card>
  );
}

function ListeNoire() {
  const { donnees, erreur, recharger } = useApi('liste-noire');
  const [email, poserEmail] = useState('');
  const [identifiant, poserId] = useState('');
  const [motif, poserMotif] = useState('');
  if (erreur) return <Panne erreur={erreur} recharger={recharger} />;
  if (!donnees) return <Attente />;
  return (
    <div class="compte-stack">
      <form
        class="compte-form"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await api('POST', 'liste-noire', { email: email || undefined, identifiant: identifiant || undefined, motif: motif || 'Blocage manuel' });
            poserEmail('');
            poserId('');
            poserMotif('');
            recharger();
            annoncer('Entrée ajoutée à la liste noire.');
          } catch (x) {
            signaler(x);
          }
        }}
      >
        <k3-card variant="filled">
          <span slot="headline">Ajouter un blocage</span>
          <p class="doux">Un e-mail, un pseudo, ou les deux. L’adresse IP n’est jamais affichée : elle est enregistrée sous forme d’empreinte, avec les combinaisons e-mail + pseudo + IP.</p>
          <ChampK3 label="E-mail" valeur={email} changer={poserEmail} type="email" />
          <ChampK3 label="Pseudo" valeur={identifiant} changer={poserId} />
          <ChampK3 label="Motif" valeur={motif} changer={poserMotif} />
          <div slot="actions">
            <BoutonK3 type="submit" variant="filled" icone="block">Bloquer</BoutonK3>
          </div>
        </k3-card>
      </form>
      <k3-card variant="filled">
        <span slot="headline">Entrées</span>
        {!donnees.entrees.length ? <p class="doux">Aucune entrée.</p> : (
          <ul class="liste">
            {donnees.entrees.map((e: any) => (
              <li key={e.id} class="membre-ligne">
                <Ms nom="block" />
                <span class="deux">
                  <strong>{e.ident_norm || e.email_norm || 'Empreinte IP'}</strong>
                  <small>{[e.email_norm, e.motif, e.ip ? 'IP' : '', e.combo ? 'combo' : ''].filter(Boolean).join(' · ')}</small>
                </span>
                <BoutonK3 icone="delete" onClick={() => api('DELETE', `liste-noire/${e.id}`).then(recharger, signaler)}>Retirer</BoutonK3>
              </li>
            ))}
          </ul>
        )}
      </k3-card>
    </div>
  );
}

export function MembresRedirect() {
  useEffect(() => { location.replace('#/compte/membres'); }, []);
  return <Attente />;
}
