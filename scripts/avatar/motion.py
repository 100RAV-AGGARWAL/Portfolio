"""Retarget the local CC0 torso motion and choreograph gestures from a folded rest pose."""
import json

from figure import PRIVATE, Rotation, np, smooth
from scipy.spatial.transform import Slerp


def ease(t, start, end):
    """Quintic ramp with zero velocity and acceleration at each endpoint."""
    u = np.clip((t-start)/(end-start), 0, 1)
    return u**3*(10 + u*(-15 + 6*u))


def greeting(figure, phase, local, add):
    """Unfold, greet with the watch hand and relax the other arm by the hip."""
    def envelope(start, up, down, end):
        return ease(phase, start, up)*(1-ease(phase, down, end))

    def rotate(axis, values):
        return Rotation.from_euler(axis, values[:, None])

    def wrist(index, forearm, palm, amount):
        # Convert the palm direction from the original T pose into the folded rig.
        target = forearm.inv()*palm*Rotation.from_matrix(figure.base[index, :3, :3])
        endpoints = Rotation.concatenate([local(index), target])
        return Slerp([0, 1], endpoints)(np.clip(amount, 0, 1))

    # Start at the shoulder. The elbow opens forward before rolling the palm
    # toward the visitor. A softer trailing wrist carries two full side-to-side arcs.
    lead = envelope(0, .225, .701, .95)
    lift = envelope(.018, .273, .667, .939)
    open_hand = envelope(.046, .29, .644, .922)
    sway = envelope(.19, .339, .598, .736)
    cycle = (phase-.24)*np.pi*9.5
    upper = rotate('z', -.28*lead)*rotate('x', -.215*lead)
    upright = 1.61
    # Pronation is distributed over the forearm and wrist. The hand passes
    # forward first to keep the fingers below the chin as the elbow opens.
    roll = -1.89
    turn = (rotate('z', upright*lift+.087*np.sin(cycle)*sway)
            *rotate('y', -3.87*lift*(1-lift))*rotate('x', roll*open_hand))
    palm = Rotation.from_matrix([[0, 0, 1], [-1, 0, 0], [0, -1, 0]])
    raised = Rotation.from_euler('ZX', [upright, roll])
    hand = wrist(28, raised, palm, open_hand)
    add(26, local(26)*upper)
    add(27, upper.inv()*turn)
    swing = rotate('z', .205*np.sin(cycle-.54)*sway)
    twist = Rotation.from_euler('x', roll)
    add(28, twist.inv()*swing*twist*hand)

    # Let the lower hand slip out from under the other elbow. Delay bringing
    # the upper arm back until the fingertips are beyond the hem of the tee.
    drop = envelope(.043, .337, .595, .896)
    settle = envelope(.135, .37, .57, .809)
    release = envelope(.055, .355, .582, .884)
    arc = 4*drop*(1-drop)
    shoulder = rotate('z', .15*drop+.085*arc)*rotate('x', .49*settle)
    rest = Rotation.from_euler('ZYX', [1.568, .185, .4])
    lower = (rotate('z', 1.568*drop)*rotate('y', .185*drop+.29*arc)
             *rotate('x', .4*drop))
    relaxed = Rotation.from_euler('yx', [-.22, -.053])*Rotation.from_euler('z', -1.56)
    add(7, local(7)*shoulder)
    add(8, shoulder.inv()*lower)
    add(9, wrist(9, rest, relaxed, release))
    # Curl each finger progressively around its own knuckles. Joint axes
    # differ, so convert the bend from the original hand frame for each one.
    curl = envelope(.144, .389, .547, .804)
    for finger, strength in [(13, .76), (16, .92), (19, 1.08), (22, 1.2)]:
        for i, angle in enumerate([.19, .36, .18]):
            index = finger+i
            basis = Rotation.from_matrix(figure.base[index, :3, :3])
            add(index, local(index)*basis.inv()*rotate('z', -strength*angle*curl)*basis)


def point(figure, phase, local, add):
    """Lift the watch hand from the folded pose, point, and settle back."""
    lift = ease(phase, .08, .30)*(1-ease(phase, .72, .93))
    shoulder = Rotation.from_euler('zx', np.column_stack([-.06*lift, -.04*lift]))
    elbow = Rotation.from_euler('zy', np.column_stack([.36*lift, -.10*lift]))
    add(26, local(26)*shoulder)
    add(27, shoulder.inv()*elbow)
    add(28, local(28)*Rotation.from_euler('z', .06*lift[:, None]))
    # Keep the index straight, lift the thumb, and curl the other fingers.
    for index, angle in [(29, -.38), (30, -.18)]:
        basis = Rotation.from_matrix(figure.base[index, :3, :3])
        bend = Rotation.from_euler('z', angle*lift[:, None])
        add(index, local(index)*basis.inv()*bend*basis)
    for finger, strength in [(35, .85), (38, 1.0), (41, 1.05)]:
        for offset, angle in enumerate([.45, .65, .4]):
            index = finger+offset
            basis = Rotation.from_matrix(figure.base[index, :3, :3])
            bend = Rotation.from_euler('z', strength*angle*lift[:, None])
            add(index, local(index)*basis.inv()*bend*basis)


def retarget(figure, path):
    library = json.loads((PRIVATE / 'runtime-v3/human-motion.json').read_text())
    library['version'] = 8
    library['source'] = 'Quaternius torso motion with folded-arm gestures for Sourav'
    for clip in library['clips']:
        tracks = {t['name'].split('.')[0]: t for t in clip['tracks']}
        times = np.array(tracks['Spine1']['times'])
        phase = times/times[-1]
        clip['tracks'] = []

        def local(j):
            node = figure.doc['nodes'][figure.joints[j]]
            return Rotation.from_quat(node['rotation'])

        def add(j, rotations):
            node = figure.doc['nodes'][figure.joints[j]]
            clip['tracks'].append(dict(name=node['name']+'.quaternion', type='quaternion',
                                       times=times.tolist(), values=rotations.as_quat().round(7).ravel().tolist()))

        for j in (2, 3, 4, 5):
            node = figure.doc['nodes'][figure.joints[j]]
            data = np.array(tracks[node['name']]['values']).reshape(-1, 4)
            motion = Rotation.from_quat(data)
            relative = (motion[0].inv()*motion).as_rotvec()
            add(j, local(j)*Rotation.from_rotvec(relative*.7))

        if clip['name']=='Wave':
            greeting(figure, phase, local, add)
            continue
        if clip['name']=='Idle_Talking_Loop':
            point(figure, phase, local, add)
            continue
        yes = clip['name']=='Yes'
        lift = smooth(.012, .226, phase)*smooth(.965, .715, phase)
        if not yes:
            lift[:] = 0
        beat = np.sin(phase*np.pi*5)*lift
        upper = np.zeros((len(times), 3))
        forearm = np.zeros_like(upper)
        if yes:
            # Pull the hand clear of the other sleeve before turning the palm up.
            upper[:, 0] = -.12*lift
            upper[:, 2] = -.13*lift
            forearm[:, 2] = .87*lift+.08*beat
            forearm[:, 1] = -.5*lift
        raised = Rotation.from_rotvec(upper)
        turn = Rotation.from_euler('ZYX', forearm[:, ::-1])
        add(26, local(26)*raised)
        add(27, raised.inv()*turn)
        target = Rotation.from_euler('zyx', [1., -.8, 1.56])*local(28)
        end = turn[np.argmax(lift)].inv()*target
        hand = Slerp([0, 1], Rotation.concatenate([local(28), end]))(lift)
        sway = .1*beat
        add(28, Rotation.from_euler('z', sway[:, None])*hand)
    path.write_text(json.dumps(library, separators=(',', ':'))+'\n')
