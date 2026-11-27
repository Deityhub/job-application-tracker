/* ==========================================================================
   Job Tracker — Content Script & Floating Capture Pill (Direction 2)
   - Injects a Shadow-DOM isolated #232B32 floating pill with Concept B badge
   - Syncs live saved state with chrome.storage.local & SPA route changes
   - Extracts structured job data (JSON-LD + job board selectors) for Popup
   ========================================================================== */

import type { JobApplication, JobSource } from "@shared/types";

interface ExtractedJobData {
  title: string;
  company: string;
  url: string;
  salary?: string;
  location?: string;
  source?: string;
  snippet?: string;
  currency?: string;
}

const HOST_ELEMENT_ID = "job-tracker-floating-pill-host";
const CANDIDATE_STORAGE_KEYS = [
  "applications",
  "jobs",
  "jobApplications",
  "job_applications",
] as const;

const TRACKING_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "ref",
  "source",
  "fbclid",
  "gclid",
  "trk",
  "currentjobid",
]);

/* ==========================================================================
   1. URL Normalization (Matches Popup & Options Duplicate Detection)
   ========================================================================== */
function normalizeJobUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    parsed.hash = "";
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (TRACKING_PARAMS.has(key.toLowerCase())) {
        parsed.searchParams.delete(key);
      }
    }
    parsed.pathname = parsed.pathname.replace(/\/+$/, "") || "/";
    return parsed.toString().toLowerCase();
  } catch {
    return rawUrl.trim().replace(/\/+$/, "").toLowerCase();
  }
}

/* ==========================================================================
   2. Structured Job Metadata Extraction (JSON-LD + Job Board Selectors)
   ========================================================================== */
function readText(selectors: string[]): string {
  for (const selector of selectors) {
    const el = document.querySelector(selector);
    const text = el?.textContent?.replace(/\s+/g, " ").trim();
    if (text) return text;
  }
  return "";
}

function extractFromJsonLd(): Partial<ExtractedJobData> {
  const scripts = Array.from(
    document.querySelectorAll<HTMLScriptElement>(
      'script[type="application/ld+json"]',
    ),
  );

  for (const script of scripts) {
    try {
      const raw = JSON.parse(script.textContent || "{}");
      const items = Array.isArray(raw)
        ? raw
        : raw["@graph"]
          ? raw["@graph"]
          : [raw];

      for (const item of items) {
        if (item && item["@type"] === "JobPosting") {
          const title = typeof item.title === "string" ? item.title.trim() : "";
          const company =
            typeof item.hiringOrganization?.name === "string"
              ? item.hiringOrganization.name.trim()
              : "";

          let salary = "";
          const baseSalary = item.baseSalary?.value;
          if (baseSalary) {
            const currency = item.baseSalary?.currency || "";
            if (
              typeof baseSalary.minValue !== "undefined" &&
              typeof baseSalary.maxValue !== "undefined"
            ) {
              salary =
                `${currency} ${baseSalary.minValue} – ${baseSalary.maxValue}`.trim();
            } else if (typeof baseSalary.value !== "undefined") {
              salary = `${currency} ${baseSalary.value}`.trim();
            }
          }

          // Extract location from JSON-LD
          let location = "";
          const jobLocation = item.jobLocation;
          if (jobLocation) {
            if (typeof jobLocation === "string") {
              location = jobLocation.trim();
            } else if (jobLocation.address) {
              const addr = jobLocation.address;
              const parts = [
                addr.addressLocality,
                addr.addressRegion,
                addr.addressCountry,
              ].filter(Boolean);
              location = parts.join(", ");
            } else if (jobLocation.name) {
              location = jobLocation.name.trim();
            }
          }

          return { title, company, salary, location, currency: item.baseSalary?.currency || "" };
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks on host page
    }
  }

  return {};
}

async function extractJobData(): Promise<ExtractedJobData> {
  const currentUrl = window.location.href;
  const host = window.location.hostname.toLowerCase();
  const ld = extractFromJsonLd();

  let title = ld.title || "";
  let company = ld.company || "";
  let salary = ld.salary || "";
  let location = ld.location || "";
  let currency = ld.currency || "";
  let source = "manual";

  // Check if auto-detect is enabled in settings
  const settings = (await chrome.storage.local.get("settings")) ?? {};
  const autoDetectEnabled = settings.settings?.autoDetectEnabled ?? true;

  if (autoDetectEnabled) {
    // Determine source from host
    if (host.includes("linkedin.com")) source = "linkedin";
  else if (host.includes("indeed.com")) source = "indeed";
  else if (host.includes("glassdoor.com")) source = "glassdoor";
  else if (host.includes("wellfound.com")) source = "wellfound";
  else if (host.includes("lever.co")) source = "lever";
  else if (host.includes("greenhouse.io")) source = "greenhouse";
  else if (host.includes("ashbyhq.com") || host.includes("ashby"))
    source = "other";
  else if (host.includes("workday.com") || host.includes("myworkdayjobs.com"))
    source = "workday";
  else if (host.includes("company")) source = "company-site";

  // Wellfound (AngelList Talent)
  if (host.includes("wellfound.com")) {
    title = title || readText(["h1", '[data-test="JobTitle"]', "header h2"]);
    company =
      company ||
      readText([
        'a[href*="/company/"] h2',
        'a[href*="/company/"] span',
        '[data-test="StartupHeader"] a',
      ]);
    salary =
      salary || readText(['[data-test="JobSalary"]', 'span[class*="salary"]']);
    location =
      location ||
      readText([
        '[data-test="JobLocation"]',
        'span[class*="location"]',
        '[data-test="JobRemoteType"]',
      ]);
  }
  // LinkedIn Jobs
  else if (host.includes("linkedin.com")) {
    title =
      title ||
      readText([
        ".job-details-jobs-unified-top-card__job-title h1",
        ".jobs-unified-top-card__job-title",
        "h1.t-24",
        "h1",
      ]);
    company =
      company ||
      readText([
        ".job-details-jobs-unified-top-card__company-name a",
        ".job-details-jobs-unified-top-card__company-name",
        ".jobs-unified-top-card__company-name a",
        ".topcard__org-name-link",
      ]);
    salary =
      salary ||
      readText([
        ".job-details-jobs-unified-top-card__job-insight--highlight span",
        ".salary-main-rail__data-body",
      ]);
    location =
      location ||
      readText([
        ".job-details-jobs-unified-top-card__job-insight--highlight:has(span:contains('location')) span",
        ".jobs-unified-top-card__job-insight:first-child span",
        ".job-details-jobs-unified-top-card__bullet",
        "[data-test-job-location]",
      ]);
  }
  // Greenhouse
  else if (host.includes("greenhouse.io")) {
    title = title || readText([".app-title", "h1.heading", "h1"]);
    company =
      company ||
      readText([".company-name", 'meta[property="og:site_name"]']) ||
      document
        .querySelector('meta[property="og:site_name"]')
        ?.getAttribute("content") ||
      "";
    location =
      location ||
      readText([
        ".location",
        ".job-location",
        '[data-test="job-location"]',
        ".app-body .location",
      ]);
  }
  // Lever
  else if (host.includes("lever.co")) {
    title = title || readText([".posting-headline h2", "h1"]);
    company =
      company ||
      document
        .querySelector('meta[property="og:site_name"]')
        ?.getAttribute("content") ||
      window.location.pathname.split("/").filter(Boolean)[0] ||
      "";
    location =
      location ||
      readText([
        ".posting-headline .location",
        ".posting-categories .location",
        ".sort-by-location",
        "[data-qa='location']",
      ]);
  }
  // Ashby
  else if (host.includes("ashbyhq.com")) {
    title = title || readText(['h1[class*="title"]', "h1"]);
    company =
      company ||
      document
        .querySelector('meta[property="og:site_name"]')
        ?.getAttribute("content") ||
      window.location.pathname.split("/").filter(Boolean)[0] ||
      "";
    location =
      location ||
      readText([
        '[class*="location"]',
        '[data-test="job-location"]',
        ".job-detail-location",
      ]);
  }
  // Indeed
  else if (host.includes("indeed.com")) {
    title =
      title ||
      readText([
        "h1[data-testid='jobsearch-JobInfoHeader-title']",
        "h1.jobsearch-JobInfoHeader-title",
        "h1",
      ]);
    company =
      company ||
      readText([
        "[data-testid='jobsearch-CompanyName']",
        ".jobsearch-CompanyName",
        ".companyName",
      ]);
    salary =
      salary ||
      readText([
        "[data-testid='jobsearch-JobInfoHeader-salary']",
        ".jobsearch-JobInfoHeader-salary",
        ".salary-snippet",
      ]);
    location =
      location ||
      readText([
        "[data-testid='jobsearch-JobInfoHeader-location']",
        ".jobsearch-JobInfoHeader-location",
        ".job-location",
      ]);
  }
  // Glassdoor
  else if (host.includes("glassdoor.com")) {
    title =
      title || readText(["h1[data-test='job-title']", ".job-title", "h1"]);
    company =
      company ||
      readText([
        "[data-test='employer-name']",
        ".employer-name",
        ".company-name",
      ]);
    salary =
      salary || readText(["[data-test='salary-estimate']", ".salary-estimate"]);
    location =
      location ||
      readText(["[data-test='job-location']", ".job-location", ".location"]);
  }
  // Workday
  else if (host.includes("workday.com") || host.includes("myworkdayjobs.com")) {
    title =
      title || readText(["h1[data-automation-id='jobPostingHeader']", "h1"]);
    company =
      company ||
      readText([
        "[data-automation-id='jobPostingCompanyName']",
        ".jobPostingCompanyName",
      ]);
    location =
      location ||
      readText([
        "[data-automation-id='jobPostingLocation']",
        ".jobPostingLocation",
        "[data-automation-id='locations']",
      ]);
  }
  }

  // Generic fallbacks if site-specific selectors didn't match
  if (!title) {
    const rawDocTitle = document.title
      .replace(
        /\s*\|\s*(LinkedIn|Wellfound|Greenhouse|Lever|Ashby|Workable|Indeed|Glassdoor).*$/i,
        "",
      )
      .replace(
        /\s*-\s*(LinkedIn|Wellfound|Greenhouse|Lever|Ashby|Workable|Indeed|Glassdoor).*$/i,
        "",
      )
      .trim();

    const atMatch = rawDocTitle.match(/^(.+?)\s+at\s+(.+)$/i);
    if (atMatch) {
      title = atMatch[1].trim();
      company = company || atMatch[2].trim();
    } else {
      const parts = rawDocTitle.split(/\s+[—–-]\s+/);
      title = parts[0]?.trim() || rawDocTitle;
      if (!company && parts[1]) {
        company = parts[1].trim();
      }
    }
  }

  if (!company) {
    const ogSite = document
      .querySelector('meta[property="og:site_name"]')
      ?.getAttribute("content")
      ?.trim();
    if (
      ogSite &&
      !["LinkedIn", "Wellfound", "Greenhouse", "Lever", "Ashby"].includes(
        ogSite,
      )
    ) {
      company = ogSite;
    } else {
      const rootDomain = host.replace(/^www\./, "").split(".")[0] || "Company";
      company = rootDomain.charAt(0).toUpperCase() + rootDomain.slice(1);
    }
  }

  // Capture any highlighted text on the page as a quote snippet
  const selectedText = window
    .getSelection()
    ?.toString()
    .replace(/\s+/g, " ")
    .trim();
  const snippet = selectedText ? selectedText.slice(0, 420) : undefined;

  return {
    title: title || "Untitled Role",
    company: company || "Unknown Company",
    url: currentUrl,
    salary: salary || undefined,
    location: location || undefined,
    currency: currency || undefined,
    source,
    snippet,
  };
}

/* ==========================================================================
   3. Storage Helpers
   ========================================================================== */
async function getStoredJobs(): Promise<{
  storageKey: string;
  jobs: JobApplication[];
}> {
  const all = (await chrome.storage.local.get(null)) ?? {};
  const detectedKey =
    CANDIDATE_STORAGE_KEYS.find((k) => Array.isArray(all[k])) || "jobApplications";
  const jobs: JobApplication[] = Array.isArray(all[detectedKey])
    ? (all[detectedKey] as JobApplication[])
    : [];
  return { storageKey: detectedKey, jobs };
}

async function findExistingJobForCurrentUrl(): Promise<JobApplication | undefined> {
  const { jobs } = await getStoredJobs();
  const target = normalizeJobUrl(window.location.href);
  return jobs.find((j) => j.url && normalizeJobUrl(j.url) === target);
}

async function saveCurrentPageJob(): Promise<{
  job: JobApplication;
  alreadyExisted: boolean;
}> {
  const existing = await findExistingJobForCurrentUrl();
  if (existing) {
    return { job: existing as JobApplication, alreadyExisted: true };
  }

  const extracted = await extractJobData();
  const { storageKey, jobs } = await getStoredJobs();
  const now = new Date().toISOString();

  const jobId = `job-${Date.now()}`;
  const newJob: JobApplication = {
    id: jobId,
    company: extracted.company,
    position: extracted.title, // map title -> position
    location: extracted.location,
    url: extracted.url,
    source: (extracted.source as JobSource) || "manual",
    status: "wishlist",
    appliedDate: now,
    updatedDate: now,
    notes: "Saved via page floating pill.",
    salaryRange: extracted.salary,
    currency: extracted.currency || undefined,
    snippet: extracted.snippet,
    checklist: [
      {
        id: `chk-${Date.now()}-1`,
        jobId,
        text: "Tailor resume & submit application",
        done: false,
      },
    ],
    timeline: [
      {
        id: `tl-${Date.now()}-1`,
        label: "Saved via floating pill",
        date: now,
      },
    ],
    tags: [],
    metadata: {},
  };

  await chrome.storage.local.set({ [storageKey]: [newJob, ...jobs] });
  return { job: newJob, alreadyExisted: false };
}

/* ==========================================================================
   4. Shadow-DOM Floating Pill UI (#232B32 + 16x16 Concept B Badge)
   ========================================================================== */
class FloatingPillController {
  private host: HTMLElement | null = null;
  private pillBtn: HTMLButtonElement | null = null;
  private labelSpan: HTMLSpanElement | null = null;
  private dismissedForSession = false;
  private isSaved = false;

  public mount(): void {
    if (this.dismissedForSession) return;
    if (document.getElementById(HOST_ELEMENT_ID)) return;
    if (!document.body) return;

    const host = document.createElement("div");
    host.id = HOST_ELEMENT_ID;
    host.style.cssText =
      "position: fixed; bottom: 20px; right: 20px; z-index: 2147483647; pointer-events: auto;";

    const shadow = host.attachShadow({ mode: "open" });

    const style = document.createElement("style");
    style.textContent = `
      :host {
        all: initial;
        font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
      }

      .jt-pill-wrap {
        display: inline-flex;
        align-items: center;
        background: #232B32;
        color: #F8FAFC;
        border: 1px solid rgba(255, 255, 255, 0.14);
        border-radius: 9999px;
        box-shadow: 0 8px 24px rgba(15, 23, 42, 0.28);
        transition: transform 150ms ease, background-color 150ms ease, border-color 150ms ease, box-shadow 150ms ease;
        overflow: hidden;
      }

      .jt-pill-wrap:hover {
        transform: translateY(-1px);
        background: #1A2026;
        border-color: #10B981;
        box-shadow: 0 10px 28px rgba(15, 23, 42, 0.36);
      }

      .jt-pill-wrap.is-saved {
        border-color: rgba(16, 185, 129, 0.55);
      }

      .jt-pill-main {
        all: unset;
        display: inline-flex;
        align-items: center;
        gap: 8px;
        padding: 7px 12px 7px 9px;
        font-size: 12.5px;
        font-weight: 600;
        line-height: 1.2;
        color: #F8FAFC;
        cursor: pointer;
        user-select: none;
      }

      .jt-pill-main:focus-visible {
        outline: 2px solid #10B981;
        outline-offset: -2px;
        border-radius: 9999px;
      }

      .jt-pill-icon {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }

      .jt-pill-wrap.is-saved .jt-pill-label {
        color: #6EE7B7;
      }

      .jt-pill-close {
        all: unset;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 0;
        opacity: 0;
        padding: 0;
        color: #94A3B8;
        font-size: 13px;
        cursor: pointer;
        transition: width 150ms ease, opacity 150ms ease, padding 150ms ease, color 150ms ease;
      }

      .jt-pill-wrap:hover .jt-pill-close,
      .jt-pill-wrap:focus-within .jt-pill-close {
        width: 22px;
        opacity: 1;
        padding-right: 6px;
      }

      .jt-pill-close:hover {
        color: #F8FAFC;
      }
    `;

    const wrap = document.createElement("div");
    wrap.className = "jt-pill-wrap";

    const mainBtn = document.createElement("button");
    mainBtn.type = "button";
    mainBtn.className = "jt-pill-main";
    mainBtn.setAttribute("aria-label", "Save job to Job Tracker");

    // 16x16 Concept B Icon SVG
    const iconWrap = document.createElement("span");
    iconWrap.className = "jt-pill-icon";
    const svgHtml = `
      <svg width="16" height="16" viewBox="0 0 128 128" aria-hidden="true">
        <rect x="4" y="4" width="120" height="120" rx="26" fill="#232B32" />
        <path d="M28 20 H68 L86 38 V98 H28 Z" fill="#F1F5F9" />
        <path d="M68 20 V38 H86 Z" fill="#CBD5E1" />
        <circle cx="82" cy="84" r="29" fill="#232B32" />
        <circle cx="82" cy="84" r="22" fill="#232B32" stroke="#10B981" stroke-width="8" />
        <path
          d="M71 84.5 L79 92.5 L95 75"
          fill="none"
          stroke="#10B981"
          stroke-width="8"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    `;
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgHtml, "image/svg+xml");
    const svgEl = doc.documentElement;
    if (svgEl) {
      iconWrap.appendChild(svgEl);
    }

    const labelSpan = document.createElement("span");
    labelSpan.className = "jt-pill-label";
    labelSpan.textContent = "Save to Job Tracker";

    mainBtn.appendChild(iconWrap);
    mainBtn.appendChild(labelSpan);

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "jt-pill-close";
    closeBtn.title = "Hide pill on this page";
    closeBtn.setAttribute("aria-label", "Hide Job Tracker pill");
    closeBtn.textContent = "×";

    mainBtn.addEventListener("click", async () => {
      if (this.isSaved) {
        const existing = await findExistingJobForCurrentUrl();
        chrome.runtime.sendMessage({
          type: "OPEN_OPTIONS_DASHBOARD",
          jobId: existing?.id,
        });
        return;
      }

      labelSpan.textContent = "Saving...";
      try {
        await saveCurrentPageJob();
        await this.refreshState();
      } catch (err) {
        console.error("[JobTracker Content] Failed to save job:", err);
        labelSpan.textContent = "Save to Job Tracker";
      }
    });

    closeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.dismissedForSession = true;
      host.remove();
    });

    wrap.appendChild(mainBtn);
    wrap.appendChild(closeBtn);
    shadow.appendChild(style);
    shadow.appendChild(wrap);
    document.body.appendChild(host);

    this.host = host;
    this.pillBtn = mainBtn;
    this.labelSpan = labelSpan;

    void this.refreshState();
  }

  public async refreshState(): Promise<void> {
    if (!this.host || !this.labelSpan || !this.pillBtn) return;
    const wrap = this.host.shadowRoot?.querySelector(".jt-pill-wrap");
    const existing = await findExistingJobForCurrentUrl();

    this.isSaved = Boolean(existing);
    if (wrap) {
      wrap.classList.toggle("is-saved", this.isSaved);
    }

    if (existing) {
      this.labelSpan.textContent = `Saved (${existing.status}) ✓`;
      this.pillBtn.setAttribute(
        "aria-label",
        `Saved in Job Tracker as ${existing.status}. Click to open dashboard.`,
      );
    } else {
      this.labelSpan.textContent = "Save to Job Tracker";
      this.pillBtn.setAttribute("aria-label", "Save job to Job Tracker");
    }
  }
}

/* ==========================================================================
   5. Initialization, SPA Route Observer & Runtime Message Listeners
   ========================================================================== */
const pillController = new FloatingPillController();

function initContentScript(): void {
  pillController.mount();

  // Sync pill badge if jobs are added/updated from Popup or Options page
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    const hasJobChange = CANDIDATE_STORAGE_KEYS.some((key) =>
      Boolean(changes[key]),
    );
    if (hasJobChange) {
      void pillController.refreshState();
    }
  });

  // Watch for SPA URL changes (LinkedIn, Wellfound, Ashby, Lever)
  let lastUrl = window.location.href;
  const checkUrlChange = () => {
    if (window.location.href !== lastUrl) {
      lastUrl = window.location.href;
      pillController.mount();
      void pillController.refreshState();
    }
  };

  window.addEventListener("popstate", checkUrlChange);
  window.addEventListener("hashchange", checkUrlChange);

  const observer = new MutationObserver(() => {
    checkUrlChange();
  });
  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
  }

  // Respond to Popup & Background messages
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || typeof message.type !== "string") return;

    if (message.type === "EXTRACT_JOB_DATA") {
      extractJobData().then((data) => sendResponse(data));
      return true;
    }

    if (message.type === "SAVE_CURRENT_JOB") {
      saveCurrentPageJob()
        .then((result) => {
          void pillController.refreshState();
          sendResponse({ ok: true, ...result });
        })
        .catch((err) => {
          sendResponse({ ok: false, error: String(err) });
        });
      return true;
    }
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initContentScript);
} else {
  initContentScript();
}
