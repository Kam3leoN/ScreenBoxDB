/** Copie la liste avant de vider le champ : FileList est vivant et se vide avec `value`. */
export function prendreFichiers(champ: { files: ArrayLike<File> | null; value: string }): File[] {
  const liste = Array.from(champ.files ?? []);
  champ.value = '';
  return liste;
}
