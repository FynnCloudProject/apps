# Mail

Multi-account email client for FynnCloud.

## Features

- Connect multiple IMAP and SMTP accounts with automatic server discovery and encrypted credentials.
- Unified inbox, conversation threads, tags, VIP contacts, and automatic filter rules.
- Snooze, follow-up reminders, undo send, scheduled send, signatures, templates, and out-of-office replies.
- Remote image blocking with a trusted senders list, sender authentication checks, and one-click unsubscribe.
- Attach or save files with FynnCloud Files (**Send by Mail** on any file, **Open in Mail** for `.eml`), import `.ics` invites into Calendar, share emails in Talk, search across mailboxes with Unified Search, and triage or draft emails with Ask AI.

## Network & Permissions

- **Outbound network access (`network:egress`)**: Mail requests the `network:egress` permission so its container can connect directly to your external IMAP and SMTP mail servers (attached to `fynncloud-apps-egress` in Docker/AIO, or labeled `fynncloud.ch/network-egress: "true"` in Kubernetes). Other apps remain isolated without outbound internet access.
