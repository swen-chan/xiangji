#pragma once

#include <Arduino.h>
#include <Wire.h>
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "freertos/task.h"
#include "esp_err.h"

// Hiwonder V1.1: ES8311 on the existing touch I2C bus (port 1, SDA4/SCL5).
// Call begin/play/tick from the Arduino loop task only. The AMP callback must
// preserve XL9555 P16 (LCD backlight) while changing P17, and must not use UART0.
// The worker never accesses either I2C bus, the display, Serial, or the microphone.
class EchoAudio {
 public:
  enum Clip : uint8_t { welcome, thanks, rice, touchPop };
  using Amplifier = void (*)(bool);

  // volume = linear PCM amplitude percent, NOT the codec's nonlinear 0..100.
  bool begin(TwoWire& codecBus, Amplifier amplifier, uint8_t volume = 25);
  bool play(Clip clip);  // Accepted/queued only; does not claim audible playback.
  void stop();          // Main task: mute AMP, discard pending, cancel worker.
  void tick();          // Drain worker notices and switch off AMP when idle.
  bool ready() const;
  bool busy() const;
  void setVolume(uint8_t volume);  // Main-loop only; clamps linear amplitude to 0..100.
  uint8_t volume() const;         // Safe snapshot for the PCM worker/status.

 private:
  struct Request {
    Clip clip;
    uint32_t generation, stopGeneration, foregroundGeneration;
    uint8_t variant;
  };
  enum NoticeKind : uint8_t { started, completed, interrupted, failed };
  struct Notice { Clip clip; NoticeKind kind; size_t bytes; esp_err_t error; };

  static void taskEntry(void* arg);
  static const char* clipName(Clip clip);
  void worker();
  bool cancelled(const Request& request) const;
  void notice(Clip clip, NoticeKind kind, size_t bytes, esp_err_t error = ESP_OK);
  esp_err_t writeBlock(const int16_t* samples, size_t bytes);
  bool initFailed(const char* stage, esp_err_t error);
  void setActive(bool active);
  void finishRequest(const Request& request);

  Amplifier amplifier_ = nullptr;
  void* codec_ = nullptr;
  QueueHandle_t requests_ = nullptr;
  QueueHandle_t notices_ = nullptr;
  TaskHandle_t task_ = nullptr;
  TaskHandle_t owner_ = nullptr;
  mutable portMUX_TYPE stateMux_ = portMUX_INITIALIZER_UNLOCKED;
  uint32_t generation_ = 0;
  uint32_t foregroundGeneration_ = 0;
  uint32_t stopGeneration_ = 0;
  uint32_t activeStopGeneration_ = 0;
  uint32_t lostNotices_ = 0;
  Clip activeClip_ = welcome;
  bool active_ = false;
  bool faulted_ = false;
  bool initialized_ = false;
  bool i2sInstalled_ = false;
  bool ampOn_ = false;
  bool foregroundOutstanding_ = false;
  bool hasTouchPopTime_ = false;
  uint32_t lastTouchPopAt_ = 0;
  uint8_t volume_ = 25;
  uint32_t welcomeCursor_ = 0, thanksCursor_ = 0;
};
