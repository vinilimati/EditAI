#ifndef Payload
  #define Payload "..\dist\cep-signed"
#endif

[Setup]
AppId=com.editai.premiere.cep
AppName=EditAI para Premiere Pro
AppVersion=0.2.16
DefaultDirName={commoncf32}\Adobe\CEP\extensions\com.editai.premiere
DisableDirPage=yes
PrivilegesRequired=admin
OutputDir=..\dist
OutputBaseFilename=EditAI-Setup
UninstallDisplayName=EditAI para Premiere Pro
Compression=lzma2
SolidCompression=yes

[Files]
Source: "{#Payload}\META-INF\signatures.xml"; DestDir: "{app}\META-INF"
Source: "{#Payload}\*"; Excludes: "META-INF\signatures.xml"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs

[InstallDelete]
Type: files; Name: "{app}\host.jsx"
Type: files; Name: "{app}\index.html"
Type: files; Name: "{app}\panel.js"
Type: files; Name: "{app}\EditAI-Claude.mcpb"
Type: files; Name: "{app}\presets\audio-export.epr"
