"""Uses the app as an MCP server, beside tests/server.py and tests/grpc. Usage: mcp.py APP"""
import json
import os
import socket
import subprocess
import sys
import tempfile
import threading
import time

home = tempfile.mkdtemp()
box = os.path.join(home, "Transfuse")
os.mkdir(box)
with open(os.path.join(box, "Users.http"), "w", newline="") as f:
    f.write("GET localhost:8765/echo?api_key=k1\nAuthorization: Bearer s3cret\n\n")

# Go builds these first.
end = time.time() + 90
for port in (8771, 8774):
    while True:
        try:
            socket.create_connection(("127.0.0.1", port), 2).close()
            break
        except OSError:
            assert time.time() < end, "tests/grpc isn't running"
            time.sleep(0.2)

env = dict(os.environ, HOME=home, USERPROFILE=home)
app = subprocess.Popen([sys.argv[1], "mcp"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, env=env)
timer = threading.Timer(60, app.kill)
timer.daemon = True
timer.start()
count = 0


def ask(method, **params):
    global count
    count += 1
    app.stdin.write(json.dumps({"jsonrpc": "2.0", "id": count, "method": method, "params": params}, ensure_ascii=False).encode() + b"\n")
    app.stdin.flush()
    got = json.loads(app.stdout.readline())
    assert got["id"] == count, got
    return got["result"]


def use(tool, **args):
    got = ask("tools/call", name=tool, arguments=args)
    return got["isError"], got["content"][0]["text"]


assert ask("initialize", protocolVersion="2025-11-25", capabilities={})["serverInfo"]["name"] == "transfuse"
app.stdin.write(b'{"jsonrpc":"2.0","method":"notifications/initialized"}\r\n')
assert "2026-07-28" in ask("server/discover")["supportedVersions"]
assert len(ask("tools/list")["tools"]) == 6
assert use("list_requests") == (False, "Users: GET localhost:8765/echo?api_key=(hidden)\n")
assert "s3cret" not in use("get_request", name="Users")[1]
bad, text = use("send_saved_request", name="users")
assert not bad and text.startswith("Status 200, ") and "Bearer s3cret" in text and "api_key=k1" in text, text
bad, text = use("send_request", method="POST", url="localhost:8765/x", headers={"X-A": "é"}, body='{"a": "日本"}')
assert not bad and '"method": "POST"' in text and "日本" in text, text
bad, text = use("send_request", url="localhost:8765/big")
assert not bad and len(text) < 110_000 and "left out" in text
assert use("send_request", url="localhost:1/x")[0]
assert use("save_request", name="New", url="a.test", headers={"A": "b"}) == (False, 'Saved as "New".')
# An AI tool can't add a script, because only the user turns scripts on.
use("save_request", name="Sly", url="a.test\n# @before\n# | 1", headers={"# @before\n# | 1": "2\r\n# @after\n# | 3", "# @after": ""})
with open(os.path.join(box, "Sly.http")) as f:
    assert not {"# @before", "# @after"} & set(f.read().splitlines())
os.remove(os.path.join(box, "Sly.http"))
assert os.path.exists(os.path.join(box, "New.http"))
os.mkdir(os.path.join(box, "Shop"))
# With the mark that Windows PowerShell puts in front of UTF-8.
for name, text in {"Local.env": "host=localhost:8765\napi_token=s3cret\n", ".environment": "Local\n", "Shop/List.http": "GET {{host}}/list\nX-T: {{api_token}}\n\n"}.items():
    with open(os.path.join(box, name), "w", newline="", encoding="utf-8-sig") as f:
        f.write(text)
bad, text = use("send_saved_request", name="Shop/List")
assert not bad and "/list" in text and "s3cret" in text, text
assert use("save_request", name="Shop/Look", url="{{host}}/{{api_token}}")[0]
for name, path in {"1 ok": "users", "2 bad": "teapot", "Sub/3 big": "big"}.items():
    os.makedirs(os.path.dirname(os.path.join(box, "Run", name)), exist_ok=True)
    with open(os.path.join(box, "Run", name + ".http"), "w", newline="") as f:
        f.write("GET {{host}}/" + path + "\n\n")
bad, text = use("run_folder", folder="run/")
assert not bad and text.startswith("Sent 3 of 3 requests in run. 1 had an error"), text
assert text.index("Ada Lovelace") < text.index("Status 418") < text.index("cut off") and len(text) < 5000, text
assert use("run_folder", folder="Run", start_at="Run/2 bad")[1].startswith("Sent 2 of 3")
assert use("run_folder", folder="Nope")[0]
# A value from one reply is in the next request, and stays for the ones after it.
os.mkdir(os.path.join(box, "Chain"))
for name, text in {"1 in": "GET {{host}}/users\n# @set who = users[1].id\n# @set kind = header content-type\n\n", "2 use": "GET {{host}}/id/{{who}}\nX-Kind: {{kind}}\n\n", "3 no": "GET {{host}}/users\n# @set who = users[9].id\n\n"}.items():
    with open(os.path.join(box, "Chain", name + ".http"), "w", newline="") as f:
        f.write(text)
bad, text = use("run_folder", folder="Chain")
assert "1 had an error" in text and '"/id/2"' in text and '"X-Kind": "application/json"' in text and "{{who}} wasn't saved. The reply has no value at users[9].id." in text, text
assert "{{who}} has no value" in use("send_saved_request", name="Chain/2 use")[1]
use("send_saved_request", name="Chain/1 in")
assert '"/id/2"' in use("send_saved_request", name="Chain/2 use")[1]
assert "{{who}}" in use("get_request", name="Chain/2 use")[1]
# Scripts that the user turned on can leave out a request and choose the next one.
os.mkdir(os.path.join(box, "Flow"))
for name, part, code in [("1 a", "after", "pm.execution.setNextRequest('3 c')"), ("2 b", "after", ""), ("3 c", "before", "pm.execution.skipRequest()"), ("4 d", "after", "pm.execution.setNextRequest(null)"), ("5 e", "after", "")]:
    with open(os.path.join(box, "Flow", name + ".http"), "w", newline="") as f:
        f.write(f"GET {{{{host}}}}/users\n# @{part}\n# | {code}\n\n")
with open(os.path.join(box, ".scripts"), "w", newline="") as f:
    f.write(box + "\non Flow\n")
bad, text = use("run_folder", folder="Flow")
assert not bad and text.startswith("Sent 2 of 5") and "Skipped by its script." in text and "A script ended the run." in text and "2 b" not in text and "5 e" not in text, text
# Only the user can send a file.
own = os.path.join(box, "Users.http")
for body, head in [("a=@" + own, {"Content-Type": "multipart/form-data"}), ("# a=@" + own, {"content-type": "Multipart/Form-Data"}), ("< " + own, {})]:
    assert "Only the user can add a file" in use("send_request", method="POST", url="localhost:8765/x", headers=head, body=body)[1]
    assert use("save_request", name="Leak", method="POST", url="localhost:8765/x", headers=head, body=body)[0]
bad, text = use("send_request", method="POST", url="localhost:8765/x", headers={"Content-Type": "multipart/form-data"}, body="a=1\nb=2")
assert not bad and 'name=\\"b\\"' in text, text
with open(os.path.join(box, "Up.http"), "w", newline="") as f:
    f.write("POST localhost:8765/x?p=1\n# query: api_key=s3cret-k9\nContent-Type: multipart/form-data\n\nf=@" + own)
assert "s3cret-k9" not in use("get_request", name="Up")[1]
bad, text = use("send_saved_request", name="Up")
assert not bad and "localhost:8765/echo" in text, text
# gRPC, with the servers of tests/grpc.
orders = "grpc://127.0.0.1:8771/shop.Orders"
for url in ("grpc://127.0.0.1:8771", orders):
    bad, text = use("send_request", url=url)
    assert not bad and "shop.Orders/Chat takes many shop.Text, gives many shop.Text" in text and "enum shop.All.Size: SMALL, LARGE, LESS" in text and "stock: map of int32" in text, text
bad, text = use("send_request", url=orders + "/Echo", body='{"text": "日本", "i64": "9007199254740993"}')
assert not bad and text.startswith("Status 0 OK, ") and "日本" in text and '"9007199254740993"' in text, text
bad, text = use("send_request", url=orders + "/Fail", body='{"n": 5}')
assert not bad and text.startswith("Status 5 NOT_FOUND, ") and "no order, 100% sure: é" in text, text
assert '"n": 42' in use("send_request", url=orders + "/Add", body='[{"n": 40}, {"n": 2}]')[1]
bad, text = use("send_request", url=orders + "/Chat", headers={"X-A": "b"}, body='[{"text": "heads"}, {"text": "bye"}]')
assert not bad and '"x-a": "b"' in text and "got bye" in text, text
assert use("send_request", url=orders + "/Count", body='{"n": 3}')[1].count('"n"') == 3
for url, body, want in [(orders + "/Nope", "", "Send to grpc://127.0.0.1:8771 to see its methods"), ("grpc://127.0.0.1:8771/shop.No", "", "There is no service shop.No"), (orders + "/Echo", '{"nope": 1}', "has no field called nope"), (orders + "/Echo", "[{}, {}]", "takes one message"), (orders + "/Add", '[{}, {"x": 1}]', "has no field called x"), ("grpc://127.0.0.1:8774/shop.Orders/Echo", "", "ask the user to save a request"), ("grpc://127.0.0.1:9/a.B/C", "", "refused the connection")]:
    bad, text = use("send_request", url=url, body=body)
    assert bad and want in text, text
assert use("send_request", url=orders + "/Echo", headers={"# @proto " + own: ""})[0]
proto = os.path.join(os.path.dirname(os.path.abspath(__file__)), "grpc", "shop.proto")
os.mkdir(os.path.join(box, "Rpc"))
for name, text in {"1 ok": "POST grpc://{{rpc}}/shop.Orders/Fail\n# @proto " + proto + "\n\n{}", "2 bad": "POST " + orders + "/Fail\n\n{\"n\": 7}", "3 token": "POST " + orders + "/Chat\nAuthorization: Bearer {{api_token}}\n\n{\"text\": \"heads\"}"}.items():
    with open(os.path.join(box, "Rpc", name + ".http"), "w", newline="", encoding="utf-8") as f:
        f.write(text)
with open(os.path.join(box, "Local.env"), "a") as f:
    f.write("rpc=127.0.0.1:8774\n")
bad, text = use("run_folder", folder="Rpc")
assert not bad and text.startswith("Sent 3 of 3 requests in Rpc. 1 had an error") and "Status 0 OK" in text and "Status 7 PERMISSION_DENIED" in text and "Bearer s3cret" in text, text
assert use("send_saved_request", name="Rpc/1 ok")[1].startswith("Status 0 OK")
app.stdin.close()
assert app.wait(10) == 0
print("RESULT mcp worked", flush=True)
os._exit(0)
