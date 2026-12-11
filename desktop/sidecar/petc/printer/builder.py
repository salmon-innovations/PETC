"""Build the configured receipt-printer adapter."""
from __future__ import annotations

from .base import Printer


def build_printer_from_settings() -> Printer:
    from ..db.models import AppSetting
    from ..db.session import SessionLocal

    with SessionLocal() as session:
        values = {
            row.key: row.value or ""
            for row in session.query(AppSetting).filter(AppSetting.key.like("printer.%")).all()
        }
    try:
        baud_rate = int(values.get("printer.baud", "9600"))
    except ValueError:
        baud_rate = 9600
    return build_printer(values.get("printer.type", "mock"), values.get("printer.port", "COM1"), baud_rate)


def build_printer(kind: str, port: str = "COM1", baud_rate: int = 9600) -> Printer:
    normalized = (kind or "mock").strip().lower()
    if normalized == "serial_escpos":
        from .serial_escpos import SerialEscPosPrinter
        return SerialEscPosPrinter(port, baud_rate)
    if normalized == "mock":
        from .mock import MockPrinter
        return MockPrinter()
    raise ValueError(f"Unsupported PETC_PRINTER adapter: {kind}")
