// Garde-fou : compte ce qui sort, et arrête tout bien avant les limites gratuites.
import type { Bd } from './bd.js';
import type { Plafonds } from './config.js';
import { ErreurApi, limite } from './erreurs.js';

const FRAICHEUR = 60_000;
const mois = (t: number) => new Date(t).toISOString().slice(0, 7);
/** Plus petite taille du calcul Neon ; sert à estimer les CU-h. */
const CU = 0.25;

export interface Usage {
  mois: string;
  demandes: number;
  octets: number;
  calcul: number;
  refus: number;
}

interface Compte {
  demandes: number;
  octets: number;
  refus: number;
}

export class Garde {
  /** Pas encore écrit, rangé par mois : une demande de fin de mois ne pèse pas sur le suivant. */
  private attente = new Map<string, Compte>();
  private connu: (Usage & { lu: number }) | null = null;
  private envoi: Promise<void> | null = null;
  private visites = new Map<string, { debut: number; n: number }>();

  constructor(
    private readonly bd: Bd,
    private readonly plafonds: Plafonds,
    private readonly parMinute: number,
    private readonly maintenant: () => number,
    /** Garde la fonction éveillée jusqu'à la fin de cette tâche. */
    private readonly attendre: (p: Promise<unknown>) => void,
    private readonly delai = 1500,
  ) {}

  /** Fenêtre d'une minute par adresse, en mémoire : simple et sans écriture. */
  rythme(ip: string, max = this.parMinute) {
    const t = this.maintenant();
    if (this.visites.size > 5000) for (const [k, v] of this.visites) if (t - v.debut > 60_000) this.visites.delete(k);
    const v = this.visites.get(ip);
    if (!v || t - v.debut >= 60_000) return void this.visites.set(ip, { debut: t, n: 1 });
    if (++v.n > max)
      throw new ErreurApi(429, 'Trop de demandes. Patientez une minute.', 'SBDB-RYTHME', {
        'Retry-After': String(Math.max(1, Math.ceil((v.debut + 60_000 - t) / 1000))),
      });
  }

  async usage(): Promise<Usage> {
    const quand = mois(this.maintenant());
    if (!this.connu || this.connu.mois !== quand || this.maintenant() - this.connu.lu > FRAICHEUR) {
      const [l] = await this.bd.q('select * from usage where mois = $1', [quand]);
      this.retenir(quand, l);
    }
    const c = this.connu!;
    const a = this.attente.get(quand);
    return {
      mois: quand,
      demandes: c.demandes + (a?.demandes ?? 0),
      octets: c.octets + (a?.octets ?? 0),
      calcul: c.calcul,
      refus: c.refus + (a?.refus ?? 0),
    };
  }

  private retenir(mois: string, l?: Record<string, any>) {
    this.connu = {
      mois,
      demandes: Number(l?.demandes ?? 0),
      octets: Number(l?.octets ?? 0),
      calcul: (Number(l?.calcul_s ?? 0) * CU) / 3600,
      refus: Number(l?.refus ?? 0),
      lu: this.maintenant(),
    };
  }

  /** Refuse si le mois est plein, en tenant compte des octets qui vont sortir. */
  async verifierMois(octets = 0) {
    const u = await this.usage();
    const p = this.plafonds;
    if (u.demandes >= p.demandes || u.octets + octets > p.octets || u.calcul >= p.calcul) {
      this.ajouter(mois(this.maintenant()), { demandes: 0, octets: 0, refus: 1 });
      this.planifier();
      throw limite();
    }
  }

  compter(octets: number) {
    this.ajouter(mois(this.maintenant()), { demandes: 1, octets, refus: 0 });
    this.planifier();
  }

  private ajouter(quand: string, c: Compte) {
    const a = this.attente.get(quand);
    this.attente.set(quand, {
      demandes: (a?.demandes ?? 0) + c.demandes,
      octets: (a?.octets ?? 0) + c.octets,
      refus: (a?.refus ?? 0) + c.refus,
    });
  }

  /** Une seule écriture pour toute une rafale de demandes. */
  private planifier() {
    if (this.envoi) return;
    this.envoi = new Promise<void>((ok) => setTimeout(ok, this.delai))
      .then(() => this.vider())
      .catch(() => undefined);
    this.attendre(this.envoi);
  }

  async vider() {
    this.envoi = null;
    const lignes = [...this.attente];
    this.attente = new Map();
    for (const [quand, a] of lignes) {
      try {
        // La base s'endort après 5 minutes : chaque écriture ajoute le temps écoulé, 300 s au plus.
        const [l] = await this.bd.q(
          `insert into usage as u (mois, demandes, octets, refus, calcul_s) values ($1, $2, $3, $4, 300)
           on conflict (mois) do update set demandes = u.demandes + excluded.demandes, octets = u.octets + excluded.octets,
             refus = u.refus + excluded.refus, maj = now(),
             calcul_s = u.calcul_s + least(300, ceil(extract(epoch from now() - u.maj)))::bigint
           returning *`,
          [quand, a.demandes, a.octets, a.refus],
        );
        if (quand === mois(this.maintenant())) this.retenir(quand, l);
      } catch {
        this.ajouter(quand, a); // la base se repose : on réessaiera à la prochaine rafale
      }
    }
  }

  async tailles(): Promise<{ base: number; stockage: number; corbeille: number }> {
    const [l] = await this.bd.q(
      `select (select sum(pg_database_size(oid)) from pg_database
                where has_database_privilege(oid, 'connect'))::float8 as base,
              coalesce(sum(taille), 0)::float8 as stockage,
              coalesce(sum(taille) filter (where orphelin is not null), 0)::float8 as corbeille from objets`,
    );
    return l as any;
  }

  /** À appeler avant tout ajout. */
  async verifierPlace(octets = 0) {
    const t = await this.tailles();
    if (t.base >= this.plafonds.base) throw limite('Limite gratuite de la base atteinte. Supprimez des fiches.');
    if (octets && t.stockage + octets > this.plafonds.stockage)
      throw limite('Limite gratuite du stockage atteinte. Supprimez des médias puis videz la corbeille.');
  }
}
