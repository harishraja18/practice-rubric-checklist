import argparse
import html
import http.server
import json
import os
import shutil
import socketserver
from pathlib import Path

from dotenv import load_dotenv


ROOT_DIR = Path(__file__).resolve().parent
TEMPLATE_DIR = ROOT_DIR / "src" / "web"
RUBRIC_PATH = ROOT_DIR / "rubric.json"


def build_site() -> Path:
    """Build the static checklist and editor site into OUTPUT_DIR using .env configuration."""
    load_dotenv(ROOT_DIR / ".env")

    site_title = os.getenv("SITE_TITLE", "Problem-Solving Rubric")
    site_subtitle = os.getenv(
        "SITE_SUBTITLE",
        "Structured Preparation Checklist for DSA & Coding Practice",
    )
    output_dir = ROOT_DIR / os.getenv("OUTPUT_DIR", "docs")
    output_dir.mkdir(parents=True, exist_ok=True)

    rubric_data = json.loads(RUBRIC_PATH.read_text(encoding="utf-8"))
    safe_rubric_json = json.dumps(rubric_data, ensure_ascii=False).replace("</", "<\\/")

    for page_name in ("index.html", "cp.html"):
        template = (TEMPLATE_DIR / page_name).read_text(encoding="utf-8")
        rendered_html = (
            template.replace("{{SITE_TITLE}}", html.escape(site_title))
            .replace("{{SITE_SUBTITLE}}", html.escape(site_subtitle))
            .replace("{{RUBRIC_JSON}}", safe_rubric_json)
        )
        (output_dir / page_name).write_text(rendered_html, encoding="utf-8")

    for asset_name in ("styles.css", "nvim-workspace.js", "app.js", "cp.js", "cp-worker.js"):
        shutil.copy2(TEMPLATE_DIR / asset_name, output_dir / asset_name)

    vendor_src = TEMPLATE_DIR / "vendor"
    vendor_dst = output_dir / "vendor"
    if vendor_src.exists():
        if vendor_dst.exists():
            shutil.rmtree(vendor_dst)
        shutil.copytree(vendor_src, vendor_dst)

    (output_dir / ".nojekyll").write_text("", encoding="utf-8")

    return output_dir


def serve_site(directory: Path, port: int) -> None:
    """Serve the built static site locally."""
    os.chdir(directory)
    handler = http.server.SimpleHTTPRequestHandler
    with socketserver.TCPServer(("127.0.0.1", port), handler) as httpd:
        print(f"Serving {directory} at http://127.0.0.1:{port}")
        httpd.serve_forever()


def main() -> None:
    load_dotenv(ROOT_DIR / ".env")

    parser = argparse.ArgumentParser(
        description="Build and optionally serve the problem-solving rubric checklist."
    )
    parser.add_argument(
        "--serve",
        action="store_true",
        help="Start a local HTTP server after building the static site.",
    )
    parser.add_argument(
        "--port",
        type=int,
        default=int(os.getenv("LOCAL_PORT", "8765")),
        help="Port for local HTTP preview server.",
    )
    args = parser.parse_args()

    output_dir = build_site()
    print(f"Built static checklist site in: {output_dir}")

    if args.serve:
        serve_site(output_dir, args.port)


if __name__ == "__main__":
    main()
