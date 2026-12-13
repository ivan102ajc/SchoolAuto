$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$py = '.\.venv\Scripts\python.exe'
& $py -m unittest discover -v
if ($LASTEXITCODE) {throw 'Tests failed'}
& $py -m PyInstaller --clean --noconfirm --onefile --log-level WARN --name SchoolAuto --add-data 'index.html:.' app.py
if ($LASTEXITCODE) {throw 'Build failed'}
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /codepage:65001 /r:System.Windows.Forms.dll /resource:dist\SchoolAuto.exe,SchoolAuto.exe /out:dist\SchoolAuto-Setup.exe Setup.cs
if ($LASTEXITCODE) {throw 'Setup build failed'}
$base = if ($env:TMPDIR) { $env:TMPDIR } else { [IO.Path]::GetTempPath() }
$test = Join-Path $base ('school-test-' + [guid]::NewGuid())
$p = Start-Process -FilePath 'dist\SchoolAuto-Setup.exe' -ArgumentList @('--test',('"'+$test+'"')) -PassThru -Wait
if ($p.ExitCode -or (Get-FileHash "$test\SchoolAuto.exe").Hash -ne (Get-FileHash 'dist\SchoolAuto.exe').Hash) {throw 'Invalid installer'}
Write-Output 'PASS: installer payload'
& $py smoke.py "$test\SchoolAuto.exe"
if ($LASTEXITCODE) {throw 'Smoke test failed'}
Remove-Item -LiteralPath "$test\SchoolAuto.exe"
Remove-Item -LiteralPath $test
