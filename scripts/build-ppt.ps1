param(
    [Parameter(Mandatory)][string]$OutputPath,
    [string]$PdfPath,
    [string]$PreviewPath,
    [string]$SourcePath
)

$ErrorActionPreference = 'Stop'
$Root = $PSScriptRoot
$PhotoRoot = Join-Path (Split-Path -Parent $Root) '真实图片素材与来源'
$Slides = Get-Content -LiteralPath "$Root/slides.json" -Raw -Encoding UTF8 | ConvertFrom-Json
$Speech = Get-Content -LiteralPath "$Root/speech.json" -Raw -Encoding UTF8 | ConvertFrom-Json
$Evidence = Get-Content -LiteralPath "$Root/ppt-sources.json" -Raw -Encoding UTF8 | ConvertFrom-Json
$UsedPhotos = [ordered]@{}
$SlidePhotos = [System.Collections.Generic.List[string]]::new()
$TextBoxes = [System.Collections.Generic.List[object]]::new()

function Convert-Color([string]$Hex) {
    return [Convert]::ToInt32(($Hex.Substring(4, 2) + $Hex.Substring(2, 2) + $Hex.Substring(0, 2)), 16)
}

$C = @{
    Deep = '861826'; Red = 'BF2634'
    Gold = 'B68B4E'; LightGold = 'FFE3A8'; Pale = 'F6E5D6'; Paper = 'FFF8ED'; Cream = 'F9EFE3'
    Ink = '282322'; Muted = '66514A'; Rule = 'E1C9A8'; White = 'FFFCF6'
}
$BodyFont = 'DengXian'
$TitleFont = 'STZhongsong'

function Set-Fill($Shape, [string]$Color) {
    if (!$Color) { $Shape.Fill.Visible = 0; return }
    $Shape.Fill.Solid()
    $Shape.Fill.ForeColor.RGB = Convert-Color $Color
}

function Add-Box($Slide, $X, $Y, $W, $H, [string]$Fill, [string]$Border = '', [string]$Name = '色块', [int]$Kind = 1) {
    $shape = $Slide.Shapes.AddShape($Kind, [single]$X, [single]$Y, [single]$W, [single]$H)
    $shape.Name = $Name
    if ($Kind -eq 5) { $shape.Adjustments.Item(1) = [single][Math]::Min(0.19, 10 / [Math]::Min($W, $H)) }
    Set-Fill $shape $Fill
    if ($Border) {
        $shape.Line.ForeColor.RGB = Convert-Color $Border
        $shape.Line.Weight = 0.8
    } else { $shape.Line.Visible = 0 }
}

function Add-Rule($Slide, $X1, $Y1, $X2, $Y2, [string]$Color = $C.Gold, $Weight = 1, [bool]$Arrow = $false) {
    $shape = $Slide.Shapes.AddConnector(1, [single]$X1, [single]$Y1, [single]$X2, [single]$Y2)
    $shape.Name = '连接线'
    $shape.Line.ForeColor.RGB = Convert-Color $Color
    $shape.Line.Weight = [single]$Weight
    if ($Arrow) { $shape.Line.EndArrowheadStyle = 3 }
}

function Add-Text($Slide, [string]$Text, $X, $Y, $W, $H, $Size = 18, [string]$Color = $C.Ink,
        [switch]$Bold, [switch]$Serif, [int]$Align = 1, [switch]$Middle, [string]$Role = '', [string]$Link = '', [switch]$SingleLine) {
    $shape = $Slide.Shapes.AddTextbox(1, [single]$X, [single]$Y, [single]$W, [single]$H)
    $shape.Name = if ($Role) { $Role } else { ($Text -split '[\r\n]')[0] }
    $frame = $shape.TextFrame2
    $frame.AutoSize = 0
    $frame.WordWrap = $(if ($SingleLine) { 0 } else { -1 })
    $frame.MarginLeft = 0
    $frame.MarginRight = 0
    $frame.MarginTop = 0
    $frame.MarginBottom = 0
    if ($Middle) { $frame.VerticalAnchor = 3 }
    $range = $frame.TextRange
    $range.Text = $Text.Replace([char]10, [char]11)
    $font = if ($Serif) { $TitleFont } else { $BodyFont }
    $range.Font.Name = $font
    $range.Font.NameFarEast = $font
    $range.Font.Size = [single]$Size
    $range.Font.Fill.ForeColor.RGB = Convert-Color $Color
    $range.Font.Bold = $(if ($Bold) { -1 } else { 0 })
    $range.ParagraphFormat.Alignment = $Align
    $range.ParagraphFormat.SpaceAfter = 0
    $range.ParagraphFormat.SpaceBefore = 0
    $range.ParagraphFormat.SpaceWithin = [single]1.11
    $shape.TextFrame.TextRange.ParagraphFormat.FarEastLineBreakControl = -1
    if ($Link) {
        $action = $shape.ActionSettings.Item(1)
        $action.Action = 7
        $action.Hyperlink.Address = $Link
    }
    $TextBoxes.Add(@{ Page = $Slide.SlideIndex; Shape = $shape; Height = $H; Width = $W })
}

function Add-Caption($Slide, [string]$Caption, $X, $Y, $W) {
    Add-Text $Slide $Caption ($X+1) $Y ($W-2) 20 12.5 $C.Muted -Middle -SingleLine -Role '图注'
}

function Add-Photo($Slide, [string]$Key, $X, $Y, $W, $H, [string]$Caption = '', $FocusX = 0.5, $FocusY = 0.5,
        [switch]$Fit, [switch]$Bleed) {
    $photo = $Evidence.photos.$Key
    if (!$photo) { throw "Missing photo credit for $Key" }
    if ($UsedPhotos.Contains($Key)) { throw "Photo used more than once: $Key" }
    $file = Join-Path $PhotoRoot $photo.file
    if (!$Bleed) {
        Add-Box $Slide $X $Y $W $H $C.White $C.Rule '照片衬底' 5
        $X += 4
        $Y += 4
        $W -= 8
        $H -= 8
    }
    if ($Caption) { $H -= 22 }
    $shape = $Slide.Shapes.AddPicture($file, 0, -1, [single]$X, [single]$Y, [single]-1, [single]-1)
    $shape.Name = "照片｜$($photo.label)"
    $shape.AlternativeText = $photo.label
    $sourceW = $shape.Width
    $sourceH = $shape.Height
    $scale = if ($Fit) { [Math]::Min($W / $sourceW, $H / $sourceH) } else { [Math]::Max($W / $sourceW, $H / $sourceH) }
    $crop = $shape.PictureFormat.Crop
    $crop.PictureWidth = [single]($scale * $sourceW)
    $crop.PictureHeight = [single]($scale * $sourceH)
    $frameWidth = if ($Fit) { $crop.PictureWidth } else { $W }
    $frameHeight = if ($Fit) { $crop.PictureHeight } else { $H }
    $crop.ShapeWidth = [single]$frameWidth
    $crop.ShapeHeight = [single]$frameHeight
    $crop.PictureOffsetX = [single][Math]::Max(0, $crop.PictureWidth - $frameWidth) * (0.5 - $FocusX)
    $crop.PictureOffsetY = [single][Math]::Max(0, $crop.PictureHeight - $frameHeight) * (0.5 - $FocusY)
    $crop.ShapeLeft = [single]($X + ($W - $frameWidth) / 2)
    $crop.ShapeTop = [single]($Y + ($H - $frameHeight) / 2)
    if ($Caption) {
        Add-Caption $Slide $Caption $X ($Y + $H + 1) $W
    }
    if (!$UsedPhotos.Contains($Key)) {
        $UsedPhotos[$Key] = [System.Collections.Generic.List[int]]::new()
    }
    if (!$UsedPhotos[$Key].Contains($Slide.SlideIndex)) {
        $UsedPhotos[$Key].Add($Slide.SlideIndex)
    }
    if (!$SlidePhotos.Contains($Key)) { $SlidePhotos.Add($Key) }
}


function Add-Folio($Slide, [int]$Page, [switch]$Dark) {
    if ($Page -eq 1) { return }
    $fg = if ($Dark) { $C.LightGold } else { $C.Deep }
    Add-Text $Slide ('{0:00}' -f $Page) 894 512 38 20 14 $fg -Serif -Align 3 -Middle -Role '页码'
}

function Add-Header($Slide, $Data, [switch]$Dark) {
    $paper = if ($Dark) { 'mao-red.jpg' } else { 'mao-paper.jpg' }
    $Slide.FollowMasterBackground = 0
    $Slide.Background.Fill.UserPicture((Join-Path "$Root/assets" $paper))
    if ($Dark) { return }
    Add-Box $Slide 28 22 44 3 $C.Red '' '题头标线'
    $titleSize = if ($Data.title.Length -gt 19) { 34 } else { 37 }
    Add-Text $Slide $Data.title 26 32 907 48 $titleSize $C.Deep -Serif -Bold -Middle -SingleLine -Role 'Title'
    Add-Text $Slide $Data.lead 29 83 901 24 16.5 $C.Muted -Middle -SingleLine -Role 'Subtitle'
}

function Add-Band($Slide, [string]$Text, $Y = 470, $Size = 16.5) {
    Add-Rule $Slide 27 $Y 933 $Y $C.Rule .85
    Add-Box $Slide 27 $Y 44 2 $C.Red '' '结论标线'
    Add-Text $Slide $Text 28 ($Y+7) 905 25 $Size $C.Deep -Bold -Middle -SingleLine -Role '研读结论'
}

function Add-Panel($Slide, [string]$Title, [string]$Body, $X, $Y, $W, $H,
        $BodySize = 18, $HeadSize = 20, [switch]$FullBar) {
    if ($FullBar) {
        Add-Box $Slide $X $Y $W $H $C.White $C.Rule '内容底框' 5
    }
    Add-Text $Slide $Title ($X+11) ($Y+3) ($W-22) 30 $HeadSize $C.Deep -Bold -Serif -Middle -SingleLine -Role 'Panel heading'
    Add-Text $Slide $Body ($X+11) ($Y+38) ($W-22) ($H-39) $BodySize $C.Ink
}


function Add-Notes($Slide, $Data, [int]$Index) {
    $from = if ($Index -eq 0) { '00:00' } else { $Slides[$Index-1].end }
    $spoken = $Speech.ppt[$Index]
    $labels = @("时间 $from—$($Data.end)", $spoken)
    $labels += @('', '', '文献与数据来源')
    foreach ($key in $Data.src) {
        $entry = $Evidence.documents.$key
        if (!$entry) { throw "Missing document credit for $key" }
        $labels += "$($entry[0])　$($entry[1])"
    }
    if ($SlidePhotos.Count) {
        $labels += @('', '照片与文献图像')
        foreach ($key in $SlidePhotos) {
            $photo = $Evidence.photos.$key
            $entry = $Evidence.documents.($photo.source)
            $labels += "$($photo.label)　$($entry[0])　$($entry[1])"
            if ($photo.url) { $labels += "图像原址　$($photo.url)" }
        }
    }
    $labels += @('', '背景纹理取自用户提供的《毛概汇报.pptx》，作色彩适配。东北大学《习近平新时代中国特色社会主义思想概论》课程汇报。')
    if ($Index -eq 21) { $labels += @('', '数字研读书　https://2711944586.github.io/xg/') }
    $notesBody = $null
    foreach ($shape in $Slide.NotesPage.Shapes) {
        if ($shape.Type -eq 14 -and $shape.PlaceholderFormat.Type -eq 2) { $notesBody = $shape; break }
    }
    if (!$notesBody) { throw "No notes placeholder on slide $($Index+1)" }
    $notesBody.TextFrame.TextRange.Text = $labels -join "`r"
}

function Add-NativeTable($Slide, $Headers, $Rows, [double[]]$Widths, $X, $Y, [double[]]$Heights) {
    $W = ($Widths | Measure-Object -Sum).Sum
    $H = ($Heights | Measure-Object -Sum).Sum
    $shape = $Slide.Shapes.AddTable(($Rows.Count + 1), $Headers.Count, $X, $Y, $W, $H)
    $shape.Name = '教材原生对照表'
    $table = $shape.Table
    $table.FirstRow = 0
    $table.HorizBanding = 0
    for ($col = 1; $col -le $Headers.Count; $col++) { $table.Columns.Item($col).Width = $Widths[$col-1] }
    for ($row = 1; $row -le $Rows.Count+1; $row++) {
        for ($col = 1; $col -le $Headers.Count; $col++) {
            $cell = $table.Cell($row, $col)
            $txt = if ($row -eq 1) { $Headers[$col-1] } else { $Rows[$row-2][$col-1] }
            $fill = if ($row -eq 1) { $C.Deep } elseif ($row % 2 -eq 0) { $C.Cream } else { $C.White }
            Set-Fill $cell.Shape $fill
            for ($edge = 1; $edge -le 4; $edge++) {
                $line = $cell.Borders.Item($edge)
                $line.ForeColor.RGB = Convert-Color $C.Rule
                $line.Weight = 0.75
            }
            $tf = $cell.Shape.TextFrame2
            $tf.MarginLeft = 8
            $tf.MarginRight = 8
            $tf.MarginTop = 4
            $tf.MarginBottom = 4
            $tf.VerticalAnchor = 3
            $tr = $tf.TextRange
            $tr.Text = $txt.Replace([char]10, [char]11)
            $tr.Font.Name = $BodyFont
            $tr.Font.NameFarEast = $BodyFont
            $tr.Font.Size = [single]$(if ($row -eq 1) { 17 } else { 15 })
            $tr.Font.Bold = $(if ($row -eq 1 -or $col -eq 1) { -1 } else { 0 })
            $tr.Font.Fill.ForeColor.RGB = Convert-Color $(if ($row -eq 1) { $C.White } else { $C.Ink })
            $tr.ParagraphFormat.SpaceAfter = 0
            $tr.ParagraphFormat.SpaceWithin = 1
        }
        $table.Rows.Item($row).Height = $Heights[$row-1]
    }
}

function Draw-Slide($s, $d, [int]$page) {
    if ($page -in @(1, 22)) { Add-Header $s $d -Dark }
    else { Add-Header $s $d }
    switch ($page) {
        1 {

            Add-Rule $s 36 42 139 42 $C.LightGold 1.4
            Add-Text $s $d.title 34 58 894 95 73 $C.LightGold -Serif -Bold -Middle -SingleLine -Role 'Title'
            Add-Text $s $d.lead 40 154 870 39 24 $C.White -Serif -Middle -SingleLine -Role 'Subtitle'
            Add-Photo $s 'plaza' 0 199 960 299 '' .50 1 -Bleed
            Add-Rule $s 0 199 960 199 $C.LightGold .8
            Add-Text $s '2021年7月1日 · 北京天安门广场' 40 503 880 25 13.5 $C.White -Middle -SingleLine -Role '图注'
        }
        2 {

            Add-Photo $s 'square' 27 119 420 333 '2021年7月1日，庆祝大会现场讲话' .48 .38
            Add-Rule $s 473 142 473 425 $C.Gold 1.4 $true
            for ($j=0; $j -lt 2; $j++) {
                $r=$d.rows[$j]; $y=119+164*$j
                Add-Box $s 468 ($y+19) 10 10 $C.Paper $C.Red '奋斗目标节点' 9
                Add-Text $s $r[0] 495 ($y+9) 432 26 16 $C.Red -Bold -Middle
                Add-Text $s $r[1] 493 ($y+43) 438 36 25 $C.Deep -Serif -Bold -Middle -SingleLine -Role 'Panel heading'
                Add-Text $s $r[2] 496 ($y+86) 435 73 19.5 $C.Ink
            }
            Add-Band $s $d.close
        }
        3 {
            Add-Photo $s 'centenary-crowd' 28 121 309 334 '百年庆祝大会现场，新华社殷刚摄' .53 .60
            Add-Rule $s 362 142 362 441 $C.Gold 1.5 $true
            for ($j=0; $j -lt 4; $j++) {
                $r=$d.rows[$j]; $y=121+83*$j
                Add-Box $s 357 ($y+10) 10 10 $C.Deep '' '论证节点' 9
                Add-Text $s $r[1] 386 $y 541 30 21 $C.Deep -Serif -Bold -Middle -Role 'Panel heading'
                Add-Text $s $r[2] 388 ($y+32) 539 48 18.5 $C.Ink
            }
            Add-Band $s $d.close
        }
        4 {
            Add-Photo $s 'may-fourth' 28 122 233 160 '1919年，北京学生讲演' .45 .58
            Add-Photo $s 'new-youth' 272 122 113 160 '《新青年》' .50 .55 -Fit
            Add-Photo $s 'archive-left' 28 294 172 161 '上海一大会址今景' .44 .44
            Add-Photo $s 'redboat-exterior' 211 294 174 161 '嘉兴南湖红船今景' .48 .76
            for ($j=0; $j -lt 3; $j++) {
                $r=$d.rows[$j]
                Add-Panel $s $r[0] $r[1] 403 (120+112*$j) 529 107 19 21
            }
            Add-Band $s $d.close
        }
        5 {
            $keys=@('nanjing-1949','faw-1956','bund-1990','daxing-terminal')
            $caps=@('1949年，南京总统府','1956年，一汽首批汽车出厂','1990年，上海外滩','2024年，北京大兴机场')
            $titles=@('新民主主义革命',('社会主义革命'+[char]13+'和建设'),('改革开放和社会主义'+[char]13+'现代化建设'),('新时代'+[char]13+'中国特色社会主义'))
            for ($j=0; $j -lt 4; $j++) {
                $r=$d.rows[$j]; $x=27+229*$j
                Add-Box $s $x 118 219 341 $C.White $C.Rule '阶段底框' 5
                Add-Photo $s $keys[$j] ($x+6) 125 207 121 $caps[$j] .5 .49
                Add-Text $s $titles[$j] ($x+12) 249 196 52 19 $C.Deep -Serif -Bold -Middle -Role 'Panel heading'
                for ($k=0;$k -lt 3;$k++) {
                    $labels=@('任务','成果','承接'); $y=305+49*$k
                    Add-Rule $s ($x+11) $y ($x+208) $y $C.Rule .65
                    Add-Text $s $labels[$k] ($x+12) ($y+3) 36 42 14 $C.Deep -Bold -Middle
                    Add-Text $s $r[$k+1] ($x+50) ($y+3) 158 43 16 $C.Ink -Middle
                }
            }
            Add-Band $s $d.close
        }
        6 {
            Add-Rule $s 160 130 160 445 $C.Deep 1.7 $true
            for ($j = 0; $j -lt 3; $j++) {
                $r = $d.rows[$j]; $y = 120 + $j*111
                Add-Box $s 27 ($y+39) 113 37 $C.Deep $C.Gold '年份色块' 5
                Add-Text $s $r[0] 29 ($y+41) 109 32 15.5 $C.White -Bold -Align 2 -Middle
                Add-Box $s 154 ($y+52) 12 12 $C.Paper $C.Deep '时间轴节点' 9
                Add-Panel $s $r[1] $r[2] 181 $y 431 106 17.5 19
            }
            Add-Photo $s 'archive-interior' 632 120 301 153 '上海中共一大会址室内陈设' 0.45 0.47
            Add-Photo $s 'found2' 632 283 301 163 '1949年10月1日，开国大典现场'
            Add-Band $s $d.close
        }
        7 {

            $keys=@('constitution','anshan','dam','power')
            $caps=@('1954年，首部宪法通过','1953年，鞍钢建设','刘家峡水电站施工','1961年，上海电机厂')
            for ($j=0;$j -lt 4;$j++) { Add-Photo $s $keys[$j] (27+$j*229) 119 219 174 $caps[$j] .50 .49 }
            for ($j=0;$j -lt 3;$j++) {
                $r=$d.rows[$j]; $x=27+306*$j
                if ($j -gt 0) { Add-Rule $s ($x-7) 310 ($x-7) 448 $C.Rule .9 }
                Add-Panel $s $r[0] $r[1] $x 309 294 143 19.5 23
            }
            Add-Band $s $d.close
        }
        8 {
            Add-Photo $s 'reform' 27 121 233 160 '1978年，十一届三中全会' .46 .44
            Add-Photo $s 'contract' 272 121 190 160 '小岗村“大包干”契约' .50 .59 -Fit
            Add-Photo $s 'land-title' 27 293 233 162 '2015年，小岗村土地确权' .55 .50
            Add-Photo $s 'yangshan' 272 293 190 162 '2017年，上海洋山港' .54 .64
            for ($j=0; $j -lt 3; $j++) {
                $r=$d.rows[$j]
                Add-Panel $s $r[0] $r[1] 478 (120+112*$j) 455 112 18 21
            }
            Add-Band $s $d.close
        }
        9 {

            Add-Box $s 27 117 906 117 $C.White $C.Rule '脱贫成效数据框' 5
            for ($j = 0; $j -lt 3; $j++) {
                $x = 28 + 301*$j
                if ($j -gt 0) { Add-Rule $s $x 136 $x 214 $C.Rule }
                Add-Text $s $d.rows[$j][0] ($x+8) 126 285 58 45 $C.Deep -Bold -Serif -Align 2 -Middle -SingleLine -Role '原生数据'
                Add-Text $s $d.rows[$j][1] ($x+8) 187 285 33 20 $C.Ink -Align 2 -Middle -SingleLine
            }
            Add-Photo $s 'poverty-water' 27 248 294 206 '甘肃东乡县和平村供水入户' .46 .51
            Add-Photo $s 'poverty-community' 333 248 294 206 '云南泸水维拉坝珠海社区' .51 .55
            Add-Photo $s 'poverty-workshop' 639 248 294 206 '云南泸水安置社区扶贫车间' .53 .49
            Add-Band $s $d.close
        }
        10 {

            Add-Photo $s 'manifesto' 27 119 281 175 '《共产党宣言》早期中文全译本' .49 .55
            Add-Photo $s 'oil-lamp' 27 305 104 149 '清油灯展品' .50 .62
            Add-Photo $s 'lamp-interior' 139 305 169 149 '井冈山八角楼内景' .49 .50
            for ($j=0;$j -lt 4;$j++) {
                $r=$d.rows[$j]; $y=119+85*$j
                if ($j -gt 0) { Add-Rule $s 330 $y 933 $y $C.Rule .8 }
                Add-Text $s $r[1] 332 ($y+7) 198 22 14.5 $C.Red -Bold -Middle -SingleLine
                Add-Text $s $r[0] 331 ($y+34) 204 32 19 $C.Deep -Serif -Bold -Middle -SingleLine -Role 'Panel heading'
                Add-Text $s $r[2] 548 ($y+10) 379 72 17.5 $C.Ink -Middle
            }
            Add-Band $s $d.close -Size 16
        }
        11 {

            Add-Text $s '讲话原文' 28 112 567 27 19 $C.Deep -Serif -Bold -Middle
            Add-Text $s '主题对应（本组研读）' 630 112 303 27 19 $C.Deep -Serif -Bold -Middle
            Add-Box $s 623 145 310 314 $C.Cream $C.Rule '研读关联背景' 5
            for ($j = 0; $j -lt 9; $j++) {
                $y = 144 + $j*35
                if ($j%2 -eq 0) { Add-Box $s 27 $y 575 35 $C.White '' '原文行底色' }
                Add-Text $s ('{0:00}' -f ($j+1)) 35 $y 40 35 17.5 $C.Red -Serif -Bold -Middle
                Add-Text $s ('必须'+$d.rows[$j]) 80 $y 519 35 18.5 $C.Ink -Middle -SingleLine
                Add-Rule $s 28 ($y+35) 602 ($y+35) $C.Rule .6
            }
            for ($j = 0; $j -lt $d.links.Count; $j++) {
                $r = $d.links[$j]; $y=151+$j*59
                if ($j -gt 0) { Add-Rule $s 638 $y 917 $y $C.Rule .7 }
                Add-Text $s $r[0] 640 ($y+3) 62 53 17 $C.Red -Bold -Middle
                Add-Text $s $r[1] 713 ($y+3) 207 53 18 $C.Ink -Bold -Middle -SingleLine
            }
            Add-Band $s $d.close -Size 16
        }
        12 {
            for ($j = 0; $j -lt 2; $j++) {
                $r=$d.rows[$j]
                $x = 27 + $j*316
                Add-Box $s $x 116 300 251 $C.White $C.Rule '论证底框' 5
                Add-Text $s $r[0] ($x+13) 127 271 21 14.5 $C.Red -Bold -Middle
                Add-Text $s $r[1] ($x+13) 152 273 35 24 $C.Deep -Serif -Bold -Middle -SingleLine -Role 'Panel heading'
                Add-Text $s $r[2] ($x+13) 191 273 85 18 $C.Ink
                $quote = if ($j -eq 0) { '“总揽全局、协调各方”' } else { '“勇于自我革命”' }
                Add-Rule $s ($x+13) 276 ($x+287) 276 $C.Rule
                Add-Text $s $quote ($x+13) 282 274 27 19 $C.Deep -Bold -Serif -Middle
                Add-Text $s $r[3] ($x+13) 314 275 49 16 $C.Muted
            }
            Add-Rule $s 178 380 178 413 $C.Gold 1.5
            Add-Rule $s 497 380 497 413 $C.Gold 1.5
            Add-Rule $s 178 413 497 413 $C.Gold 1.5
            Add-Box $s 242 396 193 44 $C.Deep $C.Gold '理论关联' 5
            Add-Text $s '履行长期领导责任' 247 397 183 41 18 $C.White -Bold -Align 2 -Middle
            Add-Photo $s 'party-museum' 666 121 267 328 '中国共产党历史展览馆' 0.51 0.56
            Add-Band $s $d.close -Size 16
        }
        13 {
            $keys=@('founding','workers','rural-school')
            $caps=@('1949年，开国大典群众','20世纪60年代初，大庆油田工人','2018年，小岗学校课堂')
            for ($j=0; $j -lt 3; $j++) {
                $x=27+306*$j; $r=$d.rows[$j]
                Add-Photo $s $keys[$j] $x 120 294 175 $caps[$j] .50 .50
                Add-Text $s $r[1] ($x+11) 301 262 23 14 $C.Muted -Middle
                Add-Panel $s $r[0] $r[2] $x 329 294 124 18.5 21 -FullBar
            }
            Add-Band $s $d.close
        }
        14 {
            Add-Box $s 126 116 389 40 $C.Deep '' '分支根节点'
            Add-Text $s '马克思主义基本原理' 129 117 383 37 22 $C.White -Bold -Align 2 -Middle
            Add-Rule $s 321 155 321 168
            Add-Rule $s 169 168 470 168
            Add-Rule $s 169 168 169 181 $C.Gold 1.1 $true
            Add-Rule $s 470 168 470 181 $C.Gold 1.1 $true
            Add-Panel $s $d.rows[0][0] $d.rows[0][1] 27 181 286 160 17.5 17 -FullBar
            Add-Panel $s $d.rows[1][0] $d.rows[1][1] 327 181 286 160 17.5 17 -FullBar
            Add-Panel $s $d.rows[2][0] $d.rows[2][1] 27 354 586 103 17.5 19
            Add-Photo $s 'culture' 627 120 306 158 '2023年，在中国国家版本馆考察' .58 .49
            Add-Photo $s 'heritage' 627 290 306 158 '2023年，三星堆文物修复馆' .51 .47
            Add-Band $s $d.close
        }
        15 {
            Add-Rule $s 27 139 932 139 $C.Deep 1.5 $true
            for ($j = 0; $j -lt 3; $j++) {
                $r=$d.rows[$j]
                $x=36+$j*301
                Add-Box $s ($x-9) 135 9 9 $C.Paper $C.Deep '文献时间节点' 9
                $body = $r[2]
                Add-Panel $s ($r[0]+'　'+$r[1]) $body $x 124 280 145 17 16 -FullBar
            }
            Add-Box $s 27 281 906 55 $C.Cream $C.Rule '现代化战略安排'
            Add-Text $s '战略节点' 34 284 116 48 18 $C.Deep -Bold -Align 2 -Middle
            Add-Rule $s 151 291 151 326 $C.Rule
            Add-Text $s '2035年' 166 284 104 48 22 $C.Deep -Serif -Bold -Middle
            Add-Text $s '基本实现社会主义现代化' 268 284 223 48 15.5 $C.Ink -Middle
            Add-Rule $s 506 291 506 326 $C.Rule
            Add-Text $s '本世纪中叶' 523 284 142 48 22 $C.Deep -Serif -Bold -Middle
            Add-Text $s '建成社会主义现代化强国' 669 284 248 48 15.5 $C.Ink -Middle
            Add-Photo $s 'shenzhen-futian' 27 347 446 103 '2025年，深圳福田中心区实景' 0.5 0.52
            Add-Photo $s 'fuxing' 486 347 447 103 '2025年，复兴号途经北京石景山南' 0.50 0.55
            Add-Band $s $d.close -Size 16
        }
        16 {
            for ($j = 0; $j -lt 3; $j++) {
                $r=$d.rows[$j]
                Add-Panel $s "$($r[0])　$($r[1])" $r[2] 27 (114+114*$j) 444 106 17.5 18
            }
            Add-Photo $s 'river' 489 121 140 155 '青藏高原综合科考' .50 .60
            Add-Photo $s 'research' 641 121 140 155 '2019年，南极科考' .51 .55
            Add-Photo $s 'longyangxia' 793 121 140 155 '龙羊峡光伏园区' .52 .58
            Add-Box $s 489 292 444 152 $C.White $C.Rule '发展和安全关系' 5
            Add-Text $s '发展' 507 316 109 47 32 $C.Deep -Bold -Align 2 -Middle
            Add-Text $s '安全' 806 316 109 47 32 $C.Deep -Bold -Align 2 -Middle
            Add-Rule $s 627 338 795 338 $C.Red 2 $true
            Add-Rule $s 795 370 627 370 $C.Gold 2 $true
            Add-Text $s '积累保障能力' 620 308 184 26 14.5 $C.Deep -Bold -Align 2 -Middle
            Add-Text $s '提供稳定条件' 620 378 184 27 14.5 $C.Deep -Bold -Align 2 -Middle
            Add-Band $s $d.close
        }
        17 {

            Add-Photo $s 'geneva' 27 119 150 239 '日内瓦万国宫演讲' .50 .50 -Fit
            Add-Text $s '2017年1月18日' 29 370 145 23 14.5 $C.Red -Bold -Middle -SingleLine
            Add-Text $s "共同构建`r人类命运共同体" 29 397 145 49 17 $C.Deep -Serif -Bold -Role '会议演讲题目'
            Add-Photo $s 'geneva-cooperation' 188 119 216 163 '中国向联合国日内瓦办事处赠礼' .50 .46
            Add-Photo $s 'bay-bridge' 188 294 216 160 '2025年，港珠澳大桥实景' .64 .55
            for ($j=0; $j -lt 3; $j++) {
                $r=$d.rows[$j]; $y=119+112*$j
                if ($j -gt 0) { Add-Rule $s 427 ($y-2) 933 ($y-2) $C.Rule .7 }
                Add-Text $s $r[0] 429 ($y+6) 119 26 14.5 $C.Red -Bold -Middle
                Add-Text $s $r[1] 549 $y 382 33 22 $C.Deep -Serif -Bold -Middle -SingleLine -Role 'Panel heading'
                Add-Text $s $r[2] 429 ($y+39) 498 70 18.5 $C.Ink
            }
            Add-Band $s $d.close
        }
        18 {
            Add-Photo $s 'textbook-cover' 27 121 140 185 '' .50 .50 -Fit
            Add-Text $s "2023年版统编教材`r高等教育出版社`r人民出版社" 27 323 140 69 14 $C.Deep -Align 2 -Role '图注'
            Add-NativeTable $s @('讲话要求','2023年版统编教材','对读的问题') $d.rows @(91,420,235) 187 119 @(36,50,53,35,54,53,59)
            Add-Band $s $d.close -Size 16
        }
        19 {
            $keys=@('ladder-overview','ladder-person','home','village-school')
            $caps=@('阿土列尔村，钢梯航拍','村民沿钢梯下山','昭觉南坪社区安置点','昭觉安置点学校')
            for ($j = 0; $j -lt 4; $j++) {
                Add-Photo $s $keys[$j] (27+$j*229) 119 219 190 $caps[$j] .53 .47
            }
            for ($j = 0; $j -lt 3; $j++) {
                $x=27+$j*306
                Add-Panel $s $d.rows[$j][0] $d.rows[$j][1] $x 323 294 132 18.5 21 -FullBar
            }
            Add-Band $s $d.close
        }
        20 {

            Add-Photo $s 'crossing' 27 119 329 183 '上海市盲童学校附近试点路口' .51 .54
            Add-Photo $s 'crossing-detail' 27 314 329 140 '路口过街提示试点设备' .66 .61
            Add-Rule $s 465 136 465 440 $C.Gold 1.25 $true
            for ($j=0;$j -lt 4;$j++) {
                $y=116+$j*86; $r=$d.rows[$j]
                if ($j -eq 3) { $y -= 3 }
                Add-Text $s $r[0] 368 ($y+5) 81 28 16.5 $C.Red -Bold -Align 3 -Middle -SingleLine
                Add-Box $s 461 ($y+15) 8 8 $C.Pale $C.Red '征询和实施节点' 9
                Add-Text $s $r[1] 484 $y 449 31 21 $C.Deep -Serif -Bold -Middle -SingleLine -Role 'Panel heading'
                $bodySize = if ($j -eq 3) { 15.5 } else { 17.5 }
                Add-Text $s $r[2] 486 ($y+32) 445 62 $bodySize $C.Ink
            }
            Add-Band $s $d.close
        }
        21 {
            Add-Photo $s 'campus' 27 121 392 175 '东北大学校园实景' .53 .53
            Add-Photo $s 'youth' 27 307 392 147 '2021年，青少年代表在百年庆祝大会献词' .55 .26
            for ($j=0;$j -lt 3;$j++) {
                $r=$d.rows[$j]; $y=121+112*$j
                Add-Text $s $r[0] 443 $y 487 23 14 $C.Muted -Middle
                Add-Text $s $r[1] 443 ($y+23) 487 31 21 $C.Deep -Serif -Bold -Middle -Role 'Panel heading'
                Add-Text $s $r[2] 443 ($y+55) 487 51 19 $C.Ink
            }
            Add-Band $s $d.close
        }
        22 {

            Add-Rule $s 31 33 125 33 $C.LightGold 1.3
            Add-Text $s $d.title 28 42 906 66 46 $C.LightGold -Serif -Bold -Middle -SingleLine -Role 'Title'
            Add-Text $s $d.lead 32 109 895 31 20 $C.White -Middle -SingleLine -Role 'Subtitle'
            for($j=0;$j -lt 3;$j++) {
                $r=$d.rows[$j]; $y=153+$j*100
                Add-Rule $s 31 $y 531 $y $C.LightGold .8
                Add-Text $s $r[0] 31 ($y+8) 497 33 23 $C.LightGold -Serif -Bold -Middle -SingleLine -Role 'Panel heading'
                Add-Text $s $r[1] 33 ($y+45) 497 52 18.5 $C.White
            }
            Add-Photo $s 'lujiazui-night' 552 153 381 292 '2024年，从上海外滩望陆家嘴' .58 .33
            Add-Rule $s 31 463 932 463 $C.LightGold .8
            Add-Text $s '打开数字研读书' 31 473 180 36 20 $C.LightGold -Serif -Bold -Middle -SingleLine -Link 'https://2711944586.github.io/xg/' -Role '数字研读书链接'
            Add-Text $s $d.close 225 474 705 34 16.5 $C.White -Middle -SingleLine
            Add-Folio $s $page -Dark
        }
    }
    if ($page -notin @(1,22)) { Add-Folio $s $page }
}

function Write-PhotoSources($Folder) {
    [void](New-Item -ItemType Directory -Path $Folder -Force)
    $rows = foreach ($key in $UsedPhotos.Keys) {
        $photo = $Evidence.photos.$key
        $entry = $Evidence.documents.($photo.source)
        Copy-Item -LiteralPath (Join-Path $PhotoRoot $photo.file) -Destination (Join-Path $Folder $photo.file) -Force
        $pages = ($UsedPhotos[$key] | ForEach-Object { 'P{0:00}' -f $_ }) -join '、'
        [pscustomobject]@{
            文件 = $photo.file
            页码 = $pages
            画面及署名 = $photo.label
            来源 = $entry[0]
            出处链接 = $entry[1]
            图片链接 = $photo.url
        }
    }
    $rows | Export-Csv -LiteralPath (Join-Path $Folder '图片来源.csv') -Encoding UTF8 -NoTypeInformation
}

$app = New-Object -ComObject PowerPoint.Application
$deck = $app.Presentations.Add(0)
try {
    $deck.PageSetup.SlideWidth = 960
    $deck.PageSetup.SlideHeight = 540
    for ($i = 0; $i -lt $Slides.Count; $i++) {
        $SlidePhotos.Clear()
        $s = $deck.Slides.Add(($i+1), 12)
        $s.Name = 'P{0:00} {1}' -f ($i+1), $Slides[$i].title
        try {
            Draw-Slide $s $Slides[$i] ($i+1)
            Add-Notes $s $Slides[$i] $i
        } catch {
            throw "Slide $($i+1): $($_.Exception.Message)`n$($_.ScriptStackTrace)"
        }
        Write-Output ('P{0:00} {1}' -f ($i+1),$Slides[$i].title)
    }
    $overflows = foreach ($item in $TextBoxes) {
        $tr = $item.Shape.TextFrame2.TextRange
        $overflowWidth = $tr.BoundWidth - $item.Width
        $overflowHeight = $tr.BoundHeight - $item.Height
        # East Asian hanging punctuation can extend beyond the text frame.
        if ($overflowHeight -gt 1.5 -or $overflowWidth -gt ($tr.Font.Size / 2)) {
            "P$($item.Page) $($item.Shape.Name) $([Math]::Round($overflowWidth,1)) pt width, $([Math]::Round($overflowHeight,1)) pt height outside text box"
        }
    }
    $overflows | ForEach-Object { Write-Warning $_ }
    $deck.SaveAs($OutputPath, 24, -1)
    if ($PdfPath) { $deck.SaveAs($PdfPath, 32) }
    if ($PreviewPath) {
        [void](New-Item -ItemType Directory -Path $PreviewPath -Force)
        for ($i = 1; $i -le $deck.Slides.Count; $i++) {
            $deck.Slides.Item($i).Export((Join-Path $PreviewPath ('P{0:00}.png' -f $i)), 'PNG', 1600, 900)
        }
    }
    if ($SourcePath) { Write-PhotoSources $SourcePath }
} finally {
    try {
        $deck.Saved = -1
        $deck.Close()
    } catch {
        Write-Warning "PowerPoint could not close the build presentation: $($_.Exception.Message)"
    }
}
