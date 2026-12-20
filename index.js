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

// GET predictions/:code - next 5 trains plus a per-line summary : WMATA
app.get("/api/predictions/:code", async (req, res) => {
    const code = req.params.code.toUpperCase();
    if (!STATION_PATTERN.test(code)) {
        res.status(400).json({ message: "Invalid station code" });
        return;
    }

    try {
        const data = await wmata(
            `/StationPrediction.svc/json/GetPrediction/${code}`,
        );

        // passenger trains only, soonest first
        const trains = data.Trains.filter((t) => LINES[t.Line])
            .map((t) => ({
                line: t.Line,
                destination: t.DestinationName || t.Destination,
                cars: t.Car,
                min: t.Min,
                minutes: minutesAway(t.Min),
                track: t.Group,
            }))
            // non-numbers should be moved down to the bottom
            .sort((a, b) => (a.minutes ?? 999) - (b.minutes ?? 999));

        // group by line and direction
        const groups = {};
        trains.forEach((t) => {
            if (t.minutes == null) return;
            const key = `${t.line}-${t.track}`;
            (groups[key] = groups[key] || []).push(t.minutes);
        });

        const summary = Object.entries(groups).map(([key, mins]) => {
            const [line, track] = key.split("-");
            return {
                line,
                track,
                nextMin: mins[0],
                gapMin: mins.length > 1 ? mins[1] - mins[0] : null,
            };
        });

        res.json({ station: code, trains: trains.slice(0, 5), summary });
    } catch (err) {
        console.log(`Error in /api/predictions: ${err.message}`);
        res.status(502).json({
            message: "Could not load predictions from WMATA",
        });
    }
});

// POST readings - saves the station summary per line to supabase
app.post("/api/readings", async (req, res) => {
    const stationCode = String(req.body.stationCode || "").toUpperCase();
    const summary = Array.isArray(req.body.summary) ? req.body.summary : [];

    if (!STATION_PATTERN.test(stationCode)) {
        res.status(400).json({ message: "Invalid station code" });
        return;
    }

    // transforms summary to fit database
    const rows = summary
        .filter(
            (s) =>
                LINES[s.line] && Number.isInteger(s.nextMin) && s.nextMin >= 0,
        )
        .map((s) => ({
            station_code: stationCode,
            line: s.line,
            track: String(s.track || ""),
            next_min: s.nextMin,
            gap_min:
                Number.isInteger(s.gapMin) && s.gapMin >= 0 ? s.gapMin : null,
        }));

    // incase nothing pulled
    if (rows.length === 0) {
        res.json({ saved: 0 });
        return;
    }

    // if anything goes wrong on pushing, jump to error, else push to db
    const { error } = await supabase.from("readings").insert(rows);

    if (error) {
        console.log(`Error in POST /api/readings: ${JSON.stringify(error)}`);
        res.status(500).json({ message: "Could not save readings" });
    } else {
        res.json({ saved: rows.length });
    }
});

// GET readings/:code — saved history for one station
app.get("/api/readings/:code", async (req, res) => {
    const code = req.params.code.toUpperCase();
    if (!STATION_PATTERN.test(code)) {
        res.status(400).json({ message: "Invalid station code" });
        return;
    }

    const { data, error } = await supabase
        .from("readings")
        .select("created_at, line, track, next_min, gap_min")
        .eq("station_code", code)
        .order("created_at", { ascending: false })
        .limit(500);

    if (error) {
        console.log(`Error in GET /api/readings: ${JSON.stringify(error)}`);
        res.status(500).json({ message: "Could not load readings" });
    } else {
        res.json(data.reverse()); // oldest first for charting
    }
});

// end
if (!process.env.VERCEL) {
    app.listen(port, () => {
        console.log(`App is available on port: ${port}`);
    });
}

module.exports = app;
