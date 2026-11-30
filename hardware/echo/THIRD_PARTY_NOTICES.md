# Third-party notices

The following libraries are included only to reproduce the ESP32-S3 firmware. Their original source notices remain intact. This file does not grant a new license to the user's recordings or mushroom artwork.

| Component | Included version / provenance | License and retained notice |
| --- | --- | --- |
| Adafruit BusIO (`lib/adafruit/Adafruit_BusIO_*`, I2C, SPI and GenericDevice helpers) | Exact included release/commit not established; reused from the existing board project. | MIT; [`LICENSE-BUSIO.txt`](firmware/echo_terminal/lib/adafruit/LICENSE-BUSIO.txt). |
| Adafruit GFX (`Adafruit_GFX`, `Adafruit_SPITFT`, font helpers) | Exact included release/commit not established; reused from the existing board project. | BSD-2-Clause; full copyright, conditions and disclaimer retained at the beginning of `Adafruit_GFX.cpp` and relevant source files. |
| Adafruit ST77xx / ST7789 display driver | Exact included release/commit not established; reused from the existing board project. | Upstream declares MIT in its source headers and README. The complete upstream README declaration is preserved verbatim in [`LICENSE-ST77XX-NOTICE.txt`](firmware/echo_terminal/lib/adafruit/LICENSE-ST77XX-NOTICE.txt). The upstream repository does not provide a standalone LICENSE file; this notice is not presented as a separate full license text. |
| ArduinoJson | **6.21.5**, confirmed by `ARDUINOJSON_VERSION` in the bundled header. | MIT; [`lib/json/LICENSE.txt`](firmware/echo_terminal/lib/json/LICENSE.txt). |
| Espressif ES8311 codec driver | Exact upstream release/commit not established. Retains the existing board integration and source copyright notices. | Apache-2.0; [`src/third_party/es8311/LICENSE`](firmware/echo_terminal/src/third_party/es8311/LICENSE). |

## Notice sources

License notices were checked on 2026-11-30. This is the notice verification date, **not** a library release date. The pinned upstream revisions below identify the downloaded notice text only; they do not claim that the bundled library source matches those revisions.

- [LICENSE-BUSIO.txt](https://raw.githubusercontent.com/adafruit/Adafruit_BusIO/3b8364267c3ee6e16bad91bc2101aefbd5b5915f/LICENSE)
- [LICENSE.txt](https://raw.githubusercontent.com/bblanchon/ArduinoJson/v6.21.5/LICENSE.txt)
- [LICENSE-ST77XX-NOTICE.txt](https://raw.githubusercontent.com/adafruit/Adafruit-ST7735-Library/d568339f957380ceb05dda57f6712c2704a6394f/README.txt)
- Adafruit GFX upstream: https://github.com/adafruit/Adafruit-GFX-Library
- Espressif codec driver upstream: https://github.com/espressif/esp-bsp/tree/master/components/es8311

Arduino-ESP32 **2.0.17** is an external build dependency, not bundled here. Python dependencies are listed in the requirements files and are not vendored in this repository. Their own licenses continue to apply.

ST77xx notice 仅规范化行末空白，许可文字保持上游原文。
