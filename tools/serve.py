# SPDX-License-Identifier: Apache-2.0
"""Read-only loopback server. Never serve a checkout, user projects or tools wholesale."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
import sys
import io
import subprocess
from functools import cache
from vendor import ROOT, run

@cache
def player_bundle():
    return subprocess.check_output(['bun','tools/runtime.js'],cwd=ROOT,timeout=30)

class Studio(SimpleHTTPRequestHandler):
    def send_head(self):
        path=urlsplit(self.path).path
        if path=='/src/player-bundle.js':
            try:
                data=player_bundle()
            except (OSError, subprocess.SubprocessError):
                self.send_error(503, 'Offline export requires Bun')
                return
            self.send_response(200)
            self.send_header('Content-Type','text/javascript; charset=utf-8')
            self.send_header('Content-Length',str(len(data)))
            self.end_headers()
            return io.BytesIO(data)
        if path=='/':
            path='/index.html'
        if path not in ('/index.html','/studio.css') and not (
            path.startswith(('/src/','/vendor/')) and path.endswith('.js')):
            self.send_error(404)
            return
        file=ROOT/path[1:]
        if not file.is_file() or file.resolve()!=file:
            self.send_error(404)
            return
        self.path=path
        return super().send_head()

    def copyfile(self, source, outputfile):
        # Stopping a preview can terminate its worker mid-module download.
        try:
            super().copyfile(source, outputfile)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def end_headers(self):
        self.send_header('Cache-Control','no-store')
        self.send_header('Content-Security-Policy',"default-src 'self'; connect-src 'none'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'")
        super().end_headers()

    def log_message(self, *args):
        pass

def server(port=8080):
    run()
    return ThreadingHTTPServer(('127.0.0.1',port),lambda *a,**k: Studio(*a,directory=str(ROOT),**k))

if __name__=='__main__':
    with server(int(sys.argv[1]) if len(sys.argv)>1 else 8080) as http:
        print(f'Gmakyr http://127.0.0.1:{http.server_port}/',flush=True)
        http.serve_forever()
