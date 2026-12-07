"""Build the tablet PCM bank from CC0 Versilian recordings and a synthesized sawtooth."""
from array import array
from base64 import b64encode
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from io import BytesIO
from pathlib import Path
from sys import byteorder
from urllib.parse import quote
from urllib.request import urlopen
import cmath
import json
import math
import wave

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / 'references' / 'versilian'
REPOS = {
    'VSCO-2-CE': '440300901dfe9275fd84e0b7763af1f8443ae62e',
    'VCSL': 'c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e',
}


@dataclass(frozen=True)
class Recording:
    name: str
    voice: str
    root: int
    source: str
    seconds: float
    gain: float
    keys: tuple[int, int] = (0, 127)
    velocities: tuple[int, int] = (0, 127)
    release: float = .13
    repo: str = 'VSCO-2-CE'
    tune: int = 0
    attack_level: float = 0
    overtone_mix: float = .35
    snare_edge: float = 1.35


MARCH_SNARE = 'VSCO 1 Percussion/drums/snare/drum3_marching/'
TUBULAR_BELLS = 'Idiophones/Struck Idiophones/Tubular Bells 1/'
OCTAVE_UP_VOICES = {'piccolo', 'tuba'}
RECORDINGS = [
    Recording('piccolo-low', 'piccolo', 79, 'Woodwinds/Piccolo/Sus/piccolo_G4_sustain1.wav',
              1.16, .63, (0, 65), release=.12, tune=7, attack_level=.38),
    Recording('piccolo', 'piccolo', 84, 'Woodwinds/Piccolo/Sus/piccolo_C5_sustain1.wav',
              .85, .63, (66, 75), release=.12, tune=8, attack_level=.38),
    Recording('piccolo-upper', 'piccolo', 91, 'Woodwinds/Piccolo/Stac/piccolo_G5_staccato1.wav',
              .42, .63, (76, 80), release=.12, tune=-5, attack_level=.38),
    Recording('piccolo-high', 'piccolo', 94, 'Woodwinds/Piccolo/Stac/piccolo_A#5_staccato1.wav',
              .42, .59, (81, 127), release=.12, tune=2, attack_level=.38, overtone_mix=1.25),
    Recording('snare-soft', 'snare', 26, MARCH_SNARE+'snare3_p_1.wav', .115, .66, velocities=(0, 48)),
    Recording('snare-soft-alt', 'snare', 26, MARCH_SNARE+'snare3_p_2.wav', .115, .66, velocities=(0, 48)),
    Recording('snare-medium', 'snare', 26, MARCH_SNARE+'snare3_mp_1.wav', .125, .73, velocities=(49, 80)),
    Recording('snare-mid-alt', 'snare', 26, MARCH_SNARE+'snare3_p_4.wav', .125, .73, velocities=(49, 80)),
    Recording('snare', 'snare', 26, MARCH_SNARE+'snare3_f_1.wav', .135, .74, velocities=(81, 127), snare_edge=5),
    Recording('snare-alt', 'snare', 26, MARCH_SNARE+'snare3_f_2.wav', .135, .74, velocities=(81, 127), snare_edge=3.25),
    Recording('drums', 'timpani', 41, 'Percussion/Timpani/Timpani4_Hit_v3_rr2_Sum.wav',
              .92, .81, release=.21, tune=50),
    Recording('triangle', 'triangle', 21, 'Percussion/Triangle3-HitFM_v1_rr1_Sum.wav',
              .055, .33, (21, 21), release=.19),
    Recording('triangle-open', 'triangle', 22, 'Percussion/Triangle3-HitM_v1_rr2_Sum.wav',
              .52, .76, (22, 22), release=.23),
    Recording('tuba-low', 'tuba', 34, 'Brass/Tuba/stac/Tuba3_stac_A#0_v1_rr1_Sum.wav',
              .68, .62, (0, 25), release=.12, attack_level=.38),
    Recording('tuba', 'tuba', 41, 'Brass/Tuba/stac/Tuba3_stac_F1_v2_rr1_Sum.wav',
              .68, .63, (26, 127), release=.13, tune=-14, attack_level=.38),
    Recording('chimes', 'chimes', 68, TUBULAR_BELLS+'chimes_G#3_p_rr2.wav', 1.60, .55, (0, 72), release=.28, repo='VCSL'),
    Recording('chimes-high', 'chimes', 76, TUBULAR_BELLS+'chimes_E4_ff_rr2.wav', 1.62, .48, (73, 127), release=.26, repo='VCSL', tune=-10),
    Recording('bass-drum', 'bassDrum', 24, 'Membranophones/Struck Membranophones/Bass Drum 2/bassdrum_hit_mp1.wav',
              .70, .65, release=.17, repo='VCSL'),
    Recording('cymbal', 'cymbal', 43, 'Idiophones/Struck Idiophones/Clash Cymbals 1/cymbal_crash1_mp1.wav',
              1.46, .33, release=.22, repo='VCSL'),
]

ONE_SHOTS = {'snare', 'timpani', 'bassDrum', 'cymbal', 'triangle', 'chimes'}

# Playback trims for the march. Keep the normalized recordings separate from the mix.
MIX_DB = {
    'piccolo': -8,
    'snare': 6,
    'timpani': 10.5,
    'tuba': 3,
    'chimes': .7,
    'bassDrum': 8.5,
    'cymbal': 14,
    'sawtooth': 11.5,
}


def pcm16(frames):
    pcm = array('h', (round(frame * 32767) for frame in frames))
    if byteorder != 'little':
        pcm.byteswap()
    return pcm.tobytes()


def download(recording):
    path = CACHE / recording.repo / recording.source
    if not path.exists():
        url = f'https://raw.githubusercontent.com/sgossner/{recording.repo}/{REPOS[recording.repo]}/{quote(recording.source)}'
        with urlopen(url, timeout=30) as response:
            data = response.read()
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    return path.read_bytes()


def mono(recording):
    with wave.open(BytesIO(download(recording))) as source:
        rate = source.getframerate()
        channels, width = source.getnchannels(), source.getsampwidth()
        raw = source.readframes(source.getnframes())
    if width not in (2, 3, 4):
        raise ValueError(f'Unsupported PCM width: {recording.source}')
    scale = channels * (1 << (width*8 - 1))
    frames = [
        sum(int.from_bytes(raw[i+j*width:i+(j+1)*width], 'little', signed=True) for j in range(channels)) / scale
        for i in range(0, len(raw), channels*width)
    ]
    return frames, rate


def clean_piccolo(frames, rate, recording):
    frequency = 440 * 2**((recording.root - 69 - recording.tune/100)/12)
    angular_step = math.tau * frequency / rate
    hop = round(rate * .004)
    radius = 3 * hop
    window = [math.cos(math.pi * offset / (2 * radius))**2 for offset in range(-radius, radius+1)]
    padded = [0.0]*radius + frames + [0.0]*(radius+hop)

    def harmonic_kernel(harmonic):
        return [cmath.rect(weight, -harmonic*angular_step*offset)
                for offset, weight in zip(range(-radius, radius+1), window, strict=True)]

    def measure(kernel, center):
        return sum(sample*weight for sample, weight in zip(padded[center:center+len(kernel)], kernel, strict=True))

    # Track the recorded note's level through its fundamental, without following breath or pitch drift.
    fundamental_kernel = harmonic_kernel(1)
    envelope = [abs(measure(fundamental_kernel, center)) for center in range(0, len(frames)+hop, hop)]
    attack_steps = min(len(envelope), round(.110 * rate / hop))
    center = max(range(attack_steps), key=envelope.__getitem__) * hop
    fundamental = measure(fundamental_kernel, center)
    phase = cmath.phase(fundamental)

    # Extract a fixed harmonic spectrum from the sounding attack and resynthesize at a steady pitch.
    partials = []
    for harmonic in range(1, min(8, int(.45 * rate / frequency))+1):
        coefficient = measure(harmonic_kernel(harmonic), center)
        shelf = 1 / (1 + (harmonic/1.8)**2)
        level = abs(coefficient) / abs(fundamental)
        level *= shelf + recording.overtone_mix * (1 - shelf)
        partials.append((level, cmath.phase(coefficient)-harmonic*phase))

    cleaned = []
    for index in range(len(frames)):
        step, offset = divmod(index, hop)
        level = envelope[step] + (envelope[step+1]-envelope[step])*offset/hop
        tone = sum(weight*math.cos(harmonic*angular_step*index + angle)
                   for harmonic, (weight, angle) in enumerate(partials, 1))
        cleaned.append(level*tone)
    return cleaned


def shape_snare(frames, rate, edge_gain):
    bass_mix = 1 - math.exp(-math.tau * 185 / rate)
    smooth_mix = 1 - math.exp(-math.tau * 2600 / rate)
    treble_mix = 1 - math.exp(-math.tau * 4400 / rate)
    bass = smooth = rounded = 0
    shaped = []
    for index, frame in enumerate(frames):
        bass += bass_mix * (frame - bass)
        smooth += smooth_mix * (frame - smooth)
        # Bring out the initial crack and let it die with the rest of the strike.
        decay = math.exp(-max(0, index/rate - .011)/.0205)
        edge = (edge_gain - 1) * (frame - smooth)
        strike = frame - bass + edge
        # Round off the top of the crack while keeping its lower attack.
        rounded += treble_mix * (strike - rounded)
        shaped.append((.12*strike + .88*rounded)*decay)
    return shaped


def damp_triangle(frames, rate):
    cutoff = 1 - math.exp(-math.tau * 3150 / rate)
    low = rounded = 0
    click = []
    for index, frame in enumerate(frames):
        low += cutoff*(frame-low)
        rounded += cutoff*(low-rounded)
        # Keep the strike distinct and damp it quickly enough to leave space between beats.
        decay = math.exp(-max(0, index/rate - .009)/.008)
        click.append(rounded*decay)
    return click


def shape_bass_drum(frames, rate):
    body_mix = 1 - math.exp(-math.tau * 75 / rate)
    body = 0
    shaped = []
    for i, frame in enumerate(frames):
        body += body_mix * (frame - body)
        # Support the low drum resonance and leave the timpani's attack room in the mix.
        decay = math.exp(-max(0, i/rate - .018)/.27)
        shaped.append((.35*frame + .65*body)*decay)
    return shaped


def prepare(recording):
    frames, rate = mono(recording)
    peak = max(map(abs, frames))
    if peak < .0001:
        raise ValueError(f'Silent recording: {recording.source}')
    window_size = round(rate * .004)
    if recording.attack_level:
        # Crop to the start of the sounding note, keeping a little breath or lip noise.
        energy = [sum(sample*sample for sample in frames[i:i+window_size])
                  for i in range(0, len(frames), window_size)]
        threshold = max(energy) * recording.attack_level**2
        onset = next(i for i, value in enumerate(energy) if value >= threshold) * window_size
    else:
        onset = next(i for i in range(0, len(frames), window_size)
                     if max(map(abs, frames[i:i+window_size])) > peak * .0316)
    start = max(0, onset - round(rate * .006))
    frames = frames[start:start+round(recording.seconds*rate)]
    if recording.voice == 'piccolo':
        frames = clean_piccolo(frames, rate, recording)
    elif recording.voice == 'snare':
        frames = shape_snare(frames, rate, recording.snare_edge)
    elif recording.voice == 'triangle' and recording.root == 21:
        frames = damp_triangle(frames, rate)
    elif recording.voice == 'bassDrum':
        frames = shape_bass_drum(frames, rate)
    volume = .84 / max(map(abs, frames))
    attack = max(1, round(rate * .002))
    fade = max(1, min(len(frames)//4, round(rate * .048)))
    pcm = pcm16(
        frame * volume * min(1, i/attack, (len(frames)-1-i)/fade)
        for i, frame in enumerate(frames)
    )
    return pcm, rate


def sawtooth():
    rate, root = 44100, 40
    frequency = 440 * 2**((root-69)/12)
    period = round(rate/frequency)
    # Partial amplitudes of a saw ramp, tapered at higher harmonics for the bass register.
    weights = [(1-harmonic/13)/harmonic for harmonic in range(1, 13)]
    cycle = [
        -.56 * sum(amplitude * math.sin(math.tau * harmonic * frame/period)
                   for harmonic, amplitude in enumerate(weights, 1))
        for frame in range(period)
    ]
    loop_start = period*2
    length = loop_start + period*24
    pcm = pcm16(cycle[i%period] * min(1, i/loop_start) for i in range(length))
    sample = dict(length=length, rate=rate, loopStart=loop_start/rate, loopEnd=length/rate)
    patch = dict(root=root, gain=.24, keys=(0, 127), velocities=(0, 127), mode=1,
                 tune=round(1200 * math.log2(frequency*period/rate)), attack=.010,
                 release=.085, decay=.13, sustain=.83)
    return pcm, sample, patch


def main():
    patches, samples, pcm = {}, [], bytearray()
    zones = {}
    with ThreadPoolExecutor(max_workers=5) as pool:
        results = pool.map(prepare, RECORDINGS)
        for index, (recording, (data, rate)) in enumerate(zip(RECORDINGS, results, strict=True)):
            samples.append(dict(offset=len(pcm)//2, length=len(data)//2, rate=rate, loopStart=0, loopEnd=0))
            pcm.extend(data)
            zone_key = (recording.voice, recording.keys, recording.velocities)
            if zone_key in zones:
                zones[zone_key].setdefault('alternates', []).append(index)
                continue
            # These score parts sound one octave above their MIDI keys.
            root = recording.root - 12 if recording.voice in OCTAVE_UP_VOICES else recording.root
            patch = dict(
                sample=index, root=root, gain=recording.gain, keys=recording.keys,
                velocities=recording.velocities, mode=0, tune=recording.tune, attack=.003,
                release=recording.release, decay=.20, sustain=.91,
            )
            if recording.voice in ONE_SHOTS:
                patch['oneShot'] = True
            zones[zone_key] = patch
            patches.setdefault(recording.voice, []).append(patch)
    wave_pcm, wave_sample, wave_patch = sawtooth()
    patches['sawtooth'] = [dict(sample=len(samples), **wave_patch)]
    for voice, level in MIX_DB.items():
        for patch in patches[voice]:
            patch['gain'] = round(patch['gain'] * 10**(level/20), 6)
    samples.append(dict(offset=len(pcm)//2, **wave_sample))
    pcm.extend(wave_pcm)
    fields = {
        'TABLET_INSTRUMENTS': [r.name for r in RECORDINGS] + ['sawtooth'],
        'MUSIC_SAMPLES': samples,
        'MUSIC_PATCHES': patches,
        'MUSIC_PCM': b64encode(pcm).decode('ascii'),
    }
    header = '// Generated by scripts/import-acoustic-samples.py from CC0 recordings and an original sawtooth.\n'
    text = header + ''.join(f'export const {key} = {json.dumps(value, separators=(",", ":"))};\n'
                            for key, value in fields.items())
    (ROOT / 'src' / 'tablet-music-bank.js').write_text(text, encoding='utf-8', newline='\n')
    print(f'楽器録音{len(RECORDINGS)}点とSawtoothからタブレット用音源を生成しました。')


if __name__ == '__main__':
    main()
