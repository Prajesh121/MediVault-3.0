$ports = @(5050,8000)
foreach ($port in $ports) { $connections = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue; foreach ($connection in $connections) { $procId = $connection.OwningProcess; if ($procId -and $procId -ne $PID) { try { Stop-Process -Id $procId -Force -ErrorAction Stop; Write-Host "Stopped process $procId on port $port" } catch { Write-Warning "Could not stop process $procId on port $port" } } } }
Write-Host "MediVault app listeners stopped. Ollama is left running." -ForegroundColor Green
