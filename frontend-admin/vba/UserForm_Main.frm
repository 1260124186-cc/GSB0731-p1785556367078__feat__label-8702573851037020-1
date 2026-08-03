VERSION 5.00
Begin {C62A69F0-16DC-11CE-9E98-00AA00574A4F} UserForm_Main 
   Caption         =   "excel办公用品统计分析系统"
   ClientHeight    =   6000
   ClientLeft      =   120
   ClientTop       =   465
   ClientWidth     =   7200
   OleObjectBlob   =   "UserForm_Main.frx":0000
   StartUpPosition =   1  'CenterOwner
End
Attribute VB_Name = "UserForm_Main"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = True
Attribute VB_Exposed = False
'========================================
' excel办公用品统计分析系统 - 主窗体
' UserForm_Main.frm
' 功能：用户操作界面
'========================================

Option Explicit

Private m_SourceFilePath As String
Private m_SaveFilePath As String
Private m_IsAnalyzed As Boolean

'========================================
' 窗体初始化
'========================================
Private Sub UserForm_Initialize()
    ' 设置窗体属性
    Me.Caption = APP_NAME & " v" & APP_VERSION
    
    ' 初始化状态
    m_SourceFilePath = ""
    m_SaveFilePath = ""
    m_IsAnalyzed = False
    
    ' 更新界面状态
    UpdateUIState
    
    ' 显示欢迎信息
    txtStatus.Text = "欢迎使用excel办公用品统计分析系统！" & vbCrLf & _
                     "请点击【选择文件】按钮导入Excel文件。"
End Sub

'========================================
' 选择源文件按钮点击
'========================================
Private Sub btnSelectFile_Click()
    Dim filePath As String
    
    filePath = Module_FileOps.SelectExcelFile()
    
    If Len(filePath) > 0 Then
        m_SourceFilePath = filePath
        txtSourceFile.Text = filePath
        
        ' 更新状态
        txtStatus.Text = "已选择文件: " & Module_FileOps.GetFileName(filePath) & vbCrLf & _
                         "文件大小: " & Module_FileOps.FormatFileSize(Module_FileOps.GetFileSize(filePath)) & vbCrLf & _
                         "请点击【开始分析】按钮进行统计分析。"
        
        m_IsAnalyzed = False
        UpdateUIState
    End If
End Sub

'========================================
' 选择保存路径按钮点击
'========================================
Private Sub btnSelectSavePath_Click()
    Dim savePath As String
    Dim defaultName As String
    
    If Len(m_SourceFilePath) > 0 Then
        defaultName = Module_FileOps.GetFileNameWithoutExtension(m_SourceFilePath) & "_统计分析结果"
    Else
        defaultName = "统计分析结果"
    End If
    
    savePath = Module_FileOps.SelectSavePath(defaultName)
    
    If Len(savePath) > 0 Then
        m_SaveFilePath = savePath
        txtSavePath.Text = savePath
        UpdateUIState
    End If
End Sub

'========================================
' 开始分析按钮点击
'========================================
Private Sub btnAnalyze_Click()
    On Error GoTo ErrorHandler
    
    ' 验证源文件
    If Len(m_SourceFilePath) = 0 Then
        MsgBox "请先选择要分析的Excel文件！", vbExclamation, APP_NAME
        Exit Sub
    End If
    
    If Not Module_FileOps.FileExists(m_SourceFilePath) Then
        MsgBox "所选文件不存在，请重新选择！", vbExclamation, APP_NAME
        Exit Sub
    End If
    
    ' 禁用界面
    EnableControls False
    txtStatus.Text = "正在初始化分析..." & vbCrLf
    DoEvents
    
    ' 初始化分析
    If Not Module_Main.InitializeAnalysis(m_SourceFilePath) Then
        txtStatus.Text = txtStatus.Text & "初始化失败！请检查文件格式。" & vbCrLf
        EnableControls True
        Exit Sub
    End If
    
    txtStatus.Text = txtStatus.Text & "数据加载成功！" & vbCrLf
    txtStatus.Text = txtStatus.Text & "- 表头行: " & g_HeaderRow & vbCrLf
    txtStatus.Text = txtStatus.Text & "- 数据行: " & (g_LastRow - g_DataStartRow + 1) & " 行" & vbCrLf
    txtStatus.Text = txtStatus.Text & "正在执行统计分析..." & vbCrLf
    DoEvents
    
    ' 执行分析
    If Not Module_Main.RunAnalysis() Then
        txtStatus.Text = txtStatus.Text & "分析过程出错！" & vbCrLf
        Module_Main.Cleanup
        EnableControls True
        Exit Sub
    End If
    
    txtStatus.Text = txtStatus.Text & "统计分析完成！" & vbCrLf
    txtStatus.Text = txtStatus.Text & vbCrLf & "生成的报表包括：" & vbCrLf
    txtStatus.Text = txtStatus.Text & "- 汇总统计" & vbCrLf
    txtStatus.Text = txtStatus.Text & "- 部门金额统计" & vbCrLf
    txtStatus.Text = txtStatus.Text & "- 部门数量统计" & vbCrLf
    txtStatus.Text = txtStatus.Text & "- 物品分类统计" & vbCrLf
    txtStatus.Text = txtStatus.Text & "- 异常记录" & vbCrLf
    txtStatus.Text = txtStatus.Text & "- 来源文件" & vbCrLf
    txtStatus.Text = txtStatus.Text & "- 方案摘要" & vbCrLf
    txtStatus.Text = txtStatus.Text & "- 图表" & vbCrLf
    txtStatus.Text = txtStatus.Text & vbCrLf & "请点击【保存结果】按钮保存分析报告。"
    
    m_IsAnalyzed = True
    
    ' 清理源文件
    Module_Main.Cleanup
    
    ' 启用界面
    EnableControls True
    UpdateUIState
    
    Exit Sub
    
ErrorHandler:
    txtStatus.Text = txtStatus.Text & "发生错误: " & Err.Description & vbCrLf
    Module_Main.Cleanup
    EnableControls True
End Sub

'========================================
' 保存结果按钮点击
'========================================
Private Sub btnSave_Click()
    On Error GoTo ErrorHandler
    
    ' 验证状态
    If Not m_IsAnalyzed Then
        MsgBox "请先执行统计分析！", vbExclamation, APP_NAME
        Exit Sub
    End If
    
    If g_ResultWorkbook Is Nothing Then
        MsgBox "没有可保存的结果！", vbExclamation, APP_NAME
        Exit Sub
    End If
    
    ' 选择保存路径
    If Len(m_SaveFilePath) = 0 Then
        btnSelectSavePath_Click
        If Len(m_SaveFilePath) = 0 Then Exit Sub
    End If
    
    ' 保存结果
    txtStatus.Text = txtStatus.Text & vbCrLf & "正在保存结果..."
    DoEvents
    
    If Module_Main.SaveResults(m_SaveFilePath) Then
        txtStatus.Text = txtStatus.Text & vbCrLf & "保存成功！" & vbCrLf
        txtStatus.Text = txtStatus.Text & "文件已保存到: " & m_SaveFilePath
        
        ' 询问是否打开文件夹
        If MsgBox("保存成功！是否打开文件所在文件夹？", vbQuestion + vbYesNo, APP_NAME) = vbYes Then
            Module_FileOps.OpenContainingFolder m_SaveFilePath
        End If
    Else
        txtStatus.Text = txtStatus.Text & vbCrLf & "保存失败！"
    End If
    
    Exit Sub
    
ErrorHandler:
    MsgBox "保存失败: " & Err.Description, vbCritical, APP_NAME
End Sub

'========================================
' 导出图表按钮点击
'========================================
Private Sub btnExportCharts_Click()
    Dim folderPath As String
    
    On Error GoTo ErrorHandler
    
    If Not m_IsAnalyzed Or g_ResultWorkbook Is Nothing Then
        MsgBox "请先执行统计分析！", vbExclamation, APP_NAME
        Exit Sub
    End If
    
    folderPath = Module_FileOps.SelectFolder("选择图表保存文件夹")
    
    If Len(folderPath) > 0 Then
        txtStatus.Text = txtStatus.Text & vbCrLf & "正在导出图表..."
        DoEvents
        
        Module_Charts.ExportAllCharts g_ResultWorkbook, folderPath
        
        txtStatus.Text = txtStatus.Text & vbCrLf & "图表导出完成！保存到: " & folderPath
        
        MsgBox "图表导出成功！", vbInformation, APP_NAME
    End If
    
    Exit Sub
    
ErrorHandler:
    MsgBox "导出失败: " & Err.Description, vbCritical, APP_NAME
End Sub

'========================================
' 关闭按钮点击
'========================================
Private Sub btnClose_Click()
    ' 确认关闭
    If m_IsAnalyzed Then
        If MsgBox("确定要关闭吗？未保存的结果将丢失。", vbQuestion + vbYesNo, APP_NAME) = vbNo Then
            Exit Sub
        End If
    End If
    
    ' 清理资源
    Module_Main.Cleanup
    
    ' 关闭结果工作簿（不保存）
    On Error Resume Next
    If Not g_ResultWorkbook Is Nothing Then
        g_ResultWorkbook.Close SaveChanges:=False
        Set g_ResultWorkbook = Nothing
    End If
    On Error GoTo 0
    
    ' 卸载窗体
    Unload Me
End Sub

'========================================
' 帮助按钮点击
'========================================
Private Sub btnHelp_Click()
    Dim helpText As String
    
    helpText = "【excel办公用品统计分析系统 使用说明】" & vbCrLf & vbCrLf
    helpText = helpText & "1. 点击【选择文件】按钮，选择要分析的Excel文件" & vbCrLf
    helpText = helpText & "2. 点击【开始分析】按钮，执行统计分析" & vbCrLf
    helpText = helpText & "3. 点击【保存结果】按钮，保存分析报告" & vbCrLf
    helpText = helpText & "4. 可选：点击【导出图表】将图表保存为图片" & vbCrLf & vbCrLf
    helpText = helpText & "【支持的数据格式】" & vbCrLf
    helpText = helpText & "Excel文件需包含以下字段：" & vbCrLf
    helpText = helpText & "- 部门" & vbCrLf
    helpText = helpText & "- 物品名称" & vbCrLf
    helpText = helpText & "- 规格型号（可选）" & vbCrLf
    helpText = helpText & "- 单位（可选）" & vbCrLf
    helpText = helpText & "- 数量" & vbCrLf
    helpText = helpText & "- 单价（可选）" & vbCrLf
    helpText = helpText & "- 金额" & vbCrLf
    helpText = helpText & "- 日期（可选）" & vbCrLf & vbCrLf
    helpText = helpText & "系统会自动识别表头行和数据列。"
    
    MsgBox helpText, vbInformation, APP_NAME
End Sub

'========================================
' 更新界面状态
'========================================
Private Sub UpdateUIState()
    ' 选择文件按钮始终可用
    btnSelectFile.Enabled = True
    
    ' 分析按钮：有源文件时可用
    btnAnalyze.Enabled = (Len(m_SourceFilePath) > 0)
    
    ' 保存和导出按钮：分析完成后可用
    btnSave.Enabled = m_IsAnalyzed
    btnSelectSavePath.Enabled = m_IsAnalyzed
    btnExportCharts.Enabled = m_IsAnalyzed
End Sub

'========================================
' 启用/禁用控件
'========================================
Private Sub EnableControls(ByVal enabled As Boolean)
    btnSelectFile.Enabled = enabled
    btnAnalyze.Enabled = enabled
    btnSave.Enabled = enabled
    btnSelectSavePath.Enabled = enabled
    btnExportCharts.Enabled = enabled
    btnClose.Enabled = enabled
    btnHelp.Enabled = enabled
    
    If enabled Then
        Module_UI.SetDefaultCursor
    Else
        Module_UI.SetWaitCursor
    End If
End Sub

'========================================
' 窗体关闭事件
'========================================
Private Sub UserForm_QueryClose(Cancel As Integer, CloseMode As Integer)
    If CloseMode = vbFormControlMenu Then
        btnClose_Click
        Cancel = True
    End If
End Sub
