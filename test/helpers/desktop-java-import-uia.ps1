param(
  [Parameter(Mandatory=$true)][int]$TargetProcessId,
  [Parameter(Mandatory=$true)][string]$ExpectedExe,
  [Parameter(Mandatory=$true)][string]$ReceiptPath,
  [ValidateSet('maven-spring','gradle-spring')][string]$FixtureName = 'maven-spring',
  [ValidateSet('review','home')][string]$Flow = 'review'
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient
$condition = [System.Windows.Automation.Condition]::TrueCondition
$root = [System.Windows.Automation.AutomationElement]::RootElement

function Confirm-Owner {
  $process = Get-CimInstance Win32_Process -Filter "ProcessId = $TargetProcessId"
  if (-not $process -or $process.ExecutablePath -ine $ExpectedExe) {
    throw "PID $TargetProcessId is not the expected isolated Rocketbrain executable."
  }
}

Confirm-Owner
$deadline = (Get-Date).AddSeconds(45)
$dialog = $null
do {
  $main = @($root.FindAll([System.Windows.Automation.TreeScope]::Children, $condition) |
    Where-Object { $_.Current.ProcessId -eq $TargetProcessId })
  if ($main.Count -gt 1) { throw "Expected one owner window; found $($main.Count)." }
  if ($main.Count -eq 1) {
    $candidates = @($main[0].FindAll([System.Windows.Automation.TreeScope]::Descendants, $condition) |
      Where-Object { $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Window })
    if ($Flow -eq 'home') {
      $matches = @($candidates | Where-Object { $_.Current.Name -eq 'Open an Existing Java Project' })
    } else {
      $matches = @($candidates | Where-Object {
        @($_.FindAll([System.Windows.Automation.TreeScope]::Descendants, $condition) |
          Where-Object {
            $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Text -and
            $_.Current.Name -eq 'Review Java project import'
          }).Count -eq 1
      })
    }
    if ($matches.Count -gt 1) { throw "Expected one exact $Flow dialog; found $($matches.Count)." }
    if ($matches.Count -eq 1) { $dialog = $matches[0]; break }
  }
  Start-Sleep -Milliseconds 250
} while ((Get-Date) -lt $deadline)
if (-not $dialog) { throw "The exact $Flow dialog was not exposed through UI Automation." }

$controls = @($dialog.FindAll([System.Windows.Automation.TreeScope]::Descendants, $condition))
if ($Flow -eq 'review') {
  $details = @($controls | ForEach-Object { $_.Current.Name })
  if (-not (@($details | Where-Object { $_ -like "*$FixtureName*" }).Count)) {
    throw "Review dialog did not identify the disposable $FixtureName project."
  }
  $buttons = @($controls | Where-Object {
    $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Button -and
    $_.Current.Name -eq 'Continue' -and $_.Current.IsEnabled
  })
  $buttonName = 'Continue'
  $dialogTitle = 'Review Java project import'
} else {
  $buttons = @($controls | Where-Object {
    $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Button -and
    $_.Current.AutomationId -eq '2' -and $_.Current.Name -in @('취소','Cancel') -and $_.Current.IsEnabled
  })
  $buttonName = 'Cancel'
  $dialogTitle = 'Open an Existing Java Project'
}
if ($buttons.Count -ne 1) { throw "Expected one enabled exact $buttonName button; found $($buttons.Count)." }
Confirm-Owner
if ($dialog.Current.ProcessId -ne $TargetProcessId) { throw 'Dialog ownership changed before invocation.' }
$buttons[0].GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
[pscustomobject]@{
  time = (Get-Date).ToUniversalTime().ToString('o')
  processId = $TargetProcessId
  executablePath = $ExpectedExe
  dialogTitle = $dialogTitle
  button = $buttonName
  fixture = if ($Flow -eq 'review') { $FixtureName } else { $null }
} | ConvertTo-Json -Depth 3 | Set-Content -LiteralPath "$ReceiptPath.json" -Encoding utf8
Set-Content -LiteralPath $ReceiptPath -Value 'invoked' -Encoding ascii
