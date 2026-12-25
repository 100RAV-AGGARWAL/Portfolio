"""Constrained photo-landmark fitting of the supplied skinned avatar.

This is an authored likeness correction, not a recovered head scan. Inferred
landmark Z is deliberately not used as measured depth. Original connectivity,
UVs, skin weights, skeleton, clothing and embedded images remain intact.
"""
from pathlib import Path
import argparse
import json
import sys

ROOT = Path(__file__).resolve().parents[2]
WORK = ROOT / 'private/avatar-reconstruction'
sys.path.insert(0, str(WORK / 'tooling'))
import numpy as np
from scipy.interpolate import RBFInterpolator
from glb import Glb, vertex_normals
from validate_asset import validate


def smoothstep(low, high, values):
    t = np.clip((values-low)/(high-low), 0, 1)
    return t*t*(3-2*t)


def read_points(name):
    record = json.loads((WORK / 'references' / f'{name}.json').read_text())
    return np.asarray(record['landmarks'], dtype=np.float64)[:, :2]


def eye_align(points, destination):
    """Remove image roll, translation and scale using corresponding iris centers."""
    eyes = points[[468, 473]]
    target = destination[[468, 473]]
    vector, target_vector = eyes[1]-eyes[0], target[1]-target[0]
    angle = np.arctan2(target_vector[1], target_vector[0]) - np.arctan2(vector[1], vector[0])
    rotation = np.array([[np.cos(angle), -np.sin(angle)], [np.sin(angle), np.cos(angle)]])
    return (points-eyes.mean(axis=0)) @ rotation.T * (np.linalg.norm(target_vector)/np.linalg.norm(vector)) + target.mean(axis=0)


def normalized(values):
    return values / np.maximum(np.linalg.norm(values, axis=1, keepdims=True), 1e-12)


def corrected_normals(original_normals, before, after, indices):
    # Retain artist-authored smoothing across UV seams, updating its geometric delta.
    return normalized(original_normals + vertex_normals(after, indices) - vertex_normals(before, indices)).astype(np.float32)


def displacement_field(source, displacement, positions, smoothing=0.006):
    # Fixed peripheral anchors keep eyes/face changes away from neck, ears and scalp.
    boundary = np.array([[x,y] for x in np.linspace(-.115,.115,11) for y in [1.51,1.81]] +
                        [[x,y] for x in [-.115,.115] for y in np.linspace(1.53,1.79,11)])
    controls = np.vstack([source, boundary])
    values = np.vstack([displacement, np.zeros((len(boundary),2))])
    # RBF solve in head-scale coordinates for a reproducible regularization strength.
    origin = np.array([0,1.68])
    interpolator = RBFInterpolator((controls-origin)/.08, values, kernel='thin_plate_spline', smoothing=smoothing)
    result = np.zeros_like(positions, dtype=np.float64)
    active = (positions[:,1]>1.51) & (positions[:,1]<1.81) & (positions[:,2]>.005)
    result[active,:2] = interpolator((positions[active,:2]-origin)/.08)
    mask = smoothstep(.005,.055,positions[:,2]) * smoothstep(1.51,1.55,positions[:,1]) * (1-smoothstep(1.76,1.81,positions[:,1]))
    result *= mask[:,None]
    return result


def fit(strength=.75, smile_strength=1.0):
    original = WORK / 'original/sourav.glb'
    source = Glb.read(original)
    asset = source.clone()
    calibration = json.loads((WORK / 'candidates/baseline/calibration.json').read_text())
    avatar = read_points('baseline-front')
    neutral = eye_align(read_points('20261024_194553'), avatar)
    smiling = eye_align(read_points('WIN_20261024_22_22_35_Pro'), avatar)
    def world(points):
        return np.column_stack([(points[:,0]/calibration['size']-.5)*calibration['span'],
                                calibration['centerY']+(.5-points[:,1]/calibration['size'])*calibration['span']])
    avatar, neutral, smiling = map(world, [avatar, neutral, smiling])
    # Landmarks 0:468 are facial surfaces. Iris centers anchor their surrounding lids.
    selected = np.r_[np.arange(468),468,473]
    delta = neutral-avatar
    lengths = np.linalg.norm(delta,axis=1)
    delta *= np.minimum(1,.012/np.maximum(lengths,1e-12))[:,None]
    delta[[468,473]] = 0
    mesh = asset.mesh('avaturn_body')
    primitive = mesh['primitives'][0]
    attributes = primitive['attributes']
    positions = source.accessor(attributes['POSITION']).astype(np.float64)
    normals = source.accessor(attributes['NORMAL']).astype(np.float64)
    indices = source.accessor(primitive['indices'])
    base_delta = displacement_field(avatar[selected],delta[selected]*strength,positions)
    fitted = positions+base_delta
    # Measured residual correction from the first rendered fit: regularization
    # intentionally suppresses small eyelid details, so recover the missing
    # aperture with a smooth local expansion around each unchanged iris center.
    for eye in avatar[[468,473]]:
        dx,dy = fitted[:,0]-eye[0],fitted[:,1]-eye[1]
        influence = np.exp(-.5*(dx/.020)**2-.5*(dy/.009)**2) * smoothstep(.045,.07,fitted[:,2])
        base_delta[:,1] += dy*.25*influence
    # The first fit left chin-to-lip height compressed. Add 3.5 mm at the chin,
    # fading before the mouth and neck, based on the neutral/profile reviews.
    chin = np.exp(-.5*(positions[:,0]/.045)**2-.5*((positions[:,1]-1.565)/.024)**2)
    base_delta[:,1] -= .0035*chin*smoothstep(-.01,.06,positions[:,2])*smoothstep(1.52,1.55,positions[:,1])
    fitted = positions+base_delta
    fitted_normals = corrected_normals(normals, positions, fitted, indices)
    asset.set_accessor(attributes['POSITION'],fitted.astype(np.float32))
    asset.set_accessor(attributes['NORMAL'],fitted_normals)

    # Derive the lip shape change from WIN, keeping the mouth center anchored.
    # This prevents different camera pitch from being baked in as expression.
    mouth_center = neutral[[13,14]].mean(axis=0)
    smile_center = smiling[[13,14]].mean(axis=0)
    expression_delta = smiling-neutral-(smile_center-mouth_center)
    local = np.exp(-.5*((neutral[:,0]-mouth_center[0])/.039)**2 - .5*((neutral[:,1]-mouth_center[1])/.023)**2)
    expression_delta *= local[:,None]
    expression_delta[[468,473]] = 0
    expression_lengths = np.linalg.norm(expression_delta,axis=1)
    expression_delta *= np.minimum(1,.0045/np.maximum(expression_lengths,1e-12))[:,None]
    fitted_controls = avatar+delta*strength
    smile = displacement_field(fitted_controls[selected],expression_delta[selected]*smile_strength,fitted,smoothing=.008)
    smile *= (smoothstep(1.58,1.60,fitted[:,1]) * (1-smoothstep(1.65,1.67,fitted[:,1])))[:,None]
    smiled = fitted+smile
    smiling_normals = corrected_normals(fitted_normals, fitted, smiled, indices)
    asset.add_morph('avaturn_body','referenceSmile',smile.astype(np.float32),(smiling_normals-fitted_normals).astype(np.float32),weight=.9)

    # Preserve original embedded metadata; append the local authoring provenance.
    asset.document.setdefault('asset',{}).setdefault('extras',{})['portfolioLikeness'] = {
        'method':'regularized-photo-landmark-fit',
        'neutralReference':'20261024_194553.heic',
        'expressionReference':'WIN_20261024_22_22_35_Pro.jpg',
        'depthReconstruction':False,
        'identityStrength':strength,
        'smileMorph':'referenceSmile',
    }
    mesh.setdefault('extras',{})['expression'] = {
        'type':'photo-fitted-closed-mouth-smile',
        'reference':'WIN_20261024_22_22_35_Pro.jpg',
        'affectedVertices':int((np.linalg.norm(smile,axis=1)>.00001).sum()),
        'maximumDisplacement':float(np.linalg.norm(smile,axis=1).max()),
        'strength':.9,
        'sourceAssetUnchanged':False,
    }
    return asset, {'identityMaximumDisplacement':float(np.linalg.norm(base_delta,axis=1).max()),
                   'identityAffectedVertices':int((np.linalg.norm(base_delta,axis=1)>.00001).sum()),
                   'smileMaximumDisplacement':float(np.linalg.norm(smile,axis=1).max())}


if __name__ == '__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--output',default='private/avatar-reconstruction/candidate.glb')
    parser.add_argument('--strength',type=float,default=.75)
    parser.add_argument('--smile-strength',type=float,default=1.0)
    options=parser.parse_args()
    asset,changes=fit(options.strength,options.smile_strength)
    destination=ROOT/options.output
    destination.parent.mkdir(parents=True,exist_ok=True)
    asset.write(destination)
    report=validate(WORK/'original/sourav.glb',destination)
    report['changes']=changes
    destination.with_suffix('.validation.json').write_text(json.dumps(report,indent=2),encoding='utf8')
    print(json.dumps({'output':str(destination),'valid':report['valid'],'errors':report['errors'],'changes':changes},indent=2))
    if not report['valid']:
        raise SystemExit(1)
