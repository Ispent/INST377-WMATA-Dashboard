# Metro Reliability Dashboard

**Live site:** https://inst-377-wmata-dashboard.vercel.app/

## Description

The Metro Reliability Dashboard is a web app for the Metro system in the
Washington DC Area. It displays any live service alerts for each line, alongside the
information for the next trains that will be arriving at any station, with filters for direction.

The app also builds its own history to determine reliability for each station. Every time the board
refreshes, which is every 30 seconds, saves the wait time and gap between trains per each line.
These saved readings are then turned into statistics and is charted to show service over time.

## Target Browsers

- **Desktop:** current versions of Chrome, Edge, Firefox, and Safari
- **Mobile:** Should work on Safari on iOS and Chrome on Android (Note that the app is designed for desktop first)

---

# Developer Manual

https://github.com/Ispent/INST377-WMATA-Dashboard/blob/main/docs/devman.md
