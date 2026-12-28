import argparse
import os
import sqlite3
from contextlib import closing, redirect_stdout
from io import StringIO
from pathlib import Path
from time import perf_counter

import uvicorn

from .pipeline import Invalid, ingest
from .privacy import Audit, validate_outputs


def diagnostic(exc):
    if isinstance(exc, Invalid):
        return str(exc)
    if isinstance(exc, ValueError) and str(exc) in {
        "invalid_output",
        "filter_echo",
        "invalid_release",
        "validation_failed",
        "unsafe_output",
        "invalid_private_link",
        "inconsistent_replacement",
    }:
        return "privacy or validation check failed (" + str(exc) + ")"
    if isinstance(exc, FileNotFoundError):
        return "check the input path and the four required CSV files"
    if isinstance(exc, PermissionError):
        return "check file permissions and stop any active database server"
    return type(exc).__name__


def main():
    p = argparse.ArgumentParser(description="Clarity • local synthetic cohort research")
    p.add_argument(
        "--data",
        type=Path,
        help="Rebuild from a CSV folder or ZIP. First launch defaults to ./dataset.",
    )
    p.add_argument(
        "--operator", action="store_true", help="Enable trusted local diagnostics"
    )
    p.add_argument(
        "--no-shift",
        action="store_true",
        help="Disable calendar shifting for verification",
    )
    p.add_argument("--build-only", action="store_true")
    p.add_argument("--port", type=int, default=8000)
    args = p.parse_args()
    work = Path(".runtime")
    store = work / "clinical.sqlite"
    # Existing Render services can still have the old CSV import command.
    # Never import or expose a private snapshot on the public demo service.
    render = os.getenv("RENDER") == "true"
    bundled_only = (
        args.data is None
        and not args.build_only
        and not store.exists()
        and Path("dataset/demo.sqlite").is_file()
        and not any(Path("dataset").glob("*.csv"))
    )
    if render or bundled_only:
        from .hosted import hosted_app

        app = hosted_app()
        print("Using the read-only synthetic demo in dataset/demo.sqlite", flush=True)
        if not args.build_only:
            uvicorn.run(
                app,
                host="0.0.0.0" if render else "127.0.0.1",
                port=int(os.getenv("PORT", "10000")) if render else args.port,
                access_log=False,
            )
        return
    work.mkdir(mode=0o700, exist_ok=True)
    if args.data is None and (not store.exists() or args.build_only):
        args.data = Path("dataset")
        if not args.data.is_dir():
            p.error("Place the four CSV files in ./dataset or provide --data PATH")
    if args.data:
        key = work / "local.key"
        if not key.exists():
            with key.open("xb") as f:
                f.write(os.urandom(32))
        if key.stat().st_size != 32:
            raise SystemExit("Invalid local key")
        stage = work / "staging.sqlite"
        stage.unlink(missing_ok=True)
        start = perf_counter()
        try:
            secret = key.read_bytes()
            audit = Audit(secret)
            log = StringIO()
            with closing(sqlite3.connect(stage)) as db, redirect_stdout(log):
                ingest(db, args.data, secret, not args.no_shift, audit)
            validate_outputs(stage, audit, log)
            del audit, secret, log
            stage.replace(store)
        except Exception as exc:  # noqa: BLE001 - never print raw CSV exceptions
            stage.unlink(missing_ok=True)
            raise SystemExit("Build stopped: " + diagnostic(exc)) from None
        print(f"Validated in {perf_counter() - start:.1f}s")
    if not args.build_only:
        from .api import create_app

        uvicorn.run(
            create_app(store, args.operator),
            host="127.0.0.1",
            port=args.port,
            access_log=False,
        )


if __name__ == "__main__":
    main()
