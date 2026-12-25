"""Validate an avatar mesh edit against its unchanged source GLB.

This checks structural invariants and geometric damage, not photographic
likeness. Render review from the actual portfolio camera is still required.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

from glb import Glb


def triangle_comparison(before, after, indices):
    triangles = np.asarray(indices).reshape(-1, 3)
    def crosses(position):
        return np.cross(position[triangles[:, 1]] - position[triangles[:, 0]], position[triangles[:, 2]] - position[triangles[:, 0]])
    original = crosses(before.astype(np.float64))
    candidate = crosses(after.astype(np.float64))
    original_area = np.linalg.norm(original, axis=1)
    candidate_area = np.linalg.norm(candidate, axis=1)
    valid = original_area > 1e-12
    dot = np.sum(original[valid] * candidate[valid], axis=1)
    ratio = candidate_area[valid] / original_area[valid]
    cosine = dot / np.maximum(original_area[valid] * candidate_area[valid], 1e-30)
    edges = np.stack([
        after[triangles[:, 1]] - after[triangles[:, 0]],
        after[triangles[:, 2]] - after[triangles[:, 1]],
        after[triangles[:, 0]] - after[triangles[:, 2]],
    ], axis=1).astype(np.float64)
    edge_squares = np.sum(edges * edges, axis=2)
    # Equilateral triangles score 1; a collapsed triangle scores 0.
    quality = 2 * np.sqrt(3) * candidate_area / np.maximum(edge_squares.sum(axis=1), 1e-30)
    return {
        "triangles": len(triangles),
        "sourceDegenerateTriangles": int((~valid).sum()),
        "newDegenerateTriangles": int((candidate_area[valid] <= 1e-12).sum()),
        "invertedTriangleNormals": int((cosine <= 0).sum()),
        "minimumAreaRatio": float(ratio.min()) if len(ratio) else None,
        "maximumAreaRatio": float(ratio.max()) if len(ratio) else None,
        "minimumNormalCosine": float(cosine.min()) if len(cosine) else None,
        "minimumTriangleQuality": float(quality[valid].min()) if valid.any() else None,
        "medianTriangleQuality": float(np.median(quality[valid])) if valid.any() else None,
        "trianglesBelowQuality0_01": int((quality[valid] < 0.01).sum()),
        "minimumAreaSquareMeters": float(candidate_area[valid].min() / 2) if valid.any() else None,
    }


def facial_widths(positions):
    """Reproducible frontal bands in this avatar's bind-space coordinates.

    These geometric measurements are not inferred photographic anatomy. Their
    exact Y/Z ranges are included so comparisons cannot hide a changed mask.
    """
    positions = np.asarray(positions)
    front = (positions[:, 2] > 0.045) & (np.abs(positions[:, 0]) < 0.09)
    bands = {"chin": [1.575, 1.595], "jaw": [1.595, 1.620], "cheeks": [1.635, 1.665], "eyes": [1.672, 1.687], "brow": [1.695, 1.715]}
    result = {"mask": {"zAboveMeters": 0.045, "absoluteXBelowMeters": 0.09}, "bands": {}}
    for name, (low, high) in bands.items():
        vertices = positions[front & (positions[:, 1] >= low) & (positions[:, 1] <= high)]
        if not len(vertices):
            continue
        left, right = float(vertices[:, 0].min()), float(vertices[:, 0].max())
        result["bands"][name] = {"yRangeMeters": [low, high], "xBoundsMeters": [left, right], "widthMeters": right - left}
    cheek_width = result["bands"].get("cheeks", {}).get("widthMeters")
    if cheek_width:
        for band in result["bands"].values():
            band["widthRelativeToCheeks"] = band["widthMeters"] / cheek_width
    return result


def validate(original, candidate, allow_hair=False):
    source = original if isinstance(original, Glb) else Glb.read(original)
    edited = candidate if isinstance(candidate, Glb) else Glb.read(candidate)
    errors = []
    report = {
        "valid": False, "errors": errors, "meshes": [], "checks": {},
        "sourceGlbBytes": None if isinstance(original, Glb) else Path(original).stat().st_size,
        "candidateGlbBytes": None if isinstance(candidate, Glb) else Path(candidate).stat().st_size,
        "sourceBinaryBytes": len(source.binary), "candidateBinaryBytes": len(edited.binary),
        "validationPolicy": {
            "allowHairPositionNormalTangentEdits": bool(allow_hair),
            "degenerateTriangleDoubleAreaThreshold": 1e-12,
            "invertedTriangleMaximumNormalAngleDegrees": 90,
            "normalLengthTolerance": 0.002,
            "floatSkinWeightSumTolerance": 0.0001,
            "limitations": "Checks geometry integrity; does not prove likeness, detect all self-intersections, or validate runtime shaders.",
        },
    }
    def check(name, okay):
        report["checks"][name] = bool(okay)
        if not okay:
            errors.append(name)
    # Morph weights may legitimately be added to nodes. All transforms and
    # hierarchy, inverse bind matrices and animation bindings must still match.
    def neutral_nodes(doc):
        return [{key: value for key, value in node.items() if key != "weights"} for node in doc.get("nodes", [])]
    check("nodeHierarchyAndTransformsPreserved", neutral_nodes(source.document) == neutral_nodes(edited.document))
    for field in ("skins", "scenes", "scene", "animations", "materials", "textures", "images", "samplers"):
        check(f"{field}Preserved", source.document.get(field) == edited.document.get(field))
    check("meshCountPreserved", len(source.document.get("meshes", [])) == len(edited.document.get("meshes", [])))
    for index in range(len(edited.document.get("accessors", []))):
        try:
            values = edited.accessor(index)
            if not np.isfinite(values).all():
                errors.append(f"Accessor {index} has nonfinite values")
        except (KeyError, ValueError, IndexError, TypeError) as error:
            errors.append(f"Accessor {index}: {error}")
    # Every original embedded image and inverse bind matrix is unchanged.
    for index, image in enumerate(source.document.get("images", [])):
        if "bufferView" not in image:
            continue
        a = source.document["bufferViews"][image["bufferView"]]
        b = edited.document["bufferViews"][edited.document["images"][index]["bufferView"]]
        ab = bytes(source.binary[a.get("byteOffset", 0):a.get("byteOffset", 0) + a["byteLength"]])
        bb = bytes(edited.binary[b.get("byteOffset", 0):b.get("byteOffset", 0) + b["byteLength"]])
        check(f"image{index}BytesPreserved", ab == bb)
    for index, skin in enumerate(source.document.get("skins", [])):
        if "inverseBindMatrices" in skin:
            check(f"skin{index}BindMatricesPreserved", np.array_equal(source.accessor(skin["inverseBindMatrices"]), edited.accessor(edited.document["skins"][index]["inverseBindMatrices"])))
    for mesh_index, original_mesh in enumerate(source.document.get("meshes", [])):
        if mesh_index >= len(edited.document.get("meshes", [])):
            continue
        mesh = edited.document["meshes"][mesh_index]
        name = original_mesh.get("name", str(mesh_index))
        check(f"{name}.namePreserved", name == mesh.get("name", str(mesh_index)))
        check(f"{name}.primitiveCountPreserved", len(original_mesh["primitives"]) == len(mesh["primitives"]))
        for primitive_index, before_primitive in enumerate(original_mesh["primitives"]):
            if primitive_index >= len(mesh["primitives"]):
                continue
            after_primitive = mesh["primitives"][primitive_index]
            prefix = f"{name}.{primitive_index}"
            before_attributes = before_primitive["attributes"]
            after_attributes = after_primitive["attributes"]
            check(f"{prefix}.attributeSetPreserved", set(before_attributes) == set(after_attributes))
            check(f"{prefix}.materialPreserved", before_primitive.get("material") == after_primitive.get("material"))
            check(f"{prefix}.triangleModePreserved", before_primitive.get("mode", 4) == after_primitive.get("mode", 4) == 4)
            editable_geometry = name == "avaturn_body" or (allow_hair and name == "avaturn_hair_0")
            if not editable_geometry:
                check(f"{prefix}.morphTargetsPreserved", before_primitive.get("targets", []) == after_primitive.get("targets", []))
                check(f"{prefix}.morphWeightsPreserved", original_mesh.get("weights", []) == mesh.get("weights", []))
            try:
                before = source.accessor(before_attributes["POSITION"])
                after = edited.accessor(after_attributes["POSITION"])
                original_indices = source.accessor(before_primitive["indices"])
                indices = edited.accessor(after_primitive["indices"])
                check(f"{prefix}.indicesPreserved", np.array_equal(original_indices, indices))
                check(f"{prefix}.vertexCountPreserved", before.shape == after.shape)
                check(f"{prefix}.indicesInBounds", bool(indices.min() >= 0 and indices.max() < len(after)))
                for attribute in before_attributes:
                    if attribute in ("POSITION", "NORMAL", "TANGENT") and editable_geometry:
                        continue
                    if attribute not in after_attributes:
                        continue
                    check(f"{prefix}.{attribute}Preserved", np.array_equal(source.accessor(before_attributes[attribute]), edited.accessor(after_attributes[attribute])))
                if before.shape != after.shape or not np.array_equal(indices, original_indices):
                    continue
                displacement = np.linalg.norm(after - before, axis=1)
                geometry = triangle_comparison(before, after, indices)
                info = {"name": name, "vertices": len(after), "changedVertices": int((displacement > 1e-7).sum()), "maximumDisplacementMeters": float(displacement.max()), "baseGeometry": geometry, "morphs": [], "sourceBoundsMeters": [before.min(axis=0).tolist(), before.max(axis=0).tolist()], "candidateBoundsMeters": [after.min(axis=0).tolist(), after.max(axis=0).tolist()]}
                report["meshes"].append(info)
                used = np.unique(indices)
                info["unusedVertices"] = len(after) - len(used)
                if name == "avaturn_body":
                    info["sourceFacialWidths"] = facial_widths(before)
                    info["candidateFacialWidths"] = facial_widths(after)
                if "NORMAL" in after_attributes:
                    normals = edited.accessor(after_attributes["NORMAL"])
                    check(f"{prefix}.normalCountMatches", normals.shape == after.shape)
                    lengths = np.linalg.norm(normals[used], axis=1)
                    info["normals"] = {"minimumLength": float(lengths.min()), "maximumLength": float(lengths.max()), "maximumUnitLengthError": float(np.abs(lengths - 1).max()), "nonUnitUsedVertices": int((np.abs(lengths - 1) > 0.002).sum())}
                    check(f"{prefix}.usedNormalsAreUnitLength", bool(np.all(np.abs(lengths - 1) <= 0.002)))
                if "WEIGHTS_0" in after_attributes:
                    accessor = edited.document["accessors"][after_attributes["WEIGHTS_0"]]
                    skin_weights = edited.accessor(after_attributes["WEIGHTS_0"]).astype(np.float64)
                    quantization = 0
                    if accessor.get("normalized") and accessor["componentType"] in (5121, 5123):
                        divisor = 255 if accessor["componentType"] == 5121 else 65535
                        skin_weights /= divisor
                        quantization = skin_weights.shape[1] / divisor
                    sums = skin_weights[used].sum(axis=1)
                    info["skinWeights"] = {"minimumSum": float(sums.min()), "maximumSum": float(sums.max()), "maximumSumError": float(np.abs(sums - 1).max()), "negativeComponents": int((skin_weights < 0).sum())}
                    check(f"{prefix}.skinWeightsNormalized", bool(np.all(np.abs(sums - 1) <= max(0.0001, quantization)) and np.all(skin_weights >= 0)))
                if geometry["newDegenerateTriangles"] or geometry["invertedTriangleNormals"]:
                    errors.append(f"{prefix} introduces a degenerate or inverted base triangle")
                targets = after_primitive.get("targets", [])
                names = mesh.get("extras", {}).get("targetNames", [])
                weights = mesh.get("weights", [0.0] * len(targets))
                check(f"{prefix}.morphWeightsMatch", len(weights) == len(targets))
                if names:
                    check(f"{prefix}.morphNamesMatch", len(names) == len(targets) and len(set(names)) == len(names))
                default_position = after.copy()
                default_normals = edited.accessor(after_attributes["NORMAL"]) if "NORMAL" in after_attributes else None
                for target_index, target in enumerate(targets):
                    delta = edited.accessor(target["POSITION"])
                    if delta.shape != after.shape:
                        errors.append(f"{prefix} morph {target_index} has wrong vertex count")
                        continue
                    target_geometry = triangle_comparison(after, after + delta, indices)
                    target_geometry["name"] = names[target_index] if target_index < len(names) else str(target_index)
                    target_geometry["maximumDisplacementMeters"] = float(np.linalg.norm(delta, axis=1).max())
                    info["morphs"].append(target_geometry)
                    if target_geometry["newDegenerateTriangles"] or target_geometry["invertedTriangleNormals"]:
                        errors.append(f"{prefix} morph {target_geometry['name']} introduces a degenerate or inverted triangle at weight 1")
                    if "NORMAL" in target:
                        normal = edited.accessor(target["NORMAL"])
                        check(f"{prefix}.morph{target_index}NormalCountMatches", normal.shape == after.shape)
                        if default_normals is not None and normal.shape == default_normals.shape and target_index < len(weights):
                            default_normals += normal * weights[target_index]
                    if target_index < len(weights):
                        default_position += delta * weights[target_index]
                info["defaultExpressionGeometry"] = triangle_comparison(before, default_position, indices)
                if default_normals is not None:
                    # glTF morph normals are intentionally not unit length;
                    # the vertex shader normalizes the blended result.
                    lengths = np.linalg.norm(default_normals[used], axis=1)
                    info["defaultExpressionNormals"] = {"minimumUnnormalizedLength": float(lengths.min()), "maximumUnnormalizedLength": float(lengths.max()), "normalizesInVertexShader": True}
                    check(f"{prefix}.defaultMorphNormalsNonzero", bool(np.all(lengths > 1e-6)))
                if info["defaultExpressionGeometry"]["newDegenerateTriangles"] or info["defaultExpressionGeometry"]["invertedTriangleNormals"]:
                    errors.append(f"{prefix} default expression introduces a degenerate or inverted triangle")
            except (KeyError, ValueError, IndexError, TypeError) as error:
                errors.append(f"{prefix}: {error}")
    report["valid"] = not errors
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--original", required=True)
    parser.add_argument("--candidate", required=True)
    parser.add_argument("--output")
    parser.add_argument("--allow-hair", action="store_true", help="Permit only hair POSITION/NORMAL/TANGENT changes; retain hair topology, UVs and skinning")
    args = parser.parse_args()
    report = validate(args.original, args.candidate, allow_hair=args.allow_hair)
    report["sourceSha256"] = hashlib.sha256(Path(args.original).read_bytes()).hexdigest()
    report["candidateSha256"] = hashlib.sha256(Path(args.candidate).read_bytes()).hexdigest()
    content = json.dumps(report, indent=2)
    if args.output:
        path = Path(args.output)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content + "\n", encoding="utf-8")
    print(content)
    raise SystemExit(0 if report["valid"] else 1)


if __name__ == "__main__":
    main()
