@echo off
title Subisu 26th Anniversary Celebration Server
cd /d "%~dp0"
if not exist "data\store.json" (
  echo Seeding data from data.xlsx...
  python seed_from_excel.py
)
echo Starting Subisu 26th Anniversary Server on http://localhost:3026
echo Admin Studio: http://localhost:3026/admin  (default: admin / Subisu@26)
echo LED Stage Screen: http://localhost:3026/stage
node server.js
pause
