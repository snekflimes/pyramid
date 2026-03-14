@echo off
chcp 65001 >nul
title Pyramid — DMC
cd /d "%~dp0"

echo.
echo  Pyramid — запуск локального сервера
echo  Открой в браузере: http://localhost:8080
echo  Для Telegram Mini App нужен HTTPS (например ngrok).
echo.
echo  Остановка: Ctrl+C
echo.

:: Пробуем Python 3
python --version >nul 2>&1
if %errorlevel% equ 0 (
    start "" http://localhost:8080
    python -m http.server 8080
    goto :eof
)

:: Пробуем py
py --version >nul 2>&1
if %errorlevel% equ 0 (
    start "" http://localhost:8080
    py -m http.server 8080
    goto :eof
)

echo  Python не найден. Установи Python с https://python.org
echo  или запусти: npx serve -l 8080
echo.
pause
