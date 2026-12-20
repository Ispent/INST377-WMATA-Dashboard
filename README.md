# Metro Reliability Dashboard

**Live site:** https://inst-377-wmata-dashboard.vercel.app/

## Description

The Metro Reliability Dashboard is a web app for the Metro system in the
Washington DC Area. It displays any live serice alerts for each line, alongside the
information for the next trains that will be arriving at any station, with filters for direction.

The app also builds its own history to determine reliability for each station. Every time the board
refreshes, which is every 30 seconds, saves the wait time and gap between trains per each line.
These saved readings are then turned into statistics and is charted to show service over time.

## Target Browsers

- **Desktop:** current versions of Chrome, Edge, Firefox, and Safari
- **Mobile:** Should work on Safari on iOS and Chrome on Android (Note that the app is designed for desktop first)

---

# Developer Manual

This is for developers who intend to take over the project.
It assumes you understand basic concepts of the tools utilized here, but not the system itself

## Tech Stack

| Part          | Tool                                                          |
| ------------- | ------------------------------------------------------------- |
| Server        | Node.js + Express (`index.js`)                                |
| Database      | Supabase (Postgres), one table: `readings`                    |
| External data | WMATA Developer API                                           |
| Front end     | Plain HTML/CSS/JS in `public/`, using Chart.js and Tom Select |
| Hosting       | Vercel                                                        |

## Project Structure

```
index.js          Express server and all API endpoints
vercel.json       Tells Vercel to run index.js
public/
    index.html      Home page (line status + station search)
    station.html    Station page (arrival board + reliability tracker)
    about.html      About page
    common.js       Shared helpers (line colors, HTML escaping, station search)
    home.js         Home page logic
    station.js      Station page logic
    styles.css      All styles
docs/             Copy of this manual
```

## Installation

1. **Install Node.js 18 or newer**
2. **Clone the repo alongside any and all dependencies**
    ```
    git clone https://github.com/lspent/INST377-WMATA-Dashboard.git
    cd INST377-WMATA-Dashboard
    npm install
    ```
3. **Get a WMATA API key** from https://developer.wmata.com
4. **Set up a Supabase account**, create a project and run the sql to setup the database

    ```sql
    create table public.readings (
      id           bigint generated always as identity primary key,
      created_at   timestamptz not null default now(),
      station_code text not null,
      line         text not null,
      track        text,
      next_min     integer not null,
      gap_min      integer
    );

    alter table public.readings enable row level security;

    create policy "Allow public read" on public.readings
      for select to anon using (true);

    create policy "Allow public insert" on public.readings
      for insert to anon with check (true);

    grant select, insert on public.readings to anon;
    grant usage, select on sequence public.readings_id_seq to anon;
    ```

5. **Create your ".env" file**
    ```
    SUPABASE_URL=https://your-project.supabase.co
    SUPABASE_KEY=your-publishable-key
    WMATA_API_KEY=your-wmata-key
    ```

## Running the App

**Local**

```
node index.js
```

From there, open on http://localhost:3000
Every change you make to **index.js** will require a restart

**Vercel**

1. Import the repo onto Vercel
2. Add on the enviormental variables during initiation

This ensures that every push to the main branch ensures it reflects automatically

## Tests

There are no automatic tests, besides testing the GET endpoints in your browser:

- http://localhost:3000/api/alerts → 6 line objects
- http://localhost:3000/api/stations → list of stations
- http://localhost:3000/api/predictions/A01,C01 → trains and summary for Metro Center
- http://localhost:3000/api/readings/A01,C01 → saved readings (`[]` if none yet)

To test the POST endpoint, wait 30 seconds after loading up a station page, and ensure
the rows show up on the Supabase's table

## API

All the endpoints utilized in this app will reply in a JSON format.
Station Codes are the codes used by WMATA like "A09", with transfer stations with multiple codes
joined together witha comma, such as metro center

### `GET /api/alerts`

Current rail alerts from WMATA, used for the status cards in the home page

```json
[
    {
        "line": "RD",
        "name": "Red",
        "color": "#BF0D3E",
        "alerts": [{ "type": "Delay", "description": "...", "updated": "..." }]
    }
]
```

### `GET /api/stations`

Every station from WMATA, with transfer stations merged into one entry, sorted by name

```json
[
    {
        "code": "A01,C01",
        "name": "Metro Center",
        "lines": ["RD", "BL", "OR", "SV"]
    }
]
```

### `GET /api/predictions/:code`

Live arrival predictions from WMATA for one station. Used by the arrival board.

- `trains`: all passenger trains, soonest first. The front end filters by direction and shows 5.
- `summary`: per line and direction, minutes until the next train (`nextMin`) and the gap to the train after it (`gapMin`, or `null` if only one train is predicted).

```json
{
    "station": "A01,C01",
    "trains": [
        {
            "line": "RD",
            "destination": "Shady Grove",
            "cars": "8",
            "min": "BRD",
            "minutes": 0,
            "track": "1"
        }
    ],
    "summary": [{ "line": "RD", "track": "1", "nextMin": 0, "gapMin": 7 }]
}
```

Returns `400` for an invalid station code and `502` if WMATA fails.

### `POST /api/readings`

Saves a station's summary to the readings table. The station page calls this after every board refresh.

Request body:

```json
{
    "stationCode": "A01,C01",
    "summary": [{ "line": "RD", "track": "1", "nextMin": 0, "gapMin": 7 }]
}
```

Response: `{ "saved": 1 }`. Invalid entries are skipped.

### `GET /api/readings/:code`

The latest 500 saved readings for one station, oldest first. Used by the reliability stats and chart.

```json
[
    {
        "created_at": "2026-12-20T19:25:00Z",
        "line": "RD",
        "track": "1",
        "next_min": 0,
        "gap_min": 7
    }
]
```

## Bugs and Limitations

- **Readings are only saved if the page is live** - As there is no background loading, we are unable to account
  for any gaps in recording time because the page is not loaded
- **Duplicate Requests** - The page does not account for traffic from multiple people, as both readings will be saved
- **No write protections** - There isn't technically any protection from anyone tring to inject bad data onto the POST endpoint
- **Limitation of Gaps** - Only basing our reliability on the average gap between trains may not result in the most accurate representation
  and may not account for delays and such well.
- **No Tests**

## Roadmap

- Automate the collection of data, have readings be saved on a schedule so history is not based on visitors.
- Better precise controls over the chart, with filters based off the hour/day of week
- Inclusion of Elevator and Escalator outages as a part of accessibility awareness
- Bus predicitons and alerts
- More statistics based testing for the reliability of lines/trains/stations.
