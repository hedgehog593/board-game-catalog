const els = {
  loginPanel: document.querySelector("#loginPanel"),
  adminPanel: document.querySelector("#adminPanel"),
  loginForm: document.querySelector("#loginForm"),
  password: document.querySelector("#password"),
  loginStatus: document.querySelector("#loginStatus"),
  logout: document.querySelector("#logout"),
  importForm: document.querySelector("#importForm"),
  refreshBgg: document.querySelector("#refreshBgg"),
  csvFile: document.querySelector("#csvFile"),
  importStatus: document.querySelector("#importStatus"),
  refreshStatus: document.querySelector("#refreshStatus"),
  addGameForm: document.querySelector("#addGameForm"),
  gameName: document.querySelector("#gameName"),
  gameBggId: document.querySelector("#gameBggId"),
  gameStatus: document.querySelector("#gameStatus"),
  games: document.querySelector("#games"),
  resultCount: document.querySelector("#resultCount"),
  activeFilters: document.querySelector("#activeFilters")
};

async function api(path, options = {}) {
  const response = await fetch(path, options);
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `API request failed: ${response.status}`);
  }
  return data;
}

async function checkAuth() {
  const data = await api("/api/admin/status", { method: "POST" });
  setAuthenticated(data.authenticated);
  if (data.authenticated) {
    await loadGames();
  }
}

function setAuthenticated(authenticated) {
  els.loginPanel.hidden = authenticated;
  els.adminPanel.hidden = !authenticated;
  els.logout.hidden = !authenticated;
}

async function login() {
  els.loginStatus.textContent = "Checking password...";
  const data = await api("/api/admin/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password: els.password.value })
  });
  setAuthenticated(data.authenticated);
  els.password.value = "";
  els.loginStatus.textContent = "";
  await loadGames();
}

async function logout() {
  await api("/api/admin/logout", { method: "POST" });
  setAuthenticated(false);
  els.loginStatus.textContent = "Logged out.";
}

async function importCsv() {
  const file = els.csvFile.files[0];
  if (!file) {
    els.importStatus.textContent = "Choose a CSV file first.";
    return;
  }

  els.importStatus.textContent = "Importing owned games...";
  const formData = new FormData();
  formData.append("file", file);

  const data = await api("/api/import/csv", {
    method: "POST",
    body: formData
  });

  const unmatched = data.unmatched.length ? ` ${data.unmatched.length} unmatched.` : "";
  const removed = data.removed ? ` ${data.removed} removed because they are no longer in the master CSV.` : "";
  els.importStatus.textContent = `Synced ${data.imported} owned games. ${data.matchedOnBgg} matched from BGG.${unmatched}${removed}`;
  await loadGames();
}

async function refreshBggData() {
  els.refreshBgg.disabled = true;
  els.refreshStatus.textContent = "Fetching BoardGameGeek metadata...";

  try {
    const data = await api("/api/bgg/refresh", { method: "POST" });
    const unmatched = data.unmatched.length ? ` ${data.unmatched.length} unmatched.` : "";
    const skipped = data.skippedMissingIds ? ` ${data.skippedMissingIds} skipped because they do not have BGG IDs yet.` : "";
    els.refreshStatus.textContent = `Updated ${data.updated} games from BGG.${unmatched}${skipped}`;
    await loadGames();
  } finally {
    els.refreshBgg.disabled = false;
  }
}

async function loadGames() {
  const data = await api("/api/games");
  renderGames(data.games);
  els.resultCount.textContent = `${data.count} ${data.count === 1 ? "game" : "games"}`;
  els.activeFilters.textContent = "Full catalog.";
}

function renderGames(games) {
  els.games.innerHTML = "";

  if (!games.length) {
    const row = document.createElement("tr");
    row.innerHTML = `<td class="empty" colspan="6">No games in the catalog.</td>`;
    els.games.append(row);
    return;
  }

  for (const game of games) {
    const row = document.createElement("tr");
    row.innerHTML = `
      <td class="name">${escapeHtml(game.name)}</td>
      <td>${game.minPlayers}-${game.maxPlayers}</td>
      <td><div class="tags">${game.genres.map((genre) => `<span class="tag">${escapeHtml(genre)}</span>`).join("")}</div></td>
      <td><span class="complexity">${game.complexity ?? "N/A"}</span> ${escapeHtml(game.complexityLabel)}</td>
      <td>${game.sourceUrl ? `<a href="${game.sourceUrl}" target="_blank" rel="noreferrer">BGG</a>` : ""}</td>
    `;
    const actions = document.createElement("td");
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "remove-game";
    remove.textContent = "Remove";
    remove.setAttribute("aria-label", `Remove ${game.name}`);
    remove.addEventListener("click", () => {
      if (!window.confirm(`Remove "${game.name}" from your catalog?`)) return;
      runCatalogChange(async () => {
        await api("/api/admin/games/remove", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: game.id })
        });
        els.gameStatus.textContent = `Removed ${game.name}.`;
        await loadGames();
      }).catch((error) => { els.gameStatus.textContent = error.message; });
    });
    actions.append(remove);
    row.append(actions);
    row.setAttribute("role", "row");
    [...row.cells].forEach((cell, index) => {
      cell.setAttribute("role", "cell");
      if (!index) return;
      const label = document.createElement("span");
      label.className = "mobile-cell-label";
      label.setAttribute("aria-hidden", "true");
      label.textContent = ["Name", "Players", "Genre", "Complexity", "Source", "Actions"][index];
      cell.prepend(label);
    });
    els.games.append(row);
  }
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

els.loginForm.addEventListener("submit", (event) => {
  event.preventDefault();
  login().catch((error) => {
    els.loginStatus.textContent = error.message;
  });
});

els.logout.addEventListener("click", () => {
  logout().catch((error) => {
    els.loginStatus.textContent = error.message;
  });
});

els.importForm.addEventListener("submit", (event) => {
  event.preventDefault();
  runCatalogChange(importCsv).catch((error) => {
    els.importStatus.textContent = error.message;
  });
});

els.refreshBgg.addEventListener("click", () => {
  runCatalogChange(refreshBggData).catch((error) => {
    els.refreshStatus.textContent = error.message;
  });
});

async function runCatalogChange(action) {
  const controls = [...els.adminPanel.querySelectorAll("button, input")];
  controls.forEach((control) => { control.disabled = true; });
  try {
    await action();
  } finally {
    controls.forEach((control) => { control.disabled = false; });
  }
}

els.addGameForm.addEventListener("submit", (event) => {
  event.preventDefault();
  runCatalogChange(async () => {
    const data = await api("/api/admin/games", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: els.gameName.value, bggId: els.gameBggId.value })
    });
    els.addGameForm.reset();
    els.gameStatus.textContent = `Added ${data.game.name}. Refresh BGG Data to fetch metadata.`;
    await loadGames();
  }).catch((error) => { els.gameStatus.textContent = error.message; });
});

checkAuth().catch((error) => {
  setAuthenticated(false);
  els.loginStatus.textContent = error.message;
});
