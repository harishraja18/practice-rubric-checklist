# Problem-Solving Rubric & Python Workspace

A clean, free, distraction-free checklist and Neovim-structured Python scratchpad for disciplined DSA and coding practice.

## Features

- **6-Phase Problem-Solving Rubric** (23 items) with progress tracking and local persistence
- **Neovim-Structured Python Editor** with Vim keybindings, relative line numbers, Python syntax highlighting, `:w` / `:set rnu` / `:template` / `:clear` Ex commands, and a Lualine-style statusline
- **Flexible Workspace Views**: `Split` (checklist + sticky editor), `Checklist`, or `Code`
- **Built-in Practice Timer**, light/dark theme toggle, and zero external dependencies

## Setup

```bash
cp .env.example .env
uv sync
```

## Build

```bash
uv run main.py
```

## Preview Locally

```bash
uv run main.py --serve
```

The static site is generated in `docs/` (configured via `OUTPUT_DIR` in `.env`) and hosted via GitHub Pages.
