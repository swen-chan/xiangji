param(
 [string]$SourcePath = (Join-Path (Split-Path -Parent $PSScriptRoot) 'assets/mushroom/forest-background.png'),
 [string]$HeaderPath = (Join-Path $PSScriptRoot 'echo_terminal/MushroomBackground.h')
)
$ErrorActionPreference = 'Stop'
# Original background generated with the built-in image_gen tool, 2026-11-29.
# Prompt: one original 4:3 hand-painted cel-animation background for a 320x240
# mushroom display. Rain-wet Yunnan pine/broadleaf woodland; continuous warm
# umber humus soil across the bottom 22%; sparse pine needles and fallen leaves;
# olive moss and small ferns at the edges; cropped tree trunks at left/right;
# distant soft dusty-green forest; low-detail quiet central 65% for the character;
# unobstructed soil at (50%,91%) for emergence. No character, mushrooms, text,
# signs, border, glow, platform, island or isolated oval. Full-bleed 4:3 plate.
Add-Type -AssemblyName System.Drawing
$refPath = Join-Path $PSHOME 'ref'
if (Test-Path -LiteralPath $refPath) {
 $refs = @((Get-ChildItem -LiteralPath $refPath -Filter '*.dll').FullName)
 $refs += [System.Drawing.Bitmap].Assembly.Location
 $refs += @((Get-ChildItem -LiteralPath $PSHOME -Filter 'System.Private.Windows*.dll').FullName)
} else { $refs = @('System.Drawing','System.Core') }
Add-Type -ReferencedAssemblies $refs -TypeDefinition @"
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
public static class ForestBackgroundPacker {
 static ushort Pack(Color c) {
  int r=c.R, g=c.G, b=c.B;
  return checked((ushort)(((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3)));
 }
 static ushort Expected(Color c) {
  return checked((ushort)((c.R / 8) * 2048 + (c.G / 4) * 32 + c.B / 8));
 }
 static void Verify(string text, Bitmap bitmap) {
  var data=Regex.Match(text,@"pixels\[\] PROGMEM = \{(.*?)\};",RegexOptions.Singleline);
  if(!data.Success) throw new InvalidDataException("Missing pixel array");
  var values=Regex.Matches(data.Groups[1].Value,@"0x([0-9A-F]{4})");
  if(values.Count!=320*240) throw new InvalidDataException("Incorrect array length");
  int high=0;
  for(int i=0;i<values.Count;i++) {
   ushort actual=Convert.ToUInt16(values[i].Groups[1].Value,16);
   if(actual!=Expected(bitmap.GetPixel(i%320,i/320))) throw new InvalidDataException("Pixel mismatch: "+i);
   if((actual & 0xFF00)!=0) high++;
  }
  if(high==0) throw new InvalidDataException("Truncated color channels");
 }
 public static string Run(string sourcePath,string targetPath) {
  using(var source=new Bitmap(sourcePath))
  using(var bitmap=new Bitmap(320,240,PixelFormat.Format32bppArgb)) {
   using(var graphics=Graphics.FromImage(bitmap)) {
    graphics.CompositingMode=CompositingMode.SourceCopy;
    graphics.InterpolationMode=InterpolationMode.HighQualityBicubic;
    graphics.PixelOffsetMode=PixelOffsetMode.HighQuality;
    using(var attributes=new ImageAttributes()) {
     attributes.SetWrapMode(WrapMode.TileFlipXY); // Clamp resampling at opaque source edges.
     graphics.DrawImage(source,new Rectangle(0,0,320,240),0,0,source.Width,source.Height,GraphicsUnit.Pixel,attributes);
    }
   }
   var builder=new StringBuilder(550000);
   builder.AppendLine("#pragma once\n#include <stdint.h>\n#include <pgmspace.h>\nnamespace MushroomBackground {\nstatic constexpr int width=320, height=240;");
   var center=bitmap.GetPixel(160,225);
   var dark=Color.FromArgb(center.R*3/4,center.G*3/4,center.B*3/4);
   builder.AppendLine("static constexpr uint16_t soil=0x"+Pack(center).ToString("X4")+", soilDark=0x"+Pack(dark).ToString("X4")+";");
   builder.AppendLine("static const uint16_t pixels[] PROGMEM = {");
   for(int y=0;y<240;y++) for(int x=0;x<320;x++) {
    var color=bitmap.GetPixel(x,y);
    if(color.A<250) throw new InvalidDataException("Background must be opaque");
    builder.Append("0x").Append(Pack(color).ToString("X4")).Append(',');
    if((x%32)==31) builder.AppendLine();
   }
   builder.AppendLine("};\n}");
   var candidate=builder.ToString();
   Verify(candidate,bitmap);
   File.WriteAllText(targetPath,candidate,new UTF8Encoding(false));
   Verify(File.ReadAllText(targetPath),bitmap);
   return "Verified 76800/76800 RGB565 pixels. Soil=0x"+Pack(center).ToString("X4")+", soilDark=0x"+Pack(dark).ToString("X4");
  }
 }
}
"@
$sourceHash=(Get-FileHash -LiteralPath $SourcePath -Algorithm SHA256).Hash
[ForestBackgroundPacker]::Run($SourcePath,$HeaderPath)
if((Get-FileHash -LiteralPath $SourcePath -Algorithm SHA256).Hash -ne $sourceHash) {throw 'Source changed during packing'}
Get-FileHash -LiteralPath $HeaderPath -Algorithm SHA256 | Select-Object Hash,Path
