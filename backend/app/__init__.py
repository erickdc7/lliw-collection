"""
API de Lliw Collection (ver main.py).

Ajustes de red que deben correr antes de cualquier conexión TLS; al estar aquí, se aplican una sola vez y
antes que cualquier módulo de `app` (main, tryon, openai_tryon).
"""

import os

# Con SSLKEYLOGFILE definido, el OpenSSL de Python en Windows se cae ("OPENSSL_Uplink ... no
# OPENSSL_Applink"). No lo necesitamos.
os.environ.pop("SSLKEYLOGFILE", None)

try:  # Usa los certificados del sistema (antivirus o proxies con TLS propio).
    import truststore

    truststore.inject_into_ssl()
except ImportError:  # pragma: no cover
    pass
