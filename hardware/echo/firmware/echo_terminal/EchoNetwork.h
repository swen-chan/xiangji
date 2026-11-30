#ifndef XIANGJI_ECHO_NETWORK_H
#define XIANGJI_ECHO_NETWORK_H

#include <stdint.h>
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "freertos/task.h"

// Keep one global/static instance alive for the duration of the firmware.
// begin/enqueue/poll belong to the main loop; all HTTP runs in one worker task.
// Queue contents are RAM-only: resetting/powering off loses unconfirmed events.
class EchoNetwork {
 public:
  enum class NoticeType : uint8_t {
    connected, disconnected, pending_endpoint, onsite_ok, onsite_failed, remote,
    onsite_uncertain, paused
  };
  enum class Error : uint8_t {
    none, wifi, transport, http, invalid_json, invalid_ack, clock
  };
  struct Notice {
    NoticeType type = NoticeType::disconnected;
    Error error = Error::none;
    char eventId[80] = {};
    uint16_t queued = 0;
    uint32_t confirmedCount = 0;  // API-accepted events, not proof of durable storage.
    uint32_t onsiteCount = 0;     // Server count, valid only if hasOnsiteCount.
    bool hasOnsiteCount = false;
    uint32_t remoteCount = 0;     // Mixed server pulse counter: NOT a rice/onsite total.
    uint32_t remoteDelta = 0;     // Exactly one observed trigger, never count subtraction.
    uint64_t remoteAtMs = 0;
    char remoteEvent[16] = {};
    char remoteSpeech[192] = {};  // Informational; caller must not treat as a command.
    bool hasHeat = false;
    float heat = 0;
    int16_t httpStatus = 0;       // HTTP status, or negative HTTPClient error.
    uint32_t retryInMs = 0;
    bool duplicate = false;
    uint32_t pauseGeneration = 0;  // Match against requestPause(true)'s return value.
  };

  EchoNetwork() = default;
  EchoNetwork(const EchoNetwork&) = delete;
  EchoNetwork& operator=(const EchoNetwork&) = delete;

  // HTTPS only. An empty onsitePath disables ALL onsite POST requests.
  // The deployed wave endpoint ignores event_id: POST is attempted at most ONCE.
  // An uncertain result is removed from the queue, never automatically retried.
  // Uses existing saved Wi-Fi credentials; never prints or returns the token.
  bool begin(const char* baseUrl = "https://xiangjizhi.vercel.app",
             const char* onsitePath = "/api/hardware-pulse?stall_id=stall-mushroom",
             const char* token = "");
  // Non-blocking. false means invalid input, not started, or queue full.
  // Caller creates a unique ID once and must never reuse it for another event.
  bool enqueue(const char* eventId, const char* type);
  bool poll(Notice& notice);
  // RAM-only DNS override for xiangjizhi.vercel.app. Empty clears it.
  // Supply a currently verified IPv4 address; TLS hostname/CA checks stay on.
  // A valid update schedules another attempt without waiting for the backoff.
  bool setServerAddress(const char* ipv4);
  // Cooperative handoff: request is immediate; NoticeType::paused confirms
  // the worker has finished its current request and stopped all GET/POSTs.
  // Stop the PC bridge consumer BEFORE requesting resume(false).
  uint32_t requestPause(bool pause);
  bool paused() const;  // Actual worker state, not just the requested state.

 private:
  struct Event {
    char id[80];
    char type[16];
    int64_t timestampMs;  // Captured on enqueue; 0 means clock not synchronized.
  };
  QueueHandle_t events_ = nullptr;
  QueueHandle_t notices_ = nullptr;
  TaskHandle_t task_ = nullptr;
  bool started_ = false;
  char baseUrl_[256] = {};
  char onsitePath_[128] = {};
  char token_[256] = {};
  mutable portMUX_TYPE addressMux_ = portMUX_INITIALIZER_UNLOCKED;
  uint32_t serverAddress_ = 0;
  uint32_t serverAddressVersion_ = 0;
  mutable portMUX_TYPE pauseMux_ = portMUX_INITIALIZER_UNLOCKED;
  bool pauseRequested_ = false;
  bool workerPaused_ = false;
  uint32_t pauseGeneration_ = 0;
  uint32_t confirmedCount_ = 0;
  uint32_t remoteCount_ = 0;
  uint64_t remoteAtMs_ = 0;
  uint32_t lastTriggerCount_ = 0;
  uint64_t lastTriggerAtMs_ = 0;
  uint32_t lastTriggerSeenMs_ = 0;
  char lastTriggerEvent_[16] = {};
  bool seenTrigger_ = false;
  bool cloudConnected_ = false;
  bool linkNoticeSent_ = false;
  Error lastLinkError_ = Error::none;
  int16_t lastLinkStatus_ = 0;

  static void taskEntry(void* context);
  void run();
  void emit(Notice notice);
  void linkState(bool connected, Error error = Error::none,
                 int status = 0, uint32_t retryInMs = 0);
  bool readRemote(int& status, Error& error);
  bool sendOnsite(const Event& event, Notice& result);
  uint32_t serverAddressSnapshot(uint32_t* version = nullptr) const;
  bool pauseRequested() const;
  bool synchronizePauseState(uint32_t& generation);
};

#endif  // XIANGJI_ECHO_NETWORK_H
