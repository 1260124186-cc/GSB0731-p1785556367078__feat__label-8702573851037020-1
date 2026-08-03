Attribute VB_Name = "Module_FileOps"
'========================================
' excel办公用品统计分析系统 - 文件操作模块
' Module_FileOps.bas
' 功能：文件选择、读取和保存操作
'========================================

Option Explicit

'========================================
' 选择Excel文件
'========================================
Public Function SelectExcelFile() As String
    Dim fd As FileDialog
    Dim selectedFile As String
    
    selectedFile = ""
    
    Set fd = Application.FileDialog(msoFileDialogFilePicker)
    
    With fd
        .Title = "选择办公用品采购汇总表"
        .AllowMultiSelect = False
        .Filters.Clear
        .Filters.Add "Excel文件", "*.xlsx;*.xls;*.xlsm", 1
        .FilterIndex = 1
        .InitialFileName = Application.DefaultFilePath
        
        If .Show = -1 Then
            selectedFile = .SelectedItems(1)
        End If
    End With
    
    Set fd = Nothing
    SelectExcelFile = selectedFile
End Function

'========================================
' 选择保存路径
'========================================
Public Function SelectSavePath(Optional ByVal defaultName As String = "统计分析结果") As String
    Dim fd As FileDialog
    Dim savePath As String
    
    savePath = ""
    
    Set fd = Application.FileDialog(msoFileDialogSaveAs)
    
    With fd
        .Title = "保存统计分析结果"
        .FilterIndex = 1
        .InitialFileName = Application.DefaultFilePath & "\" & defaultName & ".xlsx"
        
        If .Show = -1 Then
            savePath = .SelectedItems(1)
        End If
    End With
    
    Set fd = Nothing
    SelectSavePath = savePath
End Function

'========================================
' 选择文件夹
'========================================
Public Function SelectFolder(Optional ByVal title As String = "选择文件夹") As String
    Dim fd As FileDialog
    Dim folderPath As String
    
    folderPath = ""
    
    Set fd = Application.FileDialog(msoFileDialogFolderPicker)
    
    With fd
        .Title = title
        .AllowMultiSelect = False
        .InitialFileName = Application.DefaultFilePath
        
        If .Show = -1 Then
            folderPath = .SelectedItems(1)
        End If
    End With
    
    Set fd = Nothing
    SelectFolder = folderPath
End Function

'========================================
' 检查文件是否存在
'========================================
Public Function FileExists(ByVal filePath As String) As Boolean
    On Error Resume Next
    FileExists = (Dir(filePath) <> "")
    On Error GoTo 0
End Function

'========================================
' 检查文件夹是否存在
'========================================
Public Function FolderExists(ByVal folderPath As String) As Boolean
    On Error Resume Next
    FolderExists = (Dir(folderPath, vbDirectory) <> "")
    On Error GoTo 0
End Function

'========================================
' 创建文件夹
'========================================
Public Function CreateFolder(ByVal folderPath As String) As Boolean
    On Error GoTo ErrorHandler
    
    If Not FolderExists(folderPath) Then
        MkDir folderPath
    End If
    
    CreateFolder = True
    Exit Function
    
ErrorHandler:
    CreateFolder = False
End Function

'========================================
' 获取文件名（不含路径）
'========================================
Public Function GetFileName(ByVal filePath As String) As String
    Dim pos As Long
    
    pos = InStrRev(filePath, "\")
    If pos > 0 Then
        GetFileName = Mid(filePath, pos + 1)
    Else
        GetFileName = filePath
    End If
End Function

'========================================
' 获取文件名（不含扩展名）
'========================================
Public Function GetFileNameWithoutExtension(ByVal filePath As String) As String
    Dim fileName As String
    Dim pos As Long
    
    fileName = GetFileName(filePath)
    pos = InStrRev(fileName, ".")
    
    If pos > 0 Then
        GetFileNameWithoutExtension = Left(fileName, pos - 1)
    Else
        GetFileNameWithoutExtension = fileName
    End If
End Function

'========================================
' 获取文件夹路径
'========================================
Public Function GetFolderPath(ByVal filePath As String) As String
    Dim pos As Long
    
    pos = InStrRev(filePath, "\")
    If pos > 0 Then
        GetFolderPath = Left(filePath, pos)
    Else
        GetFolderPath = ""
    End If
End Function

'========================================
' 获取文件扩展名
'========================================
Public Function GetFileExtension(ByVal filePath As String) As String
    Dim pos As Long
    
    pos = InStrRev(filePath, ".")
    If pos > 0 Then
        GetFileExtension = Mid(filePath, pos)
    Else
        GetFileExtension = ""
    End If
End Function

'========================================
' 生成唯一文件名
'========================================
Public Function GenerateUniqueFileName(ByVal folderPath As String, ByVal baseName As String, ByVal extension As String) As String
    Dim fileName As String
    Dim counter As Long
    
    ' 确保路径以反斜杠结尾
    If Right(folderPath, 1) <> "\" Then
        folderPath = folderPath & "\"
    End If
    
    ' 确保扩展名以点开头
    If Left(extension, 1) <> "." Then
        extension = "." & extension
    End If
    
    fileName = folderPath & baseName & extension
    counter = 1
    
    Do While FileExists(fileName)
        fileName = folderPath & baseName & "_" & counter & extension
        counter = counter + 1
    Loop
    
    GenerateUniqueFileName = fileName
End Function

'========================================
' 复制文件
'========================================
Public Function CopyFile(ByVal sourcePath As String, ByVal destPath As String) As Boolean
    On Error GoTo ErrorHandler
    
    FileCopy sourcePath, destPath
    CopyFile = True
    Exit Function
    
ErrorHandler:
    CopyFile = False
End Function

'========================================
' 删除文件
'========================================
Public Function DeleteFile(ByVal filePath As String) As Boolean
    On Error GoTo ErrorHandler
    
    If FileExists(filePath) Then
        Kill filePath
    End If
    
    DeleteFile = True
    Exit Function
    
ErrorHandler:
    DeleteFile = False
End Function

'========================================
' 获取最近使用的文件列表
'========================================
Public Function GetRecentFiles() As Collection
    Dim recentFiles As New Collection
    Dim i As Long
    
    On Error Resume Next
    
    For i = 1 To Application.RecentFiles.Count
        recentFiles.Add Application.RecentFiles(i).Path
    Next i
    
    On Error GoTo 0
    
    Set GetRecentFiles = recentFiles
End Function

'========================================
' 验证文件类型
'========================================
Public Function IsValidExcelFile(ByVal filePath As String) As Boolean
    Dim ext As String
    
    ext = LCase(GetFileExtension(filePath))
    IsValidExcelFile = (ext = ".xlsx" Or ext = ".xls" Or ext = ".xlsm")
End Function

'========================================
' 获取文件大小
'========================================
Public Function GetFileSize(ByVal filePath As String) As Long
    On Error GoTo ErrorHandler
    
    GetFileSize = FileLen(filePath)
    Exit Function
    
ErrorHandler:
    GetFileSize = -1
End Function

'========================================
' 格式化文件大小
'========================================
Public Function FormatFileSize(ByVal sizeInBytes As Long) As String
    If sizeInBytes < 1024 Then
        FormatFileSize = sizeInBytes & " B"
    ElseIf sizeInBytes < 1048576 Then
        FormatFileSize = Format(sizeInBytes / 1024, "#,##0.0") & " KB"
    Else
        FormatFileSize = Format(sizeInBytes / 1048576, "#,##0.0") & " MB"
    End If
End Function

'========================================
' 打开文件所在文件夹
'========================================
Public Sub OpenContainingFolder(ByVal filePath As String)
    Dim folderPath As String
    
    folderPath = GetFolderPath(filePath)
    If FolderExists(folderPath) Then
        Shell "explorer.exe """ & folderPath & """", vbNormalFocus
    End If
End Sub

'========================================
' 导出为CSV
'========================================
Public Function ExportToCSV(ByRef ws As Worksheet, ByVal filePath As String) As Boolean
    Dim newWb As Workbook
    
    On Error GoTo ErrorHandler
    
    ' 复制工作表到新工作簿
    ws.Copy
    Set newWb = ActiveWorkbook
    
    ' 保存为CSV
    Application.DisplayAlerts = False
    newWb.SaveAs fileName:=filePath, FileFormat:=xlCSV, CreateBackup:=False
    newWb.Close SaveChanges:=False
    Application.DisplayAlerts = True
    
    ExportToCSV = True
    Exit Function
    
ErrorHandler:
    Application.DisplayAlerts = True
    ExportToCSV = False
End Function
