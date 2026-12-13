"""SchoolAuto: single-user loopback server. No portal client."""

import base64
import csv
import json
import os
import sqlite3
import sys
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import plan


class LocalServer(ThreadingHTTPServer):
    db: Path
    host: str


class Handler(BaseHTTPRequestHandler):
    server: LocalServer

    def log_message(self, format, *args):
        pass

    def reply(self, body, code=200, mime="application/json"):
        raw = (
            json.dumps(body, ensure_ascii=False) if mime == "application/json" else body
        ).encode()
        self.send_response(code)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'",
        )
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        if self.headers.get("Host") != self.server.host or self.path != "/":
            return self.reply({}, 404)
        self.reply(
            Path(__file__).with_name("index.html").read_text(encoding="utf-8"),
            mime="text/html",
        )

    def do_POST(self):
        host = self.server.host
        if (
            self.headers.get("Host") != host
            or self.headers.get("Origin") != "http://" + host
            or self.headers.get("X-SchoolAuto") != "1"
            or self.headers.get_content_type() != "application/json"
        ):
            return self.reply({}, 403)
        try:
            n = int(self.headers.get("Content-Length", "0"))
            plan.check(0 < n <= 16 * 1024 * 1024, "Размер запроса ограничен 16 МБ")
            d = json.loads(self.rfile.read(n))
            if self.path == "/state":
                result = plan.store(self.server.db)
            elif self.path == "/save":
                result = plan.store(self.server.db, d)
            elif self.path == "/preview":
                result = {"plans": plan.prepare(d["lessons"], d["items"])}
            elif self.path == "/csv":
                result = plan.parse(d["text"])
            elif self.path == "/book":
                from books import read_book

                result = read_book(
                    base64.b64decode(d["file"], validate=True),
                    d["sheet"],
                    d["group"],
                    d["subject"],
                )
                plan.validate(result, plan.ITEM)
            elif self.path == "/quit":
                self.reply({})
                threading.Thread(target=self.server.shutdown).start()
                return
            else:
                return self.reply({}, 404)
            self.reply(result)
        except (UnicodeError, KeyError, TypeError, csv.Error, json.JSONDecodeError):
            self.reply({"error": "Проверьте поля и кодировку UTF-8."}, 400)
        except ValueError as e:
            self.reply({"error": str(e)}, 400)
        except sqlite3.Error:
            self.reply(
                {
                    "error": "База недоступна. Закройте другие копии программы и проверьте права."
                },
                500,
            )
        except Exception:  # noqa: BLE001 — never expose file contents in errors
            self.reply(
                {"error": "Не удалось обработать данные. Проверьте формат файла."}, 400
            )


def main():
    test = "--test" in sys.argv
    folder = (
        Path(os.environ["SCHOOLAUTO_TEST"])
        if test
        else Path(os.getenv("LOCALAPPDATA", Path.home())) / "SchoolAuto"
    )
    folder.mkdir(exist_ok=True, parents=True)
    with LocalServer(("127.0.0.1", 0), Handler) as server:
        server.db = folder / "planner.db"
        server.host = f"127.0.0.1:{server.server_port}"
        url = "http://" + server.host + "/"
        print(url, flush=True)
        if not test:
            print("SchoolAuto | Ctrl+C = Stop", flush=True)
            if "--no-browser" not in sys.argv:
                webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
