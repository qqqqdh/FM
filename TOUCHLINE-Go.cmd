@echo off
cd /d "%~dp0"
call npm.cmd run desktop:go
if errorlevel 1 pause
