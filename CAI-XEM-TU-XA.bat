@echo off
chcp 65001 >nul
title BBG - Cai cong cu xem tu xa
echo Buoc nay cai cloudflared, cong cu cua Cloudflare de xem BBG tren dien thoai khi o ngoai.
echo Hay bam Yes neu Windows hoi.
echo.
winget install --id Cloudflare.cloudflared -e --accept-source-agreements --accept-package-agreements
echo.
echo Neu thay bao da cai xong: quay lai web BBG, trang Xem tren dien thoai, bam Bat.
echo Neu bao khong co lenh winget: chup man hinh nay gui lai.
echo.
pause
