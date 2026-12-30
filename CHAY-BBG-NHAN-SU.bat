@echo off
chcp 65001 >nul
title BBG Nhan su
cd /d "%~dp0"
if not exist "start.mjs" goto unzip
set "NODE=node"
where node >nul 2>nul && goto run
set "NODE=%ProgramFiles%\nodejs\node.exe"
if exist "%NODE%" goto run
echo May chua co Node.js. Dang cai dat, hay bam Yes neu Windows hoi...
winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
if exist "%NODE%" goto run
echo Khong tu cai duoc. Hay tai ban LTS tai https://nodejs.org, cai xong mo lai file nay.
start "" https://nodejs.org
goto end
:unzip
echo Ban chua giai nen. Chuot phai file ZIP, chon Extract All, roi mo file nay trong thu muc vua giai nen.
goto end
:run
"%NODE%" start.mjs
:end
echo.
pause
