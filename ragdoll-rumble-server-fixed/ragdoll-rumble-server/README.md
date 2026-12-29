# Ragdoll Rumble server

## Run it
1. Install Node.js (LTS) from nodejs.org.
2. Open this folder in VS Code, then open Terminal > New Terminal.
3. Run `npm install` (first time only).
4. Run `npm start`.
5. Open http://localhost:3000 in your browser.

## Play with others
- Everyone in a room must ready up; once all players are ready, a 20-second countdown starts.
- Quick Match asks each player to choose a map, then pairs players who chose the same one. Private-room hosts can choose a map before the match starts.
- Same Wi-Fi: find your computer's IP address (`ipconfig` or `ifconfig`) and have others open `http://YOUR-IP:3000`.
  Allow Node.js through the firewall if asked.
- Over the internet: deploy this folder to a Node host that supports WebSockets (build: `npm install`, start: `npm start`).

The player who created the room runs the match, so they should keep the game visible.
