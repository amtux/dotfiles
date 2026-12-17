-- Draws markdown tables in the buffer with box-drawing borders and aligned
-- columns. Every other feature is turned off so the plugin only does tables.
-- The cursor line shows raw markdown, so editing works as normal.
local off = { enabled = false }

require("render-markdown").setup({
	file_types = { "markdown" },
	pipe_table = {
		preset = "round", -- rounded corners
		cell = "padded", -- line up columns even when the source isn't aligned
	},
	heading = off,
	paragraph = off,
	code = off,
	dash = off,
	document = off,
	bullet = off,
	checkbox = off,
	quote = off,
	link = off,
	sign = off,
	inline_highlight = off,
	indent = off,
	latex = off,
	html = off,
	yaml = off,
})

vim.keymap.set("n", "<leader>mr", "<cmd>RenderMarkdown toggle<cr>", { desc = "Toggle markdown table render" })
