// The Python side of runCode.js. post() takes one JSON text per message, the same messages as judge() there.
export const PYTHON_JUDGE = `
import json, sys, traceback

def judge(code, name, cases, any_order, post):
    send = lambda **m: post(json.dumps(m))
    show = lambda v: 'nothing (None)' if v is None else repr(v)

    def plain(v):
        try:
            return json.dumps(sorted(v) if any_order and isinstance(v, (list, tuple)) else v)
        except Exception:
            return repr(v)

    def say(e):
        if isinstance(e, SyntaxError):
            return f'Line {e.lineno}: {type(e).__name__}: {e.msg}'
        lines = [f.lineno for f in traceback.extract_tb(e.__traceback__) if f.filename == 'solution.py']
        return (f'Line {lines[-1]}: ' if lines else '') + f'{type(e).__name__}: {e}'

    class Out:
        lines, rest = 0, ''
        def write(self, text):
            *full, self.rest = (self.rest + text).split('\\n')
            for line in full:
                self.lines += 1
                if self.lines <= 50:
                    send(log=line)
            return len(text)
        def flush(self):
            pass

    old = sys.stdout
    sys.stdout = Out()
    try:
        space = {'__name__': 'solution'}
        try:
            exec(compile(code, 'solution.py', 'exec'), space)
            if not callable(space.get(name)):
                return send(error=f'Keep the name {name}, so the tests can find your answer.')
        except BaseException as e:
            return send(error=say(e))
        for i, c in enumerate(json.loads(cases)):
            try:
                if 'calls' in c:
                    made, got = space[name](*c['calls'][0][1]), None
                    for method, args in c['calls'][1:]:
                        got = getattr(made, method)(*args)
                else:
                    got = space[name](*c['args'])
                send(test=i, **{'pass': plain(got) == plain(c['want'])}, got=show(got))
            except BaseException as e:
                send(test=i, **{'pass': False}, error=say(e))
        if sys.stdout.rest:
            sys.stdout.write('\\n')
        send(done=True)
    finally:
        sys.stdout = old
`;
