"""The Claude Code reader's background tasks: what it emits for tests/fixtures/background.jsonl."""
import json, os, sys, unittest
from urllib.parse import unquote

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from run_reader import run, STARTED


def tagged(out, tag):
    """The reader's lines with `tag`, each split at its bars and decoded."""
    return [[unquote(p) for p in line.split("|")[1:]] for line in out.splitlines() if line.startswith(tag + "|")]


class ReaderBackground(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.out = run()
        cls.calls = {c[0]: json.loads(c[1]) for c in tagged(cls.out, "C")}
        cls.tasks = {b[0]: json.loads(b[1]) for b in tagged(cls.out, "B")}
        cls.notices = [json.loads(t[0]) for t in tagged(cls.out, "T")]

    def test_background_launches_are_marked(self):
        self.assertEqual(self.calls["toolu_build"]["bg"], "shell")
        self.assertEqual(self.calls["toolu_build"]["d"], "Build the app")
        self.assertEqual(self.calls["toolu_review"]["bg"], "agent")
        self.assertEqual(self.calls["toolu_review"]["k"], "agent")
        self.assertIn("at", self.calls["toolu_serve"])

    def test_a_command_moved_to_the_background_is_not_marked_at_launch(self):
        self.assertNotIn("bg", self.calls["toolu_slow"])

    def test_task_ids_come_from_the_results(self):
        self.assertEqual(self.tasks["toolu_build"]["task"], "bbuild01")
        self.assertEqual(self.tasks["toolu_review"], {"task": "a1b2c3d4e5f60718", "bg": "agent", "at": self.tasks["toolu_review"]["at"]})
        self.assertEqual(self.tasks["toolu_slow"]["task"], "bslow001")
        self.assertEqual(self.tasks["toolu_stale"]["task"], "bstale01")

    def test_finished_agent_and_bash_notifications(self):
        build = next(n for n in self.notices if n["tasks"] == ["bbuild01"])
        self.assertEqual(build["status"], "completed")
        self.assertEqual(build["tool"], "toolu_build")
        self.assertEqual(build["summary"], 'Background command "Build the app" completed (exit code 0)')
        review = [n for n in self.notices if n["tasks"] == ["a1b2c3d4e5f60718"]]
        self.assertTrue(review, "the queued notification is read")
        self.assertEqual(review[0]["summary"], 'Agent "Review the diff" finished')
        self.assertNotIn("result", review[0])

    def test_a_monitor_event_has_no_status(self):
        event = next(n for n in self.notices if n["tasks"] == ["bmon0001"])
        self.assertNotIn("status", event)
        self.assertEqual(event["event"], "deploy is now live")

    def test_no_notification_for_the_running_or_stale_tasks(self):
        named = {t for n in self.notices for t in n["tasks"]}
        self.assertNotIn("bserve01", named)
        self.assertNotIn("bstale01", named)

    def test_notifications_are_not_shown_as_messages(self):
        for m in tagged(self.out, "M"):
            self.assertNotIn("task-notification", m[2])

    def test_meta_says_when_the_process_started(self):
        meta = json.loads(tagged(self.out, "META")[0][0])
        self.assertEqual(meta["started"], STARTED)


if __name__ == "__main__":
    unittest.main()
