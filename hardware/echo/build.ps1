param(
  [switch]$Upload,
  [string]$Port = 'COM21',
  [string]$ArduinoCli = 'arduino-cli',
  [string]$ArduinoData = '',
  [string]$BuildPath = (Join-Path $PSScriptRoot 'build')
)
$ErrorActionPreference = 'Stop'
if ($ArduinoData) { $env:ARDUINO_DIRECTORIES_DATA = $ArduinoData }
$env:ARDUINO_DIRECTORIES_DOWNLOADS = Join-Path $PSScriptRoot 'downloads'
$env:ARDUINO_DIRECTORIES_USER = Join-Path $PSScriptRoot 'arduino-user'
$taskBoard = 'esp32:esp32:esp32s3:USBMode=hwcdc,CDCOnBoot=cdc,FlashSize=16M,PartitionScheme=app3M_fat9M_16MB,PSRAM=opi'
$taskSketch = Join-Path $PSScriptRoot 'firmware/echo_terminal'
& $ArduinoCli compile --fqbn $taskBoard --build-path $BuildPath --build-property "compiler.cpp.extra_flags=-I$taskSketch" $taskSketch
if ($LASTEXITCODE -ne 0) { throw 'Firmware compilation failed; board was not modified.' }
if ($Upload) {
  & $ArduinoCli upload --fqbn $taskBoard --port $Port --input-dir $BuildPath $taskSketch
  if ($LASTEXITCODE -ne 0) { throw 'Firmware upload failed.' }
}
