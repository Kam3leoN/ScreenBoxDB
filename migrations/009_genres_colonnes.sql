-- Genres : le nombre de jeux recensés prend un nom neutre, et les médias ne gardent plus l'adresse d'où ils viennent.
alter table genres rename column jeux_ss to jeux_recenses;
alter table medias_genres drop column source;
