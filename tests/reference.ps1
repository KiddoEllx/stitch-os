# Windows only. Draw original local fixtures and run the editor in a fresh profile.
param([switch]$Portable,[switch]$Transform,[switch]$Enhance,[switch]$Noise,[switch]$Background,[switch]$Quantize,[switch]$Separate,[switch]$Combined,[switch]$Trace,[string]$Versions)
$ErrorActionPreference = 'Stop'
if ([int]$Transform.IsPresent + [int]$Enhance.IsPresent + [int]$Noise.IsPresent + [int]$Background.IsPresent + [int]$Quantize.IsPresent + [int]$Separate.IsPresent + [int]$Combined.IsPresent + [int]$Trace.IsPresent -gt 1) { throw 'Run -Transform, -Enhance, -Noise, -Background, -Quantize, -Separate, -Combined and -Trace separately.' }
$palette = $Quantize -or $Separate -or $Trace
Push-Location (Join-Path $PSScriptRoot '..')
try {
    $run = 'reference-' + [guid]::NewGuid().ToString('N')
    if (Test-Path -LiteralPath "$env:LOCALAPPDATA\app.stitchos.$run") { throw 'Profile already exists' }
    $dir = (New-Item -ItemType Directory -Path (Join-Path $PWD ".tools\$run")).FullName
    Write-Output "Evidence: $dir"
    Add-Type -AssemblyName System.Drawing
    if ($Background) {
        $ring = [Drawing.Bitmap]::new(9,9)
        $g = [Drawing.Graphics]::FromImage($ring)
        try {
            $g.Clear([Drawing.Color]::White)
            $g.FillRectangle([Drawing.Brushes]::Black,2,2,5,5)
            $g.FillRectangle([Drawing.Brushes]::White,3,3,3,3)
            $ring.Save("$dir\ring.png",[Drawing.Imaging.ImageFormat]::Png)
        } finally { $g.Dispose(); $ring.Dispose() }
    }
    $logo = [Drawing.Bitmap]::new(1200,600)
    $g = [Drawing.Graphics]::FromImage($logo)
    $g.SmoothingMode = 'AntiAlias'
    $wing = [Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(29,211,187))
    $sun = [Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(255,108,70))
    try {
        $g.FillEllipse($sun,517,52,166,166)
        # Mirrored wings frame the tracing stripe from x=400 to 800.
        foreach ($side in 1,-1) {
            $g.ResetTransform()
            $g.TranslateTransform(600,300)
            $g.ScaleTransform($side,1)
            $g.FillPolygon($wing,[Drawing.Point[]]@('40,-45','530,-207','440,-78','232,-28'))
            $g.FillPolygon($wing,[Drawing.Point[]]@('235,6','416,-38','341,55','52,176'))
            $g.FillPolygon($sun,[Drawing.Point[]]@('0,140','0,56','128,56'))
        }
        $g.ResetTransform()
        $g.FillRectangle($wing,400,290,400,20)
        $logo.Save("$dir\flight.png",[Drawing.Imaging.ImageFormat]::Png)
    } finally { $wing.Dispose(); $sun.Dispose(); $g.Dispose(); $logo.Dispose() }

    $portrait = [Drawing.Bitmap]::new(600,1200)
    $g = [Drawing.Graphics]::FromImage($portrait)
    $stream = [IO.MemoryStream]::new()
    try {
        $g.Clear([Drawing.Color]::Navy)
        $g.FillRectangle([Drawing.Brushes]::OrangeRed,0,0,200,300)
        $portrait.Save($stream,[Drawing.Imaging.ImageFormat]::Jpeg)
        $jpeg = $stream.ToArray()
        # APP1 / Exif / little-endian TIFF orientation 6, clockwise.
        $exif = [byte[]](255,225,0,34,69,120,105,102,0,0,73,73,42,0,8,0,0,0,1,0,18,1,3,0,1,0,0,0,6,0,0,0,0,0,0,0)
        [IO.File]::WriteAllBytes("$dir\oriented.jpg",($jpeg[0..1] + $exif + $jpeg[2..($jpeg.Length-1)]))
        if ($Transform -or $Enhance -or $Noise -or $Background -or $palette) {
            if ($Enhance -or $Noise -or $Background -or $palette) {
                # A muted geometric sample with an asymmetric orange landmark.
                $g.SmoothingMode = 'AntiAlias'
                $g.FillRectangle([Drawing.Brushes]::DarkSlateGray,0,300,600,900)
                $g.FillRectangle([Drawing.Brushes]::DarkSlateGray,200,0,400,300)
                $g.TranslateTransform(300,570)
                for ($i=0;$i -lt 12;$i++) {
                    $g.RotateTransform(30)
                    $g.FillEllipse([Drawing.Brushes]::CadetBlue,-57,-271,114,240)
                    $g.FillEllipse([Drawing.Brushes]::LightSalmon,-38,-217,76,175)
                }
                $g.FillEllipse([Drawing.Brushes]::MidnightBlue,-111,-111,222,222)
                $g.FillEllipse([Drawing.Brushes]::Goldenrod,-70,-70,140,140)
                $g.ResetTransform()
            }
            $large = [Drawing.Bitmap]::new($portrait,1200,2400)
            $buffer = [IO.MemoryStream]::new()
            try {
                if ($palette) { $large.Save($buffer,[Drawing.Imaging.ImageFormat]::Jpeg) }
                if ($Noise -or $Background -or $palette) {
                    $random = [Random]::new(35)
                    for ($i=0;$i -lt 100000;$i++) {
                        $large.SetPixel($random.Next(1200),$random.Next(400,2400),[Drawing.Color]::White)
                    }
                    $limit = [Drawing.Bitmap]::new($large,2048,4096)
                    try { $limit.Save("$dir\limit.jpg",[Drawing.Imaging.ImageFormat]::Jpeg) }
                    finally { $limit.Dispose() }
                }
                if (!$palette) { $large.Save($buffer,[Drawing.Imaging.ImageFormat]::Jpeg) }
                $bytes = $buffer.ToArray()
                [IO.File]::WriteAllBytes("$dir\large.jpg",($bytes[0..1] + $exif + $bytes[2..($bytes.Length-1)]))
            } finally { $buffer.Dispose(); $large.Dispose() }
        }
        [IO.File]::WriteAllBytes("$dir\broken.png",$jpeg[0..100])
    } finally { $stream.Dispose(); $g.Dispose(); $portrait.Dispose() }
    if ($Trace) {
        # Hard edges, so every corner lies on a known pixel.
        $corners = [Drawing.Bitmap]::new(60,40)
        $g = [Drawing.Graphics]::FromImage($corners)
        $cream = [Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(244,239,226))
        try {
            $g.Clear($cream.Color)
            $g.FillRectangle([Drawing.Brushes]::Navy,10,5,20,25)
            $g.FillRectangle([Drawing.Brushes]::Navy,30,20,15,10)
            $g.FillRectangle($cream,14,9,4,4)
            $g.FillRectangle([Drawing.Brushes]::OrangeRed,48,4,4,4)
            $g.FillRectangle([Drawing.Brushes]::LightSeaGreen,48,32,4,4)
            $corners.Save("$dir\corners.png",[Drawing.Imaging.ImageFormat]::Png)
        } finally { $cream.Dispose(); $g.Dispose(); $corners.Dispose() }
        # Soft edges on a transparent background, as logos are often exported.
        # Black stays one color however GDI+ rounds the faint pixels.
        $soft = [Drawing.Bitmap]::new(200,120)
        $g = [Drawing.Graphics]::FromImage($soft)
        $g.SmoothingMode = 'AntiAlias'
        $pen = [Drawing.Pen]::new([Drawing.Color]::Black,8)
        try {
            $g.Clear([Drawing.Color]::Transparent)
            $g.DrawEllipse($pen,[Drawing.RectangleF]::new(30.3,20.6,52,52))
            $g.FillRectangle([Drawing.Brushes]::Black,[Drawing.RectangleF]::new(120.3,20.4,40.5,60.3))
            # One missing pixel, which is no real opening.
            $soft.SetPixel(140,50,[Drawing.Color]::Transparent)
            $soft.Save("$dir\soft.png",[Drawing.Imaging.ImageFormat]::Png)
        } finally { $pen.Dispose(); $g.Dispose(); $soft.Dispose() }
        # The logo of defect P3-1 in docs/PHASE_03_E2E_REPORT.md.
        $flat = [Drawing.Bitmap]::new(1000,600)
        $g = [Drawing.Graphics]::FromImage($flat)
        $g.SmoothingMode = 'AntiAlias'
        $teal = [Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(29,211,187))
        $orange = [Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(255,108,70))
        try {
            $g.Clear([Drawing.Color]::FromArgb(244,239,226))
            $g.FillRectangle($teal,[Drawing.RectangleF]::new(200.3,150.4,500.3,300.3))
            $g.FillRectangle([Drawing.Brushes]::Navy,[Drawing.RectangleF]::new(60.3,200.4,80.3,200))
            $g.FillEllipse($orange,760,210,180,180)
            $flat.Save("$dir\logo.png",[Drawing.Imaging.ImageFormat]::Png)
        } finally { $orange.Dispose(); $teal.Dispose(); $g.Dispose(); $flat.Dispose() }
    }
    if ($Combined -or $Trace) {
        # A scan with a dark border, three colors, a thin line and isolated specks.
        $scan = [Drawing.Bitmap]::new(2000,1200)
        $g = [Drawing.Graphics]::FromImage($scan)
        $cream = [Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(244,239,226))
        $teal = [Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(29,211,187))
        $orange = [Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(255,108,70))
        $stream = [IO.MemoryStream]::new()
        try {
            $g.Clear([Drawing.Color]::DimGray)
            $g.FillRectangle($cream,150,80,1850,1120)
            $g.FillRectangle($teal,500,400,1000,500)
            $g.FillRectangle([Drawing.Brushes]::Navy,250,500,150,300)
            $g.FillEllipse($orange,1590,520,260,260)
            $g.FillRectangle([Drawing.Brushes]::Navy,500,650,1000,3)
            $random = [Random]::new(310)
            for ($i=0;$i -lt 10000;$i++) {
                $color = if ($i % 2) { [Drawing.Color]::White } else { [Drawing.Color]::Black }
                $scan.SetPixel($random.Next(2000),$random.Next(1200),$color)
            }
            # Store it turned, so orientation 6 restores 2000 x 1200.
            $scan.RotateFlip([Drawing.RotateFlipType]::Rotate270FlipNone)
            $scan.Save($stream,[Drawing.Imaging.ImageFormat]::Jpeg)
            $bytes = $stream.ToArray()
            [IO.File]::WriteAllBytes("$dir\combined.jpg",($bytes[0..1] + $exif + $bytes[2..($bytes.Length-1)]))
            $limit = [Drawing.Bitmap]::new($scan,2048,4096)
            try {
                for ($i=0;$i -lt 100000;$i++) {
                    $limit.SetPixel($random.Next(2048),$random.Next(4096),[Drawing.Color]::White)
                }
                $limit.Save("$dir\limit.jpg",[Drawing.Imaging.ImageFormat]::Jpeg)
            } finally { $limit.Dispose() }
        } finally { $stream.Dispose(); $orange.Dispose(); $teal.Dispose(); $cream.Dispose(); $g.Dispose(); $scan.Dispose() }
    }
    $oversized = [IO.File]::Open("$dir\oversized.png",'CreateNew','Write','None')
    try { $oversized.SetLength(8MB + 1) } finally { $oversized.Dispose() }

    & .\tests\desktop.ps1 -Evidence $dir -Audit reference -Viewer
    if ($Combined) {
        $hash = (Get-FileHash -LiteralPath "$dir\combined.jpg").Hash
        & .\tests\desktop.ps1 -Evidence $dir -Audit combined -Viewer
        if ((Get-FileHash -LiteralPath "$dir\combined.jpg").Hash -ne $hash) { throw 'Original image changed' }
        # The project must carry the image on its own after the restart.
        Rename-Item -LiteralPath "$dir\combined.jpg" -NewName original.jpg
        & .\tests\desktop.ps1 -Evidence $dir -Audit combinedrecover -Viewer
        & .\tests\desktop.ps1 -Evidence $dir -Audit combinedlimit -Viewer
    }
    if ($Trace) { & .\tests\desktop.ps1 -Evidence $dir -Audit trace -Viewer }
    if ($Versions) {
        foreach ($n in 1..9) { Copy-Item -LiteralPath (Join-Path $Versions "v$n.stitchos") -Destination $dir }
        & .\tests\desktop.ps1 -Evidence $dir -Audit versions -Viewer
    }
    if ($Quantize -or $Separate) {
        $stage = if ($Separate) { 'separate' } else { 'quantize' }
        & .\tests\desktop.ps1 -Evidence $dir -Audit $stage -Viewer
        Remove-Item -LiteralPath "$dir\large.jpg"
        & .\tests\desktop.ps1 -Evidence $dir -Audit "$($stage)recover" -Viewer
    }
    if ($Background) {
        & .\tests\desktop.ps1 -Evidence $dir -Audit background -Viewer
        Remove-Item -LiteralPath "$dir\ring.png"
        & .\tests\desktop.ps1 -Evidence $dir -Audit backgroundrecover -Viewer
    }
    if ($Noise) {
        & .\tests\desktop.ps1 -Evidence $dir -Audit noise -Viewer
        Remove-Item -LiteralPath "$dir\large.jpg"
        & .\tests\desktop.ps1 -Evidence $dir -Audit noiserecover -Viewer
    }
    if ($Enhance) {
        & .\tests\desktop.ps1 -Evidence $dir -Audit enhance -Viewer
        Remove-Item -LiteralPath "$dir\large.jpg"
        & .\tests\desktop.ps1 -Evidence $dir -Audit enhancerecover -Viewer
    }
    if ($Transform) {
        & .\tests\desktop.ps1 -Evidence $dir -Audit imageedit -Viewer
        Remove-Item -LiteralPath "$dir\large.jpg"
        & .\tests\desktop.ps1 -Evidence $dir -Audit imagerecover -Viewer
    }
    if ($Portable) {
        & .\tests\desktop.ps1 -Evidence $dir -Audit embed -Viewer
        & .\tests\desktop.ps1 -Evidence $dir -Audit boundary -Viewer
        $run = 'reference-' + [guid]::NewGuid().ToString('N')
        if (Test-Path -LiteralPath "$env:LOCALAPPDATA\app.stitchos.$run") { throw 'Profile already exists' }
        $moved = (New-Item -ItemType Directory -Path (Join-Path $PWD ".tools\$run")).FullName
        Write-Output "Relaunch: $moved"
        foreach ($name in 'logo','photo','plain','hidden-logo') {
            Move-Item -LiteralPath "$dir\$name.stitchos" -Destination $moved
        }
        Copy-Item -LiteralPath "$dir\visible.dst","$dir\visible.txt" -Destination $moved
        Remove-Item -LiteralPath "$dir\flight.png","$dir\oriented.jpg"
        & .\tests\desktop.ps1 -Evidence $moved -Audit portable -Viewer
        & .\tests\desktop.ps1 -Evidence $moved -Audit draft -Viewer
    }
    Push-Location backend
    try {
        # New blank designs tie in (5, 0) and off (195, 200) around the eight pitch stitches.
        & .\.venv\Scripts\python.exe -c "from tests.test_phase01 import raw_records,pe; from pathlib import Path; import sys; r=raw_records(Path(sys.argv[1]).read_bytes()); print(r); assert r==[(x,0,pe.STITCH) for x in [5,0,*range(25,201,25),195,200]]+[(200,0,pe.END)]" "$dir\visible.dst"
        if ($LASTEXITCODE) { throw 'Unexpected DST movements' }
        if ($Combined) {
            & .\.venv\Scripts\python.exe -m benchmarks.phase03 $dir
            if ($LASTEXITCODE) { throw 'Combined DST mismatch' }
        }
        if ($Enhance) {
            & .\.venv\Scripts\python.exe -c "from tests.test_phase01 import raw_records; from pathlib import Path; import sys; d=Path(sys.argv[1]); baseline=raw_records((d/'visible.dst').read_bytes()); assert all(raw_records((d/name).read_bytes())==baseline for name in ['enhanced.dst','restored-enhanced.dst']); print('Enhanced JPEG matched before and after restart.')" $dir
            if ($LASTEXITCODE) { throw 'Enhanced DST mismatch' }
        }
        if ($Transform) {
            & .\.venv\Scripts\python.exe -c "from tests.test_phase01 import raw_records; from pathlib import Path; import sys; d=Path(sys.argv[1]); baseline=raw_records((d/'visible.dst').read_bytes()); assert all(raw_records((d/name).read_bytes())==baseline for name in ['transformed.dst','photo-edit.dst','reopened-logo.dst','reopened-photo.dst']); print('Transformed PNG and EXIF JPEG movements matched the trace before and after reopening.')" $dir
            if ($LASTEXITCODE) { throw 'Transformed DST mismatch' }
        }
        if ($Portable) {
            & .\.venv\Scripts\python.exe -c "from tests.test_phase01 import raw_records; from pathlib import Path; import sys; a,b=map(Path,sys.argv[1:]); paths=[a/'logo.dst',a/'photo.dst',b/'logo-restored.dst',b/'photo-restored.dst']; expected=raw_records((a/'visible.dst').read_bytes()); assert all(raw_records(p.read_bytes())==expected for p in paths); print('PNG and JPEG decoded targets matched before and after moving.')" $dir $moved
            if ($LASTEXITCODE) { throw 'Portable DST mismatch' }
        }
    } finally { Pop-Location }
} finally { Pop-Location }
