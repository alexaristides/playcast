# Run this script once as Administrator if phones on your home Wi-Fi
# cannot reach the TV QR join URL on Windows.
$ruleName = "PLAYCAST Living Room Party Server (TCP 3000)"
$port = 3000

Write-Host "Configuring Windows Firewall for PLAYCAST (TCP port $port on Private network)..." -ForegroundColor Cyan

$existing = Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue
if ($existing) {
  Write-Host "Firewall rule already exists! Phones on home Wi-Fi can connect." -ForegroundColor Green
  exit 0
}

try {
  New-NetFirewallRule -DisplayName $ruleName -Direction Inbound -Protocol TCP -LocalPort $port -Profile Private,Domain -Action Allow | Out-Null
  Write-Host "Done! Phones on your home Wi-Fi can now scan the TV QR code and join PLAYCAST." -ForegroundColor Green
} catch {
  Write-Host "Please right-click PowerShell -> 'Run as Administrator' and run this script again." -ForegroundColor Yellow
  exit 1
}
