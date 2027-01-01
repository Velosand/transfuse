; Builds the Windows installer from build/Transfuse.exe. See .github/workflows/platforms.yml.
; It installs for one user, so it needs no administrator.
Unicode true
!include MUI2.nsh
!include LogicLib.nsh
!include FileFunc.nsh
!define UNINSTALL "Software\Microsoft\Windows\CurrentVersion\Uninstall\Transfuse"

Name "Transfuse"
OutFile "..\build\transfuse-windows-x86_64-setup.exe"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\Transfuse"
InstallDirRegKey HKCU "${UNINSTALL}" "InstallLocation"
SetCompressor /SOLID lzma
ManifestDPIAware true
BrandingText " "
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Transfuse"
VIAddVersionKey "FileDescription" "Transfuse Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "MIT License"

!define MUI_ICON "..\assets\transfuse.ico"
!define MUI_UNICON "..\assets\transfuse.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\Transfuse.exe"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!define MUI_UNCONFIRMPAGE_TEXT_TOP "Your requests in the Transfuse folder of your user folder are kept."
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

; 1 if the app started this to update itself, with /S /UPDATE. It is still closing then, and is opened again.
Var UPDATE

Function .onInit
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "/UPDATE" $1
  ${IfNot} ${Errors}
    StrCpy $UPDATE 1
  ${EndIf}
FunctionEnd

; Windows can't replace or remove an app that is open.
!macro CLOSED
  ${If} ${FileExists} "$INSTDIR\Transfuse.exe"
    StrCpy $1 0
    ${Do}
      ClearErrors
      FileOpen $0 "$INSTDIR\Transfuse.exe" a
      ${IfNot} ${Errors}
        FileClose $0
        ${ExitDo}
      ${EndIf}
      ${If} $UPDATE == 1
        ; Up to 20 seconds. After that something else has it open, such as an AI tool that uses it.
        ${If} $1 < 100
          IntOp $1 $1 + 1
          Sleep 200
          ${Continue}
        ${EndIf}
        MessageBox MB_RETRYCANCEL "Transfuse is still in use, maybe by an AI tool. Close that, then choose Retry." IDRETRY +3
        SetErrorLevel 2
        Abort
        ${Continue}
      ${EndIf}
      MessageBox MB_RETRYCANCEL "Transfuse is open. Close it, then choose Retry." /SD IDCANCEL IDRETRY +3
      SetErrorLevel 2
      Abort
    ${Loop}
  ${EndIf}
!macroend

Section
  !insertmacro CLOSED
  SetOutPath "$INSTDIR"
  File "..\build\Transfuse.exe"
  File "..\build\transfuse-scripts.exe"
  File "..\LICENSE.md"
  File "..\THIRD-PARTY-NOTICES.md"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\Transfuse.lnk" "$INSTDIR\Transfuse.exe"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayName" "Transfuse"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayIcon" "$INSTDIR\Transfuse.exe"
  WriteRegStr HKCU "${UNINSTALL}" "Publisher" "Transfuse"
  WriteRegStr HKCU "${UNINSTALL}" "URLInfoAbout" "https://github.com/s-kris/transfuse"
  WriteRegStr HKCU "${UNINSTALL}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${UNINSTALL}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${UNINSTALL}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL}" "NoRepair" 1
  SectionGetSize 0 $0
  WriteRegDWORD HKCU "${UNINSTALL}" "EstimatedSize" $0
  ${If} $UPDATE == 1
    Exec '"$INSTDIR\Transfuse.exe"'
  ${EndIf}
SectionEnd

; Only what the installer made. The folder stays if there is anything else in it.
Section "Uninstall"
  !insertmacro CLOSED
  Delete "$INSTDIR\Transfuse.exe"
  Delete "$INSTDIR\transfuse-scripts.exe"
  Delete "$INSTDIR\LICENSE.md"
  Delete "$INSTDIR\THIRD-PARTY-NOTICES.md"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\Transfuse.lnk"
  DeleteRegKey HKCU "${UNINSTALL}"
SectionEnd
