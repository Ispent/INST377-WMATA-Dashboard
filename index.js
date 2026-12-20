const express = require("express");
const bodyParser = require("body-parser");
const supabaseClient = require("@supabase/supabase-js");
const dotenv = require("dotenv");

dotenv.config();

const app = express();
const port = 3000;

app.use(bodyParser.json());
app.use(express.static(__dirname + "/public"));

// Initialize Supabase Client
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_KEY;
const supabase = supabaseClient.createClient(supabaseUrl, supabaseKey);

// helper func func
const WMATA_BASE = process.env.WMATA_BASE_URL || "https://api.wmata.com";

const LINES = {
    RD: { name: "Red", color: "#BF0D3E" },
    OR: { name: "Orange", color: "#ED8B00" },
    SV: { name: "Silver", color: "#919D9D" },
    BL: { name: "Blue", color: "#009CDE" },
    YL: { name: "Yellow", color: "#FFD100" },
    GR: { name: "Green", color: "#00B140" },
};

// regex to check for station inputs
const STATION_PATTERN = /^[A-Z]\d{2}(,[A-Z]\d{2})?$/;

async function wmata(path) {
    const response = await fetch(`${WMATA_BASE}${path}`, {
        headers: { api_key: process.env.WMATA_API_KEY },
    });
    if (!response.ok) {
        throw new Error(`WMATA ${path} returned ${response.status}`);
    }
    return response.json();
}

// gives numerical values to arriving and boarding, also checks for non numbers such as ---
function minutesAway(min) {
    if (min === "ARR" || min === "BRD") return 0;
    const value = parseInt(min, 10);
    return Number.isNaN(value) ? null : value;
}

// kept
app.get("/", (req, res) => {
    res.sendFile("public/index.html", { root: __dirname });
});

// apis

// GET alerts - provides the rail alerts grouped by line: WMATA
app.get("/api/alerts", async (req, res) => {
    try {
        const data = await wmata("/Incidents.svc/json/Incidents");

        const result = Object.entries(LINES).map(([code, info]) => ({
            line: code,
            name: info.name,
            color: info.color,
            alerts: data.Incidents.filter((incident) =>
                (incident.LinesAffected || "").split(/[;,\s]+/).includes(code),
            ).map((incident) => ({
                type: incident.IncidentType,
                description: incident.Description,
                updated: incident.DateUpdated,
            })),
        }));

        res.json(result);
    } catch (err) {
        console.log(`Error in /api/alerts: ${err.message}`);
        res.status(502).json({ message: "Could not load alerts from WMATA" });
    }
});

// GET stations - pulls a list of stations through searching : WMATA
let stationCache = null;
app.get("/api/stations", async (req, res) => {
    try {
        if (!stationCache) {
            // easier to interact with an object
            const data = await wmata("/Rail.svc/json/jStations");
            const byCode = Object.fromEntries(
                data.Stations.map((s) => [s.Code, s]),
            );
            const seen = new Set();
            stationCache = [];

            // accounting for wonky trasnfer stations like L'Enfant and Metro Station with multiple lines under different codes,
            // pulls appropriate lines and pushes up to cache
            data.Stations.forEach((s) => {
                const codes = [s.Code, s.StationTogether1]
                    .filter(Boolean)
                    .sort();
                const key = codes.join(",");
                if (seen.has(key)) return;
                seen.add(key);

                const lines = new Set();
                codes.forEach((c) => {
                    const st = byCode[c];
                    if (!st) return;
                    [st.LineCode1, st.LineCode2, st.LineCode3, st.LineCode4]
                        .filter(Boolean)
                        .forEach((l) => lines.add(l));
                });

                stationCache.push({
                    code: key,
                    name: s.Name,
                    lines: [...lines],
                });
            });

            stationCache.sort((a, b) => a.name.localeCompare(b.name));
        }
        res.json(stationCache);
    } catch (err) {
        console.log(`Error in /api/stations: ${err.message}`);
        res.status(502).json({ message: "Could not load stations from WMATA" });
    }
});

// end
if (!process.env.VERCEL) {
    app.listen(port, () => {
        console.log(`App is available on port: ${port}`);
    });
}

module.exports = app;
