'use client';

import Link from 'next/link';
import { resumeTarget } from '@/lib/place';
import { useProgress } from '@/lib/reading-state';

/**
 * Offers to take the reader back to where they stopped in this edition: the story they were on, or the deep
 * dive once the stories are read. It only offers; the page never moves by itself. Nothing is shown on the
 * server or before the stored place has been read, and nothing for an edition that is unopened or finished.
 */
export function ResumeLink({ date, stories }: { date: string; stories: number }) {
  const resume = resumeTarget(useProgress(date), date, stories);
  if (!resume) return null;

  return (
    <p className="resume">
      {resume.href.startsWith('#') ? (
        <a className="resume__link" href={resume.href}>
          {resume.label}
        </a>
      ) : (
        <Link className="resume__link" href={resume.href}>
          {resume.label}
        </Link>
      )}
    </p>
  );
}
