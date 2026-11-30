#!/usr/bin/env python3
"""USB bridge for the Xiangji demo. Logs go to stdout; nothing is persisted."""

import argparse
import json
import math
import queue
import re
import ssl
import threading
import time
import urllib.error
import urllib.request
import uuid

import serial


# The published stall and the existing firmware use different identifiers.
# Only the computer maps them; every HTTP request/ACK uses the published stall.
SERVER_STALL = "stall-mx2l7wiz-9fn"
DEVICE_STALL = "stall-mushroom"
URL = "https://xiangjizhi.vercel.app/api/hardware-pulse?stall_id=" + SERVER_STALL
BRIDGE_VERSION = "0.6.3"
REMOTE_EVENTS = frozenset(("online_like", "like"))
LOCAL_ACK_EVENTS = frozenset(("offline_like", "wave"))
HTTP_TIMEOUT = 12
POLL_SECONDS = 2
ACK_SECONDS = 2
ACK_ATTEMPTS = 3  # Three total sends, always the same ID.
LOCAL_POST_ATTEMPTS = 3  # Same event_id; server-side idempotency prevents double heat.
LOCAL_RETRY_SECONDS = (0.6, 1.4)
PRINT_LOCK = threading.Lock()


def log(message):
    with PRINT_LOCK:
        print(message, flush=True)


def fields(line):
    return dict(re.findall(r"([A-Za-z_]+)=([^\s;]+)", line))


class BridgeError(RuntimeError):
    pass


class HttpError(BridgeError):
    def __init__(self, message, status=None):
        super().__init__(message)
        self.status = status


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None  # Never send this bridge's request to another URL.


class Bridge:
    def __init__(self, port, duration=None):
        self.port_name, self.duration = port, duration
        self.port = None
        self.reader = None
        self.write_lock = threading.Lock()
        self.state_lock = threading.Lock()
        self.reader_stop = threading.Event()
        self.ready = threading.Event()
        self.remote_ack = threading.Event()
        self.pending_remote_id = None
        self.fatal = None
        self.exiting = False
        self.mode_requested = False
        self.local_events = queue.Queue()
        self.seen_local = set()  # Reader owns this set; no POST replay in this run.
        self.attempted_local = set()
        self.session = uuid.uuid4().hex
        self.sequence = 0
        self.connected = False
        self.last_status = None
        self.last_heartbeat = 0.0
        self.last_fingerprint = None
        self.last_fingerprint_at = 0.0
        self.opener = urllib.request.build_opener(
            NoRedirect(), urllib.request.HTTPSHandler(context=ssl.create_default_context()))

    def check(self):
        with self.state_lock:
            failure = self.fatal
        if failure:
            raise BridgeError(failure)

    def fail(self, message):
        with self.state_lock:
            if self.fatal is None:
                self.fatal = message

    def send(self, payload):
        wire = (json.dumps(payload, ensure_ascii=True, separators=(",", ":"),
                           allow_nan=False) + "\n").encode("ascii")
        with self.write_lock:
            if self.port is None or not self.port.is_open:
                raise BridgeError("serial port is not open")
            if self.port.write(wire) != len(wire):
                raise BridgeError("short serial write; delivery is unconfirmed")

    def handle_line(self, line):
        data = fields(line)
        if line.startswith("[bridge]"):
            if data.get("ready") == "1":
                self.ready.set()
            if data.get("requested") == "0":
                if not self.exiting and self.mode_requested:
                    self.fail("board left bridge mode; stopping HTTP consumption")
        if line.startswith("[echo] starting") and self.ready.is_set() and not self.exiting:
            self.fail("board restarted; stopping HTTP consumption")
        if line.startswith("[bridge_remote_ack]") and data.get("duplicate") in ("0", "1"):
            with self.state_lock:
                if data.get("id") == self.pending_remote_id:
                    self.remote_ack.set()
        if (line.startswith("[local]") and data.get("transport") == "usb" and
                data.get("queued") == "1" and data.get("synchronized") == "0"):
            event_id = data.get("id", "")
            event_type = data.get("type", "")
            if event_id and len(event_id) < 80 and event_type and event_id not in self.seen_local:
                self.seen_local.add(event_id)
                self.local_events.put((event_id, event_type, int(time.time() * 1000)))
        log("[board] " + line)

    def read_serial(self):
        buffer = bytearray()
        try:
            while not self.reader_stop.is_set():
                chunk = self.port.read(min(4096, self.port.in_waiting or 1))
                if not chunk:
                    continue
                buffer.extend(chunk)
                while b"\n" in buffer:
                    line, _, remainder = buffer.partition(b"\n")
                    buffer = bytearray(remainder)
                    self.handle_line(line.rstrip(b"\r").decode("utf-8", errors="replace"))
                if len(buffer) > 16384:
                    self.fail("oversized/incomplete serial line; stopping HTTP consumption")
                    return
        except (serial.SerialException, OSError, BridgeError) as exc:
            if not self.reader_stop.is_set():
                self.fail("serial reader failed: " + str(exc))

    def status(self, connected=None):
        if connected is not None:
            self.connected = connected
        now = time.monotonic()
        if self.connected != self.last_status or now - self.last_heartbeat >= 10:
            self.send({"bridge_connected": self.connected})
            self.last_status, self.last_heartbeat = self.connected, now
            log("[bridge] api_connected=" + str(int(self.connected)))

    def request(self, method, payload=None):
        self.check()
        body = None if payload is None else json.dumps(payload, allow_nan=False).encode("utf-8")
        headers = {"Accept": "application/json", "User-Agent": "xiangji-echo-usb/" + BRIDGE_VERSION}
        if body is not None:
            headers["Content-Type"] = "application/json"
        request = urllib.request.Request(URL, data=body, headers=headers, method=method)
        try:
            with self.opener.open(request, timeout=HTTP_TIMEOUT) as response:
                status = response.status
                raw = response.read(65537)
                if len(raw) > 65536:
                    raise HttpError("response too large", status)
        except urllib.error.HTTPError as exc:
            status = exc.code
            exc.close()
            raise HttpError("HTTP " + str(status), status) from exc
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            raise HttpError(str(exc)) from exc
        try:
            data = json.loads(raw)
        except (ValueError, UnicodeError) as exc:
            raise HttpError("invalid JSON response", status) from exc
        if not isinstance(data, dict):
            raise HttpError("response must be a JSON object", status)
        return data

    def deliver_remote(self, count, timestamp, event):
        self.sequence += 1
        event_id = f"usb-{self.session}-{self.sequence}"
        payload = {"bridge_remote": event_id, "stall_id": DEVICE_STALL,
                   "count": count if count is not None else 0}
        log("[bridge_remote] id=" + event_id + " source=" + json.dumps(
            {"stall_id": SERVER_STALL, "count": count, "lastTriggeredAt": timestamp,
             "event": event}, ensure_ascii=True) +
            "; server counter is not a rice-grain count")
        with self.state_lock:
            self.pending_remote_id = event_id
            self.remote_ack.clear()
        try:
            for attempt in range(1, ACK_ATTEMPTS + 1):
                self.check()
                self.send(payload)
                log(f"[bridge_remote] id={event_id} USB_send={attempt}/{ACK_ATTEMPTS}")
                deadline = time.monotonic() + ACK_SECONDS
                while time.monotonic() < deadline:
                    self.check()
                    if self.remote_ack.wait(min(0.05, max(0, deadline - time.monotonic()))):
                        log(f"[bridge_remote] id={event_id} board_ack=1; physical feedback is separate")
                        return
                    self.status()
            self.status(False)
            raise BridgeError(f"remote {event_id} consumed but no board ACK after 3 sends; "
                              "STOPPING GET; delivery remains unconfirmed")
        finally:
            with self.state_lock:
                self.pending_remote_id = None

    def poll_remote(self):
        data = self.request("GET")
        if data.get("stall_id") != SERVER_STALL or type(data.get("trigger")) is not bool:
            raise HttpError("GET stall/trigger validation failed")
        self.status(True)
        if not data["trigger"]:
            return
        count = data.get("count")
        count = count if type(count) is int and count >= 0 else None
        timestamp = data.get("lastTriggeredAt")
        if type(timestamp) is not int or timestamp <= 0:
            timestamp = data.get("lastLitAt")
        timestamp = timestamp if type(timestamp) is int and timestamp > 0 else None
        event = data.get("event", "")
        event = event if isinstance(event, str) else ""
        log("[bridge_get] trigger=true " + json.dumps(
            {"count": count, "lastTriggeredAt": timestamp, "event": event}, ensure_ascii=True))
        if event not in REMOTE_EVENTS:
            log("[bridge_get] non-support event ignored; no remote feedback generated")
            return
        fingerprint = (count, timestamp, event) if count is not None and timestamp is not None else None
        now = time.monotonic()
        if (fingerprint is not None and fingerprint == self.last_fingerprint and
                now - self.last_fingerprint_at < 10):
            log("[bridge_get] repeated complete fingerprint suppressed within 10 seconds")
            return
        # First true trigger is delivered too; it may be historical pending
        # support, so the source timestamp above must be checked in the demo.
        self.deliver_remote(count, timestamp, event)
        self.last_fingerprint, self.last_fingerprint_at = fingerprint, now

    def post_one_local(self):
        try:
            event_id, event_type, timestamp = self.local_events.get_nowait()
        except queue.Empty:
            return
        if event_id in self.attempted_local:
            return
        # Prevent queue re-entry; bounded retries below reuse this same event_id.
        self.attempted_local.add(event_id)
        # The board still emits its historical local "wave" type, while the
        # public protocol uses the canonical offline_like event.
        payload = {"event": "offline_like", "boost": 1.5, "stall_id": SERVER_STALL,
                   "stallId": SERVER_STALL,
                   "event_id": event_id, "event_type": event_type, "timestamp": timestamp}
        ack = {"bridge_ack": event_id, "ok": False}
        for attempt in range(1, LOCAL_POST_ATTEMPTS + 1):
            try:
                data = self.request("POST", payload)
                valid = (data.get("ok") is True and data.get("stallId") == SERVER_STALL and
                         isinstance(data.get("event"), str) and
                         data.get("event") in LOCAL_ACK_EVENTS and
                         data.get("event_id") == event_id)
                if not valid:
                    raise HttpError("POST acknowledgement validation failed")
                ack["ok"] = True
                heat = data.get("heat")
                if type(heat) in (int, float) and math.isfinite(heat):
                    ack["heat"] = heat
                log(f"[bridge_post] id={event_id} accepted=1 stall={SERVER_STALL} "
                    f"event={data['event']} duplicate={int(bool(data.get('duplicate')))} "
                    f"heat={ack.get('heat')} attempt={attempt}/{LOCAL_POST_ATTEMPTS} "
                    f"latency_ms={max(0, int(time.time() * 1000) - timestamp)}; no remote event generated")
                self.status(True)
                break
            except HttpError as exc:
                retryable = (exc.status is None or exc.status in (408, 425, 429) or
                             (exc.status is not None and exc.status >= 500))
                will_retry = retryable and attempt < LOCAL_POST_ATTEMPTS
                outcome = "unknown" if retryable else "rejected"
                log(f"[bridge_post] id={event_id} accepted=0 outcome={outcome} "
                    f"retry={int(will_retry)} attempt={attempt}/{LOCAL_POST_ATTEMPTS} error={exc}")
                if not will_retry:
                    self.status(False)
                    break
                time.sleep(LOCAL_RETRY_SECONDS[min(attempt - 1, len(LOCAL_RETRY_SECONDS) - 1)])
        self.send(ack)  # The board only marks synchronized after a confirmed server response.

    def run(self):
        try:
            log(f"[binding] bridge_version={BRIDGE_VERSION} server_stall={SERVER_STALL} device_stall={DEVICE_STALL} "
                f"port={self.port_name}; computer Internet + USB, firmware unchanged")
            self.port = serial.Serial(port=None, baudrate=115200, timeout=0.1, write_timeout=1)
            self.port.dtr = False
            self.port.rts = False
            self.port.port = self.port_name
            self.port.open()
            self.port.reset_input_buffer()
            self.reader = threading.Thread(target=self.read_serial, name="echo-usb-reader", daemon=True)
            self.reader.start()
            self.mode_requested = True
            self.send({"bridge_mode": True})
            log("[bridge] waiting for [bridge] ready=1; no HTTP requests before confirmation")
            deadline = time.monotonic() + 20
            while not self.ready.wait(0.05):
                self.check()
                if time.monotonic() >= deadline:
                    raise BridgeError("board pause was not confirmed within 20s; HTTP never started")
            self.check()
            log("[bridge] board Wi-Fi pause confirmed; beginning fixed-endpoint HTTPS bridge")
            self.status(False)
            end = None if self.duration is None else time.monotonic() + self.duration
            next_poll = time.monotonic()
            while end is None or time.monotonic() < end:
                self.check()
                self.status()
                # Upload a queued local like immediately; it must not wait for the
                # next successful online poll. All HTTP remains serial, and
                # each local ID is still submitted at most once.
                self.post_one_local()
                if time.monotonic() >= next_poll:
                    next_poll = time.monotonic() + POLL_SECONDS
                    try:
                        self.poll_remote()  # A consumed remote must be ACKed first.
                    except HttpError as exc:
                        log(f"[bridge_get] failed error={exc}; local upload remains independent")
                        self.status(False)
                time.sleep(0.025)
        finally:
            # USB is the demo transport. Never restore the firmware's old Wi-Fi
            # endpoint automatically: it belongs to a different, historical stall.
            self.exiting = True
            if self.mode_requested and self.port is not None and self.port.is_open:
                try:
                    self.send({"bridge_connected": False})
                    log("[bridge] HTTP stopped; offline status sent; no automatic Wi-Fi fallback")
                except (serial.SerialException, OSError, BridgeError) as exc:
                    log(f"[bridge] offline status delivery unconfirmed: {exc}")
            self.reader_stop.set()
            if self.reader is not None:
                self.reader.join(timeout=0.5)
            if self.port is not None:
                self.port.close()
            if not self.local_events.empty():
                log(f"[bridge] exit with {self.local_events.qsize()} unsent local events in RAM")


def positive_seconds(value):
    number = float(value)
    if not math.isfinite(number) or number <= 0:
        raise argparse.ArgumentTypeError("duration must be a positive number of seconds")
    return number


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", default="COM21")
    parser.add_argument("--duration", type=positive_seconds, default=None,
                        help="active seconds after board ready; default runs until Ctrl+C")
    args = parser.parse_args()
    try:
        Bridge(args.port, args.duration).run()
    except KeyboardInterrupt:
        log("[bridge] stopped by user")
        return 130
    except (BridgeError, serial.SerialException, OSError) as exc:
        log("[bridge] ERROR: " + str(exc))
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
