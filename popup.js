const accountsDiv = document.getElementById("accounts");
const form = document.getElementById("add-form");
const secretInput = document.getElementById("secret");
const labelInput = document.getElementById("label");
const domainInput = document.getElementById("domain");
const qrBtn = document.getElementById("qr-btn");
const qrFile = document.getElementById("qr-file");
const qrStatus = document.getElementById("qr-status");
const submitBtn = document.getElementById("submit-btn");
const cancelEditBtn = document.getElementById("cancel-edit-btn");

const RING_RADIUS = 10;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

let accounts = [];
let rows = new Map(); // account.id -> { codeEl, progressEl }
let editingId = null;

async function getAccounts() {
  const res = await ext.storage.local.get(["accounts"]);
  return res.accounts || [];
}

async function saveAccounts(list) {
  await ext.storage.local.set({ accounts: list });
}

function buildRing() {
  const wrapper = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  wrapper.setAttribute("viewBox", "0 0 26 26");
  wrapper.setAttribute("class", "ring");

  const track = document.createElementNS("http://www.w3.org/2000/svg", "circle");
  track.setAttribute("cx", "13");
  track.setAttribute("cy", "13");
  track.setAttribute("r", String(RING_RADIUS));
  track.setAttribute("class", "track");

  const progress = document.createElementNS("http://www.w3.org/2000/svg", "circle");
  progress.setAttribute("cx", "13");
  progress.setAttribute("cy", "13");
  progress.setAttribute("r", String(RING_RADIUS));
  progress.setAttribute("class", "progress");
  progress.setAttribute("stroke-dasharray", String(RING_CIRCUMFERENCE));

  wrapper.append(track, progress);
  return { wrapper, progress };
}

async function renderList() {
  accounts = await getAccounts();
  accountsDiv.innerHTML = "";
  rows = new Map();

  if (accounts.length === 0) {
    accountsDiv.innerHTML = '<div class="empty">No accounts yet — add one below.</div>';
    return;
  }

  for (const account of accounts) {
    const row = document.createElement("div");
    row.className = "account";

    const top = document.createElement("div");
    top.className = "account-top";

    const label = document.createElement("span");
    label.className = "label";
    label.textContent = account.label;

    const actions = document.createElement("div");
    actions.className = "actions";

    const edit = document.createElement("span");
    edit.className = "icon-btn edit";
    edit.textContent = "✎";
    edit.title = "Edit";
    edit.addEventListener("click", () => enterEditMode(account));

    const del = document.createElement("span");
    del.className = "icon-btn del";
    del.textContent = "✕";
    del.title = "Remove";
    del.addEventListener("click", async () => {
      const confirmed = confirm(`Remove "${account.label}"? This can't be undone.`);
      if (!confirmed) return;
      if (editingId === account.id) exitEditMode();
      await saveAccounts(accounts.filter((a) => a.id !== account.id));
      renderList();
    });

    actions.append(edit, del);
    top.append(label, actions);

    const codeRow = document.createElement("div");
    codeRow.className = "code-row";

    const code = document.createElement("span");
    code.className = "code";
    code.title = "Click to copy";
    code.textContent = "······";
    code.addEventListener("click", async () => {
      await navigator.clipboard.writeText(code.dataset.raw || "");
      code.classList.add("copied");
      const prev = code.textContent;
      code.textContent = "Copied!";
      setTimeout(() => {
        code.classList.remove("copied");
        code.textContent = prev;
      }, 700);
    });

    const { wrapper: ring, progress } = buildRing();

    codeRow.append(code, ring);
    row.append(top, codeRow);
    accountsDiv.appendChild(row);

    rows.set(account.id, { codeEl: code, progressEl: progress });
  }
}

async function tick() {
  for (const account of accounts) {
    const refs = rows.get(account.id);
    if (!refs) continue;

    const period = account.period || 30;
    const digits = account.digits || 6;
    const algo = account.algorithm || "SHA-1";

    const { code, secondsRemaining } = await generateTOTP(account.secret, { period, digits, algo });
    refs.codeEl.dataset.raw = code;
    const mid = Math.ceil(code.length / 2);
    refs.codeEl.textContent = `${code.slice(0, mid)} ${code.slice(mid)}`;

    const fraction = secondsRemaining / period;
    const offset = RING_CIRCUMFERENCE * (1 - fraction);
    refs.progressEl.setAttribute("stroke-dashoffset", String(offset));
  }
}

// Detects a pasted otpauth:// URI and auto-fills label/digits/period/algorithm
// so setups from services that only offer a QR code (no plain-text secret
// shown) still work once the QR's encoded URI is available as text.
secretInput.addEventListener("input", () => {
  const parsed = parseOtpauthUri(secretInput.value);
  if (parsed && !labelInput.value.trim()) {
    labelInput.value = parsed.label;
  }
});

function setQrStatus(message, kind) {
  qrStatus.textContent = message;
  qrStatus.className = "qr-status" + (kind ? ` ${kind}` : "");
}

// Prefers the browser's native BarcodeDetector (fast, Chromium-only, and
// not actually functional in every Chromium browser — e.g. Brave omits the
// on-device model it depends on). Falls back to the bundled jsQR decoder
// (vendor-jsQR.js) so scanning works consistently in Brave and Firefox too.
async function detectQrCode(blob) {
  const bitmap = await createImageBitmap(blob);

  if ("BarcodeDetector" in window) {
    try {
      const detector = new BarcodeDetector({ formats: ["qr_code"] });
      const results = await detector.detect(bitmap);
      if (results.length) return results[0].rawValue;
    } catch {
      // Falls through to the jsQR path below.
    }
  }

  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(bitmap, 0, 0);
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);

  const result = jsQR(imageData.data, imageData.width, imageData.height);
  return result ? result.data : null;
}

async function decodeQrImage(blob) {
  try {
    const raw = await detectQrCode(blob);
    if (!raw) {
      setQrStatus("No QR code found in that image.", "err");
      return;
    }

    const parsed = parseOtpauthUri(raw);
    if (!parsed) {
      setQrStatus("QR code found, but it isn't a TOTP (otpauth://) code.", "err");
      return;
    }

    secretInput.value = raw;
    secretInput.dispatchEvent(new Event("input"));
    setQrStatus(`Decoded: ${parsed.label} — review and click Add account.`, "ok");
  } catch (err) {
    setQrStatus("Couldn't read that image.", "err");
  }
}

qrBtn.addEventListener("click", () => qrFile.click());

qrFile.addEventListener("change", () => {
  const file = qrFile.files[0];
  if (file) decodeQrImage(file);
  qrFile.value = "";
});

// Lets you screenshot a QR code and paste it straight into the popup.
form.addEventListener("paste", (e) => {
  const items = [...(e.clipboardData?.items || [])];
  const imageItem = items.find((item) => item.type.startsWith("image/"));
  if (!imageItem) return;
  e.preventDefault();
  const blob = imageItem.getAsFile();
  if (blob) decodeQrImage(blob);
});

function enterEditMode(account) {
  editingId = account.id;
  labelInput.value = account.label;
  domainInput.value = account.domainMatch;
  secretInput.value = account.secret;
  submitBtn.textContent = "Save changes";
  cancelEditBtn.classList.add("visible");
  setQrStatus("", null);
  labelInput.focus();
}

function exitEditMode() {
  editingId = null;
  form.reset();
  submitBtn.textContent = "Add account";
  cancelEditBtn.classList.remove("visible");
  setQrStatus("", null);
}

cancelEditBtn.addEventListener("click", exitEditMode);

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const domainMatch = domainInput.value.trim();
  const rawInput = secretInput.value.trim();
  let label = labelInput.value.trim();

  if (!domainMatch || !rawInput) return;

  const id = editingId || crypto.randomUUID();
  const parsed = parseOtpauthUri(rawInput);
  const account = parsed
    ? {
        id,
        label: label || parsed.label,
        domainMatch,
        secret: parsed.secret,
        digits: parsed.digits,
        period: parsed.period,
        algorithm: parsed.algorithm,
      }
    : {
        id,
        label,
        domainMatch,
        secret: rawInput.replace(/\s+/g, ""),
        digits: 6,
        period: 30,
        algorithm: "SHA-1",
      };

  if (!account.label) return;

  const list = await getAccounts();
  if (editingId) {
    const index = list.findIndex((a) => a.id === editingId);
    if (index !== -1) list[index] = account;
  } else {
    list.push(account);
  }
  await saveAccounts(list);

  exitEditMode();
  await renderList();
  tick();
});

(async () => {
  await renderList();
  await tick();
  setInterval(tick, 1000);
})();
