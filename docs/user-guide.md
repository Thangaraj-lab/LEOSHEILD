# User guide

## Start and sign in

From the workspace root run `scripts/start_backend.ps1`. On first launch it prompts securely for a local owner password and creates SQLite at `storage/database/leo_shield.sqlite3`. Open `http://127.0.0.1:8000` on the same machine. Do not expose this local HTTP prototype to untrusted networks.

## Inspection

### Production line

1. Create or open a lot in **Production lots**. Select **Open production line**, choose the lot, then **Generate piece ID** for the item on the station. Only one unsorted line piece can be open on this installation. Reloading resumes that piece.
2. Print the Code 39 label or copy its full ID onto a tag. Attach the tag to the piece or its dedicated carrier. Scan into the ID field with a keyboard scanner, or type the ID from the physical tag. The tag must match before capture.
3. Open the local camera in the capture studio or choose the matching inspection photo. Frame the whole tagged piece and select **Save & analyze**. The original image is stored before the Laptop 1 request. Laptop 1 camera triggering remains subject to the agreed API.
4. Review the photo, coverage and available defect markers. Record Pass, Grade, Hold or Reject with a reason. If the engine is unavailable you can put the piece on Hold and continue intake. Supplemental photos are available for local review.
5. Put the same tagged piece into the tray named on screen. Verify the ID from the piece in that tray and confirm the movement. Sign in to a station with access to the same local application to continue an interrupted session. The application records the operator's confirmation of movement.
6. Use **Piece records** to find the exact ID or lot, open the stored photos and download the piece PDF. Older attempts are available from the inspection selector when present.

### Existing product records

1. Create a lot and select its industry profile, expected quantity, buyer, supplier and machine/drum if known.
2. Register each physical product.
3. Open Inspection Workspace and select a product. Profile defaults from the lot; the API rejects mismatched profiles.
4. Choose the lighting condition actually used: Normal, Top, Left, Right, Front, Back or Unknown.
5. Select **Open local camera**, allow access in your browser, frame the product and select **Capture photo**. You can also choose a JPEG/PNG file. Review the still image, then select **Start inspection** to save it and submit it to Laptop 1. Camera access requires localhost or HTTPS.
6. The captured product appears in **Product evidence** on the left of the review screen. The engine recommendation, recorded defects and human decision are on the right on wider screens. Numbered boxes appear on the original image when the engine returns supported coordinates. To revisit the latest inspection, select **View evidence** from the product's lot.
7. Review the original image and every capture. Add or correct defect annotations; false positives remain in the record while the raw AI response remains unchanged.
8. Record Pass, Grade, Reject or Hold with a reason. Pass/Grade remain blocked unless coverage is complete and capture quality is acceptable.

When Laptop 1 requests more evidence, follow the action text returned by the engine. A supplemental image may be stored with its operator-selected lighting label, but the current shared contract has no additional-image resubmission mechanism; it will not change the engine result or inspection state.

## Export readiness

Configure a buyer rule under Station Settings, including the profile and named measurements/lab types. Record measurements, upload actual PDF lab reports and mark them accepted/rejected after review. The gate lists exact blockers. An owner can authorize one dispatch only when all checks pass and its quantity exactly matches human-accepted units. Rejected units are excluded.

## Reports and settings

Download inspection and lot quality reports as local PDFs from their pages. Reports contain actual database records and images; they are not signed passports, public QR verifications or government export certificates. Station Settings configures the station name and Laptop 1 URL; keep any token in `AI_ENGINE_TOKEN` in the backend process environment.
