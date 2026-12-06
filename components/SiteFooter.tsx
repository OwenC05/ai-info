import { ThemeChoice } from '@/components/ThemeChoice';

/** The foot of every page. It holds the one setting the app has, which is used too rarely to earn a place in the header. */
export function SiteFooter() {
  return (
    <footer className="site-footer">
      <ThemeChoice />
    </footer>
  );
}
