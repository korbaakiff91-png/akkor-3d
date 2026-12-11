Option Explicit

Dim shell, fso, appDir, nodeExe, serverScript, url, isRunning, i, edgePath, chromePath
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

appDir = fso.GetParentFolderName(WScript.ScriptFullName)
nodeExe = "C:\Program Files\nodejs\node.exe"
If Not fso.FileExists(nodeExe) Then
  nodeExe = "node.exe"
End If
serverScript = appDir & "\dist\server\index.js"
url = "http://localhost:3001"

Function CheckHealth(u)
  On Error Resume Next
  Dim http
  Set http = CreateObject("MSXML2.ServerXMLHTTP.6.0")
  http.setTimeouts 500, 500, 500, 500
  http.Open "GET", u & "/api/health", False
  http.Send
  If Err.Number = 0 And http.Status = 200 Then
    CheckHealth = True
  Else
    CheckHealth = False
  End If
  Err.Clear
  On Error GoTo 0
End Function

isRunning = CheckHealth(url)

If Not isRunning Then
  shell.CurrentDirectory = appDir
  ' WindowStyle 0 = completely hidden (no black console window!)
  shell.Run """" & nodeExe & """ """ & serverScript & """", 0, False
  For i = 1 To 20
    WScript.Sleep 250
    If CheckHealth(url) Then Exit For
  Next
End If

' Open in native standalone app window (Edge or Chrome --app mode, no browser address bar!)
edgePath = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
If Not fso.FileExists(edgePath) Then
  edgePath = "C:\Program Files\Microsoft\Edge\Application\msedge.exe"
End If
chromePath = "C:\Program Files\Google\Chrome\Application\chrome.exe"

If fso.FileExists(edgePath) Then
  shell.Run """" & edgePath & """ --app=" & url, 1, False
ElseIf fso.FileExists(chromePath) Then
  shell.Run """" & chromePath & """ --app=" & url, 1, False
Else
  shell.Run url, 1, False
End If
