import { fullDate, londonTime, modelName } from '@/lib/format';
import { smartQuotes } from '@/lib/typography';
import type { Edition } from '@/pipeline/edition';

/**
 * Who chose and wrote the edition, when, and a reminder that a model can be wrong. It closes the briefing and the
 * deep dive alike, so it speaks of the edition, which both belong to, and of sources, which both list.
 */
export function Colophon({ edition }: { edition: Edition }) {
  const chooser = edition.usage.find((call) => call.label === 'triage')?.model;
  const writer = modelName(edition.writer);
  // The day of the month stays with its month.
  const when = `${londonTime(edition.generatedAt)} on ${fullDate(edition.date).replace(/(\d) /, '$1 ')}`;
  return (
    <footer className="colophon">
      <p>
        {chooser ? `${modelName(chooser)} chose what is in this edition and ${writer} wrote it, at ${when}.` : `${writer} wrote this edition at ${when}.`} A
        model wrote this and can be wrong, so follow the sources before you rely on a detail.
      </p>
      {edition.warnings.map((warning) => (
        <p key={warning}>{smartQuotes(warning)}</p>
      ))}
    </footer>
  );
}
