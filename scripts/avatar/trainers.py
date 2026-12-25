"""Low-top leather trainers. Last and sole measurements are in millimetres."""
from figure import PI, TOP, UNIT, Rotation, grid, np, profile, skin, smooth, stack


def width(z):
    # Broad ball, narrower instep, rounded toe and heel.
    radius, = profile([(-85, 52), (-55, 53), (-18, 54), (39, 51),
                       (112, 62), (146, 62), (173, 59), (209, 57)], z)
    tip = np.maximum(0, np.maximum((z-163)/46, (-z-40)/45))
    return radius*np.sqrt(np.maximum(0, 1-tip*tip))


def spring(z):
    return 12*smooth(133, 212, z)**2 + 4*smooth(-49, -85, z)


def trainers(figure):
    leather = figure.material('Porcelain leather', [.935, .896, .841], .57)
    sole = figure.material('White rubber', [.975, .953, .911], .85)
    trim = figure.material('Panel edges', [.785, .755, .715], .75)
    cord = figure.material('Flat laces', [.996, .958, .9], .92)
    for side, foot in [(-1, 50), (1, 46)]:
        anchor = figure.bind[foot, :3, 3]*1000
        turn = Rotation.from_euler('y', side*(.38 if side<0 else .32)).as_matrix()
        figure.bind[foot+1, :3, 3] = (turn@[0, 16, 133]+anchor*[1, 0, 1])*.001

        def local(x, y, z):
            p = stack(side*x, y, z) @ turn.T + anchor*[1, 0, 1]
            return (p*[1, -1, 1]+[0, TOP*1000, 0])/(1000*UNIT)

        def shell(name, mat, points, shade=1):
            figure.surface(name, mat, points, skin(foot), flip=side<0,
                           colors=np.broadcast_to(stack(shade, shade, shade), points.shape))

        # The sole rolls up around the toe. The two narrow ridges are the welt
        # and the split between midsole and outsole.
        a, i = grid(64, 12, (0, 12))
        ratio, height, tone = np.array([
            (.012, 38, .74), (.93, 38, .8), (.988, 38, .9), (1, 36, .97),
            (.994, 33, .89), (1, 30, .98), (1, 13, .96), (.987, 11, .78),
            (1, 9, .9), (1, 5, .87), (.978, 3, .82), (.935, 2.5, .78),
            (.012, 2.5, .78)])[i.astype(int)].transpose(2, 0, 1)
        z = 62+147*np.cos(a)
        x = (width(z)*1.04)*np.sign(np.sin(a))
        shell('Soles', sole, local(x*ratio, height+spring(z), 62+(z-62)*ratio), tone)
        for location in np.arange(-70, 208, 20):
            a, i = grid(16, 3, (0, 3))
            r, y = np.array([(1, 4), (1, 1), (.95, 0), (.02, 0)])[i.astype(int)].transpose(2, 0, 1)
            z = location + 8*r*np.tanh(2*np.cos(a))
            x = (width(z)-6)*r*np.tanh(2*np.sin(a))
            shell('Treads', sole, local(x, y+spring(z), z), .87)

        def upper(a, z, relief=0):
            peak, = profile([(-85, 57), (-83, 87), (-72, 101), (-56, 112),
                             (0, 117), (25, 123), (43, 127), (65, 115),
                             (94, 95), (127, 78), (159, 73), (189, 69),
                             (203, 61), (209, 47)], z)
            c = np.cos(a)
            base = 36+spring(z)
            instep = smooth(129, 38, z)*smooth(-80, -26, z)
            x = (width(z)*(1-.07*instep*c)+relief)*np.sin(a)
            # A flatter vamp over the toes, with a cushioned raised tongue.
            height = np.where(c>0, peak-base, 5)
            y = base+(height+relief)*np.sign(c)*abs(c)**.79
            y += 4*smooth(.83, 1, c)*smooth(134, 111, z)*smooth(21, 42, z)
            return local(x, y, z)

        a, t = grid(40, 52)
        z = 62-146.98*np.cos(PI*t)
        shell('Trainers', leather, upper(a, z), .88+.1*np.cos(a))
        for sign in (-1, 1):
            # The inset side panel flares at the instep, tapering to the heel.
            a, z = grid(10, 30, (-81, 77))
            top, bottom = profile([(-81, .75, .76), (-29, .86, 1.02),
                                   (26, .94, 1.32), (52, .90, 1.24),
                                   (69, .79, .98), (77, .73, .74)], z)
            angle = sign*(top+bottom)*.5 + .5*(bottom-top)*np.sin(a)
            thickness = .75 + 3.05*smooth(-81, -18, z)*smooth(78, 57, z)
            raised = .65 + thickness*np.cos(a)
            shell('Leather panels', leather, upper(angle, z, raised), .85+.13*np.cos(a))
            # Welt around the heel counter, curved quarter panel and eyestay.
            for rows, size in [
                    ([(-84, .71), (-53, .94), (-23, 1.19), (-19, 1.61)], 1.6),
                    ([(54, .56), (64, .54), (111, .58), (140, .65), (150, 1.55)], 2.5),
                    ([(71, .62), (82, 1.16), (92, 1.58)], 1.6)]:
                z = np.linspace(rows[0][0], rows[-1][0], 24)
                angle, = profile(rows, z)
                figure.tube('Overlays', trim, upper(sign*angle, z, 1), size, size,
                            [side*sign, 0, 0], foot, 6)
        # The leather toe guard curves back into the sides of the shoe.
        angle = np.linspace(-1.6, 1.6, 39)
        figure.tube('Overlays', trim, upper(angle, 131+55*np.cos(angle), 1.2),
                    2, 2, [0, 1, 0], foot, 6)
        for i in range(6):
            angle = np.linspace(-.55, .55, 15)
            path = upper(angle, 79+i*10.2+(-1)**i*5*angle, 3.4-5*angle**2)
            figure.tube('Laces', cord, path, 4.55, 3.4, [0, 1, .4], foot, 8)
        # Recessed dark centres and a soft leather lip around each perforation.
        for row, count in enumerate([7, 6, 5, 4]):
            a, r = grid(8, 2, (.05, 1.7))
            for col in range(count):
                angle = (col-(count-1)*.5)*.155 + r*np.sin(a)/61
                z = 142 + row*9 + r*np.cos(a) - 22*angle**2
                shell('Vents', trim, upper(angle, z, 1.05-.35*r), .22+.37*r)
