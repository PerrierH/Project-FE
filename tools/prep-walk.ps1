# Prépare les feuilles de marche : fond transparent + variante ennemie.
# La palette ennemie est déduite des paires existantes *-stand.png / *-stand-enemy.png.
# Usage : powershell -File tools\prep-walk.ps1
Add-Type -AssemblyName System.Drawing
$dir = Join-Path $PSScriptRoot '..\public\sprites'

$map = @{}
foreach ($stand in Get-ChildItem $dir -Filter '*-stand.png') {
  $enemyPath = $stand.FullName -replace '-stand\.png$', '-stand-enemy.png'
  if (-not (Test-Path $enemyPath)) { continue }
  $a = [System.Drawing.Bitmap]::FromFile($stand.FullName)
  $b = [System.Drawing.Bitmap]::FromFile($enemyPath)
  for ($y = 0; $y -lt $a.Height; $y++) {
    for ($x = 0; $x -lt $a.Width; $x++) {
      $p = $a.GetPixel($x, $y)
      if ($p.A -eq 0) { continue }
      $q = $b.GetPixel($x, $y)
      if ($p.ToArgb() -ne $q.ToArgb()) { $map[$p.ToArgb()] = $q.ToArgb() }
    }
  }
  $a.Dispose(); $b.Dispose()
}
"palette ennemie : $($map.Count) couleurs"

foreach ($walk in Get-ChildItem $dir -Filter '*-walk.png') {
  $src = [System.Drawing.Bitmap]::FromFile($walk.FullName)
  $bg = $src.GetPixel(0, 0).ToArgb()
  $team = New-Object System.Drawing.Bitmap($src.Width, $src.Height, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $enemy = New-Object System.Drawing.Bitmap($src.Width, $src.Height, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  for ($y = 0; $y -lt $src.Height; $y++) {
    for ($x = 0; $x -lt $src.Width; $x++) {
      $c = $src.GetPixel($x, $y)
      if ($c.A -eq 0 -or $c.ToArgb() -eq $bg) { continue }
      $team.SetPixel($x, $y, $c)
      $argb = $c.ToArgb()
      if ($map.ContainsKey($argb)) { $enemy.SetPixel($x, $y, [System.Drawing.Color]::FromArgb($map[$argb])) } else { $enemy.SetPixel($x, $y, $c) }
    }
  }
  $src.Dispose()
  $team.Save($walk.FullName)
  $enemy.Save(($walk.FullName -replace '-walk\.png$', '-walk-enemy.png'))
  $team.Dispose(); $enemy.Dispose()
  "ok $($walk.Name)"
}
