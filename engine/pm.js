// What a script finds here: `pm` and the older names that Postman has, with the parts that need no file and no connection.
// This gives a function to the program around it. With a line from the app, it takes that in: first what there is to do,
// and then a reply for each request of `pm.sendRequest`. Without one, it gives the next line for the app, or nothing
// if it isn't done yet. The program calls it once no code is left to run. See src/scripts.blood for the lines.
(() => {
let next;
return line => line === undefined ? next() : next ? next(line) : start(line);
function start(given) {
const at = JSON.parse(given);
delete globalThis.WebAssembly;
const did = { set: {}, unset: [], local: at.local, tests: [], log: [], error: "", request: null, skip: false, next: null };
const { stringify, parse } = JSON;
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const text = v => typeof v === "string" ? v : v === undefined || v === null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
const fail = why => { throw new Error(why); };

// A value in a message or in the console.
const show = (v, most = 100) => {
  let s;
  if (typeof v === "string") s = most > 100 ? v : JSON.stringify(v);
  else if (v instanceof Error) s = String(v);
  else if (typeof v === "function") s = "[function]";
  else try { s = JSON.stringify(v, null, most > 100 ? 2 : 0) ?? String(v); } catch { s = String(v); }
  return s.length > most ? s.slice(0, most) + "..." : s;
};
let room = 100000;
const say = (...all) => {
  if (room <= 0) return;
  const line = all.map(v => show(v, 20000)).join(" ");
  room -= line.length + 1;
  did.log.push(room > 0 ? line : "The rest was left out.");
};
globalThis.console = { log: say, info: say, warn: say, error: say, debug: say, clear() {} };

// Text and bytes.
const utf8 = s => { const e = encodeURIComponent(String(s).toWellFormed()), b = []; for (let i = 0; i < e.length; i++) if (e[i] === "%") { b.push(parseInt(e.substr(i + 1, 2), 16)); i += 2; } else b.push(e.charCodeAt(i)); return b; };
const chars = b => { let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.slice(i, i + 8192)); return s; };
const from8 = b => { try { return decodeURIComponent(chars(b).replace(/[^A-Za-z0-9]/g, c => "%" + c.charCodeAt(0).toString(16).padStart(2, "0"))); } catch { fail("Malformed UTF-8 data"); } };
const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const to64 = b => { let s = ""; for (let i = 0; i < b.length; i += 3) { const n = b[i] << 16 | (b[i + 1] || 0) << 8 | (b[i + 2] || 0); s += ABC[n >> 18] + ABC[n >> 12 & 63] + (i + 1 < b.length ? ABC[n >> 6 & 63] : "=") + (i + 2 < b.length ? ABC[n & 63] : "="); } return s; };
const from64 = s => { const b = []; let n = 0, k = 0; for (const c of String(s).replace(/-/g, "+").replace(/_/g, "/").replace(/[\s=]/g, "")) { const v = ABC.indexOf(c); if (v < 0) fail("This isn't Base64"); n = (n << 6 | v) & 0xffffff; k += 6; if (k >= 8) { k -= 8; b.push(n >> k & 255); } } return b; };
const url64 = b => to64(b).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
const toHex = b => b.map(x => x.toString(16).padStart(2, "0")).join("");
const fromHex = s => (String(s).match(/../g) || []).map(x => parseInt(x, 16));
const latin = s => Array.from(String(s), c => { const n = c.charCodeAt(0); if (n > 255) fail("The text has a character that doesn't fit in one byte"); return n; });
globalThis.btoa = s => to64(latin(s));
globalThis.atob = s => chars(from64(s));
globalThis.TextEncoder = class { encode(s = "") { return new Uint8Array(utf8(s)); } };
globalThis.TextDecoder = class { decode(b = []) { return from8(Array.from(new Uint8Array(b.buffer ?? b))); } };

// Hashes. They take and give lists of bytes.
const rol = (x, n) => x << n | x >>> 32 - n, ror = (x, n) => x >>> n | x << 32 - n;
const padded = (b, size, big) => { const m = b.slice(), n = b.length * 8, len = size / 8; m.push(128); while (m.length % size !== size - len) m.push(0); const l = []; for (let i = 0; i < len; i++) l.push(i < 7 ? Math.floor(n / 2 ** (8 * i)) & 255 : 0); return m.concat(big ? l.reverse() : l); };
const word = (m, i) => m[i] << 24 | m[i + 1] << 16 | m[i + 2] << 8 | m[i + 3];
const bytes = w => w.flatMap(x => [x >>> 24, x >>> 16 & 255, x >>> 8 & 255, x & 255]);
const primes = []; for (let n = 2; primes.length < 80; n++) if (primes.every(p => n % p)) primes.push(n);
// The first bits after the point of a root of a prime, exactly. SHA-2 is made from these.
const root = (p, k, bits) => { const n = BigInt(p) << BigInt(k * bits); let a = 0n, b = 1n << BigInt(bits + 6); while (b - a > 1n) { const c = a + b >> 1n; if (c ** BigInt(k) <= n) a = c; else b = c; } return a & (1n << BigInt(bits)) - 1n; };
let K2;
const sha256 = b => {
  K2 ??= primes.slice(0, 64).map(p => Number(root(p, 3, 32)) | 0);
  const m = padded(b, 64, true), h = primes.slice(0, 8).map(p => Number(root(p, 2, 32)) | 0), w = [];
  for (let o = 0; o < m.length; o += 64) {
    for (let i = 0; i < 64; i++) w[i] = i < 16 ? word(m, o + 4 * i) : w[i - 16] + (ror(w[i - 15], 7) ^ ror(w[i - 15], 18) ^ w[i - 15] >>> 3) + w[i - 7] + (ror(w[i - 2], 17) ^ ror(w[i - 2], 19) ^ w[i - 2] >>> 10) | 0;
    let [A, B, C, D, E, F, G, H] = h;
    for (let i = 0; i < 64; i++) {
      const t = H + (ror(E, 6) ^ ror(E, 11) ^ ror(E, 25)) + (E & F ^ ~E & G) + K2[i] + w[i] | 0, u = (ror(A, 2) ^ ror(A, 13) ^ ror(A, 22)) + (A & B ^ A & C ^ B & C) | 0;
      H = G; G = F; F = E; E = D + t | 0; D = C; C = B; B = A; A = t + u | 0;
    }
    [A, B, C, D, E, F, G, H].forEach((x, i) => h[i] = h[i] + x | 0);
  }
  return bytes(h);
};
const ALL = (1n << 64n) - 1n;
let K5;
const sha512 = (b, short) => {
  K5 ??= primes.map(p => root(p, 3, 64));
  const r = (x, n) => (x >> n | x << 64n - n) & ALL, m = padded(b, 128, true), h = (short ? primes.slice(8, 16) : primes.slice(0, 8)).map(p => root(p, 2, 64)), w = [];
  for (let o = 0; o < m.length; o += 128) {
    for (let i = 0; i < 80; i++) w[i] = i < 16 ? BigInt(word(m, o + 8 * i) >>> 0) << 32n | BigInt(word(m, o + 8 * i + 4) >>> 0) : w[i - 16] + (r(w[i - 15], 1n) ^ r(w[i - 15], 8n) ^ w[i - 15] >> 7n) + w[i - 7] + (r(w[i - 2], 19n) ^ r(w[i - 2], 61n) ^ w[i - 2] >> 6n) & ALL;
    let [A, B, C, D, E, F, G, H] = h;
    for (let i = 0; i < 80; i++) {
      const t = H + (r(E, 14n) ^ r(E, 18n) ^ r(E, 41n)) + (E & F ^ (E ^ ALL) & G) + K5[i] + w[i], u = (r(A, 28n) ^ r(A, 34n) ^ r(A, 39n)) + (A & B ^ A & C ^ B & C);
      H = G; G = F; F = E; E = D + t & ALL; D = C; C = B; B = A; A = t + u & ALL;
    }
    [A, B, C, D, E, F, G, H].forEach((x, i) => h[i] = h[i] + x & ALL);
  }
  return fromHex(h.map(x => x.toString(16).padStart(16, "0")).join("")).slice(0, short ? 48 : 64);
};
const sha1 = b => {
  const m = padded(b, 64, true), h = [0x67452301, 0xefcdab89 | 0, 0x98badcfe | 0, 0x10325476, 0xc3d2e1f0 | 0], w = [];
  for (let o = 0; o < m.length; o += 64) {
    for (let i = 0; i < 80; i++) w[i] = i < 16 ? word(m, o + 4 * i) : rol(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    let [A, B, C, D, E] = h;
    for (let i = 0; i < 80; i++) {
      const t = rol(A, 5) + E + w[i] + (i < 20 ? (B & C | ~B & D) + 0x5a827999 : i < 40 ? (B ^ C ^ D) + 0x6ed9eba1 : i < 60 ? (B & C | B & D | C & D) + 0x8f1bbcdc : (B ^ C ^ D) + 0xca62c1d6) | 0;
      E = D; D = C; C = rol(B, 30); B = A; A = t;
    }
    [A, B, C, D, E].forEach((x, i) => h[i] = h[i] + x | 0);
  }
  return bytes(h);
};
const md5 = b => {
  const m = padded(b, 64, false), h = [0x67452301, 0xefcdab89 | 0, 0x98badcfe | 0, 0x10325476], S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  for (let o = 0; o < m.length; o += 64) {
    let [A, B, C, D] = h;
    for (let i = 0; i < 64; i++) {
      const [f, g] = i < 16 ? [B & C | ~B & D, i] : i < 32 ? [D & B | ~D & C, (5 * i + 1) % 16] : i < 48 ? [B ^ C ^ D, (3 * i + 5) % 16] : [C ^ (B | ~D), 7 * i % 16], k = o + 4 * g;
      const t = A + f + Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) + (m[k] | m[k + 1] << 8 | m[k + 2] << 16 | m[k + 3] << 24) | 0;
      A = D; D = C; C = B; B = B + rol(t, S[(i >> 4) * 4 + i % 4]) | 0;
    }
    [A, B, C, D].forEach((x, i) => h[i] = h[i] + x | 0);
  }
  return h.flatMap(x => [x & 255, x >>> 8 & 255, x >>> 16 & 255, x >>> 24]);
};
const hmac = (hash, size) => (m, k) => { if (k.length > size) k = hash(k); k = k.concat(Array(size - k.length).fill(0)); return hash(k.map(x => x ^ 92).concat(hash(k.map(x => x ^ 54).concat(m)))); };

class Words {
  constructor(b) { this.b = b; }
  get sigBytes() { return this.b.length; }
  get words() { const w = []; for (let i = 0; i < this.b.length; i += 4) w.push(word(this.b.concat(0, 0, 0), i)); return w; }
  toString(how = enc.Hex) { return how.stringify(this); }
  concat(w) { this.b = this.b.concat(w.b); return this; }
  clone() { return new Words(this.b.slice()); }
}
const coder = (parse, stringify) => ({ parse: s => new Words(parse(s)), stringify: w => stringify(w.b) });
const enc = { Hex: coder(fromHex, toHex), Base64: coder(from64, to64), Base64url: coder(from64, url64), Utf8: coder(utf8, from8), Latin1: coder(latin, chars) };
const raw = v => v instanceof Words ? v.b : utf8(v);
const CryptoJS = { enc, lib: { WordArray: { create: (w = [], n = w.length * 4) => new Words(bytes(w).slice(0, n)), random: n => new Words(Array.from({ length: n }, () => Math.random() * 256 | 0)) } } };
for (const [name, hash, size] of [["MD5", md5, 64], ["SHA1", sha1, 64], ["SHA256", sha256, 64], ["SHA384", b => sha512(b, true), 128], ["SHA512", b => sha512(b), 128]]) {
  const keyed = hmac(hash, size);
  CryptoJS[name] = m => new Words(hash(raw(m)));
  CryptoJS["Hmac" + name] = (m, k) => new Words(keyed(raw(m), raw(k)));
}
// AES. A key that is text is a password, and the real key is made from it as OpenSSL does.
const SBOX = [], BACK = [], twice = x => x << 1 ^ (x >> 7) * 0x11b;
for (let p = 1, q = 1, i = 0; i < 255; i++) {
  const x = q ^ q << 1 ^ q << 2 ^ q << 3 ^ q << 4, v = (x ^ x >> 8) & 255 ^ 99;
  BACK[SBOX[p] = v] = p;
  p ^= twice(p);
  q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 255; if (q & 128) q ^= 9;
}
BACK[SBOX[0] = 99] = 0;
const TIMES = [9, 11, 13, 14].map(n => Array.from({ length: 256 }, (_, x) => { let y = 0; for (let b = n; b; b >>= 1) { if (b & 1) y ^= x; x = twice(x); } return y; }));
const aes = key => {
  const n = key.length;
  if (n !== 16 && n !== 24 && n !== 32) fail(`An AES key has 16, 24 or 32 bytes, and this one has ${n}`);
  const w = key.slice(), rounds = n / 4 + 6;
  for (let i = n, r = 1; i < 16 * (rounds + 1); i += 4) {
    let t = w.slice(i - 4, i);
    if (i % n === 0) { t = [SBOX[t[1]] ^ r, SBOX[t[2]], SBOX[t[3]], SBOX[t[0]]]; r = twice(r); } else if (n === 32 && i % n === 16) t = t.map(x => SBOX[x]);
    for (let k = 0; k < 4; k++) w.push(w[i - n + k] ^ t[k]);
  }
  const mix = (s, r) => { for (let i = 0; i < 16; i++) s[i] ^= w[16 * r + i]; };
  return {
    lock(b) {
      let s = b.slice();
      mix(s, 0);
      for (let r = 1; r <= rounds; r++) {
        const t = s.map((_, i) => SBOX[s[(i + 4 * (i % 4)) % 16]]);
        if (r < rounds) for (let i = 0; i < 16; i += 4) { const [a, b, c, d] = t.slice(i, i + 4), e = a ^ b ^ c ^ d; t[i] = a ^ e ^ twice(a ^ b); t[i + 1] = b ^ e ^ twice(b ^ c); t[i + 2] = c ^ e ^ twice(c ^ d); t[i + 3] = d ^ e ^ twice(d ^ a); }
        mix(s = t, r);
      }
      return s;
    },
    open(b) {
      let s = b.slice();
      const [x9, x11, x13, x14] = TIMES;
      for (let r = rounds; r > 0; r--) {
        mix(s, r);
        if (r < rounds) for (let i = 0; i < 16; i += 4) { const [a, b, c, d] = s.slice(i, i + 4); s[i] = x14[a] ^ x11[b] ^ x13[c] ^ x9[d]; s[i + 1] = x9[a] ^ x14[b] ^ x11[c] ^ x13[d]; s[i + 2] = x13[a] ^ x9[b] ^ x14[c] ^ x11[d]; s[i + 3] = x11[a] ^ x13[b] ^ x9[c] ^ x14[d]; }
        s = s.map((_, i) => BACK[s[(i + 12 * (i % 4)) % 16]]);
      }
      mix(s, 0);
      return s;
    },
  };
};
const xor = (a, b) => a.map((x, i) => x ^ b[i]);
// Each of these takes one block, and the one that came out of the block before.
const stream = step => ({ part: true, encrypt: step, decrypt: step });
const mode = {
  CBC: { encrypt: (c, b, s) => s.iv = c.lock(xor(b, s.iv)), decrypt: (c, b, s) => { const out = xor(c.open(b), s.iv); s.iv = b; return out; } },
  ECB: { bare: true, encrypt: (c, b) => c.lock(b), decrypt: (c, b) => c.open(b) },
  CFB: { part: true, encrypt: (c, b, s) => s.iv = xor(b, c.lock(s.iv)), decrypt: (c, b, s) => { const out = xor(b, c.lock(s.iv)); s.iv = b; return out; } },
  OFB: stream((c, b, s) => xor(b, s.iv = c.lock(s.iv))),
  CTR: stream((c, b, s) => { const out = xor(b, c.lock(s.iv)); s.iv = s.iv.slice(); for (let i = 15; i > 11 && !(s.iv[i] = s.iv[i] + 1 & 255); i--); return out; }),
};
const fills = last => ({ pad: b => { const n = 16 - b.length % 16; return b.concat(last(n)); }, unpad: b => b.slice(0, Math.max(0, b.length - b[b.length - 1])) });
const pad = {
  Pkcs7: fills(n => Array(n).fill(n)), AnsiX923: fills(n => Array(n - 1).fill(0).concat(n)), Iso10126: fills(n => Array.from({ length: n - 1 }, () => Math.random() * 256 | 0).concat(n)),
  NoPadding: { pad: b => b, unpad: b => b },
  ZeroPadding: { pad: b => b.concat(Array((16 - b.length % 16) % 16).fill(0)), unpad: b => b.slice(0, b.findLastIndex(x => x) + 1) },
};
const SALTED = latin("Salted__");
const OpenSSL = { stringify: c => to64(c.salt ? SALTED.concat(c.salt.b, c.ciphertext.b) : c.ciphertext.b), parse: s => { const b = from64(s), salted = SALTED.every((x, i) => b[i] === x); return params({ ciphertext: new Words(salted ? b.slice(16) : b), salt: salted ? new Words(b.slice(8, 16)) : undefined }); } };
const params = o => ({ formatter: OpenSSL, ...o, toString(how) { return (how ?? this.formatter).stringify(this); } });
const crypt = (way, b, key, { iv, mode: m = mode.CBC, padding = pad.Pkcs7, salt, format: formatter = OpenSSL } = {}) => {
  let made = {};
  if (!(key instanceof Words)) {
    salt = typeof salt === "string" ? new Words(fromHex(salt)) : salt ?? (way === "encrypt" ? CryptoJS.lib.WordArray.random(8) : undefined);
    let all = [], last = [];
    while (all.length < 48) { last = md5(last.concat(utf8(key), salt?.b ?? [])); all = all.concat(last); }
    key = new Words(all.slice(0, 32)); iv = new Words(all.slice(32, 48)); made = { salt };
  }
  if (!m.bare && !iv) fail("AES needs an iv in this mode");
  const c = aes(key.b), s = { iv: m.bare ? [] : iv.b.concat(Array(16).fill(0)).slice(0, 16) }, out = [];
  if (way === "encrypt") b = padding.pad(b);
  if (b.length % 16 && !m.part) fail("The length isn't a multiple of 16 bytes");
  for (let i = 0; i < b.length; i += 16) for (const x of m[way](c, b.slice(i, i + 16), s)) out.push(x);
  return way === "encrypt" ? params({ ciphertext: new Words(out), key, iv, ...made, mode: m, padding, formatter }) : new Words(padding.unpad(out));
};
Object.assign(CryptoJS, {
  mode, pad, format: { OpenSSL, Hex: { stringify: c => c.ciphertext.toString(), parse: s => params({ ciphertext: enc.Hex.parse(s) }) } },
  AES: {
    encrypt: (m, key, how) => crypt("encrypt", raw(m), key, how),
    decrypt: (c, key, how) => { if (typeof c === "string") c = (how?.format ?? OpenSSL).parse(c); return crypt("decrypt", c.ciphertext.b, key, { ...how, salt: c.salt ?? how?.salt }); },
  },
});
CryptoJS.lib.CipherParams = { create: params };
const missing = (o, names, start = "") => { for (const n of names) Object.defineProperty(o, n, { configurable: true, get: () => fail(start + n + " isn't available in Transfuse's scripts yet"), set: v => Object.defineProperty(o, n, { value: v, writable: true }) }); };
missing(CryptoJS, ["DES", "TripleDES", "RC4", "Rabbit", "PBKDF2", "EvpKDF", "SHA3", "SHA224", "RIPEMD160", "HmacSHA3", "HmacSHA224", "HmacRIPEMD160"], "CryptoJS.");
globalThis.CryptoJS = CryptoJS;

const codes = { utf8: [utf8, from8], "utf-8": [utf8, from8], hex: [fromHex, toHex], base64: [from64, to64], base64url: [from64, url64], latin1: [latin, chars], binary: [latin, chars], ascii: [latin, chars] };
const code = (how = "utf8") => codes[String(how).toLowerCase()] ?? fail("Unknown encoding: " + how);
globalThis.Buffer = class Buffer extends Uint8Array {
  static from(v, how) { return super.from(typeof v === "string" ? code(how)[0](v) : Array.from(v instanceof ArrayBuffer ? new Uint8Array(v) : v)); }
  toString(how) { return code(how)[1](Array.from(this)); }
};

const uuid = () => "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => (c === "x" ? Math.random() * 16 | 0 : 8 + (Math.random() * 4 | 0)).toString(16));
globalThis.crypto = { randomUUID: uuid, getRandomValues: a => { for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 ** 32; return a; } };
const made = { $guid: uuid, $randomUUID: uuid, $timestamp: () => Date.now() / 1000 | 0, $isoTimestamp: () => new Date().toISOString(), $randomInt: () => Math.random() * 1001 | 0 };

// Variables. Every scope reads all values. What a script sets is kept by the app, and `pm.variables` only for this request.
const all = { ...at.vars };
const value = (k, near) => near && own(did.local, k) ? did.local[k] : own(all, k) ? all[k] : near && own(at.row, k) ? at.row[k] : undefined;
const fill = s => { s = String(s); for (let i = 0; i < 5; i++) { const was = s; s = s.replace(/\{\{([^{}]+)\}\}/g, (m, k) => { k = k.trim(); const v = value(k, true); return v !== undefined ? text(v) : own(made, k) ? made[k]() : m; }); if (s === was || s.length > 4e6) break; } return s; };
const scope = near => ({
  get: k => value(String(k), near),
  has: k => value(String(k), near) !== undefined,
  set: (k, v) => { k = String(k); if (!k.trim()) fail("A variable needs a name"); if (near) did.local[k] = v; else { all[k] = did.set[k] = v; did.unset = did.unset.filter(x => x !== k); } },
  unset: k => { k = String(k); delete did.local[k]; if (!near) { delete all[k]; delete did.set[k]; did.unset.push(k); } },
  clear: () => { if (near) for (const k in did.local) delete did.local[k]; else for (const k in { ...all }) { delete all[k]; delete did.set[k]; did.unset.push(k); } },
  toObject: () => near ? { ...all, ...at.row, ...did.local } : { ...all },
  replaceIn: s => typeof s === "object" && s ? JSON.parse(fill(JSON.stringify(s))) : fill(s),
});

// A list of names and values, such as headers. `loud` is called after a change.
class List {
  constructor(pairs, same, loud = () => {}) { this.members = pairs.map(([key, value]) => ({ key, value })); Object.defineProperties(this, { same: { value: same }, loud: { value: loud } }); }
  one(k) { return this.members.findLast(m => this.same(m.key, k)); }
  get(k) { return this.one(k)?.value; }
  has(k, v) { const m = this.one(k); return !!m && (v === undefined || m.value === v); }
  item(m, v) { if (typeof m === "string" && v === undefined && m.includes(":")) { const i = m.indexOf(":"); return { key: m.slice(0, i).trim(), value: m.slice(i + 1).trim() }; } return typeof m === "string" ? { key: m, value: text(v) } : { ...m, key: text(m?.key ?? m?.name), value: text(m?.value) }; }
  add(m, v) { this.members.push(this.item(m, v)); this.loud(); }
  append(m) { this.add(m); }
  upsert(m, v) { const n = this.item(m, v), i = this.members.findIndex(x => this.same(x.key, n.key)); if (i < 0) this.members.push(n); else { this.members[i] = n; this.members = this.members.filter((x, j) => j <= i || !this.same(x.key, n.key)); } this.loud(); }
  remove(k) { this.members = this.members.filter(typeof k === "function" ? m => !k(m) : m => !this.same(m.key, k?.key ?? k)); this.loud(); }
  clear() { this.members = []; this.loud(); }
  all() { return this.members; }
  count() { return this.members.length; }
  idx(i) { return this.members[i]; }
  each(f) { this.members.forEach(f); }
  map(f) { return this.members.map(f); }
  filter(f) { return this.members.filter(f); }
  find(f) { return this.members.find(f); }
  reduce(f, x) { return this.members.reduce(f, x); }
  toObject() { const o = {}; for (const m of this.members) o[m.key] = m.value; return o; }
  toJSON() { return this.members; }
  [Symbol.iterator]() { return this.members[Symbol.iterator](); }
}
const exact = (a, b) => a === String(b), loose = (a, b) => a.toLowerCase() === String(b).toLowerCase();
// `{{names}}` stay as they are, because they are filled in later.
const part = s => encodeURIComponent(s).replace(/%7B%7B(.*?)%7D%7D/g, (m, k) => "{{" + decodeURIComponent(k) + "}}");
const plain = s => { try { return decodeURIComponent(s.replace(/\+/g, " ")); } catch { return s; } };
// A name without `=` has no value at all, and stays that way.
const pairs = s => s ? s.split("&").map(x => { const i = x.indexOf("="); return i < 0 ? [plain(x), null] : [plain(x.slice(0, i)), plain(x.slice(i + 1))]; }) : [];
const joined = l => l.members.filter(m => !m.disabled).map(m => part(m.key) + (m.value === null ? "" : "=" + part(m.value))).join("&");

class Url {
  constructor(s) { this.update(s); }
  update(s) { s = typeof s === "object" && s ? s.raw ?? String(s) : String(s); const m = /^([^?#]*)(\?[^#]*)?(#.*)?$/s.exec(s); this.start = m[1]; this.end = m[3] ?? ""; this.asked = m[2] ?? ""; this.query = new List(pairs(this.asked.slice(1)), exact, () => { const q = joined(this.query); this.asked = q && "?" + q; }); }
  toString() { return this.start + this.asked + this.end; }
  toJSON() { return this.toString(); }
  get raw() { return this.toString(); }
  get parts() { return /^(?:([^:/]+):\/\/)?(?:[^@/]*@)?(\[[^\]]*\]|\{\{.*?\}\}[^:/]*|[^:/]*)(?::([^/]*))?(\/.*)?$/s.exec(this.start) ?? []; }
  get protocol() { return this.parts[1]; }
  get host() { return this.getHost().split("."); }
  get port() { return this.parts[3]; }
  get path() { return this.getPath().slice(1).split("/"); }
  get hash() { return this.end.slice(1) || undefined; }
  getHost() { return this.parts[2] ?? ""; }
  getPath() { return this.parts[4] ?? "/"; }
  getQueryString() { return this.asked.slice(1); }
  getPathWithQuery() { return this.getPath() + this.asked; }
  getRemote() { return this.getHost() + (this.port ? ":" + this.port : ""); }
  addQueryParams(q) { for (const [key, value] of typeof q === "string" ? pairs(q) : [].concat(q).map(m => [m.key, m.value])) this.query.add({ key, value }); }
  removeQueryParams(q) { for (const k of [].concat(q)) this.query.remove(k); }
}
class Body {
  constructor(shape, s) { this.mode = shape; this.s = s; this.read(); }
  read() { if (this.mode === "urlencoded") this.urlencoded = new List(pairs(this.s), exact, () => { this.s = joined(this.urlencoded); }); }
  get raw() { return this.s; }
  set raw(v) { if (this.mode === "formdata" || this.mode === "file") fail("A script can't change a body with files"); this.s = text(v); this.read(); }
  get graphql() { try { return this.mode === "graphql" ? JSON.parse(this.s) : undefined; } catch { return undefined; } }
  update(v) { if (typeof v === "string") this.raw = v; else if (v?.mode === "urlencoded" || v?.urlencoded) { const l = v.urlencoded; this.raw = typeof l === "string" ? l : joined(new List([...l].map(m => [m.key, text(m.value)]), exact)); } else this.raw = v?.mode === "graphql" ? v.graphql : v?.raw; }
  isEmpty() { return !this.s; }
  toString() { return this.s; }
  toJSON() { return { mode: this.mode, [this.mode]: this.urlencoded ?? this.s }; }
}
const q = at.request;
let url = new Url(q.url), body = new Body(q.shape, q.body), headers = new List(q.headers, loose);
const request = {
  id: at.id, name: at.name, method: q.method,
  get url() { return url; }, set url(v) { url = new Url(v); },
  get body() { return body; }, set body(v) { body.update(v); },
  get headers() { return headers; }, set headers(v) { headers = new List([...v].map(m => [m.key, text(m.value)]), loose); },
  addHeader(m, v) { headers.add(m, v); }, removeHeader(k) { headers.remove(k); }, upsertHeader(m) { headers.upsert(m); },
  getHeaders: () => headers.toObject(), addQueryParams(p) { url.addQueryParams(p); }, removeQueryParams(p) { url.removeQueryParams(p); },
};
const asked = () => ({ method: String(request.method).toUpperCase(), url: url.toString(), headers: headers.members.filter(m => !m.disabled).map(m => [m.key, m.value]), body: body.s });
const before = JSON.stringify(asked());

// Whether a test looked at the status. If it was right, a status such as 404 is no failure.
let looked = false, response;
// What the app said about each reply.
const came = new WeakMap();
const answer = a => {
  const look = () => { if (a === at.response) looked = true; };
  const r = {
    get code() { look(); return a.status; }, get status() { look(); return a.reason; }, responseTime: a.ms, responseSize: a.size, headers: new List(a.headers, loose),
    text: () => a.body, json: () => { try { return JSON.parse(a.body); } catch (e) { fail("The reply isn't JSON. " + e.message); } }, reason: () => a.reason, size: () => ({ body: a.size, total: a.size }),
    get to() { return expect(r).to; },
  };
  came.set(r, a);
  return r;
};
const equal = (a, b) => {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
  if (a instanceof Date || a instanceof RegExp) return a.constructor === b.constructor && String(a) === String(b);
  const k = Object.keys(a);
  return k.length === Object.keys(b).length && k.every(x => own(b, x) && equal(a[x], b[x]));
};
const kind = v => Object.prototype.toString.call(v).slice(8, -1).toLowerCase();
const dig = (v, path) => { const all = String(path).replace(/\[(\d+)\]/g, ".$1").split(".").filter(Boolean); for (const k of all) { if (v === null || v === undefined || !(k in Object(v))) return [false]; v = v[k]; } return [true, v]; };
class Expect {
  constructor(v, note) { this.v = v; this.note = note; }
  get got() { return typeof this.v === "object" && this.v ? came.get(this.v) : undefined; }
  get reply() { const a = this.got ?? fail("expected a reply, and it is " + show(this.v)); if (a === at.response) looked = true; return a; }
  check(ok, what) { if (!!ok === !!this.no) fail((this.note ? this.note + ": " : "") + "expected " + (this.got ? "the reply" : show(this.v)) + (this.no ? " not " : " ") + what); return this; }
  get not() { this.no = !this.no; return this; }
  get deep() { this.far = true; return this; }
  get nested() { this.inner = true; return this; }
  get own() { return this; }
  get any() { this.some = true; return this; }
  get all() { this.some = false; return this; }
  size() { return this.v?.length ?? this.v?.size ?? Object.keys(Object(this.v)).length; }
  number(f, what) { const n = this.long ? this.size() : this.v; return this.check(f(n), (this.long ? "to have a length " : "to be ") + what); }
  equal(x) { return this.check(this.far ? equal(this.v, x) : this.v === x, "to equal " + show(x)); }
  eql(x) { return this.check(equal(this.v, x), "to equal " + show(x)); }
  above(n) { return this.number(x => x > n, "above " + show(n)); }
  least(n) { return this.number(x => x >= n, "at least " + show(n)); }
  below(n) { return this.number(x => x < n, "below " + show(n)); }
  most(n) { return this.number(x => x <= n, "at most " + show(n)); }
  within(a, b) { return this.number(x => x >= a && x <= b, `between ${a} and ${b}`); }
  closeTo(n, d) { return this.check(Math.abs(this.v - n) <= d, `to be ${n} or up to ${d} away from it`); }
  match(r) { return this.check(r.test(this.v), "to match " + r); }
  string(s) { return this.check(String(this.v).includes(s), "to contain " + show(s)); }
  oneOf(l) { return this.check(l.some(x => this.far ? equal(x, this.v) : x === this.v), "to be one of " + show(l)); }
  members(l) { const v = [...this.v], same = this.far ? equal : Object.is, inside = l.every(x => { const i = v.findIndex(y => same(x, y)); if (i >= 0) v.splice(i, 1); return i >= 0; }); return this.check(inside && (this.part || !v.length), "to have the members " + show(l)); }
  keys(...l) { l = l.flat().map(x => typeof x === "object" ? Object.keys(x) : x).flat(); const o = Object(this.v); return this.check(this.some ? l.some(k => own(o, k)) : l.every(k => own(o, k)) && (this.part || Object.keys(o).length === l.length), "to have the keys " + show(l)); }
  property(k, ...x) {
    const [there, v] = this.inner ? dig(this.v, k) : this.v !== null && this.v !== undefined && k in Object(this.v) ? [true, this.v[k]] : [false];
    this.check(there && (!x.length || (this.far ? equal(v, x[0]) : v === x[0])), `to have the property ${show(k)}` + (x.length ? " with the value " + show(x[0]) + (there ? ", and it is " + show(v) : "") : ""));
    if (there && !this.no) this.v = v;
    return this;
  }
  instanceOf(c) { return this.check(this.v instanceof c, "to be an instance of " + c.name); }
  satisfy(f) { return this.check(f(this.v), "to be accepted by the function"); }
  throw(x) { let e; try { this.v(); } catch (y) { e = y; } return this.check(e && (x === undefined || (typeof x === "function" ? e instanceof x : x instanceof RegExp ? x.test(e.message) : String(e.message).includes(x))), "to throw an error"); }
  // These are about a reply.
  status(x) { const a = this.reply; return this.check(typeof x === "string" ? a.reason.toLowerCase() === x.toLowerCase() : a.status === x, `to have the status ${x}, and it is ${a.status}`); }
  header(k, ...x) { const v = this.v.headers.get(k); return this.check(v !== undefined && (!x.length || (x[0] instanceof RegExp ? x[0].test(v) : v === String(x[0]))), `to have the header ${k}` + (x.length ? ` with the value ${x[0]}` : "")); }
  body(...x) { const b = this.got?.body; return this.check(!x.length ? b : x[0] instanceof RegExp ? x[0].test(b) : typeof x[0] === "object" ? equal(this.v.json(), x[0]) : b === String(x[0]), "to have " + (x.length ? "the body " + show(x[0]) : "a body")); }
  jsonBody(...x) { let v; try { v = JSON.parse(this.got.body); } catch { return this.check(false, "to have a JSON body"); } if (!x.length) return this.check(true, "to have a JSON body"); if (typeof x[0] === "object") return this.check(equal(v, x[0]), "to have the body " + show(x[0])); const [there, got] = dig(v, x[0]); return this.check(there && (x.length < 2 || equal(got, x[1])), `to have ${x[0]} in its body` + (x.length > 1 ? " with the value " + show(x[1]) : "")); }
  jsonSchema() { fail("jsonSchema isn't available in Transfuse's scripts yet"); }
}
const proto = Expect.prototype;
const word_ = (n, get) => Object.defineProperty(proto, n, { configurable: true, get });
// Words that only make it easier to read.
for (const n of ["to", "be", "been", "is", "that", "which", "and", "has", "have", "with", "at", "of", "same", "but", "does", "still", "also"]) word_(n, function () { return this; });
// Each of these says something by itself.
const says = {
  true: [v => v === true, "to be true"], false: [v => v === false, "to be false"], null: [v => v === null, "to be null"], undefined: [v => v === undefined, "to be undefined"],
  NaN: [v => Number.isNaN(v), "to be NaN"], exist: [v => v !== null && v !== undefined, "to exist"], finite: [v => Number.isFinite(v), "to be a finite number"], empty: [(v, e) => e.size() === 0, "to be empty"],
};
for (const n in says) word_(n, function () { return this.check(says[n][0](this.v, this), says[n][1]); });
const range = (a, b) => s => s >= a && s <= b;
const states = { info: range(100, 199), success: range(200, 299), redirection: range(300, 399), clientError: range(400, 499), serverError: range(500, 599), error: range(400, 599), accepted: range(202, 202), badRequest: range(400, 400), unauthorized: range(401, 401), forbidden: range(403, 403), notFound: range(404, 404), rateLimited: range(429, 429) };
for (const n in states) word_(n, function () { const a = this.reply; return this.check(states[n](a.status), `to be ${n}, and its status is ${a.status}`); });
word_("ok", function () { if (!this.got) return this.check(this.v, "to be truthy"); const a = this.reply; return this.check(a.status === 200, `to be ok, and its status is ${a.status}`); });
word_("withBody", function () { return this.body(); });
word_("json", function () { return this.jsonBody(); });
// These are words and functions at once.
const both = (n, f) => word_(n, function () { return new Proxy(function () {}, { get: (_, k) => { if (n !== "a" && n !== "an" && n !== "length" && n !== "lengthOf") this.part = true; else if (n.startsWith("length")) this.long = true; const v = this[k]; return typeof v === "function" ? v.bind(this) : v; }, apply: (_, me, x) => f.apply(this, x) }); });
for (const n of ["a", "an"]) both(n, function (t) { return this.check(kind(this.v) === String(t).toLowerCase(), "to be " + (/^[aeiou]/i.test(t) ? "an " : "a ") + t); });
for (const n of ["length", "lengthOf"]) both(n, function (x) { const l = this.size(); return this.check(l === x, `to have the length ${x}, and it has ${l}`); });
for (const n of ["include", "includes", "contain", "contains"]) both(n, function (x) {
  const v = this.v, same = this.far ? equal : (a, b) => a === b;
  return this.check(typeof v === "string" ? v.includes(x) : Array.isArray(v) ? v.some(y => same(y, x)) : typeof x === "object" && x ? Object.keys(x).every(k => v && same(v[k], x[k])) : false, "to include " + show(x));
});
for (const [n, m] of [["equals", "equal"], ["eq", "equal"], ["eqls", "eql"], ["gt", "above"], ["greaterThan", "above"], ["gte", "least"], ["greaterThanOrEqual", "least"], ["lt", "below"], ["lessThan", "below"], ["lte", "most"], ["lessThanOrEqual", "most"], ["key", "keys"], ["instanceof", "instanceOf"], ["matches", "match"], ["throws", "throw"], ["approximately", "closeTo"], ["satisfies", "satisfy"]]) proto[n] = proto[m];
const expect = (v, note) => new Expect(v, note);
expect.fail = why => fail(why ?? "expect.fail()");

// The first mistake ends the script that is running.
let asks = [], timers = [], rest;
const wrong = e => {
  if (did.error || did.skip) return;
  const m = e instanceof Error ? e.message : "";
  did.error = e === null || m === "out of memory" ? "It needed too much memory." : e instanceof Error ? (e.name === "Error" ? m : `${e.name}: ${m}`) : show(e);
  // Two lines come before the script. Each engine says in its own way where it was, and the Mac's also names this file.
  const line = e?.line > 0 ? e.sourceURL !== "app" || e instanceof SyntaxError ? e.line : 0 : /<input>:(\d+)/.exec(e?.stack ?? "")?.[1];
  did.line = line > 2 ? line - 2 : 0;
  asks = []; timers = [];
};
const call = (f, ...x) => { try { const got = f(...x); if (typeof got?.then === "function") got.then(() => {}, wrong); } catch (e) { wrong(e); } };
const test = (name, f) => {
  const t = { name: String(name), why: "", status: false };
  did.tests.push(t);
  const bad = e => { t.why ||= String(e?.message ?? e) || "It failed."; };
  looked = false;
  try {
    const got = f?.length ? new Promise((yes, no) => f(e => e ? no(e) : yes())) : f?.();
    if (typeof got?.then === "function") { t.open = true; got.then(() => { t.open = false; }, e => { t.open = false; bad(e); }); }
  } catch (e) { bad(e); }
  t.status = looked && !t.why;
  return pm;
};
test.skip = () => pm;
test.index = () => did.tests.length;

const a = at.response;
if (a) response = answer(a);

// The app sends the requests of scripts, one after another, and shows them to the user.
const BORDER = "----transfuse-" + uuid();
const listed = v => typeof v === "string" ? v.split(/\r?\n/).filter(l => l.includes(":")).map(l => [l.slice(0, l.indexOf(":")).trim(), l.slice(l.indexOf(":") + 1).trim()])
  : v instanceof Object && typeof v[Symbol.iterator] === "function" ? Array.from(v, m => typeof m === "string" ? listed(m)[0] : m.disabled ? null : [text(m.key), text(m.value), m]).filter(Boolean) : Object.entries(v ?? {}).map(([k, x]) => [k, text(x)]);
const outgoing = r => {
  if (!r) fail("pm.sendRequest needs an address");
  if (typeof r === "string") r = { url: r };
  const url = typeof r.url === "string" ? r.url : text(r.url?.raw ?? (r.url instanceof Url ? r.url.toString() : ""));
  if (!url.trim()) fail("pm.sendRequest needs an address");
  const name = /\{\{.*?\}\}/.exec(url);
  if (name) fail(`pm.sendRequest doesn't fill in ${name[0]}. Use pm.variables.replaceIn("${name[0]}")`);
  const headers = listed(r.header ?? r.headers), typed = t => { if (!headers.some(([k]) => loose(k, "content-type"))) headers.push(["Content-Type", t]); };
  let b = r.body, body = "";
  if (typeof b === "string") body = b;
  else if (b) {
    const how = b.mode ?? ["raw", "urlencoded", "formdata", "graphql"].find(k => b[k] !== undefined);
    if (how === "raw") { body = text(b.raw); if (b.options?.raw?.language === "json") typed("application/json"); }
    else if (how === "urlencoded") { typed("application/x-www-form-urlencoded"); body = typeof b.urlencoded === "string" ? b.urlencoded : listed(b.urlencoded).map(([k, v]) => encodeURIComponent(k) + "=" + encodeURIComponent(v)).join("&"); }
    else if (how === "graphql") { typed("application/json"); body = typeof b.graphql === "string" ? b.graphql : stringify(b.graphql); }
    else if (how === "formdata") {
      const safe = s => s.replace(/"/g, "%22").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
      typed("multipart/form-data; boundary=" + BORDER);
      for (const [k, v, m] of listed(b.formdata)) { if (m?.type === "file" || m?.src) fail("A script can't send a file"); body += `--${BORDER}\r\nContent-Disposition: form-data; name="${safe(k)}"\r\n\r\n${v}\r\n`; }
      body += `--${BORDER}--\r\n`;
    } else if (how) fail(`pm.sendRequest can't send a body of the kind ${how}`);
  }
  const sign = r.auth;
  if (sign && sign.type !== "noauth") {
    const of = k => { const l = sign[sign.type]; return text(Array.isArray(l) ? l.find(m => m.key === k)?.value : l?.[k]); };
    if (sign.type === "bearer") headers.push(["Authorization", "Bearer " + of("token")]);
    else if (sign.type === "basic") headers.push(["Authorization", "Basic " + to64(utf8(of("username") + ":" + of("password")))]);
    else fail(`pm.sendRequest can't do the sign-in ${sign.type}`);
  }
  return { method: text(r.method || "GET").toUpperCase(), url, headers: headers.map(h => h.slice(0, 2)), body };
};
const cookies = l => new List(l.filter(([k]) => loose(k, "set-cookie")).map(([, v]) => { const c = v.split(";")[0], i = c.indexOf("="); return [c.slice(0, i).trim(), plain(c.slice(i + 1).trim())]; }), exact);
const sendRequest = (r, f) => {
  const ask = outgoing(r);
  const got = new Promise((yes, no) => asks.push({ ask, yes, no }));
  if (typeof f !== "function") return got;
  got.then(a => call(f, null, a, { cookies: cookies(came.get(a).headers) }), e => call(f, e));
  return pm;
};
const jar = cookies(a?.headers ?? []), near = scope(true), far = scope(false);
// What a run does next. It means nothing when one request is sent by itself.
const order = n => { did.next = n === null || n === undefined ? "" : text(n); };
const skipRequest = () => {
  if (a) return say("skipRequest does nothing after the reply");
  did.skip = true;
  asks.length = timers.length = 0;
  throw new Error("skipped");
};
globalThis.pm = {
  info: { eventName: a ? "test" : "prerequest", requestName: at.name, requestId: at.id, iteration: at.row_at, iterationCount: at.rows },
  variables: near, environment: { name: at.env, ...far }, collectionVariables: far, globals: far,
  iterationData: { get: k => at.row[k], has: k => own(at.row, k), toObject: () => ({ ...at.row }), toJSON: () => at.row },
  request, response, test, expect, sendRequest, cookies: jar, execution: { setNextRequest: order, skipRequest, location: { current: at.name } },
};
missing(pm, ["visualizer", "vault", "require", "message", "messages", "mock"], "pm.");
missing(pm.execution, ["runRequest"], "pm.execution.");
missing(jar, ["jar"], "pm.cookies.");
missing(globalThis, ["_", "moment", "cheerio", "tv4", "Ajv", "xml2Json", "xml2js", "URL", "URLSearchParams"]);
globalThis.require = n => ({ "crypto-js": CryptoJS, uuid: { v4: uuid }, chai: { expect }, buffer: { Buffer }, atob: globalThis.atob, btoa: globalThis.btoa })[n] ?? fail(`require("${n}") isn't available in Transfuse's scripts yet`);

// The older names.
globalThis.postman = { setNextRequest: order, getResponseHeader: k => response?.headers.get(k), getResponseCookie: k => jar.one(k) };
for (const n of ["Environment", "Global"]) Object.assign(postman, { [`set${n}Variable`]: far.set, [`get${n}Variable`]: far.get, [`clear${n}Variable`]: far.unset, [`clear${n}Variables`]: far.clear });
Object.assign(globalThis, { tests: {}, environment: all, globals: all, data: at.row, iteration: at.row_at, request: { id: at.id, name: at.name, method: q.method, url: q.url, headers: headers.toObject(), data: q.body } });
if (a) Object.assign(globalThis, { responseBody: a.body, responseTime: a.ms, responseHeaders: response.headers.toObject(), responseCode: { get code() { looked = true; return a.status; }, name: a.reason } });
// Nothing waits for the time to pass, because a script has two seconds in all.
let ticket = 0;
globalThis.setTimeout = (f, ms = 0, ...x) => { timers.push({ id: ++ticket, ms: +ms || 0, f: () => f(...x) }); return ticket; };
globalThis.clearTimeout = globalThis.clearInterval = id => { const i = timers.findIndex(t => t.id === id); if (i >= 0) timers.splice(i, 1); };
globalThis.setInterval = () => fail("setInterval isn't available in Transfuse's scripts");
globalThis.setImmediate = (f, ...x) => setTimeout(f, 0, ...x);

const Script = (async () => {}).constructor;
const line = v => { delete Object.prototype.toJSON; return stringify(v); };
let over = false;
next = given => {
  if (given !== undefined) {
    const { yes, no } = asks.shift() ?? {}, a = parse(given);
    if (a.error) no?.(new Error(a.error)); else yes?.(answer(a));
    return;
  }
  if (over) return line(did);
  if (asks.length) return line([asks[0].ask]);
  if (timers.length) { timers.sort((x, y) => x.ms - y.ms); call(timers.shift().f); return; }
  rest();
};
(async () => {
  for (const s of at.scripts) {
    looked = false;
    let ended = false;
    try { new Script(s.code)().then(() => { ended = true; }, wrong); } catch (e) { wrong(e); }
    // Until nothing is left to do: no code, no request and no timer.
    await new Promise(yes => { rest = yes; });
    for (const t of did.tests) if (t.open) { t.open = false; t.why ||= "It never ended."; }
    if (did.skip) break;
    if (!did.error) for (const k of Object.keys(tests)) did.tests.push({ name: k, why: tests[k] ? "" : "It is false.", status: looked && !!tests[k] });
    globalThis.tests = {};
    if (!ended && !did.error) did.error = "It waits for something that never comes.";
    if (did.error) { did.error = `${s.name}${did.line ? ", line " + did.line : ""}: ${did.error}`; break; }
  }
  if (JSON.stringify(asked()) !== before) did.request = asked();
  for (const o of [did.set, did.local]) for (const k of Object.keys(o)) o[k] = text(o[k]);
  over = true;
})().catch(e => { wrong(e); over = true; });
}
})()
