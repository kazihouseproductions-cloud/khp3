"""Offline tests only. No device access, API or installed pyzk needed."""
import tempfile
import unittest
from types import SimpleNamespace
from datetime import datetime, date, timedelta
from pathlib import Path
from collector import Spool, normalize, read_device, synchronize, INTERVAL, DHAKA

START = date(2025, 12, 2)
CONFIG = {"address": "invalid.example", "start": START.isoformat()}


def event(seconds=0):
    return SimpleNamespace(user_id="0012", timestamp=datetime(2025, 12, 2) + timedelta(seconds=seconds), punch=1, status=15)


class Tests(unittest.TestCase):
    def test_direction_and_timezone(self):
        self.assertEqual(INTERVAL, 300)
        self.assertIsNone(normalize(event(-1), START))
        pin, at, code = normalize(event(), START)
        self.assertEqual((pin, code), ("0012", 1))
        self.assertEqual(datetime.fromtimestamp(at / 1000, DHAKA).isoformat(), "2025-12-02T00:00:00+06:00")

    def test_read_only_disconnects_even_on_failure(self):
        calls = []

        class Connection:
            def get_attendance(self):
                calls.append("read")
                raise OSError()

            def disconnect(self):
                calls.append("close")

        factory = lambda *a, **kw: SimpleNamespace(connect=Connection)
        with self.assertRaises(OSError):
            read_device(CONFIG, factory)
        self.assertEqual(calls, ["read", "close"])

    def test_outage_restart_and_replay(self):
        with tempfile.TemporaryDirectory() as folder:
            file = Path(folder) / "queue"
            first = Spool(file)
            self.assertTrue(first.collect([event(n) for n in range(505)] + [event()], START))
            with self.assertRaises(ValueError):
                first.flush(lambda x: {}, "mayapur", 1234, False)
            first.db.close()
            q = Spool(file)
            calls = []

            def deliver(x):
                calls.append(x)
                return {"duplicates": len(x.get("rows", []))}

            self.assertEqual(q.flush(deliver, "mayapur", 1234, False, "test"), 505)
            self.assertEqual([len(x.get("rows", [])) for x in calls], [500, 5, 0])
            self.assertTrue(calls[-1]["complete"])
            self.assertEqual(calls[-1]["request"], "test")
            q.collect([event()], START)
            self.assertEqual(q.flush(deliver, "mayapur", 1235, False), 0)
            q.db.close()

    def test_incomplete_read_never_signals_success(self):
        q = Spool(":memory:")
        calls = []

        def send(x):
            calls.append(x)
            return {"accepted": len(x.get("rows", []))}

        self.assertFalse(synchronize("ogopogo", CONFIG, q, send, read=lambda _: [event(), None]))
        self.assertTrue(calls[-1]["failed"])
        self.assertFalse(calls[-1]["complete"])
        self.assertEqual(len(calls[0]["rows"]), 1)
        q.db.close()


if __name__ == "__main__":
    unittest.main()
