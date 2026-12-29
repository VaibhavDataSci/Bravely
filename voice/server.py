"""Speaks the lines that are not recorded, such as the AI's live questions, in Meera's and Arjun's own voices.

  python voice/server.py kokoro-v1.0.onnx voices-v1.0.bin

Only Bravely's own server should reach this. It has no sign-in, and it keeps and logs nothing.
Set VOICE_URL=http://127.0.0.1:5070 for the server. PORT and HOST can be changed here.

GET  /health  -> {"status": "ok"}
POST /say     {"person": "meera", "text": "..."} -> {"mp3": base64, "cues": [shape, start, end, ...]}
"""
import base64
import json
import os
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Lock

from speech import VOICES, record

MAX_TEXT = 600


def handler(kokoro):
    # One line at a time: the model already uses every core it is given.
    turn = Lock()

    class Handler(BaseHTTPRequestHandler):
        protocol_version = 'HTTP/1.1'
        timeout = 20

        def answer(self, status, body):
            data = json.dumps(body).encode()
            self.send_response(status)
            self.send_header('content-type', 'application/json')
            self.send_header('content-length', str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):
            self.answer(200, {'status': 'ok'}) if self.path == '/health' else self.answer(404, {'error': 'Not found.'})

        def do_POST(self):
            size = int(self.headers.get('content-length') or 0)
            if self.path != '/say' or not 0 < size <= 8192:
                self.close_connection = True
                return self.answer(404 if self.path != '/say' else 413, {'error': 'Not found.' if self.path != '/say' else 'Too long.'})
            try:
                body = json.loads(self.rfile.read(size))
                person, text = body['person'], body['text'].strip()
            except (ValueError, KeyError, TypeError, AttributeError):
                return self.answer(400, {'error': 'Send a person and a text.'})
            if person not in VOICES or not 0 < len(text) <= MAX_TEXT:
                return self.answer(400, {'error': 'Send a person and a text.'})
            try:
                with turn:
                    mp3, cues = record(kokoro, person, text)
            except Exception as error:  # noqa: BLE001 - the app falls back to the browser's voice
                print('could not speak a line:', type(error).__name__, file=sys.stderr)
                return self.answer(500, {'error': 'Could not speak this line.'})
            return self.answer(200, {'mp3': base64.b64encode(mp3).decode(), 'cues': cues})

        def log_message(self, *_):
            pass

    return Handler


def main():
    import onnxruntime
    from kokoro_onnx import Kokoro

    options = onnxruntime.SessionOptions()
    options.intra_op_num_threads = int(os.environ.get('THREADS', 4))
    model = onnxruntime.InferenceSession(sys.argv[1], options, providers=['CPUExecutionProvider'])
    kokoro = Kokoro.from_session(model, sys.argv[2])
    record(kokoro, 'meera', 'Hello.')  # the first line is the slow one
    where = (os.environ.get('HOST', '127.0.0.1'), int(os.environ.get('PORT', 5070)))
    server = ThreadingHTTPServer(where, handler(kokoro))
    print('voice on http://%s:%s' % where, flush=True)
    server.serve_forever()


if __name__ == '__main__':
    main()
