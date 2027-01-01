"""Serves a folder on port 8766, for tests/update-*. Usage: web.py FOLDER"""
import functools
import http.server
import socketserver
import sys


class Server(http.server.ThreadingHTTPServer):
    # Python's own looks up the name of this computer. That is slow, and a Mac then asks whether it may look around the network.
    def server_bind(self):
        socketserver.TCPServer.server_bind(self)
        self.server_name, self.server_port = self.server_address


Server(("127.0.0.1", 8766), functools.partial(http.server.SimpleHTTPRequestHandler, directory=sys.argv[1])).serve_forever()
