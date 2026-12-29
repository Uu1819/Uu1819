// 中国电信签到与金豆任务 (Surge/Loon)
// 移植自 aliezencore/qingLongScripts ct-jindou-sign/main.py (sign/earn/yunbao;
// 转盘 wheel 与连签抽奖未移植, 转盘会消耗金豆)。
// 认证: 模块参数 phone(手机号) + password(电信服务密码) 密码登录, token 缓存复用;
// 另可由 http-response 抓取电信 App 登录响应里的 token/userId 播种缓存。
// 首次使用前提 (与上游相同): 新设备密码登录会返回 3006 设备未信任, 需先在电脑
// 运行上游 get_deviceid.py 完成一次性滑块+短信设备授权; 授权绑定的 DeviceId 由
// 手机号 MD5 派生, 本脚本与上游一致, 无需填 DeviceId。若已抓到 App token,
// 可先靠缓存跑, token 失效后仍需密码+设备授权重新登录。
// 凭证只存本机持久化存储, 通知/日志不打印密码与 token。
"use strict";

const CT_KEY = "ct_checkin_v1";
const LOGIN_HOST = "https://appgologin.189.cn:9031";
const SIGN_HOST = "https://wappark.189.cn";
const SIGN_PAGE = "/resources/dist/signNew.html";
const UA_NATIVE = "P216010901";
const UA_H5 = "Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36";
const NATIVE_HOSTS = ["appgologin.189.cn", "appgo.189.cn", "appgoad.189.cn", "appfuwu.189.cn", "xbk.189.cn"];
const DES3_KEY = "1234567`90koiuyhgtfrdews";
const SIGN_AES_KEY = "34d7cb0bcdf07523";
const LOGIN_RSA_N = "c190b4f5e53855833ebf34e97ab3c18d3e87dd5b359b0a45a791a026eced8b8e43351fb74cbf3922a9dc54d368da9864472d7fd934c0971e73dc5bfb0386214204dd7ca85bf2f20e9561bf50b6ba08d3d7b5efab3e642b62bfb85b8a7d9c0938fdf625299c4968666d7d9701f2a3af6ee543223cca6ad3f5ca04ef2562137f83";
const DATA_RSA_N = "beba01b903c719dc5a94283c0ce7b18ce22a3a246712b62bd3f14746b7aecf10e8a12d94f0dcfef7ef5f8de3b3eb9ac0a99d34736d381cba92ad52ff089996a5624eb9754f2b8c2feb89dc21c3d7df5b62c1c2f9049c392428a462da5896208b437ed25506258e875ee8ea07db3e836b58e45c01d71ba64d8bfae76577991937";

// ---------- 基础工具 ----------
let ctDoneCalled = false;
function ctDone(v) {
  if (ctDoneCalled) return;
  ctDoneCalled = true;
  if (typeof $done !== "function") return;
  if (v !== undefined) $done(v); else $done();
}
function ctNotify(sub, body) {
  try { $notification.post("中国电信签到", sub || "", body || ""); } catch (e) {}
}
function ctLoad() {
  try {
    const raw = $persistentStore.read(CT_KEY);
    const o = raw ? JSON.parse(raw) : {};
    return (o && typeof o === "object") ? o : {};
  } catch (e) { return {}; }
}
function ctSave(st) {
  try { $persistentStore.write(JSON.stringify(st), CT_KEY); } catch (e) {}
}
function ctArgs() {
  const out = { phone: "", password: "", tasks: "sign,earn,yunbao", feed: "-1" };
  try {
    const a = (typeof $argument !== "undefined") ? $argument : "";
    if (a && typeof a === "object") {
      for (const k of Object.keys(out)) if (a[k] != null && String(a[k]) !== "") out[k] = String(a[k]);
    } else if (typeof a === "string" && a) {
      for (const part of a.split("&")) {
        const i = part.indexOf("=");
        if (i < 0) continue;
        const k = part.slice(0, i).trim();
        let v = part.slice(i + 1).trim();
        try { v = decodeURIComponent(v); } catch (e) {}
        if (k in out && v !== "") out[k] = v;
      }
    }
  } catch (e) {}
  return out;
}
function mask(p) { return (p && p.length === 11) ? p.slice(0, 3) + "****" + p.slice(-4) : "***"; }
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
function tsNow() {
  const d = new Date();
  const p = n => String(n).padStart(2, "0");
  return "" + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
}
function utf8Bytes(str) {
  const s = unescape(encodeURIComponent(str));
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xff;
  return b;
}
function utf8Str(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  try { return decodeURIComponent(escape(s)); } catch (e) { return s; }
}
function bytesToHex(b) {
  let h = "";
  for (let i = 0; i < b.length; i++) h += b[i].toString(16).padStart(2, "0");
  return h;
}
function hexToBytes(h) {
  const b = new Uint8Array(h.length / 2);
  for (let i = 0; i < b.length; i++) b[i] = parseInt(h.substr(i * 2, 2), 16);
  return b;
}
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function bytesToB64(b) {
  let out = "";
  for (let i = 0; i < b.length; i += 3) {
    const x = b[i], y = i + 1 < b.length ? b[i + 1] : 0, z = i + 2 < b.length ? b[i + 2] : 0;
    out += B64[x >> 2] + B64[((x & 3) << 4) | (y >> 4)];
    out += i + 1 < b.length ? B64[((y & 15) << 2) | (z >> 6)] : "=";
    out += i + 2 < b.length ? B64[z & 63] : "=";
  }
  return out;
}
function pkcs7Pad(b, bs) {
  const n = bs - (b.length % bs);
  const out = new Uint8Array(b.length + n);
  out.set(b); out.fill(n, b.length);
  return out;
}
function pkcs7Unpad(b) {
  const n = b[b.length - 1];
  if (n < 1 || n > b.length) throw new Error("bad padding");
  return b.slice(0, b.length - n);
}
function shiftEnc(s) {
  let out = "";
  for (let i = 0; i < s.length; i++) out += String.fromCharCode((s.charCodeAt(i) + 2) & 0xffff);
  return out;
}
function shiftDec(s) {
  let out = "";
  for (let i = 0; i < s.length; i++) out += String.fromCharCode((s.charCodeAt(i) - 2) & 0xffff);
  return out;
}

// ---------- MD5 ----------
function md5Hex(str) {
  const S = [7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
  const K = [];
  for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296);
  const msg = Array.from(utf8Bytes(str));
  const bitLen = msg.length * 8;
  msg.push(0x80);
  while (msg.length % 64 !== 56) msg.push(0);
  for (let i = 0; i < 8; i++) msg.push(Math.floor(bitLen / Math.pow(2, 8 * i)) & 0xff);
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  const rot = (x, c) => ((x << c) | (x >>> (32 - c))) >>> 0;
  for (let off = 0; off < msg.length; off += 64) {
    const M = [];
    for (let i = 0; i < 16; i++) M[i] = (msg[off + i * 4] | (msg[off + i * 4 + 1] << 8) | (msg[off + i * 4 + 2] << 16) | (msg[off + i * 4 + 3] << 24)) >>> 0;
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F, g;
      if (i < 16) { F = (B & C) | (~B & D); g = i; }
      else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
      else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * i) % 16; }
      F = (F + A + K[i] + M[g]) >>> 0;
      A = D; D = C; C = B;
      B = (B + rot(F, S[i])) >>> 0;
    }
    a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
  }
  let hex = "";
  for (const w of [a0, b0, c0, d0]) for (let i = 0; i < 4; i++) hex += ((w >>> (8 * i)) & 0xff).toString(16).padStart(2, "0");
  return hex;
}
function deviceId(phone) { return md5Hex("CT_IOS_11_" + phone); }

// ---------- AES-128 ECB ----------
const AES_SBOX = new Uint8Array(256), AES_INV = new Uint8Array(256);
(function initAes() {
  const rotl = (v, n) => ((v << n) | (v >>> (8 - n))) & 0xff;
  let p = 1, q = 1;
  do {
    p = (p ^ ((p << 1) & 0xff) ^ (p & 0x80 ? 0x1b : 0)) & 0xff;
    q ^= (q << 1) & 0xff;
    q ^= (q << 2) & 0xff;
    q ^= (q << 4) & 0xff;
    q &= 0xff;
    if (q & 0x80) q ^= 0x09;
    q &= 0xff;
    AES_SBOX[p] = (q ^ rotl(q, 1) ^ rotl(q, 2) ^ rotl(q, 3) ^ rotl(q, 4) ^ 0x63) & 0xff;
  } while (p !== 1);
  AES_SBOX[0] = 0x63;
  for (let i = 0; i < 256; i++) AES_INV[AES_SBOX[i]] = i;
})();
function aesKeyExpand(key) {
  const w = new Uint8Array(176);
  w.set(key);
  const rcon = [1,2,4,8,16,32,64,128,27,54];
  for (let i = 16; i < 176; i += 4) {
    let t = [w[i - 4], w[i - 3], w[i - 2], w[i - 1]];
    if (i % 16 === 0) t = [AES_SBOX[t[1]] ^ rcon[i / 16 - 1], AES_SBOX[t[2]], AES_SBOX[t[3]], AES_SBOX[t[0]]];
    for (let j = 0; j < 4; j++) w[i + j] = w[i - 16 + j] ^ t[j];
  }
  return w;
}
function xtime(a) { return ((a << 1) ^ (a & 0x80 ? 0x1b : 0)) & 0xff; }
function gmul(a, b) {
  let r = 0;
  while (b) { if (b & 1) r ^= a; a = xtime(a); b >>= 1; }
  return r;
}
function aesBlock(block, w, decrypt) {
  const s = new Uint8Array(block);
  const addRK = round => { for (let i = 0; i < 16; i++) s[i] ^= w[round * 16 + i]; };
  const sub = box => { for (let i = 0; i < 16; i++) s[i] = box[s[i]]; };
  const shiftRows = inv => {
    const t = new Uint8Array(s);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
      const src = inv ? (c - r + 4) % 4 : (c + r) % 4;
      s[c * 4 + r] = t[src * 4 + r];
    }
  };
  const mixCols = inv => {
    for (let c = 0; c < 4; c++) {
      const a = [s[c*4], s[c*4+1], s[c*4+2], s[c*4+3]];
      if (!inv) {
        s[c*4]   = gmul(a[0],2) ^ gmul(a[1],3) ^ a[2] ^ a[3];
        s[c*4+1] = a[0] ^ gmul(a[1],2) ^ gmul(a[2],3) ^ a[3];
        s[c*4+2] = a[0] ^ a[1] ^ gmul(a[2],2) ^ gmul(a[3],3);
        s[c*4+3] = gmul(a[0],3) ^ a[1] ^ a[2] ^ gmul(a[3],2);
      } else {
        s[c*4]   = gmul(a[0],14) ^ gmul(a[1],11) ^ gmul(a[2],13) ^ gmul(a[3],9);
        s[c*4+1] = gmul(a[0],9) ^ gmul(a[1],14) ^ gmul(a[2],11) ^ gmul(a[3],13);
        s[c*4+2] = gmul(a[0],13) ^ gmul(a[1],9) ^ gmul(a[2],14) ^ gmul(a[3],11);
        s[c*4+3] = gmul(a[0],11) ^ gmul(a[1],13) ^ gmul(a[2],9) ^ gmul(a[3],14);
      }
    }
  };
  if (!decrypt) {
    addRK(0);
    for (let round = 1; round < 10; round++) { sub(AES_SBOX); shiftRows(false); mixCols(false); addRK(round); }
    sub(AES_SBOX); shiftRows(false); addRK(10);
  } else {
    addRK(10);
    for (let round = 9; round >= 1; round--) { shiftRows(true); sub(AES_INV); addRK(round); mixCols(true); }
    shiftRows(true); sub(AES_INV); addRK(0);
  }
  return s;
}
function aesEcb(data, keyStr, decrypt) {
  const w = aesKeyExpand(utf8Bytes(keyStr));
  const out = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i += 16) out.set(aesBlock(data.slice(i, i + 16), w, decrypt), i);
  return out;
}
function aesHex(text) { return bytesToHex(aesEcb(pkcs7Pad(utf8Bytes(text), 16), SIGN_AES_KEY, false)); }
function aesDecHex(hex) { return utf8Str(pkcs7Unpad(aesEcb(hexToBytes(hex), SIGN_AES_KEY, true))); }

// ---------- DES / 3DES-CBC ----------
const DES_IP = [58,50,42,34,26,18,10,2,60,52,44,36,28,20,12,4,62,54,46,38,30,22,14,6,64,56,48,40,32,24,16,8,57,49,41,33,25,17,9,1,59,51,43,35,27,19,11,3,61,53,45,37,29,21,13,5,63,55,47,39,31,23,15,7];
const DES_FP = [40,8,48,16,56,24,64,32,39,7,47,15,55,23,63,31,38,6,46,14,54,22,62,30,37,5,45,13,53,21,61,29,36,4,44,12,52,20,60,28,35,3,43,11,51,19,59,27,34,2,42,10,50,18,58,26,33,1,41,9,49,17,57,25];
const DES_E = [32,1,2,3,4,5,4,5,6,7,8,9,8,9,10,11,12,13,12,13,14,15,16,17,16,17,18,19,20,21,20,21,22,23,24,25,24,25,26,27,28,29,28,29,30,31,32,1];
const DES_P = [16,7,20,21,29,12,28,17,1,15,23,26,5,18,31,10,2,8,24,14,32,27,3,9,19,13,30,6,22,11,4,25];
const DES_PC1 = [57,49,41,33,25,17,9,1,58,50,42,34,26,18,10,2,59,51,43,35,27,19,11,3,60,52,44,36,63,55,47,39,31,23,15,7,62,54,46,38,30,22,14,6,61,53,45,37,29,21,13,5,28,20,12,4];
const DES_PC2 = [14,17,11,24,1,5,3,28,15,6,21,10,23,19,12,4,26,8,16,7,27,20,13,2,41,52,31,37,47,55,30,40,51,45,33,48,44,49,39,56,34,53,46,42,50,36,29,32];
const DES_SHIFTS = [1,1,2,2,2,2,2,2,1,2,2,2,2,2,2,1];
const DES_S = [
 [14,4,13,1,2,15,11,8,3,10,6,12,5,9,0,7,0,15,7,4,14,2,13,1,10,6,12,11,9,5,3,8,4,1,14,8,13,6,2,11,15,12,9,7,3,10,5,0,15,12,8,2,4,9,1,7,5,11,3,14,10,0,6,13],
 [15,1,8,14,6,11,3,4,9,7,2,13,12,0,5,10,3,13,4,7,15,2,8,14,12,0,1,10,6,9,11,5,0,14,7,11,10,4,13,1,5,8,12,6,9,3,2,15,13,8,10,1,3,15,4,2,11,6,7,12,0,5,14,9],
 [10,0,9,14,6,3,15,5,1,13,12,7,11,4,2,8,13,7,0,9,3,4,6,10,2,8,5,14,12,11,15,1,13,6,4,9,8,15,3,0,11,1,2,12,5,10,14,7,1,10,13,0,6,9,8,7,4,15,14,3,11,5,2,12],
 [7,13,14,3,0,6,9,10,1,2,8,5,11,12,4,15,13,8,11,5,6,15,0,3,4,7,2,12,1,10,14,9,10,6,9,0,12,11,7,13,15,1,3,14,5,2,8,4,3,15,0,6,10,1,13,8,9,4,5,11,12,7,2,14],
 [2,12,4,1,7,10,11,6,8,5,3,15,13,0,14,9,14,11,2,12,4,7,13,1,5,0,15,10,3,9,8,6,4,2,1,11,10,13,7,8,15,9,12,5,6,3,0,14,11,8,12,7,1,14,2,13,6,15,0,9,10,4,5,3],
 [12,1,10,15,9,2,6,8,0,13,3,4,14,7,5,11,10,15,4,2,7,12,9,5,6,1,13,14,0,11,3,8,9,14,15,5,2,8,12,3,7,0,4,10,1,13,11,6,4,3,2,12,9,5,15,10,11,14,1,7,6,0,8,13],
 [4,11,2,14,15,0,8,13,3,12,9,7,5,10,6,1,13,0,11,7,4,9,1,10,14,3,5,12,2,15,8,6,1,4,11,13,12,3,7,14,10,15,6,8,0,5,9,2,6,11,13,8,1,4,10,7,9,5,0,15,14,2,3,12],
 [13,2,8,4,6,15,11,1,10,9,3,14,5,0,12,7,1,15,13,8,10,3,7,4,12,5,6,11,0,14,9,2,7,11,4,1,9,12,14,2,0,6,10,13,15,3,5,8,2,1,14,7,4,10,8,13,15,12,9,0,3,5,6,11]
];
function desPermute(bits, table) {
  const out = new Array(table.length);
  for (let i = 0; i < table.length; i++) out[i] = bits[table[i] - 1];
  return out;
}
function bytesToBits(b) {
  const bits = [];
  for (const byte of b) for (let i = 7; i >= 0; i--) bits.push((byte >>> i) & 1);
  return bits;
}
function bitsToBytes(bits) {
  const b = new Uint8Array(bits.length / 8);
  for (let i = 0; i < b.length; i++) {
    let v = 0;
    for (let j = 0; j < 8; j++) v = (v << 1) | bits[i * 8 + j];
    b[i] = v;
  }
  return b;
}
function desSubkeys(keyBytes) {
  const k = desPermute(bytesToBits(keyBytes), DES_PC1);
  let c = k.slice(0, 28), d = k.slice(28);
  const subs = [];
  for (let round = 0; round < 16; round++) {
    const s = DES_SHIFTS[round];
    c = c.slice(s).concat(c.slice(0, s));
    d = d.slice(s).concat(d.slice(0, s));
    subs.push(desPermute(c.concat(d), DES_PC2));
  }
  return subs;
}
function desBlock(block, keyBytes, decrypt) {
  const subs = desSubkeys(keyBytes);
  if (decrypt) subs.reverse();
  let bits = desPermute(bytesToBits(block), DES_IP);
  let l = bits.slice(0, 32), r = bits.slice(32);
  for (let round = 0; round < 16; round++) {
    const e = desPermute(r, DES_E);
    const x = e.map((bit, i) => bit ^ subs[round][i]);
    let sOut = [];
    for (let box = 0; box < 8; box++) {
      const chunk = x.slice(box * 6, box * 6 + 6);
      const row = (chunk[0] << 1) | chunk[5];
      const col = (chunk[1] << 3) | (chunk[2] << 2) | (chunk[3] << 1) | chunk[4];
      const v = DES_S[box][row * 16 + col];
      for (let i = 3; i >= 0; i--) sOut.push((v >>> i) & 1);
    }
    const f = desPermute(sOut, DES_P);
    const newR = l.map((bit, i) => bit ^ f[i]);
    l = r; r = newR;
  }
  return bitsToBytes(desPermute(r.concat(l), DES_FP));
}
function des3Cbc(data, decrypt) {
  const key = utf8Bytes(DES3_KEY);
  const k1 = key.slice(0, 8), k2 = key.slice(8, 16), k3 = key.slice(16, 24);
  const out = new Uint8Array(data.length);
  let prev = new Uint8Array(8);
  for (let i = 0; i < data.length; i += 8) {
    const block = data.slice(i, i + 8);
    if (!decrypt) {
      const x = block.map((v, j) => v ^ prev[j]);
      const enc = desBlock(desBlock(desBlock(x, k1, false), k2, true), k3, false);
      out.set(enc, i); prev = enc;
    } else {
      const dec = desBlock(desBlock(desBlock(block, k3, true), k2, false), k1, true);
      out.set(dec.map((v, j) => v ^ prev[j]), i);
      prev = block;
    }
  }
  return out;
}
function des3Enc(text) { return bytesToHex(des3Cbc(pkcs7Pad(utf8Bytes(text), 8), false)); }
function des3Dec(hex) { return utf8Str(pkcs7Unpad(des3Cbc(hexToBytes(hex), true))); }

// ---------- RSA PKCS#1 v1.5 (1024 位, e=65537) ----------
function rsaEncryptBlock(msgBytes, nHex) {
  const k = 128;
  const psLen = k - msgBytes.length - 3;
  const em = new Uint8Array(k);
  em[0] = 0; em[1] = 2;
  for (let i = 0; i < psLen; i++) {
    let v = 0;
    while (v === 0) v = Math.floor(Math.random() * 256);
    em[2 + i] = v;
  }
  em[2 + psLen] = 0;
  em.set(msgBytes, 3 + psLen);
  let m = 0n;
  for (const byte of em) m = (m << 8n) | BigInt(byte);
  const n = BigInt("0x" + nHex);
  let result = 1n, base = m % n, exp = 65537n;
  while (exp > 0n) {
    if (exp & 1n) result = (result * base) % n;
    base = (base * base) % n;
    exp >>= 1n;
  }
  const out = new Uint8Array(k);
  for (let i = k - 1; i >= 0; i--) { out[i] = Number(result & 0xffn); result >>= 8n; }
  return out;
}
function rsaB64Login(text) { return bytesToB64(rsaEncryptBlock(utf8Bytes(text), LOGIN_RSA_N)); }
function rsaParaHex(obj) {
  const raw = utf8Bytes(typeof obj === "string" ? obj : JSON.stringify(obj));
  let hex = "";
  for (let i = 0; i < raw.length; i += 32) hex += bytesToHex(rsaEncryptBlock(raw.slice(i, i + 32), DATA_RSA_N));
  return hex;
}

// ---------- HTTP (带 cookie jar / 重试 / 间隔) ----------
const cookieJar = {};
let lastReqAt = 0;
function uaFor(url) { return NATIVE_HOSTS.some(h => url.indexOf(h) >= 0) ? UA_NATIVE : UA_H5; }
function storeCookies(headers) {
  if (!headers) return;
  let sc = null;
  for (const k of Object.keys(headers)) if (k.toLowerCase() === "set-cookie") sc = headers[k];
  if (!sc) return;
  const list = Array.isArray(sc) ? sc : String(sc).split(/,\s*(?=[^;,=]+?=)/);
  for (const item of list) {
    const first = String(item).split(";")[0];
    const i = first.indexOf("=");
    if (i > 0) cookieJar[first.slice(0, i).trim()] = first.slice(i + 1).trim();
  }
}
function cookieHeader() {
  return Object.keys(cookieJar).map(k => k + "=" + cookieJar[k]).join("; ");
}
function httpOnce(method, url, opts) {
  return new Promise((resolve, reject) => {
    const headers = Object.assign({ "Accept": "application/json, text/plain, */*", "Accept-Language": "zh-CN,zh;q=0.9" }, opts.headers || {});
    if (!headers["User-Agent"] && !headers["user-agent"]) headers["User-Agent"] = uaFor(url);
    const ck = cookieHeader();
    if (ck && !headers["Cookie"]) headers["Cookie"] = ck;
    const req = { url: url, headers: headers, timeout: 30 };
    if (opts.body !== undefined) req.body = opts.body;
    const fn = method === "GET" ? $httpClient.get : $httpClient.post;
    fn(req, (error, response, data) => {
      if (error) { reject(new Error(String(error))); return; }
      storeCookies(response && response.headers);
      resolve({ status: response ? response.status : 0, headers: (response && response.headers) || {}, body: data || "" });
    });
  });
}
async function httpReq(method, url, opts) {
  opts = opts || {};
  let lastErr = null;
  for (let i = 0; i < 3; i++) {
    const gap = 1000 - (Date.now() - lastReqAt);
    if (gap > 0) await sleep(gap);
    lastReqAt = Date.now();
    try {
      const r = await httpOnce(method, url, opts);
      if ([429, 500, 502, 503, 504].indexOf(r.status) >= 0 && i < 2) { await sleep(2000 * (i + 1)); continue; }
      if (r.status >= 400) throw new Error("HTTP " + r.status);
      return r;
    } catch (e) {
      lastErr = e;
      if (i < 2) await sleep(2000 * (i + 1));
    }
  }
  throw lastErr || new Error("request failed");
}
function parseJson(text) {
  try { return JSON.parse(text); } catch (e) { return null; }
}
async function httpJson(method, url, opts) {
  const r = await httpReq(method, url, opts);
  return parseJson(r.body);
}
function qs(params) {
  return Object.keys(params).map(k => encodeURIComponent(k) + "=" + encodeURIComponent(params[k])).join("&");
}

// ---------- 登录 / 换票 ----------
async function getTicketByToken(token, userId, phone) {
  const xml = "<Request><HeaderInfos><Code>getSingle</Code><Timestamp>" + tsNow() + "</Timestamp>"
    + "<BroadAccount></BroadAccount><BroadToken></BroadToken>"
    + "<ClientType>#9.6.1#channel50#iPhone 14 Pro Max#</ClientType>"
    + "<ShopId>20002</ShopId><Source>110003</Source><SourcePassword>Sid98s</SourcePassword>"
    + "<Token>" + token + "</Token><UserLoginName>" + phone + "</UserLoginName></HeaderInfos>"
    + "<Content><Attach>test</Attach><FieldData><TargetId>" + des3Enc(String(userId)) + "</TargetId>"
    + "<Url>4a6862274835b451</Url></FieldData></Content></Request>";
  const r = await httpReq("POST", LOGIN_HOST + "/map/clientXML", {
    body: xml,
    headers: { "Content-Type": "application/xml; charset=UTF-8", "user-agent": UA_NATIVE }
  });
  const t = r.body || "";
  const m = t.match(/<Ticket>([^<]+)<\/Ticket>/);
  if (!m) throw new Error("换票失败: " + t.slice(0, 150));
  return des3Dec(m[1]);
}
async function login(phone, pwd, cache) {
  if (cache.token && cache.userId && cache.phone === phone) {
    try {
      const uid = await getTicketByToken(cache.token, cache.userId, phone);
      return { token: cache.token, userId: cache.userId, uid: uid, cached: true };
    } catch (e) {
      if (/HTTP|timeout|timed out/i.test(String(e && e.message))) throw e;
    }
  }
  if (!pwd) throw new Error("缺少服务密码 (模块参数 password), 且无可用缓存 token");
  const dev = deviceId(phone);
  const ts = tsNow();
  const plain = "iPhone 14 15.4.0" + dev.slice(0, 12) + phone + ts + pwd + "0$$$0.";
  const body = {
    content: { fieldData: {
      accountType: "", authentication: shiftEnc(pwd),
      deviceUid: "3" + phone, isChinatelecom: "0",
      loginAuthCipherAsymmertric: rsaB64Login(plain),
      loginType: "4", phoneNum: shiftEnc(phone),
      systemVersion: "15.4.0", androidId: shiftEnc(dev)
    }, attach: "iPhone" },
    headerInfos: {
      code: "userLoginNormal", clientType: "#12.2.0#channel50#iPhone 14 Pro#",
      timestamp: ts, shopId: "20002", source: "110003",
      sourcePassword: "Sid98s", userLoginName: shiftEnc(phone)
    }
  };
  const j = await httpJson("POST", LOGIN_HOST + "/login/client/userLoginNormal", {
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json; charset=UTF-8", "Accept": "application/json", "user-agent": UA_NATIVE }
  }) || {};
  const resp = j.responseData || {};
  const code = String(resp.resultCode || "");
  const data = ((resp.data || {}).loginSuccessResult) || {};
  if (code !== "0000" || !data.token) {
    if (code === "3006") throw new Error("登录失败[3006] 设备未信任: 请先在电脑运行上游 get_deviceid.py 完成一次性授权");
    throw new Error("登录失败[" + code + "]: " + (resp.resultDesc || "无描述"));
  }
  const out = { token: data.token, userId: data.userId };
  out.uid = await getTicketByToken(out.token, out.userId, phone);
  ctSave({ phone: phone, token: out.token, userId: out.userId, deviceId: dev, t: Math.floor(Date.now() / 1000) });
  return out;
}

// ---------- 签到域 ----------
class Sign {
  constructor(ticket) {
    this.ticket = ticket;
    this.sign = null;
    this.accId = null;
    this.phone = null;
    this.token = "";
    this.userId = "";
  }
  async open() {
    await httpReq("GET", SIGN_HOST + SIGN_PAGE + "?" + qs({ ticket: this.ticket, version: "13.5.0", cmpid: "signin-khd-myjh-jt" }),
      { headers: { "Referer": SIGN_HOST + "/" } });
    let j = await httpJson("GET", SIGN_HOST + "/jt-sign/ssoHomLogin?" + qs({ ticket: this.ticket })) || {};
    if (String(j.resoultCode) !== "0") {
      j = await httpJson("GET", SIGN_HOST + "/jt-sign/ssoHomLogin") || {};
    }
    if (String(j.resoultCode) !== "0") throw new Error("取 sign 失败: " + JSON.stringify(j).slice(0, 150));
    this.sign = j.sign;
    this.accId = j.accId;
    if (j.userNum) {
      try { this.phone = aesDecHex(j.userNum); } catch (e) {}
    }
    return j;
  }
  _h() {
    const h = { "Content-Type": "application/json;charset=utf-8", "Referer": SIGN_HOST + SIGN_PAGE };
    if (this.sign) h["sign"] = this.sign;
    return h;
  }
  async api(path, body) {
    if (body === undefined) return httpJson("GET", SIGN_HOST + path, { headers: this._h() });
    return httpJson("POST", SIGN_HOST + path, { body: JSON.stringify(body), headers: this._h() });
  }
  para(path, obj) { return this.api(path, { para: rsaParaHex(obj) }); }
  _p() { return this.phone || this.accId; }
  status() { return this.para("/jt-sign/api/home/userStatusInfo", { phone: this._p() }); }
  async coin() {
    const j = await this.para("/jt-sign/api/home/userCoinInfo", { phone: this._p() }) || {};
    if (j.resoultCode != null && String(j.resoultCode) !== "0") return null;
    const v = parseInt(j.totalCoin, 10);
    return isNaN(v) ? null : v;
  }
  doSign() {
    return this.api("/jt-sign/webSign/sign", { encode: aesHex(JSON.stringify(
      { phone: this._p(), sysType: "20002", date: Date.now() })) });
  }
  async tasks() {
    const j = await this.para("/jt-sign/webSign/homepage",
      { phone: this._p(), shopId: "20001", type: "hg_qd_zrwzjd" }) || {};
    if (!j || (j.resoultCode != null && String(j.resoultCode) !== "0")) throw new Error("任务列表查询失败");
    const items = (((j.data || {}).biz || {}).adItems) || [];
    const out = [];
    for (const it of items) {
      if (!it.taskId) continue;
      out.push({ title: it.title || "", taskId: it.taskId, rewardId: it.rewardId || "",
                 state: String(it.taskState), kind: String(it.contentOne) });
    }
    return out;
  }
  complete(taskId) { return this.para("/jt-sign/webSign/polymerize", { phone: this._p(), jobId: taskId }); }
  receive(rewardId) { return this.para("/jt-sign/paradise/receiveReward", { phone: this._p(), rewardId: rewardId || "" }); }
  openMsg() { return this.para("/jt-sign/paradise/openMsg", { phone: this._p() }); }
  share() {
    const body = { headerInfos: {
      code: "sharingGetGold", timestamp: tsNow(), broadAccount: "", broadToken: "",
      clientType: "#9.6.1#channel50#iPhone 14 Pro Max#", shopId: "20002",
      source: "110003", sourcePassword: "Sid98s",
      token: this.token, userLoginName: this._p() },
      content: { attach: "test", fieldData: {
        shareSource: "3", userId: this.userId, account: shiftEnc(this._p()) } } };
    return httpJson("POST", "https://appfuwu.189.cn:9021/query/sharingGetGold", {
      body: JSON.stringify(body),
      headers: { "Content-Type": "application/json; charset=UTF-8", "user-agent": UA_NATIVE }
    });
  }
  ybInfo() { return this.para("/jt-sign/paradise/getParadiseInfo", { phone: this._p() }); }
  ybFood() { return this.para("/jt-sign/paradise/food", { phone: this._p() }); }
  ybRights() {
    return this.para("/jt-sign/paradise/queryLevelRightInfo",
      { type: "hg_qd_djqydh", accId: this.accId, shopId: "20001" });
  }
  async ybClaimLevel() {
    const info = await this.ybInfo() || {};
    const lm = ((info.userInfo || {}).levelInfoMap) || {};
    const level = parseInt(lm.level, 10);
    if (isNaN(level)) throw new Error("云宝等级查询失败");
    const rights = await this.ybRights() || {};
    if (!rights || (rights.resoultCode != null && String(rights.resoultCode) !== "0")) throw new Error("云宝权益查询失败");
    let cur = parseInt(rights.currentLevel, 10);
    if (isNaN(cur)) cur = level;
    const ok = [], skip = [], bad = [], past = [];
    for (let lv = 1; lv < cur; lv++) {
      for (const it of (rights["V" + lv] || [])) {
        if (String(it.showType) !== "9002") continue;
        if (["true", "1"].indexOf(String(it.isReceive).toLowerCase()) < 0) past.push("V" + lv + " " + (it.title || ""));
      }
    }
    for (const it of (rights["V" + cur] || [])) {
      if (String(it.showType) !== "9002") continue;
      const title = String(it.title || "");
      if (["true", "1"].indexOf(String(it.isReceive).toLowerCase()) >= 0) { skip.push("V" + cur + " " + title); continue; }
      const body = { id: it.activityId, accId: this.accId, showType: it.showType, showEffect: it.showEffect, czValue: "0" };
      let r;
      try { r = await this.para("/jt-sign/paradise/receiverRights", body) || {}; }
      catch (e) { bad.push("V" + cur + " " + title + "（" + String(e.message || e).slice(0, 40) + "）"); continue; }
      if (String(r.resoultCode) === "0") ok.push("V" + cur + " " + title);
      else {
        const msg = String(r.resoultMsg || r.resoultCode || "");
        if (/未达到|已领取|已兑换/.test(msg)) skip.push("V" + cur + " " + title + "（" + msg + "）");
        else bad.push("V" + cur + " " + title + "（" + msg + "）");
      }
      await sleep(1000);
    }
    return { ok: ok, skip: skip, bad: bad, past: past };
  }
}

// ---------- 任务 ----------
async function taskSign(sc, lines) {
  const st = await sc.status() || {};
  const d = st.data || {};
  if (String(st.resoultCode) !== "0") {
    lines.push("[签到] 状态查询失败: " + String(st.resoultMsg || JSON.stringify(st)).slice(0, 100));
    return false;
  }
  if (parseInt(d.isSign || 0, 10) === 1) {
    lines.push("[签到] 今日已签到（连续 " + d.signDay + " 天）");
    return true;
  }
  const r = await sc.doSign() || {};
  const rd = r.data || {};
  if (String(r.resoultCode) === "0" && parseInt(rd.code || 0, 10) === 1) {
    lines.push("[签到] 成功 +" + rd.coin + " 金豆，累计 " + rd.totalDay + " 天");
    return true;
  }
  lines.push("[签到] 失败: " + String(r.resoultMsg || JSON.stringify(r)).slice(0, 100));
  return false;
}

const EARN_SKIP_TITLE = [
  ["观看短视频", "需真实播放，接口不结算"],
  ["AI数字人", "需真实访问，接口不结算"],
  ["充话费", "需真实支付，接口不结算"],
  ["查看我的金豆", "需原生页面浏览，接口不结算"]
];
async function taskEarn(sc, lines) {
  let before = null;
  try { before = await sc.coin(); } catch (e) {}
  let last = before;
  let paid = 0, skipped = 0, failed = 0, done = 0;
  const seen = new Set(), errors = new Set();
  let listFailed = false;
  for (let rnd = 1; rnd <= 3; rnd++) {
    let tasks;
    try { tasks = await sc.tasks(); }
    catch (e) {
      lines.push("[赚金豆] 拉取任务失败: " + (e.message || e));
      failed++; listFailed = true;
      break;
    }
    for (const t of tasks) if (t.state !== "0" && t.state !== "1") errors.delete(t.taskId);
    const todo = tasks.filter(t => (t.state === "0" || t.state === "1") && !seen.has(t.taskId));
    if (!todo.length) {
      if (rnd === 1) lines.push("[赚金豆] 没有可做的任务（共 " + tasks.length + " 个）");
      break;
    }
    for (const t of todo) {
      const title = t.title.slice(0, 18);
      const why = EARN_SKIP_TITLE.find(x => t.title.indexOf(x[0]) >= 0);
      if (why) { seen.add(t.taskId); skipped++; continue; }
      if (["10", "13", "11", "12"].indexOf(t.kind) >= 0) { seen.add(t.taskId); skipped++; continue; }
      try {
        if (t.kind === "3") await sc.receive(t.rewardId);
        else if (t.kind === "5") await sc.openMsg();
        else if (t.kind === "6") await sc.share();
        else await sc.complete(t.taskId);
      } catch (e) {
        failed++; errors.add(t.taskId);
        lines.push("[赚金豆] " + title + " ✗ " + String(e.message || e).slice(0, 60));
        continue;
      }
      await sleep(1200);
      let now = null;
      try { now = await sc.coin(); } catch (e) {}
      const gain = (now != null && last != null) ? now - last : null;
      last = now;
      done++;
      if (gain != null && gain > 0) {
        seen.add(t.taskId); errors.delete(t.taskId); paid++;
        lines.push("[赚金豆] " + title + " ✓ +" + gain + "（" + now + "）");
      }
    }
  }
  const delta = (last != null && before != null) ? String(last - before) : "未知";
  lines.push("[赚金豆] 结束：" + paid + " 个到账，净变化 " + delta + " 金豆（" + before + " → " + last + "）"
    + (done - paid ? "，" + (done - paid) + " 个未结算" : "")
    + (skipped ? "，" + skipped + " 个跳过" : "")
    + (failed ? "，" + failed + " 个出错" : ""));
  return errors.size === 0 && !listFailed;
}

async function taskYunbao(sc, feedLimit, lines) {
  const claimed = new Set(), reportedPast = new Set();
  async function levelInfo() {
    const info = await sc.ybInfo() || {};
    const lm = ((info.userInfo || {}).levelInfoMap) || {};
    if (lm.level == null) throw new Error("云宝等级查询失败");
    return lm;
  }
  async function claim() {
    const r = await sc.ybClaimLevel();
    r.ok.forEach(x => claimed.add(x));
    r.skip.forEach(x => claimed.add(x));
    const past = r.past.filter(x => !claimed.has(x) && !reportedPast.has(x));
    if (r.ok.length) lines.push("[云宝] 领取等级金豆：" + r.ok.join("、"));
    if (past.length) { lines.push("[云宝] 过级未领：" + past.join("、")); past.forEach(x => reportedPast.add(x)); }
    if (r.bad.length) lines.push("[云宝] 领取失败：" + r.bad.join("、") + "；停止喂养，避免升级后丢失权益");
    return r.bad.length === 0;
  }
  let lm = await levelInfo();
  lines.push("[云宝] 等级 V" + lm.level + "，成长值 " + lm.growthValue + "/" + lm.fullGrowthCoinValue);
  if (!(await claim())) return false;
  const cap = feedLimit >= 0 ? feedLimit : 1000;
  let fed = 0, cappedOut = true;
  for (let i = 0; i < cap; i++) {
    const r = await sc.ybFood() || {};
    if (String(r.resoultCode) !== "0") {
      lines.push("[云宝] 停止喂养：" + (r.resoultMsg || r.resoultCode || "响应无效"));
      cappedOut = false;
      break;
    }
    fed++;
    await sleep(1500);
    lm = await levelInfo();
    if (!(await claim())) return false;
  }
  if (cappedOut && feedLimit < 0) {
    lines.push("[云宝] 达到保护上限，请检查服务端响应");
    return false;
  }
  lines.push("[云宝] 喂养 " + fed + " 次，当前等级 V" + lm.level);
  return true;
}

// ---------- 抓取模式: 电信 App 登录响应播种 token 缓存 ----------
function captureMode() {
  try {
    const body = (typeof $response !== "undefined" && $response && $response.body) || "";
    const j = parseJson(body) || {};
    const data = (((j.responseData || {}).data || {}).loginSuccessResult) || {};
    if (!data.token || !data.userId) { ctDone(); return; }
    let phone = "";
    try {
      const reqBody = (typeof $request !== "undefined" && $request && $request.body) || "";
      const rj = parseJson(reqBody) || {};
      const enc = (((rj.content || {}).fieldData || {}).phoneNum) || "";
      if (enc) phone = shiftDec(enc);
    } catch (e) {}
    const old = ctLoad();
    if (old.token === data.token && old.userId === data.userId) { ctDone(); return; }
    ctSave({ phone: phone || old.phone || "", token: data.token, userId: data.userId, t: Math.floor(Date.now() / 1000) });
    ctNotify("CK 已获取", (phone ? mask(phone) + "，" : "") + "每天 08:14 自动签到");
  } catch (e) {}
  ctDone();
}

// ---------- 主流程 ----------
async function main() {
  const args = ctArgs();
  const cache = ctLoad();
  const phone = args.phone || cache.phone || "";
  const lines = [];
  if (!phone) {
    ctNotify("未配置", "请在模块参数填写 phone(手机号) 与 password(服务密码)，首次需先完成设备授权");
    ctDone();
    return;
  }
  let u;
  try {
    u = await login(phone, args.password, cache);
    lines.push("登录成功" + (u.cached ? "（缓存）" : ""));
  } catch (e) {
    ctNotify(mask(phone), "登录失败: " + String(e.message || e).slice(0, 150));
    ctDone();
    return;
  }
  const sc = new Sign(u.uid);
  sc.token = u.token || "";
  sc.userId = u.userId || "";
  try {
    await sc.open();
    lines.push("签到域就绪（" + mask(sc.phone || phone) + "）");
  } catch (e) {
    ctNotify(mask(phone), lines.join("\n") + "\n签到域失败: " + String(e.message || e).slice(0, 120));
    ctDone();
    return;
  }
  const tasks = args.tasks.split(",").map(t => t.trim()).filter(Boolean);
  const feed = parseInt(args.feed, 10);
  const jobs = {
    sign: () => taskSign(sc, lines),
    earn: () => taskEarn(sc, lines),
    yunbao: () => taskYunbao(sc, isNaN(feed) ? -1 : feed, lines)
  };
  for (const name of ["sign", "earn", "yunbao"]) {
    if (tasks.indexOf(name) < 0) continue;
    try { await jobs[name](); }
    catch (e) { lines.push("[" + name + "] 任务异常: " + String(e.message || e).slice(0, 80) + "；继续后续任务"); }
  }
  try {
    const coin = await sc.coin();
    if (coin != null) lines.push("当前金豆 " + coin);
  } catch (e) {}
  ctNotify(mask(phone), lines.join("\n"));
  ctDone();
}

if (typeof $response !== "undefined" && $response) {
  captureMode();
} else {
  main().catch(e => {
    ctNotify("异常", String(e && e.message || e).slice(0, 150));
    ctDone();
  });
}
