#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Запуск локального HTTP-сервера для Pyramid (Telegram Mini App)."""

import os
import sys
import webbrowser
import threading
from http.server import HTTPServer, SimpleHTTPRequestHandler

PORT = 8080
DIR = os.path.dirname(os.path.abspath(__file__))


def open_browser():
    webbrowser.open(f"http://localhost:{PORT}")


class QuietHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIR, **kwargs)

    def log_message(self, format, *args):
        pass  # без логов в консоль


def main():
    os.chdir(DIR)
    server = HTTPServer(("", PORT), QuietHandler)
    print(f"\n  Pyramid — http://localhost:{PORT}\n  Остановка: Ctrl+C\n")
    threading.Timer(1.0, open_browser).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n  Выход.")
        server.shutdown()
        sys.exit(0)


if __name__ == "__main__":
    main()
