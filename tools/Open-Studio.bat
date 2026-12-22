@echo off
chcp 65001 >nul
title Live Theme Studio - Antigravity
echo Đang mở giao diện Live Theme Studio trên trình duyệt...
node "%~dp0studio-server.mjs"
pause
