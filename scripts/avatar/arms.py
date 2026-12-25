"""A relaxed crossed-arm bind pose with an articulated watch hand."""
from figure import PI, grid, normalize, np, profile, skin, smooth, stack, world
from hands import forearm


def arms(figure):
    mat = figure.material('Warm skin', [.473, .185, .113], .8)
    neck = figure.material('Neck', [.342, .117, .069], .82)
    grain = figure.rng.normal(0, 5, (512, 512))
    grain += figure.rng.normal(0, 3, (128, 128)).repeat(4, axis=0).repeat(4, axis=1)
    forearms = figure.material('Forearms', [.473, .185, .113], .82,
                               surface=stack(grain, grain, grain)+244)
    a, y = grid(46, 18, (232, 520))
    w, d, z = profile([(232, 70, 75, -25), (300, 76, 77, -18), (378, 83, 93, -11),
                       (432, 89, 99, -1), (520, 129, 126, 0)], y)
    head = smooth(375, 262, y)
    chest = smooth(346, 463, y)
    figure.surface('Neck', neck, stack(w*np.sin(a), y, z+d*np.cos(a)),
                   {5:head, 4:(1-head)*(1-chest), 3:(1-head)*chest},
                   colors=stack(*[.56+.44*smooth(345, 470, y)]*3))

    for side, joint in [(-1, 26), (1, 7)]:
        high = side < 0
        a, v = grid(34, 22, (0, 1))
        z0 = 238 if high else 198
        # Bicep to elbow, leaving the underarm covered even as the arm lifts.
        x, y, z, r, depth = profile([
            (0, 244, 538, 55, 56, 59), (.5, 266, 686, 138, 74, 74),
            (.78, 271, 765, 186, 68, 68), (.91, 268, 807, z0-15, 54, 57),
            (1, 266, 841, z0, 24, 26)], v)
        elbow_drop = 7 if high else 17
        y += elbow_drop*smooth(.42, .96, v)
        figure.surface('Upper arms', mat, stack(side*x+r*np.sin(a), y, z+depth*np.cos(a)),
                       skin(joint, joint+1, .33*smooth(.69, 1, v)))

        # Elbow to wrist, with a gentle taper from the muscle belly to the ulna.
        # Columns give x, y, z and the vertical and front-to-back radii.
        if high:
            rows = [(-336, 799, 231, 10, 10), (-327, 799, 233, 33, 33),
                    (-306, 797, 237, 53, 51), (-272, 793, 241, 62, 60),
                    (-218, 787, 250, 66, 64), (-155, 781, 257, 62, 60),
                    (-86, 776, 260, 55, 52), (-13, 769, 259, 45, 41),
                    (50, 766, 254, 40, 34), (76, 766, 250, 38, 30),
                    (93, 766, 246, 37, 26)]
            wrist, direction = [102, 766, 244], [1, .19, -.69]
        else:
            rows = [(335, 810, 201, 10, 10), (327, 811, 203, 32, 32),
                    (308, 811, 206, 51, 50), (271, 814, 211, 62, 60),
                    (215, 820, 218, 64, 62), (145, 829, 225, 60, 56),
                    (78, 831, 226, 50, 45), (10, 820, 211, 42, 36),
                    (-15, 812, 201, 38, 30), (-27, 808, 196, 37, 26)]
            wrist, direction = [-36, 806, 193], [-1, -.16, -.75]

        for j, anchor in [(joint, [side*219, 460, 0]), (joint+1, [side*271, 794+elbow_drop, z0])]:
            figure.bind[j, :3, :3] = np.eye(3)
            figure.bind[j, :3, 3] = world(anchor)
        forearm(figure, side, joint, wrist, direction, rows, forearms)
    watch(figure)


def watch(figure):
    steel = figure.material('Brushed silver', [.69, .69, .65], .27, .88)
    dark = figure.material('Slate dial', [.043, .052, .06], .32, .4)
    center = np.array([58, 766, 253])
    along = normalize(np.array([1., -.025, -.15]))
    normal = normalize(np.array([0., -.79, .61]))
    across = normalize(np.cross(normal, along))
    normal = np.cross(along, across)

    def coord(x, y, z):
        return center + x[..., None]*along + y[..., None]*across + z[..., None]*normal

    # Individual fluted links wrap around a continuous elliptical strap.
    a, x = grid(60, 3, (-14, 14))
    figure.surface('Bracelet', steel, coord(x, 40*np.sin(a), 40*np.cos(a)), skin(27), flip=True)
    for i in range(24):
        angle = i*PI/12
        for offset, half in [(-12, 4), (0, 8), (12, 4)]:
            a, x = grid(8, 3, (-1, 1))
            t = angle + (.11 if offset else 0) + .127*np.cos(a)
            d = 2.3*np.sin(a) + np.cos(x*1.5)
            p = coord(offset+x*half, (40+d)*np.sin(t), (40+d)*np.cos(t))
            figure.surface('Bracelet', steel, p, skin(27))

    def disc(name, material, radii):
        a, t = grid(48, len(radii)-1, (0, len(radii)-1))
        h, r = np.array(radii)[t.astype(int)].transpose(2, 0, 1)
        figure.surface(name, material, coord(r*np.cos(a), r*np.sin(a), h-10), skin(27))

    disc('Bezel', steel, [(42, 26), (46, 30), (54, 30), (57, 28), (57, 25), (55, 24)])
    disc('Dial', dark, [(55, 25), (55, .02)])
    for i in range(12):
        t = i*PI/6
        r = np.array([19., 23.])
        path = coord(r*np.cos(t), r*np.sin(t), np.array([45.5, 45.5]))
        figure.tube('Indices', steel, path, .87, .87, normal, 27, 5)
    for dx, dy in [(-12, -9), (16, -11)]:
        path = coord(np.array([0, dx]), np.array([0, dy]), np.array([46., 46.]))
        figure.tube('Indices', steel, path, 1.2, 1.2, normal, 27, 6)
