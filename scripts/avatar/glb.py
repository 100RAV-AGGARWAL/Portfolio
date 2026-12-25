"""Small, lossless GLB editing helpers for the portfolio's authored avatar.

Only JSON fields and accessor bytes explicitly edited by the caller change.
Existing UVs, indices, joints, inverse bind matrices and embedded images retain
their storage. Requires NumPy; supports uncompressed, single-buffer GLB 2 files.
"""

from __future__ import annotations

import copy
import json
from pathlib import Path
import struct

import numpy as np


COMPONENT_DTYPES = {
    5120: np.dtype("i1"),
    5121: np.dtype("u1"),
    5122: np.dtype("<i2"),
    5123: np.dtype("<u2"),
    5125: np.dtype("<u4"),
    5126: np.dtype("<f4"),
}
TYPE_WIDTHS = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
JSON_CHUNK = 0x4E4F534A
BIN_CHUNK = 0x004E4942


class Glb:
    """Editable glTF document and its original binary buffer."""

    def __init__(self, document, binary, extra_chunks=()):
        self.document = document
        self.binary = bytearray(binary)
        self.extra_chunks = list(extra_chunks)

    @classmethod
    def read(cls, path):
        data = Path(path).read_bytes()
        if len(data) < 20:
            raise ValueError("GLB is too short")
        magic, version, total = struct.unpack_from("<4sII", data)
        if magic != b"glTF" or version != 2 or total != len(data):
            raise ValueError("Expected a complete GLB 2 file")
        document = None
        binary = None
        extra = []
        offset = 12
        while offset < len(data):
            if offset + 8 > len(data):
                raise ValueError("Incomplete GLB chunk header")
            size, kind = struct.unpack_from("<II", data, offset)
            offset += 8
            if offset + size > len(data):
                raise ValueError("GLB chunk extends beyond the file")
            chunk = data[offset : offset + size]
            offset += size
            if kind == JSON_CHUNK:
                if document is not None:
                    raise ValueError("Duplicate GLB JSON chunk")
                document = json.loads(chunk)
            elif kind == BIN_CHUNK:
                if binary is not None:
                    raise ValueError("Duplicate GLB binary chunk")
                binary = chunk
            else:
                extra.append((kind, chunk))
        if document is None or binary is None:
            raise ValueError("GLB requires JSON and binary chunks")
        buffers = document.get("buffers", [])
        if len(buffers) != 1 or buffers[0].get("uri"):
            raise ValueError("Only one embedded buffer is supported")
        if buffers[0]["byteLength"] > len(binary):
            raise ValueError("Declared buffer extends beyond the binary chunk")
        return cls(document, binary, extra)

    def clone(self):
        return Glb(copy.deepcopy(self.document), self.binary, self.extra_chunks)

    def _accessor_view(self, index):
        accessor = self.document["accessors"][index]
        if "sparse" in accessor or "bufferView" not in accessor:
            raise ValueError("Sparse or bufferless accessors are not supported")
        view = self.document["bufferViews"][accessor["bufferView"]]
        if view.get("buffer", 0) != 0:
            raise ValueError("Accessor refers to an external buffer")
        if "EXT_meshopt_compression" in view.get("extensions", {}):
            raise ValueError("Compressed buffer views require decompression first")
        dtype = COMPONENT_DTYPES[accessor["componentType"]]
        width = TYPE_WIDTHS[accessor["type"]]
        stride = view.get("byteStride", dtype.itemsize * width)
        relative_offset = accessor.get("byteOffset", 0)
        count = accessor["count"]
        byte_end = relative_offset + (max(count - 1, 0) * stride + dtype.itemsize * width if count else 0)
        if byte_end > view["byteLength"]:
            raise ValueError("Accessor exceeds its buffer view")
        return np.ndarray(
            shape=(count, width),
            dtype=dtype,
            buffer=self.binary,
            offset=view.get("byteOffset", 0) + relative_offset,
            strides=(stride, dtype.itemsize),
        )

    def accessor(self, index):
        """Return raw components, without normalized conversion, as an owned array."""
        return self._accessor_view(index).copy()

    def set_accessor(self, index, values, update_bounds=True):
        """Overwrite an existing same-size accessor without relocating other data."""
        values = np.asarray(values)
        target = self._accessor_view(index)
        if values.ndim == 1 and target.shape[1] == 1:
            values = values.reshape(-1, 1)
        if values.shape != target.shape:
            raise ValueError(f"Accessor shape changed: {target.shape} -> {values.shape}")
        if not np.isfinite(values).all():
            raise ValueError("Accessor values must be finite")
        if target.dtype.kind in "iu":
            limits = np.iinfo(target.dtype)
            if (values < limits.min).any() or (values > limits.max).any() or not np.equal(values, np.floor(values)).all():
                raise ValueError("Integer accessor values would be truncated or overflow")
        target[:] = values
        accessor = self.document["accessors"][index]
        if update_bounds and ("min" in accessor or "max" in accessor):
            accessor["min"] = target.min(axis=0).tolist()
            accessor["max"] = target.max(axis=0).tolist()

    def add_accessor(self, values, accessor_type=None, component_type=5126, include_bounds=False, target=34962, name=None):
        """Append aligned buffer storage and return its accessor index."""
        values = np.asarray(values)
        if values.ndim == 1:
            values = values.reshape(-1, 1)
        if values.ndim != 2 or not len(values) or not np.isfinite(values).all():
            raise ValueError("New accessor must be a nonempty, finite matrix")
        if accessor_type is None:
            accessor_type = {1: "SCALAR", 2: "VEC2", 3: "VEC3", 4: "VEC4", 16: "MAT4"}.get(values.shape[1])
        if accessor_type not in TYPE_WIDTHS or TYPE_WIDTHS[accessor_type] != values.shape[1]:
            raise ValueError("Accessor type does not match its component count")
        dtype = COMPONENT_DTYPES[component_type]
        if dtype.kind in "iu":
            limits = np.iinfo(dtype)
            if (values < limits.min).any() or (values > limits.max).any() or not np.equal(values, np.floor(values)).all():
                raise ValueError("Integer accessor values would be truncated or overflow")
        values = np.ascontiguousarray(values, dtype=dtype)
        self.binary.extend(b"\0" * (-len(self.binary) % 4))
        offset = len(self.binary)
        raw = values.tobytes()
        self.binary.extend(raw)
        views = self.document.setdefault("bufferViews", [])
        view = {"buffer": 0, "byteOffset": offset, "byteLength": len(raw)}
        if target is not None:
            view["target"] = target
        view_index = len(views)
        views.append(view)
        accessor = {"bufferView": view_index, "byteOffset": 0, "componentType": component_type, "count": len(values), "type": accessor_type}
        if include_bounds:
            accessor["min"] = values.min(axis=0).tolist()
            accessor["max"] = values.max(axis=0).tolist()
        if name:
            accessor["name"] = name
        accessors = self.document.setdefault("accessors", [])
        result = len(accessors)
        accessors.append(accessor)
        self.document["buffers"][0]["byteLength"] = len(self.binary)
        return result

    def mesh(self, name):
        matches = [mesh for mesh in self.document.get("meshes", []) if mesh.get("name") == name]
        if len(matches) != 1:
            raise ValueError(f"Expected exactly one mesh named {name!r}")
        return matches[0]

    def add_morph(self, mesh_name, name, position_delta, normal_delta=None, weight=0.0):
        """Append a relative glTF morph to a single-primitive mesh."""
        mesh = self.mesh(mesh_name)
        if len(mesh["primitives"]) != 1:
            raise ValueError("Morph helper expects a single-primitive mesh")
        primitive = mesh["primitives"][0]
        count = self.document["accessors"][primitive["attributes"]["POSITION"]]["count"]
        position_delta = np.asarray(position_delta)
        if position_delta.shape != (count, 3):
            raise ValueError("Morph position count does not match the mesh")
        if normal_delta is not None and np.asarray(normal_delta).shape != (count, 3):
            raise ValueError("Morph normal count does not match the mesh")
        targets = primitive.setdefault("targets", [])
        extras = mesh.setdefault("extras", {})
        names = extras.setdefault("targetNames", [f"target_{i}" for i in range(len(targets))])
        if name in names or len(names) != len(targets):
            raise ValueError("Morph target names are duplicated or inconsistent")
        if not np.isfinite(weight):
            raise ValueError("Morph weight must be finite")
        new_target = {"POSITION": self.add_accessor(position_delta, "VEC3", include_bounds=True, name=f"{name}_position")}
        if normal_delta is not None:
            new_target["NORMAL"] = self.add_accessor(normal_delta, "VEC3", name=f"{name}_normal")
        result = len(targets)
        targets.append(new_target)
        names.append(name)
        weights = mesh.setdefault("weights", [0.0] * result)
        if len(weights) != result:
            raise ValueError("Existing morph weights are inconsistent")
        weights.append(float(weight))
        # An instance's weights override mesh weights; extend any such instances.
        mesh_index = self.document["meshes"].index(mesh)
        for node in self.document.get("nodes", []):
            if node.get("mesh") == mesh_index and "weights" in node:
                node["weights"].append(float(weight))
        return result

    def write(self, path):
        """Export a complete GLB, retaining untouched binary bytes and chunks."""
        self.document["buffers"][0]["byteLength"] = len(self.binary)
        json_bytes = json.dumps(self.document, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode("utf-8")
        json_bytes += b" " * (-len(json_bytes) % 4)
        binary = bytes(self.binary)
        binary += b"\0" * (-len(binary) % 4)
        chunks = [(JSON_CHUNK, json_bytes), (BIN_CHUNK, binary), *self.extra_chunks]
        total = 12 + sum(8 + len(data) for _, data in chunks)
        output = bytearray(struct.pack("<4sII", b"glTF", 2, total))
        for kind, data in chunks:
            output.extend(struct.pack("<II", len(data), kind))
            output.extend(data)
        path = Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(output)


def vertex_normals(positions, indices):
    """Area-weighted normals for an indexed triangle mesh, matching Three.js."""
    positions = np.asarray(positions, dtype=np.float64)
    triangles = np.asarray(indices).reshape(-1, 3)
    face = np.cross(positions[triangles[:, 1]] - positions[triangles[:, 0]], positions[triangles[:, 2]] - positions[triangles[:, 0]])
    normals = np.zeros_like(positions)
    for corner in range(3):
        np.add.at(normals, triangles[:, corner], face)
    length = np.linalg.norm(normals, axis=1, keepdims=True)
    return np.divide(normals, length, out=np.zeros_like(normals), where=length > 1e-15).astype(np.float32)
