'use client';

import { useReadingState } from '@/lib/reading-state';
import { readMark } from '@/lib/reading-words';

/**
 * How far the reader got through one edition, in a word or two. The server knows nothing about that, so the
 * element is always there and starts empty: its place in the row is kept, and nothing moves when the words arrive.
 */
export function ArchiveMark({ date, stories }: { date: string; stories: number }) {
  const mark = readMark(useReadingState()[date], stories);
  return <span className="archive__mark">{mark}</span>;
}
