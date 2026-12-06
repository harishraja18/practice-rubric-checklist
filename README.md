# Problem-Solving Rubric

A clean, free, distraction-free checklist for disciplined DSA and coding interview preparation.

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

The static site is generated in `docs/` (configured via `OUTPUT_DIR` in `.env`) and can be hosted directly with GitHub Pages.
