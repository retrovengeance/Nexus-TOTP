// Watches focused inputs; if the current page matches a saved account's domain
// and the focused field looks like a one-time-code field, shows a small
// floating "Fill" button next to it. Click -> generates a fresh TOTP and fills it in.

(() => {
  let accounts = [];
  let activeField = null;
  let fillButton = null;

  // The domain check (matchingAccounts) is the real safety boundary — this
  // only needs to exclude field *types* that should never receive a TOTP
  // code (password, email, hidden, etc.). We used to also require the
  // field's name/id/placeholder to contain a hint like "code" or "otp", but
  // many real-world MFA forms (e.g. Microsoft Entra ID's own code input)
  // use generic, non-descriptive attributes that hint never matches,
  // causing the button to silently never appear. Better to risk showing the
  // button on an unrelated text field on an already-whitelisted domain
  // (harmless — it just sits there unless clicked) than to miss the real
  // field entirely.
  function isFillableField(el) {
    if (!el || !("value" in el)) return false;
    if (el.tagName.toLowerCase() !== "input") return false;
    const type = (el.type || "text").toLowerCase();
    return ["text", "tel", "number", "search"].includes(type);
  }

  function matchingAccounts() {
    const host = location.hostname;
    return accounts.filter((a) => a.domainMatch && host.includes(a.domainMatch));
  }

  function removeButton() {
    if (fillButton) {
      fillButton.remove();
      fillButton = null;
    }
  }

  function positionButton() {
    if (!fillButton || !activeField) return;
    const rect = activeField.getBoundingClientRect();
    fillButton.style.top = `${window.scrollY + rect.top + rect.height / 2 - 12}px`;
    fillButton.style.left = `${window.scrollX + rect.right + 6}px`;
  }

  function showButton(field, matches) {
    removeButton();
    activeField = field;

    fillButton = document.createElement("div");
    fillButton.textContent = matches.length > 1 ? "N▾" : "N";
    fillButton.title = matches.length > 1
      ? `Nexus TOTP: fill code (${matches.map((m) => m.label).join(", ")})`
      : `Nexus TOTP: fill code for ${matches[0].label}`;

    Object.assign(fillButton.style, {
      all: "initial",
      position: "absolute",
      zIndex: 2147483647,
      width: "26px",
      height: "26px",
      lineHeight: "26px",
      textAlign: "center",
      fontSize: "13px",
      fontWeight: "600",
      borderRadius: "8px",
      background: "linear-gradient(135deg, #38bdf8, #8b5cf6)",
      color: "#0a0e1c",
      border: "none",
      boxShadow: "0 2px 8px rgba(56, 189, 248, 0.45)",
      cursor: "pointer",
      fontFamily: "system-ui, -apple-system, sans-serif",
      userSelect: "none",
      transition: "transform 0.1s ease",
    });
    fillButton.addEventListener("mouseenter", () => {
      fillButton.style.transform = "scale(1.08)";
    });
    fillButton.addEventListener("mouseleave", () => {
      fillButton.style.transform = "scale(1)";
    });

    fillButton.addEventListener("mousedown", async (e) => {
      // mousedown (not click) so it fires before the field's blur/focus-loss
      e.preventDefault();
      e.stopPropagation();

      const account = matches.length === 1 ? matches[0] : await pickAccount(matches);
      if (!account) return;

      const { code } = await generateTOTP(account.secret, {
        period: account.period || 30,
        digits: account.digits || 6,
        algo: account.algorithm || "SHA-1",
      });
      fillField(field, code);
    });

    document.body.appendChild(fillButton);
    positionButton();
  }

  function fillField(field, code) {
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      "value"
    ).set;
    setter.call(field, code);
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.dispatchEvent(new Event("change", { bubbles: true }));
    field.focus();
  }

  function pickAccount(matches) {
    // Simple cycling picker for the rare multi-account-per-domain case.
    const label = matches.map((m, i) => `${i + 1}: ${m.label}`).join("\n");
    const choice = prompt(`Multiple accounts match this site:\n${label}\n\nEnter number:`);
    const idx = parseInt(choice, 10) - 1;
    return matches[idx] || null;
  }

  document.addEventListener("focusin", (e) => {
    const matches = matchingAccounts();
    if (matches.length && isFillableField(e.target)) {
      showButton(e.target, matches);
    } else {
      removeButton();
    }
  });

  document.addEventListener("focusout", (e) => {
    // Delay so a click on the button isn't cancelled by the field's blur.
    setTimeout(() => {
      if (document.activeElement !== activeField && document.activeElement !== fillButton) {
        removeButton();
      }
    }, 150);
  });

  window.addEventListener("scroll", positionButton, true);
  window.addEventListener("resize", positionButton);

  ext.storage.local.get(["accounts"]).then((res) => {
    accounts = res.accounts || [];
  });
  ext.storage.onChanged.addListener((changes) => {
    if (changes.accounts) accounts = changes.accounts.newValue || [];
  });
})();
