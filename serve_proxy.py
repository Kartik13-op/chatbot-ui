#!/usr/bin/env python3
"""
serve_proxy.py — static file server for chatbot/index.html with a CORS-fixing
reverse proxy for NVIDIA NIM (integrate.api.nvidia.com sends no CORS headers,
so the browser blocks direct calls).

Run:
    python3 serve_proxy.py            # serves http://127.0.0.1:8787/
    python3 serve_proxy.py 8888       # custom port

Then in the app press Settings → provider "NVIDIA NIM" → Discover models /
chat. The default base URL for NIM is http://127.0.0.1:8787/nim/v1 which is
served by this proxy. Any other provider (OpenAI, OpenRouter, Groq, …) works
directly from the browser and ignores the proxy.

/nim/*  ->  https://integrate.api.nvidia.com/*  (Authorization is forwarded)
"""

import http.server
import http.client
import json
import os
import posixpath
import sys
import urllib.parse

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
TARGET_HOST = 'integrate.api.nvidia.com'
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8787

class ProxyHandler(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def log_message(self, fmt, *args):
        sys.stderr.write('[serve_proxy] %s\n' % (fmt % args))

    def translate_path(self, path):
        # serve files relative to this script's own directory, not the process cwd
        path = path.split('?', 1)[0].split('#', 1)[0]
        path = posixpath.normpath(urllib.parse.unquote(path))
        words = [w for w in path.split('/') if w and w not in ('.', '..')]
        return os.path.join(BASE_DIR, *words)

    # ---------- helpers ----------
    def _send_cors_headers(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'authorization, content-type, x-api-key, anthropic-version')

    def _proxy(self, method):
        upstream_path = self.path[len('/nim'):]  # /nim/v1/models -> /v1/models
        body = None
        if method in ('POST', 'PUT', 'PATCH'):
            length = int(self.headers.get('Content-Length', '0') or 0)
            body = self.rfile.read(length) if length else None

        upstream = http.client.HTTPSConnection(TARGET_HOST, timeout=600)
        headers = {'Content-Type': self.headers.get('Content-Type', 'application/json')}
        for h in ('Authorization', 'x-api-key', 'anthropic-version'):
            v = self.headers.get(h)
            if v:
                headers[h] = v
        try:
            upstream.request(method, upstream_path, body=body, headers=headers)
            resp = upstream.getresponse()
        except Exception as e:
            payload = json.dumps({'error': {'message': 'Proxy upstream error: %s' % e}}).encode()
            self.send_response(502)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(payload)))
            self._send_cors_headers()
            self.end_headers()
            self.wfile.write(payload)
            return

        # Chunked streaming pass-through: forward bytes as they arrive
        self.send_response(resp.status)
        self.send_header('Content-Type', resp.headers.get('Content-Type', 'application/octet-stream'))
        self._send_cors_headers()
        self.send_header('Transfer-Encoding', 'chunked')
        self.end_headers()
        try:
            while True:
                chunk = resp.read1(65536)
                if not chunk:
                    break
                self.wfile.write(('%x\r\n' % len(chunk)).encode() + chunk + b'\r\n')
                self.wfile.flush()
            self.wfile.write(b'0\r\n\r\n')
            self.wfile.flush()
        finally:
            upstream.close()

    # ---------- routing ----------
    def do_OPTIONS(self):
        self.send_response(204)
        self._send_cors_headers()
        self.end_headers()

    def do_GET(self):
        if self.path.startswith('/nim/'):
            return self._proxy('GET')
        return super().do_GET()

    def do_POST(self):
        if self.path.startswith('/nim/'):
            return self._proxy('POST')
        self.send_response(404)
        self.end_headers()

    def do_PUT(self):
        if self.path.startswith('/nim/'):
            return self._proxy('PUT')
        self.send_response(404)
        self.end_headers()


if __name__ == '__main__':
    print(f'chatbot → http://127.0.0.1:{PORT}/  (requests to /nim/* are proxied to {TARGET_HOST})')
    http.server.ThreadingHTTPServer(('127.0.0.1', PORT), ProxyHandler).serve_forever()
