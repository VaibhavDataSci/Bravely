"""One interviewer line as sound, with the exact time of each mouth shape. Used by server.py and frontend/scripts/record-voices.py."""
import io
import subprocess

import soundfile

VOICES = {'meera': 'af_heart', 'arjun': 'am_michael'}
SPEED = 0.95
# Order must match VISEMES in frontend/src/lib/lipSync.js.
SHAPES = ['pbm', 'fv', 'θð', 'tdɾT', 'kɡghx', 'ʃʒʧʤ', 'sz', 'nŋlᵊ', 'ɹrɚɝɜ', 'aɑæʌAIW', 'ɛeəɐᵻ', 'iɪj', 'oɔɒOQYʊ', 'uw']
SHAPE_OF = {sound: i for i, sounds in enumerate(SHAPES) for sound in sounds}
# Measured against the sound itself: the model reports each phoneme about 35 ms late.
SHIFT = -0.035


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


def record(kokoro, person, text):
    """Returns (mp3 bytes, flat list of shape, start, end in hundredths of a second)."""
    audio, rate, timings = kokoro.create_timed(text, voice=VOICES[person], speed=SPEED, lang='en-us')
    wav = io.BytesIO()
    soundfile.write(wav, audio, rate, format='WAV')
    mp3 = subprocess.run(
        ['ffmpeg', '-loglevel', 'error', '-i', 'pipe:0', '-af', 'loudnorm=I=-18:TP=-2,aresample=24000', '-ac', '1', '-b:a', '40k', '-f', 'mp3', 'pipe:1'],
        input=wav.getvalue(), capture_output=True, check=True, timeout=20,
    ).stdout
    return mp3, mouth_shapes(timings)
