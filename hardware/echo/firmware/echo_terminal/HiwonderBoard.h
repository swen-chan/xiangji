#pragma once

#include <Arduino.h>
#include <Wire.h>
#include <SPI.h>
#include "lib/adafruit/Adafruit_GFX.h"
#include "lib/adafruit/Adafruit_ST7789.h"

// Hiwonder official Arduino multimedia source: ST7789 + FT6206 + XL9555.
// V1.1 schematic specifies LTR-578ALS-01; older AP3216C tutorials are NOT used.
// Sources: https://www.hiwonder.com.cn/store/learn/197.html
// LTR register source: Lite-On LTR-578ALS-01 DS86-2016-0034, revision A.
// No SPI display readback is wired; begin() cannot verify visible pixels.
class HiwonderBoard {
 public:
  Adafruit_ST7789 tft;

  HiwonderBoard() : tft(2, 3, -1), touchBus_(1) {}

  bool begin() {
    // GPIO43/44 are also UART0 TX/RX. Build with USB CDC enabled; do not use Serial0.
    digitalWrite(43, HIGH);
    digitalWrite(44, HIGH);
    pinMode(43, OUTPUT);
    pinMode(44, OUTPUT);
    digitalLED(false, false);

    Wire.begin(38, 48, 100000);
    Wire.setTimeOut(20);
    touchBus_.begin(4, 5, 100000);
    touchBus_.setTimeOut(20);

    uint8_t output = 0, config = 0;
    // Only change XL9555 P16 (backlight); preserve all other expander outputs.
    backlightOk_ = readReg(Wire, 0x20, 3, output) &&
                   readReg(Wire, 0x20, 7, config) &&
                   writeReg(Wire, 0x20, 3, output | 0x40) &&
                   writeReg(Wire, 0x20, 7, config & ~0x40);

    uint8_t chip = 0, vendor = 0;
    touchOk_ = readReg(touchBus_, 0x38, 0xA3, chip) &&
               readReg(touchBus_, 0x38, 0xA8, vendor) && vendor == 0x11 &&
               (chip == 0x06 || chip == 0x36 || chip == 0x64);
    // Same threshold used in Hiwonder's FT6206 example. Work mode remains default.
    if (touchOk_) touchOk_ = writeReg(touchBus_, 0x38, 0x80, 40);
    Serial.printf("[board] XL9555 backlight=%s; FT62xx chip=0x%02x vendor=0x%02x touch=%s\n",
                  backlightOk_ ? "ACK" : "FAILED", chip, vendor,
                  touchOk_ ? "READY" : "UNAVAILABLE");

    SPI.begin(21, -1, 47);
    tft.init(240, 320);
    tft.setRotation(1);
    tft.setSPISpeed(20000000);
    tft.fillScreen(ST77XX_BLACK);
    beginProximity();
    return backlightOk_;
  }

  TwoWire& audioControlBus() { return touchBus_; }

  // Main-loop only: preserve P16 backlight and every unrelated expander bit.
  bool amplifier(bool enabled) {
    uint8_t output = 0, config = 0;
    if (!readReg(Wire, 0x20, 3, output) || !readReg(Wire, 0x20, 7, config)) return false;
    output = enabled ? (output | 0x80) : (output & ~0x80);
    const bool ok = writeReg(Wire, 0x20, 3, output) &&
                    writeReg(Wire, 0x20, 7, config & ~0x80);
    if (!ok) Serial.println("[audio] amplifier expander write FAILED");
    return ok;
  }

  void displayColorMode(bool inverted, bool bgr) {
    tft.invertDisplay(inverted);
    // Rotation 1 is MY | MV. Preserve orientation while changing color order.
    uint8_t value = 0xA0 | (bgr ? 0x08 : 0x00);
    tft.sendCommand(ST77XX_MADCTL, &value, 1);
  }

  void digitalLED(bool local, bool remote) {
    digitalWrite(43, local ? LOW : HIGH);
    digitalWrite(44, remote ? LOW : HIGH);
  }

  bool readTouchPressed() {
    int16_t x, y;
    return readTouchRawPoint(x, y);
  }

  // Native FT62xx coordinates, NOT rotated/mapped screen pixels. Read touch
  // count and first point together (registers 0x02..0x06). On a failed read,
  // preserve both the pressed state and XY; callers must check touchReadHealthy()
  // before treating a point as a fresh sample. Coordinates start at -1 until a
  // valid press, and remain at the last press after a confirmed release.
  bool readTouchRawPoint(int16_t &x, int16_t &y) {
    uint8_t data[5] = {};
    touchReadOk_ = touchOk_ &&
                   readBytes(touchBus_, 0x38, 0x02, data, sizeof(data)) && data[0] <= 2;
    if (touchReadOk_) {
      lastTouchPressed_ = data[0] > 0;
      if (lastTouchPressed_) {
        lastTouchRawX_ = (int16_t(data[1] & 0x0F) << 8) | data[2];
        lastTouchRawY_ = (int16_t(data[3] & 0x0F) << 8) | data[4];
      }
    }
    x = lastTouchRawX_;
    y = lastTouchRawY_;
    return lastTouchPressed_;
  }

  // Obtain measured raw counts for calibration; this is NOT a distance in cm.
  bool readProximityRaw(uint16_t &raw) {
    if (!proximityOk_) return false;
    uint8_t data[2] = {0, 0};
    if (!readBytes(Wire, 0x53, 0x08, data, sizeof(data)) || (data[1] & 0x08))
      return false;
    raw = (uint16_t(data[1] & 0x07) << 8) | data[0];
    lastRaw_ = raw;
    return true;
  }

  // Enable counting only after measured far/near samples have established thresholds.
  // nearOn must be greater than farOff. No guessed distance threshold is enabled.
  bool setProximityThresholds(uint16_t nearOn, uint16_t farOff) {
    if (nearOn <= farOff || nearOn > 1023) return false;
    nearOn_ = nearOn;
    farOff_ = farOff;
    thresholdsSet_ = true;
    near_ = false;
    return true;
  }

  bool readProximity(bool &near) {
    if (!proximityOk_ || !thresholdsSet_) return false;
    uint16_t raw = 0;
    if (!readProximityRaw(raw)) return false;
    if (!near_ && raw >= nearOn_) near_ = true;
    else if (near_ && raw <= farOff_) near_ = false;
    near = near_;
    return true;
  }

  bool backlightAvailable() const { return backlightOk_; }
  bool touchAvailable() const { return touchOk_; }
  bool touchReadHealthy() const { return touchReadOk_; }
  int16_t lastTouchRawX() const { return lastTouchRawX_; }
  int16_t lastTouchRawY() const { return lastTouchRawY_; }
  bool proximityAvailable() const { return proximityOk_; }
  bool proximityCalibrated() const { return thresholdsSet_; }
  uint16_t proximityNearThreshold() const { return nearOn_; }
  uint16_t proximityFarThreshold() const { return farOff_; }
  uint16_t lastProximityRaw() const { return lastRaw_; }

 private:
  TwoWire touchBus_;
  bool backlightOk_ = false, touchOk_ = false, touchReadOk_ = false;
  bool lastTouchPressed_ = false, proximityOk_ = false, thresholdsSet_ = false;
  int16_t lastTouchRawX_ = -1, lastTouchRawY_ = -1;
  bool near_ = false;
  uint16_t nearOn_ = 0, farOff_ = 0, lastRaw_ = 0;

  static bool writeReg(TwoWire &bus, uint8_t addr, uint8_t reg, uint8_t value) {
    bus.beginTransmission(addr);
    bus.write(reg);
    bus.write(value);
    return bus.endTransmission() == 0;
  }

  static bool readBytes(TwoWire &bus, uint8_t addr, uint8_t reg,
                        uint8_t *data, size_t count) {
    bus.beginTransmission(addr);
    bus.write(reg);
    if (bus.endTransmission(false) != 0) return false;
    size_t got = bus.requestFrom(addr, count, true);
    if (got != count) {
      while (bus.available()) bus.read();
      return false;
    }
    for (size_t i = 0; i < count; ++i) data[i] = bus.read();
    return true;
  }

  static bool readReg(TwoWire &bus, uint8_t addr, uint8_t reg, uint8_t &value) {
    return readBytes(bus, addr, reg, &value, 1);
  }

  void beginProximity() {
    uint8_t id = 0;
    if (!readReg(Wire, 0x53, 0x06, id) || id != 0xB1) {
      Serial.printf("[board] LTR578 NOT confirmed (id=0x%02x); proximity disabled\n", id);
      return;
    }
    // 60 kHz, 50 mA pulses; 8 pulses; 10-bit, 50 ms; PS enabled, ALS disabled.
    // All values follow the Lite-On register tables, not the AP3216C driver.
    proximityOk_ = writeReg(Wire, 0x53, 0x00, 0x00) &&
                   writeReg(Wire, 0x53, 0x01, 0x34) &&
                   writeReg(Wire, 0x53, 0x02, 0x08) &&
                   writeReg(Wire, 0x53, 0x03, 0x54) &&
                   writeReg(Wire, 0x53, 0x00, 0x01);
    Serial.printf("[board] LTR578 id=0x%02x init=%s; thresholds UNCALIBRATED\n",
                  id, proximityOk_ ? "ACK" : "FAILED");
  }
};
