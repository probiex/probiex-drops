import { CREATOR, DROPS, WAIT_SECONDS, getDropBySlug } from "./resources.js";

const appRoot = document.getElementById("app");
let activeTimer = null;

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getCurrentRoute() {
  const path = window.location.pathname.replace(/^\/+|\/+$/g, "");
  const params = new URLSearchParams(window.location.search);
  return {
    slug: path || "",
    campaign: (params.get("campaign") || "direct").slice(0, 64),
    xPostUrl: (params.get("post") || "").slice(0, 256)
  };
}

async function trackEvent(payload) {
  const body = JSON.stringify({
    ...payload,
    referrer: document.referrer || ""
  });

  try {
    if (navigator.sendBeacon) {
      const blob = new Blob([body], { type: "application/json" });
      navigator.sendBeacon("/api/track", blob);
      return;
    }
  } catch {
    // Fallback to fetch below
  }

  try {
    await fetch("/api/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true
    });
  } catch {
    // Tracking never blocks access
  }
}

function clearCountdown() {
  if (activeTimer) {
    clearInterval(activeTimer);
    activeTimer = null;
  }
}

function renderHome() {
  clearCountdown();
  document.title = `${CREATOR.brand} | Free Developer Drops by @${CREATOR.handle}`;
  const cards = DROPS.map((drop) => `
    <a class="card drop-card" href="/${escapeHtml(drop.slug)}" data-slug="${escapeHtml(drop.slug)}">
      <div class="drop-card-top">
        <span class="kicker">${escapeHtml(drop.badge)}</span>
        <span class="meta-line">${escapeHtml(drop.format)}</span>
      </div>
      <h2>${escapeHtml(drop.title)}</h2>
      <p>${escapeHtml(drop.summary)}</p>
      <div class="meta-line">
        <span>/${escapeHtml(drop.slug)}</span>
        <span>Updated ${escapeHtml(drop.updatedAt)}</span>
      </div>
    </a>
  `).join("");

  appRoot.innerHTML = `
    <section class="hero">
      <span class="kicker">Free developer drops</span>
      <h1>Repos, viral skills, and free dev vaults. Zero login walls.</h1>
      <p class="hero-sub">${escapeHtml(CREATOR.tagline)}</p>
    </section>
    <section class="drop-grid" aria-label="Available resource drops">
      ${cards}
    </section>
  `;

  appRoot.querySelectorAll("a.drop-card").forEach((link) => {
    link.addEventListener("click", (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      const targetSlug = link.getAttribute("data-slug");
      window.history.pushState({}, "", `/${targetSlug}`);
      renderRoute();
    });
  });
}

function renderNotFound(slug) {
  clearCountdown();
  document.title = `Drop not found | ${CREATOR.brand}`;
  appRoot.innerHTML = `
    <section class="card">
      <span class="kicker upcoming">Not found</span>
      <h1>No drop at /${escapeHtml(slug)}</h1>
      <p class="hero-sub">Check the URL from the X post or browse all active developer drops below.</p>
      <div style="margin-top: 18px;">
        <a class="btn btn-secondary" href="/" data-nav="home">Browse all drops</a>
      </div>
    </section>
  `;
}

function renderVaultMarkup(drop) {
  const rows = (drop.vaultItems || []).map((item, idx) => `
    <a class="vault-item" href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer" data-vault-link="1">
      <div class="vault-item-main">
        <div class="vault-item-head">
          <strong>${idx + 1}. ${escapeHtml(item.name)}</strong>
          <span class="vault-tag">${escapeHtml(item.tag)}</span>
        </div>
        <p>${escapeHtml(item.description)}</p>
      </div>
      <span class="vault-go">Open -></span>
    </a>
  `).join("");

  return `
    <div class="vault-head">
      <h3>${escapeHtml(drop.title)}</h3>
      <span>${(drop.vaultItems || []).length} verified links</span>
    </div>
    <div class="vault-list">${rows}</div>
  `;
}

function renderDrop(drop, campaign, xPostUrl) {
  clearCountdown();
  document.title = `${drop.title} | ${CREATOR.brand}`;
  const isVault = drop.type === "vault" && Array.isArray(drop.vaultItems);
  const includeItems = drop.includes.map((line) => `<li>${escapeHtml(line)}</li>`).join("");
  const previewText = drop.previewFiles.join("\n");

  const zipLinkMarkup = !isVault && drop.zipUrl
    ? `<div class="direct-row" id="zip-row" hidden><a id="zip-link" class="direct-link" href="${escapeHtml(drop.zipUrl)}" download>${escapeHtml(drop.zipLabel)}</a></div>`
    : "";

  appRoot.innerHTML = `
    <section class="hero">
      <span class="kicker">${escapeHtml(drop.badge)}</span>
      <h1>${escapeHtml(drop.title)}</h1>
      <p class="hero-sub">${escapeHtml(drop.headline)} ${escapeHtml(drop.summary)}</p>
    </section>

    <section class="card action-card">
      <div class="action-head">
        <span class="section-label" style="margin:0;">2 quick steps to access</span>
        <span class="status-chip" id="step-status">Step 1 of 2</span>
      </div>

      <div class="step-row">
        <div class="step-badge" id="badge-1">1</div>
        <div class="step-body">
          <strong>Follow @${escapeHtml(CREATOR.handle)} on X</strong>
          <span>Click Follow to open X's follow confirmation, then come back here.</span>
        </div>
        <a
          id="follow-btn"
          class="btn btn-follow"
          href="${escapeHtml(CREATOR.followIntentUrl)}"
          target="_blank"
          rel="noopener noreferrer"
        >
          Follow @${escapeHtml(CREATOR.handle)}
        </a>
      </div>

      <div class="step-row">
        <div class="step-badge locked" id="badge-2">2</div>
        <div class="step-body">
          <strong>${isVault ? "Open verified link vault" : `Go to ${escapeHtml(drop.title)}`}</strong>
          <span id="step-2-hint">Activates automatically ${WAIT_SECONDS} seconds after you click Follow above.</span>
          <div class="progress-track" id="progress-track" hidden>
            <div class="progress-fill" id="progress-fill" style="width: 0%;"></div>
          </div>
        </div>
      </div>

      <button id="redirect-btn" class="btn btn-primary btn-locked" type="button" disabled aria-disabled="true">
        Follow @${escapeHtml(CREATOR.handle)} first to activate link
      </button>

      ${zipLinkMarkup}

      <div id="vault-panel" class="vault-panel" hidden></div>
    </section>

    <section class="card">
      <div class="split-grid">
        <div>
          <h2 class="section-label">What is inside</h2>
          <ul class="check-list">${includeItems}</ul>
        </div>
        <div>
          <h2 class="section-label">${isVault ? "Vault preview" : "Quick preview"}</h2>
          <pre class="tree-box"><code>${escapeHtml(previewText)}</code></pre>
        </div>
      </div>
    </section>
  `;

  trackEvent({
    event_type: "page_view",
    slug: drop.slug,
    campaign,
    x_post_url: xPostUrl
  });

  const followBtn = document.getElementById("follow-btn");
  const redirectBtn = document.getElementById("redirect-btn");
  const stepStatus = document.getElementById("step-status");
  const step2Hint = document.getElementById("step-2-hint");
  const badge1 = document.getElementById("badge-1");
  const badge2 = document.getElementById("badge-2");
  const progressTrack = document.getElementById("progress-track");
  const progressFill = document.getElementById("progress-fill");
  const zipRow = document.getElementById("zip-row");
  const zipLink = document.getElementById("zip-link");
  const vaultPanel = document.getElementById("vault-panel");

  let ready = false;
  let countdownStarted = false;

  function revealVault() {
    if (!vaultPanel.innerHTML) {
      vaultPanel.innerHTML = renderVaultMarkup(drop);
      vaultPanel.querySelectorAll('a[data-vault-link="1"]').forEach((el) => {
        el.addEventListener("click", () => {
          trackEvent({
            event_type: "download_click",
            slug: drop.slug,
            campaign,
            x_post_url: xPostUrl
          });
        });
      });
    }
    vaultPanel.hidden = false;
    vaultPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function activateActionButton() {
    clearCountdown();
    ready = true;
    progressFill.style.width = "100%";
    redirectBtn.disabled = false;
    redirectBtn.setAttribute("aria-disabled", "false");
    redirectBtn.classList.remove("btn-locked");
    redirectBtn.classList.add("btn-ready");
    redirectBtn.textContent = `${drop.targetLabel} ->`;
    stepStatus.textContent = "Ready";
    stepStatus.classList.add("ready");
    badge2.classList.remove("locked");
    badge2.classList.add("done");
    step2Hint.textContent = isVault
      ? "Verified. Click below to open every link in this vault."
      : "Verified. Click below to go straight to the resource.";
    if (zipRow) {
      zipRow.hidden = false;
    }
    trackEvent({
      event_type: "resource_open",
      slug: drop.slug,
      campaign,
      x_post_url: xPostUrl
    });
  }

  followBtn.addEventListener("click", (event) => {
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || "");
    if (!isMobile) {
      const w = 560;
      const h = 660;
      const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - w) / 2));
      const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - h) / 2));
      const popup = window.open(
        CREATOR.followIntentUrl,
        "probiex_x_follow",
        `popup=yes,width=${w},height=${h},left=${left},top=${top},scrollbars=yes,resizable=yes`
      );
      if (popup) {
        try {
          popup.opener = null;
          popup.focus();
        } catch {
          // Cross-origin access ignored
        }
        event.preventDefault();
      }
    }

    trackEvent({
      event_type: "follow_click",
      slug: drop.slug,
      campaign,
      x_post_url: xPostUrl
    });

    followBtn.classList.add("clicked");
    followBtn.textContent = `Opened @${CREATOR.handle}`;
    badge1.classList.add("done");

    if (ready || countdownStarted) return;
    countdownStarted = true;

    const totalMs = WAIT_SECONDS * 1000;
    const startTs = Date.now();
    progressTrack.hidden = false;
    progressFill.style.width = "8%";
    stepStatus.textContent = `Verifying (${WAIT_SECONDS}s)`;
    redirectBtn.textContent = `Checking follow (${WAIT_SECONDS}s)...`;
    step2Hint.textContent = `Hold on, activating your resource link in ${WAIT_SECONDS} seconds...`;

    activeTimer = setInterval(() => {
      const elapsed = Date.now() - startTs;
      const pct = Math.min(100, Math.round((elapsed / totalMs) * 100));
      const remaining = Math.max(0, Math.ceil((totalMs - elapsed) / 1000));
      progressFill.style.width = `${Math.max(8, pct)}%`;

      if (elapsed >= totalMs) {
        activateActionButton();
      } else {
        stepStatus.textContent = `Verifying (${remaining}s)`;
        redirectBtn.textContent = `Checking follow (${remaining}s)...`;
        step2Hint.textContent = `Hold on, activating your resource link in ${remaining}s...`;
      }
    }, 150);
  });

  redirectBtn.addEventListener("click", () => {
    if (!ready) return;
    if (isVault) {
      revealVault();
      return;
    }
    trackEvent({
      event_type: "download_click",
      slug: drop.slug,
      campaign,
      x_post_url: xPostUrl
    });
    window.location.assign(drop.targetUrl);
  });

  if (zipLink) {
    zipLink.addEventListener("click", () => {
      trackEvent({
        event_type: "download_click",
        slug: drop.slug,
        campaign,
        x_post_url: xPostUrl
      });
    });
  }
}

function renderRoute() {
  const { slug, campaign, xPostUrl } = getCurrentRoute();
  if (!slug) {
    renderHome();
    return;
  }
  const drop = getDropBySlug(slug);
  if (!drop) {
    renderNotFound(slug);
    return;
  }
  renderDrop(drop, campaign, xPostUrl);
}

document.addEventListener("click", (event) => {
  const navLink = event.target.closest('a[data-nav="home"]');
  if (!navLink) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  window.history.pushState({}, "", "/");
  renderRoute();
});

window.addEventListener("popstate", renderRoute);
renderRoute();
