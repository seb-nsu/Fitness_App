@echo off
title FITCORE Studio
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\studio-starten.ps1" %*
if errorlevel 1 pause
