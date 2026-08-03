Attribute VB_Name = "Module_Main"
'========================================
' excel办公用品统计分析系统 - 主模块
' Module_Main.bas
' 功能：程序入口和主要控制逻辑
'========================================

Option Explicit

' 全局变量
Public g_SourceWorkbook As Workbook
Public g_SourceSheet As Worksheet
Public g_ResultWorkbook As Workbook
Public g_DataRange As Range
Public g_HeaderRow As Long
Public g_DataStartRow As Long
Public g_LastRow As Long
Public g_LastCol As Long

' 列索引映射
Public g_ColDepartment As Long
Public g_ColItemName As Long
Public g_ColSpecification As Long
Public g_ColUnit As Long
Public g_ColQuantity As Long
Public g_ColUnitPrice As Long
Public g_ColAmount As Long
Public g_ColDate As Long

' 常量定义
Public Const APP_NAME As String = "excel办公用品统计分析系统"
Public Const APP_VERSION As String = "1.0.0"

'========================================
' 主程序入口
'========================================
Public Sub Main()
    On Error GoTo ErrorHandler
    
    ' 显示主窗体
    UserForm_Main.Show
    
    Exit Sub
    
ErrorHandler:
    MsgBox "程序启动失败: " & Err.Description, vbCritical, APP_NAME
End Sub

'========================================
' 初始化分析
'========================================
Public Function InitializeAnalysis(ByVal filePath As String) As Boolean
    On Error GoTo ErrorHandler
    
    InitializeAnalysis = False
    
    ' 检查文件是否存在
    If Dir(filePath) = "" Then
        MsgBox "文件不存在: " & filePath, vbExclamation, APP_NAME
        Exit Function
    End If
    
    ' 打开源文件
    Application.ScreenUpdating = False
    Set g_SourceWorkbook = Workbooks.Open(filePath, ReadOnly:=True)
    Set g_SourceSheet = g_SourceWorkbook.Sheets(1)
    
    ' 查找数据范围
    If Not FindDataRange() Then
        MsgBox "无法识别数据范围", vbExclamation, APP_NAME
        g_SourceWorkbook.Close SaveChanges:=False
        Exit Function
    End If
    
    ' 识别列映射
    If Not DetectColumnMapping() Then
        MsgBox "无法识别数据列", vbExclamation, APP_NAME
        g_SourceWorkbook.Close SaveChanges:=False
        Exit Function
    End If
    
    Application.ScreenUpdating = True
    InitializeAnalysis = True
    
    Exit Function
    
ErrorHandler:
    Application.ScreenUpdating = True
    MsgBox "初始化失败: " & Err.Description, vbCritical, APP_NAME
    If Not g_SourceWorkbook Is Nothing Then
        g_SourceWorkbook.Close SaveChanges:=False
    End If
End Function

'========================================
' 查找数据范围
'========================================
Private Function FindDataRange() As Boolean
    Dim ws As Worksheet
    Dim lastRow As Long, lastCol As Long
    Dim headerRow As Long
    Dim i As Long, j As Long
    Dim cellValue As String
    Dim matchCount As Integer
    
    On Error GoTo ErrorHandler
    
    Set ws = g_SourceSheet
    FindDataRange = False
    
    ' 查找最后一行和最后一列
    lastRow = ws.Cells(ws.Rows.Count, 1).End(xlUp).Row
    lastCol = ws.Cells(1, ws.Columns.Count).End(xlToLeft).Column
    
    ' 扩展搜索范围
    For j = 1 To 10
        Dim tempLastRow As Long
        tempLastRow = ws.Cells(ws.Rows.Count, j).End(xlUp).Row
        If tempLastRow > lastRow Then lastRow = tempLastRow
    Next j
    
    ' 查找表头行
    Dim headerKeywords As Variant
    headerKeywords = Array("部门", "物品", "名称", "规格", "单位", "数量", "单价", "金额")
    
    For i = 1 To Application.Min(15, lastRow)
        matchCount = 0
        For j = 1 To lastCol
            cellValue = Trim(CStr(ws.Cells(i, j).Value))
            Dim k As Long
            For k = LBound(headerKeywords) To UBound(headerKeywords)
                If InStr(1, cellValue, headerKeywords(k), vbTextCompare) > 0 Then
                    matchCount = matchCount + 1
                    Exit For
                End If
            Next k
        Next j
        
        If matchCount >= 2 Then
            headerRow = i
            Exit For
        End If
    Next i
    
    If headerRow = 0 Then headerRow = 1
    
    g_HeaderRow = headerRow
    g_DataStartRow = headerRow + 1
    g_LastRow = lastRow
    g_LastCol = lastCol
    
    Set g_DataRange = ws.Range(ws.Cells(g_DataStartRow, 1), ws.Cells(g_LastRow, g_LastCol))
    
    FindDataRange = True
    Exit Function
    
ErrorHandler:
    FindDataRange = False
End Function

'========================================
' 检测列映射
'========================================
Private Function DetectColumnMapping() As Boolean
    Dim ws As Worksheet
    Dim j As Long
    Dim headerValue As String
    
    On Error GoTo ErrorHandler
    
    Set ws = g_SourceSheet
    DetectColumnMapping = False
    
    ' 初始化列索引
    g_ColDepartment = 0
    g_ColItemName = 0
    g_ColSpecification = 0
    g_ColUnit = 0
    g_ColQuantity = 0
    g_ColUnitPrice = 0
    g_ColAmount = 0
    g_ColDate = 0
    
    ' 遍历表头识别列
    For j = 1 To g_LastCol
        headerValue = Trim(CStr(ws.Cells(g_HeaderRow, j).Value))
        
        If InStr(1, headerValue, "部门", vbTextCompare) > 0 Or _
           InStr(1, headerValue, "单位", vbTextCompare) > 0 And g_ColDepartment = 0 Then
            If InStr(1, headerValue, "计量", vbTextCompare) = 0 Then
                g_ColDepartment = j
            End If
        End If
        
        If InStr(1, headerValue, "物品", vbTextCompare) > 0 Or _
           InStr(1, headerValue, "品名", vbTextCompare) > 0 Or _
           InStr(1, headerValue, "名称", vbTextCompare) > 0 Then
            If g_ColItemName = 0 Then g_ColItemName = j
        End If
        
        If InStr(1, headerValue, "规格", vbTextCompare) > 0 Or _
           InStr(1, headerValue, "型号", vbTextCompare) > 0 Then
            g_ColSpecification = j
        End If
        
        If (InStr(1, headerValue, "单位", vbTextCompare) > 0 Or _
           InStr(1, headerValue, "计量", vbTextCompare) > 0) And _
           Len(headerValue) <= 4 Then
            g_ColUnit = j
        End If
        
        If InStr(1, headerValue, "数量", vbTextCompare) > 0 Then
            g_ColQuantity = j
        End If
        
        If InStr(1, headerValue, "单价", vbTextCompare) > 0 Or _
           InStr(1, headerValue, "价格", vbTextCompare) > 0 Then
            g_ColUnitPrice = j
        End If
        
        If InStr(1, headerValue, "金额", vbTextCompare) > 0 Or _
           InStr(1, headerValue, "合计", vbTextCompare) > 0 Or _
           InStr(1, headerValue, "总价", vbTextCompare) > 0 Then
            g_ColAmount = j
        End If
        
        If InStr(1, headerValue, "日期", vbTextCompare) > 0 Or _
           InStr(1, headerValue, "时间", vbTextCompare) > 0 Then
            g_ColDate = j
        End If
    Next j
    
    ' 至少需要部门或物品名称列
    If g_ColDepartment > 0 Or g_ColItemName > 0 Then
        DetectColumnMapping = True
    End If
    
    Exit Function
    
ErrorHandler:
    DetectColumnMapping = False
End Function

'========================================
' 执行统计分析
'========================================
Public Function RunAnalysis() As Boolean
    On Error GoTo ErrorHandler
    
    RunAnalysis = False
    Application.ScreenUpdating = False
    Application.Calculation = xlCalculationManual
    
    ' 创建结果工作簿
    Set g_ResultWorkbook = Workbooks.Add
    
    ' 创建概览工作表
    CreateOverviewSheet
    
    ' 创建部门金额统计
    CreateDepartmentAmountSheet
    
    ' 创建部门数量统计
    CreateDepartmentQuantitySheet
    
    ' 创建Top物品统计
    CreateTopItemsSheet
    
    ' 创建图表
    CreateCharts
    
    Application.Calculation = xlCalculationAutomatic
    Application.ScreenUpdating = True
    
    RunAnalysis = True
    Exit Function
    
ErrorHandler:
    Application.Calculation = xlCalculationAutomatic
    Application.ScreenUpdating = True
    MsgBox "分析过程出错: " & Err.Description, vbCritical, APP_NAME
End Function

'========================================
' 创建概览工作表
'========================================
Private Sub CreateOverviewSheet()
    Dim ws As Worksheet
    Dim totalAmount As Double
    Dim totalQuantity As Double
    Dim deptCount As Long
    Dim itemCount As Long
    Dim recordCount As Long
    
    ' 获取第一个工作表并重命名
    Set ws = g_ResultWorkbook.Sheets(1)
    ws.Name = "概览"
    
    ' 计算统计数据
    totalAmount = CalculateTotalAmount()
    totalQuantity = CalculateTotalQuantity()
    deptCount = CountUniqueDepartments()
    itemCount = CountUniqueItems()
    recordCount = CountValidRecords()
    
    ' 写入概览数据
    ws.Cells(1, 1).Value = "办公用品采购统计分析报告"
    ws.Cells(1, 1).Font.Bold = True
    ws.Cells(1, 1).Font.Size = 16
    
    ws.Cells(3, 1).Value = "生成时间:"
    ws.Cells(3, 2).Value = Now()
    
    ws.Cells(5, 1).Value = "=== 数据概览 ==="
    ws.Cells(5, 1).Font.Bold = True
    
    ws.Cells(7, 1).Value = "采购总金额:"
    ws.Cells(7, 2).Value = totalAmount
    ws.Cells(7, 2).NumberFormat = "¥#,##0.00"
    
    ws.Cells(8, 1).Value = "采购总数量:"
    ws.Cells(8, 2).Value = totalQuantity
    
    ws.Cells(9, 1).Value = "涉及部门数:"
    ws.Cells(9, 2).Value = deptCount
    
    ws.Cells(10, 1).Value = "物品种类数:"
    ws.Cells(10, 2).Value = itemCount
    
    ws.Cells(11, 1).Value = "记录总数:"
    ws.Cells(11, 2).Value = recordCount
    
    ' 调整列宽
    ws.Columns("A:B").AutoFit
End Sub

'========================================
' 计算总金额
'========================================
Private Function CalculateTotalAmount() As Double
    Dim total As Double
    Dim i As Long
    Dim cellValue As Variant
    
    total = 0
    
    If g_ColAmount > 0 Then
        For i = g_DataStartRow To g_LastRow
            cellValue = g_SourceSheet.Cells(i, g_ColAmount).Value
            If IsNumeric(cellValue) Then
                total = total + CDbl(cellValue)
            End If
        Next i
    End If
    
    CalculateTotalAmount = total
End Function

'========================================
' 计算总数量
'========================================
Private Function CalculateTotalQuantity() As Double
    Dim total As Double
    Dim i As Long
    Dim cellValue As Variant
    
    total = 0
    
    If g_ColQuantity > 0 Then
        For i = g_DataStartRow To g_LastRow
            cellValue = g_SourceSheet.Cells(i, g_ColQuantity).Value
            If IsNumeric(cellValue) Then
                total = total + CDbl(cellValue)
            End If
        Next i
    End If
    
    CalculateTotalQuantity = total
End Function

'========================================
' 统计唯一部门数
'========================================
Private Function CountUniqueDepartments() As Long
    Dim dict As Object
    Dim i As Long
    Dim deptName As String
    
    Set dict = CreateObject("Scripting.Dictionary")
    
    If g_ColDepartment > 0 Then
        For i = g_DataStartRow To g_LastRow
            deptName = Trim(CStr(g_SourceSheet.Cells(i, g_ColDepartment).Value))
            If Len(deptName) > 0 And Not dict.Exists(deptName) Then
                dict.Add deptName, 1
            End If
        Next i
    End If
    
    CountUniqueDepartments = dict.Count
End Function

'========================================
' 统计唯一物品数
'========================================
Private Function CountUniqueItems() As Long
    Dim dict As Object
    Dim i As Long
    Dim itemName As String
    
    Set dict = CreateObject("Scripting.Dictionary")
    
    If g_ColItemName > 0 Then
        For i = g_DataStartRow To g_LastRow
            itemName = Trim(CStr(g_SourceSheet.Cells(i, g_ColItemName).Value))
            If Len(itemName) > 0 And Not dict.Exists(itemName) Then
                dict.Add itemName, 1
            End If
        Next i
    End If
    
    CountUniqueItems = dict.Count
End Function

'========================================
' 统计有效记录数
'========================================
Private Function CountValidRecords() As Long
    Dim count As Long
    Dim i As Long
    Dim hasData As Boolean
    
    count = 0
    
    For i = g_DataStartRow To g_LastRow
        hasData = False
        
        If g_ColDepartment > 0 Then
            If Len(Trim(CStr(g_SourceSheet.Cells(i, g_ColDepartment).Value))) > 0 Then
                hasData = True
            End If
        End If
        
        If g_ColItemName > 0 Then
            If Len(Trim(CStr(g_SourceSheet.Cells(i, g_ColItemName).Value))) > 0 Then
                hasData = True
            End If
        End If
        
        If hasData Then count = count + 1
    Next i
    
    CountValidRecords = count
End Function

'========================================
' 创建部门金额统计工作表
'========================================
Private Sub CreateDepartmentAmountSheet()
    Call Module_DataProcess.CreateDepartmentStats(g_ResultWorkbook, "部门金额统计", g_ColAmount)
End Sub

'========================================
' 创建部门数量统计工作表
'========================================
Private Sub CreateDepartmentQuantitySheet()
    Call Module_DataProcess.CreateDepartmentStats(g_ResultWorkbook, "部门数量统计", g_ColQuantity)
End Sub

'========================================
' 创建Top物品统计工作表
'========================================
Private Sub CreateTopItemsSheet()
    Call Module_DataProcess.CreateTopItemsStats(g_ResultWorkbook)
End Sub

'========================================
' 创建图表
'========================================
Private Sub CreateCharts()
    Call Module_Charts.CreateAllCharts(g_ResultWorkbook)
End Sub

'========================================
' 保存结果
'========================================
Public Function SaveResults(ByVal savePath As String) As Boolean
    On Error GoTo ErrorHandler
    
    SaveResults = False
    
    If g_ResultWorkbook Is Nothing Then
        MsgBox "没有可保存的结果", vbExclamation, APP_NAME
        Exit Function
    End If
    
    ' 保存工作簿
    g_ResultWorkbook.SaveAs savePath, FileFormat:=xlOpenXMLWorkbook
    
    SaveResults = True
    Exit Function
    
ErrorHandler:
    MsgBox "保存失败: " & Err.Description, vbCritical, APP_NAME
End Function

'========================================
' 清理资源
'========================================
Public Sub Cleanup()
    On Error Resume Next
    
    If Not g_SourceWorkbook Is Nothing Then
        g_SourceWorkbook.Close SaveChanges:=False
        Set g_SourceWorkbook = Nothing
    End If
    
    Set g_SourceSheet = Nothing
    Set g_DataRange = Nothing
End Sub
