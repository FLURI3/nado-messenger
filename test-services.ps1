#!/usr/bin/env pwsh
<#
.SYNOPSIS
    Проверка работоспособности всех сервисов проекта Pet-Nado
.DESCRIPTION
    Скрипт проверяет доступность всех сервисов (Backend, Frontend, Database, Redis, Nginx)
.EXAMPLE
    .\test-services.ps1
#>

Write-Host "🔍 Проверка услуг Pet-Nado..." -ForegroundColor Cyan
Write-Host ""

$services = @(
    @{
        Name = "Backend API Health"
        URL  = "http://localhost:8000/health"
        Type = "JSON"
    },
    @{
        Name = "Frontend"
        URL  = "http://localhost:3000"
        Type = "HTML"
    },
    @{
        Name = "Nginx"
        URL  = "http://localhost:80"
        Type = "HTML"
    }
)

$database_checks = @(
    @{
        Name = "PostgreSQL"
        Host = "localhost"
        Port = 5432
    },
    @{
        Name = "Redis"
        Host = "localhost"
        Port = 6379
    }
)

# Функция для проверки HTTP сервиса
function Test-Service {
    param(
        [string]$Name,
        [string]$URL
    )
    
    try {
        $response = Invoke-WebRequest -Uri $URL -UseBasicParsing -TimeoutSec 5 -ErrorAction Stop
        if ($response.StatusCode -eq 200) {
            Write-Host "  ✅ $Name" -ForegroundColor Green
            return $true
        }
    }
    catch {
        Write-Host "  ❌ $Name - $($_.Exception.Message)" -ForegroundColor Red
        return $false
    }
}

# Функция для проверки подключения к БД/Cache
function Test-TCPConnection {
    param(
        [string]$Name,
        [string]$Host,
        [int]$Port
    )
    
    $tcp = New-Object System.Net.Sockets.TcpClient
    try {
        $tcp.Connect($Host, $Port)
        if ($tcp.Connected) {
            Write-Host "  ✅ $Name (${Host}:${Port})" -ForegroundColor Green
            return $true
        }
    }
    catch {
        Write-Host "  ❌ $Name (${Host}:${Port}) - Недоступен" -ForegroundColor Red
        return $false
    }
    finally {
        $tcp.Close()
    }
}

# Проверка контейнеров
Write-Host "📦 Статус Docker контейнеров:" -ForegroundColor Yellow
try {
    $containers = docker-compose ps --quiet
    if ($containers) {
        Write-Host "  ✅ Docker контейнеры запущены" -ForegroundColor Green
    }
    else {
        Write-Host "  ❌ Контейнеры не запущены" -ForegroundColor Red
    }
}
catch {
    Write-Host "  ❌ Docker недоступен" -ForegroundColor Red
}

Write-Host ""

# Проверка HTTP сервисов
Write-Host "🌐 Проверка HTTP сервисов:" -ForegroundColor Yellow
foreach ($service in $services) {
    Test-Service -Name $service.Name -URL $service.URL
}

Write-Host ""

# Проверка подключений к БД и Cache
Write-Host "🗄️  Проверка хранилищ данных:" -ForegroundColor Yellow
foreach ($service in $database_checks) {
    Test-TCPConnection -Name $service.Name -Host $service.Host -Port $service.Port
}

Write-Host ""

# Попытка получить информацию из API
Write-Host "📊 Получение информации из API:" -ForegroundColor Yellow
try {
    $response = Invoke-WebRequest -Uri "http://localhost:8000/health" -UseBasicParsing | Select-Object -ExpandProperty Content | ConvertFrom-Json
    Write-Host "  ✅ API Response: $($response.status)" -ForegroundColor Green
}
catch {
    Write-Host "  ❌ API недоступен" -ForegroundColor Red
}

Write-Host ""
Write-Host "✨ Проверка завершена!" -ForegroundColor Cyan
