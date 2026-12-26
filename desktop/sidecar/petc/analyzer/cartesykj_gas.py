"""CARTESYKJ MQ-550 automotive gas analyzer adapter.

Protocol recovered from a physical MQ-550 on 2026-08-05.

Serial configuration: 9600 baud, 8 data bits, no parity, 1 stop bit.

The analyzer is queried with a single ``0x03`` byte. Older firmware returns a
17-byte measurement response: ``ACK`` (``0x06``), seven unsigned big-endian
16-bit measurements, and an unsigned big-endian 16-bit checksum. The physical
MQ-550 deployed at Marilao returns the extended 19-byte form, with an oil
temperature word immediately before lambda. ``0x15`` is returned when the
analyzer is busy or cannot satisfy the request.

The tested MQ-550 accepts one measurement transaction per serial connection.
Keeping the connection open and sending another request produces ``0x15``
indefinitely, so every test starts with a fresh connection and sends exactly
one request.
"""
from __future__ import annotations

from dataclasses import replace
import logging
import math
import threading
import time
import uuid

from .base import AnalyzerConnectionError, AnalyzerResult, AnalyzerTimeoutError, FuelType, GasReading
from .serial_base import SerialAnalyzer

logger = logging.getLogger(__name__)

# Single-byte commands recovered from Carteskyj MQ-550 v2.1.exe (SendCommand).
PUMP_ON_COMMAND = b"\x01"
PUMP_OFF_COMMAND = b"\x02"
CURRENT_ANALYSIS_REQUEST = b"\x03"
ACK = 0x06
BUSY = 0x15
LEGACY_FRAME_LENGTH = 17
EXTENDED_FRAME_LENGTH = 19
MEASUREMENT_FRAME_LENGTHS = (EXTENDED_FRAME_LENGTH, LEGACY_FRAME_LENGTH)
PORT_RESET_DELAY_SECONDS = 0.25
# The vendor program treats an MQ-550 reading as a one-shot exchange on a
# freshly opened port.  A busy byte or a lost first command must therefore be
# retried by opening a *new* connection, not by repeatedly writing 0x03 to the
# connection that just failed.
RESPONSE_TIMEOUT_SECONDS = 2.0
MAX_TRANSACTION_ATTEMPTS = 3
LIVE_REFRESH_DELAY_SECONDS = 0.1


def measurement_checksum(values: tuple[int, ...]) -> int:
    """Return the checksum used by a verified MQ-550 measurement frame."""
    return (ACK + sum(values)) & 0xFFFF


def parse_measurement_frame(frame: bytes) -> GasReading | None:
    """Decode one complete legacy or extended MQ-550 measurement frame."""
    if len(frame) not in MEASUREMENT_FRAME_LENGTHS or frame[0] != ACK:
        return None

    measurement_word_count = 8 if len(frame) == EXTENDED_FRAME_LENGTH else 7
    values = tuple(
        int.from_bytes(frame[offset : offset + 2], "big")
        for offset in range(1, 1 + (measurement_word_count * 2), 2)
    )
    checksum_offset = 1 + (measurement_word_count * 2)
    received_checksum = int.from_bytes(frame[checksum_offset : checksum_offset + 2], "big")
    if received_checksum != measurement_checksum(values):
        return None

    if measurement_word_count == 8:
        hc_raw, co_raw, co2_raw, o2_raw, no_raw, rpm_raw, oil_temp_raw, lambda_raw = values
        oil_temp_c: float | None = float(oil_temp_raw)
    else:
        hc_raw, co_raw, co2_raw, o2_raw, no_raw, rpm_raw, lambda_raw = values
        oil_temp_c = None

    return GasReading(
        co_pct=co_raw / 100.0,
        hc_ppm=float(hc_raw),
        co2_pct=co2_raw / 100.0,
        o2_pct=o2_raw / 100.0,
        lambda_value=lambda_raw / 100.0,
        no_ppm=float(no_raw),
        rpm=rpm_raw,
        oil_temp_c=oil_temp_c,
    )


def iter_measurement_frames(raw: bytes):
    """Yield checksum-valid MQ-550 measurement frames from a raw buffer."""
    for start in range(len(raw)):
        if raw[start] != ACK:
            continue
        for frame_length in MEASUREMENT_FRAME_LENGTHS:
            frame = raw[start : start + frame_length]
            if parse_measurement_frame(frame) is None:
                continue
            yield frame
            break


class CartesykjGasAnalyzer(SerialAnalyzer):
    """Polled adapter for the CARTESYKJ MQ-550 gas analyzer."""

    def __init__(self, *, port: str, serial_no: str = "", **kwargs) -> None:
        kwargs.update(baud_rate=9600, data_bits=8, parity="N", stop_bits=1)
        super().__init__(port=port, **kwargs)
        self._configured_serial_no = serial_no.strip()
        self._protocol_lock = threading.Lock()
        self._transaction_lock = threading.RLock()
        self._test_active = False
        self._active_token: str | None = None
        self._consecutive_failures = 0
        self._transaction_generation = 0
        self._response_timer: threading.Timer | None = None
        self._next_transaction_timer: threading.Timer | None = None
        self._latest_live: dict[str, AnalyzerResult] = {}
        # A disconnected probe can make the MQ-550 emit lambda=0 in its next
        # frame. Keep the most recent valid in-test lambda solely for the
        # stopped-result snapshot; live frames remain unmodified for operators.
        self._last_valid_lambdas: dict[str, float] = {}
        self._terminal_errors: dict[str, str] = {}
        self._pump_started = False
        self._last_response_bytes = b""

    def start_test(self, fuel_type: FuelType | None = None) -> str:
        """Start one MQ-550 transaction on a freshly opened serial port."""
        with self._transaction_lock:
            self._stop_polling()
            token = str(uuid.uuid4())
            with self._lock:
                self._pending[token] = threading.Event()
            self._active_token = token
            self._consecutive_failures = 0
            self._terminal_errors.pop(token, None)
            self._last_valid_lambdas.pop(token, None)
            self._pump_started = False
            self._last_response_bytes = b""
            self._start_transaction(token)
            return token

    def start_command(self) -> bytes | None:
        with self._protocol_lock:
            self._test_active = True
        return CURRENT_ANALYSIS_REQUEST

    def poll_command(self) -> bytes | None:
        # start_command() sends the sole request for this connection. Repeating
        # it makes the physical MQ-550 answer 0x15 until the port is reopened.
        return None

    def parse_frame(self, raw: bytes) -> AnalyzerResult | None:
        with self._protocol_lock:
            if not self._test_active:
                return None
            self._last_response_bytes = raw[-64:]

        for frame in iter_measurement_frames(raw):
            reading = parse_measurement_frame(frame)
            if reading is None:
                continue
            return AnalyzerResult(
                fuel_type=FuelType.GAS,
                reading=reading,
                raw_bytes=frame,
                serial_no=self._configured_serial_no,
                pass_fail=None,
            )
        # A valid frame wins if the buffer also includes an earlier busy byte.
        # Only a buffer without a valid frame is an unsuccessful transaction.
        if BUSY in raw:
            self._fail_active_transaction_soon()
        return None

    def _deliver(self, result: AnalyzerResult) -> None:
        """Show every frame live and retain the latest verified MQ-550 frame.

        LTO/LTMS confirmed that RPM is informational for this gas upload path.
        Keep the analyzer's actual RPM value, including zero, together with the
        mandatory gas measurements. The stopped result retains the latest
        non-zero lambda observed in this session if probe removal produces a
        subsequent lambda=0 frame.
        """
        with self._lock:
            for token, event in self._pending.items():
                lambda_value = result.reading.lambda_value
                if math.isfinite(lambda_value) and lambda_value > 0:
                    self._last_valid_lambdas[token] = lambda_value
                self._latest_live[token] = result
                self._results[token] = result
                event.set()
                break
            else:
                return
        self._cancel_response_timer()
        with self._protocol_lock:
            self._consecutive_failures = 0
        self._schedule_next_transaction(token, LIVE_REFRESH_DELAY_SECONDS)

    def read_result(self, session_token: str) -> AnalyzerResult:
        # The renderer calls this when Stop Machine is pressed.  A captured
        # frame is final even if a transport state change occurs immediately
        # afterward; do not require a still-open COM port to return it.
        with self._lock:
            error = self._terminal_errors.get(session_token)
            if error is not None:
                raise AnalyzerTimeoutError(error)
            result = self._results.pop(session_token, None)
            if result is not None:
                self._pending.pop(session_token, None)
                self._latest_live.pop(session_token, None)
                last_valid_lambda = self._last_valid_lambdas.pop(session_token, None)
                if (
                    last_valid_lambda is not None
                    and (not math.isfinite(result.reading.lambda_value) or result.reading.lambda_value <= 0)
                ):
                    result = replace(
                        result,
                        reading=replace(result.reading, lambda_value=last_valid_lambda),
                    )
        if result is not None:
            self.stop_acquisition()
            return result
        try:
            return super().read_result(session_token)
        finally:
            self.stop_acquisition()

    def abort_test(self, session_token: str) -> None:
        super().abort_test(session_token)
        with self._lock:
            self._latest_live.pop(session_token, None)
            self._last_valid_lambdas.pop(session_token, None)
            self._terminal_errors.pop(session_token, None)
        self.stop_acquisition()

    def live_result(self, session_token: str) -> AnalyzerResult | None:
        with self._lock:
            return self._latest_live.get(session_token)

    def acquisition_error(self, session_token: str) -> str | None:
        with self._lock:
            return self._terminal_errors.get(session_token)

    def stop_acquisition(self) -> bool:
        """Stop live MQ-550 polling, send Pump Off (0x02), and leave COM open."""
        self._stop_polling()
        return self.stop_pump()

    def stop_pump(self) -> bool:
        """Send the MQ-550 Pump Off command (0x02) on a fresh serial connection.

        The physical MQ-550 accepts one command per open COM session; sending a
        second byte on the same connection returns 0x15 (busy).  Reopening the
        port before writing 0x02 stops the pump without touching the physical
        STOP button while keeping the COM port open for the next test.
        """
        with self._transaction_lock:
            try:
                # A live measurement transaction intentionally closes and
                # reopens COM3 for each request. Stop can therefore arrive in
                # the short gap where there is no open handle. Always establish
                # a fresh connection for 0x02 instead of silently skipping it.
                super().disconnect()
                time.sleep(PORT_RESET_DELAY_SECONDS)
                super().connect()
                if self._serial is None:
                    return False
                self._serial.reset_input_buffer()
                self._serial.write(PUMP_OFF_COMMAND)
                self._serial.flush()
                logger.info("MQ-550 Pump Off command sent on %s", self._port)
                return True
            except Exception as exc:
                logger.warning(
                    "Failed to send MQ-550 pump-off command on %s: %s",
                    self._port,
                    exc,
                )
                return False

    def disconnect(self) -> None:
        self._stop_polling()
        super().disconnect()

    def _stop_polling(self) -> None:
        self._cancel_timers()
        with self._protocol_lock:
            self._test_active = False
            self._active_token = None
            self._pump_started = False

    def _start_transaction(self, token: str, *, background: bool = False) -> None:
        """Start one fresh-connection transaction outside the read thread."""
        with self._transaction_lock:
            with self._protocol_lock:
                if not self._test_active and self._active_token != token:
                    return
                self._transaction_generation += 1
                generation = self._transaction_generation
            try:
                self._open_fresh_connection_and_request()
            except AnalyzerConnectionError:
                if not background:
                    raise
                self._record_transaction_failure(token, generation)
                return
            self._arm_response_timeout(token, generation)

    def _open_fresh_connection_and_request(self) -> None:
        """Prime the pump once, then request one MQ-550 measurement."""
        if not self._pump_started:
            self._open_fresh_connection()
            self._serial.write(PUMP_ON_COMMAND)
            self._serial.flush()
            self._pump_started = True
            logger.info("MQ-550 Pump On command sent on %s", self._port)

        self._open_fresh_connection()
        self._last_response_bytes = b""
        # The reader thread is already running after connect().  Mark the
        # transaction active before the request is written so an immediate
        # 17-byte response cannot be discarded as an inactive frame.
        with self._protocol_lock:
            self._test_active = True
        self._serial.write(CURRENT_ANALYSIS_REQUEST)
        # This matches the working VB6/DETCIT transaction.  Without flush(),
        # Windows can defer the one-byte request while the UI is already
        # polling /live, leaving it in Sampling with no frame to display.
        self._serial.flush()

    def _open_fresh_connection(self) -> None:
        """Open a new MQ-550 serial transaction, ready for exactly one command."""
        # Call the serial base directly: this is an internal retry and must not
        # clear the active test or discard its pending session.
        super().disconnect()
        time.sleep(PORT_RESET_DELAY_SECONDS)
        super().connect()
        if self._serial is None:
            raise RuntimeError("MQ-550 serial connection was not created")
        self._serial.reset_input_buffer()

    def _fail_active_transaction_soon(self) -> None:
        with self._protocol_lock:
            token = self._active_token
        if token is not None:
            self._cancel_response_timer()
            timer = threading.Timer(0, self._record_transaction_failure, args=(token, self._transaction_generation))
            timer.daemon = True
            self._next_transaction_timer = timer
            timer.start()

    def _arm_response_timeout(self, token: str, generation: int) -> None:
        self._cancel_response_timer()
        timer = threading.Timer(RESPONSE_TIMEOUT_SECONDS, self._record_transaction_failure, args=(token, generation))
        timer.daemon = True
        self._response_timer = timer
        timer.start()

    def _schedule_next_transaction(self, token: str, delay: float) -> None:
        self._cancel_next_transaction_timer()
        timer = threading.Timer(delay, self._start_transaction, args=(token,), kwargs={"background": True})
        timer.daemon = True
        self._next_transaction_timer = timer
        timer.start()

    def _cancel_response_timer(self) -> None:
        timer = self._response_timer
        self._response_timer = None
        if timer is not None:
            timer.cancel()

    def _cancel_next_transaction_timer(self) -> None:
        timer = self._next_transaction_timer
        self._next_transaction_timer = None
        if timer is not None:
            timer.cancel()

    def _cancel_timers(self) -> None:
        self._cancel_response_timer()
        self._cancel_next_transaction_timer()

    def _record_transaction_failure(self, token: str, generation: int) -> None:
        """Retry a missing/busy frame, or fail the active test after three misses."""
        with self._transaction_lock:
            with self._protocol_lock:
                active = (
                    self._test_active
                    and self._active_token == token
                    and self._transaction_generation == generation
                )
            if not active:
                return
            with self._protocol_lock:
                self._consecutive_failures += 1
                failures = self._consecutive_failures
            if failures >= MAX_TRANSACTION_ATTEMPTS:
                response = self._last_response_bytes.hex(" ") or "no bytes received"
                logger.warning(
                    "MQ-550 did not provide a valid frame on %s after %d attempts; last response: %s",
                    self._port,
                    failures,
                    response,
                )
                message = (
                    "MQ-550 did not return a valid measurement after three fresh COM port attempts. "
                    "Check the analyzer and start a new test."
                )
                with self._lock:
                    self._terminal_errors[token] = message
                    self._pending.pop(token, None)
                    self._results.pop(token, None)
                    self._latest_live.pop(token, None)
                    self._last_valid_lambdas.pop(token, None)
                self._stop_polling()
                return
            self._start_transaction(token, background=True)
