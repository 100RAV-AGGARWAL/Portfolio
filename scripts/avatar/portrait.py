"""Surface profiles traced in the front, three-quarter and rear views of the supplied bust."""
from figure import PI, grid, mix, normalize, np, profile, sample, skin, smooth, stack, world


def head(a, y):
    # Height, half-width, temple plane, front and back extents. Chin curves under the jaw.
    radius, origin, front, back = profile([
        (31, 2, -30, -28, -32), (44, 54, -28, 48, -98), (70, 91, -24, 95, -139),
        (105, 108, -22, 122, -157), (140, 113, -20, 132, -161),
        (182, 109, -19, 136, -155), (212, 106, -17, 127, -144),
        (245, 106, -4, 123, -132), (275, 105, 8, 124, -109),
        (301, 103, 20, 126, -90), (323, 96, 35, 126, -63),
        (346, 82, 55, 132, -25), (364, 63, 80, 131, 20),
        (380, 44, 93, 120, 65), (387, 26, 97, 111, 81), (389, 2, 98, 100, 96)], y)
    x = radius*np.sin(a)
    c = np.cos(a)
    z = origin + np.where(c>0, (front-origin)*np.maximum(0, c)**.76, (origin-back)*c)

    def relief(x0, y0, width, height):
        return np.exp(-((abs(x)-x0)/width)**2 - ((y-y0)/height)**2)
    # Brows, orbital cavities and lids, cheekbones, nasal bridge, tip, alae, lips and chin.
    z += smooth(.05, .5, c) * (
        5*relief(48, 191, 36, 13) - 6*relief(45, 215, 31, 18) +
        5*relief(44, 219, 18, 8) + 10*relief(64, 254, 29, 22) +
        18*relief(0, 231, 14, 35) + 26*relief(0, 250, 18, 12) +
        15*relief(20, 258, 9, 9) - 5*relief(12, 263, 6, 4) +
        7*relief(0, 285, 38, 25) + 7*relief(9, 291, 23, 6) +
        9*relief(0, 303, 27, 7) - 4*relief(0, 319, 29, 7) +
        10*relief(0, 348, 38, 21) - 5*relief(46, 300, 10, 12))
    return x, y, z


def eye_light(face, u, v):
    """Balance the baked orbital shade without washing out lashes and pupils."""
    # Work in projected reference coordinates, before blending the temples.
    for cx, cy, tilt in [(356.5, 219.5, -.105), (443.5, 216.5, .1)]:
        region = (abs(u-cx) < 56) & (abs(v-cy) < 38)
        x = u[region]-cx
        y = v[region]-cy-tilt*x
        rgb = face[region]
        socket = np.exp(-((x/32)**2 + ((y-3)/17)**2)**1.6)
        opening = smooth(1.7, .88, (x/19)**2+(y/7.1)**2)
        # Preserve the lid, with more reflected light below it and at the corners.
        bounce = socket*(1-opening)*(.63+.37*smooth(-7, 10, y))
        rgb = mix(rgb, [240, 170, 134], (.52*bounce)[..., None])
        radius = np.hypot(x, y)
        iris = smooth(8.1, 6.1, radius)*smooth(2.8, 5, radius)*opening
        rgb += iris[:, None]*[35, 24, 15]
        glint = np.exp(-((x+2.6)**2+(y+1.8)**2)/1.55**2)
        face[region] = mix(rgb, [255, 252, 242], (.94*glint)[..., None])


def portrait_chart(views):
    a, v = grid(1535, 767, (31, 389))
    x, y, z = head(a, v)
    # The frontal camera is slightly off-axis. Correct parallax at the nose and ears.
    u = 411 + x - .083*z
    u = np.clip(u, 309 + 9*smooth(295, 327, y), 512 - 8*smooth(300, 330, y))
    # Stay inside the beard where the shoulder begins behind the chin.
    extent = np.interp(y, [300, 340, 359, 376, 389], [108, 87, 65, 41, 15])
    u = np.clip(u, 402-extent, 402+extent)
    face = sample(views[1], u, y-.024*x)
    eye_light(face, u, y-.024*x)
    # Blend to the ear-side camera between the outer eye corner and the temple.
    lateral = abs(x)*.36 - z*.936 + 478
    side = sample(views[3], np.clip(lateral, 356, 494), y-4)
    side_weight = smooth(.94, 1.43, abs(a)) * smooth(372, 325, y)
    shade = mix(face, side, side_weight[..., None])
    # Keep shirt pixels below the beard out of the under-chin surface.
    shade = mix(shade, np.array([142, 85, 62]),
                smooth(362, 387, y)[..., None]*smooth(82, 32, z)[..., None])
    # Behind the jaw use the neck view. Sculpted locks sit over the short fade.
    rear = sample(views[6], 448 - np.clip(x, -59, 59), np.clip(y, 318, 346))
    shade = mix(shade, rear, (smooth(1.53, 1.94, abs(a))*smooth(380, 325, y))[..., None])
    hairline = np.interp(abs(a), [0, .48, .74, 1.1, 1.26, 1.48, 1.9, 2.48, PI],
                         [102, 101, 125, 169, 215, 219, 236, 307, 314])
    fade = sample(views[6], 445 - 92*np.sin(a), np.clip(246 + (y-hairline)*.7, 183, 300))
    fade += 8*smooth(2.45, 1.1, abs(a))[..., None]
    return mix(shade, fade, smooth(6, -6, y-hairline)[..., None])


def eyelid_chart(portrait):
    # Fill the photographed eye openings using adjacent skin from the same
    # portrait chart, preserving local colour and light on both sides.
    a, y = grid(1535, 767, (31, 389))
    x, _, _ = head(a, y)
    result = portrait.copy()
    pixel_x = (a/(2*PI)+.5)*1535
    for centre in (-44, 44):
        d = (x-centre)/26
        upper = 204.5 + 4*d*d
        lower = 231 - 3*d*d
        top = sample(portrait, pixel_x, (upper-31)*767/358)
        bottom = sample(portrait, pixel_x, (lower-31)*767/358)
        fill = mix(top, bottom, smooth(upper, lower, y)[..., None])
        lash = np.exp(-((y-(223-4*d*d))/.9)**2)*smooth(.95, .7, abs(d))
        fill *= (1-.23*lash)[..., None]
        area = smooth(1.15, .8, abs(d))*smooth(upper-2, upper+2, y)*smooth(lower+2, lower-2, y)
        result = mix(result, fill, area[..., None])
    return result


def sculpt_head(figure):
    chart = portrait_chart(figure.views)
    mat = figure.material('Portrait', [1]*3, .78, surface=chart)
    a, y = grid(112, 94, (31, 389))
    uv = stack(.5 + a/(2*PI), (y-31)/358)
    figure.surface('avaturn_body', mat, stack(*head(a, y)), skin(5), uv=uv)

    # Each eyelid is a small skinned surface over the photographed eye.
    # Its UVs sample the upper lid so it retains the portrait's skin tone.
    lids, closed, indices, charts, colors = [], [], [], [], []
    lid_material = figure.material('Eyelids', [1]*3, .78, surface=eyelid_chart(chart))
    figure.doc['materials'][lid_material]['alphaMode'] = 'BLEND'
    for centre in (-44, 44):
        u, v = np.meshgrid(np.linspace(-.99, .99, 25), np.linspace(0, 1, 9))
        x = centre + 26*u
        top = 210.3 + 3.3*u*u
        bottom = 224 - 4*u*u
        def points(y):
            radius = np.interp(y, [182, 212, 245], [109, 106, 106])
            angle = np.arcsin(x/radius)
            xx, yy, zz = head(angle, y)
            return stack(xx, yy, zz+2.4), angle
        opened, angle = points(top + v*.16)
        target_y = top + v*(bottom-top)
        shut, target_angle = points(target_y)
        base = len(lids)*opened.size//3
        i = np.arange(opened.shape[0]*opened.shape[1]).reshape(opened.shape[:2])[:-1,:-1].ravel()
        indices.append(np.vstack([stack(i, i+25, i+1), stack(i+1, i+25, i+26)]) + base)
        lids.append(world(opened).reshape(-1, 3))
        closed.append(world(shut).reshape(-1, 3))
        charts.append(stack(.5+target_angle/(2*PI), (target_y-31)/358).reshape(-1, 2))
        alpha = smooth(.99, .77, abs(u))*smooth(0, .12, v)
        shade = np.ones_like(u)
        colors.append(stack(shade, shade, shade, alpha).reshape(-1, 4))
    figure.blink_open = np.vstack(lids)
    figure.blink_closed = np.vstack(closed)
    figure.part('Blink lids', lid_material, figure.blink_open, np.vstack(indices), skin(5),
                uv=np.vstack(charts), colors=np.vstack(colors))

    # Cupped outer helix and concha, angled so the ear sits just outside the jaw.
    a, t = grid(44, 22, (.008, 1))
    ear = figure.material('Ear', [1]*3, .8)
    for sign in [-1, 1]:
        dy = t*np.sin(a)
        dz = t*np.cos(a)
        rim = np.exp(-((t-.79)/.136)**2)
        bowl = np.exp(-((dz+.08)/.44)**2-((dy+.09)/.51)**2)
        # Angle the helix forward and curve the antihelix around the ear bowl.
        ridge = np.exp(-((dz-.21+.65*dy*dy)/.16)**2 - ((dy+.17)/.52)**4)
        lobe = np.exp(-((dy-.64)/.25)**2)
        x = 112 + 6.5*dz - 2.5*dy + 5*rim - 2*bowl + 4*ridge + 2*lobe
        # Keep the concha outside the temple until the back of the rim tucks in.
        x = np.maximum(x, 108 + 1.5*ridge)
        x -= 14*smooth(.89, 1, t)
        points = stack(sign*x, 249+42*dy, -6-30*dz+7*dy-3*rim)
        # Avoid hair and background samples on the boundary of the reference ear.
        texture = sample(figure.views[3], 528+23*dz-8*dy, 248+35*dy)
        value = np.clip((texture.mean(axis=2)-147)/165, -.3, .23)
        tone = .91 + value + .14*rim - .13*bowl + .1*ridge
        color = tone[..., None]*[.73, .332, .212]
        figure.surface('Ears', ear, points, skin(5), colors=color, flip=sign>0)
    sculpt_hair(figure)


def sculpt_hair(figure):
    mat = figure.material('Swept hair', [.015, .012, .011], .68)
    # A continuous crown fills the gaps beneath the raised, swept locks.
    a, t = grid(68, 18, (.002, 1))
    end = np.interp(abs(a), [0, .5, .94, 1.5, 2, PI], [99, 101, 134, 155, 159, 164])
    y = 24+(end-24)*t
    r = np.sqrt(1-((y-149)/125)**2)
    r *= 1-.08*smooth(.76, 1, t)
    cap = stack(118*r*np.sin(a), y, -17 + (162-8*np.cos(a))*r*np.cos(a))
    figure.surface('Quiff', mat, cap, skin(5))
    u = np.linspace(0, 1, 20)
    # Group locks into a swept crest with a shorter return over each temple.
    for i, (x, low, rise, shift, width) in enumerate([
        (-101, 144, 54, -9, 15), (-95, 133, 65, -11, 18), (-82, 120, 67, -10, 21),
        (-62, 109, 72, -7, 23), (-37, 102, 74, 6, 24), (-12, 103, 82, 18, 24),
        (14, 103, 85, 30, 24), (38, 106, 78, 33, 22), (57, 108, 68, 32, 21),
        (76, 119, 58, 19, 20), (88, 134, 54, 11, 19), (98, 149, 54, 2, 17)
    ]):
        z = 122-84*(abs(x)/105)**2
        sweep = 10*np.sin(i*.57+.7)
        path = np.array([[x, low-6, z-12], [x+shift*.13, low-12, z+6],
                         [x+shift*.38-10, low-rise*.46, z+13],
                         [x+shift+sweep, low-rise*.82, z+3], [x+shift+11+sweep, low-rise+7, z*.35],
                         [min(x+shift+19, 91), low-rise+21, -32]])
        points = stack(*profile([[n/5, *p] for n, p in enumerate(path)], u))
        scale = np.interp(u, [0, .15, .46, .8, 1], [.27, .82, 1, .8, .01])
        ref = normalize(stack(.4*x/100, -.26-1.3*u, 1-.94*u))
        figure.tube('Quiff', mat, points, width*scale, 14*scale, ref, 5, 28, .105)
    for i, angle in enumerate(np.linspace(-2.18, 2.18, 28)):
        # Follow the skull around the back, tapering the tips over the fade.
        theta = angle+.54*(1-u)**2+.055*np.sin(u*7+i*.5)
        y = 39 + u*(137+14*np.cos(7*angle))
        r = np.sqrt(1-((y-149)/125)**2)
        r *= 1-.092*smooth(.82, 1, u)
        path = stack(115*r*np.sin(theta), y, -17 - 162*r*np.cos(theta))
        size = np.interp(u, [0, .45, .72, 1], [.03, 1, .95, .02])
        normal = stack(np.sin(theta), -.5*(1-u), -np.cos(theta))
        figure.tube('Quiff', mat, path, 16*size, 10*size, normal, 5, 12, .093)
