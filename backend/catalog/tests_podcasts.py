from django.test import SimpleTestCase

from .podcasts import _duration


class PodcastDurationTests(SimpleTestCase):
    def test_accepts_seconds_and_clocks(self):
        self.assertEqual(_duration("1755"), 1755)
        self.assertEqual(_duration("29:15"), 1755)
        self.assertEqual(_duration("1:02:03"), 3723)

    def test_ignores_missing_or_garbage(self):
        self.assertEqual(_duration(""), 0)
        self.assertEqual(_duration("n/a"), 0)
