# M1.1 visual validation instructions

No screenshot artifacts are claimed in this package. Chrome, Edge, Chromium, Playwright, and local Playwright packages were unavailable. Firefox 161 was present, but a headless capture against the local Vite server did not complete and produced no image files.

Start the required local preview from the M1.1 worktree:

```text
node .\node_modules\vite\bin\vite.js --host 127.0.0.1 --port 4173
```

Review at desktop width 1440px and mobile width 390px:

- `/`
- `/countries`
- `/__preview/countries/{united-states,canada,united-arab-emirates,united-kingdom,australia,south-africa,saudi-arabia,jamaica,new-zealand,ireland}`
- `/solutions`
- `/__preview/solutions/{vehicle-rental-software,car-rental-software,truck-rental-software,van-rental-software,luxury-car-rental-software,exotic-car-rental-software,commercial-vehicle-rental-software,corporate-vehicle-rental-software,airport-car-rental-software,fleet-rental-management-software,long-term-vehicle-rental-software,pickup-truck-rental-software}`

Check navigation, footer links, text wrapping, CTA destinations, pricing fallback, noindex preview metadata, mobile menu, and the absence of preview links on public production routes. Product-owner visual acceptance is still required.
