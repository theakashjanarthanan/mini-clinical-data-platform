import sqlite3
import sys
from contextlib import closing

import pytest
from fastapi.testclient import TestClient

from clarity import hosted
from clarity.__main__ import main


@pytest.mark.parametrize(
    "flags", [[], ["--data", "dataset", "--operator"], ["--build-only"]]
)
def test_render_cli_without_csv(tmp_path, monkeypatch, flags):
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("RENDER", "true")
    monkeypatch.setenv("PORT", "12345")
    monkeypatch.setattr(sys, "argv", ["clarity", *flags])
    starts = []
    monkeypatch.setattr("uvicorn.run", lambda app, **kw: starts.append(kw))
    main()
    assert not (tmp_path / ".runtime").exists()
    if "--build-only" in flags:
        assert not starts
    else:
        assert starts == [{"host": "0.0.0.0", "port": 12345, "access_log": False}]


def test_render_demo(monkeypatch):
    monkeypatch.setenv("RENDER_EXTERNAL_HOSTNAME", "example.onrender.com")
    origin = "https://example.onrender.com"
    with TestClient(
        hosted.hosted_app(), base_url="http://example.onrender.com"
    ) as client:
        assert client.get("/healthz").status_code == 200
        assert client.get("/").status_code == 200
        config = client.get("/api/config").json()
        assert config["demo"] and config["operator"]
        r = client.post("/api/count", json=config["preset"], headers={"Origin": origin})
        assert r.json()["status"] == "released"
        assert client.get("/api/quality").json()["patients"]["input"] == 120
        assert client.get("/api/privacy").json()["scan"]["matches"] == 0
        assert all(t["passed"] for t in client.post("/api/checks").json())
        assert client.get("/dataset/demo.sqlite").status_code == 404
        assert (
            client.get("/api/config", headers={"Host": "other.example"}).status_code
            == 400
        )
        assert (
            client.post(
                "/api/count",
                json=config["preset"],
                headers={"Origin": "https://other.example"},
            ).status_code
            == 403
        )


def test_hosted_refuses_unmarked_snapshot(tmp_path, monkeypatch):
    db = tmp_path / "other.sqlite"
    with closing(sqlite3.connect(db)) as conn:
        conn.execute("CREATE TABLE summary(data TEXT)")
    monkeypatch.setattr(hosted, "DEMO", db)
    with pytest.raises(RuntimeError, match="generated demo"):
        hosted.hosted_app()
