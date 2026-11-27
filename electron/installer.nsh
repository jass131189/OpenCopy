; Adds "Copy with OpenCopy" to Windows Explorer right-click menu for files and folders
!macro customInstall
  WriteRegStr HKCU "Software\Classes\*\shell\OpenCopy" "" "Copy with OpenCopy"
  WriteRegStr HKCU "Software\Classes\*\shell\OpenCopy" "Icon" "$INSTDIR\OpenCopy.exe,0"
  WriteRegStr HKCU "Software\Classes\*\shell\OpenCopy\command" "" '"$INSTDIR\OpenCopy.exe" "%1"'

  WriteRegStr HKCU "Software\Classes\Directory\shell\OpenCopy" "" "Copy folder with OpenCopy"
  WriteRegStr HKCU "Software\Classes\Directory\shell\OpenCopy" "Icon" "$INSTDIR\OpenCopy.exe,0"
  WriteRegStr HKCU "Software\Classes\Directory\shell\OpenCopy\command" "" '"$INSTDIR\OpenCopy.exe" "%1"'
!macroend

!macro customUnInstall
  DeleteRegKey HKCU "Software\Classes\*\shell\OpenCopy"
  DeleteRegKey HKCU "Software\Classes\Directory\shell\OpenCopy"
!macroend
