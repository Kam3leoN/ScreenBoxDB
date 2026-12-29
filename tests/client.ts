// Copie fidèle, en TypeScript, du lecteur C++ de ScreenBox (scrape_bases.cpp : readScreenScraper, screenScraperSystem).
const mots = (j: any, k: string): string => {
  const v = j && typeof j === 'object' && !Array.isArray(j) ? j[k] : undefined;
  return typeof v === 'string' ? v : Number.isInteger(v) ? String(v) : '';
};
const plain = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9\u0080-\uffff]/g, '');
const langue = (liste: any, tag: string, voulus: string[]): string => {
  if (!Array.isArray(liste)) return '';
  for (const w of voulus) for (const e of liste) if (mots(e, tag) === w && mots(e, 'text')) return mots(e, 'text');
  return liste.length ? mots(liste[0], 'text') : '';
};

export function lireScreenScraper(j: any, lang: string, region: string) {
  const regions = [region === 'USA' ? 'us' : region === 'Japan' ? 'jp' : 'eu', 'wor', 'ss', 'eu', 'us', 'jp'];
  const langues = [lang.slice(0, 2), 'en'];
  const jeux = [...(j?.response?.jeu ? [j.response.jeu] : []), ...(j?.response?.jeux ?? [])];
  return jeux.flatMap((g: any) => {
    const titre = langue(g.noms, 'region', regions);
    if (!mots(g, 'id') || !titre) return [];
    const medias: any[] = g.medias;
    const extra = (types: string[]) => {
      for (const t of types) for (const m of medias) if (mots(m, 'type') === t && mots(m, 'url')) return mots(m, 'url');
      return '';
    };
    const joueurs = mots(g.joueurs, 'text');
    const note = Number.parseFloat(mots(g.note, 'text')) || 0;
    const image = (type: string) => {
      let best = regions.length + 1;
      let url = '';
      for (const m of medias) {
        if (mots(m, 'type') !== type || !mots(m, 'url')) continue;
        const i = regions.indexOf(mots(m, 'region'));
        const rang = i < 0 ? regions.length : i;
        if (rang < best) (best = rang), (url = mots(m, 'url'));
      }
      return url;
    };
    return [{
      id: mots(g, 'id'), titre, systeme: mots(g.systeme, 'text'),
      developpeur: mots(g.developpeur, 'text') || mots(g.editeur, 'text'),
      annee: Number.parseInt(langue(g.dates, 'region', regions).slice(0, 4), 10) || 0,
      description: langue(g.synopsis, 'langue', langues),
      genre: g.genres?.length ? langue(g.genres[0].noms, 'langue', langues) : '',
      joueurs: Number.parseInt(joueurs.slice(joueurs.lastIndexOf('-') + 1), 10) || 0,
      note: note > 0 && note <= 20 ? Math.max(1, Math.round((note * 100) / 20)) : 0,
      boite: image('box-2D'), logo: image('wheel-hd') || image('wheel'), capture: image('ss'),
      video: extra(['video-normalized', 'video']), manuel: extra(['manuel']),
    }];
  });
}

export function reconnaitreSysteme(liste: any, s: { id: string; name: string; manufacturer: string; folders: string[] }): string {
  const carte = new Map<string, string>();
  for (const un of liste.response.systemes)
    for (const v of Object.values(un.noms))
      if (typeof v === 'string')
        for (const n of v.split(',')) {
          const k = plain(n);
          if (k && !carte.has(k)) carte.set(k, mots(un, 'id'));
        }
  for (const n of [s.id, s.name, ...s.folders, s.name, `${s.manufacturer} ${s.name}`]) {
    const id = carte.get(plain(n));
    if (id) return id;
  }
  return '';
}
