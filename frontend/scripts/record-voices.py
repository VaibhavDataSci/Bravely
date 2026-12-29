"""Records every interviewer line and the exact time of each mouth shape.

  node scripts/list-lines.mjs > lines.json
  python scripts/record-voices.py lines.json kokoro.onnx voices.bin [meera]

Needs voice/requirements.txt, ffmpeg, and a Kokoro model that reports durations.
Existing recordings are kept: delete public/interviewers/<name>/lines.json to redo them all.
"""
import json
import sys
from pathlib import Path

from kokoro_onnx import Kokoro

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent.parent / 'voice'))
from speech import VOICES, record  # noqa: E402

OUT = HERE.parent / 'public' / 'interviewers'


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
            sound, book[key] = record(kokoro, person, text)
            mp3.write_bytes(sound)
        wanted = {key for key, _ in lines[person]}
        index.write_text(json.dumps({k: v for k, v in book.items() if k in wanted}, separators=(',', ':')) + '\n')
        print(person, len(wanted), 'lines')


if __name__ == '__main__':
    main()
