"""Extract analysis references without overwriting the original runtime score."""
from fractions import Fraction
import json
from pathlib import Path
import runpy
import xml.etree.ElementTree as ET
import zipfile

ROOT = Path(__file__).resolve().parents[1]
importer = runpy.run_path(str(ROOT / 'scripts/import-master-music.py'))
reference = importer['REFERENCE']
tracks = importer['read_midi'](reference / 'Wii_Tanks_Master_OST.mid')
with zipfile.ZipFile(reference / 'Wii_Tanks_Master_OST.mscz') as archive:
    score = ET.fromstring(archive.read('Wii_Tanks_Master_OST.mscx'))

tick = 0
signature = Fraction(4, 4)
bpm = 120
sections = {}
for measure in score.findall('./Score/Staff')[0].findall('Measure'):
    time_sig = measure.find('.//TimeSig')
    if time_sig is not None:
        signature = Fraction(int(time_sig.findtext('sigN')), int(time_sig.findtext('sigD')))
    tempo = measure.findtext('.//Tempo/tempo')
    if tempo is not None:
        bpm = round(float(tempo) * 60)
    for label in measure.findall('.//StaffText/text'):
        if label.text in ('Fail', 'Fanfare!', 'Mission Complete!') or (label.text or '').startswith('Game Over!'):
            sections[label.text.split(' - ')[0]] = (int(tick), bpm)
    tick += Fraction(measure.attrib.get('len', str(signature))) * 1920

output = {}
for kind, start_label, end_label in [('clear', 'Mission Complete!', 'Game Over!'), ('fail', 'Fail', 'Fanfare!')]:
    start, bpm = sections[start_label]
    end = sections[end_label][0]
    notes = []
    for voice, track in zip(importer['VOICES'], tracks):
        for onset, pitch, length, velocity, volume, expression, pan in track:
            if start <= onset < end:
                assert expression == 127 and pan == 64
                notes.append([onset-start, voice, pitch, length, velocity, volume])
    notes.sort(key=lambda note: (note[0], note[1], note[2]))
    output[kind] = {'bpm': bpm, 'notes': notes}

target = reference / 'mission-result-reference.json'
target.write_text(json.dumps(output, indent=2) + '\n', encoding='utf-8')
print(target)
