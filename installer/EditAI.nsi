Unicode true
Name "EditAI para Premiere Pro"
RequestExecutionLevel admin
InstallDir "$PROGRAMFILES32\EditAI"
OutFile "${OUTPUT}"
SetCompressor /SOLID lzma

!define UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\com.editai.premiere.cep"
!define CEP_DIR "$COMMONFILES32\Adobe\CEP\extensions\com.editai.premiere"
!include "MUI2.nsh"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "PortugueseBR"

Section "EditAI"
  SetRegView 32
  SetOutPath "${CEP_DIR}"
  File "${PAYLOAD}/mimetype"
  SetOutPath "${CEP_DIR}\client"
  File "${PAYLOAD}/client/index.html"
  File "${PAYLOAD}/client/panel.js"
  SetOutPath "${CEP_DIR}\host"
  File "${PAYLOAD}/host/main.jsx"
  SetOutPath "${CEP_DIR}\connect"
  File "${PAYLOAD}/connect/EditAI-Claude.mcpb"
  SetOutPath "${CEP_DIR}\CSXS"
  File "${PAYLOAD}/CSXS/manifest.xml"
  SetOutPath "${CEP_DIR}\META-INF"
  File "${PAYLOAD}/META-INF/signatures.xml"
  Delete "${CEP_DIR}\host.jsx"
  Delete "${CEP_DIR}\index.html"
  Delete "${CEP_DIR}\panel.js"
  Delete "${CEP_DIR}\EditAI-Claude.mcpb"
  Delete "${CEP_DIR}\presets\audio-export.epr"
  RMDir "${CEP_DIR}\presets"

  SetOutPath "$INSTDIR"
  Delete /REBOOTOK "$INSTDIR\mcp\node.exe"
  Delete /REBOOTOK "$INSTDIR\mcp\LICENSE"
  Delete /REBOOTOK "$INSTDIR\mcp\server.cjs"
  Delete /REBOOTOK "$INSTDIR\mcp\bridge.cjs"
  Delete /REBOOTOK "$INSTDIR\mcp\diagnostics.cjs"
  RMDir /REBOOTOK "$INSTDIR\mcp"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKLM "${UNINSTALL_KEY}" "DisplayName" "EditAI para Premiere Pro"
  WriteRegStr HKLM "${UNINSTALL_KEY}" "DisplayVersion" "0.2.20"
  WriteRegStr HKLM "${UNINSTALL_KEY}" "UninstallString" '$\"$INSTDIR\Uninstall.exe$\"'
  WriteRegDWORD HKLM "${UNINSTALL_KEY}" "NoModify" 1
  WriteRegDWORD HKLM "${UNINSTALL_KEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  SetRegView 32
  Delete "${CEP_DIR}\host.jsx"
  Delete "${CEP_DIR}\index.html"
  Delete "${CEP_DIR}\mimetype"
  Delete "${CEP_DIR}\panel.js"
  Delete "${CEP_DIR}\EditAI-Claude.mcpb"
  Delete "${CEP_DIR}\CSXS\manifest.xml"
  Delete "${CEP_DIR}\META-INF\signatures.xml"
  Delete "${CEP_DIR}\client\index.html"
  Delete "${CEP_DIR}\client\panel.js"
  Delete "${CEP_DIR}\host\main.jsx"
  Delete "${CEP_DIR}\connect\EditAI-Claude.mcpb"
  Delete "${CEP_DIR}\presets\audio-export.epr"
  RMDir "${CEP_DIR}\CSXS"
  RMDir "${CEP_DIR}\META-INF"
  RMDir "${CEP_DIR}\client"
  RMDir "${CEP_DIR}\host"
  RMDir "${CEP_DIR}\connect"
  RMDir "${CEP_DIR}\presets"
  RMDir "${CEP_DIR}"
  DeleteRegKey HKLM "${UNINSTALL_KEY}"
  Delete "$INSTDIR\mcp\node.exe"
  Delete "$INSTDIR\mcp\LICENSE"
  Delete "$INSTDIR\mcp\server.cjs"
  Delete "$INSTDIR\mcp\bridge.cjs"
  Delete "$INSTDIR\mcp\diagnostics.cjs"
  RMDir "$INSTDIR\mcp"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
