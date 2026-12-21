"""Run the desktop backend only while the Electron parent owns stdin."""
import sys
import threading
import app
from werkzeug.serving import make_server

if __name__ == "__main__":
    app.PORT = 18765
    server = make_server("127.0.0.1", app.PORT, app.app, threaded=True)
    def watch_parent():
        sys.stdin.buffer.read()
        server.shutdown()
    threading.Thread(target=watch_parent, daemon=True).start()
    print("READY", flush=True)
    server.serve_forever()
