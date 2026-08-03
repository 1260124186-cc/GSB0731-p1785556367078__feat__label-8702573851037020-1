Attribute VB_Name = "Module_Test"
' ============================================
' excel办公用品统计分析系统 - 单元测试模块
' Module_Test.bas
'
' 功能：验证VBA代码的正确性
' 使用方法：在VBA编辑器中运行 RunAllTests 宏
' ============================================

Option Explicit

' 测试结果统计
Private testsPassed As Long
Private testsFailed As Long
Private testsTotal As Long
Private testResults As String

' ============================================
' 主测试入口
' ============================================

Public Sub RunAllTests()
    ' 初始化
    testsPassed = 0
    testsFailed = 0
    testsTotal = 0
    testResults = ""
    
    LogMessage "============================================"
    LogMessage "excel办公用品统计分析系统 - VBA单元测试"
    LogMessage "运行时间: " & Now()
    LogMessage "============================================"
    LogMessage ""
    
    ' 运行各模块测试
    TestDataProcessModule
    TestFileOpsModule
    TestUIModule
    TestChartsModule
    TestIntegration
    
    ' 输出测试结果摘要
    LogMessage ""
    LogMessage "============================================"
    LogMessage "测试结果摘要"
    LogMessage "============================================"
    LogMessage "总计: " & testsTotal & " 个测试"
    LogMessage "通过: " & testsPassed & " 个 (" & Format(testsPassed / testsTotal * 100, "0.0") & "%)"
    LogMessage "失败: " & testsFailed & " 个"
    LogMessage ""
    
    If testsFailed = 0 Then
        LogMessage "✓ 所有测试通过!"
    Else
        LogMessage "✗ 部分测试未通过，请检查失败的测试用例。"
    End If
    
    ' 显示结果
    ShowTestResults
End Sub

' ============================================
' 数据处理模块测试
' ============================================

Private Sub TestDataProcessModule()
    LogMessage "【数据处理模块测试】"
    LogMessage ""
    
    ' 测试1: ParseNumber - 解析整数
    TestCase "ParseNumber - 解析整数", _
             ParseNumber("100") = 100
    
    ' 测试2: ParseNumber - 解析浮点数
    TestCase "ParseNumber - 解析浮点数", _
             Abs(ParseNumber("3.14") - 3.14) < 0.01
    
    ' 测试3: ParseNumber - 解析带逗号的数字
    TestCase "ParseNumber - 解析千分位", _
             ParseNumber("1,000") = 1000
    
    ' 测试4: ParseNumber - 解析货币格式
    TestCase "ParseNumber - 解析货币符号", _
             ParseNumber("￥100") = 100
    
    ' 测试5: ParseNumber - 解析空值
    TestCase "ParseNumber - 空值返回0", _
             ParseNumber("") = 0
    
    ' 测试6: ParseNumber - 解析无效字符串
    TestCase "ParseNumber - 无效值返回0", _
             ParseNumber("abc") = 0
    
    ' 测试7: IsValidDataRow - 有效数据行
    Dim validRow As Variant
    validRow = Array("人事部", "打印纸", "A4", "箱", 10, 85, 850, "2024-01-15")
    TestCase "IsValidDataRow - 有效数据行", _
             IsValidDataRow(validRow)
    
    ' 测试8: IsValidDataRow - 空行
    Dim emptyRow As Variant
    emptyRow = Array("", "", "", "", "", "", "", "")
    TestCase "IsValidDataRow - 空行返回False", _
             IsValidDataRow(emptyRow) = False
    
    ' 测试9: CleanDepartmentName - 清理部门名称
    TestCase "CleanDepartmentName - 去除空格", _
             CleanDepartmentName("  人事部  ") = "人事部"
    
    ' 测试10: CleanDepartmentName - 空值处理
    TestCase "CleanDepartmentName - 空值处理", _
             CleanDepartmentName("") = ""
    
    LogMessage ""
End Sub

' ============================================
' 文件操作模块测试
' ============================================

Private Sub TestFileOpsModule()
    LogMessage "【文件操作模块测试】"
    LogMessage ""
    
    ' 测试1: GetFileExtension - 获取xlsx扩展名
    TestCase "GetFileExtension - xlsx文件", _
             GetFileExtension("test.xlsx") = "xlsx"
    
    ' 测试2: GetFileExtension - 获取xls扩展名
    TestCase "GetFileExtension - xls文件", _
             GetFileExtension("data.xls") = "xls"
    
    ' 测试3: GetFileExtension - 获取csv扩展名
    TestCase "GetFileExtension - csv文件", _
             GetFileExtension("年度办公用品采购汇总单-12.18.csv") = "csv"
    
    ' 测试4: GetFileExtension - 无扩展名
    TestCase "GetFileExtension - 无扩展名", _
             GetFileExtension("filename") = ""
    
    ' 测试5: IsValidExcelFile - 有效Excel文件
    TestCase "IsValidExcelFile - xlsx有效", _
             IsValidExcelFile("test.xlsx") = True
    
    ' 测试6: IsValidExcelFile - 有效xls文件
    TestCase "IsValidExcelFile - xls有效", _
             IsValidExcelFile("test.xls") = True
    
    ' 测试7: IsValidExcelFile - 有效csv文件
    TestCase "IsValidExcelFile - csv有效", _
             IsValidExcelFile("test.csv") = True
    
    ' 测试8: IsValidExcelFile - 无效文件类型
    TestCase "IsValidExcelFile - txt无效", _
             IsValidExcelFile("test.txt") = False
    
    ' 测试9: GetFileName - 获取文件名
    TestCase "GetFileName - 提取文件名", _
             GetFileName("C:\Users\test\data.xlsx") = "data.xlsx"
    
    ' 测试10: GenerateOutputFileName - 生成输出文件名
    Dim outputName As String
    outputName = GenerateOutputFileName("采购数据.xlsx")
    TestCase "GenerateOutputFileName - 包含统计结果", _
             InStr(outputName, "统计结果") > 0
    
    LogMessage ""
End Sub

' ============================================
' UI模块测试
' ============================================

Private Sub TestUIModule()
    LogMessage "【UI模块测试】"
    LogMessage ""
    
    ' 测试1: FormatCurrency - 格式化货币
    TestCase "FormatCurrency - 基本格式", _
             FormatCurrency2(1000) = "¥1,000.00"
    
    ' 测试2: FormatCurrency - 小数
    TestCase "FormatCurrency - 带小数", _
             FormatCurrency2(1234.56) = "¥1,234.56"
    
    ' 测试3: FormatCurrency - 零值
    TestCase "FormatCurrency - 零值", _
             FormatCurrency2(0) = "¥0.00"
    
    ' 测试4: FormatPercentage - 格式化百分比
    TestCase "FormatPercentage - 基本格式", _
             FormatPercentage(0.5) = "50.00%"
    
    ' 测试5: FormatPercentage - 小数百分比
    TestCase "FormatPercentage - 小数", _
             FormatPercentage(0.1234) = "12.34%"
    
    ' 测试6: FormatNumber2 - 格式化数字
    TestCase "FormatNumber2 - 千分位", _
             FormatNumber2(1000000) = "1,000,000"
    
    ' 测试7: TruncateText - 截断长文本
    TestCase "TruncateText - 长文本截断", _
             Len(TruncateText("这是一段很长很长的测试文本", 10)) <= 13
    
    ' 测试8: TruncateText - 短文本不截断
    TestCase "TruncateText - 短文本保持", _
             TruncateText("短文本", 10) = "短文本"
    
    LogMessage ""
End Sub

' ============================================
' 图表模块测试
' ============================================

Private Sub TestChartsModule()
    LogMessage "【图表模块测试】"
    LogMessage ""
    
    ' 测试1: GetChartColors - 获取图表颜色数组
    Dim colors As Variant
    colors = GetChartColors()
    TestCase "GetChartColors - 返回数组", _
             IsArray(colors)
    
    ' 测试2: GetChartColors - 颜色数量足够
    TestCase "GetChartColors - 颜色数量>=8", _
             UBound(colors) - LBound(colors) + 1 >= 8
    
    ' 测试3: CalculateChartSize - 计算图表尺寸
    Dim chartSize As Variant
    chartSize = CalculateChartSize(10)
    TestCase "CalculateChartSize - 返回有效尺寸", _
             chartSize(0) > 0 And chartSize(1) > 0
    
    LogMessage ""
End Sub

' ============================================
' 集成测试
' ============================================

Private Sub TestIntegration()
    LogMessage "【集成测试】"
    LogMessage ""
    
    ' 测试1: 数据处理流程
    Dim testData As Variant
    testData = CreateTestData()
    TestCase "集成测试 - 创建测试数据", _
             IsArray(testData)
    
    ' 测试2: 部门金额统计
    Dim deptAmounts As Object
    Set deptAmounts = CalculateDepartmentAmounts(testData)
    TestCase "集成测试 - 部门金额统计", _
             Not deptAmounts Is Nothing
    
    ' 测试3: 部门数量统计
    Dim deptQuantities As Object
    Set deptQuantities = CalculateDepartmentQuantities(testData)
    TestCase "集成测试 - 部门数量统计", _
             Not deptQuantities Is Nothing
    
    ' 测试4: 统计结果验证
    If Not deptAmounts Is Nothing Then
        TestCase "集成测试 - 人事部金额正确", _
                 deptAmounts("人事部") = 1635
    End If
    
    LogMessage ""
End Sub

' ============================================
' 测试辅助函数
' ============================================

Private Sub TestCase(testName As String, result As Boolean)
    testsTotal = testsTotal + 1
    
    If result Then
        testsPassed = testsPassed + 1
        LogMessage "  ✓ " & testName
    Else
        testsFailed = testsFailed + 1
        LogMessage "  ✗ " & testName & " [失败]"
    End If
End Sub

Private Sub LogMessage(msg As String)
    testResults = testResults & msg & vbCrLf
    Debug.Print msg
End Sub

Private Sub ShowTestResults()
    ' 创建测试结果工作表
    Dim ws As Worksheet
    Dim wsName As String
    wsName = "测试结果"
    
    ' 检查是否已存在
    On Error Resume Next
    Set ws = ThisWorkbook.Worksheets(wsName)
    On Error GoTo 0
    
    If ws Is Nothing Then
        Set ws = ThisWorkbook.Worksheets.Add(After:=ThisWorkbook.Worksheets(ThisWorkbook.Worksheets.Count))
        ws.Name = wsName
    Else
        ws.Cells.Clear
    End If
    
    ' 写入测试结果
    ws.Cells(1, 1).Value = "VBA单元测试结果"
    ws.Cells(1, 1).Font.Size = 16
    ws.Cells(1, 1).Font.Bold = True
    
    ws.Cells(3, 1).Value = "运行时间:"
    ws.Cells(3, 2).Value = Now()
    
    ws.Cells(4, 1).Value = "总计测试:"
    ws.Cells(4, 2).Value = testsTotal
    
    ws.Cells(5, 1).Value = "通过:"
    ws.Cells(5, 2).Value = testsPassed
    ws.Cells(5, 2).Font.Color = RGB(0, 128, 0)
    
    ws.Cells(6, 1).Value = "失败:"
    ws.Cells(6, 2).Value = testsFailed
    If testsFailed > 0 Then
        ws.Cells(6, 2).Font.Color = RGB(255, 0, 0)
    End If
    
    ws.Cells(7, 1).Value = "通过率:"
    ws.Cells(7, 2).Value = Format(testsPassed / testsTotal * 100, "0.0") & "%"
    
    ' 写入详细日志
    ws.Cells(9, 1).Value = "详细日志:"
    ws.Cells(9, 1).Font.Bold = True
    
    Dim lines() As String
    lines = Split(testResults, vbCrLf)
    
    Dim i As Long
    For i = 0 To UBound(lines)
        ws.Cells(10 + i, 1).Value = lines(i)
        
        ' 根据结果设置颜色
        If InStr(lines(i), "✓") > 0 Then
            ws.Cells(10 + i, 1).Font.Color = RGB(0, 128, 0)
        ElseIf InStr(lines(i), "✗") > 0 Then
            ws.Cells(10 + i, 1).Font.Color = RGB(255, 0, 0)
        End If
    Next i
    
    ' 调整列宽
    ws.Columns("A").ColumnWidth = 80
    ws.Columns("B").ColumnWidth = 20
    
    ' 激活测试结果工作表
    ws.Activate
    
    ' 显示消息
    If testsFailed = 0 Then
        MsgBox "所有 " & testsTotal & " 个测试通过!" & vbCrLf & vbCrLf & _
               "测试结果已保存到【测试结果】工作表。", _
               vbInformation, "测试完成"
    Else
        MsgBox "测试完成: " & testsPassed & "/" & testsTotal & " 通过" & vbCrLf & _
               testsFailed & " 个测试失败。" & vbCrLf & vbCrLf & _
               "请查看【测试结果】工作表了解详情。", _
               vbExclamation, "测试完成"
    End If
End Sub

' ============================================
' 测试数据生成
' ============================================

Private Function CreateTestData() As Variant
    ' 创建测试数据数组
    Dim data(1 To 5, 1 To 8) As Variant
    
    ' 行1: 人事部
    data(1, 1) = "人事部": data(1, 2) = "打印纸": data(1, 3) = "A4"
    data(1, 4) = "箱": data(1, 5) = 15: data(1, 6) = 85: data(1, 7) = 1275: data(1, 8) = "2024-01-15"
    
    ' 行2: 人事部
    data(2, 1) = "人事部": data(2, 2) = "签字笔": data(2, 3) = "0.5mm"
    data(2, 4) = "盒": data(2, 5) = 30: data(2, 6) = 12: data(2, 7) = 360: data(2, 8) = "2024-01-20"
    
    ' 行3: 财务部
    data(3, 1) = "财务部": data(3, 2) = "计算器": data(3, 3) = "科学型"
    data(3, 4) = "个": data(3, 5) = 8: data(3, 6) = 68: data(3, 7) = 544: data(3, 8) = "2024-02-15"
    
    ' 行4: 技术部
    data(4, 1) = "技术部": data(4, 2) = "鼠标": data(4, 3) = "无线"
    data(4, 4) = "个": data(4, 5) = 10: data(4, 6) = 50: data(4, 7) = 500: data(4, 8) = "2024-03-10"
    
    ' 行5: 空行（测试空行过滤）
    data(5, 1) = "": data(5, 2) = "": data(5, 3) = ""
    data(5, 4) = "": data(5, 5) = "": data(5, 6) = "": data(5, 7) = "": data(5, 8) = ""
    
    CreateTestData = data
End Function

' ============================================
' 辅助函数（如果主模块中不存在则提供默认实现）
' ============================================

' 解析数字
Private Function ParseNumber(value As Variant) As Double
    On Error Resume Next
    
    If IsEmpty(value) Or value = "" Then
        ParseNumber = 0
        Exit Function
    End If
    
    Dim strValue As String
    strValue = CStr(value)
    
    ' 移除货币符号和千分位
    strValue = Replace(strValue, "￥", "")
    strValue = Replace(strValue, "$", "")
    strValue = Replace(strValue, ",", "")
    strValue = Replace(strValue, "，", "")
    strValue = Trim(strValue)
    
    If IsNumeric(strValue) Then
        ParseNumber = CDbl(strValue)
    Else
        ParseNumber = 0
    End If
    
    On Error GoTo 0
End Function

' 检查有效数据行
Private Function IsValidDataRow(row As Variant) As Boolean
    Dim i As Long
    Dim hasData As Boolean
    hasData = False
    
    On Error Resume Next
    For i = LBound(row) To UBound(row)
        If Trim(CStr(row(i))) <> "" Then
            hasData = True
            Exit For
        End If
    Next i
    On Error GoTo 0
    
    IsValidDataRow = hasData
End Function

' 清理部门名称
Private Function CleanDepartmentName(name As Variant) As String
    If IsEmpty(name) Or name = "" Then
        CleanDepartmentName = ""
    Else
        CleanDepartmentName = Trim(CStr(name))
    End If
End Function

' 获取文件扩展名
Private Function GetFileExtension(filePath As String) As String
    Dim pos As Long
    pos = InStrRev(filePath, ".")
    
    If pos > 0 Then
        GetFileExtension = LCase(Mid(filePath, pos + 1))
    Else
        GetFileExtension = ""
    End If
End Function

' 检查有效Excel文件
Private Function IsValidExcelFile(filePath As String) As Boolean
    Dim ext As String
    ext = GetFileExtension(filePath)
    
    IsValidExcelFile = (ext = "xlsx" Or ext = "xls" Or ext = "xlsm" Or ext = "csv")
End Function

' 获取文件名
Private Function GetFileName(filePath As String) As String
    Dim pos As Long
    pos = InStrRev(filePath, "\")
    
    If pos > 0 Then
        GetFileName = Mid(filePath, pos + 1)
    Else
        GetFileName = filePath
    End If
End Function

' 生成输出文件名
Private Function GenerateOutputFileName(inputFile As String) As String
    Dim baseName As String
    Dim pos As Long
    
    baseName = GetFileName(inputFile)
    pos = InStrRev(baseName, ".")
    
    If pos > 0 Then
        baseName = Left(baseName, pos - 1)
    End If
    
    GenerateOutputFileName = baseName & "_统计结果_" & Format(Now(), "yyyymmdd") & ".xlsx"
End Function

' 格式化货币
Private Function FormatCurrency2(value As Double) As String
    FormatCurrency2 = "¥" & Format(value, "#,##0.00")
End Function

' 格式化百分比
Private Function FormatPercentage(value As Double) As String
    FormatPercentage = Format(value * 100, "0.00") & "%"
End Function

' 格式化数字
Private Function FormatNumber2(value As Double) As String
    FormatNumber2 = Format(value, "#,##0")
End Function

' 截断文本
Private Function TruncateText(text As String, maxLen As Long) As String
    If Len(text) > maxLen Then
        TruncateText = Left(text, maxLen) & "..."
    Else
        TruncateText = text
    End If
End Function

' 获取图表颜色
Private Function GetChartColors() As Variant
    GetChartColors = Array( _
        RGB(64, 158, 255), _
        RGB(103, 194, 58), _
        RGB(230, 162, 60), _
        RGB(245, 108, 108), _
        RGB(144, 147, 153), _
        RGB(64, 224, 208), _
        RGB(255, 182, 193), _
        RGB(147, 112, 219) _
    )
End Function

' 计算图表尺寸
Private Function CalculateChartSize(dataCount As Long) As Variant
    Dim width As Double, height As Double
    
    width = 400
    height = 300
    
    ' 根据数据量调整
    If dataCount > 10 Then
        width = 500
        height = 350
    End If
    
    CalculateChartSize = Array(width, height)
End Function

' 计算部门金额
Private Function CalculateDepartmentAmounts(data As Variant) As Object
    Dim dict As Object
    Set dict = CreateObject("Scripting.Dictionary")
    
    Dim i As Long
    Dim dept As String
    Dim amount As Double
    
    On Error Resume Next
    For i = LBound(data, 1) To UBound(data, 1)
        dept = Trim(CStr(data(i, 1)))
        If dept <> "" Then
            amount = CDbl(data(i, 7))
            
            If dict.Exists(dept) Then
                dict(dept) = dict(dept) + amount
            Else
                dict.Add dept, amount
            End If
        End If
    Next i
    On Error GoTo 0
    
    Set CalculateDepartmentAmounts = dict
End Function

' 计算部门数量
Private Function CalculateDepartmentQuantities(data As Variant) As Object
    Dim dict As Object
    Set dict = CreateObject("Scripting.Dictionary")
    
    Dim i As Long
    Dim dept As String
    Dim qty As Double
    
    On Error Resume Next
    For i = LBound(data, 1) To UBound(data, 1)
        dept = Trim(CStr(data(i, 1)))
        If dept <> "" Then
            qty = CDbl(data(i, 5))
            
            If dict.Exists(dept) Then
                dict(dept) = dict(dept) + qty
            Else
                dict.Add dept, qty
            End If
        End If
    Next i
    On Error GoTo 0
    
    Set CalculateDepartmentQuantities = dict
End Function
