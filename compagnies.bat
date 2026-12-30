@echo off
setlocal EnableExtensions
cd /d "%~dp0"

rem Compagnies : liste, fiches, logos et tous les medias du catalogue externe.
rem Rythme lent, reprise possible. SOURCE_CATALOGUE dans .env.local.

where node >nul 2>&1
if errorlevel 1 (
  echo Node.js est requis.
  exit /b 1
)

echo Import des compagnies, fiches et medias.
echo Relancer reprend ou le precedent passage s'est arrete.
echo Rythme ~0,4 s. Ajoutez --prudent si le catalogue refuse (403).
call npm run compagnies
exit /b %ERRORLEVEL%
