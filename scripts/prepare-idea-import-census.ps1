#Requires -Version 7.2
param(
  [string]$OutputRoot = (Join-Path (Split-Path -Parent $PSScriptRoot) 'research/captures/idea-import-direct-20261203')
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$root = [IO.Path]::GetFullPath($OutputRoot)
$repo = [IO.Path]::GetFullPath((Split-Path -Parent $PSScriptRoot))
if (-not $root.StartsWith($repo + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
  throw 'The isolated fixture must stay within this worktree.'
}
if (Test-Path -LiteralPath $root) { throw 'Choose an unused census evidence directory.' }
$base = & (Join-Path $PSScriptRoot 'prepare-idea-view-census.ps1') -OutputRoot $root | ConvertFrom-Json
$multi = Join-Path $root 'multi-model'
$sources = Join-Path $root 'existing-sources'
$java = 'src/main/java/org/rocketbrain/census'
foreach ($folder in @((Join-Path $multi $java), (Join-Path $sources $java))) {
  New-Item -ItemType Directory -Path $folder -Force | Out-Null
}
$utf8 = New-Object System.Text.UTF8Encoding($false)
function Write-Utf8([string]$File, [string]$Value) { [IO.File]::WriteAllText($File, $Value, $utf8) }
Write-Utf8 (Join-Path $multi 'pom.xml') @'
<project xmlns="http://maven.apache.org/POM/4.0.0">
  <modelVersion>4.0.0</modelVersion>
  <groupId>org.rocketbrain.census</groupId><artifactId>multi-model</artifactId><version>1.0.0</version>
  <properties><maven.compiler.release>17</maven.compiler.release></properties>
</project>
'@
Write-Utf8 (Join-Path $multi 'build.gradle') @'
plugins { id 'java' }
group = 'org.rocketbrain.census'
version = '1.0.0'
'@
Write-Utf8 (Join-Path $multi '.project') @'
<?xml version="1.0" encoding="UTF-8"?>
<projectDescription><name>multi-model</name><comment></comment><projects></projects><buildSpec></buildSpec><natures></natures></projectDescription>
'@
Write-Utf8 (Join-Path (Join-Path $multi $java) 'Gamma.java') @'
package org.rocketbrain.census;
public final class Gamma { public static int answer() { return 42; } }
'@
Write-Utf8 (Join-Path (Join-Path $sources $java) 'Standalone.java') @'
package org.rocketbrain.census;
public final class Standalone { public static String name() { return "standalone"; } }
'@
$manifest = [ordered]@{
  ideaExecutable = $base.ideaExecutable
  craftExecutable = $base.craftExecutable
  ideaProperties = $base.ideaProperties
  evidenceDirectory = $base.evidenceDirectory
  singleMaven = $base.project
  multiModel = $multi
  existingSources = $sources
  purpose = 'Clean-room observation of installed IDEA 2026.3 project import using only synthetic folders'
}
Write-Utf8 (Join-Path $root 'import-manifest.json') ($manifest | ConvertTo-Json -Depth 4)
$manifest | ConvertTo-Json -Depth 4
