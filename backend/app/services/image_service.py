import base64
import io
from typing import Tuple
from PIL import Image


class ImageProcessingService:
    """Validates, normalizes, and encodes images for vision AI and previews."""

    MAX_DIMENSION = 1600
    THUMB_DIMENSION = 400

    def process_image(self, image_bytes: bytes) -> Tuple[bytes, str, str]:
        """
        Normalize orientation/format, resize if oversized, and return:
        (processed_jpeg_bytes, base64_data_url, thumbnail_data_url)
        """
        with Image.open(io.BytesIO(image_bytes)) as img:
            if img.mode in ("RGBA", "P", "LA"):
                background = Image.new("RGB", img.size, (255, 255, 255))
                if img.mode == "P":
                    img = img.convert("RGBA")
                background.paste(img, mask=img.split()[-1] if "A" in img.mode else None)
                img = background
            elif img.mode != "RGB":
                img = img.convert("RGB")

            # Resize main image if larger than MAX_DIMENSION
            main_img = img.copy()
            main_img.thumbnail((self.MAX_DIMENSION, self.MAX_DIMENSION), Image.Resampling.LANCZOS)
            buf = io.BytesIO()
            main_img.save(buf, format="JPEG", quality=85, optimize=True)
            processed_bytes = buf.getvalue()
            b64_main = base64.b64encode(processed_bytes).decode("utf-8")
            data_url = f"data:image/jpeg;base64,{b64_main}"

            # Create lightweight thumbnail for history storage
            thumb_img = img.copy()
            thumb_img.thumbnail((self.THUMB_DIMENSION, self.THUMB_DIMENSION), Image.Resampling.LANCZOS)
            thumb_buf = io.BytesIO()
            thumb_img.save(thumb_buf, format="JPEG", quality=72, optimize=True)
            b64_thumb = base64.b64encode(thumb_buf.getvalue()).decode("utf-8")
            thumb_url = f"data:image/jpeg;base64,{b64_thumb}"

            return processed_bytes, data_url, thumb_url


image_service = ImageProcessingService()
