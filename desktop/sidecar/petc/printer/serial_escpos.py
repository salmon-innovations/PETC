"""ESC/POS receipt printer connected through a Windows serial (COM) port."""
from __future__ import annotations

from datetime import timezone

import serial

from .base import Printer, PrinterError, PrinterOfflineError, ReceiptData


class SerialEscPosPrinter(Printer):
    """Minimal, dependency-free adapter for serial thermal receipt printers.

    The printer is opened only for the status probe or a print job so a cable
    unplug/replug does not require restarting PETC Desktop.
    """

    def __init__(self, port: str, baud_rate: int = 9600) -> None:
        self.port = port.strip()
        self.baud_rate = baud_rate

    def _open(self) -> serial.Serial:
        if not self.port:
            raise PrinterOfflineError("Thermal printer COM port is not configured")
        try:
            return serial.Serial(self.port, self.baud_rate, timeout=2, write_timeout=5)
        except serial.SerialException as exc:
            raise PrinterOfflineError(
                f"Thermal printer on {self.port} is unavailable"
            ) from exc

    def print_receipt(self, data: ReceiptData, copies: int = 2) -> None:
        if copies < 1:
            raise PrinterError("At least one receipt copy is required")
        printed_at = data.printed_at.astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
        result = "PASS" if data.pass_fail else "FAIL"
        lines = [
            data.center_name,
            "EMISSION TEST RECEIPT",
            f"Test: {data.test_id}",
            f"Plate: {data.plate_number}",
            f"Vehicle: {data.vehicle_make} {data.vehicle_model} {data.year}",
            f"Fuel: {data.fuel_type}",
            f"Result: {result}",
            f"Operator: {data.operator_name}",
            f"Printed: {printed_at}",
        ]
        if data.certificate_no:
            lines.append(f"Certificate: {data.certificate_no}")
        payload = "\n".join(lines).encode("cp437", errors="replace")
        # Initialize, print, advance five lines, and issue a full cut command.
        job = b"\x1b@" + payload + b"\n\n\n\n\n\x1dV\x00"
        with self._open() as connection:
            for _ in range(copies):
                connection.write(job)
            connection.flush()

    def check_status(self) -> dict:
        try:
            with self._open():
                return {"online": True, "paper_ok": True}
        except PrinterOfflineError:
            return {"online": False, "paper_ok": False}

    @property
    def printer_type(self) -> str:
        return "serial_escpos"
