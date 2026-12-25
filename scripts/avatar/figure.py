"""Mesh and rig utilities for the folded-arm guide. All authoring units are front-view pixels."""
from pathlib import Path
from io import BytesIO
import sys

ROOT = Path(__file__).resolve().parents[2]
PRIVATE = ROOT / 'private/avatar-reconstruction'
sys.path.insert(0, str(PRIVATE / 'tooling'))

import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.spatial.transform import Rotation
from scipy.ndimage import map_coordinates
from PIL import Image
from glb import Glb, vertex_normals

UNIT = .00076
TOP = 1.848
PI = np.pi


def world(points):
    return np.asarray(points) * [UNIT, -UNIT, UNIT] + [0, TOP, 0]


def stack(*args):
    return np.stack(np.broadcast_arrays(*args), -1)


def profile(rows, at):
    data = np.array(rows)
    return np.moveaxis(PchipInterpolator(data[:, 0], data[:, 1:])(at), -1, 0)


def smooth(a, b, x):
    u = np.clip((x - a) / (b - a), 0, 1)
    return u*u*(3-2*u)


def mix(a, b, u):
    return a + (b - a)*u


def normalize(v):
    return v / np.maximum(1e-12, np.linalg.norm(v, axis=-1, keepdims=True))


def grid(cols, rows, y=(0, 1)):
    return np.meshgrid(np.linspace(-PI, PI, cols+1), np.linspace(*y, rows+1))


def skin(joint, other=None, blend=0):
    return {joint: 1} if other is None else {joint: 1-blend, other: blend}


def sample(view, x, y):
    # Project a surface point onto a supplied view. No screenshot is embedded in the GLB.
    return stack(*(map_coordinates(c, [y, x], order=1, mode='nearest')
                   for c in view.transpose(2, 0, 1))).astype(float)


class Figure:
    def __init__(self):
        self.source = Glb.read(PRIVATE / 'portrait-v3.glb')
        source = self.source.document
        self.joints = source['skins'][0]['joints']
        inverse = self.source.accessor(24).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float)
        self.base = np.linalg.inv(inverse)
        self.bind = self.base.copy()
        nodes = source['nodes'][:52] + [dict(name='Armature', children=[51])]
        self.doc = dict(asset=dict(version='2.0', generator='Sourav / In Person',
                                   extras=dict(guide=dict(revision='folded-arms-v10',
                                                         pose='folded-arms', units='metres'))),
                        scenes=[dict(nodes=[52])], scene=0, nodes=nodes, materials=[],
                        meshes=[], textures=[], images=[], buffers=[dict(byteLength=0)])
        self.glb = Glb(self.doc, bytearray())
        self.parts = {}
        refs = sorted((ROOT / 'docs/reference images').glob('*.png'))
        self.views = [None] + [np.asarray(Image.open(path))[:, :, :3] for path in refs[1:]]
        body = sorted((ROOT / 'docs/reference images/body').glob('*.png'))
        # Front, left, back and right are consecutive captures. Oblique views guide the fit.
        self.body_views = [np.asarray(Image.open(path))[:, :, :3] for path in body[:4]]
        self.rng = np.random.default_rng(46)

    def material(self, name, rgb, rough=.8, metal=0, surface=None):
        pbr = dict(baseColorFactor=[*rgb, 1], roughnessFactor=rough, metallicFactor=metal)
        if surface is not None:
            # Encode the UV chart calculated on the parametric mesh.
            buffer = BytesIO()
            Image.fromarray(np.clip(surface, 0, 255).astype('uint8')).save(
                buffer, format='JPEG', quality=97, subsampling=0)
            raw = buffer.getvalue()
            binary = self.glb.binary
            binary.extend(b'\0' * (-len(binary) % 4))
            views = self.doc.setdefault('bufferViews', [])
            views.append(dict(buffer=0, byteOffset=len(binary), byteLength=len(raw)))
            binary.extend(raw)
            self.doc['images'].append(dict(mimeType='image/jpeg', bufferView=len(views)-1))
            pbr['baseColorTexture'] = dict(index=len(self.doc['textures']))
            self.doc['textures'].append(dict(source=len(self.doc['images'])-1))
        self.doc['materials'].append(dict(name=name, pbrMetallicRoughness=pbr, doubleSided=True))
        return len(self.doc['materials'])-1

    def part(self, name, material, pos, triangles, weights, uv=None, colors=None, normals=None):
        pos = pos.reshape(-1, 3)
        triangles = triangles.reshape(-1, 3)
        if normals is None:
            normals = vertex_normals(pos, triangles)
        attributes = dict(POSITION=pos, NORMAL=normals.reshape(-1, 3))
        if isinstance(weights, dict):
            joints = np.zeros((len(pos), 4), dtype=int)
            values = np.zeros_like(joints, dtype=float)
            for c, (j, w) in enumerate(weights.items()):
                joints[:, c] = j
                values[:, c] = np.asarray(w).reshape(-1)
        else:
            joints, values = weights
        # Merging the old forearm influence into a wrist can leave a repeated joint.
        # glTF permits each active joint only once per vertex.
        for i in range(3):
            for j in range(i+1, 4):
                same = joints[:, i] == joints[:, j]
                values[same, i] += values[same, j]
                values[same, j] = 0
        joints[values == 0] = 0
        attributes.update(JOINTS_0=joints, WEIGHTS_0=values)
        if uv is not None:
            attributes['TEXCOORD_0'] = uv.reshape(-1, 2)
        if colors is not None:
            attributes['COLOR_0'] = np.clip(colors.reshape(-1, colors.shape[-1]), 0, 1)
        self.parts.setdefault((name, material), []).append((attributes, triangles))

    def surface(self, name, material, points, weights, *, flip=False, colors=None, uv=None):
        """Join a periodic grid, sharing normals across the longitude seam."""
        pos = world(points)
        h, w = pos.shape[:2]
        i = np.arange(w*h).reshape(h, w)[:-1, :-1].ravel()
        faces = np.vstack([stack(i, i+w, i+1), stack(i+1, i+w, i+w+1)])
        if flip:
            faces = faces[:, ::-1]
        normals = vertex_normals(pos.reshape(-1, 3), faces).reshape(pos.shape)
        normals[:, 0] = normals[:, -1] = normalize(normals[:, 0] + normals[:, -1])
        self.part(name, material, pos, faces, weights, uv, colors, normals)

    def tube(self, name, material, path, width, depth, ref, joint, segments=10,
             groove=0, tint=None):
        """Sweep an elliptical section along a curve, orienting its wide axis with ref."""
        tangent = normalize(np.gradient(path, axis=0))
        across = normalize(np.cross(tangent, np.broadcast_to(ref, tangent.shape)))
        normal = normalize(np.cross(across, tangent))
        a = np.linspace(-PI, PI, segments+1)[None, :]
        radius = 1 + groove * np.cos(a*7)
        pts = (path[:, None] +
               across[:, None] * (np.asarray(width).reshape(-1, 1)*np.sin(a)*radius)[..., None] +
               normal[:, None] * (np.asarray(depth).reshape(-1, 1)*np.cos(a)*radius)[..., None])
        color = None if tint is None else np.broadcast_to(tint, pts.shape)
        if isinstance(joint, dict):
            weights = {j: np.repeat(w, segments+1) for j, w in joint.items()}
        else:
            weights = skin(joint)
        self.surface(name, material, pts, weights, colors=color)

    def finish(self, dest):
        nodes = self.doc['nodes']
        # Preserve rig hierarchy and derive all local transforms from the new bind pose.
        for parent in self.joints:
            for child in nodes[parent].get('children', []):
                relative = np.linalg.solve(self.bind[self.joints.index(parent)],
                                           self.bind[self.joints.index(child)])
                nodes[child].update(translation=relative[:3, 3].tolist(),
                                    rotation=Rotation.from_matrix(relative[:3, :3]).as_quat().tolist())
                nodes[child].pop('scale', None)
        matrices = np.linalg.inv(self.bind).transpose(0, 2, 1).reshape(-1, 16)
        self.doc['skins'] = [dict(joints=self.joints, skeleton=51,
                                  inverseBindMatrices=self.glb.add_accessor(matrices, target=None))]
        total = 0
        for (name, material), parts in self.parts.items():
            attrs = {k: np.vstack([attr[k] for attr, _ in parts]) for k in parts[0][0]}
            offsets = np.cumsum([0] + [len(attr['POSITION']) for attr, _ in parts])
            faces = np.vstack([t.astype(int)+offset for (_, t), offset in zip(parts, offsets)])
            if not np.allclose(np.linalg.norm(attrs['NORMAL'], axis=1), 1, atol=.002):
                raise ValueError(f'Invalid normals on {name}')
            assert np.allclose(attrs['WEIGHTS_0'].sum(axis=1), 1, atol=.0001)
            attributes = {k: self.glb.add_accessor(v, component_type=5121 if k=='JOINTS_0' else 5126,
                                                    include_bounds=k=='POSITION')
                          for k, v in attrs.items()}
            primitive = dict(material=material, attributes=attributes,
                             indices=self.glb.add_accessor(faces.ravel(), component_type=5123, target=34963))
            nodes[52]['children'].append(len(nodes))
            nodes.append(dict(name=name, mesh=len(self.doc['meshes']), skin=0))
            self.doc['meshes'].append(dict(name=name, primitives=[primitive]))
            if name == 'avaturn_body':
                # Preserve the reference expression at full weight and relax the neutral corners.
                pos = attrs['POSITION']
                x, y, z = ((pos - [0, TOP, 0]) / [UNIT, -UNIT, UNIT]).T
                smile = np.exp(-((abs(x)-40)/19)**2-((y-296)/17)**2) * smooth(50, 110, z)
                delta = stack(np.sign(x)*smile, 2.7*smile, .9*smile)*UNIT
                self.glb.set_accessor(attributes['POSITION'], pos-delta)
                change = vertex_normals(pos, faces)-vertex_normals(pos-delta, faces)
                self.glb.add_morph(name, 'referenceSmile', delta, change, 1)
            if name == 'Blink lids':
                delta = self.blink_closed - self.blink_open
                change = vertex_normals(self.blink_closed, faces) - vertex_normals(self.blink_open, faces)
                self.glb.add_morph(name, 'blink', delta, change, 0)
            total += len(faces)
            print(name, len(faces))
        self.glb.write(dest)
        print(total, 'triangles,', dest.stat().st_size, 'bytes')
