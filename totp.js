// RFC 4648 base32 decode + RFC 6238 TOTP, using only Web Crypto (no dependencies).

function base32Decode(input) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const clean = input.replace(/\s+/g, "").replace(/=+$/, "").toUpperCase();
  let bits = "";
  for (const char of clean) {
    const val = alphabet.indexOf(char);
    if (val === -1) continue; // ignore stray characters
    bits += val.toString(2).padStart(5, "0");
  }
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.substring(i, i + 8), 2));
  }
  return new Uint8Array(bytes);
}

async function generateTOTP(secretBase32, { period = 30, digits = 6, algo = "SHA-1" } = {}) {
  const keyBytes = base32Decode(secretBase32);
  const counter = Math.floor(Date.now() / 1000 / period);

  const counterBuffer = new ArrayBuffer(8);
  const counterView = new DataView(counterBuffer);
  counterView.setUint32(0, Math.floor(counter / 2 ** 32));
  counterView.setUint32(4, counter >>> 0);

  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: algo },
    false,
    ["sign"]
  );
  const hmac = new Uint8Array(await crypto.subtle.sign("HMAC", cryptoKey, counterBuffer));

  const offset = hmac[hmac.length - 1] & 0x0f;
  const binCode =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const otp = (binCode % 10 ** digits).toString().padStart(digits, "0");
  const secondsRemaining = period - (Math.floor(Date.now() / 1000) % period);
  return { code: otp, secondsRemaining };
}

// Maps otpauth:// "algorithm" param spelling (SHA1, SHA256, ...) to the
// spelling Web Crypto expects (SHA-1, SHA-256, ...).
function normalizeAlgorithm(name) {
  const map = {
    SHA1: "SHA-1",
    "SHA-1": "SHA-1",
    SHA256: "SHA-256",
    "SHA-256": "SHA-256",
    SHA512: "SHA-512",
    "SHA-512": "SHA-512",
  };
  return map[(name || "SHA1").toUpperCase()] || "SHA-1";
}

// Parses a standard otpauth://totp/... URI (what most QR codes encode) into
// its component fields. Returns null if the input isn't a valid otpauth URI.
function parseOtpauthUri(input) {
  let url;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "otpauth:" || url.host !== "totp") return null;

  const secret = url.searchParams.get("secret");
  if (!secret) return null;

  const rawLabel = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
  const issuer = url.searchParams.get("issuer") || rawLabel.split(":")[0] || "";
  const account = rawLabel.includes(":") ? rawLabel.split(":").slice(1).join(":") : rawLabel;

  return {
    secret,
    issuer,
    account,
    label: issuer ? `${issuer} (${account})` : account,
    digits: parseInt(url.searchParams.get("digits") || "6", 10),
    period: parseInt(url.searchParams.get("period") || "30", 10),
    algorithm: normalizeAlgorithm(url.searchParams.get("algorithm")),
  };
}
