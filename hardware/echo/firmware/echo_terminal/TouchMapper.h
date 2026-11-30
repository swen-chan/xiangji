#pragma once

#include <Arduino.h>
#include <Preferences.h>
#include <math.h>
#include <stddef.h>
#include <string.h>
#include "lib/adafruit/Adafruit_ST7789.h"

// Main-loop only. The caller pauses animation/audio/counting during active().
// Preferences must already be open read/write in namespace "xiangji-echo".
// This maps raw FT62xx points; it never writes the touch controller's firmware.
class TouchMapper {
 public:
  bool begin(Adafruit_ST7789& display, Preferences& preferences) {
    display_ = &display;
    preferences_ = &preferences;
    active_ = ready_ = false;
    if (!screenMatches()) {
      Serial.println("[touch-map] ERROR: expected 320x240 rotation 1");
      return false;
    }
    Blob saved = {};
    if (!preferences_->isKey(key())) {
      Serial.println("[touch-map] no saved calibration; three targets required");
      return false;
    }
    if (preferences_->getBytesLength(key()) != sizeof(saved) ||
        preferences_->getBytes(key(), &saved, sizeof(saved)) != sizeof(saved) ||
        !validBlob(saved)) {
      Serial.println("[touch-map] saved calibration invalid; mapping disabled");
      return false;
    }
    calibration_ = saved;
    ready_ = true;
    Serial.println("[touch-map] stored mapping loaded; touch accuracy not independently verified");
    return true;
  }

  void start() {
    ready_ = false;
    if (!preferences_ || !screenMatches()) {
      active_ = false;
      Serial.println("[touch-map] ERROR: begin/display required before calibration");
      return;
    }
    active_ = true;
    point_ = 0;
    waitForRelease_ = true;
    clearStroke();
    memset(rawPoints_, 0, sizeof(rawPoints_));
    memset(spread_, 0, sizeof(spread_));
    drawTarget(false);
    Serial.println("[touch-map] start: top-left, top-right, bottom-left; "
                   "hold each target for 2 healthy samples, then release");
  }

  bool active() const { return active_; }
  bool ready() const { return ready_; }

  void sample(bool pressed, int16_t rawX, int16_t rawY, bool healthy) {
    if (!active_) return;
    if (!healthy) {
      // Never fake a release, nor join two taps across a missing release sample.
      if (samples_) invalidStroke_ = true;
      return;
    }
    if (waitForRelease_) {
      if (!pressed) waitForRelease_ = false;
      return;
    }
    if (pressed) {
      if (rawX < 0 || rawX > 4095 || rawY < 0 || rawY > 4095) {
        invalidStroke_ = true;
        return;
      }
      if (!samples_) { minX_ = maxX_ = rawX; minY_ = maxY_ = rawY; }
      minX_ = min(minX_, rawX); maxX_ = max(maxX_, rawX);
      minY_ = min(minY_, rawY); maxY_ = max(maxY_, rawY);
      // Bound sums and RAM; a long hold is still a single point. Bounds above
      // keep checking movement even after the averaging window is full.
      if (samples_ < 32) { sumX_ += rawX; sumY_ += rawY; ++samples_; }
      if (samples_ == 1 || samples_ == 2)
        display_->fillCircle(targetX(point_), targetY(point_), 4,
                             samples_ == 2 ? kGood : kWarm);
      return;
    }
    if (!samples_ && !invalidStroke_) return;
    if (invalidStroke_ || samples_ < 2) {
      Serial.printf("[touch-map] target %u rejected: %s; hold and release again\n",
                    unsigned(point_ + 1), invalidStroke_ ? "invalid or interrupted samples" : "tap too short");
      clearStroke();
      drawTarget(true);
      return;
    }
    rawPoints_[point_][0] = float(sumX_) / samples_;
    rawPoints_[point_][1] = float(sumY_) / samples_;
    spread_[point_][0] = maxX_ - minX_;
    spread_[point_][1] = maxY_ - minY_;
    Serial.printf("[touch-map] target %u (%d,%d), raw mean=(%.2f,%.2f), samples=%u\n",
                  unsigned(point_ + 1), targetX(point_), targetY(point_),
                  rawPoints_[point_][0], rawPoints_[point_][1], unsigned(samples_));
    clearStroke();
    if (++point_ < 3) drawTarget(false);
    else finish();
  }

  bool map(int16_t rawX, int16_t rawY, int16_t& screenX, int16_t& screenY) const {
    if (!ready_ || active_ || !screenMatches() ||
        rawX < 0 || rawX > 4095 || rawY < 0 || rawY > 4095) return false;
    const float* m = calibration_.m;
    const float x = m[0] * rawX + m[1] * rawY + m[2];
    const float y = m[3] * rawX + m[4] * rawY + m[5];
    // A small edge tolerance handles fingertip placement error; do not turn an
    // arbitrary out-of-panel reading into a valid button by unconditional clamp.
    if (!isfinite(x) || !isfinite(y) || x < -16 || x > 335 || y < -16 || y > 255)
      return false;
    screenX = int16_t(constrain(lroundf(x), 0L, 319L));
    screenY = int16_t(constrain(lroundf(y), 0L, 239L));
    return true;
  }

 private:
  struct Blob {
    uint32_t magic;
    uint16_t version, width, height, rotation;
    float m[6];
    float raw[3][2];
    uint32_t checksum;
  };
  static_assert(sizeof(Blob) == 64, "Touch calibration blob layout changed");
  static constexpr uint32_t kMagic = 0x584A544D;  // XJTM
  static constexpr uint16_t kBackground = 0x19E6, kWarm = 0xF5D0, kGood = 0xA73A;
  Adafruit_ST7789* display_ = nullptr;
  Preferences* preferences_ = nullptr;
  Blob calibration_ = {};
  float rawPoints_[3][2] = {}, spread_[3][2] = {};
  uint32_t sumX_ = 0, sumY_ = 0;
  int16_t minX_ = 0, maxX_ = 0, minY_ = 0, maxY_ = 0;
  uint8_t point_ = 0, samples_ = 0;
  bool active_ = false, ready_ = false, waitForRelease_ = false, invalidStroke_ = false;

  static const char* key() { return "touch_map_v1"; }
  static int16_t targetX(uint8_t point) { return point == 1 ? 300 : 20; }
  static int16_t targetY(uint8_t point) { return point == 2 ? 220 : 20; }
  bool screenMatches() const {
    return display_ && display_->width() == 320 && display_->height() == 240 &&
           display_->getRotation() == 1;
  }
  void clearStroke() { sumX_ = sumY_ = 0; samples_ = 0; invalidStroke_ = false; }
  void drawTarget(bool retry) {
    display_->fillScreen(kBackground);
    const int16_t x = targetX(point_), y = targetY(point_);
    const uint16_t color = retry ? kWarm : 0xFFFF;
    display_->drawCircle(x, y, 12, color);
    display_->drawFastHLine(x - 7, y, 15, color);
    display_->drawFastVLine(x, y - 7, 15, color);
    for (uint8_t i = 0; i < 3; ++i)
      display_->fillCircle(270 + i * 14, 230, 3, i < point_ ? kGood : 0x5B0C);
  }
  static uint32_t hash(const Blob& blob) {
    const uint8_t* p = reinterpret_cast<const uint8_t*>(&blob);
    uint32_t value = 2166136261UL;
    for (size_t i = 0; i < offsetof(Blob, checksum); ++i) {
      value ^= p[i]; value *= 16777619UL;
    }
    return value;
  }

  static bool fit(const float raw[3][2], float m[6]) {
    for (uint8_t i = 0; i < 3; ++i)
      for (uint8_t j = 0; j < 2; ++j)
        if (!isfinite(raw[i][j]) || raw[i][j] < 0 || raw[i][j] > 4095) return false;
    const float ux = raw[1][0] - raw[0][0], uy = raw[1][1] - raw[0][1];
    const float vx = raw[2][0] - raw[0][0], vy = raw[2][1] - raw[0][1];
    const float lengthU = hypotf(ux, uy), lengthV = hypotf(vx, vy);
    const float det = ux * vy - uy * vx;
    if (lengthU < 60 || lengthV < 60 || fabsf(det) < 2000) return false;
    // A rectangular FT62xx panel may swap or reverse axes, but should not need
    // a severe shear. Reject nearly collinear points or two targets on one axis.
    if (fabsf(ux * vx + uy * vy) > 0.35f * lengthU * lengthV ||
        ((fabsf(ux) > fabsf(uy)) == (fabsf(vx) > fabsf(vy)))) return false;
    m[0] = 280.0f * vy / det; m[1] = -280.0f * vx / det;
    m[2] = 20.0f - m[0] * raw[0][0] - m[1] * raw[0][1];
    m[3] = -200.0f * uy / det; m[4] = 200.0f * ux / det;
    m[5] = 20.0f - m[3] * raw[0][0] - m[4] * raw[0][1];
    const float sx = hypotf(m[0], m[1]), sy = hypotf(m[3], m[4]);
    if (sx < 0.04f || sx > 4.0f || sy < 0.04f || sy > 4.0f ||
        sx / sy < 0.4f || sx / sy > 2.5f) return false;
    for (uint8_t i = 0; i < 6; ++i) if (!isfinite(m[i])) return false;
    return true;
  }

  static bool validBlob(const Blob& blob) {
    if (blob.magic != kMagic || blob.version != 1 || blob.width != 320 ||
        blob.height != 240 || blob.rotation != 1 || blob.checksum != hash(blob)) return false;
    float expected[6];
    if (!fit(blob.raw, expected)) return false;
    for (uint8_t i = 0; i < 6; ++i)
      if (!isfinite(blob.m[i]) || fabsf(blob.m[i] - expected[i]) >
          0.002f * fmaxf(1.0f, fabsf(expected[i]))) return false;
    return true;
  }

  void finish() {
    Blob candidate = {};
    candidate.magic = kMagic;
    candidate.version = 1; candidate.width = 320; candidate.height = 240; candidate.rotation = 1;
    memcpy(candidate.raw, rawPoints_, sizeof(candidate.raw));
    bool valid = fit(candidate.raw, candidate.m);
    if (valid) {
      // Convert raw movement into screen pixels only after scale is known.
      // This works for both pixel-sized raw coordinates and 12-bit ranges.
      for (uint8_t i = 0; i < 3; ++i) {
        const float dx = fabsf(candidate.m[0]) * spread_[i][0] + fabsf(candidate.m[1]) * spread_[i][1];
        const float dy = fabsf(candidate.m[3]) * spread_[i][0] + fabsf(candidate.m[4]) * spread_[i][1];
        if (dx > 20 || dy > 20) valid = false;
      }
    }
    if (!valid) {
      Serial.println("[touch-map] rejected geometry/movement: targets too close, skewed, "
                     "wrong scale or finger moved; retry all three");
      point_ = 0;
      drawTarget(true);
      return;
    }
    candidate.checksum = hash(candidate);
    Blob readback = {};
    const bool saved = preferences_->putBytes(key(), &candidate, sizeof(candidate)) == sizeof(candidate) &&
                       preferences_->getBytesLength(key()) == sizeof(readback) &&
                       preferences_->getBytes(key(), &readback, sizeof(readback)) == sizeof(readback) &&
                       memcmp(&candidate, &readback, sizeof(candidate)) == 0 && validBlob(readback);
    active_ = false;
    if (!saved) {
      ready_ = false;
      Serial.println("[touch-map] ERROR: storage/readback verification failed; mapping disabled");
      return;
    }
    calibration_ = readback;
    ready_ = true;
    Serial.println("[touch-map] calibration saved and readback verified; mapping ready; "
                   "actual touch accuracy still requires a target/head hit test");
  }
};
