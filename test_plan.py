import tempfile
import unittest
from pathlib import Path

import plan

lesson = {
    "date": "2031-02-10",
    "time": "10:00",
    "group": "7-А",
    "subject": "Физика",
    "topic": "Сила",
    "due": "2031-02-12",
}
item = {
    "group": "7-А",
    "subject": "Физика",
    "topic": "сила",
    "kind": "ЦДЗ",
    "title": "Тест",
    "url": "",
}


class Test(unittest.TestCase):
    def test_scope(self):
        data = [
            item,
            dict(item, group="7-Б"),
            dict(item, subject="Химия"),
            dict(item, topic="Сила трения"),
        ]
        self.assertEqual(plan.match(lesson, data), [item])

    def test_batch(self):
        data = plan.prepare([lesson], [item, dict(item, title="Другой")])[0]
        self.assertIn("ЦДЗ", data["conflicts"])
        self.assertFalse(data["text"])
        self.assertIn("Тест", plan.prepare([lesson], [item])[0]["text"])

    def test_invalid(self):
        for bad in [
            dict(lesson, due="2020-01-01"),
            dict(lesson, time="25:00"),
            dict(lesson, topic="=bad"),
        ]:
            with self.assertRaises(ValueError):
                plan.prepare([bad], [])
        with self.assertRaises(ValueError):
            plan.prepare([lesson, lesson], [])
        with self.assertRaises(ValueError):
            plan.prepare([lesson], [dict(item, url="javascript:alert()")])
        with self.assertRaises(ValueError):
            plan.prepare([lesson], [dict(item, kind="ЦОК", url="https://example.org/")])

    def test_persistence(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "unit.db"
            data = {"rev": 0, "lessons": [lesson], "items": [item]}
            plan.store(path, data)
            self.assertEqual(plan.store(path)["lessons"], [lesson])
            with self.assertRaises(ValueError):
                plan.store(path, data)

    def test_csv(self):
        text = "date;time;group;subject;topic;due\n" + ";".join(lesson.values())
        self.assertEqual(plan.parse(text), [lesson])
        with self.assertRaises(ValueError):
            plan.parse("wrong")
