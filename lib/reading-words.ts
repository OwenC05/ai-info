// For client components only: `reading-state` holds a React hook, so a server component cannot import this module.
import { isFinished, type EditionProgress } from './reading-state';

type Progress = EditionProgress | null | undefined;

/** The story the reader was last on, as a story that exists in this edition. Null before the first story. */
function lastStory(progress: EditionProgress, stories: number): number | null {
  return progress.story >= 1 && stories >= 1 ? Math.min(progress.story, stories) : null;
}

/**
 * The archive's mark for one edition, in words: nothing for an edition that was never opened, "Read" for one read
 * to the end of both parts, and otherwise how far the reader got.
 *
 * Every mark says what has been read, never what has not, so a column of them reads one way. They are also short
 * enough to share a line with the longest date ("Wednesday 30 September") on a 360px screen.
 */
export function readMark(progress: Progress, stories: number): string | null {
  if (!progress) return null;
  if (isFinished(progress)) return 'Read';
  if (progress.briefing) return 'Briefing read';
  const story = lastStory(progress, stories);
  if (story !== null) return `Story ${story} of ${stories}`;
  return progress.deepDive ? 'Deep dive read' : 'Opened';
}

/** What the end of an edition tells the reader about their own reading of it. */
export interface EndState {
  /** One sentence on what they have read. Null when nothing is stored for this edition. */
  status: string | null;
  /** The story to go back to when the briefing was left unfinished. Null when there is none. */
  resume: number | null;
  /** What the link to the briefing is called. */
  briefingLink: string;
}

/**
 * The reader reaches the end of an edition at the end of its deep dive, whatever they did with the briefing.
 * So the end says where the briefing stands, and the way back leads to the story they stopped at.
 */
export function endState(progress: Progress, stories: number): EndState {
  const back = 'Back to the briefing';
  if (!progress) return { status: null, resume: null, briefingLink: back };
  if (progress.briefing) {
    const status = progress.deepDive ? 'You have read the briefing and the deep dive.' : 'You have read the briefing.';
    return { status, resume: null, briefingLink: back };
  }
  const story = lastStory(progress, stories);
  if (story === null) return { status: 'You have not read the briefing yet.', resume: null, briefingLink: 'Read the briefing' };
  return {
    status: `You stopped at story ${story} of ${stories} in the briefing.`,
    resume: story,
    briefingLink: `Back to story ${story}`,
  };
}
