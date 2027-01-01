"""Checks what scripts can do and can't do, without the app. Usage: scripts.py ENGINE"""
import base64
import concurrent.futures
import hashlib
import hmac
import json
import subprocess
import sys
import threading
import time

engine = sys.argv[1]
# On a Mac, the engine of macOS runs the scripts. It says some mistakes in other words.
MAC = "JavaScriptCore" in subprocess.run(["otool", "-L", engine], stdout=subprocess.PIPE, text=True).stdout if sys.platform == "darwin" else False
REPLY = {"status": 200, "reason": "OK", "ms": 12, "size": 30, "headers": [["Content-Type", "application/json"], ["Set-Cookie", "sid=a%20b; Path=/"]], "body": '{"id": 7, "users": [{"name": "Ada"}], "ok": true, "none": null}'}


def run(code, reply=None, vars={}, local={}, row={}, request={}, replies=()):
    given = {"scripts": [{"name": "The script", "code": c} for c in ([code] if isinstance(code, str) else code)], "vars": vars, "local": local, "row": row, "row_at": 0, "rows": 1, "env": "Local", "name": "List", "id": "Shop/List",
             "request": {"method": "POST", "url": "{{host}}/a?x=1&y={{z}}", "headers": [["X-A", "1"]], "body": '{"a": 1}', "shape": "raw", **request}, "response": reply}
    p = subprocess.Popen([engine], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    stop = threading.Timer(30, p.kill)
    stop.start()
    say, asked = given, []
    while True:
        try:
            p.stdin.write(json.dumps(say).encode() + b"\n")
            p.stdin.flush()
        except OSError:
            pass
        line = p.stdout.readline()
        if not line.startswith(b"["):
            break
        # A request of the script.
        asked.append(json.loads(line)[0])
        say = replies[len(asked) - 1] if len(asked) <= len(replies) else {"error": "no reply"}
    rest, why = p.communicate()
    stop.cancel()
    if p.returncode:
        return p.returncode, why.decode()
    assert not rest and line.endswith(b"}\n"), (line, rest)
    return {**json.loads(line), "asked": asked}


def good(code, **more):
    """Every test of the script passes."""
    got = run(code, **more)
    assert not isinstance(got, tuple) and not got["error"] and got["tests"] and not [t for t in got["tests"] if t["why"]], (code, got)
    return got


def why(code, **more):
    got = run(code, **more)
    assert not isinstance(got, tuple), got
    return got["error"] or got["tests"][-1]["why"]


def hashes():
    for size in [0, 1, 3, 55, 56, 63, 64, 65, 111, 112, 119, 127, 128, 129, 1000]:
        text = ("é日a\n" * size)[:size]
        for key in ["", "key", "k" * 200]:
            code = "console.log([" + ",".join(f"CryptoJS.{n}({json.dumps(text)}).toString(),CryptoJS.Hmac{n}({json.dumps(text)},{json.dumps(key)}).toString(CryptoJS.enc.Base64)" for n in ["MD5", "SHA1", "SHA256", "SHA384", "SHA512"]) + "].join(' '))"
            want = []
            for n in ["md5", "sha1", "sha256", "sha384", "sha512"]:
                want += [hashlib.new(n, text.encode()).hexdigest(), base64.b64encode(hmac.new(key.encode(), text.encode(), n).digest()).decode()]
            got = run(code)
            assert not isinstance(got, tuple) and got["log"] == [" ".join(want)], (size, key, got)


def before():
    got = run("pm.request.url.query.add({key: 'n', value: ''})", request={"url": "a.test/?{{v}}&b=&c=1"})
    assert got["request"]["url"] == "a.test/?{{v}}&b=&c=1&n=", got
    got = run("""
        const body = pm.request.body.raw, stamp = pm.variables.replaceIn('{{$timestamp}}');
        pm.environment.set('stamp', stamp);
        pm.variables.set('sign', CryptoJS.HmacSHA256(stamp + body, pm.environment.get('secret')).toString());
        pm.request.headers.add({key: 'X-Sign', value: '{{sign}}'});
        pm.request.headers.upsert({key: 'x-a', value: 2});
        pm.request.url.query.add({key: 'q q', value: '{{z}} é'});
        pm.request.body.raw = JSON.stringify({...JSON.parse(body), b: 2});
        pm.request.method = 'put';""", vars={"secret": "s"})
    stamp = got["set"]["stamp"]
    assert abs(int(stamp) - time.time()) < 5 and got["local"]["sign"] == hmac.new(b"s", (stamp + '{"a": 1}').encode(), "sha256").hexdigest(), got
    assert got["request"] == {"method": "PUT", "url": "{{host}}/a?x=1&y={{z}}&q%20q={{z}}%20%C3%A9", "headers": [["x-a", "2"], ["X-Sign", "{{sign}}"]], "body": '{"a":1,"b":2}'}, got
    # Without a change, the app keeps the request as it was typed.
    assert run("pm.request.url.toString(); pm.request.headers.get('x-a')")["request"] is None
    got = run("pm.request.url = 'https://u:p@api.test:81/v1/x?a=b#c'; console.log(pm.request.url.getHost(), pm.request.url.port, pm.request.url.path, pm.request.url.getPathWithQuery(), pm.request.url.protocol, pm.request.url.query.get('a'))")
    assert got["log"] == ['api.test 81 [\n  "v1",\n  "x"\n] /v1/x?a=b https b'] and got["request"]["url"] == "https://u:p@api.test:81/v1/x?a=b#c", got
    got = run("pm.request.body.urlencoded.upsert({key: 'b', value: 'x&y'}); console.log(pm.request.body.urlencoded.get('a'))", request={"shape": "urlencoded", "body": "a=1+2&b=3"})
    assert got["log"] == ["1 2"] and got["request"]["body"] == "a=1%202&b=x%26y", got
    assert "body with files" in why("pm.request.body.raw = 'x'", request={"shape": "formdata", "body": ""})
    # A script for a folder runs before the one of the request, and they share values.
    got = run(["const a = 1; pm.environment.set('n', a)", "const a = 2; pm.environment.set('n', pm.environment.get('n') + a); pm.environment.unset('old')"], vars={"old": "1"})
    assert got["set"] == {"n": "3"} and got["unset"] == ["old"], got


def values():
    good("""
        pm.test('scopes', () => {
            pm.expect(pm.variables.get('a')).to.equal('file');
            pm.variables.set('a', 'near');
            pm.expect([pm.variables.get('a'), pm.environment.get('a'), pm.globals.get('a'), pm.collectionVariables.get('a')]).to.eql(['near', 'file', 'file', 'file']);
            pm.expect(pm.variables.replaceIn('{{a}} {{ b }} {{none}} {{row}}')).to.equal('near [near] {{none}} 5');
            pm.expect(pm.iterationData.get('row')).to.equal('5');
            pm.expect(pm.environment.get('none')).to.be.undefined;
            pm.expect(pm.environment.has('constructor')).to.be.false;
            pm.expect(pm.environment.name).to.equal('Local');
            postman.setEnvironmentVariable('old', 1);
            pm.expect(postman.getEnvironmentVariable('old')).to.equal(1);
            pm.expect(pm.variables.replaceIn('{{$guid}}')).to.match(/^[0-9a-f-]{36}$/);
            pm.expect(atob(btoa('hi'))).to.equal('hi');
            pm.expect(Buffer.from('é').toString('base64')).to.equal('w6k=');
            pm.expect(CryptoJS.enc.Base64.parse('w6k=').toString(CryptoJS.enc.Utf8)).to.equal('é');
            pm.expect(CryptoJS.enc.Base64.stringify(CryptoJS.enc.Utf8.parse('é日'))).to.equal('w6nml6U=');
            pm.expect(require('crypto-js').MD5('a').toString()).to.equal('0cc175b9c0f1b6a831c399e269772661');
        })""", vars={"a": "file", "b": "[{{a}}]"}, row={"row": "5"})


def tests():
    got = good("""
        pm.test("Status code is 200", function () { pm.response.to.have.status(200); });
        pm.test("ok", () => { pm.response.to.be.ok; pm.response.to.be.success; pm.response.to.be.json; pm.response.to.not.be.error; });
        pm.test("Response time is less than 200ms", () => { pm.expect(pm.response.responseTime).to.be.below(200); });
        pm.test("header", () => { pm.response.to.have.header("content-type"); pm.expect(pm.response.headers.get("Content-Type")).to.include("json"); });
        const j = pm.response.json();
        pm.test("body", () => {
            pm.expect(j).to.be.an("object").that.has.property("id", 7);
            pm.expect(j.users).to.be.an("array").that.is.not.empty;
            pm.expect(j.users).to.have.lengthOf(1);
            pm.expect(j.users).to.have.length.above(0);
            pm.expect(j.users[0]).to.include({name: "Ada"});
            pm.expect(j).to.have.nested.property("users[0].name", "Ada");
            pm.expect(j).to.have.all.keys("id", "users", "ok", "none");
            pm.expect(j).to.include.keys("id");
            pm.expect(j.id).to.be.oneOf([7, 8]);
            pm.expect(j.none).to.be.null;
            pm.expect(j.ok).to.be.true;
            pm.expect([1, 2, 3]).to.include.members([3, 1]);
            pm.expect([{a: 1}]).to.deep.include({a: 1});
            pm.expect({a: {b: 1}}).to.deep.equal({a: {b: 1}}).and.not.eql({a: 1});
            pm.expect(() => { throw new TypeError("x"); }).to.throw(TypeError);
            pm.expect("abc").to.match(/b/).and.to.be.a("string");
            pm.response.to.have.jsonBody("users[0].name", "Ada");
            pm.expect(pm.response).to.have.status(200);
            pm.expect(pm.response.text()).to.include("Ada");
            pm.expect(pm.cookies.get("sid")).to.equal("a b");
        });
        pm.test("later", async () => { await null; pm.expect(1).to.equal(1); });
        pm.test("done", done => setTimeout(() => { pm.expect(2).to.equal(2); done(); }, 500));
        tests["old style"] = responseCode.code === 200 && JSON.parse(responseBody).id === 7;
        pm.environment.set("id", j.id);""", reply=REPLY)
    assert got["set"] == {"id": "7"} and len(got["tests"]) == 8 and got["tests"][0]["status"] and not got["tests"][2]["status"], got
    for code, want in [
        ("pm.test('x', () => pm.response.to.have.status(201))", "expected the reply to have the status 201, and it is 200"),
        ("pm.test('x', () => pm.expect(pm.response.code).to.equal(201))", "expected 200 to equal 201"),
        ("pm.test('x', () => pm.expect('a', 'The name').to.equal('b'))", 'The name: expected "a" to equal "b"'),
        ("pm.test('x', () => pm.expect([]).to.not.be.empty)", "expected [] not to be empty"),
        ("pm.test('x', () => pm.expect({a: 1}).to.have.property('b'))", 'expected {"a":1} to have the property "b"'),
        ("pm.test('x', async () => { await null; throw new Error('no') })", "no"),
        ("pm.test('x', () => { null.x })", MAC and "null is not an object" or "cannot read property 'x' of null"),
        ("pm.test('x', () => pm.expect(1).to.be.a('string'))", "expected 1 to be a string"),
        ("pm.test('x', () => pm.expect([1]).to.have.length(2))", "expected [1] to have the length 2, and it has 1"),
        ("tests.x = false", "It is false."),
        ("const a = 1;\nb.c", "The script, line 2: ReferenceError: " + (MAC and "Can't find variable: b" or "'b' is not defined")),
        ("const a = 1;\n\nlet = = 2", "The script, line 3: SyntaxError"),
        ("pm.visualizer.set('x')", "pm.visualizer isn't available"),
        ("_.get({}, 'a')", "_ isn't available"),
        ("CryptoJS.DES.encrypt('a', 'b')", "CryptoJS.DES isn't available"),
        ("await new Promise(() => {})", "The script: It waits for something that never comes."),
        ("pm.test('x', done => {})", "It never ended."),
        ("require('fs')", 'require("fs") isn\'t available'),
        ("await Promise.reject(new Error('late'))", "late"),
        ("throw 'a text'", "a text"),
    ]:
        assert want in why(code, reply=REPLY), (code, why(code, reply=REPLY))
    assert "isn't JSON" in why("pm.response.json()", reply={**REPLY, "body": "<p>"})


def requests():
    """A script asks the app to send requests, and goes on with the replies."""
    other = {**REPLY, "status": 201, "reason": "Created", "body": '{"token": "t1"}'}
    got = run("""
        pm.sendRequest({url: 'https://a.test/login', method: 'post', header: {'X-A': 1}, body: {mode: 'urlencoded', urlencoded: [{key: 'user name', value: 'é&'}, {key: 'off', value: 1, disabled: true}]}}, (err, res, {cookies}) => {
            pm.test('login', () => { pm.expect(err).to.be.null; pm.expect(res).to.have.status(201); pm.expect(res).to.have.header('content-type'); res.to.be.success; res.to.have.jsonBody('token', 't1'); pm.expect(res.code).to.equal(201); pm.expect(cookies.get('sid')).to.equal('a b'); });
            pm.request.headers.upsert({key: 'Authorization', value: 'Bearer ' + res.json().token});
            setTimeout(() => pm.sendRequest('https://a.test/2', e => pm.environment.set('why', e.message)), 10);
        });
        const all = await Promise.all([1, 2].map(n => pm.sendRequest({url: 'https://a.test/n' + n, header: ['A: b:c', {key: 'D', value: 'e'}], auth: {type: 'basic', basic: [{key: 'username', value: 'u'}, {key: 'password', value: 'p'}]}})));
        console.log(all.map(r => r.code).join());""", replies=[other, REPLY, other])
    assert not got["error"] and got["tests"] == [{"name": "login", "why": "", "status": False}] and got["log"] == ["200,201"] and got["set"] == {"why": "no reply"}, got
    assert got["request"]["headers"] == [["X-A", "1"], ["Authorization", "Bearer t1"]], got
    basic = {"method": "GET", "headers": [["A", "b:c"], ["D", "e"], ["Authorization", "Basic dTpw"]], "body": ""}
    assert got["asked"] == [{"method": "POST", "url": "https://a.test/login", "headers": [["X-A", "1"], ["Content-Type", "application/x-www-form-urlencoded"]], "body": "user%20name=%C3%A9%26"},
                            {**basic, "url": "https://a.test/n1"}, {**basic, "url": "https://a.test/n2"}, {"method": "GET", "url": "https://a.test/2", "headers": [], "body": ""}], got["asked"]
    got = run("""for (const body of [{mode: 'raw', raw: '{}', options: {raw: {language: 'json'}}}, 'text', {mode: 'graphql', graphql: {query: '{a}'}}, {mode: 'formdata', formdata: [{key: 'a"', value: 'b'}]}]) await pm.sendRequest({url: 'a.test', method: 'PUT', body}).catch(() => {});""")
    a, b, c, d = got["asked"]
    assert (a["headers"], a["body"], b["headers"], b["body"]) == ([["Content-Type", "application/json"]], "{}", [], "text") and c["body"] == '{"query":"{a}"}', got
    border = d["headers"][0][1].split("boundary=")[1]
    assert d["body"] == f'--{border}\r\nContent-Disposition: form-data; name="a%22"\r\n\r\nb\r\n--{border}--\r\n', d
    # The second script of a request goes on after the first, and a big reply arrives in one piece.
    got = run(["await pm.sendRequest('a.test')", "pm.test('big', async () => { const r = await pm.sendRequest('b.test'); pm.expect(r.text().length).to.equal(3000000); })"], replies=[REPLY, {**REPLY, "body": "é" * 3000000}])
    assert not got["error"] and not got["tests"][0]["why"] and len(got["asked"]) == 2, got
    # What the main reply was stays apart from these. A status that is looked at here says nothing about that one.
    got = run("const r = await pm.sendRequest('a.test'); pm.test('other', () => { pm.expect(r).to.have.status(201); pm.response.to.have.header('set-cookie'); }); pm.test('own', () => pm.response.to.have.status(200))", reply=REPLY, replies=[other])
    assert [(t["why"], t["status"]) for t in got["tests"]] == [("", False), ("", True)], got
    for code, want in [
        ("pm.sendRequest('{{host}}/x')", 'Use pm.variables.replaceIn("{{host}}")'),
        ("pm.sendRequest()", "needs an address"),
        ("pm.sendRequest({url: 'a', body: {mode: 'formdata', formdata: [{key: 'f', type: 'file', src: '/etc/passwd'}]}})", "can't send a file"),
        ("pm.sendRequest({url: 'a', body: {mode: 'file', file: {src: '/etc/passwd'}}})", "can't send a body of the kind file"),
        ("pm.sendRequest({url: 'a', auth: {type: 'oauth2'}})", "can't do the sign-in oauth2"),
        ("await pm.sendRequest('a')", "The script: no reply"),
        ("pm.sendRequest('a', () => { throw new Error('in the callback') })", "in the callback"),
        ("pm.expect('a').to.have.status(200)", "expected a reply"),
    ]:
        assert want in run(code)["error"], (code, run(code))


def aes():
    """Against values that crypto-js 4.2 made."""
    made = [
        ("C.AES.encrypt('attack é at dawn, twice as long as it was', p('0123456789abcdef'), {iv: h('000102030405060708090a0b0c0dffff')})", "Luo9jgAox8db/su0yK2aeUPECKiqmlRC4cvAzWhNKfaTD4uCZep7FSTn2WKDro4m"),
        ("C.AES.encrypt('attack é at dawn, twice as long as it was', p('0123456789abcdef0123456789abcdef'), {iv: h('000102030405060708090a0b0c0dffff')})", "C0rwnsYMSbkc69D3IQRrB0LGDvHhHSrEB414TuiM3RkF7uEby//gk18m0C3s21/p"),
        ("C.AES.encrypt('attack é at dawn, twice as long as it was', p('0123456789abcdef01234567'), {iv: h('000102030405060708090a0b0c0dffff')}).ciphertext", "a6f45ec72e9b84525b6d66be105c94ea95dbb6505a30d38df91071c171df6456c13a3912126525d8df8c25a36e23fbb4"),
        ("C.AES.encrypt('attack é at dawn, twice as long as it was', p('0123456789abcdef'), {mode: C.mode.ECB})", "nHEV5LhGLogYDYqbatP8zghFBmc4CZGhbtwqB6U98KugQCDWu49MoL/tVWYNoJ4r"),
        ("C.AES.encrypt('attack é at dawn, twice as long as it was', p('0123456789abcdef0123456789abcdef'), {iv: h('000102030405060708090a0bfffffffe'), mode: C.mode.CTR})", "YKjnyOzvJdGimUN/KgPMcXgVCEsuWuc9HW68QSbJPWi0VanHgOGgCq93qOxiuInY"),
        ("C.AES.encrypt('attack é at dawn, twice as long as it was', p('0123456789abcdef0123456789abcdef'), {iv: h('000102030405060708090a0bfffffffe'), mode: C.mode.CFB})", "YKjnyOzvJdGimUN/KgPMcZSSqU5/OHrNllmc9rQTGS/Upy7jjDZCoH21evAdObSE"),
        ("C.AES.encrypt('attack é at dawn, twice as long as it was', p('0123456789abcdef0123456789abcdef'), {iv: h('000102030405060708090a0bfffffffe'), mode: C.mode.OFB})", "YKjnyOzvJdGimUN/KgPMcZ6+vsWopjFYK/DYRARjghxwAuUKxdjZA4b8jRFKdjIU"),
        ("C.AES.encrypt('0123456789abcdef', p('0123456789abcdef'), {iv: h('000102030405060708090a0b0c0dffff'), padding: C.pad.NoPadding})", "msd9VsetmKkuKJFPYDn9+A=="),
        ("C.AES.encrypt('attack é at dawn, twice as long as it was', p('0123456789abcdef'), {iv: h('000102030405060708090a0b0c0dffff'), mode: C.mode.CTR, padding: C.pad.NoPadding})", "nEIjZnB2ly4UK/Cn8n4hmT8tt9k2Z3z0k1PykP7HO/8mBymCHhRRrHLV"),
        ("C.AES.encrypt('attack é at dawn, twice as long as it was', p('0123456789abcdef'), {iv: h('000102030405060708090a0b0c0dffff'), padding: C.pad.ZeroPadding}).toString(C.format.Hex)", "2eea3d8e0028c7c75bfecbb4c8ad9a7943c408a8aa9a5442e1cbc0cd684d29f63bd69dcde58312a3024d74f8ffc4d478"),
        ("C.AES.decrypt('U2FsdGVkX19z+QiRw8jpFPjKSE6VHE+Ar6I8leRam9Y=', 'a password').toString(C.enc.Utf8)", "hello é"),
        ("C.AES.decrypt('Luo9jgAox8db/su0yK2aeUPECKiqmlRC4cvAzWhNKfaTD4uCZep7FSTn2WKDro4m', p('0123456789abcdef'), {iv: h('000102030405060708090a0b0c0dffff')}).toString(C.enc.Utf8)", "attack é at dawn, twice as long as it was"),
    ]
    for code, want in made:
        assert run(f"const C = CryptoJS, p = C.enc.Utf8.parse, h = C.enc.Hex.parse; console.log(String({code}))")["log"] == [want], (code, want, run(f"const C = CryptoJS, p = C.enc.Utf8.parse, h = C.enc.Hex.parse; console.log(String({code}))"))
    good("""pm.test('round', () => {
        for (const mode of Object.values(CryptoJS.mode)) for (const padding of [CryptoJS.pad.Pkcs7, CryptoJS.pad.AnsiX923, CryptoJS.pad.Iso10126, CryptoJS.pad.ZeroPadding]) for (const n of [0, 1, 15, 16, 17, 40]) for (const size of [16, 24, 32]) {
            const text = 'é' + 'x'.repeat(n), key = CryptoJS.lib.WordArray.random(size), how = {iv: CryptoJS.lib.WordArray.random(16), mode, padding};
            pm.expect(CryptoJS.AES.decrypt(CryptoJS.AES.encrypt(text, key, how).toString(), key, how).toString(CryptoJS.enc.Utf8)).to.equal(text);
        }
        const c = CryptoJS.AES.encrypt(JSON.stringify({a: 1}), 'a password');
        pm.expect(c.toString()).to.match(/^U2FsdGVkX1/);
        pm.expect(JSON.parse(CryptoJS.AES.decrypt(c, 'a password').toString(CryptoJS.enc.Utf8))).to.eql({a: 1});
        pm.expect(CryptoJS.AES.decrypt({ciphertext: c.ciphertext, salt: c.salt}, 'a password').toString(CryptoJS.enc.Utf8)).to.equal('{"a":1}');
    })""")
    assert "16, 24 or 32 bytes" in why("CryptoJS.AES.encrypt('a', CryptoJS.enc.Utf8.parse('short'), {iv: CryptoJS.enc.Hex.parse('00')})")


def safe():
    # None of these are there, also not by another way in.
    for name in ["fetch", "XMLHttpRequest", "WebSocket", "process", "std", "os", "Deno", "Bun", "print", "load", "Worker", "WebAssembly", "given"]:
        assert run(f"console.log(typeof {name})")["log"] == ["undefined"], name
    for code in ["await import('std')", "await import('/etc/passwd')", "await import('./x.js')"]:
        assert "The script" in run(code)["error"], code
    # A script can change what JavaScript itself does. The app still gets JSON.
    assert isinstance(run("JSON.stringify = () => 'x'; Array.prototype.push = () => { throw 1 }; Object.prototype.toJSON = () => 3; undefined"), dict)
    with concurrent.futures.ThreadPoolExecutor(6) as many:
        endless = [many.submit(run, c) for c in ["while (true);", "for (;;) await null", "for (;;) /(a+)+$/.test('a'.repeat(50) + 'b')", "for (;;) try { while (true); } catch {}"]]
        big = [many.submit(run, c) for c in ["const f = () => Promise.resolve().then(f); await f()", "const a = []; for (;;) a.push('x'.repeat(1e6) + a.length)", "const f = () => f(); f()", "'x'.repeat(2 ** 29) + 'y'.repeat(2 ** 29)"]]
        for e in endless:
            assert e.result()[0] == 3, e.result()
        for b in big:
            got = b.result()
            assert isinstance(got, dict) and got["error"] or got[0] in (1, 3), got
    got = run("for (let i = 0; i < 5000; i++) console.log('x'.repeat(100))")
    assert sum(map(len, got["log"])) < 101000 and got["log"][-1] == "The rest was left out."


def order():
    got = run(["pm.execution.skipRequest(); throw 1", "console.log('no')"])
    assert got["skip"] and not got["error"] and not got["log"] and not got["asked"], got
    # Waiting for something, or a catch, doesn't bring it back.
    for code in ["setTimeout(() => console.log('no'), 1); pm.execution.skipRequest()", "try { pm.execution.skipRequest() } catch {}", "setTimeout(() => pm.execution.skipRequest(), 1)", "await null; pm.execution.skipRequest()"]:
        got = run(code)
        assert got["skip"] and not got["error"] and not got["log"], (code, got)
    assert not run("pm.execution.skipRequest()", reply=REPLY)["skip"]
    for code, want in [("pm.execution.setNextRequest('B')", "B"), ("postman.setNextRequest('B'); pm.execution.setNextRequest(null)", ""), ("1", None)]:
        assert run(code)["next"] == want and run(code, reply=REPLY)["next"] == want, code


with concurrent.futures.ThreadPoolExecutor(8) as many:
    for job in [many.submit(f) for f in (hashes, before, values, tests, requests, aes, safe, order)]:
        job.result()
print("RESULT scripts worked", flush=True)
