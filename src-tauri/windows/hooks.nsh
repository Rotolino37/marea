!macro NSIS_HOOK_PREINSTALL
  ReadRegStr $R0 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Marea" "UninstallString"
  StrCmp $R0 "" marea_user_done
  DetailPrint "Rimozione della precedente installazione per utente"
  ExecWait '$R0 /S'
  marea_user_done:
!macroend
