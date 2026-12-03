param(
  [string]$OutputRoot = (Join-Path (Split-Path -Parent $PSScriptRoot) 'research/captures/idea-view-settings-20261203')
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$root = [IO.Path]::GetFullPath($OutputRoot)
$repo = [IO.Path]::GetFullPath((Split-Path -Parent $PSScriptRoot))
if (-not $root.StartsWith($repo + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
  throw 'The isolated evidence directory must be inside this worktree.'
}
if (Test-Path -LiteralPath $root) {
  throw "Evidence directory already exists: $root"
}

$ideaExe = 'C:\Program Files\JetBrains\IntelliJ IDEA 2026.3\bin\idea64.exe'
$craftExe = 'C:\Program Files\Craft Anything\craft-anything-cli.exe'
foreach ($file in @($ideaExe, $craftExe)) {
  if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw "Missing $file" }
}

$project = Join-Path $root 'synthetic-pom'
$javaDir = Join-Path $project 'src/main/java/org/rocketbrain/census'
$profile = Join-Path $root 'profile'
foreach ($dir in @($javaDir, (Join-Path $profile 'config'), (Join-Path $profile 'system'), (Join-Path $profile 'plugins'), (Join-Path $profile 'log'), (Join-Path $root 'evidence'))) {
  New-Item -ItemType Directory -Path $dir -Force | Out-Null
}

$utf8 = New-Object System.Text.UTF8Encoding($false)
function Write-Utf8([string]$Path, [string]$Content) {
  [IO.File]::WriteAllText($Path, $Content, $utf8)
}
Write-Utf8 (Join-Path $project 'pom.xml') @'
<project xmlns="http://maven.apache.org/POM/4.0.0" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://maven.apache.org/POM/4.0.0 https://maven.apache.org/xsd/maven-4.0.0.xsd">
  <modelVersion>4.0.0</modelVersion>
  <groupId>org.rocketbrain.census</groupId>
  <artifactId>synthetic-pom</artifactId>
  <version>1.0.0</version>
  <properties><maven.compiler.release>17</maven.compiler.release></properties>
</project>
'@
Write-Utf8 (Join-Path $javaDir 'Alpha.java') @'
package org.rocketbrain.census;

public final class Alpha {
    public static String label() { return "alpha"; }
}
'@
Write-Utf8 (Join-Path $javaDir 'Beta.java') @'
package org.rocketbrain.census;

public final class Beta {
    public static String label() { return Alpha.label() + " beta"; }
}
'@

$properties = Join-Path $root 'idea.properties'
$config = (Join-Path $profile 'config').Replace('\', '/')
$system = (Join-Path $profile 'system').Replace('\', '/')
$plugins = (Join-Path $profile 'plugins').Replace('\', '/')
$log = (Join-Path $profile 'log').Replace('\', '/')
Write-Utf8 $properties "idea.config.path=$config`nidea.system.path=$system`nidea.plugins.path=$plugins`nidea.log.path=$log`n"

$manifest = [ordered]@{
  purpose = 'Synthetic project and isolated IntelliJ IDEA 2026.3 profile for Craft Anything CLI observation'
  project = $project
  ideaProperties = $properties
  ideaExecutable = $ideaExe
  craftExecutable = $craftExe
  evidenceDirectory = (Join-Path $root 'evidence')
  launch = 'Set IDEA_PROPERTIES to ideaProperties in the process running Craft Anything; then invoke clean-room native-window-capture with program=ideaExecutable and args=[project]. This preparation script never launches the GUI.'
}
Write-Utf8 (Join-Path $root 'manifest.json') ($manifest | ConvertTo-Json -Depth 4)
$manifest | ConvertTo-Json -Depth 4
