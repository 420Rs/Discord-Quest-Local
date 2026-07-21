@echo off
title Quest Deck Local GUI
cd /d "%~dp0"
node gui-server.mjs
if errorlevel 1 pause
