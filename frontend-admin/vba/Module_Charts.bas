Attribute VB_Name = "Module_Charts"
'========================================
' excel办公用品统计分析系统 - 图表模块
' Module_Charts.bas
' 功能：创建各类统计图表
'========================================

Option Explicit

' 图表颜色数组
Private m_ChartColors(0 To 9) As Long

'========================================
' 初始化图表颜色
'========================================
Private Sub InitChartColors()
    m_ChartColors(0) = RGB(84, 112, 198)  ' 蓝色
    m_ChartColors(1) = RGB(145, 204, 117) ' 绿色
    m_ChartColors(2) = RGB(250, 200, 88)  ' 黄色
    m_ChartColors(3) = RGB(238, 102, 102) ' 红色
    m_ChartColors(4) = RGB(115, 192, 222) ' 青色
    m_ChartColors(5) = RGB(59, 162, 114)  ' 深绿
    m_ChartColors(6) = RGB(252, 132, 82)  ' 橙色
    m_ChartColors(7) = RGB(154, 96, 180)  ' 紫色
    m_ChartColors(8) = RGB(234, 124, 204) ' 粉色
    m_ChartColors(9) = RGB(72, 184, 214)  ' 浅蓝
End Sub

'========================================
' 创建所有图表
'========================================
Public Sub CreateAllCharts(ByRef wb As Workbook)
    On Error GoTo ErrorHandler
    
    InitChartColors
    
    ' 创建图表工作表
    Dim chartSheet As Worksheet
    Set chartSheet = wb.Sheets.Add(After:=wb.Sheets(wb.Sheets.Count))
    chartSheet.Name = "图表"
    
    ' 创建部门金额柱状图
    CreateDepartmentAmountBarChart chartSheet, 10, 10
    
    ' 创建部门金额饼图
    CreateDepartmentAmountPieChart chartSheet, 400, 10
    
    ' 创建部门数量柱状图
    CreateDepartmentQuantityBarChart chartSheet, 10, 320
    
    ' 创建部门数量饼图
    CreateDepartmentQuantityPieChart chartSheet, 400, 320
    
    Exit Sub
    
ErrorHandler:
    Debug.Print "CreateAllCharts Error: " & Err.Description
End Sub

'========================================
' 创建部门金额柱状图
'========================================
Private Sub CreateDepartmentAmountBarChart(ByRef ws As Worksheet, ByVal left As Double, ByVal top As Double)
    Dim cht As ChartObject
    Dim chartData As Variant
    Dim sourceSheet As Worksheet
    Dim dataRange As Range
    Dim lastRow As Long
    
    On Error GoTo ErrorHandler
    
    ' 获取数据源工作表
    On Error Resume Next
    Set sourceSheet = ws.Parent.Sheets("部门金额统计")
    On Error GoTo ErrorHandler
    
    If sourceSheet Is Nothing Then Exit Sub
    
    ' 查找数据范围
    lastRow = sourceSheet.Cells(sourceSheet.Rows.Count, 2).End(xlUp).Row
    If lastRow < 4 Then Exit Sub
    
    ' 创建图表
    Set cht = ws.ChartObjects.Add(left, top, 350, 280)
    
    With cht.Chart
        .ChartType = xlColumnClustered
        
        ' 设置数据源
        Set dataRange = sourceSheet.Range(sourceSheet.Cells(4, 2), sourceSheet.Cells(lastRow - 1, 3))
        .SetSourceData Source:=dataRange
        
        ' 设置标题
        .HasTitle = True
        .ChartTitle.Text = "各部门采购金额统计"
        .ChartTitle.Font.Size = 12
        .ChartTitle.Font.Bold = True
        
        ' 设置图例
        .HasLegend = False
        
        ' 设置Y轴格式
        .Axes(xlValue).TickLabels.NumberFormat = "¥#,##0"
        
        ' 设置X轴
        .Axes(xlCategory).TickLabels.Font.Size = 9
        
        ' 设置系列颜色
        Dim i As Long
        For i = 1 To .SeriesCollection.Count
            If i <= .SeriesCollection(1).Points.Count Then
                Dim pt As Long
                For pt = 1 To .SeriesCollection(1).Points.Count
                    .SeriesCollection(1).Points(pt).Format.Fill.ForeColor.RGB = m_ChartColors((pt - 1) Mod 10)
                Next pt
            End If
        Next i
        
        ' 设置背景
        .PlotArea.Format.Fill.ForeColor.RGB = RGB(250, 250, 250)
        .ChartArea.Format.Line.Visible = msoTrue
        .ChartArea.Format.Line.ForeColor.RGB = RGB(200, 200, 200)
    End With
    
    Exit Sub
    
ErrorHandler:
    Debug.Print "CreateDepartmentAmountBarChart Error: " & Err.Description
End Sub

'========================================
' 创建部门金额饼图
'========================================
Private Sub CreateDepartmentAmountPieChart(ByRef ws As Worksheet, ByVal left As Double, ByVal top As Double)
    Dim cht As ChartObject
    Dim sourceSheet As Worksheet
    Dim dataRange As Range
    Dim lastRow As Long
    
    On Error GoTo ErrorHandler
    
    ' 获取数据源工作表
    On Error Resume Next
    Set sourceSheet = ws.Parent.Sheets("部门金额统计")
    On Error GoTo ErrorHandler
    
    If sourceSheet Is Nothing Then Exit Sub
    
    ' 查找数据范围
    lastRow = sourceSheet.Cells(sourceSheet.Rows.Count, 2).End(xlUp).Row
    If lastRow < 4 Then Exit Sub
    
    ' 创建图表
    Set cht = ws.ChartObjects.Add(left, top, 350, 280)
    
    With cht.Chart
        .ChartType = xlPie
        
        ' 设置数据源
        Set dataRange = sourceSheet.Range(sourceSheet.Cells(4, 2), sourceSheet.Cells(lastRow - 1, 3))
        .SetSourceData Source:=dataRange
        
        ' 设置标题
        .HasTitle = True
        .ChartTitle.Text = "各部门采购金额占比"
        .ChartTitle.Font.Size = 12
        .ChartTitle.Font.Bold = True
        
        ' 设置图例
        .HasLegend = True
        .Legend.Position = xlLegendPositionRight
        .Legend.Font.Size = 9
        
        ' 设置数据标签
        .SeriesCollection(1).HasDataLabels = True
        .SeriesCollection(1).DataLabels.ShowPercentage = True
        .SeriesCollection(1).DataLabels.ShowValue = False
        .SeriesCollection(1).DataLabels.Font.Size = 9
        
        ' 设置系列颜色
        Dim pt As Long
        For pt = 1 To .SeriesCollection(1).Points.Count
            .SeriesCollection(1).Points(pt).Format.Fill.ForeColor.RGB = m_ChartColors((pt - 1) Mod 10)
        Next pt
        
        ' 设置背景
        .ChartArea.Format.Line.Visible = msoTrue
        .ChartArea.Format.Line.ForeColor.RGB = RGB(200, 200, 200)
    End With
    
    Exit Sub
    
ErrorHandler:
    Debug.Print "CreateDepartmentAmountPieChart Error: " & Err.Description
End Sub

'========================================
' 创建部门数量柱状图
'========================================
Private Sub CreateDepartmentQuantityBarChart(ByRef ws As Worksheet, ByVal left As Double, ByVal top As Double)
    Dim cht As ChartObject
    Dim sourceSheet As Worksheet
    Dim dataRange As Range
    Dim lastRow As Long
    
    On Error GoTo ErrorHandler
    
    ' 获取数据源工作表
    On Error Resume Next
    Set sourceSheet = ws.Parent.Sheets("部门数量统计")
    On Error GoTo ErrorHandler
    
    If sourceSheet Is Nothing Then Exit Sub
    
    ' 查找数据范围
    lastRow = sourceSheet.Cells(sourceSheet.Rows.Count, 2).End(xlUp).Row
    If lastRow < 4 Then Exit Sub
    
    ' 创建图表
    Set cht = ws.ChartObjects.Add(left, top, 350, 280)
    
    With cht.Chart
        .ChartType = xlColumnClustered
        
        ' 设置数据源
        Set dataRange = sourceSheet.Range(sourceSheet.Cells(4, 2), sourceSheet.Cells(lastRow - 1, 3))
        .SetSourceData Source:=dataRange
        
        ' 设置标题
        .HasTitle = True
        .ChartTitle.Text = "各部门采购数量统计"
        .ChartTitle.Font.Size = 12
        .ChartTitle.Font.Bold = True
        
        ' 设置图例
        .HasLegend = False
        
        ' 设置Y轴格式
        .Axes(xlValue).TickLabels.NumberFormat = "#,##0"
        
        ' 设置X轴
        .Axes(xlCategory).TickLabels.Font.Size = 9
        
        ' 设置系列颜色
        Dim pt As Long
        For pt = 1 To .SeriesCollection(1).Points.Count
            .SeriesCollection(1).Points(pt).Format.Fill.ForeColor.RGB = m_ChartColors((pt - 1) Mod 10)
        Next pt
        
        ' 设置背景
        .PlotArea.Format.Fill.ForeColor.RGB = RGB(250, 250, 250)
        .ChartArea.Format.Line.Visible = msoTrue
        .ChartArea.Format.Line.ForeColor.RGB = RGB(200, 200, 200)
    End With
    
    Exit Sub
    
ErrorHandler:
    Debug.Print "CreateDepartmentQuantityBarChart Error: " & Err.Description
End Sub

'========================================
' 创建部门数量饼图
'========================================
Private Sub CreateDepartmentQuantityPieChart(ByRef ws As Worksheet, ByVal left As Double, ByVal top As Double)
    Dim cht As ChartObject
    Dim sourceSheet As Worksheet
    Dim dataRange As Range
    Dim lastRow As Long
    
    On Error GoTo ErrorHandler
    
    ' 获取数据源工作表
    On Error Resume Next
    Set sourceSheet = ws.Parent.Sheets("部门数量统计")
    On Error GoTo ErrorHandler
    
    If sourceSheet Is Nothing Then Exit Sub
    
    ' 查找数据范围
    lastRow = sourceSheet.Cells(sourceSheet.Rows.Count, 2).End(xlUp).Row
    If lastRow < 4 Then Exit Sub
    
    ' 创建图表
    Set cht = ws.ChartObjects.Add(left, top, 350, 280)
    
    With cht.Chart
        .ChartType = xlPie
        
        ' 设置数据源
        Set dataRange = sourceSheet.Range(sourceSheet.Cells(4, 2), sourceSheet.Cells(lastRow - 1, 3))
        .SetSourceData Source:=dataRange
        
        ' 设置标题
        .HasTitle = True
        .ChartTitle.Text = "各部门采购数量占比"
        .ChartTitle.Font.Size = 12
        .ChartTitle.Font.Bold = True
        
        ' 设置图例
        .HasLegend = True
        .Legend.Position = xlLegendPositionRight
        .Legend.Font.Size = 9
        
        ' 设置数据标签
        .SeriesCollection(1).HasDataLabels = True
        .SeriesCollection(1).DataLabels.ShowPercentage = True
        .SeriesCollection(1).DataLabels.ShowValue = False
        .SeriesCollection(1).DataLabels.Font.Size = 9
        
        ' 设置系列颜色
        Dim pt As Long
        For pt = 1 To .SeriesCollection(1).Points.Count
            .SeriesCollection(1).Points(pt).Format.Fill.ForeColor.RGB = m_ChartColors((pt - 1) Mod 10)
        Next pt
        
        ' 设置背景
        .ChartArea.Format.Line.Visible = msoTrue
        .ChartArea.Format.Line.ForeColor.RGB = RGB(200, 200, 200)
    End With
    
    Exit Sub
    
ErrorHandler:
    Debug.Print "CreateDepartmentQuantityPieChart Error: " & Err.Description
End Sub

'========================================
' 导出图表为图片
'========================================
Public Sub ExportChartAsImage(ByRef cht As ChartObject, ByVal filePath As String)
    On Error GoTo ErrorHandler
    
    cht.Chart.Export fileName:=filePath, FilterName:="PNG"
    
    Exit Sub
    
ErrorHandler:
    Debug.Print "ExportChartAsImage Error: " & Err.Description
End Sub

'========================================
' 导出所有图表
'========================================
Public Sub ExportAllCharts(ByRef wb As Workbook, ByVal folderPath As String)
    Dim ws As Worksheet
    Dim cht As ChartObject
    Dim chartIndex As Long
    
    On Error GoTo ErrorHandler
    
    ' 确保路径以反斜杠结尾
    If Right(folderPath, 1) <> "\" Then
        folderPath = folderPath & "\"
    End If
    
    chartIndex = 1
    
    For Each ws In wb.Worksheets
        For Each cht In ws.ChartObjects
            ExportChartAsImage cht, folderPath & "Chart_" & chartIndex & ".png"
            chartIndex = chartIndex + 1
        Next cht
    Next ws
    
    Exit Sub
    
ErrorHandler:
    Debug.Print "ExportAllCharts Error: " & Err.Description
End Sub

'========================================
' 更新图表数据
'========================================
Public Sub RefreshCharts(ByRef wb As Workbook)
    Dim ws As Worksheet
    Dim cht As ChartObject
    
    On Error Resume Next
    
    For Each ws In wb.Worksheets
        For Each cht In ws.ChartObjects
            cht.Chart.Refresh
        Next cht
    Next ws
End Sub
