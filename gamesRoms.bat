@echo off
setlocal EnableExtensions
cd /d "%~dp0"

rem Jeux et ROM d'une plateforme : listes, fiches, empreintes et medias.
rem Demande l'identifiant du systeme dans le catalogue (ex. 9).
rem Relancer reprend ou le precedent passage s'est arrete.
rem SOURCE_CATALOGUE dans .env.local. Aucun fichier ROM n'est envoye.

where node >nul 2>&1
if errorlevel 1 (
  echo Node.js est requis.
  exit /b 1
)

set "PLATEFORME=%~1"
if "%PLATEFORME%"=="" (
  set /p PLATEFORME=Identifiant du systeme dans le catalogue, par exemple 9 : 
)
echo %PLATEFORME%| findstr /r "^[1-9][0-9]*$" >nul
if errorlevel 1 (
  echo Identifiant invalide.
  exit /b 1
)

echo Import des jeux, ROM et medias de la plateforme %PLATEFORME%.
echo Relancer reprend ou le precedent passage s'est arrete.
echo Rythme ~0,4 s. Ajoutez --prudent si le catalogue refuse (403).
echo --locaux : seulement les jeux deja en base. --sans-medias : metadonnees seulement.
call npm run jeux-roms -- --plateforme %PLATEFORME% %2 %3 %4
exit /b %ERRORLEVEL%
