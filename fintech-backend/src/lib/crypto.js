const crypto = require("crypto");
const { env } = require("../config/env");

const key = Buffer.from(env.NOTIF_ENCRYPTION_KEY, "hex");

const sha256 = (v) => crypto.createHash("sha256").update(v).digest("hex");
const randomToken = (bytes = 32) =>
  crypto.randomBytes(bytes).toString("base64url");

function encrypt(plain) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString("base64")).join(".");
}

function decrypt(payload) {
  const [iv, tag, data] = payload
    .split(".")
    .map((p) => Buffer.from(p, "base64"));
  const d = crypto.createDecipheriv("aes-256-gcm", key, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]).toString("utf8");
}

module.exports = { sha256, randomToken, encrypt, decrypt };
