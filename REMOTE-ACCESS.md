# Explorer on PC and phones

Explorer runs the dashboard, records and Qwen on your Windows PC. Chrome is the chosen desktop browser. GitHub stores a private copy of the source; it does not host the running dashboard or back up your private records.

## Current delivery status

The responsive layout, mobile navigation, install metadata, local launcher and optional private HTTPS gateway are implemented. Local fixture verification is separate from real browser/device acceptance. Chrome's agent connection currently reports `Browser is not available: chrome`; the user-approved in-app preview also fails its saved-permission check. The original 12 visible browser/device checks remain open. NetBird 0.83.1 is installed as a running Windows service and reports Connected with an assigned mesh address, but zero other peers. Neither phone is enrolled or tested over cellular. Do not call this a finished remote deployment.

## Desktop

Install current-user shortcuts with PowerShell 7:

```powershell
& .\scripts\Install-Explorer-Shortcut.ps1 -Location Both
```

The shortcut starts this checkout with hidden helpers, verifies its data/export paths, then opens Chrome at `http://127.0.0.1:48765` in an app window. It uses the bundled Explorer icon. It never stops Ollama or other applications. Windows taskbar pinning is a separate UI step: pin **Explorer Field Guide**, whose target is the startup launcher. A Chrome-only pin does not start the local server. The installer does not claim to pin it.

## Why private networking

A phone outside home cannot reach the PC's loopback address. NetBird supplies an encrypted private route between enrolled devices. Its Free plan currently covers up to five users and 100 machines; confirm the actual account is on Free, not a paid trial or add-on. The coordination service receives device/account metadata and may relay encrypted traffic. Explorer data and AI stay on the PC; viewed data is sent to the authorized phone. This arrangement is free networking, not an entirely offline system.

Official references checked 2026-11-19: [pricing](https://netbird.io/pricing), [architecture](https://docs.netbird.io/about-netbird/how-netbird-works), [NetBird releases](https://github.com/netbirdio/netbird/releases).

The PC must be powered on, awake, online, with Explorer and the private gateway running. Loss of power, sleep, home internet, phone coverage or NetBird connectivity interrupts access. No public router port forwarding, public tunnel, paid hosting, exit node, remote desktop, SSH or exposed Ollama endpoint is needed.

## Activation checklist — still pending

1. Create a NetBird Free account yourself and enroll this PC and both phones. Keep payment details and paid features out of setup. Sign-in and phone permission/certificate screens must be completed by their owner. Use separate accounts for the two people.
2. Use the signed official Windows installer. The verified 0.83.1 MSI is under `G:/AI/Cache/Explorer/NetBird-0.83.1`; it installed protected executables under `C:/Program Files/NetBird` and a running automatic service. Do not register a privileged service from the earlier user-writable portable staging folder. Complete Connect/sign-in through NetBird. Its installer currently uses `C:/ProgramData/NetBird`; relocation of configuration/log/state to `G:/AI/Data/ExplorerRemote/NetBird` remains pending a supported service reconfiguration and recovery check. Do not create a second client/service or move active identity files while it is writing.
3. In NetBird, create dedicated groups for this PC and exactly the two enrolled phones. Add a one-way TCP 48767 phones-to-PC policy, then remove the default ALL-to-ALL policy. Keep client/server routes and SSH disabled; do not disable NetBird's firewall. Match the Windows firewall inbound rule to this exact mesh interface, local mesh IP, the two phone mesh IPs and TCP 48767. No general LAN/internet listener.
4. Record the actual PC FQDN, mesh interface/IP and public key, plus each phone IP/public key from the authorized peer map. Do not invent these values. Run `node scripts/setup-remote.mjs --help` and supply those values. Setup verifies the actual interface and bounded NetBird status before writing configuration. It prompts locally for a private CA signing password; never put it in chat, arguments or environment variables.
5. Setup creates an encrypted CA signing key and separate server leaf key, plus `remote/PHONE-SETUP.txt` and a public `root-cert.cer`. Transfer **only the public root certificate** directly to each phone, verify its SHA-256 fingerprint against the local PC and install/trust that certificate through the phone's normal settings. Never copy CA/server private keys. Never bypass HTTPS warnings. Exact steps depend on Android/iPhone.
6. Start the gateway with `node scripts/start-remote.mjs`. It binds only the verified NetBird IPv4 address on port 48767, forwarding to fixed loopback Explorer on 48765. It rejects missing or mismatched network identities. No fallback to 0.0.0.0 or the home LAN.
7. On the PC, use `node scripts/pair-remote.mjs pair braeden-phone` and `node scripts/pair-remote.mjs pair roommate-phone`. Each prints only a private local token-file path. Open the phone URL shown in the file and enter that phone's one-use token directly. Do not put tokens in URLs, logs or messages. Tokens expire after 30 minutes.
8. With Wi-Fi turned off on each phone, verify valid HTTPS, login, navigation, an isolated approved test record, conflicting edits, download/photo handling, logout and reconnect. Verify an unpaired device cannot reach records. Record actual results before marking remote access complete. Do not use fabricated production records as evidence.

## Shared workspace and sessions

Both people can see and edit the same records, photos, expenses and research. This is not account-separated storage. The full-backup import endpoint is owner-only; normal editing uses whole-workspace state and both editors can replace/delete shared records. Do not invite anyone who should not have those rights.

The gateway verifies peer identity, exact Host/Origin, a Secure HttpOnly SameSite cookie and a CSRF token on writes. Pairing is rate limited and stored as hashes. Remote shutdown is forbidden. Responses containing private data are not cached. Revision checks prevent silently overwriting a newer save, but there is no live collaborative merge or automatic retry.

Provisioning checks both enrolled phones. At runtime the gateway checks the requesting phone and PC identities; removing one phone no longer disables the other. A missing management connection or mismatched identity fails closed. An expired API session leaves the current form mounted and offers a reconnect dialog. After entering a fresh one-use token, deliberately save again; failed writes are never silently replayed. A delayed failure from an older session cannot expire a newly paired session.

Sessions expire after 12 hours idle or seven days total; logout and expiry require a fresh local pairing token. Revoke a phone immediately with `node scripts/pair-remote.mjs revoke braeden-phone` (or `roommate-phone`, or `all`), then remove a lost device from NetBird. The current pairing scheme deliberately needs PC access to renew a session; it is not unattended permanent access.

The server certificate lasts 90 days. Renew before expiry with `node scripts/setup-remote.mjs --renew`, using the same CA password, then cleanly restart only the private gateway. Existing phone root trust remains valid. Preserve encrypted CA backups privately; remove this specific phone root certificate when retiring access.

Availability acceptance still needs verified startup/recovery after a PC restart, certificate-expiry visibility and the account's periodic NetBird reauthentication policy. No automatic gateway startup or certificate renewal is currently installed. Account settings and device login expiration must be checked before claiming unattended access; do not weaken every device's authentication to solve a PC-only availability issue.

## Mobile and offline behavior

Responsive CSS uses touch-sized controls, safe-area padding and a navigation drawer. Installation metadata and icons are supplied. Actual phone installation/layout are still acceptance tasks.

The service worker stores only an empty offline-help screen and fixed public support assets. It does not cache records, photos, API responses, exports, dashboard HTML or failed writes. There is no offline save queue. To take research out without connectivity, explicitly export a field pack, transfer it to the phone, and test that copied HTML with networking disabled. A saved pack contains whatever private content you chose to include; keep it private.

## Source and records

The private repository excludes runtime data, exports, logs, local configuration, certificates, tokens, model weights and generated evidence. Keep a separate private data backup. A source clone is not a restored workspace and requires its own verified local model configuration. No GitHub Actions, Pages or cloud app hosting is enabled by this project.

If the first TLS setup was interrupted after creating its CA but before saving configuration, retain that CA and repeat the same verified identity flags with `--resume`. Enter the original CA signing password. This creates a new leaf signed by the existing root, preserving any phone trust; it refuses to replace an existing configuration. Use `--renew` only when configuration already exists. If the CA or its password is unavailable, stop and explicitly plan a new trust enrollment instead of deleting or silently rotating keys.

Provisioning and rare offline repair require PowerShell7 available as pwsh.exe on Windows. If a crash leaves a damaged auth/gateway lock, stop the private adapter normally and run `node scripts/repair-remote-auth.mjs --repair`. It refuses live owners, open handles, an active gateway listener or concurrent repair. It archives only abandoned lock metadata and preserves auth.json; it never kills processes or resets credentials. Revoking a device prevents subsequent authorization, but does not roll back a request already accepted.
