// Applique les migrations SQL manquantes, chacune dans sa transaction.
import { readdirSync, readFileSync } from 'node:fs';
import { ouvrirPg } from '../serveur/bd.js';
import { env } from './env.js';
import { RETOUCHEES, sansCommentaires, sha256 as empreinte } from './migrations-retouchees.js';

const dossier = new URL('../migrations/', import.meta.url);
// Les migrations passent par la connexion directe : le verrou de session n'existe pas en mode poolé.
const bd = ouvrirPg(env.DATABASE_URL!.replace('-pooler.', '.'));
try {
  await bd.q(`create table if not exists migrations (nom text primary key, sha256 text not null, date timestamptz not null default now())`);
  for (const nom of readdirSync(dossier).filter((f) => /^\d{3}_.+\.sql$/.test(f)).sort()) {
    const sql = readFileSync(new URL(nom, dossier), 'utf8').replace(/\r\n/g, '\n');
    const sha256 = empreinte(sql);
    await bd.transaction(async (tx) => {
      await tx.q('lock table migrations in exclusive mode');
      const [faite] = await tx.q('select sha256 from migrations where nom = $1', [nom]);
      if (faite) {
        if (faite.sha256 !== sha256) {
          // Seuls des commentaires ont changé : l'ancienne empreinte est connue et le SQL est le même.
          const r = RETOUCHEES[nom];
          if (!r || r.avant !== faite.sha256 || r.sql !== empreinte(sansCommentaires(sql)))
            throw new Error(`${nom} a changé après son application : écrivez une nouvelle migration.`);
          await tx.q('update migrations set sha256 = $2 where nom = $1', [nom, sha256]);
          console.log(`déjà là, commentaires mis à jour : ${nom}`);
          return;
        }
        console.log(`déjà là : ${nom}`);
        return;
      }
      await tx.q(sql);
      await tx.q('insert into migrations (nom, sha256) values ($1, $2)', [nom, sha256]);
      console.log(`appliquée : ${nom}`);
    });
  }
} finally {
  await bd.fermer();
}
