$ErrorActionPreference = 'Stop'
$senderRoot = $PSScriptRoot
$senderMutex = New-Object System.Threading.Mutex($false, 'Local\CairoPlazaBrokerSenderSupervisor')
$ownsMutex = $false
try {
    $ownsMutex = $senderMutex.WaitOne(0)
    if (-not $ownsMutex) { exit 0 }
    while ($true) {
        try {
            $nodePath = (Get-Command node -ErrorAction Stop).Source
            $worker = Start-Process -FilePath $nodePath -ArgumentList '--env-file=.env','src/index.mjs' -WorkingDirectory $senderRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $senderRoot 'sender.log') -RedirectStandardError (Join-Path $senderRoot 'sender-error.log') -PassThru
            $worker.WaitForExit()
        } catch {
            Set-Content -LiteralPath (Join-Path $senderRoot 'sender-supervisor.log') -Value 'Could not start sender; retrying in 15 seconds.'
        }
        Start-Sleep -Seconds 15
    }
} finally {
    if ($ownsMutex) { $senderMutex.ReleaseMutex() }
    $senderMutex.Dispose()
}
