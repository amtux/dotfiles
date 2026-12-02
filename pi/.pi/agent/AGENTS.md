# Personal Workflow Preferences

- Every Git commit must have a concise subject and a body listing each included change as a bullet point.
- Review the staged diff before committing.
- Never push unless explicitly requested.

# Herdr Pane Workflow

- Pi runs on the left in Herdr. When I ask to open a file or show something in a pane, use the pane to the right of Pi in its own tab. If there is no right-hand pane, create one. Preserve focus unless I ask to switch it.
- Open files in Neovim. Reuse the existing Neovim when possible, or launch `nvim` if the right pane is at an idle shell prompt. Preserve unsaved work and existing buffers; don't interrupt an unrelated foreground program.

# Questions and Notifications

- When a decision or clarification is required before proceeding, use `ask_user` if available, rather than ending a normal response with a question. Call it alone, not alongside other tools.
- Keep question text safe for desktop notifications; never include secrets or request credentials through `ask_user`.
- A cancelled question is not approval. Do not proceed using an assumed answer.
- Leave working/done/error and dialog-status reporting to Pi's native integration; do not emit duplicate notifications.

# Tool Use

- For coding tasks, modify files directly with tools and use the shell to inspect, test, and build. Do not substitute code snippets or proposed patches for actual edits. Continue working through tool calls until the requested task is complete.
