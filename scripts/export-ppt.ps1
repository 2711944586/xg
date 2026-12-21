param(
    [Parameter(Mandatory)][string]$InputPath,
    [Parameter(Mandatory)][string]$PdfPath,
    [string]$PreviewPath
)

$ErrorActionPreference = 'Stop'
$app = New-Object -ComObject PowerPoint.Application
$deck = $app.Presentations.Open($InputPath, -1, 0, 0)
try {
    $deck.SaveAs($PdfPath, 32)
    if ($PreviewPath) {
        [void](New-Item -ItemType Directory -Path $PreviewPath -Force)
        for ($i = 1; $i -le $deck.Slides.Count; $i++) {
            $deck.Slides.Item($i).Export((Join-Path $PreviewPath ('{0:00}.png' -f $i)), 'PNG', 1600, 900)
        }
    }
} finally {
    $deck.Close()
}
