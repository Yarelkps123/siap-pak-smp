# SIAP-PAK-SMP — Skrip Deploy 3 Supabase Edge Functions (Windows PowerShell)
# Cara pakai:
#   1. Pastikan Supabase CLI terpasang (via Scoop):
#        Set-ExecutionPolicy RemoteSigned -Scope CurrentUser
#        Invoke-RestMethod -Uri https://get.scoop.sh | Invoke-Expression
#        scoop bucket add supabase https://github.com/supabase/scoop-bucket.git
#        scoop install supabase
#   2. Jalankan skrip ini dari folder root `admin-pak-smp`:
#        powershell -ExecutionPolicy Bypass -File .\supabase\deploy-functions.ps1

$ErrorActionPreference = "Stop"
$ProjectRef = "jvhzityqsinkrxybvjay"

if (-not (Get-Command supabase -ErrorAction SilentlyContinue)) {
  Write-Host "Supabase CLI belum terpasang. Pasang terlebih dahulu dengan Scoop:" -ForegroundColor Yellow
  Write-Host "  scoop bucket add supabase https://github.com/supabase/scoop-bucket.git"
  Write-Host "  scoop install supabase"
  exit 1
}

if (-not $env:SUPABASE_ACCESS_TOKEN) {
  Write-Host "Login ke Supabase CLI..." -ForegroundColor Cyan
  supabase login
}

Write-Host "Deploy auth-login-email (verify_jwt = false)..." -ForegroundColor Cyan
supabase functions deploy auth-login-email --project-ref $ProjectRef --no-verify-jwt

Write-Host "Deploy password-reset-request (verify_jwt = false)..." -ForegroundColor Cyan
supabase functions deploy password-reset-request --project-ref $ProjectRef --no-verify-jwt

Write-Host "Deploy admin-manage-user (verify_jwt = true)..." -ForegroundColor Cyan
supabase functions deploy admin-manage-user --project-ref $ProjectRef

Write-Host "Selesai! Semua 3 Edge Functions telah di-deploy ke proyek $ProjectRef." -ForegroundColor Green
