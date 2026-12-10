"""Seed an isolated, clearly marked Studio demonstration.

Set DEMO_STORAGE_PATH and DEMO_PASSWORD before running. Never point this at
the normal storage directory. The demonstration stays on this computer.
"""
from __future__ import annotations

import hashlib
import io
import json
import os
import secrets
import uuid
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


workspace = Path(__file__).resolve().parents[1]
demo_storage = Path(os.environ["DEMO_STORAGE_PATH"]).resolve()
production_storage = (workspace / "storage").resolve()
if demo_storage == production_storage or production_storage in demo_storage.parents:
    raise SystemExit("Demo storage must be separate from production storage.")
demo_password = os.environ.get("DEMO_PASSWORD") or secrets.token_urlsafe(18)
os.environ["STORAGE_PATH"] = str(demo_storage)
os.environ["DATABASE_PATH"] = str(demo_storage / "database" / "demo.sqlite3")
os.environ["BOOTSTRAP_USERNAME"] = "demo"
os.environ["BOOTSTRAP_PASSWORD"] = demo_password

from backend.app import main  # noqa: E402


def artwork(piece_code: str) -> bytes:
    image = Image.new("RGB", (1200, 780), "#e9e4da")
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((60, 55, 1140, 710), radius=28, fill="#f5f1e9")
    draw.polygon(
        [(205, 155), (340, 105), (510, 130), (688, 115), (870, 175),
         (948, 270), (990, 430), (895, 630), (682, 649), (455, 618),
         (315, 650), (190, 555), (155, 385)],
        fill="#a9744d", outline="#6e442e", width=9,
    )
    draw.arc((350, 210, 485, 280), 10, 180, fill="#6d302f", width=11)
    draw.line([(365, 246), (400, 230), (433, 243), (470, 225)], fill="#702d2a", width=9)
    draw.text((80, 70), "LEO SHIELD  /  MOCK DEMO IMAGE", fill="#513b35")
    draw.text((80, 730), f"SYNTHETIC SAMPLE  |  {piece_code}", fill="#513b35")
    buffer = io.BytesIO()
    image.save(buffer, "PNG")
    return buffer.getvalue()


def main_seed() -> None:
    main.initialize()
    with main.closing(main.connect()) as con:
        if con.execute("SELECT 1 FROM line_pieces LIMIT 1").fetchone():
            print("Existing isolated demo found.")
            return
        user = con.execute("SELECT id,username,role FROM users WHERE username='demo'").fetchone()
    lot = main.create_lot(main.LotInput(
        code="DEMO-LEATHER", product_type="Leather", buyer="MOCK BUYER",
        expected_quantity=2,
    ), user)
    piece = main.start_line_piece(main.LineIntakeInput(lot_id=lot["id"]), user)
    main.tag_line_piece(piece["product_id"], main.LineTagInput(tag=piece["piece_code"]), user)
    payload = artwork(piece["piece_code"])
    inspection_id = str(uuid.uuid4())
    capture_id = str(uuid.uuid4())
    filename = f"{inspection_id}.png"
    digest = hashlib.sha256(payload).hexdigest()
    (demo_storage / "images" / filename).write_bytes(payload)
    result = {
        "contract_version": "1.0.0",
        "inspection_id": str(uuid.uuid4()),
        "status": "completed",
        "recommendation": "review",
        "execution_mode": "mock",
        "coverage": {"complete": True, "required_regions": 1, "inspected_regions": 1},
        "image_quality": {"acceptable": True, "warnings": []},
        "defects": [{"label": "Sample scratch", "bounding_box": {
            "x": .28, "y": .25, "width": .15, "height": .13,
        }}],
        "actions": [{"action": "demo_fixture", "instruction": "Synthetic demo result for screen review."}],
        "human_approval_required": True,
        "model_version": "demo-fixture",
    }
    stamp = main.now()
    with main.closing(main.connect()) as con:
        con.execute(
            "INSERT INTO inspections(id,product_id,state,recommendation,execution_mode,ai_result,"
            "image_name,image_sha256,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
            (inspection_id, piece["product_id"], "completed", "review", "mock",
             json.dumps(result), filename, digest, stamp, stamp),
        )
        con.execute(
            "INSERT INTO captures VALUES(?,?,?,?,?,?,?,?,?,?)",
            (capture_id, inspection_id, 1, filename, digest, "normal",
             "operator_upload", None,
             json.dumps({"width": 1200, "height": 780, "content_type": "image/png", "demo_fixture": True}),
             stamp),
        )
        con.execute(
            "INSERT INTO defects VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (str(uuid.uuid4()), inspection_id, "demo-scratch", "Sample scratch",
             "Sample scratch", "ai", .28, .25, .15, .13,
             "Synthetic sample annotation", stamp, stamp),
        )
        con.execute(
            "INSERT INTO inspection_events VALUES(?,?,?,?,?)",
            (str(uuid.uuid4()), inspection_id, "demo_fixture", json.dumps(result), stamp),
        )
        main.audit(con, user["id"], "demo.mock_fixture_created", inspection_id,
                   {"piece_code": piece["piece_code"], "execution_mode": "mock"})
        con.commit()
    print(f"Seeded mock piece {piece['piece_code']} in isolated storage.")
    print(f"Demo sign-in uses username demo and password {demo_password}")


if __name__ == "__main__":
    main_seed()
