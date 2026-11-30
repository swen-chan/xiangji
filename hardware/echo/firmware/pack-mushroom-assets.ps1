param(
    [string]$SourceDirectory = (Join-Path (Split-Path -Parent $PSScriptRoot) 'assets\mushroom'),
    [string]$HeaderPath = (Join-Path $PSScriptRoot 'echo_terminal\MushroomAssets.h')
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$referenceDirectory = Join-Path $PSHOME 'ref'
if (Test-Path -LiteralPath $referenceDirectory) {
    $compilerReferences = @((Get-ChildItem -LiteralPath $referenceDirectory -Filter '*.dll').FullName)
    $compilerReferences += [System.Drawing.Bitmap].Assembly.Location
    $compilerReferences += @((Get-ChildItem -LiteralPath $PSHOME -Filter 'System.Private.Windows*.dll').FullName)
} else {
    $compilerReferences = @('System.Drawing', 'System.Core')
}

# Build the existing header from the original PNGs. No images or reports are saved.
# All channel arithmetic is C# int: PowerShell byte shifts can discard high bits.
# The candidate is fully validated before writing, then read back and checked again.
Add-Type -ReferencedAssemblies $compilerReferences -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

public sealed class MushroomPackReport {
    public string PreviousHeaderSha256;
    public string HeaderSha256;
    public long HeaderBytes;
    public int VerifiedValues;
    public string Resampling;
    public string[] Images;
    public string[] SourceSha256;
    public string[] ColorSamples;
}

public static class MushroomAssetPacker {
    private const int Size = 256;
    private const ushort Transparent = 0xF81F;
    private static readonly string[] Names = { "idle", "happy", "surprise", "blink" };

    private static string HashFile(string path) {
        using (var hash = SHA256.Create())
        using (var stream = File.OpenRead(path))
            return BitConverter.ToString(hash.ComputeHash(stream)).Replace("-", "").ToLowerInvariant();
    }

    private static Bitmap Resample(string path) {
        var result = new Bitmap(Size, Size, PixelFormat.Format32bppArgb);
        try {
            using (var source = new Bitmap(path))
            using (var graphics = Graphics.FromImage(result)) {
                graphics.CompositingMode = CompositingMode.SourceCopy;
                graphics.InterpolationMode = InterpolationMode.HighQualityBicubic;
                graphics.PixelOffsetMode = PixelOffsetMode.HighQuality;
                graphics.DrawImage(source, new Rectangle(0, 0, Size, Size),
                    0, 0, source.Width, source.Height, GraphicsUnit.Pixel);
            }
            return result;
        } catch { result.Dispose(); throw; }
    }

    private static ushort Pack(Color pixel) {
        if (pixel.A < 128) return Transparent;
        int red = pixel.R, green = pixel.G, blue = pixel.B;
        return checked((ushort)(((red >> 3) << 11) |
                                ((green >> 2) << 5) | (blue >> 3)));
    }

    // Independent arithmetic for verification; never uses byte shifts.
    private static ushort Expected(Color pixel) {
        if (pixel.A < 128) return Transparent;
        return checked((ushort)((pixel.R / 8) * 2048 +
                                (pixel.G / 4) * 32 + pixel.B / 8));
    }

    private static string ArrayPattern(string name) {
        return @"(?s)static const uint16_t " + Regex.Escape(name) +
               @"Pixels\[\] PROGMEM = \{.*?\};";
    }

    private static Match FindArray(string header, string name) {
        var matches = Regex.Matches(header, ArrayPattern(name));
        if (matches.Count != 1)
            throw new InvalidDataException("Expected exactly one array: " + name);
        string descriptor = "static const Image " + name + " = {" + name + "Pixels,256,256};";
        if (!header.Contains(descriptor))
            throw new InvalidDataException("Unexpected Image descriptor: " + name);
        return matches[0];
    }

    private static List<string> Validate(string header, string sourceDirectory) {
        var results = new List<string>();
        foreach (string name in Names) {
            Match array = FindArray(header, name);
            var literals = Regex.Matches(array.Value, @"0x([0-9A-Fa-f]{4})\b");
            if (literals.Count != Size * Size)
                throw new InvalidDataException("Wrong pixel count: " + name);
            int opaque = 0, highByteNonzero = 0;
            using (Bitmap image = Resample(Path.Combine(sourceDirectory, name + ".png"))) {
                for (int index = 0; index < literals.Count; ++index) {
                    ushort actual = ushort.Parse(literals[index].Groups[1].Value,
                        NumberStyles.HexNumber, CultureInfo.InvariantCulture);
                    Color source = image.GetPixel(index % Size, index / Size);
                    ushort expected = Expected(source);
                    if (actual != expected)
                        throw new InvalidDataException(String.Format(
                            "{0} ({1},{2}): header 0x{3:X4} != expected 0x{4:X4}",
                            name, index % Size, index / Size, actual, expected));
                    if (source.A >= 128) {
                        ++opaque;
                        if (expected == Transparent)
                            throw new InvalidDataException("Opaque pixel collides with transparency key: " + name);
                        if ((actual & 0xFF00) != 0) ++highByteNonzero;
                    }
                }
            }
            if (opaque == 0 || highByteNonzero == 0)
                throw new InvalidDataException("Rejected empty/high-byte-zero degenerate image: " + name);
            results.Add(String.Format("{0}: 65536/65536 match; opaque={1}; nonzero_high_byte={2}",
                name, opaque, highByteNonzero));
        }
        return results;
    }

    public static MushroomPackReport Run(string sourceDirectory, string headerPath) {
        sourceDirectory = Path.GetFullPath(sourceDirectory);
        headerPath = Path.GetFullPath(headerPath);
        if (!File.Exists(headerPath))
            throw new FileNotFoundException("Existing header required; its public API is preserved", headerPath);
        string header = File.ReadAllText(headerPath);
        string previousHash = HashFile(headerPath);
        var sourceHashes = new Dictionary<string, string>();
        foreach (string name in Names) {
            string imagePath = Path.Combine(sourceDirectory, name + ".png");
            sourceHashes[name] = HashFile(imagePath);
            Match original = FindArray(header, name);
            var array = new StringBuilder(470000);
            array.Append("static const uint16_t ").Append(name).Append("Pixels[] PROGMEM = {\r\n");
            using (Bitmap image = Resample(imagePath)) {
                for (int y = 0; y < Size; ++y) {
                    for (int x = 0; x < Size; ++x) {
                        array.Append("0x").Append(Pack(image.GetPixel(x, y)).ToString("X4")).Append(',');
                        if ((x & 31) == 31) array.Append("\r\n");
                    }
                }
            }
            array.Append("};");
            header = header.Substring(0, original.Index) + array.ToString() +
                     header.Substring(original.Index + original.Length);
        }

        Validate(header, sourceDirectory); // Fail before touching the existing header.
        foreach (string name in Names) {
            if (HashFile(Path.Combine(sourceDirectory, name + ".png")) != sourceHashes[name])
                throw new IOException("Source PNG changed during build: " + name);
        }
        File.WriteAllText(headerPath, header, new UTF8Encoding(false));
        var imageResults = Validate(File.ReadAllText(headerPath), sourceDirectory);
        var sourceResults = new List<string>();
        foreach (string name in Names) {
            string actual = HashFile(Path.Combine(sourceDirectory, name + ".png"));
            if (actual != sourceHashes[name]) throw new IOException("Source PNG changed: " + name);
            sourceResults.Add(name + ".png unchanged sha256=" + actual);
        }

        var samples = new List<string>();
        int[,] points = { { 128, 40 }, { 128, 70 }, { 128, 180 }, { 115, 160 } };
        string[] labels = { "cap", "cap underside", "body", "green scarf" };
        using (Bitmap image = Resample(Path.Combine(sourceDirectory, "idle.png"))) {
            for (int i = 0; i < labels.Length; ++i) {
                Color pixel = image.GetPixel(points[i, 0], points[i, 1]);
                ushort packed = Expected(pixel);
                samples.Add(String.Format("idle {0} ({1},{2}): RGBA=({3},{4},{5},{6}) -> RGB565=0x{7:X4}",
                    labels[i], points[i, 0], points[i, 1], pixel.R, pixel.G, pixel.B, pixel.A, packed));
            }
        }
        return new MushroomPackReport {
            PreviousHeaderSha256 = previousHash,
            HeaderSha256 = HashFile(headerPath),
            HeaderBytes = new FileInfo(headerPath).Length,
            VerifiedValues = Size * Size * Names.Length,
            Resampling = "System.Drawing 256x256 Format32bppArgb; SourceCopy; HighQualityBicubic; PixelOffsetMode.HighQuality; alpha<128 => 0xF81F",
            Images = imageResults.ToArray(),
            SourceSha256 = sourceResults.ToArray(),
            ColorSamples = samples.ToArray()
        };
    }
}
'@

[MushroomAssetPacker]::Run($SourceDirectory, $HeaderPath) | ConvertTo-Json -Depth 4
