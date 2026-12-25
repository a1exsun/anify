"""Synthesize the belfry's mono strike from damped partials. No external samples."""

from array import array
from math import exp, pi, sin, cos
import wave


def strike(target):
    rate = 32000
    length = int(4.52 * rate)
    # A split hum, prime and tierce stay audible after the higher modes die away.
    modes = [
        (97.8, 0.104, 0.87),
        (98.61, 0.062, 0.94),
        (196.05, 0.281, 0.71),
        (196.87, 0.193, 0.89),
        (235.33, 0.085, 1.11),
        (292.1, 0.052, 1.17),
        (393.52, 0.157, 1.24),
        (396.21, 0.099, 1.42),
        (552.17, 0.056, 1.53),
        (799.08, 0.034, 2.06),
        (1201.6, 0.024, 3.51),
        (1837.93, 0.016, 6.45),
        (2657.58, 0.013, 9.64),
        (3902.02, 0.01, 17.2),
    ]
    samples = array("h")
    for i in range(length):
        t = i / rate
        body = sum(a * sin(2 * pi * f * t) * exp(-d * t) for f, a, d in modes)
        knock = 0.27 * exp(-69 * t) * sin(2 * pi * (157 - 320 * t) * t)
        attack = 1 - exp(-309 * t)
        tail = 0.5 - 0.5 * cos(pi * min(1, (length - 1 - i) / (0.424 * rate)))
        samples.append(round((body + knock) * attack * tail * 23100))
    assert max(map(abs, samples)) < 30000
    with wave.open(str(target), "wb") as out:
        out.setparams((1, 2, rate, length, "NONE", ""))
        out.writeframes(samples.tobytes())


def pluck(target):
    """A single open G string. Playback rate takes it through two pentatonic phrases."""
    rate = 32000
    length = rate * 2
    samples = array("h")
    for i in range(length):
        t = i / rate
        modes = sum(
            gain * exp(-decay * t) * sin(2 * pi * f * t)
            for f, gain, decay in [
                (392, 0.59, 2.75),
                (784.51, 0.18, 4.71),
                (1178.23, 0.102, 5.22),
                (1573.85, 0.067, 9.31),
                (1969.732, 0.057, 13.9),
                (2768.43, 0.041, 22.1),
                (353.72, 0.058, 15.81),
            ]
        )
        attack = 1 - exp(-636 * t)
        tail = min(1, (length - i - 1) / (rate * 0.22))
        samples.append(round(23900 * modes * attack * tail))
    assert max(map(abs, samples)) < 30000
    with wave.open(str(target), "wb") as out:
        out.setparams((1, 2, rate, length, "NONE", ""))
        out.writeframes(samples.tobytes())
