param(
    [string]$BaseUrl = "http://localhost:8080",
    [string]$NotificationUrl = "http://localhost:8084",
    [string]$ContainerName = "blinkut-notification-worker"
)

$ErrorActionPreference = "Stop"

Write-Host "`n[1/5] Seeding 5 units of stock for chaos test..." -ForegroundColor Cyan
$setup = Invoke-RestMethod -Method Post -Uri "$BaseUrl/api/eval/setup" `
  -ContentType "application/json" `
  -Body '{"store_id":"store-1","product_id":"chaos-prod-1","stock":5,"users":5}'

Write-Host "[2/5] Killing notification-worker mid-flow..." -ForegroundColor Yellow
$containerRunning = docker ps --filter "name=$ContainerName" --format "{{.Names}}"
if ($containerRunning) {
    docker kill $ContainerName | Out-Null
    Write-Host "      Killed Docker container: $ContainerName"
} else {
    Write-Host "      Container not found — stop your local notification-worker (port 8084) now, then press Enter." -ForegroundColor Magenta
    Read-Host
}

Write-Host "[3/5] Placing 3 orders while notification-worker is DEAD..." -ForegroundColor Cyan
$orderIds = @()
for ($i = 0; $i -lt 3; $i++) {
    $token = $setup.users[$i].token
    $res = Invoke-RestMethod -Method Post -Uri "$BaseUrl/api/cart/reserve" `
      -ContentType "application/json" -Headers @{ Authorization = "Bearer $token" } `
      -Body '{"store_id":"store-1","product_id":"chaos-prod-1","qty":1}'

    $idemKey = "chaos-" + [guid]::NewGuid().ToString()
    $order = Invoke-RestMethod -Method Post -Uri "$BaseUrl/api/checkout" `
      -ContentType "application/json" -Headers @{ Authorization = "Bearer $token"; "Idempotency-Key" = $idemKey } `
      -Body "{`"reservation_id`":`"$($res.reservation_id)`"}"

    $orderIds += $order.id
    Write-Host "      Created order $($order.id)"
}

Start-Sleep -Seconds 2
Write-Host "[4/5] Verifying all 3 orders reached CONFIRMED despite dead consumer..." -ForegroundColor Cyan
foreach ($oid in $orderIds) {
    $o = Invoke-RestMethod -Method Get -Uri "$BaseUrl/api/orders/$oid"
    if ($o.status -ne "CONFIRMED") {
        throw "Order $oid is $($o.status), expected CONFIRMED"
    }
    Write-Host "      Order $oid -> $($o.status) (OK)" -ForegroundColor Green
}

Write-Host "[5/5] Restarting notification-worker and verifying catch-up recovery..." -ForegroundColor Yellow
if ($containerRunning) {
    docker start $ContainerName | Out-Null
} else {
    Write-Host "      Start your local notification-worker (port 8084) now, then press Enter." -ForegroundColor Magenta
    Read-Host
}

$recovered = $false
for ($attempt = 1; $attempt -le 15; $attempt++) {
    Start-Sleep -Seconds 2
    try {
        $notifs = Invoke-RestMethod -Method Get -Uri "$NotificationUrl/api/notifications?limit=50"
        $matched = ($orderIds | Where-Object { $oid = $_; $notifs | Where-Object { $_.orderId -eq $oid -and $_.eventType -eq "ORDER_CONFIRMED" } }).Count
        Write-Host "      Attempt $attempt : $matched / 3 notifications recovered"
        if ($matched -eq 3) {
            $recovered = $true
            break
        }
    } catch {
        Write-Host "      Attempt $attempt : waiting for notification-worker to boot..."
    }
}

if ($recovered) {
    Write-Host "`nCHAOS TEST PASSED: 3/3 orders confirmed during outage and 3/3 notifications recovered after restart." -ForegroundColor Green
} else {
    throw "CHAOS TEST FAILED: Not all notifications recovered in time."
}
