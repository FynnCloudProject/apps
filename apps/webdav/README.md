# WebDAV

Headless WebDAV service for mounting your FynnCloud storage as a network drive in macOS Finder, Windows Explorer, Cyberduck, rclone, or any other WebDAV client.

*(WebDAV runs in the background without an App Switcher entry—connect directly using a WebDAV client below.)*

## Connecting

WebDAV uses an App-Specific Password rather than your regular account password:

1. Open **Settings → Security → App-Specific Passwords** in FynnCloud and generate a new password (starts with `fc_app_...`).
2. Connect in your WebDAV client with:
   - **Server URL**: `https://<your-fynncloud-domain>/api/apps/webdav/proxy`
   - **Username**: Your FynnCloud username
   - **Password**: Your `fc_app_...` password

## Clients

- **macOS Finder**: Press `⌘K` (**Go → Connect to Server**), enter the Server URL, select **Registered User**, and sign in.
- **Windows Explorer**: Right-click **This PC → Map network drive**, enter the Server URL, check **Connect using different credentials**, and sign in.
- **Cyberduck / Mountain Duck**: Select **WebDAV (HTTPS)**, set the path to `/api/apps/webdav/proxy`, and sign in.
