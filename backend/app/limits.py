"""
Topes de uso de la IA de pago, para que nadie gaste el saldo de OpenAI.

La web es pública: sin topes, cualquiera podría pedir pruebas hasta acabar los créditos. Se cuentan en
memoria por día (hora de Lima) en total y por visitante (IP). Si el servidor se reinicia, la cuenta vuelve
a cero; con los topes bajos eso no importa. Pasado un tope, la prueba se hace con el modelo gratuito.
"""

from __future__ import annotations

import os
import threading
import time
from datetime import datetime, timedelta, timezone

# Perú no cambia de hora: UTC−5 todo el año (y así no hace falta la base de zonas horarias en Windows).
LIMA = timezone(timedelta(hours=-5))


def _int(name: str, default: int) -> int:
    try:
        return max(0, int(os.getenv(name, default)))
    except ValueError:
        return default


class DailyLimits:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._day = ""
        self._total = 0
        self._by_ip: dict[str, int] = {}
        #: Hasta cuándo no se usa OpenAI (sin saldo o clave rechazada): no tiene sentido insistir.
        self._paused_until = 0.0

    def _roll(self) -> None:
        today = datetime.now(LIMA).strftime("%Y-%m-%d")
        if today != self._day:
            self._day, self._total, self._by_ip = today, 0, {}

    def take(self, ip: str) -> bool:
        """Reserva una prueba de pago; False si hoy ya no quedan (en total o para esta IP)."""
        with self._lock:
            if time.monotonic() < self._paused_until:
                return False
            self._roll()
            if self._total >= _int("OPENAI_DAILY_LIMIT", 20) or self._by_ip.get(ip, 0) >= _int("OPENAI_PER_IP_LIMIT", 6):
                return False
            self._total += 1
            self._by_ip[ip] = self._by_ip.get(ip, 0) + 1
            return True

    def give_back(self, ip: str) -> None:
        """Devuelve la reserva si OpenAI falló (no cobró)."""
        with self._lock:
            self._roll()
            self._total = max(0, self._total - 1)
            if self._by_ip.get(ip):
                self._by_ip[ip] -= 1

    def pause(self, seconds: float) -> None:
        with self._lock:
            self._paused_until = time.monotonic() + seconds

    def status(self) -> dict:
        with self._lock:
            self._roll()
            return {
                "used_today": self._total,
                "daily_limit": _int("OPENAI_DAILY_LIMIT", 20),
                "paused": time.monotonic() < self._paused_until,
            }


LIMITS = DailyLimits()
