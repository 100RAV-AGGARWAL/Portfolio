"""Build a standalone, skinned GLB from the local rig and supplied reference views."""
from pathlib import Path
import argparse

from figure import Figure, PRIVATE
from arms import arms
from outfit import jersey, trousers
from trainers import trainers
from portrait import sculpt_head
from motion import retarget


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=PRIVATE / 'guide-v10.glb')
    options = parser.parse_args()
    figure = Figure()
    sculpt_head(figure)
    arms(figure)
    jersey(figure)
    trousers(figure)
    trainers(figure)
    figure.finish(options.output)
    retarget(figure, options.output.with_name('human-motion.json'))


if __name__ == '__main__':
    main()
