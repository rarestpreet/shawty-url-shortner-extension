<p align="center">
  <img src="icons/Shawty_Banner.png" alt="Shawty Banner" width="100%">
</p>

# ⚡ Shawty URL Shortener - Chrome Extension (Manifest V3)

[![GitHub Stars](https://img.shields.io/badge/GitHub-Star%20Repo-blue?logo=github&style=for-the-badge)](https://github.com)
[![GitHub Forks](https://img.shields.io/badge/GitHub-Fork%20Repo-orange?logo=github&style=for-the-badge)](https://github.com)
[![Manifest V3](https://img.shields.io/badge/Chrome%20Extension-Manifest%20V3-success?style=for-the-badge&logo=googlechrome)](manifest.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-purple?style=for-the-badge)](LICENSE)

A privacy-focused, intelligent **Chrome Extension (Manifest V3)** that can detect copied long URLs and shorten them without manual intervention via the **Shawty** backend.

---

## 🌟 Support the Project: Star & Fork!

If you find Shawty helpful or use it in your daily browsing:

> **⭐ Star this repository** on GitHub to show your support and follow ongoing development!  
> **🍴 Fork this repository** to customize, contribute new features, or self-host your own instance!
>
> 💡 **Why Star or Fork?**  
> Connecting your GitHub username in the extension checks whether you have starred or forked the Shawty repository. Doing so unlocks the **Unlimited Cloud Tier**, lifting the 10 URLs/day guest limit and enabling bidirectional cloud sync across all your devices!

---

## ✨ Features

- **Automatic Copy Detection**: Detects copied qualifying URLs ($\ge 35$ characters) and shortens them seamlessly without manual intervention.
- **100% Privacy-Preserving**:
  - Non-URLs are discarded immediately in memory.
  - Zero arbitrary copied text is ever sent to the server or persisted to storage.
  - **Never automatically overwrites your clipboard** — user retains full control with explicit 1-click **Copy** buttons.
- **Context Menus**: Right-click any hyperlink, selected text, or page background to shorten immediately.
- **Two-View Segmented Carousel UI**:
  - **Shorten View**: Manual input with URL validation, quota indicators, and recent shortened link card.
  - **Recent Links View**: History of your last 25 shortened links with source attribution tags (`[Page Copy]`, `[Manual Input]`, `[Context Menu]`).
- **Quota & Tier System**:
  - **Guest Tier**: **5 shortens / minute** (RLaaS `/guest/shorten`) with automatic `X-Guest-ID` tracking.
  - **Connected Account Tier**: **Unlimited URLs** + cloud link synchronization.
  - **429 Rate Limit Notifications**: If the daily limit is hit, non-intrusive desktop notifications and status badges (`!`) alert you immediately.
- **Dynamic Connection Monitoring**: Live health check badge showing whether the backend API is online or unreachable.

---

## 🌐 Finding the Latest Working `BASE_URL`

The extension communicates with the Shawty Shortener API backend. You can find the active endpoint and configure it as follows:

| Environment | Endpoint URL | Status Check |
| :--- | :--- | :--- |
| **Official Production API** *(not deployed yet)* | `https://shawty.hopto.org` | [`https://shawty.hopto.org/api/health`](https://shawty.hopto.org/api/health) |
| **Official Web Frontend** *(not deployed yet)* | `https://shawty.hopto.org` | Open in browser to manage cloud links or sign up |
| **Local Development** | `http://localhost:8080` | Local Go/Node/Express Shawty server |

### Where to Find the Working `BASE_URL`:
1. **In `.env.example`**: The `.env.example` file in the root of this extension contains the official production endpoint *(not deployed yet)*:
   ```env
   BASE_URL=https://shawty.hopto.org
   ```
2. **In [utils/storage.js](utils/storage.js)**: The fallback default is declared as *(not deployed yet)*:
   ```javascript
   export const DEFAULT_API_BASE = 'https://shawty.hopto.org';
   ```
3. **In the Extension Popup**: The top-right badge dynamically pings `${BASE_URL}/api/health` and shows a green **Online** or red **Offline** indicator. Hovering over the badge displays the exact URL currently connected.

---

## 🚀 How to Install (Under 60 Seconds)

Works on all modern Chromium browsers: **Google Chrome**, **Brave**, **Microsoft Edge**, **Vivaldi**, and **Arc**.

> 💡 **Zero Tool Installation Required!**  
> You do **not** need Node.js, Python, Git, or even a GitHub account. The extension is pure, lightweight JavaScript that runs natively in your browser.

---

### 🟢 Method 1: For Everyone (No Coding / No Terminal Needed)

1. **Download the Extension**:
   - Click the green **`<> Code`** button at the top-right of this GitHub page and select **`Download ZIP`**.
   - Extract (unzip) the downloaded `.zip` file on your computer.

2. **Open Extensions in Your Browser**:
   - In your browser address bar, navigate to:
     - **Chrome / Brave**: `chrome://extensions`
     - **Edge**: `edge://extensions`
   - Toggle **ON** the **Developer mode** switch in the top-right corner.

3. **Load the Extension**:
   - Click the **`Load unpacked`** button in the top-left corner.
   - Select the unzipped folder (the folder containing `manifest.json`).

4. **Pin & Start Shortening!**:
   - Click the 🧩 **Extensions puzzle icon** in your browser toolbar and click the **Pin (📌)** icon next to **Shawty**.
   - That's it! Copy any link on any website (≥ 35 chars) or click the popup icon to shorten instantly.

---

### 💻 Method 2: For Developers (Git & Custom Backend)

```bash
# 1. Clone the repository
git clone https://github.com/rarestpreet/shawty-url-shortner-extension.git
cd shawty-url-shortner-extension

# 2. (Optional) If developing against local backend, create .env
cp .env.example .env
# By default, .env targets http://localhost:8080
```

3. Open `chrome://extensions`, enable **Developer mode**, and click **`Load unpacked`** pointing to this directory.

---

## ⚙️ Backend Connection & Configuration

The extension is designed to **work seamlessly out-of-the-box**:
- **Zero Configuration Needed**: If `.env` is omitted, the extension automatically connects to the official hosted backend (`https://shawty.hopto.org`).
- **Local Development**: If you are hosting the backend locally, ensure your `.env` contains:
  ```env
  BASE_URL=http://localhost:8080
  ```
- **Live Status Indicator**:
  - The badge at the top-right of the popup displays a green **Online** dot when connected, or red **Offline** if unreachable. Hovering over the badge shows the exact URL in use.

---

## 🔄 How the Shortening Pipeline Works

All intake channels converge into a centralized pipeline:

```
Candidate Input (Copied URL / Context Menu / Manual Form)
                              ↓
             Validate URL (min length ≥ 35 chars)
                              ↓
                   Call Shawty API (POST /api/shorten)
                  [Attaches X-Guest-ID or Bearer Token]
                              ↓
            Success                          Failure (429 / Error)
               ↓                                       ↓
   Save to local history                  Trigger 429 Notification
   Update Action Badge (✓)                Set Action Badge (!)
   Show success notification              Show error toast in popup
```

### Rate Limiting & Quotas:
- **Guest Users**: Limit is **5 shortens per minute** (connected users: 10 per minute).
- **Rate Limit Trigger (HTTP 429)**:
  - Background Service Worker displays a desktop notification:  
    *`URL shortening failed: the server rate-limit message (HTTP 429).`*
  - Badge turns to a red alert mark (`!`).
  - Popup manual form shows a dedicated error toast with upgrade instructions.
- **Connect GitHub Account**: Open Extension Settings (⚙️ icon) > enter your GitHub username > click **Connect**. Once verified (via Star/Fork), your limit is upgraded to unlimited.

---

## 📂 Project Structure

```
url-shortner-extension/
├── background/       # Central background service worker, lifecycle & desktop notifications
├── content/          # Content scripts for webpage copy event detection
├── offscreen/        # Offscreen document handling background operations
├── popup/            # Extension UI (Shorten & Recent Links views, styling & state)
├── services/         # API client & URL validation services
├── utils/            # Storage, state management & deduplication utilities
├── icons/            # Extension branding, badges & promotional assets
├── manifest.json     # Manifest V3 extension configuration
└── .env.example      # Environment variables template
```

---

## 🔒 Permissions & Security

| Permission | Purpose |
| :--- | :--- |
| `storage` | Stores user preferences, local link history, and authentication session token. |
| `notifications` | Displays desktop alerts when links are shortened or when rate limits (429) are reached. |
| `contextMenus` | Adds right-click options ("Shorten this link with Shawty"). |
| `clipboardRead` | Allows background detection of copied URLs. |
| `offscreen` | Grants access to an offscreen DOM context required for background operations in Manifest V3. |

---

## ❓ Troubleshooting

**Q: The status badge says "Offline".**  
- Verify that your `BASE_URL` in `.env` is reachable.
- Visit `${BASE_URL}/api/health` in your browser. If using local development, ensure your backend server is running on `http://localhost:8080`.
- After changing `.env`, go to `chrome://extensions/` and click the **Reload** (circular arrow) icon on the Shawty card.

**Q: Shortening fails with "Too many attempts (429)".**  
- Guest users receive 10 URL shortenings per day.
- Open the extension > click **Settings (⚙️)** > enter your GitHub username and click **Connect**. Ensure you have starred or forked the repo to unlock the unlimited tier.

**Q: URLs under 35 characters are not auto-shortening.**  
- By design, Shawty enforces a 35-character minimum threshold for automatic interception to prevent unnecessary shortening of already short domains. You can manually shorten any valid URL in the popup.

---

## 📄 License

This project is licensed under the [MIT License](LICENSE).
