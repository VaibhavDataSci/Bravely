"""Records every interviewer line and the exact time of each mouth shape.

  node scripts/list-lines.mjs > lines.json
  python scripts/record-voices.py lines.json kokoro.onnx voices.bin [meera]

Needs kokoro-onnx 0.5 or newer, soundfile, ffmpeg, and a Kokoro model that reports durations.
Existing recordings are kept: delete public/interviewers/<name>/lines.json to redo them all.
"""
import json
import subprocess
import sys
from pathlib import Path

import soundfile
from kokoro_onnx import Kokoro

VOICES = {'meera': 'af_heart', 'arjun': 'am_michael'}
SPEED = 0.95
# Order must match VISEMES in src/lib/lipSync.js.
SHAPES = ['pbm', 'fv', 'θð', 'tdɾT', 'kɡghx', 'ʃʒʧʤ', 'sz', 'nŋlᵊ', 'ɹrɚɝɜ', 'aɑæʌAIW', 'ɛeəɐᵻ', 'iɪj', 'oɔɒOQYʊ', 'uw']
SHAPE_OF = {sound: i for i, sounds in enumerate(SHAPES) for sound in sounds}
# Measured against the sound itself: the model reports each phoneme about 35 ms late.
SHIFT = -0.035
OUT = Path(__file__).resolve().parent.parent / 'public' / 'interviewers'


def mouth_shapes(timings):
    cues, stress = [], None
    for t in timings:
        if t.phoneme == 'ː' and cues:
            cues[-1][2] = t.end
            continue
        if t.phoneme in 'ˈˌ':
            stress = t.start  # the vowel after a stress mark already sounds during it
            continue
        shape = SHAPE_OF.get(t.phoneme)
        if shape is None:
            stress = None
            continue
        start = t.start if stress is None else stress
        stress = None
        if cues and cues[-1][0] == shape and start - cues[-1][2] < 0.03:
            cues[-1][2] = t.end
        else:
            cues.append([shape, start, t.end])
    hundredths = lambda s: max(0, round((s + SHIFT) * 100))
    return [n for shape, start, end in cues for n in (shape, hundredths(start), hundredths(end))]


def main():
    lines = json.loads(Path(sys.argv[1]).read_text())
    kokoro = Kokoro(sys.argv[2], sys.argv[3])
    for person in sys.argv[4:] or VOICES:
        folder = OUT / person
        folder.mkdir(parents=True, exist_ok=True)
        index = folder / 'lines.json'
        book = json.loads(index.read_text()) if index.exists() else {}
        for key, text in lines[person]:
            mp3 = folder / f'{key}.mp3'
            if key in book and mp3.exists():
                continue
            audio, rate, timings = kokoro.create_timed(text, voice=VOICES[person], speed=SPEED, lang='en-us')
            wav = mp3.with_suffix('.wav')
            soundfile.write(wav, audio, rate)
            subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', wav, '-af', 'loudnorm=I=-18:TP=-2,aresample=24000', '-ac', '1', '-b:a', '40k', mp3], check=True)
            wav.unlink()
            book[key] = mouth_shapes(timings)
        wanted = {key for key, _ in lines[person]}
        index.write_text(json.dumps({k: v for k, v in book.items() if k in wanted}, separators=(',', ':')) + '\n')
        print(person, len(wanted), 'lines')


if __name__ == '__main__':
    main()
