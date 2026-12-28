import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: ['/', '/analyzer', '/auctions', '/privacy', '/terms', '/get-started'],
      disallow: ['/dashboard', '/settings', '/funding', '/tasks', '/statement/', '/deal-room/', '/invite/', '/about'],
    },
    sitemap: 'https://www.moremelaproperties.co.za/sitemap.xml',
  };
}
