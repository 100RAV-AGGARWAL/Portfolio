"""Continuous skin from elbow to fingertips, using the source hands and rig."""
from figure import Rotation, UNIT, normalize, np, profile, smooth, stack, world
from glb import vertex_normals
from scipy.spatial.transform import Slerp


def hand_topology(src, side):
    """Weld the source UV splits and trace the cut at the wrist in face order."""
    xyz = src.accessor(0)
    faces = src.accessor(5).reshape(-1, 3)
    faces = faces[np.all(side*xyz[faces, 0] > .722, axis=1)]
    _, keep, inverse = np.unique(xyz[faces.ravel()].round(6), axis=0,
                                 return_index=True, return_inverse=True)
    keep = faces.ravel()[keep]
    faces = inverse.reshape(-1, 3)
    edges = {(i, j) for a, b, c in faces for i, j in [(a, b), (b, c), (c, a)]}
    boundary = {i: j for i, j in edges if (j, i) not in edges}
    ring = [min(boundary)]
    for _ in range(len(boundary)-1):
        ring.append(boundary[ring[-1]])
    if len(set(ring)) != len(boundary) or boundary[ring[-1]] != ring[0]:
        raise ValueError('Expected a single wrist loop')
    return keep, faces, np.array(ring)


def subdivide(data, faces):
    """One Loop pass on a closed mesh. Smooth positions and bone weights together."""
    a, b, c = faces.T
    edges = stack(np.r_[a, b, c], np.r_[b, c, a])
    pairs, inverse, counts = np.unique(np.sort(edges, axis=1), axis=0,
                                       return_inverse=True, return_counts=True)
    if np.any(counts != 2):
        raise ValueError('Open seam in forearm or hand')
    opposite = np.r_[c, a, b]
    mid = .375*(data[pairs[:, 0]]+data[pairs[:, 1]])
    np.add.at(mid, inverse, .125*data[opposite])
    valence = np.bincount(edges[:, 0], minlength=len(data))
    updated = np.zeros_like(data)
    np.add.at(updated, edges[:, 0], data[edges[:, 1]])
    beta = np.where(valence == 3, .1875, .375/valence)[:, None]
    updated = data + beta*(updated-valence[:, None]*data)
    ab, bc, ca = (inverse+len(data)).reshape(3, -1)
    refined = np.stack([stack(a, ab, ca), stack(b, bc, ab),
                        stack(c, ca, bc), stack(ab, bc, ca)], axis=1)
    return np.vstack([updated, mid]), refined.reshape(-1, 3)


def forearm(figure, side, joint, wrist, direction, rows, material):
    """Extend the hand's boundary rings toward the elbow in the folded pose."""
    src = figure.source
    keep, faces, ring = hand_topology(src, side)
    index = joint+2
    root = figure.base[index, :3, 3]
    axis = normalize(np.asarray(direction)*[side, -side, side])
    dorsal = normalize(np.cross([0, 1, 0], axis))
    basis = np.column_stack([axis, dorsal, np.cross(axis, dorsal)])
    origin = world(wrist)

    def fit(xyz):
        # Slender palm and long fingers. Apply the identical fit to the bone pivots.
        p = np.asarray(xyz-root, dtype=float)
        offset = side*p[..., 0]
        cuff = 1-smooth(.006, .065, offset)
        p[..., 1] -= .008*cuff
        p[..., 2] += .005*cuff
        p[..., 0] *= .945
        p[..., 1] *= .77+.14*cuff
        p[..., 2] *= .795+.12*cuff
        return p

    hand = fit(src.accessor(0)[keep])
    for i in range(index, index+16):
        figure.bind[i, :3, :3] = basis @ figure.base[i, :3, :3]
        figure.bind[i, :3, 3] = origin + basis @ fit(figure.base[i, :3, 3])

    # Generate matching rings around the centre line. Gradually tilt the plane
    # at the wrist so the forearm follows the palm through flexion and extension.
    x = np.linspace(rows[0][0], rows[-1][0], 35)
    y, z, height, depth = profile(sorted(rows), x)
    centre = world(stack(x, y, z))
    distance = side*(x-wrist[0])*UNIT
    angle = np.arctan2(hand[ring, 2]/.028, hand[ring, 1]/.019)
    straight = Rotation.from_matrix([[-1, 0, 0], [0, 0, 1], [0, 1, 0]])
    twist = Slerp([0, 1], Rotation.concatenate([straight, Rotation.from_matrix(basis)]))
    tilt = .56*smooth(.059, 0, distance)
    sections = twist(tilt).as_matrix()
    radial = (sections[:, None, :, 1]*(depth[:, None]*np.cos(angle))[..., None] +
              sections[:, None, :, 2]*(height[:, None]*np.sin(angle))[..., None])
    loops = centre[:, None] + UNIT*radial
    blend = .56 + .44*smooth(0, .03, side*hand[:, 0])
    points = origin + twist(blend).apply(hand)
    cap = centre[0] + [side*.002, 0, 0]
    positions = np.vstack([points, loops.reshape(-1, 3), cap])

    # Reuse the actual hand vertices for the last ring. No separate wrist volume.
    ids = len(hand)+np.arange(len(x)*len(ring)).reshape(len(x), -1)
    near, far = np.vstack([ids[1:], ring]), ids
    forearm_faces = np.vstack([stack(far, np.roll(far, -1, 1), near).reshape(-1, 3),
                               stack(near, np.roll(far, -1, 1), np.roll(near, -1, 1)).reshape(-1, 3),
                               stack(ids[0], len(positions)-1, np.roll(ids[0], -1))])
    weights = np.zeros((len(positions), len(figure.joints)))
    joints = src.accessor(3)[keep]
    joints[(joints == joint) | (joints == joint+1)] = index
    np.add.at(weights, (np.arange(len(hand))[:, None], joints), src.accessor(4)[keep])
    # Keep the palm rigid beyond the heel of the hand. Ease the bend over the
    # last few centimetres of forearm and the first few centimetres of palm.
    along = np.r_[side*hand[:, 0], np.repeat(-distance, len(ring)), -distance[0]]
    flex = smooth(-.045, .035, along)
    weights[len(hand):, index] = 1
    weights *= flex[:, None]
    weights[:, joint+1] += 1-flex

    data, triangles = subdivide(np.column_stack([positions, along, weights]),
                                np.vstack([faces, forearm_faces]))
    points, along, weights = data[:, :3], data[:, 3], data[:, 4:]
    joints = np.argsort(-weights, axis=1)[:, :4]
    values = np.take_along_axis(weights, joints, axis=1)
    values /= values.sum(axis=1, keepdims=True)
    normals = vertex_normals(points, triangles)
    # Both primitives share exactly the same positions, normals, colour and
    # skin weights at the cut, including when a gesture is interrupted.
    uv = stack(np.clip(.5+2.6*(points[:, 2]-origin[2]), 0, 1), np.clip(.64+1.8*along, 0, 1))
    shade = 1-.12*smooth(-.215, -.30, along)
    split = 4*len(faces)
    for name, part in [('Hands', triangles[:split]), ('Forearms', triangles[split:])]:
        indices, remap = np.unique(part.ravel(), return_inverse=True)
        figure.part(name, material, points[indices], remap, (joints[indices], values[indices]),
                    uv=uv[indices], colors=stack(shade, shade, shade)[indices], normals=normals[indices])
