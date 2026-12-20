// builds up the lil status cards
async function loadAlerts() {
    const grid = document.getElementById("statusGrid");
    const response = await fetch("/api/alerts");
    if (!response.ok) throw new Error("alerts");
    const lines = await response.json();

    grid.innerHTML = lines
        .map((line) => {
            const ok = line.alerts.length === 0;
            const body = ok
                ? '<p class="status-ok">Normal service</p>'
                : line.alerts
                      .map(
                          (a) =>
                              `<p class="alert-text"><span class="alert-type">${escapeHtml(a.type || "Alert")}</span>${escapeHtml(
                                  a.description,
                              )}</p>`,
                      )
                      .join("");

            return `<article class="status-card ${ok ? "" : "has-alerts"}" style="--line:${line.color}">
        <header class="status-head">
          <span class="line-badge" style="background:${line.color};color:${LINES[line.line].text}">${line.name[0]}</span>
          <h3>${escapeHtml(line.name)} Line</h3>
          <span class="status-pill ${ok ? "ok" : "warn"}">${
              ok
                  ? "OK"
                  : `${line.alerts.length} alert${
                        line.alerts.length === 1 ? "" : "s"
                    }`
          }</span>
        </header>
        ${body}
      </article>`;
        })
        .join("");
}

window.addEventListener("DOMContentLoaded", () => {
    initStationSearch("stationSearch").catch(() =>
        console.log("Could not load stations"),
    );
    loadAlerts().catch(() => {
        document.getElementById("statusGrid").innerHTML =
            '<p class="status-msg error">Could not load line status. Try again in a minute.</p>';
    });
});
