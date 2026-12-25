"""Local photo/mesh measurement only. No source photographs are sent to a service."""
from pathlib import Path
import argparse
import json
import sys
import urllib.request

ROOT = Path(__file__).resolve().parents[2]
WORK = ROOT / 'private/avatar-reconstruction'
sys.path.insert(0, str(WORK / 'tooling'))
import numpy as np
from PIL import Image, ImageOps, ImageDraw
import pillow_heif
import mediapipe as mp

pillow_heif.register_heif_opener()
parser = argparse.ArgumentParser()
parser.add_argument('images', nargs='+')
parser.add_argument('--download-model', action='store_true')
options = parser.parse_args()
model = WORK / 'face_landmarker.task'
if not model.exists():
    if not options.download_model:
        raise SystemExit('Download the local landmark model with --download-model first.')
    urllib.request.urlretrieve('https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task', model)

configuration = mp.tasks.vision.FaceLandmarkerOptions(
    base_options=mp.tasks.BaseOptions(model_asset_path=str(model), delegate=mp.tasks.BaseOptions.Delegate.CPU),
    output_face_blendshapes=True,
    output_facial_transformation_matrixes=True,
    num_faces=1,
    min_face_detection_confidence=0.3,
    min_face_presence_confidence=0.3,
)
with mp.tasks.vision.FaceLandmarker.create_from_options(configuration) as detector:
    for filename in options.images:
        source = Path(filename).resolve()
        image = ImageOps.exif_transpose(Image.open(source)).convert('RGB')
        # Keep original reference dimensions for measurements; capped detector input
        # still comfortably exceeds the captured face detail in these photographs.
        inference = image.copy()
        inference.thumbnail((2200, 2200))
        result = detector.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.asarray(inference)))
        name = source.stem if source.parent.name == 'photos' else f'{source.parent.name}-{source.stem}'
        output = WORK / 'references' / name
        output.parent.mkdir(parents=True, exist_ok=True)
        points = [[p.x * image.width, p.y * image.height, p.z * image.width] for p in result.face_landmarks[0]] if result.face_landmarks else []
        record = {
            'source': source.name, 'size': list(image.size), 'landmarks': points,
            'pose': np.asarray(result.facial_transformation_matrixes).tolist(),
            'expressions': {item.category_name: item.score for item in result.face_blendshapes[0]} if result.face_blendshapes else {},
        }
        output.with_suffix('.json').write_text(json.dumps(record), encoding='utf8')
        preview = image.copy()
        preview.thumbnail((1200, 1200))
        preview.save(output.with_suffix('.jpg'), quality=94)
        draw = ImageDraw.Draw(preview)
        scale = preview.width / image.width
        for i, (x, y, _) in enumerate(points):
            if i < 468:
                x, y = x * scale, y * scale
                draw.ellipse((x-1.2, y-1.2, x+1.2, y+1.2), fill=(112, 255, 112))
        preview.save(output.with_name(output.name + '-landmarks').with_suffix('.jpg'), quality=94)
        print(json.dumps({'source': source.name, 'landmarks': len(points), 'size': image.size, 'output': str(output.with_suffix('.json'))}))
