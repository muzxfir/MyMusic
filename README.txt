MyMusic starter website

WHAT WORKS IN THIS STARTER
- Responsive dark music-library interface for phone and laptop.
- Add audio files from your device.
- Audio files are saved in this browser's IndexedDB and can be played offline after they have been added.
- Search, play, pause, skip, and seek.
- PWA shell caching for offline app loading after the first visit.

IMPORTANT LIMITATIONS
- This is the first local prototype, not yet a cloud-synced/private-account website.
- Songs are stored separately on each browser/device. Uploading on your phone does not automatically put them on your laptop.
- Browser storage can be cleared by clearing site data. Keep original audio files backed up.
- Playlist creation, account login, cloud sync, and importing from external music services are not connected yet.
- Use audio files you own or are legally allowed to download and store. This app does not bypass streaming-service protections or copyright restrictions.

HOW TO RUN
1. Extract this ZIP.
2. Upload the MyMusic folder to a static host that provides HTTPS (for example, a static website host), or run a local development server.
3. Open the site in Chrome/Edge.
4. Add audio files using "Add songs".
5. To install on mobile, open the site in the browser and choose "Install app" or "Add to Home Screen".

For local testing with Python installed:
  python -m http.server 8000
Then open http://localhost:8000

NEXT DEVELOPMENT STEP
Connect a backend such as Supabase for private email/password authentication, cloud song storage, and sync between devices. Never publish backend service-role keys in browser code.
