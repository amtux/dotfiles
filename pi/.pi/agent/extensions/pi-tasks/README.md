# Pi background tasks

Pi auto-discovers this global extension. Run `/reload` to load it in an existing session.

- `/tasks run <command>` starts a job without opening the panel. The status bar shows the active job count on its first row when `pi-statusbar` is loaded.
- `/tasks` shows active and recent jobs.
- `/tasks <id>` shows a job's status and recent output, updating while it runs.
- `/tasks stop <id>` sends TERM to the local process group, escalating to KILL if it does not close promptly.
- `Esc` or `/tasks hide` closes the panel without stopping jobs.

You can also ask Pi to run a command in the background or check a task. Completion shows a Pi notification without starting a model turn. The tool can read up to the last 16,384 characters of combined stdout and stderr; older output is discarded. There are at most 8 active and 32 retained tasks. Redirect output to a file if you need a full log.

Jobs use `/bin/bash` in Pi's working directory, with no terminal or interactive stdin. SSH commands can use existing non-interactive credentials; stopping the local SSH client is not a guarantee that remote work stops. Keep secrets out of commands and output. Pi cannot move an existing foreground Bash call into the panel or attach to an existing PID. Normal session shutdown (including reload and session switch) stops managed local jobs; detached descendants and remote processes may outlive them. Task history is not restored.

Tests: `node --test ~/.pi/agent/extensions/pi-tasks/*.test.mjs`.
