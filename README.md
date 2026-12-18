# Tally

**Your little TV universe.**

Tally is a self-hosted TV show tracker for following series, seeing what is coming up, tracking episode progress, and optionally searching for and sending torrents to a download client.

## Features

- Calendar for upcoming and recently aired episodes, with optional artwork from followed shows
- Personal show library, favorites, and episode watch state
- Multiple profiles with role-based administration
- Show discovery and episode schedules
- Optional backdrops and posters from TMDB and Fanart.tv
- Manual torrent search through Jackett/Torznab
- Optional torrent downloads through qBittorrent, with download monitoring
- Background schedules, activity logs, statistics, and configurable bell notifications
- Manual and scheduled backups with restore validation
- Per-profile Password or No authentication access
- Per-profile localization, including English and Ukrainian, with custom locale support
- Responsive light/dark web interface

Torrent downloads are off by default. You can enable search and downloads independently.

Use the header on desktop or the bottom bar on mobile to move between Calendar, My shows and any enabled torrent views. The profile menu opens account and administration pages.

In **Profile** and **Settings**, choose a section on the left. On smaller screens, open the sidebar with the button beside the page title.

In Calendar, toggle **On the horizon** to give the grid more room or see upcoming episodes. **Compact calendar** reduces spacing in Month and Week. The browser remembers these desktop choices for each profile. Month fits the screen. On phones, tap a day’s show titles to see all its releases.

In My shows, switch between the poster grid and a list, or sort by title or premiere date. Downloads can be filtered by status and sorted by date or progress.

Use **Account → Interface** to choose System, Light or Dark and turn the Calendar backdrop on or off. When enabled, the calendar rotates through artwork from followed shows on reload and return visits.

## Quick start

```yaml
services:
  tally:
    image: lappenhappen/tally:latest
    container_name: tally
    restart: unless-stopped
    ports:
      - "8080:8080"
    environment:
      - PUID=1000
      - PGID=1000
      - TZ=Etc/UTC
    stop_grace_period: 30s
    security_opt:
      - no-new-privileges:true
    cap_drop:
      - ALL
    cap_add:
      - CHOWN
      - SETGID
      - SETUID
    volumes:
      - tally-config:/config

volumes:
  tally-config:
```

## Integrations

### Show artwork

Open **Settings → Integrations → Artwork** as an administrator. Enter either or both credentials and select **Save changes**.

To remove a saved credential, select **Reset** next to that provider's **Test connection** button, then **Save changes**. **Revert changes** cancels unsaved edits.

- Use the **API Read Access Token** from [TMDB API settings](https://www.themoviedb.org/settings/api).
- Use a **project API key** from [Fanart.tv](https://fanart.tv/get-an-api-key/).

Calendar alternates the first choice between TMDB and Fanart.tv across shows and switches the first choice for each show on the next pass. It checks the second service only if the first has no suitable background or the image fails to load. Posters use TMDB first, then Fanart.tv. TVmaze provides fallback artwork when no preferred source is available. You can use Tally without adding keys. These credentials apply to every profile and are included in database backups. Leave a saved field blank to keep it or use its clear checkbox to remove it.

Select **Test credentials** beside either field to check it without saving. Leave the field blank to test its saved value. A failed connection may prevent verification even when the credential is valid.

The **Artwork cache** panel updates automatically as Tally caches and removes artwork across profiles. You can clear the cache after confirmation. Tally fetches images again as needed. Browser caches and saved credentials are unaffected.

### Other integrations

Tally works without torrent integrations. When wanted, configure them under **Settings**:

- **Torrent search:** Jackett base URL and API key
- **Torrent download:** qBittorrent connection details
- **Notifications:** webhook or Discord destinations

### Background jobs

Open **Settings → Operations → Jobs** to change a schedule, run a job or review recent runs. Switching a job on or off saves immediately. To change its timing, choose a preset or enter a five-field cron expression, then select **Save changes**. Schedules use server time. Previews show your local time.

| Job | Default | What runs |
| --- | --- | --- |
| Metadata sync | Hourly | Checks TVmaze only for followed shows due for an update. |
| Torrent automation | Off, every 15 minutes when enabled | Searches Jackett for selected shows, submits matching episodes to qBittorrent and checks tracked downloads. |
| Automatic backup | Daily at 03:00 | Creates and verifies a local archive, then applies the automatic backup limit set in **Maintenance → Backups**. |
| Maintenance | Daily at 03:30 | Clears expired sessions and prunes old cache files and history locally. |

## Recommended deployment

Tally is intended for a trusted self-hosted environment or local network.

- Prefer Docker Compose and keep `/config` on persistent storage.
- Do not port-forward Tally directly to the public internet.
- For remote access, prefer a VPN/private network or an HTTPS reverse proxy with authentication enabled.
- Use Password authentication for profiles when access extends beyond a fully trusted network.
- Configure automatic backups and occasionally verify that your backup storage is available.
- Keep Tally, Jackett, and qBittorrent on trusted network paths where possible.

A profile configured with No authentication can be entered by anyone who can reach Tally.

Open **Account → Security** and select **Manage authentication** to set a first password. To change it later, enter the current password and the new password twice. Saving signs out other sessions for that profile. Administrators can reset another profile's password under **Profiles → Authentication**.

## Data and backups

Tally stores its SQLite database, settings, locales, and backups below `/config` in the container. Application-managed credentials stored in Tally are included in protected backups; transient caches and environment-provided secrets are not.

Backups can be created and restored from the web interface or CLI. See **Command-line tools** below for CLI usage.

## Command-line tools

Run maintenance commands inside the existing container:

```bash
docker exec -it tally tally reset-password
docker exec -it tally tally reset-password <profile-id-or-unique-name>
docker exec -it tally tally backup
docker exec -it tally tally restore <backup>.zip
docker exec -it tally tally verify-backup <backup>.zip
docker exec -it tally tally delete-backup <filename>.zip
```

Running `reset-password` without a profile lists profiles and IDs. Running `restore` or `verify-backup` without a filename lists available backups. Run `docker exec tally tally help` for the full command list and usage.

## Localization

English and Ukrainian are bundled. Language is selected per profile, and missing translation keys fall back to English.

Bundled locale files in `/config/locales` are managed by Tally and reconciled on startup. Custom translations should use their own unique locale filename; those files are validated and hot-reloaded without restarting Tally.

See [docs/LOCALIZATION.md](docs/LOCALIZATION.md) for the locale format and translation workflow.
