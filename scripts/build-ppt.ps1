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
    Deep = '821C28'; Red = 'A62A3B'; Wine = '4D111A'
    Gold = 'C5A56D'; LightGold = 'F6DDA7'; Cream = 'F1E7D6'
    Ink = '282322'; Muted = '66514A'; Rule = 'E1C9A8'; White = 'FFFCF6'
}
$BodyFont = 'DengXian'
$TitleFont = 'STZhongsong'
$DisplayFont = 'STXingkai'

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
        [switch]$Bold, [switch]$Serif, [int]$Align = 1, [switch]$Middle, [string]$Role = '', [switch]$SingleLine,
        [switch]$Calligraphy) {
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
    $font = if ($Calligraphy) { $DisplayFont } elseif ($Serif) { $TitleFont } else { $BodyFont }
    $range.Font.Name = $font
    $range.Font.NameFarEast = $font
    $range.Font.Size = [single]$Size
    $range.Font.Fill.ForeColor.RGB = Convert-Color $Color
    $range.Font.Bold = $(if ($Bold) { -1 } else { 0 })
    if ($Calligraphy) { $range.Font.Spacing = 1.3 }
    $range.ParagraphFormat.Alignment = $Align
    $range.ParagraphFormat.SpaceAfter = 0
    $range.ParagraphFormat.SpaceBefore = 0
    $range.ParagraphFormat.SpaceWithin = [single]1.11
    $shape.TextFrame.TextRange.ParagraphFormat.FarEastLineBreakControl = -1
    $TextBoxes.Add(@{ Page = $Slide.SlideIndex; Shape = $shape; Height = $H; Width = $W })
}

function Add-Ornament($Slide, [string]$File, [string]$Name, $X, $Y, $W, $H) {
    $asset = Join-Path "$Root/assets" $File
    $shape = $Slide.Shapes.AddPicture($asset, 0, -1, [single]$X, [single]$Y, [single]$W, [single]$H)
    $shape.Name = $Name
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

function Add-Notes($Slide, $Data, [int]$Index) {
    $from = if ($Index -eq 0) { '00:00' } else { $Slides[$Index-1].end }
    $spoken = $Speech.ppt[$Index]
    $labels = @("时间 $from—$($Data.end)", $Data.motion, $spoken)
    if ($Data.index) {
        $labels += @('', '教材对读索引')
        foreach ($row in $Data.index) { $labels += ($row -join '　｜　') }
    }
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
    $labels += @('', '装饰来源：纸纹、红绸和笔刷取自上级目录的《毛概汇报.pptx》，按本稿配色裁切调整。深红书布取自数字研读书。')
    if ($Index -eq 13) { $labels += '文献页纸夹取自《毛概汇报.pptx》第6页。' }
    if ($Index -eq 21) { $labels += '研读书图标取自《毛概汇报.pptx》第14页。' }
    if ($Index -eq 21) {
        $labels += @('', '数字研读书　https://2711944586.github.io/xg/', '教室离线　运行 python -m http.server 8000 --directory docs，再打开 http://127.0.0.1:8000/#cover')
    }
    $notesBody = $null
    foreach ($shape in $Slide.NotesPage.Shapes) {
        if ($shape.Type -eq 14 -and $shape.PlaceholderFormat.Type -eq 2) { $notesBody = $shape; break }
    }
    if (!$notesBody) { throw "No notes placeholder on slide $($Index+1)" }
    $notesBody.TextFrame.TextRange.Text = $labels -join "`r"
}

function Start-Cue($Slide) { return $Slide.Shapes.Count + 1 }

function Add-Cue($Slide, [int]$From, [ValidateSet('auto','click')][string]$Trigger = 'auto',
        [ValidateSet('fade','wipe')][string]$Effect = 'fade', [single]$Duration = .38, [single]$Delay = 0) {
    if ($From -gt $Slide.Shapes.Count) { throw "Animation segment has no shapes" }
    $sequence = $Slide.TimeLine.MainSequence
    $effectId = if ($Effect -eq 'wipe') { 22 } else { 10 }
    $firstTrigger = if ($Trigger -eq 'click') { 1 } else { 3 }
    for ($i = $From; $i -le $Slide.Shapes.Count; $i++) {
        $mode = if ($i -eq $From) { $firstTrigger } else { 2 }
        $animation = $sequence.AddEffect($Slide.Shapes.Item($i), $effectId, 0, $mode)
        if ($Effect -eq 'wipe') { $animation.EffectParameters.Direction = 4 }
        $animation.Timing.Duration = $Duration
        if ($i -eq $From) { $animation.Timing.TriggerDelayTime = $Delay }
    }
}

function Add-Transition($Slide, $Data) {
    $transition = $Slide.SlideShowTransition
    # ppEffectMorphByObject and ppEffectFadeSmoothly.
    $transition.EntryEffect = if ($Data.transition -eq 'Morph') { 3954 } else { 3849 }
    $transition.Duration = .45
    $transition.AdvanceOnClick = -1
    $transition.AdvanceOnTime = 0
}

function Add-Heading($s, $d, [string]$Edition, [switch]$Dark, [switch]$Display) {
    $s.FollowMasterBackground = 0
    $file = if ($Dark) { 'book-cloth.jpg' } else { 'mao-paper.jpg' }
    $s.Background.Fill.UserPicture((Join-Path "$Root/assets" $file))
    $ribbon = if ($Dark) { 'mao-ribbon-gold.png' } else { 'mao-ribbon.png' }
    Add-Ornament $s $ribbon '章页红绸' 768 11 181 57
    $fg = if ($Dark) { $C.LightGold } else { $C.Deep }
    $secondary = if ($Dark) { $C.White } else { $C.Muted }
    if ($Edition) {
        $labelWidth = [Math]::Max(91, 14 * $Edition.Length + 26)
        Add-Ornament $s 'mao-brush.png' '章题笔刷' 40 21 $labelWidth 24
        Add-Text $s $Edition 50 21 ($labelWidth-20) 23 13.5 $C.White -Bold -Middle -SingleLine -Role '章题'
    }
    $size = if ($d.title.Length -gt 20) { 34 } else { 37 }
    $titleTop = 46
    $titleHeight = 49
    if ($Display) {
        $size += 6
        $titleTop = 42
        $titleHeight = 57
    }
    Add-Text $s $d.title 40 $titleTop 884 $titleHeight $size $fg -Serif -Bold:(!$Display) -Calligraphy:$Display -Middle -SingleLine -Role 'Title'
    Add-Text $s $d.lead 42 99 879 28 18 $secondary -Middle -SingleLine -Role 'Subtitle'
}

function Add-Track($s, [int]$Active, [switch]$Overview) {
    $labels = @('社会条件','政治前提与制度基础','体制保证与物质条件','制度、物质与精神力量')
    $railY = 478
    Add-Rule $s 53 $railY 902 $railY $C.Rule 1
    for ($i=0;$i -lt 4;$i++) {
        $x = 42+223*$i
        $fill = if ($Overview -or $i -eq $Active) { $C.Deep } else { $C.Muted }
        if ($i -eq $Active) {
            Add-Box $s ($x+10) ($railY-4) 9 9 $C.Red '' '!!百年坐标焦点' 9
        }
        Add-Text $s $labels[$i] ($x+10) ($railY+9) 211 26 15 $fill -Bold -Middle -SingleLine
    }
}

function Add-StudyTrack($s, [int]$Active, [switch]$Dark) {
    $names=@('领导与建设','人民立场','理论创新','发展道路','发展与安全','团结与合作')
    $fg=if ($Dark) { $C.White } else { $C.Muted }
    $key=if ($Dark) { $C.LightGold } else { $C.Deep }
    Add-Rule $s 42 500 916 500 $(if ($Dark) { $C.Gold } else { $C.Rule }) .7
    for ($i=0;$i -lt 6;$i++) {
        $x=42+145*$i
        if ($i -eq $Active) {
            Add-Box $s $x 497 38 4 $(if ($Dark) { $C.LightGold } else { $C.Red }) '' '!!研读焦点'
        }
        Add-Text $s $names[$i] $x 504 137 24 13.5 $(if ($i -eq $Active) { $key } else { $fg }) -Middle -SingleLine
    }
}

function Add-Block($s, [string]$Title, [string]$Body, $X, $Y, $W, $H,
        [switch]$Dark, $TitleSize=23, $BodySize=20) {
    $fg=if ($Dark) { $C.LightGold } else { $C.Deep }
    $copy=if ($Dark) { $C.White } else { $C.Ink }
    Add-Text $s $Title $X $Y $W 34 $TitleSize $fg -Serif -Bold -Middle -SingleLine -Role 'Panel heading'
    Add-Text $s $Body $X ($Y+40) $W ($H-40) $BodySize $copy
}

function Draw-Slide($s, $d, [int]$page) {
    switch ($page) {
        1 {
            $s.FollowMasterBackground=0
            $s.Background.Fill.UserPicture((Join-Path "$Root/assets" 'book-cloth.jpg'))
            $n=Start-Cue $s
            Add-Photo $s 'plaza' 0 181 960 359 '' .5 .5 -Fit -Bleed
            Add-Cue $s $n -Duration .38
            $n=Start-Cue $s
            Add-Box $s 0 0 960 296 $C.Deep '' '绛红叠色'
            $coverFill = $s.Shapes.Item($s.Shapes.Count).Fill
            $coverFill.ForeColor.RGB = Convert-Color $C.Deep
            $coverFill.BackColor.RGB = Convert-Color $C.Deep
            $coverFill.TwoColorGradient(1, 1)
            $coverFill.GradientStops.Item(1).Color.RGB = Convert-Color $C.Deep
            $coverFill.GradientStops.Item(2).Color.RGB = Convert-Color $C.Deep
            $coverFill.GradientStops.Item(2).Transparency = 1
            [void]$coverFill.GradientStops.Insert((Convert-Color $C.Deep), .72, .02)
            Add-Rule $s 43 48 917 48 $C.Gold 1
            Add-Ornament $s 'mao-ribbon-gold.png' '封面红绸' 695 72 250 79
            Add-Text $s '2021.07.01' 763 18 154 26 16 $C.LightGold -Serif -Align 3 -Middle
            Add-Text $s $d.title 42 55 876 98 71 $C.LightGold -Calligraphy -Middle -SingleLine -Role 'Title'
            Add-Cue $s $n -Duration .45
            $n=Start-Cue $s
            Add-Text $s $d.lead 46 154 862 35 23 $C.White -Serif -Middle -SingleLine -Role 'Subtitle'
            Add-Text $s '东北大学《习近平新时代中国特色社会主义思想概论》课程汇报' 47 192 865 25 14.5 $C.LightGold -Middle
            Add-Cue $s $n -Duration .34
        }
        2 {
            Add-Heading $s $d '百年坐标' -Display
            Add-Photo $s 'square' 381 153 198 176 '' .53 .38 -Bleed
            $n=Start-Cue $s
            Add-Rule $s 53 365 908 365 $C.Gold 1.35 $true
            Add-Cue $s $n -Effect wipe -Duration .42
            $n=Start-Cue $s
            Add-Text $s $d.rows[0][0] 44 153 305 27 15 $C.Red -Bold -Middle
            Add-Block $s $d.rows[0][1] $d.rows[0][2] 44 185 306 138 -TitleSize 24 -BodySize 19
            Add-Cue $s $n
            $n=Start-Cue $s
            Add-Box $s 471 356 18 18 $C.Red $C.LightGold '!!讲话转折' 9
            Add-Text $s '2021.07.01' 336 390 288 55 34 $C.Deep -Serif -Bold -Align 2 -Middle
            Add-Cue $s $n -Duration .35
            $n=Start-Cue $s
            Add-Text $s $d.rows[1][0] 611 153 306 27 15 $C.Red -Bold -Middle
            Add-Block $s $d.rows[1][1] $d.rows[1][2] 611 185 307 138 -TitleSize 20 -BodySize 19
            Add-Rule $s 187 456 772 456 $C.Gold .8
            Add-Text $s $d.bridge 185 465 590 30 17 $C.Deep -Align 2 -Middle -SingleLine
            Add-Cue $s $n
        }
        3 {
            Add-Heading $s $d '文本结构' -Display
            Add-Box $s 462 148 13 13 $C.Red '' '!!讲话转折' 9
            for ($j=0;$j -lt 3;$j++) {
                $n=Start-Cue $s
                $r=$d.rows[$j]
                $x=42+299*$j
                $fill=@($C.Cream,$C.Deep,$C.Cream)[$j]
                $dark=$j -eq 1
                $fg=if ($dark) { $C.LightGold } else { $C.Deep }
                Add-Box $s $x 171 273 277 $fill '' '篇章底色'
                Add-Text $s $r[0] ($x+16) 180 240 38 24 $fg -Calligraphy -Middle
                Add-Block $s $r[1] $r[2] ($x+16) 217 244 93 -Dark:$dark -BodySize 18.5
                Add-Rule $s ($x+16) 314 ($x+247) 314 $C.Gold .75
                Add-Block $s $r[3] $r[4] ($x+16) 325 242 116 -Dark:$dark -BodySize 18.5
                if ($j -lt 2) { Add-Rule $s ($x+275) 312 ($x+295) 312 $C.Gold 1.4 $true }
                if ($j -eq 2) {
                    Add-Rule $s 43 467 915 467 $C.Gold .8
                    Add-Text $s $d.bridge 43 473 871 34 17 $C.Deep -Middle -SingleLine
                }
                Add-Cue $s $n -Duration .34
            }
        }
        4 {
            Add-Heading $s $d '档案与主题'
            $n=Start-Cue $s
            Add-Photo $s 'may-fourth' 41 148 272 184 '1919年，北京学生讲演' .49 .54 -Bleed
            Add-Photo $s 'new-youth' 326 148 115 184 '《新青年》' .5 .5 -Fit -Bleed
            Add-Block $s '救亡与思想探索' '民族危机提出独立与解放的问题。马克思主义传播提供新的思想资源。' 42 348 398 104
            Add-Cue $s $n
            $n=Start-Cue $s
            Add-Photo $s 'archive-left' 481 148 253 184 '上海中共一大会址今景' .41 .45 -Bleed
            Add-Photo $s 'redboat-exterior' 746 148 172 184 '嘉兴南湖红船今景' .53 .68 -Bleed
            Add-Block $s '思想进入有组织的实践' '马克思列宁主义同中国工人运动相结合，1921年中国共产党成立。' 481 348 436 104
            Add-Cue $s $n
            $n=Start-Cue $s
            Add-Text $s '为中国人民谋幸福，为中华民族谋复兴' 42 462 876 46 33 $C.Deep -Calligraphy -Middle
            Add-Cue $s $n -Duration .35
        }
        5 {
            Add-Heading $s $d '百年长卷' -Display
            $keys=@('nanjing-1949','faw-1956','bund-1990','poverty-community')
            $caps=@('1949年，南京总统府','1956年，首批解放牌汽车出厂','1990年，上海外滩','2020年，云南泸水安置社区')
            Add-Box $s 42 135 877 2 $C.Gold '' '长卷边线'
            for ($j=0; $j -lt 4; $j++) {
                $n=Start-Cue $s
                $x=42+220*$j; $r=$d.rows[$j]
                Add-Photo $s $keys[$j] $x 148 218 150 $caps[$j] .50 .5 -Bleed
                Add-Text $s $r[0] ($x+1) 307 212 54 19.5 $C.Deep -Serif -Bold
                Add-Text $s $r[1] ($x+1) 372 209 43 16.5 $C.Muted
                Add-Text $s $r[2] ($x+1) 422 208 49 17 $C.Ink -Bold
                Add-Cue $s $n -Duration .34
            }
            Add-Track $s 0 -Overview
        }
        6 {
            Add-Heading $s $d '百年长卷'
            Add-Track $s 0
            $n=Start-Cue $s
            Add-Photo $s 'found2' 42 149 505 289 '1949年10月1日，开国大典现场' .46 .52 -Bleed
            Add-Text $s '1921　党的成立　　　1949　中华人民共和国成立' 42 442 507 27 16.5 $C.Deep -Bold -Middle
            Add-Cue $s $n -Duration .4
            $n=Start-Cue $s
            for($j=0;$j -lt 3;$j++) {
                $r=$d.rows[$j];$y=151+105*$j
                Add-Rule $s 573 $y 915 $y $C.Rule .8
                Add-Block $s $r[0] $r[1] 574 ($y+6) 341 97 -BodySize 19
            }
            Add-Cue $s $n
        }
        7 {
            Add-Heading $s $d '百年长卷'
            Add-Track $s 1
            $n=Start-Cue $s
            Add-Photo $s 'constitution' 42 148 468 195 '1954年，一届全国人大一次会议通过宪法' .52 .46 -Bleed
            Add-Block $s $d.rows[0][0] $d.rows[0][1] 532 149 385 115 -BodySize 18
            Add-Cue $s $n
            $n=Start-Cue $s
            Add-Photo $s 'anshan' 42 351 148 113 '鞍钢建设' .56 .46 -Bleed
            Add-Photo $s 'dam' 202 351 148 113 '刘家峡水电站建设' .50 .52 -Bleed
            Add-Photo $s 'power' 362 351 148 113 '上海电机厂' .52 .46 -Bleed
            Add-Block $s $d.rows[1][0] $d.rows[1][1] 532 265 385 108 -BodySize 18
            Add-Block $s $d.rows[2][0] $d.rows[2][1] 532 373 385 99 -BodySize 18
            Add-Cue $s $n
        }
        8 {
            Add-Heading $s $d '百年长卷'
            Add-Track $s 2
            $n=Start-Cue $s
            Add-Photo $s 'reform' 42 150 423 161 '1978年，十一届三中全会会场' .48 .44 -Bleed
            Add-Cue $s $n
            $n=Start-Cue $s
            Add-Photo $s 'contract' 493 150 171 161 '小岗村“大包干”契约' .5 .5 -Fit -Bleed
            Add-Photo $s 'land-title' 680 150 238 161 '2015年，小岗村土地确权' .51 .49 -Bleed
            Add-Cue $s $n
            $n=Start-Cue $s
            for ($j=0;$j -lt 3;$j++) {
                $r=$d.rows[$j];$x=42+295*$j
                if ($j -gt 0) { Add-Rule $s ($x-28) 344 ($x-5) 344 $C.Gold 1.1 $true }
                Add-Block $s $r[0] $r[1] $x 326 265 141 -TitleSize 21 -BodySize 19
            }
            Add-Cue $s $n -Duration .45
        }
        9 {
            Add-Heading $s $d '百年长卷'
            Add-Track $s 3
            $n=Start-Cue $s
            for($j=0;$j -lt 3;$j++) {
                $r=$d.theory[$j];$y=153+94*$j
                Add-Rule $s 42 $y 433 $y $C.Rule .8
                Add-Block $s $r[0] $r[1] 42 ($y+4) 391 92 -TitleSize 22 -BodySize 18
            }
            Add-Cue $s $n
            $n=Start-Cue $s
            Add-Photo $s 'centenary-crowd' 470 151 210 140 '2021年，天安门广场庆祝现场' .94 .92 -Bleed
            Add-Photo $s 'poverty-water' 692 151 225 140 '甘肃东乡县和平村供水入户' .53 .57 -Bleed
            for ($j=0;$j -lt 3;$j++) {
                $x=470+150*$j
                Add-Text $s $d.rows[$j][0] $x 304 148 52 33 $C.Deep -Serif -Bold -Middle -SingleLine
                Add-Text $s $d.rows[$j][1] $x 355 148 27 13.5 $C.Ink -Middle -SingleLine
            }
            Add-Text $s '截至2020年底，按当时现行贫困标准' 470 392 448 24 14 $C.Muted -Middle
            Add-Cue $s $n
            $n=Start-Cue $s
            Add-Box $s 42 437 875 33 $C.Deep '' '新起点标带'
            Add-Text $s '全面建成小康社会　→　迈上全面建设社会主义现代化国家新征程' 53 439 856 29 17 $C.White -Bold -Middle -SingleLine
            Add-Cue $s $n
        }
        10 {
            Add-Heading $s $d '原典细读' -Dark -Display
            Add-Photo $s 'manifesto' 42 161 222 158 '' .49 .55 -Bleed
            Add-Photo $s 'li-dazhao' 42 330 106 144 '' .5 .5 -Fit -Bleed
            Add-Photo $s 'lamp-interior' 158 330 106 144 '' .51 .50 -Bleed
            Add-Text $s '早期中译本、李大钊像与八角楼内景' 42 479 234 22 12 $C.LightGold -Middle -SingleLine
            for ($j=0;$j -lt 4;$j++) {
                if ($j%2 -eq 0) { $n=Start-Cue $s }
                $r=$d.rows[$j];$y=150+83*$j
                Add-Rule $s 292 $y 915 $y $C.Gold .65
                Add-Text $s $r[0] 294 ($y+9) 288 35 24 $C.LightGold -Serif -Bold -Middle -SingleLine
                Add-Text $s $r[1] 295 ($y+49) 283 23 15.5 $C.White -Middle
                Add-Text $s $r[2] 594 ($y+7) 319 69 18.5 $C.White -Middle
                if ($j%2 -eq 1) { Add-Cue $s $n -Trigger $(if ($j -eq 1) { 'auto' } else { 'click' }) }
            }
            Add-Box $s 293 491 41 3 $C.LightGold '' '!!研读焦点'
        }
        11 {
            Add-Heading $s $d '原典细读' -Display
            $n=Start-Cue $s
            Add-Text $s '讲话原文' 43 136 540 28 18 $C.Deep -Serif -Bold -Middle
            for ($j=0;$j -lt 9;$j++) {
                $y=170+34*$j
                Add-Rule $s 42 ($y+32) 574 ($y+32) $C.Rule .55
                Add-Text $s ('{0:00}' -f ($j+1)) 43 $y 36 31 16 $C.Red -Serif -Bold -Middle
                Add-Text $s ('必须'+$d.rows[$j]) 86 $y 487 31 18.5 $C.Ink -Middle -SingleLine
            }
            Add-Cue $s $n -Duration .4
            Add-Box $s 618 149 42 3 $C.Red '' '!!研读焦点'
            $n=Start-Cue $s
            Add-Text $s '六个专题（本组研读归纳）' 619 157 299 30 18 $C.Deep -Serif -Bold -Middle
            for ($j=0;$j -lt 6;$j++) {
                $r=$d.links[$j];$y=196+44*$j
                Add-Box $s 619 $y 44 30 $C.Cream '' '关联项'
                Add-Text $s $r[0] 620 $y 44 30 14.5 $C.Red -Bold -Align 2 -Middle
                Add-Rule $s 668 ($y+15) 693 ($y+15) $C.Gold 1.1 $true
                Add-Text $s $r[1] 700 $y 219 30 19.5 $C.Deep -Bold -Middle
            }
            Add-Cue $s $n -Trigger click -Duration .42
        }
        12 {
            Add-Heading $s $d '第1、9项　领导与建设'
            Add-StudyTrack $s 0
            $n=Start-Cue $s
            Add-Rule $s 42 151 916 151 $C.Gold .8
            Add-Text $s '充分发挥党总揽全局、协调各方的领导核心作用' 43 159 879 54 31 $C.Deep -Calligraphy -Middle -SingleLine
            Add-Cue $s $n
            for($j=0;$j -lt 3;$j++) {
                $n=Start-Cue $s
                $r=$d.rows[$j];$x=42+298*$j
                Add-Box $s $x 231 274 161 $C.White $C.Rule '关系底色'
                Add-Box $s $x 231 274 3 $C.Red '' '关系页签'
                Add-Block $s $r[0] $r[1] ($x+14) 242 246 144 -TitleSize 22 -BodySize 18.5
                if ($j -lt 2) { Add-Rule $s ($x+279) 315 ($x+295) 315 $C.Red 1.4 $true }
                Add-Cue $s $n -Duration .32
            }
            $n=Start-Cue $s
            Add-Rule $s 774 396 774 448 $C.Gold 1.4
            Add-Rule $s 774 448 171 448 $C.Gold 1.4
            Add-Rule $s 171 448 171 395 $C.Gold 1.4 $true
            Add-Text $s $d.bridge 205 452 563 31 17 $C.Deep -Bold -Align 2 -Middle -SingleLine
            Add-Cue $s $n
        }
        13 {
            Add-Heading $s $d '第2项　人民立场'
            Add-StudyTrack $s 1
            $keys=@('founding','workers','rural-school')
            $caps=@('1949年，开国大典群众','20世纪60年代初，大庆油田工人','2018年，小岗学校课堂')
            for ($j=0;$j -lt 3;$j++) {
                $n=Start-Cue $s
                $r=$d.rows[$j];$x=42+297*$j
                Add-Photo $s $keys[$j] $x 147 281 158 $caps[$j] .50 .5 -Bleed
                Add-Text $s $r[0] $x 313 278 23 15.5 $C.Red -Bold -Middle
                Add-Block $s $r[1] $r[2] $x 344 277 122 -TitleSize 22 -BodySize 18.5
                if ($j -gt 0) { Add-Rule $s ($x-22) 359 ($x-4) 359 $C.Gold 1.1 $true }
                Add-Cue $s $n -Duration .34
            }
        }
        14 {
            Add-Heading $s $d '第3项　理论创新' -Dark -Display
            Add-StudyTrack $s 2 -Dark
            $n=Start-Cue $s
            Add-Text $s '马克思主义基本原理' 42 145 573 50 29 $C.LightGold -Serif -Bold -Align 2 -Middle
            Add-Rule $s 327 196 327 210 $C.Gold 1.1
            Add-Rule $s 175 210 470 210 $C.Gold 1.1
            for($j=0;$j -lt 2;$j++){
                $x=42+297*$j;$r=$d.rows[$j]
                Add-Rule $s ($x+134) 210 ($x+134) 228 $C.Gold 1.1 $true
                Add-Block $s $r[0] $r[1] $x 230 276 112 -Dark -TitleSize 17.5 -BodySize 18
            }
            Add-Box $s 651 151 267 327 $C.Cream '' '2023年文献页'
            Add-Box $s 658 158 253 313 '' $C.Rule '文献页内框'
            Add-Ornament $s 'mao-paperclip.png' '文献页纸夹' 877 135 18 53
            Add-Text $s '2023年6月2日' 669 174 234 27 16 $C.Red -Bold -Middle
            Add-Text $s "文化传承发展`n座谈会" 669 207 232 73 23 $C.Deep -Serif -Bold
            Add-Rule $s 669 290 898 290 $C.Gold 1
            Add-Text $s "彼此契合`n互相成就" 669 303 232 75 27 $C.Deep -Calligraphy
            Add-Text $s '民为邦本与人民至上相通，各有历史内涵。' 669 390 225 75 17.5 $C.Ink
            Add-Cue $s $n -Duration .43
            $n=Start-Cue $s
            Add-Rule $s 177 347 177 360 $C.Gold 1.2
            Add-Rule $s 474 347 474 360 $C.Gold 1.2
            Add-Rule $s 177 360 474 360 $C.Gold 1.2
            Add-Rule $s 325 360 325 377 $C.Gold 1.2 $true
            Add-Text $s '理论创新' 191 380 270 38 25 $C.LightGold -Serif -Bold -Align 2 -Middle
            Add-Rule $s 325 419 325 434 $C.Gold 1.2 $true
            Add-Text $s '指导实践并接受检验' 168 439 315 34 20 $C.White -Bold -Align 2 -Middle
            Add-Rule $s 486 456 610 456 $C.Gold 1.2
            Add-Rule $s 610 456 610 196 $C.Gold 1.2
            Add-Rule $s 610 196 505 196 $C.Gold 1.2 $true
            Add-Text $s '实践提出新问题' 498 413 109 41 14 $C.LightGold -Middle
            Add-Cue $s $n -Trigger click -Duration .43
        }
        15 {
            Add-Heading $s $d '第4项　发展道路'
            Add-StudyTrack $s 3
            for($j=0;$j -lt 3;$j++){
                $n=Start-Cue $s
                $r=$d.rows[$j];$y=145+$j*93
                Add-Text $s $r[1] 42 ($y+5) 206 32 15.5 $C.Red -Bold -Middle
                Add-Text $s $r[0] 43 ($y+40) 209 37 23 $C.Deep -Serif -Bold -Middle -SingleLine
                Add-Rule $s 268 ($y+9) 268 ($y+82) $C.Gold 1.05
                Add-Text $s $r[2] 289 ($y+4) 625 79 21 $C.Ink -Middle
                Add-Cue $s $n -Duration .33
            }
            $n=Start-Cue $s
            Add-Rule $s 43 452 913 452 $C.Gold 1.4 $true
            Add-Text $s '2035年　基本实现社会主义现代化' 44 456 427 31 17 $C.Deep -Bold -Middle -SingleLine
            Add-Text $s '本世纪中叶　建成社会主义现代化强国' 492 456 424 31 17 $C.Deep -Bold -Middle -SingleLine
            Add-Cue $s $n -Effect wipe -Duration .45
        }
        16 {
            Add-Heading $s $d '第5、7项　发展与安全'
            Add-StudyTrack $s 4
            $n=Start-Cue $s
            for($j=0;$j -lt 3;$j++){
                $r=$d.rows[$j];$y=148+$j*109
                Add-Text $s $r[0] 43 $y 373 23 15 $C.Red -Bold -Middle
                Add-Block $s $r[1] $r[2] 43 ($y+23) 392 86 -TitleSize 20.5 -BodySize 18.5
            }
            Add-Cue $s $n
            $n=Start-Cue $s
            Add-Box $s 465 162 450 285 $C.Deep '' '双向关系底板'
            Add-Box $s 474 170 432 269 '' $C.Gold '双向关系内框'
            Add-Text $s '发展' 488 252 111 63 42 $C.LightGold -Calligraphy -Align 2 -Middle
            Add-Text $s '安全' 776 252 115 63 42 $C.LightGold -Calligraphy -Align 2 -Middle
            Add-Rule $s 590 263 781 263 $C.Gold 2 $true
            Add-Rule $s 781 319 590 319 $C.Gold 2 $true
            Add-Text $s '积累保障能力' 591 229 190 28 16 $C.White -Align 2 -Middle
            Add-Text $s '保持稳定条件' 591 329 190 28 16 $C.White -Align 2 -Middle
            Add-Text $s '在发展决策中识别风险，把保障能力纳入部署。' 483 389 414 47 17.5 $C.White -Align 2 -Middle
            Add-Text $s $d.bridge 465 455 450 30 16 $C.Deep -Middle -SingleLine
            Add-Cue $s $n -Duration .45
        }
        17 {
            Add-Heading $s $d '第6、8项　团结与合作'
            Add-StudyTrack $s 5
            $n=Start-Cue $s
            Add-Photo $s 'geneva' 42 149 234 326 '2017年，日内瓦万国宫演讲' .50 .50 -Bleed
            Add-Text $s '推进民族复兴' 302 145 613 56 28 $C.Deep -Serif -Bold -Align 2 -Middle
            Add-Rule $s 609 201 609 217 $C.Gold 1.3
            Add-Rule $s 448 217 760 217 $C.Gold 1.3
            for($j=0;$j -lt 2;$j++){
                $r=$d.rows[$j];$x=302+310*$j
                Add-Rule $s ($x+146) 217 ($x+146) 243 $C.Gold 1.2 $true
                Add-Text $s $r[0] $x 249 290 22 14.5 $C.Red -Bold -Middle
                Add-Block $s $r[1] $r[2] $x 272 290 118 -BodySize 18.5
            }
            Add-Cue $s $n
            $n=Start-Cue $s
            Add-Rule $s 302 397 915 397 $C.Gold 1
            Add-Text $s $d.rows[2][1] 302 404 613 28 20 $C.Deep -Serif -Bold -Middle
            Add-Text $s $d.rows[2][2] 302 438 613 54 16.5 $C.Ink
            Add-Cue $s $n
        }
        18 {
            Add-Heading $s $d '教材对读' -Display
            Add-Photo $s 'textbook-cover' 42 156 191 266 '' .50 .50 -Fit -Bleed
            Add-Text $s '2023年版统编教材' 42 438 191 28 16 $C.Deep -Bold -Align 2 -Middle
            for ($j=0;$j -lt 3;$j++) {
                $n=Start-Cue $s
                $r=$d.rows[$j];$y=148+$j*109
                Add-Rule $s 264 $y 914 $y $C.Rule 1
                Add-Text $s $r[0] 266 ($y+10) 641 35 24 $C.Deep -Serif -Bold -Middle -SingleLine
                Add-Text $s $r[1] 267 ($y+48) 641 24 17 $C.Red -Bold -Middle
                Add-Text $s $r[2] 267 ($y+76) 641 28 19.5 $C.Ink -Middle -SingleLine
                Add-Cue $s $n -Duration .32
            }
        }
        19 {
            Add-Heading $s $d '以人民为中心　昭觉实践'
            $keys = @('ladder-overview', 'home', 'village-school')
            $caps = @('阿土列尔村悬崖钢梯', '2020年，昭觉南坪社区', '2026年，昭觉安置点学校')
            $focus = @(0.95, 0.97, 0.53)
            for($j=0;$j -lt 3;$j++) {
                $n=Start-Cue $s
                $x=42+296*$j
                Add-Photo $s $keys[$j] $x 155 281 202 $caps[$j] .94 $focus[$j] -Bleed
                if ($j -gt 0) { Add-Rule $s ($x-25) 391 ($x-5) 391 $C.Gold 1.2 $true }
                Add-Block $s $d.rows[$j][0] $d.rows[$j][1] $x 375 277 130 -TitleSize 22 -BodySize 18.5
                Add-Cue $s $n
            }
        }
        20 {
            Add-Heading $s $d '全过程人民民主　虹桥实践'
            Add-Photo $s 'crossing' 42 150 538 202 '上海市盲童学校附近试点路口' .51 .55 -Bleed
            Add-Photo $s 'crossing-detail' 597 150 321 202 '路口过街提示试点设备' .61 .55 -Bleed
            for($j=0;$j -lt 3;$j++) {
                $n=Start-Cue $s
                $r=$d.rows[$j];$x=42+296*$j
                Add-Text $s $r[0] $x 365 269 23 15 $C.Red -Bold -Middle
                Add-Block $s $r[1] $r[2] $x 392 268 116 -BodySize 17.5
                if ($j -gt 0) { Add-Rule $s ($x-28) 406 ($x-5) 406 $C.Gold 1.2 $true }
                Add-Cue $s $n -Duration .30
            }
        }
        21 {
            Add-Heading $s $d '青年寄语' -Display
            for($j=0;$j -lt 2;$j++) {
                $n=Start-Cue $s
                $x=42+443*$j
                $key=@('youth','campus')[$j];$cap=@('2021年，庆祝大会青少年代表献词','东北大学校园')[$j]
                Add-Photo $s $key $x 152 426 226 $cap .54 .42 -Bleed
                Add-Block $s $d.rows[$j][0] $d.rows[$j][1] $x 382 424 75 -TitleSize 22 -BodySize 18.5
                Add-Cue $s $n
            }
            Add-Box $s 43 504 37 3 $C.Red '' '!!开新局'
            $n=Start-Cue $s
            Add-Box $s 42 462 874 37 $C.Cream '' '实践提示底色'
            Add-Text $s $d.rows[2][0] 53 463 130 34 16.5 $C.Red -Bold -Middle -SingleLine
            Add-Text $s $d.rows[2][1] 184 463 718 34 17.5 $C.Deep -Middle -SingleLine
            Add-Cue $s $n
        }
        22 {
            Add-Heading $s $d '' -Dark -Display
            Add-Box $s 43 136 82 3 $C.LightGold '' '!!开新局'
            $n=Start-Cue $s
            for($j=0;$j -lt 2;$j++) {
                $y=164+141*$j
                Add-Rule $s 43 $y 302 $y $C.Gold .85
                Add-Block $s $d.rows[$j][0] $d.rows[$j][1] 43 ($y+8) 253 109 -Dark -TitleSize 23 -BodySize 19
            }
            Add-Cue $s $n -Duration .32
            $n=Start-Cue $s
            Add-Rule $s 304 213 323 213 $C.Gold 1.25
            Add-Rule $s 304 353 323 353 $C.Gold 1.25
            Add-Rule $s 323 213 323 353 $C.Gold 1.25
            Add-Rule $s 323 244 347 244 $C.Gold 1.25 $true
            Add-Block $s $d.rows[2][0] $d.rows[2][1] 361 169 252 122 -Dark -TitleSize 23 -BodySize 19
            Add-Cue $s $n -Duration .35
            $n=Start-Cue $s
            Add-Rule $s 473 281 473 325 $C.Gold 1.2 $true
            Add-Block $s $d.rows[3][0] $d.rows[3][1] 361 327 252 130 -Dark -TitleSize 23 -BodySize 19
            Add-Cue $s $n -Duration .36
            $n=Start-Cue $s
            Add-Rule $s 613 407 650 407 $C.Gold 1.3 $true
            Add-Box $s 660 165 248 293 $C.Deep $C.Gold '数字研读书封面' 5
            Add-Box $s 669 173 230 277 '' $C.Gold '封面内框' 5
            Add-Ornament $s 'mao-book.png' '书封图标' 774 192 20 18.5
            Add-Text $s '东北大学　经典研读' 681 219 205 26 14.5 $C.LightGold -Serif -Align 2 -Middle
            Add-Text $s "百年回望，`n何以开新局" 682 247 204 109 34 $C.LightGold -Calligraphy -Align 2 -Middle
            Add-Rule $s 699 367 870 367 $C.Gold .75
            Add-Box $s 705 389 158 38 $C.LightGold '' '入口底色' 5
            Add-Text $s '打开数字研读书' 709 388 150 39 17 $C.Wine -Bold -Align 2 -Middle
            Add-Box $s 660 165 248 293 $C.Deep '' '打开数字研读书链接'
            $linkArea = $s.Shapes.Item($s.Shapes.Count)
            $linkArea.Fill.Transparency = 1
            $linkArea.AlternativeText = '打开数字研读书'
            $action = $linkArea.ActionSettings.Item(1)
            $action.Action = 7
            $action.Hyperlink.Address = 'https://2711944586.github.io/xg/#cover'
            Add-Cue $s $n
        }
    }
    if ($page -ne 1 -and $page -notin (12..17)) {
        Add-Folio $s $page -Dark:($page -in 10,22)
    }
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
            Add-Transition $s $Slides[$i]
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
