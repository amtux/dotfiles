# Pi `/btw`

- `/btw <question>` asks the selected model a side question, even while the main agent is working.
- Press `Esc` to dismiss the panel and cancel only the side request. With the panel closed, `Esc` behaves normally. A new question replaces the previous one.

The model gets a short, text-only snapshot of the active conversation and has no tools. In-flight output may not yet be in the snapshot. The question and answer are not added to the main session. This is a separate model request, so it uses provider quota.

Load with `pi -e ./index.ts`, or put this directory under `~/.pi/agent/extensions/` for automatic discovery. Use `/reload` in an existing Pi session when idle.

Tests: `node --test index.test.mjs`. For a non-managed Pi install, set `PI_TEST_PACKAGE_DIR` to the installed `@earendil-works/pi-coding-agent` package directory.
