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
    Wine = '4E171D'; Deep = '731F24'; Red = '9C3436'; DarkPanel = '5A1E24'
    Gold = 'B89A65'; LightGold = 'F3DCAA'; Pale = 'F4E9D8'; Paper = 'FFF8EE'; Cream = 'F9F0E5'
    Ink = '292321'; Muted = '61453C'; Rule = 'DCC4A4'; White = 'FFFBF2'
}
$BodyFont = 'Microsoft YaHei'
$TitleFont = 'STZhongsong'
$CoverFont = 'STXingkai'

function Set-Fill($Shape, [string]$Color) {
    if (!$Color) { $Shape.Fill.Visible = 0; return }
    $Shape.Fill.Solid()
    $Shape.Fill.ForeColor.RGB = Convert-Color $Color
}

function Add-Box($Slide, $X, $Y, $W, $H, [string]$Fill, [string]$Border = '', [string]$Name = '色块', [int]$Kind = 1) {
    $shape = $Slide.Shapes.AddShape($Kind, [single]$X, [single]$Y, [single]$W, [single]$H)
    $shape.Name = $Name
    if ($Kind -eq 5) { $shape.Adjustments.Item(1) = [single][Math]::Min(0.16, 9 / [Math]::Min($W, $H)) }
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
        [switch]$Bold, [switch]$Serif, [switch]$Calligraphy, [int]$Align = 1, [switch]$Middle, [string]$Role = '', [string]$Link = '') {
    $shape = $Slide.Shapes.AddTextbox(1, [single]$X, [single]$Y, [single]$W, [single]$H)
    $shape.Name = if ($Role) { $Role } else { ($Text -split '[\r\n]')[0] }
    $frame = $shape.TextFrame2
    $frame.AutoSize = 0
    $frame.WordWrap = -1
    $frame.MarginLeft = 0
    $frame.MarginRight = 0
    $frame.MarginTop = 0
    $frame.MarginBottom = 0
    if ($Middle) { $frame.VerticalAnchor = 3 }
    $range = $frame.TextRange
    $range.Text = $Text
    $font = if ($Calligraphy) { $CoverFont } elseif ($Serif) { $TitleFont } else { $BodyFont }
    $range.Font.Name = $font
    $range.Font.NameFarEast = $font
    $range.Font.Size = [single]$Size
    $range.Font.Fill.ForeColor.RGB = Convert-Color $Color
    $range.Font.Bold = $(if ($Bold) { -1 } else { 0 })
    $range.ParagraphFormat.Alignment = $Align
    $range.ParagraphFormat.SpaceAfter = 0
    $range.ParagraphFormat.SpaceBefore = 0
    $range.ParagraphFormat.SpaceWithin = [single]1.04
    if ($Link) {
        $action = $shape.ActionSettings.Item(1)
        $action.Action = 7
        $action.Hyperlink.Address = $Link
    }
    $TextBoxes.Add(@{ Page = $Slide.SlideIndex; Shape = $shape; Height = $H; Width = $W })
}

function Add-Caption($Slide, [string]$Caption, $X, $Y, $W) {
    Add-Text $Slide $Caption ($X+3) $Y ($W-6) 19 11.5 $C.Ink -Middle -Role '图注'
}

function Add-Photo($Slide, [string]$Key, $X, $Y, $W, $H, [string]$Caption = '', $FocusX = 0.5, $FocusY = 0.5) {
    $photo = $Evidence.photos.$Key
    if (!$photo) { throw "Missing photo credit for $Key" }
    if ($UsedPhotos.Contains($Key)) { throw "Photo used more than once: $Key" }
    $file = Join-Path $PhotoRoot $photo.file
    Add-Box $Slide $X $Y $W $H $C.White $C.Rule '照片衬底' 5
    $X += 4
    $Y += 4
    $W -= 8
    $H -= 8
    if ($Caption) { $H -= 20 }
    $shape = $Slide.Shapes.AddPicture($file, 0, -1, [single]$X, [single]$Y, [single]-1, [single]-1)
    $shape.Name = "照片｜$($photo.label)"
    $shape.AlternativeText = $photo.label
    $sourceW = $shape.Width
    $sourceH = $shape.Height
    $scale = [Math]::Max($W / $sourceW, $H / $sourceH)
    $crop = $shape.PictureFormat.Crop
    $crop.PictureWidth = [single]($scale * $sourceW)
    $crop.PictureHeight = [single]($scale * $sourceH)
    $crop.ShapeWidth = [single]$W
    $crop.ShapeHeight = [single]$H
    $crop.PictureOffsetX = [single](($crop.PictureWidth - $W) * (0.5 - $FocusX))
    $crop.PictureOffsetY = [single](($crop.PictureHeight - $H) * (0.5 - $FocusY))
    $crop.ShapeLeft = [single]$X
    $crop.ShapeTop = [single]$Y
    $shape.Line.Visible = -1
    $shape.Line.ForeColor.RGB = Convert-Color $C.Rule
    $shape.Line.Weight = 0.55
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
    Add-Rule $Slide 29 512 933 512 $C.Gold 0.8
    Add-Text $Slide ('{0:00}' -f $Page) 894 516 38 17 12 $fg -Serif -Align 3 -Middle -Role '页码'
}

function Add-Header($Slide, $Data, [switch]$Dark, [switch]$Cover) {
    $fg = if ($Dark) { $C.LightGold } else { $C.Deep }
    $paper = if ($Dark) { 'mao-wine.jpg' } else { 'mao-paper.jpg' }
    $Slide.FollowMasterBackground = 0
    $Slide.Background.Fill.UserPicture((Join-Path "$Root/assets" $paper))
    $groups = @('','百年奋斗','精神与经验','文本细读','课程与案例','研读结语')
    Add-Text $Slide '东北大学　习近平新时代中国特色社会主义思想概论' 29 13 660 20 12 $fg -Middle -Role '课程'
    if (!$Cover) {
        Add-Text $Slide $groups[$Data.group] 731 13 201 20 12 $fg -Align 3 -Middle -Role '章节'
    }
    Add-Rule $Slide 29 37 933 37 $C.Gold 0.8
    if ($Dark -or $Cover) { return }
    $titleSize = if ($Data.title.Length -gt 19) { 31 } else { 35 }
    Add-Text $Slide $Data.title 29 42 904 45 $titleSize $C.Deep -Serif -Bold -Middle -Role 'Title'
    Add-Text $Slide $Data.lead 31 87 902 22 14.5 $C.Muted -Middle -Role 'Subtitle'
}

function Add-Band($Slide, [string]$Text, $Y = 470, [switch]$Light, $Size = 16) {
    Add-Box $Slide 27 $Y 906 31 $C.Pale $C.Rule '研读结论底色' 5
    Add-Box $Slide 39 ($Y+8) 2 15 $C.Gold '' '结论标线'
    Add-Text $Slide $Text 50 ($Y+1) 872 29 $Size $C.Deep -Middle -Role '研读结论'
}

function Add-Panel($Slide, [string]$Title, [string]$Body, $X, $Y, $W, $H,
        $BodySize = 18, $HeadSize = 20, [switch]$Dark, [switch]$FullBar) {
    $headColor = if ($Dark) { $C.LightGold } else { $C.Deep }
    $textColor = if ($Dark) { $C.White } else { $C.Ink }
    if ($FullBar -or $Dark) {
        $fill = if ($Dark) { $C.DarkPanel } else { $C.White }
        $stroke = if ($Dark) { $C.Gold } else { $C.Rule }
        Add-Box $Slide $X $Y $W $H $fill $stroke '内容底框' 5
    }
    Add-Text $Slide $Title ($X+11) ($Y+3) ($W-22) 29 $HeadSize $headColor -Bold -Serif -Middle -Role 'Panel heading'
    Add-Rule $Slide ($X+11) ($Y+34) ($X+$W-11) ($Y+34) $C.Gold .7
    Add-Text $Slide $Body ($X+11) ($Y+40) ($W-22) ($H-41) $BodySize $textColor
}

function Add-Label($Slide, [string]$Title, $X, $Y, $W, $H = 29, $Size = 15) {
    Add-Box $Slide $X $Y $W $H $C.Deep '' '标记底色' 5
    Add-Text $Slide $Title ($X+4) ($Y+1) ($W-8) ($H-2) $Size $C.White -Align 2 -Middle
}


function Add-Notes($Slide, $Data, [int]$Index) {
    $from = if ($Index -eq 0) { '00:00' } else { $Slides[$Index-1].end }
    $spoken = $Speech.ppt[$Index] -replace '\[\[|\]\]', ''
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
    $labels += @('', '背景纹理取自用户提供的《毛概汇报.pptx》，作色彩适配。')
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
            $tr.Text = $txt
            $tr.Font.Name = $BodyFont
            $tr.Font.NameFarEast = $BodyFont
            $tr.Font.Size = [single]$(if ($row -eq 1) { 17 } else { 15.5 })
            $tr.Font.Bold = $(if ($row -eq 1 -or $col -eq 1) { -1 } else { 0 })
            $tr.Font.Fill.ForeColor.RGB = Convert-Color $(if ($row -eq 1) { $C.White } else { $C.Ink })
            $tr.ParagraphFormat.SpaceAfter = 0
            $tr.ParagraphFormat.SpaceWithin = 1
        }
        $table.Rows.Item($row).Height = $Heights[$row-1]
    }
}

function Draw-Slide($s, $d, [int]$page) {
    if ($page -in @(1, 22)) { Add-Header $s $d -Dark -Cover:($page -eq 1) }
    else { Add-Header $s $d }
    switch ($page) {
        1 {
            Add-Text $s $d.title 32 67 896 94 68 $C.LightGold -Calligraphy -Align 2 -Middle -Role 'Title'
            Add-Text $s $d.lead 56 170 848 42 24 $C.White -Serif -Align 2 -Middle -Role 'Subtitle'
            Add-Rule $s 348 233 612 233 $C.Gold 1.2
            Add-Photo $s 'plaza' 33 257 894 251 '2021年7月1日，天安门广场庆祝大会全景' .5 .69
        }
        2 {
            Add-Photo $s 'square' 28 121 398 333 '习近平在百年庆祝大会上发表讲话' .55 .43
            Add-Rule $s 445 166 445 410 $C.Gold 1.5 $true
            for ($j=0; $j -lt 2; $j++) {
                $r=$d.rows[$j]; $y=122+170*$j
                Add-Box $s 440 ($y+39) 10 10 $C.Pale $C.Deep '奋斗目标节点' 9
                Add-Text $s $r[0] 470 ($y+7) 444 24 15 $C.Muted -Middle
                Add-Panel $s $r[1] $r[2] 460 ($y+34) 472 122 20 23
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
            Add-Photo $s 'new-youth' 272 122 113 160 '《新青年》' .50 .55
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
                Add-Box $s 27 ($y+39) 113 37 $C.Deep $C.Gold '年份色块'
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
            for ($j=0;$j -lt 4;$j++) { Add-Photo $s $keys[$j] (27+$j*229) 121 219 167 $caps[$j] .50 .48 }
            Add-Panel $s $d.rows[0][0] $d.rows[0][1] 27 301 376 154 19 21 -FullBar
            Add-Panel $s $d.rows[1][0] ($d.rows[1][1]+' '+$d.rows[2][1]) 418 301 515 154 19 21 -FullBar
            Add-Band $s $d.close
        }
        8 {
            Add-Photo $s 'reform' 27 121 233 160 '1978年，十一届三中全会' .46 .44
            Add-Photo $s 'contract' 272 121 190 160 '小岗村“大包干”契约' .50 .59
            Add-Photo $s 'land-title' 27 293 233 162 '2015年，小岗村土地确权' .55 .50
            Add-Photo $s 'yangshan' 272 293 190 162 '2017年，上海洋山港' .54 .64
            for ($j=0; $j -lt 3; $j++) {
                $r=$d.rows[$j]
                Add-Panel $s $r[0] $r[1] 478 (120+112*$j) 455 107 18.5 21
            }
            Add-Band $s $d.close
        }
        9 {
            Add-Photo $s 'rural-work' 27 121 321 194 '2018年，小岗村水稻收割'
            Add-Photo $s 'j7' 354 121 228 194 '2018年，长春一汽解放J7下线'
            Add-Panel $s $d.feature[0] $d.feature[1] 597 121 336 194 18.5 20 -FullBar
            Add-Box $s 27 330 906 116 $C.White $C.Rule '脱贫成效数据框' 5
            for ($j = 0; $j -lt 3; $j++) {
                $x = 28 + 301*$j
                if ($j -gt 0) { Add-Rule $s $x 350 $x 425 $C.Rule }
                Add-Text $s $d.rows[$j][0] ($x+7) 339 286 53 43 $C.Deep -Bold -Serif -Align 2 -Middle -Role '原生数据'
                Add-Text $s $d.rows[$j][1] ($x+7) 397 286 35 18 $C.Ink -Align 2 -Middle
            }
            Add-Band $s $d.close 466 -Light -Size 14
        }
        10 {
            Add-Photo $s 'manifesto' 27 121 295 165 '《共产党宣言》早期中文全译本' .49 .57
            Add-Photo $s 'oil-lamp' 27 299 106 155 '清油灯展品' .50 .63
            Add-Photo $s 'lamp-interior' 144 299 178 155 '井冈山八角楼内景' .49 .50
            for ($j=0;$j -lt 4;$j++) {
                $x=338+301*($j%2); $y=121+172*[Math]::Floor($j/2); $r=$d.rows[$j]
                Add-Label $s $r[1] ($x+11) $y 144 25 14
                Add-Panel $s $r[0] $r[2] $x ($y+32) 294 129 20 21 -FullBar
            }
            Add-Band $s $d.close
        }
        11 {
            Add-Text $s '讲话原文　九项要求' 27 113 557 29 17 $C.Deep -Bold -Middle
            Add-Box $s 627 112 306 32 $C.Deep '' '关联标题条'
            Add-Text $s '主题关联（研读归纳）' 634 113 293 28 18 $C.White -Bold -Align 2 -Middle
            for ($j = 0; $j -lt 9; $j++) {
                $y = 143 + $j*35
                Add-Box $s 27 $y 576 31 $C.White $C.Rule '原文条目' 5
                Add-Box $s 27 $y 42 31 $C.Deep '' '序号底色' 5
                Add-Text $s ('{0:00}' -f ($j+1)) 29 ($y+1) 38 29 15 $C.LightGold -Bold -Align 2 -Middle
                Add-Text $s ('必须'+$d.rows[$j]) 80 ($y+1) 517 29 17 $C.Ink -Middle
            }
            for ($j = 0; $j -lt $d.links.Count; $j++) {
                $r = $d.links[$j]; $y=155+$j*59
                Add-Box $s 627 $y 306 48 $C.White $C.Rule '主题关联' 5
                Add-Box $s 638 ($y+8) 61 32 $C.Deep '' '对应序号' 5
                Add-Text $s $r[0] 639 ($y+8) 59 30 14.5 $C.LightGold -Bold -Align 2 -Middle
                Add-Text $s $r[1] 709 ($y+1) 213 45 17 $C.Ink -Bold -Middle
            }
            Add-Band $s $d.close -Light
        }
        12 {
            for ($j = 0; $j -lt 2; $j++) {
                $r=$d.rows[$j]
                $x = 27 + $j*316
                Add-Panel $s "$($r[0])　$($r[1])" $r[2] $x 116 300 251 19 21 -FullBar
                $quote = if ($j -eq 0) { '“总揽全局、协调各方”' } else { '“勇于自我革命”' }
                Add-Rule $s ($x+13) 286 ($x+287) 286 $C.Rule
                Add-Text $s '原文关键词' ($x+13) 298 274 23 13 $C.Deep -Bold -Middle
                Add-Text $s $quote ($x+13) 321 274 34 20 $C.Deep -Bold -Serif -Middle
            }
            Add-Rule $s 178 380 178 413 $C.Gold 1.5
            Add-Rule $s 497 380 497 413 $C.Gold 1.5
            Add-Rule $s 178 413 497 413 $C.Gold 1.5
            Add-Box $s 242 396 193 44 $C.Deep $C.Gold '理论关联'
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
            Add-Photo $s 'heritage' 627 290 306 158 '2023年，三星堆文物保护与修复馆' .51 .47
            Add-Band $s $d.close -Light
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
            Add-Photo $s 'fuxing' 486 347 447 103 '2025年，北京石景山南附近的复兴号' 0.50 0.55
            Add-Band $s $d.close -Light -Size 16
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
            Add-Photo $s 'geneva' 28 122 202 333 '2017年，日内瓦万国宫演讲' .51 .45
            Add-Photo $s 'bay-bridge' 242 122 223 333 '2025年，港珠澳大桥' .84 .56
            for ($j=0; $j -lt 3; $j++) {
                $r=$d.rows[$j]
                Add-Panel $s $r[1] $r[2] 479 (120+112*$j) 453 108 18 21
            }
            Add-Band $s $d.close
        }
        18 {
            Add-Photo $s 'textbook-cover' 27 127 150 199 '' 0.5 0.5
            Add-Text $s "2023年版统编教材`r高等教育出版社`r人民出版社" 25 344 155 64 13.5 $C.Deep -Align 2 -Role '图注'
            Add-NativeTable $s @('讲话要求','2023年版统编教材','对读的问题') $d.rows @(111,391,234) 197 121 @(39,69,70,47,103)
            Add-Band $s $d.close -Light -Size 16
        }
        19 {
            $keys=@('ladder-person','home','village-school')
            $caps=@('阿土列尔村悬崖钢梯', '昭觉南坪社区搬迁安置点', '昭觉安置点学校走访')
            for ($j = 0; $j -lt 3; $j++) {
                $x=27+$j*306
                Add-Photo $s $keys[$j] $x 121 294 190 $caps[$j] 0.55 0.49
                Add-Panel $s $d.rows[$j][0] $d.rows[$j][1] $x 323 294 129 18.5 21 -FullBar
            }
            Add-Band $s $d.close
        }
        20 {
            Add-Photo $s 'crossing' 27 121 348 185 '上海市盲童学校附近试点路口' .51 .58
            Add-Photo $s 'crossing-detail' 27 318 348 136 '报道所载过街提示试点设备' .66 .60
            Add-Rule $s 398 139 398 450 $C.Deep 1.2 $true
            for ($j=0;$j -lt 4;$j++) {
                $y=121+$j*83; $r=$d.rows[$j]
                Add-Box $s 393 ($y+12) 10 10 $C.Pale $C.Deep '征询和实施节点' 9
                Add-Text $s $r[0] 416 $y 517 30 19.5 $C.Deep -Serif -Bold -Middle -Role 'Panel heading'
                Add-Text $s $r[1] 417 ($y+31) 511 51 17.5 $C.Ink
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
            Add-Text $s $d.title 34 50 892 63 43 $C.LightGold -Serif -Bold -Align 2 -Middle -Role 'Title'
            Add-Text $s $d.lead 56 113 848 30 20 $C.White -Serif -Align 2 -Middle -Role 'Subtitle'
            for($j=0;$j -lt 3;$j++) {
                $r=$d.rows[$j]
                Add-Panel $s $r[0] $r[1] 28 (154+$j*99) 545 95 17.5 21 -Dark
            }
            Add-Photo $s 'lujiazui-night' 592 154 340 293 '2024年，从上海外滩望陆家嘴' .53 .31
            Add-Text $s '进入数字研读书' 35 460 183 35 19 $C.LightGold -Serif -Bold -Middle -Link 'https://2711944586.github.io/xg/' -Role '数字研读书链接'
            Add-Rule $s 216 468 216 488 $C.Gold .85
            Add-Text $s $d.close 233 460 695 35 16 $C.White -Middle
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
