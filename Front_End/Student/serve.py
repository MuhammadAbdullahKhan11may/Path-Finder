"""Serves this folder at http://localhost:5510 for development and demonstrations.

Unlike `python -m http.server`, it tells browsers to check for a newer file every
time, so an old design is never shown after a change.

    python serve.py          port 5510
    python serve.py 5520     another port
"""
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()


class Server(ThreadingHTTPServer):
    allow_reuse_address = False  # On Windows, reuse would let two servers share one port.


port = int(sys.argv[1]) if len(sys.argv) > 1 else 5510
folder = str(Path(__file__).resolve().parent)
try:
    server = Server(('127.0.0.1', port), partial(Handler, directory=folder))
except OSError:
    sys.exit(f'Port {port} is already in use. Try: python serve.py {port + 1}')
print(f'Path Finder: http://localhost:{port}  (Ctrl+C to stop)')
try:
    server.serve_forever()
except KeyboardInterrupt:
    pass
