"""Runs agent-chat's session reader, as the chat does, on tests/fixtures/background.jsonl: in a throwaway Claude config
folder whose session record says the agent's process started at 10:05 (a restart after the first background task)."""
import json, os, shutil, subprocess, sys, tempfile
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
READERS = os.path.join(ROOT, "agent-chat", "readers")
STARTED = datetime(2026, 11, 23, 10, 5, tzinfo=timezone.utc).timestamp()


def run(fixture="background.jsonl"):
    """The reader's output for the fixture, as text."""
    with tempfile.TemporaryDirectory() as home:
        os.makedirs(os.path.join(home, "sessions"))
        os.makedirs(os.path.join(home, "projects", "-work-demo"))
        with open(os.path.join(home, "sessions", "4242.json"), "w") as f:
            json.dump({"pid": 4242, "sessionId": "s-demo", "cwd": "/work/demo", "startedAt": int(STARTED * 1000)}, f)
        shutil.copy(os.path.join(ROOT, "tests", "fixtures", fixture), os.path.join(home, "projects", "-work-demo", "s-demo.jsonl"))
        order = json.load(open(os.path.join(READERS, "manifest.json")))
        source = "\n".join(open(os.path.join(READERS, f), encoding="utf-8").read() for f in order)
        env = {**os.environ, "HOME": home, "CLAUDE_CONFIG_DIR": home}
        args = [sys.executable, "-c", "import sys;sys.argv[0]='read_session';exec(compile(sys.stdin.read(),'read_session.py','exec'))",
                "--app", "claude-code", "--hint", "4242"]
        r = subprocess.run(args, input=source, capture_output=True, text=True, env=env)
        if r.returncode != 0: raise RuntimeError(r.stderr)
        return r.stdout


if __name__ == "__main__":
    sys.stdout.write(run())
