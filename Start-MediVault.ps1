$ErrorActionPreference = "Stop"
$Root = $PSScriptRoot
$Server = Join-Path $Root "server"
$AI = Join-Path $Root "ai-backend"
function Test-Port([int]$Port) {
    try { $c = New-Object Net.Sockets.TcpClient; $c.Connect("127.0.0.1", $Port); $c.Close(); return $true }
    catch { return $false }
}
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw "Node.js is missing. Install Node.js LTS, then run this script again." }
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { throw "npm is missing. Reinstall Node.js LTS with npm included." }
if (-not (Get-Command python -ErrorAction SilentlyContinue)) { throw "Python is missing. Install Python 3.10 or newer and add it to PATH." }
if (-not (Get-Command ollama -ErrorAction SilentlyContinue)) { throw "Ollama is missing. Install Ollama and run: ollama pull llama3.2:3b" }

# Load Firebase Admin credentials into this process before child Node processes are launched.
$CredentialFile = Join-Path $Root "credentials\medivault-service-account.json"
if (Test-Path $CredentialFile) {
    try {
        $CredentialInfo = Get-Content $CredentialFile -Raw | ConvertFrom-Json
        if ($CredentialInfo.project_id -ne "medivault-bff40") { throw "The service-account JSON belongs to project '$($CredentialInfo.project_id)', not medivault-bff40." }
        $env:GOOGLE_APPLICATION_CREDENTIALS = $CredentialFile
        $env:GOOGLE_CLOUD_PROJECT = "medivault-bff40"
        $env:GCLOUD_PROJECT = "medivault-bff40"
        Write-Host "Firebase Admin credentials loaded for medivault-bff40." -ForegroundColor Green
    } catch { throw "Firebase credentials could not be validated: $($_.Exception.Message)" }
} elseif ($env:GOOGLE_APPLICATION_CREDENTIALS -and (Test-Path $env:GOOGLE_APPLICATION_CREDENTIALS)) {
    $env:GOOGLE_CLOUD_PROJECT = "medivault-bff40"
    $env:GCLOUD_PROJECT = "medivault-bff40"
    Write-Host "Using GOOGLE_APPLICATION_CREDENTIALS from the current environment." -ForegroundColor Yellow
} else {
    Write-Warning "Firebase Admin service-account file not found at credentials\medivault-service-account.json. Admin-only backend features may fail. Add your private JSON file there; do not commit or share it."
}

if (-not (Test-Port 11434)) { Start-Process powershell -ArgumentList '-NoExit','-Command','ollama serve'; Start-Sleep -Seconds 4 }
$VenvPython = Join-Path $AI ".venv\Scripts\python.exe"
if (-not (Test-Path $VenvPython)) {
    Write-Host "Creating Python environment and installing AI dependencies. This can take several minutes..." -ForegroundColor Yellow
    Push-Location $AI
    python -m venv .venv
    & .\.venv\Scripts\python.exe -m pip install --upgrade pip
    & .\.venv\Scripts\python.exe -m pip install -r requirements.txt
    Pop-Location
}
if (-not (Test-Port 5050)) {
    if (-not (Test-Path (Join-Path $Server "node_modules"))) { Write-Host "Installing Node.js server dependencies..." -ForegroundColor Yellow; Push-Location $Server; npm install; Pop-Location }
    Start-Process powershell -ArgumentList '-NoExit','-Command',"Set-Location '$Server'; npm start"
} else {
    Write-Warning "Port 5050 is already in use. The existing Node server was NOT restarted. Stop the old Node server with Ctrl+C in its terminal, then run this script again so it receives the Firebase credentials above."
}
if (-not (Test-Port 8000)) { Start-Process powershell -ArgumentList '-NoExit','-Command',"Set-Location '$AI'; .\.venv\Scripts\python.exe -m uvicorn app:app --host 127.0.0.1 --port 8000" }
Start-Sleep -Seconds 3
if (Test-Port 5050) { Start-Process 'http://localhost:5050' }
Write-Host "MediVault startup commands launched. Frontend: http://localhost:5050 | AI API: http://127.0.0.1:8000/docs" -ForegroundColor Green
Write-Host "Keep the opened terminal windows running. If the model is missing, run: ollama pull llama3.2:3b" -ForegroundColor Yellow
