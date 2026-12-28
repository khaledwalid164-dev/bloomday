Option Explicit
Dim sh, fs, folder, browser, exe, base, candidate, url, local, i, offline, node
Set sh = CreateObject("WScript.Shell")
Set fs = CreateObject("Scripting.FileSystemObject")
folder = fs.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = folder
url = "https://bloomday-api.khaledwalid164.workers.dev"
local = "http://127.0.0.1:8787/"
offline = False
For Each i In WScript.Arguments
  If LCase(i) = "-offlinelocal" Then offline = True
Next

Function Quote(value)
  Quote = Chr(34) & value & Chr(34)
End Function

Function Ready()
  Dim req
  Ready = False
  On Error Resume Next
  Set req = CreateObject("WinHttp.WinHttpRequest.5.1")
  req.SetTimeouts 250, 250, 250, 500
  req.Open "GET", local, False
  req.Send
  If Err.Number <> 0 Then Exit Function
  If req.Status = 200 Then Ready = InStr(req.ResponseText, "<title>BloomDay") > 0
End Function

If offline Then
  For Each base In Split(sh.ExpandEnvironmentStrings("%PATH%"), ";")
    If Len(base) > 0 Then
      node = fs.BuildPath(Replace(base, Chr(34), ""), "node.exe")
      If fs.FileExists(node) Then
        If Not Ready() Then
          sh.Environment("Process")("PORT") = "8787"
          sh.Run Quote(node) & " -e " & Quote("import('./server/dev-server.mjs').then(m=>m.createBloomDayServer())"), 0, False
        End If
        For i = 1 To 30
          If Ready() Then
            url = local
            Exit For
          End If
          WScript.Sleep 150
        Next
        Exit For
      End If
    End If
  Next
End If

For Each exe In Array("Microsoft\Edge\Application\msedge.exe", "BraveSoftware\Brave-Browser\Application\brave.exe", "Google\Chrome\Application\chrome.exe")
  For Each base In Array("%ProgramFiles(x86)%", "%ProgramFiles%", "%LOCALAPPDATA%")
    candidate = fs.BuildPath(sh.ExpandEnvironmentStrings(base), exe)
    If fs.FileExists(candidate) Then
      sh.Run Quote(candidate) & " --app=" & Quote(url), 1, False
      WScript.Quit
    End If
  Next
Next
sh.Run url, 1, False
