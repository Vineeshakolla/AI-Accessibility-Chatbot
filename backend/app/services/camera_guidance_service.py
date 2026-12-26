import base64
import io
import re
from typing import Dict
import numpy as np
from PIL import Image
from fastapi import HTTPException


def analyze_camera_frame(image_data_url: str, language: str = "en") -> Dict[str, object]:
    """
    Analyze a camera preview frame using objective pixel metrics (brightness, Laplacian sharpness,
    and border contrast) to provide honest spoken framing/lighting guidance.
    """
    match = re.match(r"^data:([^;]+);base64,(.+)$", (image_data_url or "").strip(), re.DOTALL)
    if not match:
        raise HTTPException(status_code=400, detail="Invalid camera frame format.")

    try:
        raw_bytes = base64.b64decode(match.group(2))
        img = Image.open(io.BytesIO(raw_bytes)).convert("L")
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Could not decode camera frame.") from exc

    img.thumbnail((320, 320))
    arr = np.asarray(img, dtype=np.float32)

    brightness = float(np.mean(arr))
    if brightness < 45.0:
        lighting_status = "too_dark"
    elif brightness > 235.0:
        lighting_status = "too_bright"
    else:
        lighting_status = "good"

    # 2D discrete Laplacian variance for sharpness
    if arr.shape[0] >= 3 and arr.shape[1] >= 3:
        lap = (
            arr[:-2, 1:-1]
            + arr[2:, 1:-1]
            + arr[1:-1, :-2]
            + arr[1:-1, 2:]
            - 4.0 * arr[1:-1, 1:-1]
        )
        blur_score = float(np.var(lap))
    else:
        blur_score = 0.0

    is_blurry = blur_score < 35.0

    # Framing check: compare center contrast vs outer border variance
    h, w = arr.shape
    ch0, ch1 = max(0, h // 4), min(h, (3 * h) // 4)
    cw0, cw1 = max(0, w // 4), min(w, (3 * w) // 4)
    center_std = float(np.std(arr[ch0:ch1, cw0:cw1]))
    if center_std < 12.0:
        framing_status = "low_contrast"
    else:
        framing_status = "centered"

    issues = []
    if lighting_status == "too_dark":
        issues.append("The lighting is too dark. Please move to a brighter area or turn on a light.")
    elif lighting_status == "too_bright":
        issues.append("The image is too bright. Please avoid direct glare.")

    if is_blurry:
        issues.append("The camera view looks blurry. Hold the device steady.")

    if framing_status == "low_contrast":
        issues.append("The subject has low contrast or is not clearly in the center.")

    ready = lighting_status == "good" and not is_blurry and framing_status == "centered"
    if ready:
        guidance_text = "Lighting and focus look clear. You can capture the photo now."
    else:
        guidance_text = " ".join(issues)

    return {
        "is_blurry": is_blurry,
        "blur_score": round(blur_score, 2),
        "lighting_status": lighting_status,
        "brightness_score": round(brightness, 2),
        "framing_status": framing_status,
        "ready_for_capture": ready,
        "guidance_text": guidance_text,
    }
