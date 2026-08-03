# ============================================
# 创建示例Excel文件脚本
# CreateSampleExcel.ps1
# 
# 使用方法：右键选择"使用PowerShell运行"
# ============================================

$ErrorActionPreference = "Stop"

$scriptPath = Split-Path -Parent $MyInvocation.MyCommand.Path
$csvPath = Join-Path $scriptPath "示例数据-年度办公用品采购汇总单.csv"
$outputPath = Join-Path $scriptPath "示例数据-年度办公用品采购汇总单.xlsx"

Write-Host "============================================" -ForegroundColor Cyan
Write-Host "创建示例Excel数据文件" -ForegroundColor Cyan
Write-Host "============================================" -ForegroundColor Cyan
Write-Host ""

# 检查CSV文件是否存在
if (-not (Test-Path $csvPath)) {
    Write-Host "[×] 错误：未找到CSV源文件" -ForegroundColor Red
    Read-Host "按Enter键退出"
    exit 1
}

try {
    $excel = New-Object -ComObject Excel.Application
    Write-Host "[√] Excel应用程序已启动" -ForegroundColor Green
} catch {
    Write-Host "[×] 错误：未安装Microsoft Excel" -ForegroundColor Red
    Read-Host "按Enter键退出"
    exit 1
}

$excel.Visible = $false
$excel.DisplayAlerts = $false

try {
    Write-Host "[*] 正在创建示例Excel文件..." -ForegroundColor Yellow
    
    # 创建新工作簿
    $workbook = $excel.Workbooks.Add()
    $sheet = $workbook.Sheets.Item(1)
    $sheet.Name = "采购数据"
    
    # 读取CSV数据
    $csvData = Import-Csv -Path $csvPath -Encoding UTF8
    
    # 写入表头
    $headers = @("部门", "物品名称", "规格型号", "单位", "数量", "单价", "金额", "采购日期")
    for ($i = 0; $i -lt $headers.Length; $i++) {
        $sheet.Cells.Item(1, $i + 1) = $headers[$i]
        $sheet.Cells.Item(1, $i + 1).Font.Bold = $true
        $sheet.Cells.Item(1, $i + 1).Interior.Color = 15773696  # 浅蓝色
    }
    
    # 写入数据
    $row = 2
    foreach ($record in $csvData) {
        $sheet.Cells.Item($row, 1) = $record.部门
        $sheet.Cells.Item($row, 2) = $record.物品名称
        $sheet.Cells.Item($row, 3) = $record.规格型号
        $sheet.Cells.Item($row, 4) = $record.单位
        $sheet.Cells.Item($row, 5) = [int]$record.数量
        $sheet.Cells.Item($row, 6) = [double]$record.单价
        $sheet.Cells.Item($row, 7) = [double]$record.金额
        $sheet.Cells.Item($row, 8) = $record.采购日期
        $row++
    }
    
    Write-Host "[√] 数据写入完成，共 $($csvData.Count) 条记录" -ForegroundColor Green
    
    # 设置列宽
    $sheet.Columns.Item("A").ColumnWidth = 12
    $sheet.Columns.Item("B").ColumnWidth = 15
    $sheet.Columns.Item("C").ColumnWidth = 15
    $sheet.Columns.Item("D").ColumnWidth = 8
    $sheet.Columns.Item("E").ColumnWidth = 8
    $sheet.Columns.Item("F").ColumnWidth = 10
    $sheet.Columns.Item("G").ColumnWidth = 10
    $sheet.Columns.Item("H").ColumnWidth = 12
    
    # 设置数据区域边框
    $dataRange = $sheet.Range("A1:H$row")
    $dataRange.Borders.LineStyle = 1
    
    # 设置数字格式
    $sheet.Columns.Item("E").NumberFormat = "0"
    $sheet.Columns.Item("F").NumberFormat = "0.00"
    $sheet.Columns.Item("G").NumberFormat = "0.00"
    
    # 删除已存在的文件
    if (Test-Path $outputPath) {
        Remove-Item $outputPath -Force
    }
    
    # 保存文件
    $workbook.SaveAs($outputPath, 51)  # 51 = xlOpenXMLWorkbook (.xlsx)
    Write-Host "[√] 文件保存成功" -ForegroundColor Green
    
    $workbook.Close($false)
    $excel.Quit()
    [System.Runtime.Interopservices.Marshal]::ReleaseComObject($excel) | Out-Null
    
    Write-Host ""
    Write-Host "============================================" -ForegroundColor Green
    Write-Host "示例Excel文件创建成功！" -ForegroundColor Green
    Write-Host "============================================" -ForegroundColor Green
    Write-Host ""
    Write-Host "文件位置: $outputPath" -ForegroundColor White
    Write-Host ""
    Write-Host "此文件可用于测试VBA统计分析功能" -ForegroundColor Yellow
    Write-Host ""
    
} catch {
    Write-Host "[×] 发生错误: $_" -ForegroundColor Red
    if ($workbook) { $workbook.Close($false) }
    if ($excel) { $excel.Quit() }
}

Read-Host "按Enter键退出"
