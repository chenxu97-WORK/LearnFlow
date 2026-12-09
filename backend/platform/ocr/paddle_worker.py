"""Persistent CPU worker for the application's PaddleOCR recognition path."""

import json
import os
import sys
from contextlib import redirect_stdout
from pathlib import Path

from PIL import Image

os.environ.setdefault("PADDLE_PDX_MODEL_SOURCE", "modelscope")
os.environ.setdefault("PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK", "True")
os.environ.setdefault("FLAGS_use_mkldnn", "0")
os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("MKL_NUM_THREADS", "1")

protocol_output = sys.stdout
sys.stdout = sys.stderr
import paddle
from paddleocr import PaddleOCR

paddle.set_device("cpu")
ocr = PaddleOCR(
    lang="ch",
    ocr_version=os.environ.get("PADDLE_OCR_VERSION", "PP-OCRv6"),
    device="cpu",
    enable_mkldnn=False,
    use_doc_orientation_classify=False,
    use_doc_unwarping=False,
    use_textline_orientation=False,
)
sys.stdout = protocol_output

print(json.dumps({"ready": True}), flush=True)

for line in sys.stdin:
    try:
        request = json.loads(line)
        image = Path(request["path"]).resolve()
        if not image.is_file():
            raise FileNotFoundError("OCR image is unavailable")
        with Image.open(image) as source:
            image_size = list(source.size)
        with redirect_stdout(sys.stderr):
            results = ocr.predict(input=str(image))
        data = results[0].json.get("res", {}) if results else {}
        texts = data.get("rec_texts", [])
        scores = data.get("rec_scores", [])
        boxes = data.get("rec_boxes", [])
        print(
            json.dumps(
                {
                    "id": request["id"],
                    "text": "\n".join(texts),
                    "confidence": sum(scores) / len(scores) * 100 if scores else 0,
                    "boxes": boxes,
                    "imageSize": image_size,
                },
                ensure_ascii=False,
            ),
            file=protocol_output,
            flush=True,
        )
    except Exception as error:
        print(
            json.dumps(
                {"id": request.get("id"), "error": str(error)},
                ensure_ascii=False,
            ),
            file=protocol_output,
            flush=True,
        )
