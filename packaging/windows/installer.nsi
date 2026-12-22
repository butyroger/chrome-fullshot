; 只裝進使用者的 %LOCALAPPDATA%，不需系統管理員。
; 編譯：makensis -DVERSION=1.2.0 packaging/windows/installer.nsi
Unicode true
!include LogicLib.nsh
!define APP "整頁截圖"
!define UNINST "Software\Microsoft\Windows\CurrentVersion\Uninstall\FullShot"

Name "${APP} ${VERSION}"
OutFile "..\..\dist\FullShot-${VERSION}-windows.exe"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\FullShot"
SetCompressor lzma
LoadLanguageFile "${NSISDIR}\Contrib\Language files\TradChinese.nlf"
VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=1028 "ProductName" "${APP}"
VIAddVersionKey /LANG=1028 "FileDescription" "${APP} 安裝程式"
VIAddVersionKey /LANG=1028 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=1028 "LegalCopyright" "butyroger"

Page instfiles
UninstPage uninstConfirm
UninstPage instfiles

Section
  SetOutPath "$INSTDIR"
  File /r /x .DS_Store "..\..\extension\*"
  WriteUninstaller "$INSTDIR\uninstall.exe"
  WriteRegStr HKCU "${UNINST}" "DisplayName" "${APP}"
  WriteRegStr HKCU "${UNINST}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINST}" "Publisher" "butyroger"
  WriteRegStr HKCU "${UNINST}" "DisplayIcon" "$INSTDIR\uninstall.exe"
  WriteRegStr HKCU "${UNINST}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegDWORD HKCU "${UNINST}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST}" "NoRepair" 1
SectionEnd

Function .onInstSuccess
  ${If} ${Silent}
    Return
  ${EndIf}
  ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe" ""
  ${If} $0 == ""
    ReadRegStr $0 HKLM "Software\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe" ""
  ${EndIf}
  ${If} $0 != ""
    Exec '"$0" "$INSTDIR\install.html"'
  ${Else}
    ExecShell "open" "$INSTDIR\install.html"
  ${EndIf}
FunctionEnd

Section "Uninstall"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${UNINST}"
SectionEnd
