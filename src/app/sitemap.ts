import type { MetadataRoute } from 'next';

export default function sitemap(): MetadataRoute.Sitemap {
  const base = 'https://www.moremelaproperties.co.za';
  return ['', '/analyzer', '/auctions', '/privacy', '/terms', '/get-started'].map((route) => ({
    url: `${base}${route}`,
    lastModified: new Date(),
  }));
}
