# Store submission checklist — Job Application Tracker

Tick each box (`- [x]`) as you go. Text to paste is in [`LISTING.md`](LISTING.md); images are in
[`images/`](images/) and [`../assets/icons/`](../assets/icons/).

## 0. Before you start

- [ ] Download `job-tracker-chrome.zip` and `job-tracker-firefox.zip` from the
      [latest release](https://github.com/Deityhub/job-application-tracker/releases/latest)
      (submit these exact files, so every store starts on the same version)
- [ ] OR Build the extension: `npm run build` (Chrome/Edge) and `npm run build:firefox` (Firefox)
- [ ] OR Create ZIPs:
  - `cd dist/chrome && zip -r ../job-tracker-chrome.zip .`
  - `cd dist/firefox && zip -r ../job-tracker-firefox.zip .`
- [ ] Regenerate store images: `./store/render.sh` (needs Google Chrome)
- [ ] Generate reviewable source package: `./store/source.sh` (produces `store/source/` and `store/source.zip`)
- [ ] Keep the privacy policy URL handy: https://gist.github.com/Deityhub/f6d804e5461730f5229e0762cb9e14b1
- [ ] Support contact: `contact@deityhub.com`

---

## 1. Firefox Add-ons (free)

### Account
- [ ] Sign in at https://addons.mozilla.org/developers/ with a Mozilla account
- [ ] Accept the developer agreement

### Submit current version
- [ ] **Submit a New Add-on** → **On this site**
- [ ] Upload **`job-tracker-firefox.zip`** and wait for validation: expect 0 errors, 0 warnings
- [ ] "Did you use a build tool or minify code?" → **Yes** (Vite build; provide the non-minified source from `store/source/` — see `store/source.sh`)
- [ ] Name: **Job Application Tracker**
- [ ] URL slug: **`job-tracker`**
- [ ] Summary: from LISTING.md → *Firefox Add-ons (AMO) → Summary*
- [ ] Description: LISTING.md → *Full description*
- [ ] Category: **Productivity**
- [ ] Support email: `contact@deityhub.com`
- [ ] License: your choice (e.g. *MIT*)
- [ ] Privacy policy: the gist URL
- [ ] Notes to reviewer: LISTING.md → *Notes to reviewer*
- [ ] Submit

### Listing images (Edit Product Page → Images → Edit)
- [ ] Add-on icon: **`assets/icons/icon-128.png`** (replaces the default puzzle piece)
- [ ] Screenshots: `store/images/screenshot-1.png`, `screenshot-2.png`, `screenshot-3.png`
- [ ] Save

### Connect the release pipeline
- [ ] https://addons.mozilla.org/developers/addon/api/key/ → **Generate new credentials**
- [ ] `gh secret set AMO_API_KEY --repo Deityhub/job-application-tracker` → paste the **JWT issuer**
- [ ] `gh secret set AMO_API_SECRET --repo Deityhub/job-application-tracker` → paste the **JWT secret**

> The add-on ID is fixed from this first upload on.

---

## 2. Chrome Web Store (US$5 one-time)

### Account
- [ ] Turn on 2-step verification for your Google account
- [ ] Register at https://chrome.google.com/webstore/devconsole and pay the US$5 fee
- [ ] Set and verify your publisher name and contact email

### Submit current version
- [ ] **New item** → upload **`job-tracker-chrome.zip`**

**Store listing tab**
- [ ] Description: LISTING.md → *Full description*
- [ ] Category: **Productivity**
- [ ] Language: **English**
- [ ] Store icon: **`assets/icons/icon-128.png`**
- [ ] Screenshots: `store/images/screenshot-1.png`, `screenshot-2.png`, `screenshot-3.png`
- [ ] Small promo tile: `store/images/promo-small-440x280.png`
- [ ] Support URL: the gist URL (or `contact@deityhub.com`)

**Privacy tab** (all from LISTING.md → *Chrome Web Store: Privacy practices tab*)
- [ ] Single purpose description
- [ ] Justification: `storage`
- [ ] Justification: `alarms`
- [ ] Justification: `notifications`
- [ ] Justification: `contextMenus`
- [ ] Justification: `scripting` / `activeTab`
- [ ] Justification: host permissions (job sites)
- [ ] Remote code: **No**
- [ ] Data usage: tick **no** data types
- [ ] Certify all three data-use statements
- [ ] Privacy policy URL: the gist URL

**Distribution tab**
- [ ] Visibility: **Public**, all regions
- [ ] **Submit for review** (expect a few days or more, because of the host permissions)

### Connect the release pipeline
- [ ] Copy the 32-letter **extension ID** from the item page
- [ ] Copy the **publisher ID** from the dashboard → **Account**
- [ ] Create OAuth credentials and a refresh token: https://github.com/fregante/chrome-webstore-upload-keys
- [ ] On the OAuth consent screen, set publishing status to **In production** (a token for an app in *Testing* expires after 7 days)
- [ ] `gh secret set CHROME_EXTENSION_ID --repo Deityhub/job-application-tracker`
- [ ] `gh secret set CHROME_PUBLISHER_ID --repo Deityhub/job-application-tracker`
- [ ] `gh secret set CHROME_CLIENT_ID --repo Deityhub/job-application-tracker`
- [ ] `gh secret set CHROME_CLIENT_SECRET --repo Deityhub/job-application-tracker`
- [ ] `gh secret set CHROME_REFRESH_TOKEN --repo Deityhub/job-application-tracker`

---

## 3. Microsoft Edge Add-ons (free)

### Account
- [ ] Register for the Microsoft Edge program at https://partner.microsoft.com/dashboard/microsoftedge/ (as an individual)

### Submit current version
- [ ] **Create new extension** → upload **`job-tracker-chrome.zip`** (Edge uses the Chrome zip)

**Availability**
- [ ] Visibility: **Public**, all markets

**Properties**
- [ ] Category: **Productivity**
- [ ] Privacy policy URL: the gist URL (required because of the host permissions)
- [ ] Website / support contact: the gist URL or `contact@deityhub.com`

**Store listing (English)**
- [ ] Description: LISTING.md → *Full description*
- [ ] Search terms (up to 7): LISTING.md → *Search terms*
- [ ] Extension logo: `store/images/logo-300.png`
- [ ] Small promotional tile: `store/images/promo-small-440x280.png`
- [ ] Screenshots: `store/images/screenshot-1.png`, `screenshot-2.png`, `screenshot-3.png`

**Submit**
- [ ] Notes for certification: LISTING.md → *Notes to reviewer*
- [ ] **Publish** (review takes up to 7 business days)

### Connect the release pipeline
- [ ] Copy the **Product ID** from the extension's overview page
- [ ] Partner Center → Microsoft Edge → **Publish API** → enable the new experience → **Create API credentials**
- [ ] `gh secret set EDGE_PRODUCT_ID --repo Deityhub/job-application-tracker`
- [ ] `gh secret set EDGE_CLIENT_ID --repo Deityhub/job-application-tracker`
- [ ] `gh secret set EDGE_API_KEY --repo Deityhub/job-application-tracker`
- [ ] Calendar reminder: **renew the Edge API key every 72 days** and update `EDGE_API_KEY`

---

## 4. When all three are done

- [ ] All three stores have **approved** the current version (don't merge the next `dev` → `main` before this: stores usually
      reject an automated upload while the previous version is still in review)
- [ ] All 10 store secrets are set: `gh secret list --repo Deityhub/job-application-tracker`
- [ ] From now on, merging `dev` → `main` publishes the next version to all three stores automatically.
      If one store's job fails, fix it and use **Re-run failed jobs** on that workflow run.

## Later (optional)

- [ ] Safari: Apple Developer Program, Xcode converter, App Store Connect
- [ ] Test on real devices: Safari on iPhone/iPad, Firefox on Android
- [ ] Branch protection for `main` and `dev` (needs GitHub Pro or a public repo)
