import type { Metadata } from 'next';
import Link from 'next/link';

// Without this the tab and the phone's task switcher would call a missing page plain "AI Briefing".
export const metadata: Metadata = { title: 'Nothing at this address' };

export default function NotFound() {
  return (
    <main id="content" className="page">
      <h1 className="page-title">Nothing at this address</h1>
      <p className="page-lede">
        There is no edition or page here. Read <Link href="/">the latest edition</Link> or look through <Link href="/archive">the archive</Link>.
      </p>
    </main>
  );
}
