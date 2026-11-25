/**
 * Welcome Page for Job Application Tracker
 * Shown on first install to orient new users.
 * Uses shared design tokens and component primitives.
 */

import React from "react";
import { createRoot } from "react-dom/client";
import {
  Briefcase,
  Calendar,
  Clock,
  Layout as LayoutIcon,
  Users,
} from "@shared/icons";
import "./styles.css";

/* ==========================================================================
   Feature Card
   ========================================================================== */
interface FeatureCardProps {
  icon: React.ElementType;
  title: string;
  description: string;
}

function FeatureCard({ icon: Icon, title, description }: FeatureCardProps) {
  return (
    <div className="feature-card">
      <div className="jt-icon-wrap">
        <Icon />
      </div>
      <h3>{title}</h3>
      <p>{description}</p>
    </div>
  );
}

/* ==========================================================================
   Welcome Page
   ========================================================================== */
function WelcomePage() {
  return (
    <div className="welcome-page">
      <header className="welcome-header">
        <div className="welcome-icon-wrap">
          <LayoutIcon />
        </div>
        <div>
          <h1>Welcome to Job Application Tracker</h1>
          <p>
            Track your job applications across LinkedIn, Indeed, Glassdoor, and
            more.
          </p>
        </div>
      </header>

      <section className="welcome-intro">
        <h2>Never lose track of where you've applied</h2>
        <p>
          Job Application Tracker is a local-first browser extension that helps
          you organize your job search. All your data stays in your browser — no
          accounts, no cloud, no tracking.
        </p>
        <p>
          Get started in three steps: add your first job, watch your Kanban
          board fill up, and set reminders so you never miss a follow-up.
        </p>
      </section>

      <section className="features-grid">
        <FeatureCard
          icon={Briefcase}
          title="Add jobs in seconds"
          description="Create applications manually, or right-click any job posting to save it instantly with auto-detected details."
        />
        <FeatureCard
          icon={LayoutIcon}
          title="Visual Kanban board"
          description="Move applications through Wishlist → Applied → Screening → Interviewing → Offer with a drag-and-drop friendly board."
        />
        <FeatureCard
          icon={Calendar}
          title="Never miss a follow-up"
          description="Set follow-up dates and get browser notifications at 9 AM on the day they're due."
        />
      </section>

      <section className="cta-section">
        <button
          className="jt-btn jt-btn--primary jt-btn--full"
          onClick={() => {
            void chrome.tabs.create({
              url: chrome.runtime.getURL("src/options/index.html"),
            });
          }}
        >
          <Users className="btn-icon-small" /> Open Dashboard
        </button>
      </section>
    </div>
  );
}

/* ==========================================================================
   Mount
   ========================================================================== */
const root = document.getElementById("root");
if (root) {
  createRoot(root).render(<WelcomePage />);
}
