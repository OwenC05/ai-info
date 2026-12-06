import { editionDates } from '@/lib/editions';

// Written once when the app is built, like the pages: a new edition means a new build, and so a new answer here.
export const dynamic = 'force-static';

/** The date of the newest edition, so that an open page can find out whether it has been overtaken. */
export async function GET() {
  const [date] = await editionDates();
  return Response.json({ date: date ?? null });
}
