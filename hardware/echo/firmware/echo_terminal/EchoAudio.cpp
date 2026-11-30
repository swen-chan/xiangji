#include "EchoAudio.h"
#include "EchoVoiceData.h"
#include "driver/i2s.h"
#include "src/third_party/es8311/es8311.h"

// Espressif ES8311 component 1.0.0~1, Apache-2.0, retrieved 2026-11-29:
// https://github.com/espressif/esp-bsp/tree/master/components/es8311
// Local vendor changes: check calloc failure and bound each I2C operation to 30ms.
// No I2C install/reconfiguration: Arduino TwoWire(1) already owns the bus.
namespace {
constexpr i2s_port_t kPort = I2S_NUM_0;
constexpr uint32_t kRate = 16000;
constexpr size_t kFrames = 128;
constexpr int kDmaCount = 4;
constexpr uint32_t kFadeSamples = 160;  // 10 ms at each normal clip boundary.
constexpr uint32_t kTouchPopCooldownMs = 300;

bool foreground(EchoAudio::Clip clip) {
  return clip == EchoAudio::thanks || clip == EchoAudio::rice;
}

const EchoVoiceData::Clip* voice(EchoAudio::Clip clip, uint8_t variant = 0) {
  switch (clip) {
    case EchoAudio::welcome: return EchoVoiceData::welcomeCount ? &EchoVoiceData::welcomeVariants[variant % EchoVoiceData::welcomeCount] : nullptr;
    case EchoAudio::thanks: return EchoVoiceData::thanksCount ? &EchoVoiceData::thanksVariants[variant % EchoVoiceData::thanksCount] : nullptr;
    case EchoAudio::rice: return &EchoVoiceData::rice;
    case EchoAudio::touchPop: return &EchoVoiceData::touchPop;
  }
  return nullptr;
}
}  // namespace

bool EchoAudio::begin(TwoWire& bus, Amplifier amplifier, uint8_t volume) {
  if (initialized_) return ready();
  owner_ = xTaskGetCurrentTaskHandle();
  amplifier_ = amplifier;
  setVolume(volume);
  if (!amplifier_) return initFailed("AMP callback missing", ESP_ERR_INVALID_ARG);
  amplifier_(false);
  // Probe through the supplied, already-initialized TwoWire(1). Do not call begin.
  bus.beginTransmission(static_cast<uint8_t>(ES8311_ADDRESS_0));
  if (bus.endTransmission() != 0)
    return initFailed("ES8311 no ACK at I2C1/0x18", ESP_ERR_NOT_FOUND);

  i2s_config_t config = {};
  config.mode = i2s_mode_t(I2S_MODE_MASTER | I2S_MODE_TX);
  config.sample_rate = kRate;
  config.bits_per_sample = I2S_BITS_PER_SAMPLE_16BIT;
  config.channel_format = I2S_CHANNEL_FMT_RIGHT_LEFT;
  config.communication_format = I2S_COMM_FORMAT_STAND_I2S;
  config.intr_alloc_flags = ESP_INTR_FLAG_LEVEL1;
  config.dma_buf_count = kDmaCount;
  config.dma_buf_len = kFrames;
  config.use_apll = false;  // ESP32-S3 has no audio PLL.
  config.tx_desc_auto_clear = true;
  config.mclk_multiple = I2S_MCLK_MULTIPLE_256;
  config.bits_per_chan = I2S_BITS_PER_CHAN_16BIT;
  esp_err_t error = i2s_driver_install(kPort, &config, 0, nullptr);
  if (error != ESP_OK) return initFailed("I2S install", error);
  i2sInstalled_ = true;
  i2s_pin_config_t pins = {};
  pins.mck_io_num = 45;
  pins.bck_io_num = 39;
  pins.ws_io_num = 41;
  pins.data_out_num = 42;
  pins.data_in_num = I2S_PIN_NO_CHANGE;  // Microphone is not recorded.
  error = i2s_set_pin(kPort, &pins);
  if (error != ESP_OK) return initFailed("I2S pins", error);
  error = i2s_zero_dma_buffer(kPort);
  if (error != ESP_OK) return initFailed("I2S silence", error);

  codec_ = es8311_create(I2C_NUM_1, ES8311_ADDRESS_0);
  if (!codec_) return initFailed("codec allocation", ESP_ERR_NO_MEM);
  es8311_clock_config_t clocks = {};
  clocks.mclk_from_mclk_pin = true;
  clocks.mclk_frequency = kRate * 256;
  clocks.sample_frequency = kRate;
  error = es8311_init(codec_, &clocks, ES8311_RESOLUTION_16, ES8311_RESOLUTION_16);
  if (error != ESP_OK) return initFailed("codec initialization", error);
  // 75 -> register 0xBF -> 0 dB. PCM below supplies the conservative -12 dB
  // at volume=25; passing 25 to the codec API would instead be about -64 dB.
  error = es8311_voice_volume_set(codec_, 75, nullptr);
  if (error != ESP_OK) return initFailed("codec volume", error);
  error = es8311_voice_mute(codec_, false);
  if (error != ESP_OK) return initFailed("codec unmute", error);

  requests_ = xQueueCreate(1, sizeof(Request));
  notices_ = xQueueCreate(12, sizeof(Notice));
  if (!requests_ || !notices_) return initFailed("audio queues", ESP_ERR_NO_MEM);
  if (xTaskCreate(taskEntry, "echo-audio", 4096, this, 2, &task_) != pdPASS)
    return initFailed("audio task", ESP_ERR_NO_MEM);
  initialized_ = true;
  Serial.printf("[audio] configured: ES8311 ACK, 16000Hz S16LE mono->stereo, "
                "MCLK=4096000, PCM amplitude=%u%%; audible output UNVERIFIED\n", this->volume());
  return true;
}

bool EchoAudio::initFailed(const char* stage, esp_err_t error) {
  if (amplifier_) amplifier_(false);
  ampOn_ = false;
  if (codec_) { es8311_delete(codec_); codec_ = nullptr; }
  if (i2sInstalled_) { i2s_driver_uninstall(kPort); i2sInstalled_ = false; }
  if (requests_) { vQueueDelete(requests_); requests_ = nullptr; }
  if (notices_) { vQueueDelete(notices_); notices_ = nullptr; }
  Serial.printf("[audio] ERROR %s: %s (0x%x); audio disabled\n",
                stage, esp_err_to_name(error), unsigned(error));
  return false;
}

bool EchoAudio::ready() const {
  portENTER_CRITICAL(&stateMux_);
  const bool faulted = faulted_;
  portEXIT_CRITICAL(&stateMux_);
  return initialized_ && !faulted;
}

bool EchoAudio::busy() const {
  // Snapshot queue first: a worker may move pending -> active between these
  // reads. The reverse order can falsely report both empty and mute a new clip.
  const bool pending = requests_ && uxQueueMessagesWaiting(requests_) > 0;
  portENTER_CRITICAL(&stateMux_);
  const bool active = active_;
  portEXIT_CRITICAL(&stateMux_);
  return pending || active;
}

void EchoAudio::setVolume(uint8_t value) {
  if (owner_ && xTaskGetCurrentTaskHandle() != owner_) return;
  portENTER_CRITICAL(&stateMux_);
  volume_ = value > 100 ? 100 : value;
  portEXIT_CRITICAL(&stateMux_);
}

uint8_t EchoAudio::volume() const {
  portENTER_CRITICAL(&stateMux_);
  const uint8_t value = volume_;
  portEXIT_CRITICAL(&stateMux_);
  return value;
}

const char* EchoAudio::clipName(Clip clip) {
  switch (clip) {
    case welcome: return "welcome";
    case thanks: return "thanks";
    case rice: return "rice";
    case touchPop: return "touchPop";
  }
  return "invalid";
}

bool EchoAudio::play(Clip clip) {
  if (!ready() || xTaskGetCurrentTaskHandle() != owner_) return false;
  const auto* data = voice(clip);
  if (!data || !data->data || !data->bytes || (data->bytes & 1)) {
    Serial.println("[audio] rejected: clip must be nonempty S16LE PCM without WAV header");
    return false;
  }
  if (clip == welcome && busy()) return false;
  const uint32_t now = millis();
  if (clip == touchPop && hasTouchPopTime_ &&
      uint32_t(now - lastTouchPopAt_) < kTouchPopCooldownMs) return false;
  // Rapid repeated high-fives must not restart or queue duplicate thank-you audio.
  portENTER_CRITICAL(&stateMux_);
  const bool sameActive = active_ && activeClip_ == clip &&
                          activeStopGeneration_ == stopGeneration_;
  const bool stopPending = active_ && activeStopGeneration_ != stopGeneration_;
  const bool foregroundOutstanding = foregroundOutstanding_;
  portEXIT_CRITICAL(&stateMux_);
  if (stopPending) {
    Serial.println("[audio] play rejected: previous stream is still stopping");
    return false;
  }
  // Foreground is marked at acceptance, before dequeue: even during worker
  // handoff, touch audio must not replace a queued reply or sound late after it.
  if (clip == touchPop && foregroundOutstanding) return false;
  Request pending;
  if (sameActive || (xQueuePeek(requests_, &pending, 0) == pdTRUE && pending.clip == clip))
    return false;
  const bool replacingPending = uxQueueMessagesWaiting(requests_) != 0;
  uint8_t variant = 0;
  if (clip == welcome) variant = uint8_t(welcomeCursor_ % EchoVoiceData::welcomeCount);
  if (clip == thanks) variant = uint8_t(thanksCursor_ % EchoVoiceData::thanksCount);
  const auto* selected = voice(clip, variant);
  if (!selected || !selected->data || !selected->bytes || (selected->bytes & 1)) {
    Serial.println("[audio] rejected: selected variant is invalid");
    return false;
  }
  if (clip == welcome) ++welcomeCursor_;
  if (clip == thanks) ++thanksCursor_;
  if (clip == touchPop) { lastTouchPopAt_ = now; hasTouchPopTime_ = true; }
  portENTER_CRITICAL(&stateMux_);
  if (clip != welcome) ++generation_;  // Touch or foreground can cancel welcome.
  if (foreground(clip)) {
    ++foregroundGeneration_;
    foregroundOutstanding_ = true;
  }
  const Request request = {clip, generation_, stopGeneration_, foregroundGeneration_, variant};
  portEXIT_CRITICAL(&stateMux_);
  if (!ampOn_) { amplifier_(true); ampOn_ = true; }
  xQueueOverwrite(requests_, &request);  // Keep at most one pending reply.
  Serial.printf("[audio] queued %s variant=%u%s\n", clipName(clip), unsigned(variant),
                replacingPending ? " (replaced older pending clip)" : "");
  return true;
}

void EchoAudio::stop() {
  if (!initialized_ || xTaskGetCurrentTaskHandle() != owner_) return;
  portENTER_CRITICAL(&stateMux_);
  ++stopGeneration_;
  foregroundOutstanding_ = false;
  portEXIT_CRITICAL(&stateMux_);
  xQueueReset(requests_);
  if (ampOn_) { amplifier_(false); ampOn_ = false; }
  Serial.println("[audio] stop requested: AMP mute sent; pending clips discarded");
}

void EchoAudio::tick() {
  if (!initialized_ || xTaskGetCurrentTaskHandle() != owner_) return;
  Notice item;
  while (xQueueReceive(notices_, &item, 0) == pdTRUE) {
    const char* result = item.kind == started ? "stream started" :
                         item.kind == completed ? "PCM stream completed" :
                         item.kind == interrupted ? "stream interrupted" : "ERROR";
    Serial.printf("[audio] %s: %s, PCM_bytes=%u, result=%s\n", clipName(item.clip),
                  result, unsigned(item.bytes), esp_err_to_name(item.error));
  }
  portENTER_CRITICAL(&stateMux_);
  const uint32_t lost = lostNotices_;
  lostNotices_ = 0;
  portEXIT_CRITICAL(&stateMux_);
  if (lost) Serial.printf("[audio] WARNING %u diagnostic notices dropped\n", unsigned(lost));
  if (ampOn_ && !busy()) { amplifier_(false); ampOn_ = false; }
}

void EchoAudio::taskEntry(void* arg) { static_cast<EchoAudio*>(arg)->worker(); }

void EchoAudio::setActive(bool active) {
  portENTER_CRITICAL(&stateMux_);
  active_ = active;
  portEXIT_CRITICAL(&stateMux_);
}

void EchoAudio::finishRequest(const Request& request) {
  portENTER_CRITICAL(&stateMux_);
  // An older reply finishing cannot release the reservation of a newer one.
  if (foreground(request.clip) && request.foregroundGeneration == foregroundGeneration_ &&
      request.stopGeneration == stopGeneration_) foregroundOutstanding_ = false;
  active_ = false;
  portEXIT_CRITICAL(&stateMux_);
}

bool EchoAudio::cancelled(const Request& request) const {
  portENTER_CRITICAL(&stateMux_);
  const bool cancel = request.stopGeneration != stopGeneration_ ||
                      (request.clip == welcome && request.generation != generation_) ||
                      (request.clip == touchPop && request.foregroundGeneration != foregroundGeneration_);
  portEXIT_CRITICAL(&stateMux_);
  return cancel;
}

void EchoAudio::notice(Clip clip, NoticeKind kind, size_t bytes, esp_err_t error) {
  const Notice item = {clip, kind, bytes, error};
  if (xQueueSend(notices_, &item, 0) != pdTRUE) {
    portENTER_CRITICAL(&stateMux_);
    ++lostNotices_;
    portEXIT_CRITICAL(&stateMux_);
  }
}

esp_err_t EchoAudio::writeBlock(const int16_t* samples, size_t bytes) {
  const auto* cursor = reinterpret_cast<const uint8_t*>(samples);
  while (bytes) {
    size_t sent = 0;
    const esp_err_t error = i2s_write(kPort, cursor, bytes, &sent, pdMS_TO_TICKS(20));
    if (error != ESP_OK) return error;
    if (!sent) return ESP_ERR_TIMEOUT;
    cursor += sent;
    bytes -= sent;
  }
  return ESP_OK;
}

void EchoAudio::worker() {
  int16_t stereo[kFrames * 2];
  for (;;) {
    Request request;
    // Publish the peeked identity before removing the item: tick must not mute
    // the AMP, and play must not mistake a newly starting pop for the old reply.
    // The foreground reservation also protects a concurrent priority overwrite.
    if (xQueuePeek(requests_, &request, portMAX_DELAY) != pdTRUE) continue;
    portENTER_CRITICAL(&stateMux_);
    active_ = true;
    activeClip_ = request.clip;
    activeStopGeneration_ = request.stopGeneration;
    portEXIT_CRITICAL(&stateMux_);
    if (xQueueReceive(requests_, &request, 0) != pdTRUE) { setActive(false); continue; }
    portENTER_CRITICAL(&stateMux_);
    activeClip_ = request.clip;
    activeStopGeneration_ = request.stopGeneration;
    const bool faulted = faulted_;
    portEXIT_CRITICAL(&stateMux_);
    if (faulted) {
      notice(request.clip, failed, 0, ESP_ERR_INVALID_STATE);
      finishRequest(request);
      continue;
    }
    const auto* data = voice(request.clip, request.variant);
    if (!data || !data->data || !data->bytes || (data->bytes & 1)) {
      notice(request.clip, failed, 0, ESP_ERR_INVALID_ARG);
      finishRequest(request);
      continue;
    }
    const size_t totalSamples = data->bytes / 2;
    size_t offset = 0;
    esp_err_t error = ESP_OK;
    bool stopped = cancelled(request);
    if (!stopped) notice(request.clip, started, 0);
    while (offset < totalSamples && !stopped) {
      const size_t count = min(kFrames, totalSamples - offset);
      const uint8_t blockVolume = volume();  // One synchronized snapshot per 8 ms block.
      for (size_t i = 0; i < count; ++i) {
        const size_t sampleIndex = offset + i;
        const uint8_t* p = data->data + sampleIndex * 2;
        const int16_t sample = int16_t(uint16_t(p[0]) | (uint16_t(p[1]) << 8));
        uint32_t fade = min(uint32_t(sampleIndex), kFadeSamples);
        fade = min(fade, uint32_t(totalSamples - sampleIndex - 1));
        // Keep signed arithmetic: an unsigned fade would corrupt negative PCM.
        const int16_t scaled = int32_t(sample) * int32_t(blockVolume) * int32_t(fade) /
                               int32_t(100 * kFadeSamples);
        stereo[i * 2] = scaled;
        stereo[i * 2 + 1] = scaled;
      }
      error = writeBlock(stereo, count * 2 * sizeof(int16_t));
      if (error != ESP_OK) break;
      offset += count;
      stopped = cancelled(request);
    }
    // Write more zero frames than the DMA ring can hold. Successful writes force
    // preceding PCM through the running DMA before AMP can be muted; this is not
    // a fixed delay used as proof of sound, nor a claim the user heard playback.
    memset(stereo, 0, sizeof(stereo));
    for (int i = 0; i <= kDmaCount && error == ESP_OK && !stopped; ++i) {
      error = writeBlock(stereo, sizeof(stereo));
      stopped = cancelled(request);
    }
    if (error != ESP_OK || stopped) i2s_zero_dma_buffer(kPort);
    if (error != ESP_OK) {
      portENTER_CRITICAL(&stateMux_);
      faulted_ = true;
      foregroundOutstanding_ = false;
      portEXIT_CRITICAL(&stateMux_);
      xQueueReset(requests_);
      notice(request.clip, failed, offset * 2, error);
    } else {
      notice(request.clip, stopped ? interrupted : completed, offset * 2);
    }
    finishRequest(request);
  }
}
