// Pose ou met à jour les systèmes de ScreenBox. Relancer ne change rien.
import { randomUUID } from 'node:crypto';
import { ouvrirPg } from '../serveur/bd.js';
import { Ecriture } from '../serveur/ecriture.js';
import { env } from './env.js';
import { lireSystemes } from './systemes-screenbox.js';

const bd = ouvrirPg(env.DATABASE_URL!);
try {
  const e = new Ecriture(bd, null as never, null as never);
  const lot = randomUUID();
  let n = 0;
  const { systemes } = lireSystemes();
  await bd.transaction(async (tx) => {
    for (const s of systemes) if ((await e.enregistrerSysteme(s, false, 'admin', lot, tx)).change) n++;
  });
  console.log(`${systemes.length} systèmes lus, ${n} écrits.`);
} finally {
  await bd.fermer();
}
