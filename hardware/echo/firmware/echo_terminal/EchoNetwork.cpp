#include "EchoNetwork.h"

#include <Arduino.h>
#include <HTTPClient.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <string.h>
#include <sys/time.h>
#include <time.h>

#include "TrustedRoot.h"
#include "lib/json/ArduinoJson.h"

namespace {
constexpr uint32_t kTimeoutMs = 4000;
constexpr uint32_t kPollMs = 2000;
constexpr uint32_t kDuplicateWindowMs = 10000;
constexpr uint32_t kMaxRetryMs = 30000;
constexpr uint32_t kWifiRetryMs = 10000;
constexpr char kStallId[] = "stall-mushroom";
constexpr char kRemotePath[] =
    "/api/hardware-pulse?stall_id=stall-mushroom";
constexpr char kAddressOverrideHost[] = "xiangjizhi.vercel.app";

// Arduino-ESP32 2.0.17 HTTPClient calls this virtual three-argument overload.
// Keep HTTP's original host and TLS SNI/certificate hostname; replace only
// the socket destination. Never turn the URL itself into an IP-address URL.
class AddressOverrideClient final : public WiFiClientSecure {
 public:
  explicit AddressOverrideClient(uint32_t address) : address_(address) {}
  using WiFiClientSecure::connect;

  int connect(const char* host, uint16_t port, int32_t timeout) override {
    if (!address_ || !host || strcmp(host, kAddressOverrideHost) != 0)
      return WiFiClientSecure::connect(host, port, timeout);
    // Match the core's own timeout overload (milliseconds), then use its
    // public IP+hostname overload. setCACert() in prepare keeps verification on.
    _timeout = timeout;
    return WiFiClientSecure::connect(IPAddress(address_), port, host,
                                     _CA_cert, _cert, _private_key);
  }

 private:
  const uint32_t address_;
};

bool due(uint32_t now, uint32_t deadline) {
  return static_cast<int32_t>(now - deadline) >= 0;
}

bool copyText(char* destination, size_t capacity, const char* source) {
  if (!source || strlen(source) >= capacity || strchr(source, '\r') ||
      strchr(source, '\n')) {
    return false;
  }
  memcpy(destination, source, strlen(source) + 1);
  return true;
}

int64_t currentUtcMs() {
  timeval now{};
  gettimeofday(&now, nullptr);
  // No synthetic event timestamps: pre-2024 clocks are treated as unset.
  if (now.tv_sec < 1704067200) return 0;
  return static_cast<int64_t>(now.tv_sec) * 1000 + now.tv_usec / 1000;
}

bool prepare(HTTPClient& http, WiFiClientSecure& client, const char* url) {
  client.setCACert(ECHO_ROOT_CA);
  client.setHandshakeTimeout(4);
  // ESP32 Arduino 2.0.17's WiFiClientSecure timeout is in seconds.
  client.setTimeout(kTimeoutMs / 1000);
  http.setConnectTimeout(kTimeoutMs);
  http.setTimeout(kTimeoutMs);
  http.setReuse(false);
  // Enables direct JSON stream parsing without HTTP chunk framing.
  http.useHTTP10(true);
  http.setFollowRedirects(HTTPC_DISABLE_FOLLOW_REDIRECTS);
  return http.begin(client, url);
}
}  // namespace

bool EchoNetwork::begin(const char* baseUrl, const char* onsitePath,
                        const char* token) {
  if (started_ || !baseUrl || strncmp(baseUrl, "https://", 8) != 0 ||
      strlen(baseUrl) <= 8 || !onsitePath ||
      (onsitePath[0] &&
       (onsitePath[0] != '/' || onsitePath[1] == '/')) ||
      !copyText(baseUrl_, sizeof(baseUrl_), baseUrl) ||
      !copyText(onsitePath_, sizeof(onsitePath_), onsitePath) ||
      !copyText(token_, sizeof(token_), token)) {
    return false;
  }
  size_t length = strlen(baseUrl_);
  while (length > 8 && baseUrl_[length - 1] == '/') baseUrl_[--length] = 0;

  events_ = xQueueCreate(32, sizeof(Event));
  notices_ = xQueueCreate(32, sizeof(Notice));
  if (!events_ || !notices_) {
    if (events_) vQueueDelete(events_);
    if (notices_) vQueueDelete(notices_);
    events_ = nullptr;
    notices_ = nullptr;
    return false;
  }
  if (xTaskCreate(taskEntry, "echo-network", 8192, this, 1, &task_) != pdPASS) {
    vQueueDelete(events_);
    vQueueDelete(notices_);
    events_ = nullptr;
    notices_ = nullptr;
    task_ = nullptr;
    return false;
  }
  started_ = true;
  return true;
}

bool EchoNetwork::enqueue(const char* eventId, const char* type) {
  if (!started_ || !eventId || !eventId[0] || !type ||
      (strcmp(type, "proximity") != 0 && strcmp(type, "touch") != 0)) {
    return false;
  }
  Event event{};
  if (!copyText(event.id, sizeof(event.id), eventId) ||
      !copyText(event.type, sizeof(event.type), type)) return false;
  event.timestampMs = currentUtcMs();
  return xQueueSend(events_, &event, 0) == pdTRUE;
}

bool EchoNetwork::poll(Notice& notice) {
  return started_ && xQueueReceive(notices_, &notice, 0) == pdTRUE;
}

bool EchoNetwork::setServerAddress(const char* ipv4) {
  if (!ipv4) return false;
  uint32_t address = 0;
  if (ipv4[0]) {
    IPAddress parsed;
    if (!parsed.fromString(ipv4)) return false;
    address = static_cast<uint32_t>(parsed);
    if (!address) return false;  // Use an empty string to clear, not 0.0.0.0.
  }
  portENTER_CRITICAL(&addressMux_);
  serverAddress_ = address;
  ++serverAddressVersion_;  // Reapplying the same address is also a retry request.
  portEXIT_CRITICAL(&addressMux_);
  return true;
}

uint32_t EchoNetwork::serverAddressSnapshot(uint32_t* version) const {
  portENTER_CRITICAL(&addressMux_);
  const uint32_t address = serverAddress_;
  if (version) *version = serverAddressVersion_;
  portEXIT_CRITICAL(&addressMux_);
  return address;
}

uint32_t EchoNetwork::requestPause(bool pause) {
  portENTER_CRITICAL(&pauseMux_);
  pauseRequested_ = pause;
  const uint32_t generation = ++pauseGeneration_;
  portEXIT_CRITICAL(&pauseMux_);
  return generation;
}

bool EchoNetwork::paused() const {
  portENTER_CRITICAL(&pauseMux_);
  const bool actual = workerPaused_;
  portEXIT_CRITICAL(&pauseMux_);
  return actual;
}

bool EchoNetwork::pauseRequested() const {
  portENTER_CRITICAL(&pauseMux_);
  const bool requested = pauseRequested_;
  portEXIT_CRITICAL(&pauseMux_);
  return requested;
}

bool EchoNetwork::synchronizePauseState(uint32_t& generation) {
  // Worker only, called at the loop boundary with no HTTP request in flight.
  portENTER_CRITICAL(&pauseMux_);
  workerPaused_ = pauseRequested_;
  generation = pauseGeneration_;
  const bool actual = workerPaused_;
  portEXIT_CRITICAL(&pauseMux_);
  return actual;
}

void EchoNetwork::taskEntry(void* context) {
  static_cast<EchoNetwork*>(context)->run();
}

void EchoNetwork::emit(Notice notice) {
  notice.queued = static_cast<uint16_t>(uxQueueMessagesWaiting(events_));
  notice.confirmedCount = confirmedCount_;
  notice.remoteCount = remoteCount_;
  notice.remoteAtMs = remoteAtMs_;
  // Backpressure affects only this worker. It never blocks the main loop.
  // Drain poll() each loop so acknowledgements/remote events are never dropped.
  xQueueSend(notices_, &notice, portMAX_DELAY);
}

void EchoNetwork::linkState(bool connected, Error error, int status,
                            uint32_t retryInMs) {
  if (linkNoticeSent_ && cloudConnected_ == connected &&
      lastLinkError_ == error && lastLinkStatus_ == status) return;
  cloudConnected_ = connected;
  linkNoticeSent_ = true;
  lastLinkError_ = error;
  lastLinkStatus_ = static_cast<int16_t>(status);
  Notice notice;
  notice.type = connected ? NoticeType::connected : NoticeType::disconnected;
  notice.error = error;
  notice.httpStatus = static_cast<int16_t>(status);
  notice.retryInMs = retryInMs;
  emit(notice);
}

bool EchoNetwork::readRemote(int& status, Error& error) {
  char url[sizeof(baseUrl_) + sizeof(kRemotePath)];
  snprintf(url, sizeof(url), "%s%s", baseUrl_, kRemotePath);
  AddressOverrideClient client(serverAddressSnapshot());
  HTTPClient http;
  error = Error::none;
  status = -1;
  if (!prepare(http, client, url)) {
    error = Error::transport;
    return false;
  }
  status = http.GET();
  if (status != 200) {
    if (status < 0) {
      char detail[128] = {};
      const int tlsError = client.lastError(detail, sizeof(detail));
      Serial.printf("[net_diagnostic] http=%d tls=%d detail=%s ip=%s dns=%s utc=%lld\n",
        status, tlsError, detail, WiFi.localIP().toString().c_str(),
        WiFi.dnsIP().toString().c_str(), (long long)currentUtcMs());
    }
    error = status < 0 ? Error::transport : Error::http;
    http.end();
    return false;
  }
  StaticJsonDocument<768> document;
  const DeserializationError parseError =
      deserializeJson(document, http.getStream());
  http.end();
  if (parseError) {
    error = Error::invalid_json;
    return false;
  }
  const char* stallId = document["stall_id"] | "";
  if (strcmp(stallId, kStallId) != 0 || !document["trigger"].is<bool>()) {
    error = Error::invalid_ack;
    return false;
  }
  const bool hasCount = document["count"].is<uint32_t>();
  const bool hasTime = document["lastLitAt"].is<uint64_t>() &&
                       document["lastLitAt"].as<uint64_t>() != 0;
  remoteCount_ = hasCount ? document["count"].as<uint32_t>() : 0;
  remoteAtMs_ = hasTime ? document["lastLitAt"].as<uint64_t>() : 0;
  if (!document["trigger"].as<bool>()) return true;

  const char* event = document["event"] | "";
  // A wave is the local direction, not evidence of remote support.
  if (strcmp(event, "wave") == 0) return true;
  Notice notice;
  if (!copyText(notice.remoteEvent, sizeof(notice.remoteEvent), event)) {
    error = Error::invalid_ack;
    return false;
  }
  const uint32_t now = millis();
  // Only a full repeated fingerprint can be suppressed, and only briefly.
  // Missing time/count NEVER blocks a true trigger; first true is not a baseline.
  const bool duplicate = seenTrigger_ && hasCount && hasTime &&
      remoteCount_ == lastTriggerCount_ && remoteAtMs_ == lastTriggerAtMs_ &&
      strcmp(event, lastTriggerEvent_) == 0 &&
      uint32_t(now - lastTriggerSeenMs_) < kDuplicateWindowMs;
  if (duplicate) return true;
  seenTrigger_ = hasCount && hasTime;
  lastTriggerCount_ = remoteCount_;
  lastTriggerAtMs_ = remoteAtMs_;
  lastTriggerSeenMs_ = now;
  copyText(lastTriggerEvent_, sizeof(lastTriggerEvent_), event);
  copyText(notice.remoteSpeech, sizeof(notice.remoteSpeech), document["speech"] | "");
  notice.type = NoticeType::remote;
  notice.remoteDelta = 1;
  notice.httpStatus = static_cast<int16_t>(status);
  emit(notice);
  return true;
}

bool EchoNetwork::sendOnsite(const Event& event, Notice& result) {
  // Safety boundary: caller checks this too, but an empty path can never POST.
  if (!onsitePath_[0]) return false;
  result.type = NoticeType::onsite_failed;
  copyText(result.eventId, sizeof(result.eventId), event.id);
  char url[sizeof(baseUrl_) + sizeof(onsitePath_)];
  snprintf(url, sizeof(url), "%s%s", baseUrl_, onsitePath_);
  AddressOverrideClient client(serverAddressSnapshot());
  HTTPClient http;
  if (!prepare(http, client, url)) {
    result.error = Error::transport;
    result.httpStatus = -1;
    return false;
  }
  http.addHeader("Content-Type", "application/json");
  if (token_[0]) {
    http.addHeader("Authorization", String("Bearer ") + token_);
  }
  StaticJsonDocument<512> payload;
  payload["stallId"] = kStallId;
  payload["event"] = "wave";
  payload["boost"] = 1.5;
  payload["device_id"] = "echo-b04-01";
  payload["event_id"] = event.id;
  payload["event_type"] = event.type;
  if (event.timestampMs > 0) payload["timestamp"] = event.timestampMs;
  else payload["timestamp"] = nullptr;
  String body;
  serializeJson(payload, body);
  // Once POST is attempted, a lost reply cannot distinguish failure from commit.
  // event_id is metadata only until the server implements real idempotency.
  result.type = NoticeType::onsite_uncertain;
  const int status = http.POST(body);
  result.httpStatus = static_cast<int16_t>(status);
  if (status < 200 || status >= 300) {
    result.error = status < 0 ? Error::transport : Error::http;
    if (status >= 400 && status < 500 && status != 408)
      result.type = NoticeType::onsite_failed;
    http.end();
    return false;
  }
  StaticJsonDocument<768> acknowledgement;
  const DeserializationError parseError =
      deserializeJson(acknowledgement, http.getStream());
  http.end();
  if (parseError) {
    result.error = Error::invalid_json;
    return false;
  }
  const char* acknowledgedStall = acknowledgement["stallId"] | "";
  const char* acknowledgedEvent = acknowledgement["event"] | "";
  if (!acknowledgement["ok"].is<bool>() ||
      !acknowledgement["ok"].as<bool>() ||
      strcmp(acknowledgedStall, kStallId) != 0 ||
      strcmp(acknowledgedEvent, "wave") != 0) {
    result.error = Error::invalid_ack;
    return false;
  }
  if (!acknowledgement["event_id"].isNull() &&
      strcmp(acknowledgement["event_id"] | "", event.id) != 0) {
    result.error = Error::invalid_ack;
    return false;
  }
  result.hasHeat = acknowledgement["heat"].is<float>();
  if (result.hasHeat) result.heat = acknowledgement["heat"].as<float>();
  // No onsite total is returned. The pulse count mixes wave + online actions.
  result.type = NoticeType::onsite_ok;
  return true;
}

void EchoNetwork::run() {
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin();  // Existing credentials only; this code never embeds credentials.
  uint32_t nextPoll = millis();
  uint32_t nextWifiRetry = nextPoll + kWifiRetryMs;
  uint32_t pollBackoff = kPollMs;
  uint32_t observedAddressVersion = 0;
  uint32_t reportedPauseGeneration = 0;
  bool wasPaused = false;
  bool hadWifi = false;
  int lastPendingSize = -1;

  for (;;) {
    uint32_t now = millis();
    uint32_t pauseGeneration = 0;
    if (synchronizePauseState(pauseGeneration)) {
      if (!wasPaused || pauseGeneration != reportedPauseGeneration) {
        wasPaused = true;
        reportedPauseGeneration = pauseGeneration;
        Notice notice;
        notice.type = NoticeType::paused;
        notice.pauseGeneration = pauseGeneration;
        emit(notice);
      }
      // Keep the Wi-Fi association and every queued event. No DNS/TLS/HTTP,
      // reconnect, or time synchronization is started while this task is paused.
      vTaskDelay(pdMS_TO_TICKS(50));
      continue;
    }
    if (wasPaused) {
      wasPaused = false;
      nextPoll = now;
      pollBackoff = kPollMs;
      linkNoticeSent_ = false;
    }
    uint32_t addressVersion = 0;
    const uint32_t address = serverAddressSnapshot(&addressVersion);
    if (addressVersion != observedAddressVersion) {
      observedAddressVersion = addressVersion;
      nextPoll = now;
      pollBackoff = kPollMs;
      linkNoticeSent_ = false;
      Serial.printf("[net] server address override=%s (RAM only; TLS host/CA unchanged)\n",
                    address ? IPAddress(address).toString().c_str() : "cleared");
    }
    if (!onsitePath_[0]) {
      const int count = static_cast<int>(uxQueueMessagesWaiting(events_));
      if (count != lastPendingSize) {
        Notice notice;
        notice.type = NoticeType::pending_endpoint;
        Event head;
        if (xQueuePeek(events_, &head, 0) == pdTRUE) {
          copyText(notice.eventId, sizeof(notice.eventId), head.id);
        }
        emit(notice);
        lastPendingSize = count;
      }
    }

    if (WiFi.status() != WL_CONNECTED) {
      linkState(false, Error::wifi, 0, kWifiRetryMs);
      hadWifi = false;
      if (due(now, nextWifiRetry)) {
        WiFi.reconnect();
        nextWifiRetry = now + kWifiRetryMs;
      }
      vTaskDelay(pdMS_TO_TICKS(50));
      continue;
    }
    if (!hadWifi) {
      hadWifi = true;
      configTime(0, 0, "pool.ntp.org", "time.nist.gov");
      nextPoll = now;
      pollBackoff = kPollMs;
    }

    // TLS certificate validity needs a real clock. Keep unsent events in RAM
    // while NTP catches up rather than dropping them as failed POST attempts.
    if (currentUtcMs() == 0) {
      linkState(false, Error::clock, 0, kPollMs);
      vTaskDelay(pdMS_TO_TICKS(50));
      continue;
    }

    bool polledSuccessfully = false;
    if (pauseRequested()) continue;
    if (due(now, nextPoll)) {
      int status;
      Error error;
      if (readRemote(status, error)) {
        polledSuccessfully = true;
        linkState(true, Error::none, status);
        pollBackoff = kPollMs;
        nextPoll = now + kPollMs;
      } else {
        linkState(false, error, status, pollBackoff);
        nextPoll = millis() + pollBackoff;
        pollBackoff = pollBackoff >= kMaxRetryMs / 2
                          ? kMaxRetryMs : pollBackoff * 2;
      }
    }

    // The server currently stores wave and online pulses in the same slot.
    // Poll before each POST to reduce (not eliminate) its overwrite race.
    // A pause arriving during GET must not be followed by a new POST.
    if (pauseRequested()) continue;
    if (onsitePath_[0] && polledSuccessfully &&
        WiFi.status() == WL_CONNECTED) {
      Event event;
      if (xQueuePeek(events_, &event, 0) == pdTRUE) {
        Notice result;
        const bool accepted = sendOnsite(event, result);
        // No automatic retry, including ambiguous transport/5xx/bad-body cases.
        // Only this worker removes entries; the main task appends new events.
        Event completed;
        xQueueReceive(events_, &completed, 0);
        result.retryInMs = 0;
        if (accepted) {
          ++confirmedCount_;
          linkState(true, Error::none, result.httpStatus);
        }
        emit(result);
      }
    }
    vTaskDelay(pdMS_TO_TICKS(25));
  }
}
