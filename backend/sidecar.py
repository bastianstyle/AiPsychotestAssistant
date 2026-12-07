import argparse
import os
from pathlib import Path
import sys

import uvicorn


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="AI Psychotest FastAPI sidecar")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--static-dir", default="")
    parser.add_argument("--env-file", default="")
    return parser.parse_args()


def main() -> None:
    args = parse_args()

    # Ensure backend package imports work both in source and PyInstaller bundles.
    backend_dir = Path(__file__).resolve().parent
    if str(backend_dir) not in sys.path:
        sys.path.insert(0, str(backend_dir))

    if args.env_file:
        os.environ["PSYCHOTEST_ENV_PATH"] = args.env_file
    if args.static_dir:
        os.environ["PSYCHOTEST_STATIC_DIR"] = args.static_dir

    from app.main import app

    uvicorn.run(
        app,
        host=args.host,
        port=args.port,
        log_level="info",
    )


if __name__ == "__main__":
    main()
