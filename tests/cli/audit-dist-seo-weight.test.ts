import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  MAX_HTML_BYTES,
  auditDistDirectory,
  hasAuditFailures,
  type DistSeoAuditReport,
} from '@/cli/audit-dist-seo';

/**
 * Googlebot fetches only the first 2 MB of an HTML response (headers included) and silently
 * ignores the rest. The homepage shipped at 14.7 MB with its H1 at byte 7.29 MB, so Google saw
 * an almost empty page. The post-build audit must block any HTML document above a safe budget.
 */

function pageHtml(route: string, bodyPadding = ''): string {
  const canonical = route === '/' ? 'https://zwemkaart.nl/' : `https://zwemkaart.nl${route}`;
  return `<!DOCTYPE html><html><head>
<title>Title ${route}</title>
<meta name="description" content="Description ${route}">
<link rel="canonical" href="${canonical}">
<meta property="og:image" content="/og.webp">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"WebPage"}</script>
</head><body>
<div data-props="${bodyPadding}"></div>
<h1>Heading ${route}</h1>
<a href="/">Home</a>
</body></html>`;
}

describe('audit-dist-seo HTML weight budget', () => {
  it('keeps the HTML budget at half of Googlebot\'s 2 MB fetch limit', () => {
    expect(MAX_HTML_BYTES).toBe(1024 * 1024);
  });

  it('reports indexable HTML documents larger than the budget', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'seo-audit-weight-'));
    expect(fs.existsSync(tmpDir)).toBe(true);
    try {
      fs.mkdirSync(path.join(tmpDir, 'light'), { recursive: true });
      fs.writeFileSync(path.join(tmpDir, 'og.webp'), 'fake image', 'utf-8');
      fs.writeFileSync(
        path.join(tmpDir, 'sitemap.xml'),
        `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
<url><loc>https://zwemkaart.nl/</loc></url>
<url><loc>https://zwemkaart.nl/light</loc></url>
</urlset>`,
        'utf-8'
      );
      const heavyHtml = pageHtml('/', 'x'.repeat(MAX_HTML_BYTES + 10));
      fs.writeFileSync(path.join(tmpDir, 'index.html'), heavyHtml, 'utf-8');
      fs.writeFileSync(path.join(tmpDir, 'light', 'index.html'), pageHtml('/light'), 'utf-8');

      const report = await auditDistDirectory(tmpDir);

      expect(report.oversizedHtml).toEqual([
        { url: '/', bytes: Buffer.byteLength(heavyHtml, 'utf-8') },
      ]);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('fails the audit gate when any page is oversized', () => {
    const cleanReport: DistSeoAuditReport = {
      totalHtmlFiles: 4862,
      totalIndexablePages: 4861,
      sitemapUrlCount: 4861,
      totalInternalLinksChecked: 500000,
      missingTitle: [],
      duplicateTitles: [],
      missingDescription: [],
      duplicateDescriptions: [],
      missingH1: [],
      canonicalMismatch: [],
      sitemapMissingInDist: [],
      distMissingInSitemap: [],
      missingJsonLd: [],
      invalidJsonLd: [],
      missingOgImage: [],
      brokenOgImageAsset: [],
      badTextTokens: [],
      brokenInternalLinks: [],
      oversizedHtml: [],
      unsourcedClaims: [],
    };
    expect(hasAuditFailures(cleanReport)).toBe(false);
    expect(
      hasAuditFailures({ ...cleanReport, unsourcedClaims: [{ url: '/x', claim: 'Vandaag' }] })
    ).toBe(true);
    expect(
      hasAuditFailures({ ...cleanReport, oversizedHtml: [{ url: '/', bytes: 14_750_377 }] })
    ).toBe(true);
  });
});

describe('audit-dist-seo unsourced claims (check 16)', () => {
  it('reports claims in every HTML file, including 404, and ignores speculation rules', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'seo-audit-claims-'));
    expect(fs.existsSync(tmpDir)).toBe(true);
    try {
      fs.writeFileSync(
        path.join(tmpDir, 'index.html'),
        pageHtml('/').replace(
          '</body>',
          '<p>Vandaag open</p><script type="speculationrules">{"tag":"sensordata"}</script></body>'
        ),
        'utf-8'
      );
      fs.writeFileSync(path.join(tmpDir, '404.html'), '<p>Officieel Erkend</p>', 'utf-8');

      const report = await auditDistDirectory(tmpDir);

      expect(report.unsourcedClaims).toEqual([
        { url: '/', claim: 'Vandaag' },
        { url: '/404', claim: 'Officieel Erkend' },
      ]);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
