#!/usr/bin/env python3
"""Local preview for the static MitiGaze build: serves out/ and proxies /api/* to the live Worker.
Used only to verify UI before deploying. Not part of the app."""
import http.server, socketserver, urllib.request, urllib.error, os, sys

ROOT = "/workspace/mitigaze/apps/web/out"
UPSTREAM = "https://mitigaze-api.snishop.workers.dev"
PORT = int(sys.argv[1] if len(sys.argv) > 1 else 3000)


class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def log_message(self, *a):
        pass

    def _proxy(self, method):
        url = UPSTREAM + self.path
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length) if length else None
        req = urllib.request.Request(url, data=body, method=method)
        req.add_header("User-Agent", "Mozilla/5.0 (MitiGaze preview)")
        for h in ("Content-Type", "Authorization", "Accept"):
            if self.headers.get(h):
                req.add_header(h, self.headers[h])
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                data = r.read()
                self.send_response(r.status)
                for h in ("Content-Type", "Cache-Control", "X-MitiGaze-Cache"):
                    if r.headers.get(h):
                        self.send_header(h, r.headers[h])
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
        except urllib.error.HTTPError as e:
            data = e.read()
            self.send_response(e.code)
            self.send_header("Content-Type", e.headers.get("Content-Type", "application/json"))
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
        except Exception as e:
            msg = ('{"detail":"proxy error"}').encode()
            self.send_response(502)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(msg)))
            self.end_headers()
            self.wfile.write(msg)

    def do_GET(self):
        if self.path.startswith("/api/") or self.path.startswith("/health"):
            return self._proxy("GET")
        return super().do_GET()

    def do_POST(self):
        if self.path.startswith("/api/"):
            return self._proxy("POST")
        self.send_error(405)


class S(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


if __name__ == "__main__":
    os.chdir(ROOT)
    with S(("127.0.0.1", PORT), H) as srv:
        print(f"preview on http://127.0.0.1:{PORT} -> {UPSTREAM}", flush=True)
        srv.serve_forever()
