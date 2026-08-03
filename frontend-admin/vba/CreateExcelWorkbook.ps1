# ============================================
# excel办公用品统计分析系统 - Excel工作簿自动创建脚本
# CreateExcelWorkbook.ps1
# 
# 使用方法：右键选择"使用PowerShell运行"
# ============================================

$ErrorActionPreference = "Stop"

# 获取脚本所在目录
$scriptPath = Split-Path -Parent $MyInvocation.MyCommand.Path
$outputPath = Join-Path (Split-Path -Parent $scriptPath) "excel办公用品统计分析系统.xlsm"

Write-Host "============================================" -ForegroundColor Cyan
Write-Host "excel办公用品统计分析系统 - 工作簿创建工具" -ForegroundColor Cyan
Write-Host "============================================" -ForegroundColor Cyan
Write-Host ""

# 检查Excel是否安装
try {
    $excel = New-Object -ComObject Excel.Application
    Write-Host "[√] Excel应用程序已找到" -ForegroundColor Green
} catch {
    Write-Host "[×] 错误：未安装Microsoft Excel" -ForegroundColor Red
    Write-Host "请安装Microsoft Excel后重试" -ForegroundColor Yellow
    Read-Host "按Enter键退出"
    exit 1
}

$excel.Visible = $false
$excel.DisplayAlerts = $false

try {
    # 创建新工作簿
    Write-Host "[*] 正在创建工作簿..." -ForegroundColor Yellow
    $workbook = $excel.Workbooks.Add()
    
    # 检查VBA访问权限
    try {
        $vbProject = $workbook.VBProject
        Write-Host "[√] VBA项目访问权限已启用" -ForegroundColor Green
    } catch {
        Write-Host "[×] 错误：无法访问VBA项目" -ForegroundColor Red
        Write-Host ""
        Write-Host "请按以下步骤启用VBA访问权限：" -ForegroundColor Yellow
        Write-Host "1. 打开Excel" -ForegroundColor White
        Write-Host "2. 文件 -> 选项 -> 信任中心" -ForegroundColor White
        Write-Host "3. 信任中心设置 -> 宏设置" -ForegroundColor White
        Write-Host "4. 勾选'信任对VBA项目对象模型的访问'" -ForegroundColor White
        Write-Host "5. 重新运行此脚本" -ForegroundColor White
        $workbook.Close($false)
        $excel.Quit()
        [System.Runtime.Interopservices.Marshal]::ReleaseComObject($excel) | Out-Null
        Read-Host "按Enter键退出"
        exit 1
    }
    
    # 导入VBA模块
    $modules = @(
        "Module_Main.bas",
        "Module_DataProcess.bas",
        "Module_Charts.bas",
        "Module_FileOps.bas",
        "Module_UI.bas"
    )
    
    Write-Host "[*] 正在导入VBA模块..." -ForegroundColor Yellow
    foreach ($module in $modules) {
        $modulePath = Join-Path $scriptPath $module
        if (Test-Path $modulePath) {
            $vbProject.VBComponents.Import($modulePath)
            Write-Host "    已导入: $module" -ForegroundColor Gray
        } else {
            Write-Host "    未找到: $module" -ForegroundColor DarkYellow
        }
    }
    Write-Host "[√] VBA模块导入完成" -ForegroundColor Green
    
    # 创建系统介绍工作表
    Write-Host "[*] 正在创建工作表..." -ForegroundColor Yellow
    $sheet1 = $workbook.Sheets.Item(1)
    $sheet1.Name = "系统介绍"
    
    $sheet1.Cells.Item(1, 1) = "excel办公用品统计分析系统"
    $sheet1.Cells.Item(1, 1).Font.Size = 18
    $sheet1.Cells.Item(1, 1).Font.Bold = $true
    $sheet1.Range("A1:F1").Merge()
    
    $sheet1.Cells.Item(3, 1) = "系统功能说明："
    $sheet1.Cells.Item(3, 1).Font.Bold = $true
    
    $sheet1.Cells.Item(4, 1) = "1. 导入外部Excel文件（年度办公用品采购汇总单）"
    $sheet1.Cells.Item(5, 1) = "2. 自动清理空白行数据"
    $sheet1.Cells.Item(6, 1) = "3. 统计各部门年办公用品采购金额"
    $sheet1.Cells.Item(7, 1) = "4. 统计各部门年办公用品采购数量"
    $sheet1.Cells.Item(8, 1) = "5. 生成柱状图和扇形图"
    $sheet1.Cells.Item(9, 1) = "6. 导出统计结果到指定位置"
    
    $sheet1.Cells.Item(11, 1) = "使用方法："
    $sheet1.Cells.Item(11, 1).Font.Bold = $true
    
    $sheet1.Cells.Item(12, 1) = "1. 切换到【统计操作】工作表"
    $sheet1.Cells.Item(13, 1) = "2. 点击【开始统计分析】按钮"
    $sheet1.Cells.Item(14, 1) = "3. 在弹出的界面中选择要分析的Excel文件"
    $sheet1.Cells.Item(15, 1) = "4. 设置结果保存路径"
    $sheet1.Cells.Item(16, 1) = "5. 点击【开始分析】查看统计结果和图表"
    
    $sheet1.Cells.Item(18, 1) = "数据格式要求（参考年度办公用品采购汇总单-12.18）："
    $sheet1.Cells.Item(18, 1).Font.Bold = $true
    
    $sheet1.Cells.Item(19, 1) = "导入的Excel文件需包含以下字段："
    $sheet1.Cells.Item(20, 1) = "部门、物品名称、规格型号、单位、数量、单价、金额、采购日期"
    
    $sheet1.Cells.Item(22, 1) = "示例数据格式："
    $sheet1.Cells.Item(22, 1).Font.Bold = $true
    
    # 添加示例表头
    $headers = @("部门", "物品名称", "规格型号", "单位", "数量", "单价", "金额", "采购日期")
    for ($i = 0; $i -lt $headers.Length; $i++) {
        $sheet1.Cells.Item(23, $i + 1) = $headers[$i]
        $sheet1.Cells.Item(23, $i + 1).Font.Bold = $true
        $sheet1.Cells.Item(23, $i + 1).Interior.Color = 15773696  # 浅蓝色
    }
    
    # 添加示例数据
    $sampleData = @(
        @("人事部", "打印纸", "A4 70g", "箱", 10, 85, 850, "2024-01-15"),
        @("财务部", "签字笔", "0.5mm黑色", "盒", 20, 15, 300, "2024-02-20"),
        @("技术部", "文件夹", "A4双夹", "个", 50, 8, 400, "2024-03-10")
    )
    
    for ($row = 0; $row -lt $sampleData.Length; $row++) {
        for ($col = 0; $col -lt $sampleData[$row].Length; $col++) {
            $sheet1.Cells.Item(24 + $row, $col + 1) = $sampleData[$row][$col]
        }
    }
    
    $sheet1.Columns.Item("A").ColumnWidth = 15
    $sheet1.Columns.Item("B").ColumnWidth = 15
    $sheet1.Columns.Item("C").ColumnWidth = 15
    $sheet1.Columns.Item("D").ColumnWidth = 8
    $sheet1.Columns.Item("E").ColumnWidth = 8
    $sheet1.Columns.Item("F").ColumnWidth = 10
    $sheet1.Columns.Item("G").ColumnWidth = 10
    $sheet1.Columns.Item("H").ColumnWidth = 15
    
    # 创建操作工作表
    $sheet2 = $workbook.Sheets.Add([System.Reflection.Missing]::Value, $workbook.Sheets.Item($workbook.Sheets.Count))
    $sheet2.Name = "统计操作"
    
    $sheet2.Cells.Item(2, 2) = "excel办公用品统计分析系统"
    $sheet2.Cells.Item(2, 2).Font.Size = 16
    $sheet2.Cells.Item(2, 2).Font.Bold = $true
    
    $sheet2.Cells.Item(4, 2) = "点击下方按钮开始统计分析"
    $sheet2.Cells.Item(4, 2).Font.Size = 12
    
    # 创建按钮
    $button = $sheet2.Buttons().Add(50, 80, 180, 50)
    $button.OnAction = "Main"
    $button.Characters().Text = "开始统计分析"
    $button.Font.Size = 14
    $button.Font.Bold = $true
    
    Write-Host "[√] 工作表创建完成" -ForegroundColor Green
    
    # 删除已存在的文件
    if (Test-Path $outputPath) {
        Remove-Item $outputPath -Force
    }
    
    # 保存工作簿
    Write-Host "[*] 正在保存工作簿..." -ForegroundColor Yellow
    $workbook.SaveAs($outputPath, 52)  # 52 = xlOpenXMLWorkbookMacroEnabled
    Write-Host "[√] 工作簿保存成功" -ForegroundColor Green
    
    $workbook.Close($false)
    $excel.Quit()
    [System.Runtime.Interopservices.Marshal]::ReleaseComObject($excel) | Out-Null
    
    Write-Host ""
    Write-Host "============================================" -ForegroundColor Green
    Write-Host "创建成功！" -ForegroundColor Green
    Write-Host "============================================" -ForegroundColor Green
    Write-Host ""
    Write-Host "文件位置: $outputPath" -ForegroundColor White
    Write-Host ""
    Write-Host "使用方法:" -ForegroundColor Yellow
    Write-Host "1. 双击打开生成的Excel文件" -ForegroundColor White
    Write-Host "2. 如提示启用宏，请点击【启用内容】" -ForegroundColor White
    Write-Host "3. 切换到【统计操作】工作表" -ForegroundColor White
    Write-Host "4. 点击【开始统计分析】按钮" -ForegroundColor White
    Write-Host ""
    
    # 询问是否打开文件
    $response = Read-Host "是否立即打开Excel文件？(Y/N)"
    if ($response -eq "Y" -or $response -eq "y") {
        Start-Process $outputPath
    }
    
} catch {
    Write-Host "[×] 发生错误: $_" -ForegroundColor Red
    if ($workbook) { $workbook.Close($false) }
    if ($excel) { $excel.Quit() }
    Read-Host "按Enter键退出"
    exit 1
}
