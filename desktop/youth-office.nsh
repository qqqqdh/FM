!macro customInstall
  CreateShortCut "$SMPROGRAMS\TOUCHLINE 유스 운영실.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "--youth-office"
!macroend
!macro customUnInstall
  Delete "$SMPROGRAMS\TOUCHLINE 유스 운영실.lnk"
!macroend
