#pragma once

#include <Arduino.h>
#include <math.h>
#include <stdlib.h>
#include <string.h>
#include "lib/adafruit/Adafruit_ST7789.h"
#include "MushroomAssets.h"
#include "MushroomBackground.h"

// Text-free, single-framebuffer renderer. Call from the same task as the display.
// One 320x240 RGB565 transfer is 153600 bytes (~61.4 ms payload at 20 MHz).
// No SPI frequency changes, filesystem access, audio or input sampling here.
class MushroomUI {
 public:
  static constexpr uint32_t kLikeDurationMs = 2400;
  static constexpr uint32_t kTouchSquashMs = 140;
  static constexpr uint32_t kTouchSinkMs = 800;
  static constexpr uint32_t kTouchReleaseMs = 1080;
  MushroomUI() = default;
  ~MushroomUI() { if (pixels_) free(pixels_); }
  MushroomUI(const MushroomUI &) = delete;
  MushroomUI &operator=(const MushroomUI &) = delete;

  bool begin(Adafruit_ST7789 &display) {
    display_ = &display;
    if (!pixels_) pixels_ = static_cast<uint16_t *>(ps_malloc(kBytes));
    if (!pixels_) pixels_ = static_cast<uint16_t *>(malloc(kBytes));
    if (!pixels_) { display_ = nullptr; return false; }
    const uint32_t now = millis();
    randomState_ ^= now;
    enterIdle(now);
    hasFrame_ = false;
    shownSprite_ = nullptr;
    pendingRemote_ = false;
    return true;
  }

  bool ready() const { return display_ && pixels_; }
  bool idle() const { return ready() && mode_ == Mode::idle; }
  // Let the caller start screen, LED and audio together instead of queuing
  // the screen behind an already-running acknowledgement or startup entrance.
  bool canStartRemote() const {
    return ready() && !pendingRemote_ && mode_ != Mode::highFive &&
           mode_ != Mode::emerge && mode_ != Mode::remote;
  }
  bool remoteActive() const { return mode_ == Mode::remote; }
  bool highFiveActive() const { return mode_ == Mode::highFive; }

  // Toy interaction only: the caller owns touch edges and must not count or
  // upload these presses as field interactions. Coordinates are display pixels.
  bool characterHit(int16_t x, int16_t y, uint32_t now) const {
    (void)now; // Hit the last displayed frame, not a not-yet-rendered future pose.
    if (!ready() || !hasFrame_ || pendingRemote_ ||
        !shownSprite_ || !shownSprite_->pixels ||
        unsigned(x) >= kWidth || unsigned(y) >= kHeight ||
        mode_ == Mode::highFive || mode_ == Mode::remote) return false;
    const Pose &p = shownPose_;
    // Tolerance can extend the visible contour, never into the foreground soil.
    if (!shownPointVisible(x, y)) return false;
    const float scale = p.scale < 0.1f ? 0.1f :
                        (p.scale > kCloseScale ? kCloseScale : p.scale);
    const float scaleY = scale * p.stretch;
    const float left = 160 - 128 * scale;
    const float top = 118 + p.lift - 125 * scaleY;
    const MushroomAssets::Image &sprite = *shownSprite_;
    for (int dy = -3; dy <= 3; ++dy) {
      for (int dx = -3; dx <= 3; ++dx) {
        if (dx * dx + dy * dy > 9) continue;
        const int px = x + dx, py = y + dy;
        if (!shownPointVisible(px, py)) continue;
        const float rowLean = p.lean * (220.0f - py) / 110;
        const int sx = int(floorf((px + 0.5f - left - rowLean) / scale));
        const int sy = int(floorf((py + 0.5f - top) / scaleY));
        if (unsigned(sx) >= sprite.width || unsigned(sy) >= sprite.height) continue;
        if (sprite.pixels[size_t(sy) * sprite.width + sx] != kTransparent) return true;
      }
    }
    return false;
  }

  // Compatibility with existing main code; all visible body parts now respond.
  bool headHit(int16_t x, int16_t y, uint32_t now) const {
    return characterHit(x, y, now);
  }

  bool pressHead(uint32_t now) {
    if (!ready() || !hasFrame_ || pendingRemote_ ||
        (mode_ == Mode::headPress && !touchReleaseQueued_) || mode_ == Mode::highFive ||
        mode_ == Mode::remote) return false;
    startPose_ = poseAt(now);
    startedBehindSoil_ = soilMaskAt(now, startPose_);
    touchReleaseQueued_ = false;
    touchSquashShown_ = false;
    mode_ = Mode::headPress;
    startedAt_ = now;
    return true;
  }

  bool releaseHead(uint32_t now) {
    if (!ready() || mode_ != Mode::headPress || touchReleaseQueued_) return false;
    // A tap shorter than a refresh must still visibly squash once. Wait for
    // one rendered squash frame before rebounding; never wait/block this call.
    if (uint32_t(now - startedAt_) < kTouchSquashMs || !touchSquashShown_)
      touchReleaseQueued_ = true;
    else startTouchRelease(now);
    return true;
  }

  // Optional voice accompaniment: expressive posture only, no fake lip sync.
  // The audio scheduler owns whether/when sound plays. Any real event preempts.
  void hawk(uint32_t now) {
    if (!idle()) return;
    startPose_ = poseAt(now);
    startedBehindSoil_ = false;
    mode_ = Mode::hawk;
    startedAt_ = now;
  }

  void emerge(uint32_t now) {
    if (!ready()) return;
    // Repeated entrance requests must not hide an already visible character.
    if (hasFrame_) return;
    mode_ = Mode::emerge;
    startedAt_ = now;
  }

  void highFive(uint32_t now) {
    if (!ready()) return;
    startPose_ = poseAt(now);
    startedBehindSoil_ = soilMaskAt(now, startPose_);
    if (mode_ == Mode::remote) pendingRemote_ = true;
    mode_ = Mode::highFive;
    startedAt_ = now;
    // Do not bypass the frame limit; feedback appears on the next due frame.
  }

  void remote(uint32_t now) {
    if (!ready()) return;
    if (mode_ == Mode::highFive || mode_ == Mode::emerge ||
        mode_ == Mode::remote) {
      // Preserve one pending remote animation instead of repeatedly restarting
      // an active acknowledgement. Event counting remains outside this renderer.
      pendingRemote_ = true;
      return;
    }
    startRemote(now);
  }

  // true only when an actual frame was submitted to the display.
  bool tick(uint32_t now) {
    if (!ready()) return false;
    if (hasFrame_ && uint32_t(now - lastFrameAt_) < kFrameMs) return false;
    finishIfDue(now);
    serviceIdle(now);
    const Pose p = poseAt(now);
    // ESP32 flash is memory-mapped. Reuse the single existing frame buffer;
    // the forest and its continuous soil floor never scale with the character.
    memcpy(pixels_, MushroomBackground::pixels, kBytes);
    const uint32_t age = uint32_t(now - startedAt_);
    footShadow(p);
    const MushroomAssets::Image &sprite = spriteAt(now);
    // Keep the soil mask during an interrupted entrance until the body clears
    // it; a high five must not suddenly reveal the buried half of the sprite.
    const bool behindSoil = soilMaskAt(now, p);
    drawSprite(sprite, p, behindSoil);
    if (behindSoil) soilLip();
    if (mode_ == Mode::highFive) affection(age, p);
    if (mode_ == Mode::remote) rice(age, p);
    display_->drawRGBBitmap(0, 0, pixels_, kWidth, kHeight);
    shownPose_ = p;
    shownSprite_ = &sprite;
    shownBehindSoil_ = behindSoil;
    if (mode_ == Mode::headPress && age >= kTouchSquashMs)
      touchSquashShown_ = true;
    lastFrameAt_ = now;
    hasFrame_ = true;
    return true;
  }

 private:
  static constexpr int kWidth = 320, kHeight = 240;
  static constexpr size_t kPixels = size_t(kWidth) * kHeight;
  static constexpr size_t kBytes = kPixels * sizeof(uint16_t);
  static_assert(MushroomBackground::width == kWidth &&
                MushroomBackground::height == kHeight,
                "Mushroom background must be 320x240");
  static_assert(sizeof(MushroomBackground::pixels) == kBytes,
                "Mushroom background must contain one full RGB565 frame");
  // A scheduling ceiling, not a promised frame rate: SPI transfer remains the
  // bottleneck at 20 MHz. Use elapsed time so slower frames do not slow scenes.
  static constexpr uint32_t kFrameMs = 50;
  static constexpr uint32_t kBurrowMs = 3600;
  static constexpr float kIdleScale = 216.0f / 256.0f;
  static constexpr float kCloseScale = 1.64f;
  static constexpr uint16_t kRice = 0xFF0E;
  static constexpr uint16_t kHeart = 0xF26B; // Warm red, distinct from golden rice.
  static constexpr uint16_t kTransparent = 0xF81F;
  enum class Mode { idle, emerge, idleBurrow, hawk, headPress, headRelease,
                    highFive, remote };
  // lean is a tiny row shear about the feet, not a claimed head-turn asset.
  struct Pose { float scale, lift, lean, stretch; };
  Adafruit_ST7789 *display_ = nullptr;
  uint16_t *pixels_ = nullptr;
  Mode mode_ = Mode::idle;
  uint32_t startedAt_ = 0, idleAt_ = 0, lastFrameAt_ = 0;
  Pose startPose_ = {kIdleScale, 0, 0, 1};
  Pose shownPose_ = {kIdleScale, 0, 0, 1};
  const MushroomAssets::Image *shownSprite_ = nullptr;
  uint32_t randomState_ = 0x6D2B79F5;
  uint32_t blinkAt_ = 0, blinkDelay_ = 0, blinkStartedAt_ = 0;
  uint32_t gestureAt_ = 0, gestureDelay_ = 0, gestureStartedAt_ = 0;
  uint32_t burrowDelay_ = 25000;
  uint8_t gesture_ = 0;
  float leanDirection_ = 1;
  bool blinking_ = false, doubleBlink_ = false, startedBehindSoil_ = false;
  bool hasFrame_ = false, pendingRemote_ = false;
  bool shownBehindSoil_ = false, touchReleaseQueued_ = false, touchSquashShown_ = false;

  static float unit(float x) { return x < 0 ? 0 : (x > 1 ? 1 : x); }
  static float smooth(float x) { x = unit(x); return x * x * (3 - 2 * x); }
  static float mix(float a, float b, float t) { return a + (b - a) * t; }
  static Pose blend(const Pose &a, const Pose &b, float t) {
    return {mix(a.scale, b.scale, t), mix(a.lift, b.lift, t),
            mix(a.lean, b.lean, t), mix(a.stretch, b.stretch, t)};
  }
  static Pose restPose() { return {kIdleScale, 0, 0, 1}; }

  bool shownPointVisible(int x, int y) const {
    if (unsigned(x) >= kWidth || unsigned(y) >= kHeight) return false;
    if (!shownBehindSoil_) return true;
    if (y >= 221) return false;
    const int dx = abs(x - 160);
    return dx > 56 || y < 219 + ((dx / 11) % 2);
  }

  static Pose touchSquash(const Pose &base) {
    const float stretch = base.stretch * 0.77f;
    const float wide = base.scale * 1.055f;
    const float lift = base.lift + 12;
    return {wide > kIdleScale * 1.14f ? kIdleScale * 1.14f : wide,
            lift > 205 ? 205 : lift, base.lean * 0.3f,
            stretch < 0.65f ? 0.65f : stretch};
  }

  void startTouchRelease(uint32_t now) {
    startPose_ = poseAt(now);
    startedBehindSoil_ = soilMaskAt(now, startPose_);
    mode_ = Mode::headRelease;
    startedAt_ = now;
    touchReleaseQueued_ = false;
  }

  bool soilMaskAt(uint32_t now, const Pose &p) const {
    if (p.lift <= 1) return false;
    if (mode_ == Mode::emerge || mode_ == Mode::idleBurrow ||
        mode_ == Mode::headPress || mode_ == Mode::headRelease) return true;
    const uint32_t age = uint32_t(now - startedAt_);
    return startedBehindSoil_ &&
           ((mode_ == Mode::highFive && age < 680) ||
            (mode_ == Mode::remote && age < 600));
  }

  uint32_t interval(uint32_t low, uint32_t high) {
    // Local state avoids perturbing any randomness used elsewhere in firmware.
    randomState_ ^= randomState_ << 13;
    randomState_ ^= randomState_ >> 17;
    randomState_ ^= randomState_ << 5;
    if (!randomState_) randomState_ = 0x6D2B79F5;
    return low + randomState_ % (high - low + 1);
  }

  void enterIdle(uint32_t now) {
    mode_ = Mode::idle;
    idleAt_ = blinkAt_ = gestureAt_ = now;
    blinking_ = false;
    touchReleaseQueued_ = false;
    touchSquashShown_ = false;
    startedBehindSoil_ = false;
    gesture_ = 0;
    blinkDelay_ = interval(2600, 5200);
    gestureDelay_ = interval(5500, 9000);
    burrowDelay_ = interval(20000, 30000);
  }

  bool eyesClosed(uint32_t now) const {
    if (!blinking_) return false;
    const uint32_t age = uint32_t(now - blinkStartedAt_);
    // Long enough to be visible at the real display refresh rate. A minority
    // of blinks repeat once, with a visible open-eye gap in between.
    return age < 200 || (doubleBlink_ && age >= 400 && age < 600);
  }

  const MushroomAssets::Image &spriteAt(uint32_t now) const {
    const uint32_t age = uint32_t(now - startedAt_);
    if (mode_ == Mode::highFive && age >= 220) return MushroomAssets::happy;
    if (mode_ == Mode::remote)
      return age < 700 ? MushroomAssets::surprise : MushroomAssets::happy;
    if ((mode_ == Mode::idle && eyesClosed(now)) ||
        (mode_ == Mode::idleBurrow && age < 1000))
      return MushroomAssets::blink;
    if (mode_ == Mode::headPress)
      return age < kTouchSquashMs ? MushroomAssets::surprise : MushroomAssets::blink;
    if (mode_ == Mode::headRelease)
      return age < 250 ? MushroomAssets::surprise : MushroomAssets::happy;
    if (mode_ == Mode::hawk &&
        ((age >= 1500 && age < 1700) || (age >= 3900 && age < 4100)))
      return MushroomAssets::blink;
    return MushroomAssets::idle;
  }

  void serviceIdle(uint32_t now) {
    if (mode_ != Mode::idle) return;
    if (uint32_t(now - idleAt_) >= burrowDelay_) {
      startPose_ = poseAt(now);
      mode_ = Mode::idleBurrow;
      startedAt_ = now;
      return;
    }
    if (blinking_ && uint32_t(now - blinkStartedAt_) >=
                         (doubleBlink_ ? 600U : 200U)) {
      blinking_ = false;
      blinkAt_ = now;
      blinkDelay_ = interval(2600, 5200);
    }
    if (!blinking_ && uint32_t(now - blinkAt_) >= blinkDelay_) {
      blinking_ = true;
      doubleBlink_ = interval(0, 3) == 0;
      blinkStartedAt_ = now;
    }
    if (gesture_ && uint32_t(now - gestureStartedAt_) >= 2200) {
      gesture_ = 0;
      gestureAt_ = now;
      gestureDelay_ = interval(5500, 9000);
    }
    if (!gesture_ && uint32_t(now - gestureAt_) >= gestureDelay_) {
      gesture_ = uint8_t(interval(1, 2));
      leanDirection_ = interval(0, 1) ? 1.0f : -1.0f;
      gestureStartedAt_ = now;
    }
  }

  Pose poseAt(uint32_t now) const {
    const uint32_t age = uint32_t(now - startedAt_);
    if (mode_ == Mode::emerge) {
      if (age < 500) return {kIdleScale, 225, 0, 1};
      if (age < 2250) {
        const float u = unit(float(age - 500) / 1750.0f);
        const float rest = 1 - u;
        return {kIdleScale, 225.0f * rest * rest * rest, 0, 1};
      }
      const float u = unit(float(age - 2250) / 550.0f);
      return {kIdleScale, -2.5f * sinf(u * PI), 0, 1};
    }
    if (mode_ == Mode::idleBurrow) {
      const Pose crouch = {kIdleScale, 6, 0, 0.945f};
      const Pose hidden = {kIdleScale, 225, 0, 0.98f};
      const Pose peek = {kIdleScale, 100, 0, 1};
      const Pose top = {kIdleScale, -8, 0, 1.025f};
      const Pose landing = {kIdleScale, 4, 0, 0.96f};
      if (age < 260) return blend(startPose_, crouch, smooth(float(age) / 260));
      if (age < 1000) return blend(crouch, hidden, smooth(float(age - 260) / 740));
      if (age < 1200) return hidden;
      if (age < 1700) return blend(hidden, peek, smooth(float(age - 1200) / 500));
      if (age < 2020) {
        Pose p = peek;
        const float u = float(age - 1700) / 320;
        p.lean = 1.8f * sinf(u * PI) * sinf(u * PI);
        return p;
      }
      if (age < 2860) return blend(peek, top, smooth(float(age - 2020) / 840));
      if (age < 3120) return blend(top, landing, smooth(float(age - 2860) / 260));
      return blend(landing, restPose(), smooth(float(age - 3120) / 480));
    }
    if (mode_ == Mode::headPress) {
      const Pose squash = touchSquash(startPose_);
      if (age < kTouchSquashMs)
        return blend(startPose_, squash, smooth(float(age) / kTouchSquashMs));
      if (touchReleaseQueued_) return squash;
      const Pose pressed = {kIdleScale, 205, 0, 0.84f};
      return blend(squash, pressed, smooth(float(age - kTouchSquashMs) /
                                         (kTouchSinkMs - kTouchSquashMs)));
    }
    if (mode_ == Mode::headRelease) {
      const Pose pop = {kIdleScale * 1.09f, -25, 0, 1.12f};
      const Pose land = {kIdleScale * 1.045f, 11, 0, 0.82f};
      if (age < 300) return blend(startPose_, pop, smooth(float(age) / 300));
      if (age < 380) return pop;
      if (age < 580) return blend(pop, land, smooth(float(age - 380) / 200));
      return blend(land, restPose(), smooth(float(age - 580) / (kTouchReleaseMs - 580)));
    }
    if (mode_ == Mode::highFive) {
      const uint32_t rescue = startPose_.lift > 35 ? 320 : 0;
      if (age < rescue) return blend(startPose_, restPose(), smooth(float(age) / 320));
      const uint32_t localAge = age - rescue;
      const Pose base = rescue ? restPose() : startPose_;
      const Pose squat = {base.scale, base.lift + 5, base.lean * 0.6f,
                          base.stretch * 0.93f};
      const Pose pop = {1.62f, -9, -0.8f, 1.035f};
      const Pose close = {1.48f, 0, 0, 1};
      if (localAge < 140) return blend(base, squat, smooth(float(localAge) / 140));
      if (localAge < 500) return blend(squat, pop, smooth(float(localAge - 140) / 360));
      if (localAge < 700) return blend(pop, close, smooth(float(localAge - 500) / 200));
      if (localAge < 1300) return close;
      return blend(close, restPose(), smooth(float(localAge - 1300) /
                                            float(kLikeDurationMs - rescue - 1300)));
    }
    if (mode_ == Mode::hawk) {
      if (age < 400) return blend(startPose_, restPose(), smooth(float(age) / 400));
      const float u = unit(float(age - 400) / 4600);
      const float wave = sinf(u * PI);
      const float envelope = wave * wave;
      return {kIdleScale, -2.2f * envelope, 2.4f * envelope,
              1 + 0.024f * envelope};
    }
    if (mode_ == Mode::remote) {
      if (age < 600) {
        const float u = smooth(float(age) / 600.0f);
        return blend(startPose_, {1.02f, 0, 0, 1}, u);
      }
      if (age < 1700) return {1.02f, 0, 0, 1};
      return {mix(1.02f, kIdleScale, smooth(float(age - 1700) / 1300)), 0, 0, 1};
    }
    // Small continuous breathing keeps the feet almost planted. Secondary
    // gestures have an envelope that reaches zero smoothly at both ends.
    const uint32_t cycle = uint32_t(now - idleAt_) % 4600;
    const float breath = 0.5f - 0.5f * cosf(float(cycle) * 2 * PI / 4600);
    Pose p = {kIdleScale, -1.1f * breath, 0, 1 + 0.012f * breath};
    if (gesture_) {
      const float u = unit(float(uint32_t(now - gestureStartedAt_)) / 2200);
      const float wave = sinf(u * PI);
      const float envelope = wave * wave;
      if (gesture_ == 1) p.lean = leanDirection_ * 3.6f * envelope;
      else {
        p.stretch += 0.028f * envelope;
        p.lift -= 2.7f * envelope;
      }
    }
    return p;
  }

  void startRemote(uint32_t now) {
    startPose_ = poseAt(now);
    startedBehindSoil_ = soilMaskAt(now, startPose_);
    mode_ = Mode::remote;
    startedAt_ = now;
    pendingRemote_ = false;
  }

  void finishIfDue(uint32_t now) {
    if (mode_ == Mode::headPress && touchReleaseQueued_ && touchSquashShown_) {
      startTouchRelease(now);
      return;
    }
    const uint32_t age = uint32_t(now - startedAt_);
    const bool done = (mode_ == Mode::emerge && age >= 2800) ||
                      (mode_ == Mode::idleBurrow && age >= kBurrowMs) ||
                      (mode_ == Mode::hawk && age >= 5000) ||
                      (mode_ == Mode::headRelease && age >= kTouchReleaseMs) ||
                      (mode_ == Mode::highFive && age >= kLikeDurationMs) ||
                      (mode_ == Mode::remote && age >= 3000);
    if (!done) return;
    enterIdle(now);
    if (pendingRemote_) startRemote(now);
  }

  void put(int x, int y, uint16_t color) {
    if (unsigned(x) < unsigned(kWidth) && unsigned(y) < unsigned(kHeight))
      pixels_[size_t(y) * kWidth + x] = color;
  }

  void ellipse(int cx, int cy, int rx, int ry, uint16_t color) {
    if (rx <= 0 || ry <= 0) return;
    for (int y = -ry; y <= ry; ++y) {
      const float f = 1.0f - float(y * y) / float(ry * ry);
      const int span = int(float(rx) * sqrtf(f > 0 ? f : 0));
      for (int x = -span; x <= span; ++x) put(cx + x, cy + y, color);
    }
  }

  static uint16_t blend565(uint16_t background, uint16_t color, uint8_t alpha) {
    const uint32_t keep = 255 - alpha;
    const uint32_t r = (((background >> 11) & 31) * keep +
                        ((color >> 11) & 31) * alpha + 127) / 255;
    const uint32_t g = (((background >> 5) & 63) * keep +
                        ((color >> 5) & 63) * alpha + 127) / 255;
    const uint32_t b = ((background & 31) * keep +
                        (color & 31) * alpha + 127) / 255;
    return uint16_t((r << 11) | (g << 5) | b);
  }

  void footShadow(const Pose &p) {
    // Feather the existing earth texture instead of placing the character on
    // an isolated solid oval. The light shadow vanishes while it is buried.
    const float contact = 1 - unit(p.lift / 80);
    if (contact <= 0) return;
    for (int dy = -5; dy <= 5; ++dy) {
      for (int dx = -43; dx <= 43; ++dx) {
        const float distance = float(dx * dx) / 1849 + float(dy * dy) / 25;
        if (distance >= 1) continue;
        const float feather = 1 - distance;
        const uint8_t alpha = uint8_t(38 * contact * feather * feather);
        const size_t at = size_t(219 + dy) * kWidth + (160 + dx);
        pixels_[at] = blend565(pixels_[at], 0, alpha);
      }
    }
  }

  void soilLip() {
    // Only used while a genuinely buried pose is being revealed. Restore a
    // narrow, uneven strip of the original ground above the y=221 clip plane;
    // a full-width floor already exists in the background, so no pedestal is
    // drawn. Normal nods and face closeups never call this overlay.
    for (int dx = -56; dx <= 56; ++dx) {
      const int x = 160 + dx;
      const int edge = 219 + ((abs(dx) / 11) % 2);
      for (int y = edge; y <= 221; ++y) {
        const size_t at = size_t(y) * kWidth + x;
        const uint16_t ground = MushroomBackground::pixels[at];
        pixels_[at] = blend565(ground, MushroomBackground::soil,
                              uint8_t(y == edge ? 28 : 10));
      }
      // A softly broken edge is enough to suggest loose soil at this scale.
      if ((abs(dx) % 17) < 5) {
        const size_t at = size_t(edge) * kWidth + x;
        pixels_[at] = blend565(pixels_[at], MushroomBackground::soilDark, 35);
      }
    }
  }

  void drawSprite(const MushroomAssets::Image &img, const Pose &p,
                  bool emerging) {
    if (!img.pixels || !img.width || !img.height) return;
    const float scale = p.scale < 0.1f ? 0.1f :
                        (p.scale > kCloseScale ? kCloseScale : p.scale);
    const float scaleY = scale * p.stretch;
    // The face anchor (128,125) stays at scene (160,118); only its vertical
    // emergence offset moves. Closeups therefore crop naturally around the face.
    const float left = 160.0f - 128.0f * scale;
    const float top = 118.0f + p.lift - 125.0f * scaleY;
    // Extra columns contain the small row shear, which is computed once per
    // row. Pixel sampling stays integer arithmetic in the inner loop.
    const int margin = int(ceilf(fabsf(p.lean) * 3)) + 1;
    int x0 = int(floorf(left)) - margin, y0 = int(floorf(top));
    int x1 = int(ceilf(left + img.width * scale)) + margin;
    int y1 = int(ceilf(top + img.height * scaleY));
    if (x0 < 0) x0 = 0;
    if (y0 < 0) y0 = 0;
    if (x1 > kWidth) x1 = kWidth;
    if (y1 > kHeight) y1 = kHeight;
    if (emerging && y1 > 221) y1 = 221;
    const int32_t step = int32_t(65536.0f / scale);
    const int32_t stepY = int32_t(65536.0f / scaleY);
    int32_t sy = int32_t((float(y0) + 0.5f - top) * 65536.0f / scaleY);
    for (int y = y0; y < y1; ++y, sy += stepY) {
      const int srcY = sy >> 16;
      if (unsigned(srcY) >= img.height) continue;
      const uint16_t *src = img.pixels + size_t(srcY) * img.width;
      uint16_t *dst = pixels_ + size_t(y) * kWidth;
      const float rowLean = p.lean * (220.0f - float(y)) / 110.0f;
      int32_t sx = int32_t((float(x0) + 0.5f - left - rowLean) * 65536.0f / scale);
      for (int x = x0; x < x1; ++x, sx += step) {
        const int srcX = sx >> 16;
        if (unsigned(srcX) >= img.width) continue;
        const uint16_t c = src[srcX];
        if (c != kTransparent) dst[x] = c;
      }
    }
  }

  // Coordinates below refer to the normalized 256px sprite and follow its camera.
  static float worldY(float y, const Pose &p) {
    return 118 + p.lift + (y - 125) * p.scale * p.stretch;
  }
  static float worldX(float x, float y, const Pose &p) {
    return 160 + (x - 128) * p.scale + p.lean * (220 - worldY(y, p)) / 110;
  }
  static float curve(float a, float b, float c, float t) {
    return (1 - t) * (1 - t) * a + 2 * (1 - t) * t * b + t * t * c;
  }
  void heart(float cx, float cy, float halfWidth, uint8_t alpha) {
    if (halfWidth < 0.6f || !alpha) return;
    // A smooth parametric heart, rasterized into the existing frame buffer.
    // Tiny stack arrays replace a second image/canvas; clipping bounds all work
    // to the real screen even when the heart expands beyond its edges.
    constexpr int count = 48;
    int16_t vx[count], vy[count];
    int yMin = kHeight, yMax = -1;
    for (int i = 0; i < count; ++i) {
      const float t = float(i) * (2 * PI / count);
      const float s = sinf(t);
      const float x = s * s * s;
      const float y = (13 * cosf(t) - 5 * cosf(2 * t) -
                        2 * cosf(3 * t) - cosf(4 * t)) / 16;
      vx[i] = int16_t(lroundf(cx + halfWidth * x));
      vy[i] = int16_t(lroundf(cy - halfWidth * y));
      if (vy[i] < yMin) yMin = vy[i];
      if (vy[i] > yMax) yMax = vy[i];
    }
    if (yMin < 0) yMin = 0;
    if (yMax >= kHeight) yMax = kHeight - 1;
    for (int y = yMin; y <= yMax; ++y) {
      int crossings[8], n = 0;
      for (int i = 0, j = count - 1; i < count; j = i++) {
        if ((vy[i] <= y && vy[j] > y) || (vy[j] <= y && vy[i] > y)) {
          const int x = vx[i] + int32_t(y - vy[i]) * (vx[j] - vx[i]) /
                                  (vy[j] - vy[i]);
          if (n < 8) crossings[n++] = x;
        }
      }
      for (int i = 1; i < n; ++i) {
        const int x = crossings[i];
        int j = i;
        while (j && crossings[j - 1] > x) { crossings[j] = crossings[j - 1]; --j; }
        crossings[j] = x;
      }
      for (int i = 0; i + 1 < n; i += 2) {
        const int left = crossings[i] < 0 ? 0 : crossings[i];
        const int right = crossings[i + 1] >= kWidth ? kWidth - 1 : crossings[i + 1];
        for (int x = left; x <= right; ++x) {
          const size_t at = size_t(y) * kWidth + x;
          pixels_[at] = alpha == 255 ? kHeart : blend565(pixels_[at], kHeart, alpha);
        }
      }
    }
  }
  void affection(uint32_t age, const Pose &p) {
    const uint32_t rescue = startPose_.lift > 35 ? 320 : 0;
    if (age < rescue) return;
    age -= rescue;
    if (age >= 2040) return;
    const float chestX = worldX(133, 164, p), chestY = worldY(164, p);
    if (age < 400) {
      const float travel = smooth(float(age) / 400);
      const float x = curve(49, 83, 133, travel);
      const float y = curve(125, 170, 164, travel);
      heart(worldX(x, y, p), worldY(y, p), 15 * smooth(float(age) / 180), 255);
    } else if (age < 1050) {
      const float u = smooth(float(age - 400) / 650);
      heart(mix(chestX, 160, u), mix(chestY, 117, u), mix(15, 205, u),
            uint8_t(mix(255, 160, u)));
    } else if (age < 1210) {
      const float pulse = sinf(float(age - 1050) * PI / 160);
      heart(160, 117, 205 + 12 * pulse, 160);
    } else if (age < 1870) {
      const float u = smooth(float(age - 1210) / 660);
      heart(mix(160, chestX, u), mix(117, chestY, u), mix(205, 15, u),
            uint8_t(mix(160, 245, u)));
    } else {
      const float u = smooth(float(age - 1870) / 170);
      heart(chestX, chestY, 15 * (1 - u), uint8_t(245 * (1 - u)));
    }
  }
  void rice(uint32_t age, const Pose &p) {
    if (age < 450 || age > 2250) return;
    for (int i = 0; i < 6; ++i) {
      const int elapsed = int(age) - 450 - i * 100;
      if (elapsed < 0 || elapsed > 1000) continue;
      const float u = smooth(float(elapsed) / 1000);
      const float sx = i % 2 ? 284 : 36, sy = 45 + (i / 2) * 45;
      const float tx = worldX(133, 164, p), ty = worldY(164, p);
      const int x = int(curve(sx, (sx + tx) / 2, tx, u));
      const int y = int(curve(sy, sy - 30, ty, u));
      ellipse(x, y, 2, 4, kRice);
    }
    // A single soft cap glint follows the final grain reaching the chest.
    if (age >= 1950) {
      const int r = int(5 * sinf(unit(float(age - 1950) / 300) * PI));
      const int x = int(worldX(155, 64, p)), y = int(worldY(64, p));
      for (int d = -r; d <= r; ++d) {
        put(x + d, y, kRice); put(x, y + d, kRice);
      }
    }
  }
};
