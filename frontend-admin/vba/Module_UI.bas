Attribute VB_Name = "Module_UI"
'========================================
' excel办公用品统计分析系统 - UI模块
' Module_UI.bas
' 功能：用户界面辅助功能
'========================================

Option Explicit

'========================================
' 显示进度条
'========================================
Public Sub ShowProgress(ByVal current As Long, ByVal total As Long, Optional ByVal message As String = "处理中...")
    Dim percent As Double
    
    If total > 0 Then
        percent = current / total * 100
    Else
        percent = 0
    End If
    
    Application.StatusBar = message & " " & Format(percent, "0") & "% (" & current & "/" & total & ")"
    DoEvents
End Sub

'========================================
' 隐藏进度条
'========================================
Public Sub HideProgress()
    Application.StatusBar = False
End Sub

'========================================
' 显示消息框
'========================================
Public Sub ShowMessage(ByVal message As String, Optional ByVal title As String = "提示", Optional ByVal msgType As VbMsgBoxStyle = vbInformation)
    MsgBox message, msgType, title
End Sub

'========================================
' 显示确认对话框
'========================================
Public Function ShowConfirm(ByVal message As String, Optional ByVal title As String = "确认") As Boolean
    ShowConfirm = (MsgBox(message, vbQuestion + vbYesNo, title) = vbYes)
End Function

'========================================
' 显示输入框
'========================================
Public Function ShowInput(ByVal prompt As String, Optional ByVal title As String = "输入", Optional ByVal defaultValue As String = "") As String
    ShowInput = InputBox(prompt, title, defaultValue)
End Function

'========================================
' 设置等待光标
'========================================
Public Sub SetWaitCursor()
    Application.Cursor = xlWait
End Sub

'========================================
' 恢复默认光标
'========================================
Public Sub SetDefaultCursor()
    Application.Cursor = xlDefault
End Sub

'========================================
' 禁用屏幕更新
'========================================
Public Sub DisableScreenUpdate()
    Application.ScreenUpdating = False
    Application.EnableEvents = False
    Application.Calculation = xlCalculationManual
End Sub

'========================================
' 启用屏幕更新
'========================================
Public Sub EnableScreenUpdate()
    Application.ScreenUpdating = True
    Application.EnableEvents = True
    Application.Calculation = xlCalculationAutomatic
End Sub

'========================================
' 格式化单元格为标题样式
'========================================
Public Sub FormatAsTitle(ByRef rng As Range)
    With rng
        .Font.Bold = True
        .Font.Size = 14
        .Font.Color = RGB(0, 0, 0)
        .Interior.Color = RGB(79, 129, 189)
        .Font.Color = RGB(255, 255, 255)
        .HorizontalAlignment = xlCenter
    End With
End Sub

'========================================
' 格式化单元格为表头样式
'========================================
Public Sub FormatAsHeader(ByRef rng As Range)
    With rng
        .Font.Bold = True
        .Font.Size = 11
        .Interior.Color = RGB(79, 129, 189)
        .Font.Color = RGB(255, 255, 255)
        .HorizontalAlignment = xlCenter
        .Borders.LineStyle = xlContinuous
        .Borders.Weight = xlThin
    End With
End Sub

'========================================
' 格式化单元格为数据样式
'========================================
Public Sub FormatAsData(ByRef rng As Range)
    With rng
        .Font.Size = 10
        .Borders.LineStyle = xlContinuous
        .Borders.Weight = xlThin
    End With
End Sub

'========================================
' 格式化单元格为合计样式
'========================================
Public Sub FormatAsTotal(ByRef rng As Range)
    With rng
        .Font.Bold = True
        .Font.Size = 11
        .Interior.Color = RGB(221, 235, 247)
        .Borders.LineStyle = xlContinuous
        .Borders.Weight = xlThin
    End With
End Sub

'========================================
' 自动调整列宽
'========================================
Public Sub AutoFitColumns(ByRef ws As Worksheet)
    On Error Resume Next
    ws.Cells.EntireColumn.AutoFit
    On Error GoTo 0
End Sub

'========================================
' 冻结窗格
'========================================
Public Sub FreezePane(ByRef ws As Worksheet, ByVal row As Long, ByVal col As Long)
    ws.Activate
    ws.Cells(row, col).Select
    ActiveWindow.FreezePanes = True
End Sub

'========================================
' 添加筛选
'========================================
Public Sub AddAutoFilter(ByRef rng As Range)
    On Error Resume Next
    If rng.Parent.AutoFilterMode Then
        rng.Parent.AutoFilterMode = False
    End If
    rng.AutoFilter
    On Error GoTo 0
End Sub

'========================================
' 设置打印区域
'========================================
Public Sub SetPrintArea(ByRef ws As Worksheet, ByRef rng As Range)
    ws.PageSetup.PrintArea = rng.Address
End Sub

'========================================
' 设置页面方向为横向
'========================================
Public Sub SetLandscapeOrientation(ByRef ws As Worksheet)
    ws.PageSetup.Orientation = xlLandscape
End Sub

'========================================
' 设置页面方向为纵向
'========================================
Public Sub SetPortraitOrientation(ByRef ws As Worksheet)
    ws.PageSetup.Orientation = xlPortrait
End Sub

'========================================
' 添加页眉
'========================================
Public Sub SetPageHeader(ByRef ws As Worksheet, ByVal headerText As String)
    ws.PageSetup.CenterHeader = headerText
End Sub

'========================================
' 添加页脚
'========================================
Public Sub SetPageFooter(ByRef ws As Worksheet)
    ws.PageSetup.CenterFooter = "第 &P 页 / 共 &N 页"
End Sub

'========================================
' 显示工作表
'========================================
Public Sub ShowSheet(ByRef ws As Worksheet)
    ws.Visible = xlSheetVisible
End Sub

'========================================
' 隐藏工作表
'========================================
Public Sub HideSheet(ByRef ws As Worksheet)
    ws.Visible = xlSheetHidden
End Sub

'========================================
' 保护工作表
'========================================
Public Sub ProtectSheet(ByRef ws As Worksheet, Optional ByVal password As String = "")
    ws.Protect password:=password, DrawingObjects:=True, Contents:=True, Scenarios:=True
End Sub

'========================================
' 取消保护工作表
'========================================
Public Sub UnprotectSheet(ByRef ws As Worksheet, Optional ByVal password As String = "")
    On Error Resume Next
    ws.Unprotect password:=password
    On Error GoTo 0
End Sub

'========================================
' 创建超链接
'========================================
Public Sub CreateHyperlink(ByRef rng As Range, ByVal address As String, ByVal displayText As String)
    rng.Parent.Hyperlinks.Add Anchor:=rng, address:=address, TextToDisplay:=displayText
End Sub

'========================================
' 设置条件格式 - 数据条
'========================================
Public Sub AddDataBar(ByRef rng As Range, Optional ByVal barColor As Long = 5287936)
    Dim dataBar As dataBar
    
    rng.FormatConditions.AddDatabar
    Set dataBar = rng.FormatConditions(rng.FormatConditions.Count)
    
    With dataBar
        .BarColor.Color = barColor
        .BarFillType = xlDataBarFillGradient
        .Direction = xlContext
        .NegativeBarFormat.ColorType = xlDataBarColor
        .BarBorder.Type = xlDataBarBorderNone
    End With
End Sub

'========================================
' 高亮显示最大值
'========================================
Public Sub HighlightMaxValue(ByRef rng As Range)
    Dim maxVal As Double
    Dim cell As Range
    
    maxVal = Application.WorksheetFunction.Max(rng)
    
    For Each cell In rng
        If IsNumeric(cell.Value) And cell.Value = maxVal Then
            cell.Interior.Color = RGB(255, 235, 156)
            cell.Font.Bold = True
        End If
    Next cell
End Sub

'========================================
' 高亮显示最小值
'========================================
Public Sub HighlightMinValue(ByRef rng As Range)
    Dim minVal As Double
    Dim cell As Range
    
    minVal = Application.WorksheetFunction.Min(rng)
    
    For Each cell In rng
        If IsNumeric(cell.Value) And cell.Value = minVal Then
            cell.Interior.Color = RGB(255, 199, 206)
            cell.Font.Bold = True
        End If
    Next cell
End Sub

'========================================
' 创建按钮
'========================================
Public Function CreateButton(ByRef ws As Worksheet, ByVal left As Double, ByVal top As Double, _
                             ByVal width As Double, ByVal height As Double, _
                             ByVal caption As String, ByVal macroName As String) As Shape
    Dim btn As Shape
    
    Set btn = ws.Shapes.AddShape(msoShapeRoundedRectangle, left, top, width, height)
    
    With btn
        .Name = "btn" & Replace(caption, " ", "")
        .TextFrame.Characters.Text = caption
        .TextFrame.Characters.Font.Size = 10
        .TextFrame.Characters.Font.Bold = True
        .TextFrame.Characters.Font.Color = RGB(255, 255, 255)
        .TextFrame.HorizontalAlignment = xlHAlignCenter
        .TextFrame.VerticalAlignment = xlVAlignCenter
        .Fill.ForeColor.RGB = RGB(79, 129, 189)
        .Line.Visible = msoFalse
        .OnAction = macroName
    End With
    
    Set CreateButton = btn
End Function
