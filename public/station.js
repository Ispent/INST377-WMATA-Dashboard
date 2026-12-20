const REFRESH_MS = 30000;
const stationCode = new URLSearchParams(window.location.search).get("code");
let gapChart = null;
let allTrains = [];
let selectedDest = "All";

function minLabel(min) {
    if (min === "BRD" || min === "ARR") return min;
    if (!min || min === "---") return "--";
    return min;
}

/* ---------- Board ---------- */

async function loadBoard() {
    const response = await fetch(
        `/api/predictions/${encodeURIComponent(stationCode)}`,
    );
    if (!response.ok) throw new Error("predictions");
    const data = await response.json();

    allTrains = data.trains;
    renderFilter();
    renderBoard();

    document.getElementById("boardUpdated").textContent =
        `Updated ${new Date().toLocaleTimeString([], {
            hour: "numeric",
            minute: "2-digit",
            second: "2-digit",
        })}`;

    return data.summary;
}

function renderFilter() {
    const dests = ["All", ...new Set(allTrains.map((t) => t.destination))];
    if (!dests.includes(selectedDest)) selectedDest = "All";

    const wrap = document.getElementById("dirFilter");
    wrap.innerHTML = dests
        .map(
            (d) =>
                `<button class="dir-btn ${d === selectedDest ? "active" : ""}" data-dest="${escapeHtml(d)}">${escapeHtml(d)}</button>`,
        )
        .join("");

    wrap.querySelectorAll(".dir-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            selectedDest = btn.dataset.dest;
            renderFilter();
            renderBoard();
        });
    });
}

function renderBoard() {
    const body = document.getElementById("boardBody");
    const trains = allTrains
        .filter((t) => selectedDest === "All" || t.destination === selectedDest)
        .slice(0, 5);

    if (trains.length === 0) {
        body.innerHTML =
            '<tr><td colspan="4" class="board-empty">No trains predicted right now.</td></tr>';
        return;
    }

    body.innerHTML = trains
        .map((t) => {
            const line = LINES[t.line];
            const here = t.min === "BRD" || t.min === "ARR";
            return `<tr>
        <td><span class="board-line" style="background:${line.color};color:${line.text}">${t.line}</span></td>
        <td>${escapeHtml(t.cars || "-")}</td>
        <td>${escapeHtml(t.destination)}</td>
        <td class="right ${here ? "board-here" : ""}">${escapeHtml(minLabel(t.min))}</td>
      </tr>`;
        })
        .join("");
}
/* ---------- Save + load readings ---------- */

async function saveReadings(summary) {
    if (!summary || summary.length === 0) return;
    await fetch("/api/readings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ stationCode, summary }),
    });
}

function average(values) {
    return values.length
        ? values.reduce((a, b) => a + b, 0) / values.length
        : null;
}

async function loadReliability() {
    const response = await fetch(
        `/api/readings/${encodeURIComponent(stationCode)}`,
    );
    if (!response.ok) throw new Error("readings");
    const readings = await response.json();

    const waits = readings.map((r) => r.next_min);
    const gaps = readings.map((r) => r.gap_min).filter((g) => g != null);

    const fmt = (v) => (v == null ? "–" : v.toFixed(1));
    document.getElementById("statWait").textContent = fmt(average(waits));
    document.getElementById("statGap").textContent = fmt(average(gaps));
    document.getElementById("statMaxGap").textContent = gaps.length
        ? Math.max(...gaps)
        : "–";
    document.getElementById("statCount").textContent = readings.length;

    drawChart(readings);
}

function drawChart(readings) {
    const msg = document.getElementById("chartMsg");
    const withGaps = readings.filter((r) => r.gap_min != null);

    if (withGaps.length === 0) {
        msg.hidden = false;
        msg.textContent =
            "Not enough readings yet. Leave this page open and it will save one every 30 seconds.";
        return;
    }
    msg.hidden = true;

    // Group readings into 5-minute buckets, then average the gap per line
    const bucketMs = 5 * 60 * 1000;
    const buckets = {};
    withGaps.forEach((r) => {
        const t =
            Math.floor(new Date(r.created_at).getTime() / bucketMs) * bucketMs;
        buckets[t] = buckets[t] || {};
        (buckets[t][r.line] = buckets[t][r.line] || []).push(r.gap_min);
    });

    const times = Object.keys(buckets)
        .map(Number)
        .sort((a, b) => a - b);
    const linesSeen = [...new Set(withGaps.map((r) => r.line))].filter(
        (l) => LINES[l],
    );

    const labels = times.map((t) =>
        new Date(t).toLocaleString([], {
            month: "short",
            day: "numeric",
            hour: "numeric",
            minute: "2-digit",
        }),
    );

    const datasets = linesSeen.map((code) => ({
        label: `${LINES[code].name} Line`,
        data: times.map((t) => {
            const values = buckets[t][code];
            return values ? Number(average(values).toFixed(1)) : null;
        }),
        borderColor: LINES[code].color,
        backgroundColor: LINES[code].color,
        tension: 0.25,
        spanGaps: true,
        pointRadius: 3,
    }));

    if (gapChart) {
        gapChart.data.labels = labels;
        gapChart.data.datasets = datasets;
        gapChart.update();
        return;
    }

    gapChart = new Chart(document.getElementById("gapChart"), {
        type: "line",
        data: { labels, datasets },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: "index", intersect: false },
            scales: {
                y: {
                    beginAtZero: true,
                    title: { display: true, text: "Minutes" },
                    ticks: { precision: 0 },
                },
                x: { ticks: { maxTicksLimit: 8 } },
            },
        },
    });
}

/* ---------- Refresh loop ---------- */

async function refresh() {
    try {
        const summary = await loadBoard();
        await saveReadings(summary);
    } catch (err) {
        document.getElementById("boardBody").innerHTML =
            '<tr><td colspan="4" class="board-empty">Could not load arrivals. Retrying…</td></tr>';
    }

    try {
        await loadReliability();
    } catch (err) {
        const msg = document.getElementById("chartMsg");
        msg.hidden = false;
        msg.textContent = "Could not load saved readings.";
    }
}

window.addEventListener("DOMContentLoaded", async () => {
    let stations = [];
    try {
        stations = await initStationSearch("stationSearch", stationCode);
    } catch (err) {
        console.log("Could not load stations");
    }

    if (!stationCode) return;

    const station = stations.find((s) => s.code === stationCode);
    document.getElementById("stationName").textContent = station
        ? station.name
        : stationCode;
    document.getElementById("stationLines").innerHTML = station
        ? station.lines
              .map((l) => `${lineDots([l])} ${LINES[l] ? LINES[l].name : l}`)
              .join("&nbsp;&nbsp;")
        : "";
    document.title = `${station ? station.name : stationCode} | Metro Reliability Dashboard`;

    document.getElementById("pickMsg").hidden = true;
    document.getElementById("stationContent").hidden = false;

    refresh();
    setInterval(refresh, REFRESH_MS);
});
