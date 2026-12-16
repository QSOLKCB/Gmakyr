# SPDX-License-Identifier: Apache-2.0
"""Read-only loopback server. Never serve a checkout, user projects or tools wholesale."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
import sys
from vendor import ROOT, run

class Studio(SimpleHTTPRequestHandler):
    def send_head(self):
        path=urlsplit(self.path).path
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
