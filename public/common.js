// i dont want to copy past this over and over again
const LINES = {
    RD: { name: "Red", color: "#BF0D3E", text: "#fff" },
    OR: { name: "Orange", color: "#ED8B00", text: "#fff" },
    SV: { name: "Silver", color: "#919D9D", text: "#fff" },
    BL: { name: "Blue", color: "#009CDE", text: "#fff" },
    YL: { name: "Yellow", color: "#FFD100", text: "#1b1f24" },
    GR: { name: "Green", color: "#00B140", text: "#fff" },
};

// makes webpage a lil safer
function escapeHtml(text) {
    return String(text ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

// adds a lil color, turning the line colors into a lil circle
function lineDots(codes) {
    return codes
        .filter((c) => LINES[c])
        .map(
            (c) =>
                `<span class="line-dot" title="${LINES[c].name}" style="background:${LINES[c].color}"></span>`,
        )
        .join("");
}

// Turns a <select> into a tom select search box, 2nd front-end library
async function initStationSearch(selectId, currentCode) {
    const response = await fetch("/api/stations");
    if (!response.ok) throw new Error("stations");
    const stations = await response.json();

    const select = new TomSelect(`#${selectId}`, {
        options: stations.map((s) => ({
            value: s.code,
            text: s.name,
            lines: s.lines,
        })),
        valueField: "value",
        labelField: "text",
        searchField: ["text"],
        maxOptions: 120,
        placeholder: "Search for a station…",
        render: {
            option: (item) =>
                `<div>${escapeHtml(item.text)} <span class="line-dots">${lineDots(item.lines)}</span></div>`,
            item: (item) =>
                `<div>${escapeHtml(item.text)} <span class="line-dots">${lineDots(item.lines)}</span></div>`,
        },
        onChange: (value) => {
            if (value && value !== currentCode) {
                window.location.href = `station.html?code=${encodeURIComponent(value)}`;
            }
        },
    });

    if (currentCode) select.setValue(currentCode, true);
    return stations;
}
