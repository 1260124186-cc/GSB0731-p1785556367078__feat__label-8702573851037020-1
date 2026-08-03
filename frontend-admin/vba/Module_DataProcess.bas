Attribute VB_Name = "Module_DataProcess"
'========================================
' excel办公用品统计分析系统 - 数据处理模块
' Module_DataProcess.bas
' 功能：数据统计和聚合处理
'========================================

Option Explicit

'========================================
' 创建部门统计工作表
'========================================
Public Sub CreateDepartmentStats(ByRef wb As Workbook, ByVal sheetName As String, ByVal valueCol As Long)
    Dim ws As Worksheet
    Dim dict As Object
    Dim i As Long
    Dim deptName As String
    Dim cellValue As Variant
    Dim total As Double
    Dim keys As Variant
    Dim sortedData() As Variant
    Dim rowIndex As Long
    
    On Error GoTo ErrorHandler
    
    ' 创建新工作表
    Set ws = wb.Sheets.Add(After:=wb.Sheets(wb.Sheets.Count))
    ws.Name = sheetName
    
    ' 创建字典统计
    Set dict = CreateObject("Scripting.Dictionary")
    
    If g_ColDepartment > 0 And valueCol > 0 Then
        For i = g_DataStartRow To g_LastRow
            deptName = Trim(CStr(g_SourceSheet.Cells(i, g_ColDepartment).Value))
            cellValue = g_SourceSheet.Cells(i, valueCol).Value
            
            ' 跳过空行和汇总行
            If Len(deptName) > 0 And _
               InStr(1, deptName, "合计", vbTextCompare) = 0 And _
               InStr(1, deptName, "总计", vbTextCompare) = 0 Then
                
                If IsNumeric(cellValue) Then
                    If dict.Exists(deptName) Then
                        dict(deptName) = dict(deptName) + CDbl(cellValue)
                    Else
                        dict.Add deptName, CDbl(cellValue)
                    End If
                End If
            End If
        Next i
    End If
    
    ' 写入表头
    ws.Cells(1, 1).Value = sheetName
    ws.Cells(1, 1).Font.Bold = True
    ws.Cells(1, 1).Font.Size = 14
    
    ws.Cells(3, 1).Value = "排名"
    ws.Cells(3, 2).Value = "部门"
    ws.Cells(3, 3).Value = "数值"
    ws.Cells(3, 4).Value = "占比"
    
    With ws.Range("A3:D3")
        .Font.Bold = True
        .Interior.Color = RGB(79, 129, 189)
        .Font.Color = RGB(255, 255, 255)
    End With
    
    ' 排序数据
    If dict.Count > 0 Then
        sortedData = SortDictionaryByValue(dict)
        
        ' 计算总和
        total = 0
        For i = 1 To UBound(sortedData, 2)
            total = total + sortedData(2, i)
        Next i
        
        ' 写入数据
        rowIndex = 4
        For i = 1 To UBound(sortedData, 2)
            ws.Cells(rowIndex, 1).Value = i
            ws.Cells(rowIndex, 2).Value = sortedData(1, i)
            ws.Cells(rowIndex, 3).Value = sortedData(2, i)
            
            If total > 0 Then
                ws.Cells(rowIndex, 4).Value = sortedData(2, i) / total
                ws.Cells(rowIndex, 4).NumberFormat = "0.00%"
            Else
                ws.Cells(rowIndex, 4).Value = 0
            End If
            
            ' 数值格式
            If InStr(1, sheetName, "金额", vbTextCompare) > 0 Then
                ws.Cells(rowIndex, 3).NumberFormat = "¥#,##0.00"
            Else
                ws.Cells(rowIndex, 3).NumberFormat = "#,##0"
            End If
            
            rowIndex = rowIndex + 1
        Next i
        
        ' 添加合计行
        ws.Cells(rowIndex, 1).Value = ""
        ws.Cells(rowIndex, 2).Value = "合计"
        ws.Cells(rowIndex, 3).Value = total
        ws.Cells(rowIndex, 4).Value = 1
        ws.Cells(rowIndex, 4).NumberFormat = "0.00%"
        
        If InStr(1, sheetName, "金额", vbTextCompare) > 0 Then
            ws.Cells(rowIndex, 3).NumberFormat = "¥#,##0.00"
        Else
            ws.Cells(rowIndex, 3).NumberFormat = "#,##0"
        End If
        
        With ws.Range(ws.Cells(rowIndex, 1), ws.Cells(rowIndex, 4))
            .Font.Bold = True
            .Interior.Color = RGB(221, 235, 247)
        End With
    End If
    
    ' 添加边框
    Dim lastDataRow As Long
    lastDataRow = rowIndex
    With ws.Range(ws.Cells(3, 1), ws.Cells(lastDataRow, 4)).Borders
        .LineStyle = xlContinuous
        .Weight = xlThin
    End With
    
    ' 调整列宽
    ws.Columns("A:D").AutoFit
    
    Exit Sub
    
ErrorHandler:
    Debug.Print "CreateDepartmentStats Error: " & Err.Description
End Sub

'========================================
' 创建Top物品统计工作表
'========================================
Public Sub CreateTopItemsStats(ByRef wb As Workbook)
    Dim ws As Worksheet
    Dim dict As Object
    Dim i As Long
    Dim itemName As String
    Dim cellValue As Variant
    Dim sortedData() As Variant
    Dim rowIndex As Long
    Dim topCount As Long
    
    On Error GoTo ErrorHandler
    
    ' 创建新工作表
    Set ws = wb.Sheets.Add(After:=wb.Sheets(wb.Sheets.Count))
    ws.Name = "Top物品统计"
    
    ' 创建字典统计
    Set dict = CreateObject("Scripting.Dictionary")
    
    If g_ColItemName > 0 And g_ColAmount > 0 Then
        For i = g_DataStartRow To g_LastRow
            itemName = Trim(CStr(g_SourceSheet.Cells(i, g_ColItemName).Value))
            cellValue = g_SourceSheet.Cells(i, g_ColAmount).Value
            
            ' 跳过空行和汇总行
            If Len(itemName) > 0 And _
               InStr(1, itemName, "合计", vbTextCompare) = 0 Then
                
                If IsNumeric(cellValue) Then
                    If dict.Exists(itemName) Then
                        dict(itemName) = dict(itemName) + CDbl(cellValue)
                    Else
                        dict.Add itemName, CDbl(cellValue)
                    End If
                End If
            End If
        Next i
    End If
    
    ' 写入表头
    ws.Cells(1, 1).Value = "采购金额Top10物品"
    ws.Cells(1, 1).Font.Bold = True
    ws.Cells(1, 1).Font.Size = 14
    
    ws.Cells(3, 1).Value = "排名"
    ws.Cells(3, 2).Value = "物品名称"
    ws.Cells(3, 3).Value = "采购金额"
    
    With ws.Range("A3:C3")
        .Font.Bold = True
        .Interior.Color = RGB(79, 129, 189)
        .Font.Color = RGB(255, 255, 255)
    End With
    
    ' 排序数据
    If dict.Count > 0 Then
        sortedData = SortDictionaryByValue(dict)
        
        ' 只取前10项
        topCount = Application.Min(10, UBound(sortedData, 2))
        
        ' 写入数据
        rowIndex = 4
        For i = 1 To topCount
            ws.Cells(rowIndex, 1).Value = i
            ws.Cells(rowIndex, 2).Value = sortedData(1, i)
            ws.Cells(rowIndex, 3).Value = sortedData(2, i)
            ws.Cells(rowIndex, 3).NumberFormat = "¥#,##0.00"
            rowIndex = rowIndex + 1
        Next i
    End If
    
    ' 添加边框
    If rowIndex > 4 Then
        With ws.Range(ws.Cells(3, 1), ws.Cells(rowIndex - 1, 3)).Borders
            .LineStyle = xlContinuous
            .Weight = xlThin
        End With
    End If
    
    ' 调整列宽
    ws.Columns("A:C").AutoFit
    
    Exit Sub
    
ErrorHandler:
    Debug.Print "CreateTopItemsStats Error: " & Err.Description
End Sub

'========================================
' 对字典按值降序排序
'========================================
Private Function SortDictionaryByValue(ByRef dict As Object) As Variant
    Dim keys As Variant
    Dim values() As Variant
    Dim result() As Variant
    Dim i As Long, j As Long
    Dim tempKey As Variant
    Dim tempValue As Double
    Dim count As Long
    
    count = dict.Count
    If count = 0 Then
        ReDim result(1 To 2, 1 To 1)
        result(1, 1) = ""
        result(2, 1) = 0
        SortDictionaryByValue = result
        Exit Function
    End If
    
    ' 获取键和值
    keys = dict.keys
    ReDim values(0 To count - 1)
    For i = 0 To count - 1
        values(i) = dict(keys(i))
    Next i
    
    ' 冒泡排序(降序)
    For i = 0 To count - 2
        For j = i + 1 To count - 1
            If values(j) > values(i) Then
                ' 交换值
                tempValue = values(i)
                values(i) = values(j)
                values(j) = tempValue
                
                ' 交换键
                tempKey = keys(i)
                keys(i) = keys(j)
                keys(j) = tempKey
            End If
        Next j
    Next i
    
    ' 创建结果数组
    ReDim result(1 To 2, 1 To count)
    For i = 1 To count
        result(1, i) = keys(i - 1)
        result(2, i) = values(i - 1)
    Next i
    
    SortDictionaryByValue = result
End Function

'========================================
' 清洗数据 - 删除空行
'========================================
Public Function CleanData(ByRef sourceSheet As Worksheet, ByRef targetSheet As Worksheet) As Long
    Dim srcRow As Long
    Dim tgtRow As Long
    Dim col As Long
    Dim isEmpty As Boolean
    Dim deletedCount As Long
    
    On Error GoTo ErrorHandler
    
    deletedCount = 0
    tgtRow = g_HeaderRow
    
    ' 复制表头
    For col = 1 To g_LastCol
        targetSheet.Cells(tgtRow, col).Value = sourceSheet.Cells(g_HeaderRow, col).Value
    Next col
    
    tgtRow = tgtRow + 1
    
    ' 复制有效数据行
    For srcRow = g_DataStartRow To g_LastRow
        isEmpty = True
        
        ' 检查是否为空行
        For col = 1 To g_LastCol
            If Len(Trim(CStr(sourceSheet.Cells(srcRow, col).Value))) > 0 Then
                isEmpty = False
                Exit For
            End If
        Next col
        
        If Not isEmpty Then
            ' 复制行数据
            For col = 1 To g_LastCol
                targetSheet.Cells(tgtRow, col).Value = sourceSheet.Cells(srcRow, col).Value
            Next col
            tgtRow = tgtRow + 1
        Else
            deletedCount = deletedCount + 1
        End If
    Next srcRow
    
    CleanData = deletedCount
    Exit Function
    
ErrorHandler:
    CleanData = -1
End Function

'========================================
' 获取部门统计数据
'========================================
Public Function GetDepartmentStats(ByVal valueCol As Long) As Variant
    Dim dict As Object
    Dim i As Long
    Dim deptName As String
    Dim cellValue As Variant
    
    Set dict = CreateObject("Scripting.Dictionary")
    
    If g_ColDepartment > 0 And valueCol > 0 Then
        For i = g_DataStartRow To g_LastRow
            deptName = Trim(CStr(g_SourceSheet.Cells(i, g_ColDepartment).Value))
            cellValue = g_SourceSheet.Cells(i, valueCol).Value
            
            If Len(deptName) > 0 And IsNumeric(cellValue) Then
                If dict.Exists(deptName) Then
                    dict(deptName) = dict(deptName) + CDbl(cellValue)
                Else
                    dict.Add deptName, CDbl(cellValue)
                End If
            End If
        Next i
    End If
    
    If dict.Count > 0 Then
        GetDepartmentStats = SortDictionaryByValue(dict)
    Else
        ReDim result(1 To 2, 1 To 1)
        result(1, 1) = ""
        result(2, 1) = 0
        GetDepartmentStats = result
    End If
End Function

'========================================
' 验证数据有效性
'========================================
Public Function ValidateData() As String
    Dim issues As String
    Dim emptyDeptCount As Long
    Dim emptyItemCount As Long
    Dim invalidAmountCount As Long
    Dim i As Long
    
    issues = ""
    emptyDeptCount = 0
    emptyItemCount = 0
    invalidAmountCount = 0
    
    For i = g_DataStartRow To g_LastRow
        ' 检查部门
        If g_ColDepartment > 0 Then
            If Len(Trim(CStr(g_SourceSheet.Cells(i, g_ColDepartment).Value))) = 0 Then
                emptyDeptCount = emptyDeptCount + 1
            End If
        End If
        
        ' 检查物品名称
        If g_ColItemName > 0 Then
            If Len(Trim(CStr(g_SourceSheet.Cells(i, g_ColItemName).Value))) = 0 Then
                emptyItemCount = emptyItemCount + 1
            End If
        End If
        
        ' 检查金额
        If g_ColAmount > 0 Then
            If Not IsNumeric(g_SourceSheet.Cells(i, g_ColAmount).Value) Then
                invalidAmountCount = invalidAmountCount + 1
            End If
        End If
    Next i
    
    If emptyDeptCount > 0 Then
        issues = issues & "- 部门为空的记录: " & emptyDeptCount & " 条" & vbCrLf
    End If
    
    If emptyItemCount > 0 Then
        issues = issues & "- 物品名称为空的记录: " & emptyItemCount & " 条" & vbCrLf
    End If
    
    If invalidAmountCount > 0 Then
        issues = issues & "- 金额无效的记录: " & invalidAmountCount & " 条" & vbCrLf
    End If
    
    If Len(issues) = 0 Then
        issues = "数据验证通过，无问题"
    End If
    
    ValidateData = issues
End Function
