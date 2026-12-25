"""Fitted cotton tee and relaxed trousers from the supplied body turnaround."""
from figure import PI, UNIT, TOP, grid, mix, np, profile, sample, skin, smooth, stack


def shirt(a, v):
    c, s = np.cos(a), np.sin(a)
    # The front neck drops lower than the back. Let this asymmetry die out at the chest.
    y = v + (30+61*c+13*np.cos(2*a))*smooth(600, 360, v)
    w, front, back = profile([
        (360, 87, 115, 107), (367, 98, 120, 112), (377, 122, 132, 123),
        (398, 199, 150, 153), (423, 248, 155, 171), (460, 253, 164, 189),
        (545, 230, 185, 191), (645, 223, 197, 176), (750, 231, 184, 155),
        (850, 235, 180, 150), (940, 245, 185, 161), (1030, 265, 201, 180),
        (1087, 282, 205, 186), (1110, 277, 206, 190), (1135, 288, 216, 203),
        (1150, 282, 216, 207), (1190, 291, 211, 213), (1228, 302, 210, 214)], v)
    x = s*w
    z = np.where(c>0, c*front, c*back)
    # Creases converge on the collar. Below the elbows the jersey gathers at the hips.
    drape = (np.sin(15*a+.004*v) + .6*np.sin(23*a-.008*v))*smooth(365, 430, v)
    fold = 3*drape + 2.3*np.sin(8*a+.016*v)
    # A large diagonal tuck runs from the left hip up under the arm.
    for centre, slope, curve, depth, spread, focus in [
            (1020, -.31, 0, 7, 52, 104), (1094, -.36, -.0011, 15, 63, 4),
            (1123, .18, .0016, 13, 41, -172), (1169, -.26, -.0011, 9, 39, 131),
            (1193, -.05, -.0008, 5, 26, 53)]:
        d = (v-centre-slope*x-curve*x*x)/spread
        fold += (depth*(np.exp(-7*d*d)-np.exp(-15*(d+.39)**2)) *
                 smooth(-.12, .6, c)*np.exp(-((x-focus)/183)**2))
    # Tension fans from each armpit across the side and back panels.
    for start, slope in [(567, 1.1), (613, .65), (662, .28), (705, -.32)]:
        d = (v-start+slope*z)/30
        fold += (7*np.exp(-d*d)-5*np.exp(-2*(d-1)**2))*smooth(.1, .95, abs(s))*smooth(.42, -.15, c)
    fold *= smooth(1210, 1173, v)*.75+.25
    seam = (np.exp(-((v-1198)/5)**2) + np.exp(-((v-365)/3)**2))*2
    # Ease the back quarters around the seat without flaring the side silhouette.
    ease = smooth(960, 1170, v)*smooth(.12, -.55, c)*(2*c*s)**2
    x *= 1 + .105*ease
    z *= 1 + .18*ease
    x += (fold+seam)*s
    z += (fold+seam)*c
    # The curved hem sits higher at both side seams than over the fly or seat.
    hem = (22 + 40*c*c - 6*c + 4*np.sin(4*a))*smooth(887, 1228, v)
    return stack(x, y+hem, z)


def drape(views, a, v):
    """Transfer local shading from the visible cotton between elbows and hem."""
    front, left, rear, right = views
    c, s = np.cos(a), np.sin(a)
    t = np.clip((v-883)/345, 0, 1)
    x = s*(94+23*t)
    f = sample(front, 416+x, 198+t*(107+18*c*c))
    b = sample(rear, 447-x, 155+t*(154+16*c*c))
    side = mix(sample(left, 455-81*c, 202+97*t),
               sample(right, 406+81*c, 205+94*t), smooth(-.6, .6, s)[..., None])
    detail = mix(side, np.where(c[..., None]>0, f, b), smooth(.1, .55, abs(c))[..., None])
    # Remove the warm/cool cast of the two different lighting directions.
    return [245, 233, 219] + (np.clip(detail.mean(axis=2, keepdims=True), 192, 249)-237)*1.22


def jersey(figure):
    a, v = grid(1023, 767, (360, 1228))
    x, y, z = np.moveaxis(shirt(a, v), -1, 0)
    # Match the original bust to the body captures along the folded forearms.
    chest = sample(figure.views[1], 412+np.clip(x, -180, 174), np.clip(y, 378, 700))
    rear = sample(figure.views[6], 448-.8*x, 484 + .36*(v-360))
    weave = (rear-rear.mean(axis=(0, 1)))*.45 + [242, 229, 212]
    collar = smooth(358, 390, v) * smooth(392, 441, y)
    front = (smooth(.32, .75, np.cos(a))*smooth(729, 675, y)*collar)[..., None]
    atlas = mix(weave, chest, front)
    atlas = mix(atlas, drape(figure.body_views, a, v), smooth(831, 935, v)[..., None])
    fabric = figure.material('Ivory cotton', [1]*3, .96, surface=atlas)
    a, v = grid(84, 85, (360, 1228))
    points = shirt(a, v)

    def shirt_weights(v):
        hip = smooth(898, 1190, v)
        chest = smooth(1020, 760, v)
        return {3: chest, 1: (1-chest)*(1-hip), 0: (1-chest)*hip}

    figure.surface('Tee', fabric, points, shirt_weights(v),
                   uv=stack(.5+a/(2*PI), (v-360)/868))
    trim = figure.material('Ribbed cotton', [.93, .827, .69], .96)
    for y, joint, width in [(362, 3, 6.5), (370, 3, 2.1), (1198, 0, 1.6), (1227, 0, 3.5)]:
        a = np.linspace(-PI, PI, 97)
        path = shirt(a, np.full_like(a, y))
        figure.tube('Stitching', trim, path, width, width, [0, 1, 0], joint, 6)

    for side in [-1, 1]:
        v = np.linspace(718, 1228, 61)
        path = shirt(np.full_like(v, side*1.63), v)
        figure.tube('Stitching', trim, path, 1.35, 1.35, [side, 0, 0], shirt_weights(v), 6)

    mat = figure.material('Sleeves', [.92, .815, .685], .95)
    for side, joint in [(-1, 26), (1, 7)]:
        a, v = grid(44, 45)
        c, s = np.cos(a), np.sin(a)
        x, y, z, rx, rz = profile([
            (0, 207, 406, -3, 5, 7), (.04, 218, 413, -5, 30, 51),
            (.14, 232, 443, -5, 60, 91), (.3, 246, 512, 7, 78, 110),
            (.52, 256, 595, 49, 94, 119), (.78, 264, 691, 111, 100, 111),
            (.91, 266, 731, 141, 101, 105), (.94, 267, 744, 146, 103, 108),
            (1, 268, 763, 159, 104, 109)], v)
        # Pulled sleeve folds fan outward, then bunch at the rolled edge.
        y += (side*s*16-58*c+side*6)*smooth(.2, 1, v)
        crease = 2*np.sin(a*7+v*6)
        for k, height in enumerate([.23, .34, .45, .56, .77, .84, .89]):
            u = v-height + (side*s*.16-.03*c)*(1 if k<4 else .38)
            crease += (7*np.exp(-540*u*u)-8*np.exp(-960*(u-.039)**2))*smooth(-.35, .65, c)
        crease *= smooth(.03, .22, v)*smooth(1.03, .91, v)
        x = side*x + (rx+crease)*s
        z = z + (rz+crease)*c
        points = stack(x, y, z)
        attach = smooth(.68, .03, v)*smooth(262, 140, abs(x))
        figure.surface('Sleeves', mat, points, skin(joint, 3, attach))
        for path, width in [(points[-1], 3), (points[-4], 1.6)]:
            figure.tube('Stitching', trim, path, width, width, [0, 1, 0], joint, 6)


def twill_chart(views):
    """Unwrap the front and rear trouser legs separately, from ankles to hips."""
    a, h = grid(511, 767, (952, 94))
    legs = []
    for side in [-1, 1]:
        # Each row gives height, then the image centre, radius and scanline on both views.
        rows = [
            (94, 351, 29, 662, 524, 29, 712),
            (163, 354, 34, 636, 524, 32, 673),
            (318, 358, 34, 565, 517, 37, 587),
            (475, 359, 34, 491, 509, 38, 503),
            (652, 357, 46, 409, 507, 46, 411),
            (756, 357, 52, 362, 504, 50, 366),
            (856, 357, 53, 333, 504, 51, 334)
        ] if side < 0 else [
            (94, 530, 28, 684, 330, 26, 710),
            (163, 523, 33, 651, 335, 31, 677),
            (318, 508, 37, 579, 355, 33, 597),
            (475, 495, 38, 498, 366, 37, 509),
            (652, 486, 44, 418, 383, 47, 416),
            (756, 481, 50, 364, 387, 51, 367),
            (856, 478, 53, 331, 388, 52, 334)
        ]
        fx, fw, fy, bx, bw, by = profile(rows, np.minimum(h, 856))
        f = sample(views[0], fx+side*fw*np.sin(a), fy)
        b = sample(views[2], bx-side*bw*np.sin(a), by)
        light = mix(b, f, smooth(-.52, .52, np.cos(a))[..., None]).mean(axis=2)
        shade = np.clip(221 + 3.6*(light-27), 154, 255)
        legs.append(stack(shade, shade, shade))
    return np.concatenate(legs, axis=1)


def leg(a, v, side):
    """Horizontal sections in millimetres. Positive local X points out from the inseam."""
    c, s = np.cos(a), np.sin(a)
    h = v + (17*c + 13*smooth(.28, .98, np.cos(a-.35)) + 4*np.sin(2*a))*smooth(204, 94, v)
    # The supporting leg is straighter. The forward knee and ankle sit farther out.
    centre, radius, depth, offset = profile([
        (94, 165, 63, 79, -24), (124, 163, 65, 83, -24),
        (153, 164, 71, 79, -21), (181, 161, 69, 81, -19),
        (211, 159, 74, 84, -18), (269, 155, 71, 82, -19),
        (369, 149, 75, 88, -9), (435, 143, 72, 83, 5),
        (484, 139, 74, 83, 14), (524, 136, 78, 85, 18),
        (604, 128, 89, 99, 17), (699, 116, 103, 114, 12),
        (749, 110, 110, 126, 1), (796, 109, 110, 137, -7),
        (852, 107, 108, 139, -8), (907, 97, 100, 128, -4),
        (952, 84, 86, 113, -2)], v)
    depth += 15*smooth(165, 125, v)*smooth(.18, -.71, c)
    centre += side*29*smooth(780, 150, v)
    offset += side*(39*smooth(765, 320, v) + 10*smooth(510, 129, v))

    # Long ridges twist down each shin. Shorter compressive folds reverse direction
    # over the kneecap and sit in a tighter stack where the hem rests on the instep.
    phase = a + .0019*v + side*.46
    fold = 3.2*np.sin(6*phase) + 1.7*np.sin(11*a-.005*v)
    for height, slope, bend, width, amount, angle in [
            (132, 12, 8, 10, 10, .7), (154, 19, 7, 11, 14, 1.2),
            (179, -18, 13, 14, 16, -.4), (222, 37, 26, 22, 12, -.1),
            (350, 98, 18, 28, 8, -.9), (398, -57, -8, 21, 10, .53),
            (443, 39, 6, 17, 10, -.24), (473, -35, 29, 16, 11, 1.2),
            (497, 24, 11, 15, 12, 2.6), (535, -42, 3, 19, 11, -2.8),
            (566, -67, 17, 23, 8, -.4), (660, -90, -10, 23, 7, -.7),
            (724, -31, 5, 12, 9, 2.8), (748, -24, 1, 15, 10, -.3),
            (777, -7, 17, 10, 8, -.5), (811, 24, 6, 13, 6, -.7)]:
        offset_y = side*(14*np.sin(height*.025)+10)*smooth(765, 610, v)
        if height >= 700:
            offset_y += 7*side*np.sin(height*.09+s)
        y = height + offset_y + (slope*s + bend*c) * (side if height < 510 else 1)
        d = (v-y)/width
        strength = (.5+.5*np.cos(a-angle+.24*side))**2
        if side < 0 and 500 < height < 700:
            strength *= .38
        fold += strength*amount*(np.exp(-d*d)-.83*np.exp(-1.65*(d-1.12)**2))
    fold *= smooth(112, 135, v)*smooth(925, 850, v)

    # Blend the rounded sections to a continuous seat above the crotch.
    bridge = smooth(713, 792, v)*smooth(.12, -.96, s)
    x = side*(centre + (radius + (1-bridge)*fold)*s)
    curve = mix(c, np.tanh(7*c)*.968, bridge)
    z = offset + (depth + fold*(1-bridge))*curve
    return stack(x, TOP*1000-h, z)/(1000*UNIT)


def trousers(figure):
    cotton = figure.material('Graphite twill', [.024, .022, .022], .72,
                             surface=twill_chart(figure.body_views))
    stitch = figure.material('Pocket welt', [.029, .028, .028], .82)
    a, h = grid(48, 114, (952, 94))
    for side, joint in [(-1, 48), (1, 44)]:
        pts = leg(a, h, side)
        lower = smooth(560, 394, h)
        hips = smooth(751, 912, h)
        u = .25 + a/(4*PI) + (.5 if side > 0 else 0)
        shade = .96 - .34*smooth(661, 768, h)*smooth(-.15, -.91, np.sin(a))
        figure.surface('Chinos', cotton, pts, {joint:1-hips-lower, joint+1:lower, 0:hips},
                       colors=stack(shade, shade, shade), uv=stack(u, (952-h)/858), flip=side<0)
        for level in (94, 118):
            ring = leg(a[0], np.full_like(a[0], level), side)
            figure.tube('Cuffs', stitch, ring, 2.5, 2.5, [0, 1, 0], joint+1, 6)
        # Welt pockets slope gently from the waist into the double outside seam.
        t = np.linspace(0, 1, 20)
        pocket = leg(.78+.69*t, 904-124*t, side)
        figure.tube('Pocket piping', stitch, pocket, 3.2, 3.2, [0, 0, 1], joint, 6)
        for angle in (1.50, 1.57):
            path = leg(np.full_like(h[:, 0], angle), h[:, 0], side)
            figure.tube('Outseams', stitch, path, 1.9, 1.9, [side, 0, 0], joint, 5)
        figure.bind[joint+1, :3, 3] = [side*(.139+side*.014), .481, .025+side*.018]
        figure.bind[joint+2, :3, 3] = [side*(.165+side*.029), .085, -.023+side*.049]

    fly = leg(np.full(24, -1.17), np.linspace(899, 768, 24), 1)
    figure.tube('Pocket piping', stitch, fly, 2, 2, [0, 0, 1], 0, 6)
