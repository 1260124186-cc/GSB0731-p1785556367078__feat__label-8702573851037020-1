' ============================================
' excel办公用品统计分析系统 - Excel工作簿自动创建脚本
' CreateExcelWorkbook.vbs
' 
' 使用方法：双击运行此脚本，将自动创建包含VBA代码的Excel文件
' ============================================

Option Explicit

Dim objExcel, objWorkbook, objVBProject
Dim objFSO, objShell
Dim strScriptPath, strVBAPath, strOutputPath
Dim strModules(5), i

' 获取脚本所在目录
Set objFSO = CreateObject("Scripting.FileSystemObject")
Set objShell = CreateObject("WScript.Shell")
strScriptPath = objFSO.GetParentFolderName(WScript.ScriptFullName)
strVBAPath = strScriptPath
strOutputPath = objFSO.GetParentFolderName(strScriptPath) & "\excel办公用品统计分析系统.xlsm"

' VBA模块文件列表
strModules(0) = "Module_Main.bas"
strModules(1) = "Module_DataProcess.bas"
strModules(2) = "Module_Charts.bas"
strModules(3) = "Module_FileOps.bas"
strModules(4) = "Module_UI.bas"

' 创建Excel应用程序
On Error Resume Next
Set objExcel = CreateObject("Excel.Application")
If Err.Number <> 0 Then
    MsgBox "错误：无法启动Excel应用程序。请确保已安装Microsoft Excel。", vbCritical, "创建失败"
    WScript.Quit
End If
On Error GoTo 0

objExcel.Visible = False
objExcel.DisplayAlerts = False

' 创建新工作簿
Set objWorkbook = objExcel.Workbooks.Add

' 检查是否可以访问VBA项目（需要启用"信任对VBA项目对象模型的访问"）
On Error Resume Next
Set objVBProject = objWorkbook.VBProject
If Err.Number <> 0 Then
    objWorkbook.Close False
    objExcel.Quit
    MsgBox "错误：无法访问VBA项目。" & vbCrLf & vbCrLf & _
           "请按以下步骤启用：" & vbCrLf & _
           "1. 打开Excel" & vbCrLf & _
           "2. 文件 -> 选项 -> 信任中心" & vbCrLf & _
           "3. 信任中心设置 -> 宏设置" & vbCrLf & _
           "4. 勾选'信任对VBA项目对象模型的访问'" & vbCrLf & _
           "5. 重新运行此脚本", vbCritical, "需要启用VBA访问权限"
    WScript.Quit
End If
On Error GoTo 0

' 导入VBA模块
For i = 0 To 4
    If objFSO.FileExists(strVBAPath & "\" & strModules(i)) Then
        objVBProject.VBComponents.Import strVBAPath & "\" & strModules(i)
    End If
Next

' 创建系统介绍工作表
objWorkbook.Sheets(1).Name = "系统介绍"
With objWorkbook.Sheets("系统介绍")
    .Cells(1, 1).Value = "excel办公用品统计分析系统"
    .Cells(1, 1).Font.Size = 18
    .Cells(1, 1).Font.Bold = True
    .Range("A1:F1").Merge
    
    .Cells(3, 1).Value = "系统功能说明："
    .Cells(3, 1).Font.Bold = True
    
    .Cells(4, 1).Value = "1. 导入外部Excel文件（年度办公用品采购汇总单）"
    .Cells(5, 1).Value = "2. 自动清理空白行数据"
    .Cells(6, 1).Value = "3. 统计各部门年办公用品采购金额"
    .Cells(7, 1).Value = "4. 统计各部门年办公用品采购数量"
    .Cells(8, 1).Value = "5. 生成柱状图和扇形图"
    .Cells(9, 1).Value = "6. 导出统计结果到指定位置"
    
    .Cells(11, 1).Value = "使用方法："
    .Cells(11, 1).Font.Bold = True
    
    .Cells(12, 1).Value = "1. 点击下方的【开始统计分析】按钮"
    .Cells(13, 1).Value = "2. 在弹出的界面中选择要分析的Excel文件"
    .Cells(14, 1).Value = "3. 设置结果保存路径"
    .Cells(15, 1).Value = "4. 点击【开始分析】按钮"
    .Cells(16, 1).Value = "5. 查看生成的统计结果和图表"
    
    .Cells(18, 1).Value = "数据格式要求："
    .Cells(18, 1).Font.Bold = True
    
    .Cells(19, 1).Value = "导入的Excel文件需包含以下字段："
    .Cells(20, 1).Value = "部门、物品名称、规格型号、单位、数量、单价、金额、采购日期"
    
    .Columns("A").ColumnWidth = 60
End With

' 创建操作工作表
objWorkbook.Sheets.Add , objWorkbook.Sheets(objWorkbook.Sheets.Count)
objWorkbook.Sheets(objWorkbook.Sheets.Count).Name = "统计操作"

With objWorkbook.Sheets("统计操作")
    .Cells(2, 2).Value = "点击下方按钮开始统计分析"
    .Cells(2, 2).Font.Size = 14
    .Cells(2, 2).Font.Bold = True
    
    ' 创建按钮
    Dim objButton
    Set objButton = .Buttons.Add(50, 60, 150, 40)
    objButton.OnAction = "Main"
    objButton.Characters.Text = "开始统计分析"
    objButton.Font.Size = 12
    objButton.Font.Bold = True
End With

' 如果输出文件已存在，先删除
If objFSO.FileExists(strOutputPath) Then
    objFSO.DeleteFile strOutputPath
End If

' 保存为启用宏的工作簿
objWorkbook.SaveAs strOutputPath, 52  ' 52 = xlOpenXMLWorkbookMacroEnabled

objWorkbook.Close False
objExcel.Quit

Set objButton = Nothing
Set objVBProject = Nothing
Set objWorkbook = Nothing
Set objExcel = Nothing
Set objFSO = Nothing
Set objShell = Nothing

MsgBox "Excel工作簿创建成功！" & vbCrLf & vbCrLf & _
       "文件位置：" & strOutputPath & vbCrLf & vbCrLf & _
       "请双击打开该文件，然后点击【开始统计分析】按钮使用系统。", _
       vbInformation, "创建成功"
