import type { MetadataRoute } from 'next';

/** A personal reading app, not a publication: ask crawlers to stay out. */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: '*', disallow: '/' } };
}
