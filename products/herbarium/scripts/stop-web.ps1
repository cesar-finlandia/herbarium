# Ends this run's Herbarium web server (serve.mjs on port 4114) and its child process, nothing else.
$servers = Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine -match 'serve\.mjs --cwd apps/herbarium --port 4114' }
foreach ($server in $servers) {
  Get-CimInstance Win32_Process | Where-Object { $_.ParentProcessId -eq $server.ProcessId } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Stop-Process -Id $server.ProcessId -Force -ErrorAction SilentlyContinue
}
exit 0
