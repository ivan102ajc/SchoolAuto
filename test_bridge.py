import json
import tempfile
import threading
import unittest
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from app import Handler, LocalServer
from test_plan import lesson


class BridgeTest(unittest.TestCase):
    def test_pair_transfer_review_and_no_replay(self):
        with (
            tempfile.TemporaryDirectory() as tmp,
            LocalServer(("127.0.0.1", 0), Handler) as server,
        ):
            server.host = f"127.0.0.1:{server.server_port}"
            server.db = Path(tmp) / "test.db"
            url = "http://" + server.host
            worker = threading.Thread(target=server.serve_forever)
            worker.start()

            def post(path, body, origin=url):
                req = Request(
                    url + path,
                    data=json.dumps(body).encode(),
                    headers={
                        "Origin": origin,
                        "Content-Type": "application/json",
                        "X-SchoolAuto": "1",
                    },
                )
                with urlopen(req, timeout=5) as r:
                    return json.load(r)

            origin = "chrome-extension://" + "a" * 32
            try:
                code = post("/bridge/pair", {})["code"]
                batch = {"code": code, "rows": [lesson]}
                with self.assertRaises(HTTPError) as wrong:
                    post("/bridge/push", batch, "https://evil.example")
                self.assertEqual(wrong.exception.code, 403)
                wrong.exception.close()
                with self.assertRaises(HTTPError) as invalid:
                    post(
                        "/bridge/push",
                        dict(batch, rows=[dict(lesson, due="2000-01-01")]),
                        origin,
                    )
                self.assertEqual(invalid.exception.code, 400)
                invalid.exception.close()
                self.assertEqual(post("/bridge/push", batch, origin), {"count": 1})
                self.assertEqual(post("/state", {})["lessons"], [])
                self.assertEqual(
                    post("/bridge/inbox", {"code": code})["rows"], [lesson]
                )
                with self.assertRaises(HTTPError) as replay:
                    post("/bridge/push", batch, origin)
                self.assertEqual(replay.exception.code, 409)
                replay.exception.close()
                self.assertEqual(post("/bridge/inbox", {"code": code})["rows"], [])
            finally:
                server.shutdown()
                worker.join()
