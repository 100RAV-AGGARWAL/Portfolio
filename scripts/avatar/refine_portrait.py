"""Refine the selected avatar against the landing portrait without editing images.

Run after fit_face.py; input must be the preserved photo-fitted-v2 candidate.
All changes are in bind-space geometry. UVs, source maps and the body rig stay
intact. The runtime hair surface adds swept waves over the revised crown.
"""
from pathlib import Path
import argparse
import hashlib
import json
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'private/avatar-reconstruction/tooling'))
import numpy as np
from glb import Glb
from fit_face import corrected_normals, smoothstep
from validate_asset import validate


def proportion(positions):
    result = positions.copy()
    influence = smoothstep(1.51, 1.61, positions[:, 1])
    result[:, 0] *= 1 + .075 * influence
    result[:, 1] += ((positions[:, 1] - 1.65) * .025 - .008) * influence
    result[:, 2] += (positions[:, 2] + .025) * .045 * influence
    return result


def hair_shape(before):
    after = proportion(before)
    crown = smoothstep(1.72, 1.81, before[:, 1])
    forward = smoothstep(-.10, .055, before[:, 2])
    after[:, 1] += crown * (.008 + .012 * forward)
    after[:, 0] += before[:, 0] * crown * .04
    after[:, 2] += crown * forward * .004
    return after


def refine(source):
    asset = source.clone()
    body = asset.mesh('avaturn_body')
    primitive = body['primitives'][0]
    attributes = primitive['attributes']
    original = source.accessor(attributes['POSITION']).astype(np.float64)
    indices = source.accessor(primitive['indices'])
    original_normals = source.accessor(attributes['NORMAL'])
    positions = proportion(original)
    normals = corrected_normals(original_normals, original, positions, indices)
    asset.set_accessor(attributes['POSITION'], positions)
    asset.set_accessor(attributes['NORMAL'], normals)

    # A closed-lip smile: lift the corners with their surrounding cheek tissue,
    # widen the mouth gently, and retain the photographed lip texture and seal.
    delta = np.zeros_like(original)
    front = smoothstep(.035, .075, original[:, 2])
    for x, y in [(-.029, 1.6085), (.0295, 1.6066)]:
        corner = np.exp(-.5*((original[:, 0]-x)/.017)**2
                        -.5*((original[:, 1]-y)/.018)**2) * front
        delta[:, 1] += .0075 * corner
        delta[:, 0] += np.sign(x) * .002 * corner
        cheek = np.exp(-.5*((original[:, 0]-x*1.7)/.023)**2
                       -.5*((original[:, 1]-1.641)/.025)**2) * front
        delta[:, 1] += .0025 * cheek
        delta[:, 2] += .0015 * cheek
    target = primitive['targets'][body['extras']['targetNames'].index('referenceSmile')]
    previous_smile = source.accessor(target['POSITION'])
    smiled = proportion(original + previous_smile * .35 + delta)
    smile_normals = corrected_normals(normals, positions, smiled, indices)
    asset.set_accessor(target['POSITION'], smiled - positions)
    asset.set_accessor(target['NORMAL'], smile_normals - normals)
    body['weights'] = [1.0]
    body['extras']['expression'].update({
        'reference': 'public/assets/opening-hoodie.png',
        'strength': 1.0,
        'affectedVertices': int((np.linalg.norm(smiled-positions, axis=1) > .00001).sum()),
        'maximumDisplacement': float(np.linalg.norm(smiled-positions, axis=1).max()),
    })

    hair = asset.mesh('avaturn_hair_0')['primitives'][0]
    attrs = hair['attributes']
    before = source.accessor(attrs['POSITION']).astype(np.float64)
    after = hair_shape(before)
    # Lift the front into a fuller quiff and round out its sides. Smooth masks
    # keep the temples and nape attached to the corrected head.
    # Transform the artist's normals with the smooth deformation Jacobian.
    # Recomputed triangle normals would expose the low-poly hair-card seams.
    epsilon = .00001
    jacobian = np.stack([(hair_shape(before + np.eye(3)[axis]*epsilon)
                         - hair_shape(before - np.eye(3)[axis]*epsilon))/(2*epsilon)
                        for axis in range(3)], axis=2)
    hair_normals = np.linalg.solve(jacobian.transpose(0, 2, 1),
                                   source.accessor(attrs['NORMAL'])[..., None])[..., 0]
    hair_normals /= np.linalg.norm(hair_normals, axis=1, keepdims=True)
    asset.set_accessor(attrs['POSITION'], after)
    asset.set_accessor(attrs['NORMAL'], hair_normals)
    asset.document['asset'].setdefault('extras', {})['portraitRefinement'] = {
        'reference': 'public/assets/opening-hoodie.png',
        'revision': 'portrait-smile-waves-v3',
        'headWidthScale': 1.075, 'headHeightScale': 1.025,
        'headDepthScale': 1.045, 'headOffsetMeters': -.008,
        'hair': 'fuller raised crown with a subdivided wavy surface',
    }
    return asset


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', default='private/avatar-reconstruction/candidate.glb')
    parser.add_argument('--output', default='private/avatar-reconstruction/portrait-v3.glb')
    args = parser.parse_args()
    source_path, output = ROOT / args.source, ROOT / args.output
    source = Glb.read(source_path)
    if source.document.get('asset', {}).get('extras', {}).get('portraitRefinement'):
        raise ValueError('Use the preserved v2 source; do not apply this correction twice.')
    asset = refine(source)
    report = validate(source, asset, allow_hair=True)
    if not report['valid']:
        print(json.dumps(report, indent=2))
        raise SystemExit(1)
    asset.write(output)
    report['sourceSha256'] = hashlib.sha256(source_path.read_bytes()).hexdigest()
    report['candidateSha256'] = hashlib.sha256(output.read_bytes()).hexdigest()
    output.with_suffix('.validation.json').write_text(json.dumps(report, indent=2)+'\n')
    print(json.dumps({'output': str(output), 'valid': True,
                      'sha256': report['candidateSha256']}, indent=2))
