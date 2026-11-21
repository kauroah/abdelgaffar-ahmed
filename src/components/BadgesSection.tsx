
import React, { useMemo, useState } from 'react';
import { ExternalLink, ShieldCheck, FileCheck } from 'lucide-react';
import type { BadgeItem } from '../data/portfolioData';
import { PROFILE_DATA } from '../data/portfolioData';

interface BadgesSectionProps {
  badges: BadgeItem[];
  isSyncing: boolean;
  onSyncNow: () => void;
  lastSyncTime: number;
  onSelectBadge: (badge: BadgeItem) => void;
}

function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/skill\s*badge/gi, '')
    .replace(/[^a-z0-9]/g, '');
}

function deduplicateBadges(badges: BadgeItem[]): BadgeItem[] {
  const seenIds = new Set<string>();
  const seenTitles = new Set<string>();

  return badges.filter((badge) => {
    const credentialId = badge.credentialId?.toLowerCase().trim();
    const title = normalizeTitle(badge.title);

    if (
      (credentialId && seenIds.has(credentialId)) ||
      seenTitles.has(title)
    ) {
      return false;
    }

    if (credentialId) seenIds.add(credentialId);
    seenTitles.add(title);
    return true;
  });
}

export const BadgesSection: React.FC<BadgesSectionProps> = ({
  badges,
  onSelectBadge,
}) => {
  const [filter, setFilter] = useState<string>('All');

  const uniqueBadges = useMemo(
    () => deduplicateBadges(badges),
    [badges],
  );

  const issuerFilters = useMemo(
    () => [
      'All',
      ...new Set(uniqueBadges.map((badge) => badge.issuer)),
    ],
    [uniqueBadges],
  );

  // If a provider disappears, safely return to All.
  const selectedFilter = issuerFilters.includes(filter)
    ? filter
    : 'All';

  const filteredBadges =
    selectedFilter === 'All'
      ? uniqueBadges
      : uniqueBadges.filter(
          (badge) => badge.issuer === selectedFilter,
        );

  return (
    <section
      id="badges"
      className="py-16 md:py-24 border-t border-[var(--border)] bg-[var(--background)]"
    >
      <div className="w-full max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 md:px-8 lg:px-12 xl:px-16">
        <div className="text-center mb-12">
          <p className="text-xs tracking-widest text-[var(--muted)] font-medium uppercase mb-2">
            CREDENTIALS & CERTIFICATIONS
          </p>

          <h2 className="text-4xl sm:text-5xl lg:text-6xl font-serif font-normal text-[var(--foreground)] tracking-tight">
            Badges &amp;{' '}
            <span className="animated-text-gradient italic">
              Certificates
            </span>
          </h2>

          <p className="text-sm sm:text-base lg:text-lg text-[var(--muted)] max-w-2xl mx-auto mt-3">
            Verified technical skill badges and course certificates
            from recognized issuers.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 mt-6">
            <a
              href={PROFILE_DATA.contact.credlyUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 px-5 py-2 text-xs font-medium text-white bg-neutral-900 dark:bg-white dark:text-neutral-900 rounded-full hover:opacity-90 transition-all shadow-xs"
            >
              <ShieldCheck className="w-4 h-4 text-emerald-400 dark:text-emerald-600" />
              <span>Verify on Credly</span>
              <ExternalLink className="w-3.5 h-3.5 opacity-70" />
            </a>

            <div
              aria-label="Filter credentials by issuer"
              className="flex flex-wrap items-center justify-center gap-1 p-0.5 rounded-full border border-[var(--border)] bg-[var(--surface)]"
            >
              {issuerFilters.map((issuer) => (
                <button
                  type="button"
                  key={issuer}
                  onClick={() => setFilter(issuer)}
                  aria-pressed={selectedFilter === issuer}
                  className={`px-3.5 py-1 text-xs rounded-full transition-all cursor-pointer ${
                    selectedFilter === issuer
                      ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900 shadow-xs font-medium'
                      : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {issuer === 'All'
                    ? `All (${uniqueBadges.length})`
                    : issuer}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredBadges.length === 0 ? (
          <p
            className="text-center text-sm text-[var(--muted)]"
            role="status"
          >
            No credentials are currently available.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-6">
            {filteredBadges.map((badge) => {
              const isCertificate =
                badge.issuer === 'FreeAcademy AI' ||
                badge.issuer === 'Claude Academy';

              return (
                <button
                  type="button"
                  key={badge.id}
                  onClick={() => onSelectBadge(badge)}
                  className="group text-left rounded-2xl border border-[var(--border)] bg-[var(--card-bg)] p-6 flex flex-col justify-between hover:border-[var(--muted)] hover:shadow-md transition-all cursor-pointer shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
                >
                  <div>
                    <div className="flex items-start justify-between gap-4 mb-4">
                      <div
                        className={`rounded-xl bg-[var(--surface)] flex items-center justify-center border border-[var(--border)] shrink-0 overflow-hidden group-hover:scale-105 transition-transform ${
                          isCertificate
                            ? 'w-24 h-16 p-0.5'
                            : 'w-16 h-16 p-2.5'
                        }`}
                      >
                        <img
                          src={badge.badgeImage}
                          alt={`${badge.title} ${
                            isCertificate ? 'certificate' : 'badge'
                          }`}
                          referrerPolicy="no-referrer"
                          className={`w-full h-full ${
                            isCertificate
                              ? 'object-cover rounded-lg'
                              : 'object-contain'
                          }`}
                        />
                      </div>

                      <div className="text-right">
                        <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-[var(--surface)] border border-[var(--border)] text-[var(--foreground)]">
                          {badge.issuer}
                        </span>

                        <div className="text-[11px] text-[var(--muted)] font-mono mt-1">
                          {badge.date}
                        </div>
                      </div>
                    </div>

                    <h3 className="text-lg font-serif font-normal text-[var(--foreground)] group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors leading-snug mb-2">
                      {badge.title}
                    </h3>

                    <p className="text-xs text-[var(--muted)] leading-relaxed mb-4">
                      {badge.description}
                    </p>
                  </div>

                  <div>
                    <div className="pt-3 border-t border-[var(--border)] mb-3 flex flex-wrap gap-1">
                      {badge.keySkills.slice(0, 3).map((skill) => (
                        <span
                          key={skill}
                          className="text-[11px] px-2.5 py-0.5 rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)]"
                        >
                          {skill}
                        </span>
                      ))}

                      {badge.keySkills.length > 3 && (
                        <span className="text-[11px] text-[var(--muted)] px-1 self-center">
                          +{badge.keySkills.length - 3}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-1 text-xs font-medium text-indigo-600 dark:text-indigo-400">
                      <span className="group-hover:underline">
                        View Details &rarr;
                      </span>

                      {badge.pdfPath && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-[var(--muted)]">
                          <FileCheck className="w-3.5 h-3.5 text-emerald-500" />
                          <span>Certificate</span>
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
