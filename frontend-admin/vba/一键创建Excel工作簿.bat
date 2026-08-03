@echo off
chcp 65001 >nul
title excel办公用品统计分析系统 - 工作簿创建工具

echo ============================================
echo   excel办公用品统计分析系统 - 工作簿创建工具
echo ============================================
echo.
echo 正在创建Excel工作簿，请稍候...
echo.

:: 运行PowerShell脚本
powershell -ExecutionPolicy Bypass -File "%~dp0CreateExcelWorkbook.ps1"

if %errorlevel% neq 0 (
    echo.
    echo 如果PowerShell脚本失败，将尝试运行VBScript...
    echo.
    cscript //nologo "%~dp0CreateExcelWorkbook.vbs"
)

pause
