-- Médias supplémentaires des sociétés : logos vectoriels et fonds d'écran.

alter table medias_societes drop constraint if exists medias_societes_type_check;
alter table medias_societes add constraint medias_societes_type_check
  check (type in (
    'logo', 'logo-mono', 'logo-svg', 'logo-mono-svg',
    'background', 'background-mini'
  ));
