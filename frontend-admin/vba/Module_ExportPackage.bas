Attribute VB_Name = "Module_ExportPackage"
'========================================
' excel办公用品统计分析系统 - 导出结果包模块（VBA版）
' Module_ExportPackage.bas
' 功能：在结果工作簿中追加"异常记录/来源文件/方案摘要"工作表，
'       工作表命名与Web版导出结果包保持一致，保证双端结构对齐。
' 边界说明：
'   - VBA版不支持JSON导出（环境限制），结果包以多工作表Excel承载
'   - VBA版为单文件导入，无多批次对比；来源文件表仅记录当前文件
'   - 分析方案的持久化与复用仅在Web版提供
'========================================

Option Explicit

'========================================
' 创建导出包附加工作表（入口）
'========================================
Public Sub CreatePackageSheets(ByRef wb As Workbook)
    CreateAnomalySheet wb
    CreateSourceFileSheet wb
    CreatePlanNoteSheet wb
End Sub

'========================================
' 创建异常记录工作表
' 判定规则与Web版 AnomalyChecker 对齐：
'   空金额 / 数量金额不匹配(容忍1%或1元) / 重复记录 / 日期异常 / 无法归类
'========================================
Public Sub CreateAnomalySheet(ByRef wb As Workbook)
    Dim ws As Worksheet
    Dim i As Long, rowIndex As Long
    Dim deptName As String, itemName As String
    Dim qty As Variant, price As Variant, amt As Variant
    Dim dateVal As Variant
    Dim seenKeys As Object
    Dim dupKey As String
    Dim expected As Double, diff As Double, tolerance As Double

    On Error GoTo ErrorHandler

    Set ws = wb.Sheets.Add(After:=wb.Sheets(wb.Sheets.Count))
    ws.Name = "异常记录"
    Set seenKeys = CreateObject("Scripting.Dictionary")

    ' 表头（与Web版导出包"异常记录"工作表一致）
    ws.Cells(1, 1).Value = "异常记录复核表"
    ws.Cells(1, 1).Font.Bold = True
    ws.Cells(1, 1).Font.Size = 14

    Dim headers As Variant
    headers = Array("异常类型", "级别", "行号", "部门", "物品名称", "数量", "单价", "金额", "日期", "说明")
    For i = 0 To UBound(headers)
        ws.Cells(3, i + 1).Value = headers(i)
    Next i
    With ws.Range(ws.Cells(3, 1), ws.Cells(3, UBound(headers) + 1))
        .Font.Bold = True
        .Interior.Color = RGB(79, 129, 189)
        .Font.Color = RGB(255, 255, 255)
    End With

    rowIndex = 4

    For i = g_DataStartRow To g_LastRow
        If g_ColDepartment > 0 Then deptName = Trim(CStr(g_SourceSheet.Cells(i, g_ColDepartment).Value)) Else deptName = ""
        If g_ColItemName > 0 Then itemName = Trim(CStr(g_SourceSheet.Cells(i, g_ColItemName).Value)) Else itemName = ""
        If g_ColQuantity > 0 Then qty = g_SourceSheet.Cells(i, g_ColQuantity).Value Else qty = ""
        If g_ColUnitPrice > 0 Then price = g_SourceSheet.Cells(i, g_ColUnitPrice).Value Else price = ""
        If g_ColAmount > 0 Then amt = g_SourceSheet.Cells(i, g_ColAmount).Value Else amt = ""
        If g_ColDate > 0 Then dateVal = g_SourceSheet.Cells(i, g_ColDate).Value Else dateVal = ""

        ' 跳过整行空白
        If Len(deptName) = 0 And Len(itemName) = 0 And Not IsNumeric(qty) And Not IsNumeric(amt) Then GoTo NextRow

        ' 1) 无法归类：部门或物品名称为空
        If Len(deptName) = 0 Or Len(itemName) = 0 Then
            WriteAnomalyRow ws, rowIndex, "无法归类", "警告", i, deptName, itemName, qty, price, amt, dateVal, _
                IIf(Len(deptName) = 0, "部门为空", "") & IIf(Len(deptName) = 0 And Len(itemName) = 0, "、", "") & IIf(Len(itemName) = 0, "物品名称为空", "")
            rowIndex = rowIndex + 1
        End If

        ' 2) 空金额：金额无效且无法通过数量×单价推算
        If Not IsNumeric(amt) Then
            If Not (IsNumeric(qty) And IsNumeric(price)) Then
                WriteAnomalyRow ws, rowIndex, "空金额", "警告", i, deptName, itemName, qty, price, amt, dateVal, _
                    "金额为空或无法识别，且无法通过数量×单价推算"
                rowIndex = rowIndex + 1
            End If
        Else
            ' 3) 数量金额不匹配（容忍 max(1元, 金额1%)）
            If IsNumeric(qty) And IsNumeric(price) Then
                If CDbl(qty) <> 0 And CDbl(price) <> 0 Then
                    expected = CDbl(qty) * CDbl(price)
                    diff = Abs(expected - CDbl(amt))
                    tolerance = Application.Max(1, Abs(CDbl(amt)) * 0.01)
                    If diff > tolerance Then
                        WriteAnomalyRow ws, rowIndex, "数量金额不匹配", "警告", i, deptName, itemName, qty, price, amt, dateVal, _
                            "金额与数量×单价(" & Format(expected, "0.00") & ")差异 " & Format(diff, "0.00") & " 超出容忍范围"
                        rowIndex = rowIndex + 1
                    End If
                End If
            End If
        End If

        ' 4) 重复记录（部门+物品+数量+金额+日期一致）
        If Len(deptName) > 0 And Len(itemName) > 0 Then
            dupKey = deptName & "|" & itemName & "|" & CStr(qty) & "|" & CStr(amt) & "|" & CStr(dateVal)
            If seenKeys.Exists(dupKey) Then
                WriteAnomalyRow ws, rowIndex, "重复记录", "警告", i, deptName, itemName, qty, price, amt, dateVal, _
                    "与第 " & seenKeys(dupKey) & " 行内容重复"
                rowIndex = rowIndex + 1
            Else
                seenKeys.Add dupKey, i
            End If
        End If

        ' 5) 日期异常：有日期列但值无法识别为日期
        If g_ColDate > 0 Then
            If Len(Trim(CStr(dateVal))) > 0 And Not IsDate(dateVal) Then
                WriteAnomalyRow ws, rowIndex, "日期异常", "警告", i, deptName, itemName, qty, price, amt, dateVal, _
                    "日期「" & CStr(dateVal) & "」无法解析"
                rowIndex = rowIndex + 1
            End If
        End If

NextRow:
    Next i

    ' 无异常时写入说明
    If rowIndex = 4 Then
        ws.Cells(4, 1).Value = "数据检查通过，无异常记录"
        ws.Cells(4, 1).Font.Color = RGB(103, 194, 58)
    End If

    ws.Columns("A:J").AutoFit
    Exit Sub

ErrorHandler:
    Debug.Print "CreateAnomalySheet Error: " & Err.Description
End Sub

'========================================
' 写入一行异常记录
'========================================
Private Sub WriteAnomalyRow(ByRef ws As Worksheet, ByVal rowIndex As Long, _
    ByVal anomalyType As String, ByVal severity As String, ByVal srcRow As Long, _
    ByVal deptName As String, ByVal itemName As String, _
    ByVal qty As Variant, ByVal price As Variant, ByVal amt As Variant, ByVal dateVal As Variant, _
    ByVal description As String)

    ws.Cells(rowIndex, 1).Value = anomalyType
    ws.Cells(rowIndex, 2).Value = severity
    ws.Cells(rowIndex, 3).Value = srcRow
    ws.Cells(rowIndex, 4).Value = deptName
    ws.Cells(rowIndex, 5).Value = itemName
    ws.Cells(rowIndex, 6).Value = CStr(qty)
    ws.Cells(rowIndex, 7).Value = CStr(price)
    ws.Cells(rowIndex, 8).Value = CStr(amt)
    ws.Cells(rowIndex, 9).Value = CStr(dateVal)
    ws.Cells(rowIndex, 10).Value = description
End Sub

'========================================
' 创建来源文件工作表
' 字段与Web版导出包"来源文件"工作表完全一致：
'   文件ID/文件名/来源标签/批次/期间起/期间止/批次备注/数据版本/
'   有效记录数/清理空白行数/导入时间
' VBA版为单文件导入：文件ID固定F001，来源标签/批次默认取文件名（去扩展名），
' 期间与批次备注为占位"-"（VBA无元信息标注界面）
'========================================
Public Sub CreateSourceFileSheet(ByRef wb As Workbook)
    Dim ws As Worksheet
    Dim i As Long, rowIndex As Long
    Dim validCount As Long, blankCount As Long

    On Error GoTo ErrorHandler

    Set ws = wb.Sheets.Add(After:=wb.Sheets(wb.Sheets.Count))
    ws.Name = "来源文件"

    ' 统计有效/空白行
    validCount = 0
    blankCount = 0
    For i = g_DataStartRow To g_LastRow
        Dim hasData As Boolean
        hasData = False
        Dim col As Long
        For col = 1 To g_LastCol
            If Len(Trim(CStr(g_SourceSheet.Cells(i, col).Value))) > 0 Then
                hasData = True
                Exit For
            End If
        Next col
        If hasData Then validCount = validCount + 1 Else blankCount = blankCount + 1
    Next i

    ws.Cells(1, 1).Value = "来源文件摘要"
    ws.Cells(1, 1).Font.Bold = True
    ws.Cells(1, 1).Font.Size = 14

    ' 表头与Web版导出包"来源文件"表一致
    Dim headers As Variant
    headers = Array("文件ID", "文件名", "来源标签", "批次", "期间起", "期间止", "批次备注", "数据版本", "有效记录数", "清理空白行数", "导入时间")
    For i = 0 To UBound(headers)
        ws.Cells(3, i + 1).Value = headers(i)
    Next i
    With ws.Range(ws.Cells(3, 1), ws.Cells(3, UBound(headers) + 1))
        .Font.Bold = True
        .Interior.Color = RGB(79, 129, 189)
        .Font.Color = RGB(255, 255, 255)
    End With

    Dim srcName As String, baseName As String, dotPos As Long
    If Not g_SourceWorkbook Is Nothing Then srcName = g_SourceWorkbook.Name Else srcName = "-"
    baseName = srcName
    dotPos = InStrRev(baseName, ".")
    If dotPos > 1 Then baseName = Left(baseName, dotPos - 1)

    rowIndex = 4
    ws.Cells(rowIndex, 1).Value = "F001"
    ws.Cells(rowIndex, 2).Value = srcName
    ws.Cells(rowIndex, 3).Value = baseName
    ws.Cells(rowIndex, 4).Value = baseName
    ws.Cells(rowIndex, 5).Value = "-"
    ws.Cells(rowIndex, 6).Value = "-"
    ws.Cells(rowIndex, 7).Value = "-"
    ws.Cells(rowIndex, 8).Value = "v1"
    ws.Cells(rowIndex, 9).Value = validCount
    ws.Cells(rowIndex, 10).Value = blankCount
    ws.Cells(rowIndex, 11).Value = Now()

    ws.Columns("A:K").AutoFit
    Exit Sub

ErrorHandler:
    Debug.Print "CreateSourceFileSheet Error: " & Err.Description
End Sub

'========================================
' 创建方案摘要工作表
' 行结构与Web版导出包"方案摘要"工作表一致：
'   方案名称 / 模板文件 / 更新时间 / 列映射 <中文字段标签>...
' VBA版不持久化分析方案，仅记录本次识别出的列映射口径；
' 方案保存/复用请使用Web版
'========================================
Public Sub CreatePlanNoteSheet(ByRef wb As Workbook)
    Dim ws As Worksheet
    Dim srcName As String

    On Error GoTo ErrorHandler

    Set ws = wb.Sheets.Add(After:=wb.Sheets(wb.Sheets.Count))
    ws.Name = "方案摘要"

    If Not g_SourceWorkbook Is Nothing Then srcName = g_SourceWorkbook.Name Else srcName = "-"

    ws.Cells(1, 1).Value = "分析方案摘要"
    ws.Cells(1, 1).Font.Bold = True
    ws.Cells(1, 1).Font.Size = 14

    ws.Cells(3, 1).Value = "项目"
    ws.Cells(3, 2).Value = "内容"
    With ws.Range("A3:B3")
        .Font.Bold = True
        .Interior.Color = RGB(79, 129, 189)
        .Font.Color = RGB(255, 255, 255)
    End With

    ' 行顺序与Web版一致：方案名称/模板文件/更新时间/列映射各行（按标准字段顺序）
    ws.Cells(4, 1).Value = "方案名称"
    ws.Cells(4, 2).Value = "-（VBA版不持久化方案）"
    ws.Cells(5, 1).Value = "模板文件"
    ws.Cells(5, 2).Value = srcName
    ws.Cells(6, 1).Value = "更新时间"
    ws.Cells(6, 2).Value = Now()
    ws.Cells(7, 1).Value = "列映射 部门"
    ws.Cells(7, 2).Value = GetHeaderName(g_ColDepartment)
    ws.Cells(8, 1).Value = "列映射 物品名称"
    ws.Cells(8, 2).Value = GetHeaderName(g_ColItemName)
    ws.Cells(9, 1).Value = "列映射 规格型号"
    ws.Cells(9, 2).Value = GetHeaderName(g_ColSpecification)
    ws.Cells(10, 1).Value = "列映射 单位"
    ws.Cells(10, 2).Value = GetHeaderName(g_ColUnit)
    ws.Cells(11, 1).Value = "列映射 数量"
    ws.Cells(11, 2).Value = GetHeaderName(g_ColQuantity)
    ws.Cells(12, 1).Value = "列映射 单价"
    ws.Cells(12, 2).Value = GetHeaderName(g_ColUnitPrice)
    ws.Cells(13, 1).Value = "列映射 金额"
    ws.Cells(13, 2).Value = GetHeaderName(g_ColAmount)
    ws.Cells(14, 1).Value = "列映射 采购日期"
    ws.Cells(14, 2).Value = GetHeaderName(g_ColDate)
    ws.Cells(15, 1).Value = "规则 金额不匹配容忍比例"
    ws.Cells(15, 2).Value = 0.01
    ws.Cells(16, 1).Value = "规则 金额不匹配容忍绝对值"
    ws.Cells(16, 2).Value = 1
    ws.Cells(17, 1).Value = "说明"
    ws.Cells(17, 2).Value = "VBA版不持久化分析方案、不支持JSON导出；方案保存/复用与JSON结果包请使用Web版（http://localhost:8082）"

    ws.Columns("A:B").AutoFit
    Exit Sub

ErrorHandler:
    Debug.Print "CreatePlanNoteSheet Error: " & Err.Description
End Sub

'========================================
' 获取表头列名（列索引无效时返回"-"）
'========================================
Private Function GetHeaderName(ByVal colIndex As Long) As String
    If colIndex > 0 And colIndex <= g_LastCol Then
        GetHeaderName = Trim(CStr(g_SourceSheet.Cells(g_HeaderRow, colIndex).Value))
    Else
        GetHeaderName = "-"
    End If
End Function
