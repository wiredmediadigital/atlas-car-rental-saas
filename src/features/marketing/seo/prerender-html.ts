import type { MarketingPrerenderEntry } from './prerender'

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function replaceOrInsert(html: string, pattern: RegExp, replacement: string): string {
  return pattern.test(html)
    ? html.replace(pattern, replacement)
    : html.replace('</head>', `${replacement}\n  </head>`)
}

function metadataHtml(
  entry: MarketingPrerenderEntry,
): [string, string, string, string, string, string, string, string] {
  const title = `<title>${escapeHtml(entry.title)}</title>`
  const description = `<meta name="description" content="${escapeHtml(entry.description)}" />`
  const robots = `<meta name="robots" content="${entry.robots}" />`
  const xRobots = `<meta http-equiv="X-Robots-Tag" content="${entry.robots}" />`
  const canonical = `<link rel="canonical" href="${escapeHtml(entry.canonical)}" />`
  const ogTitle = `<meta property="og:title" content="${escapeHtml(entry.title)}" />`
  const ogDescription = `<meta property="og:description" content="${escapeHtml(entry.description)}" />`
  const ogUrl = `<meta property="og:url" content="${escapeHtml(entry.canonical)}" />`
  return [title, description, robots, xRobots, canonical, ogTitle, ogDescription, ogUrl]
}

function pageBody(entry: MarketingPrerenderEntry): {
  heading: string
  body: string
  links: string[]
} {
  if (entry.path === '/') {
    return {
      heading: 'Run your entire vehicle rental business from one place.',
      body: 'Pevvy connects vehicles, rentals, contracts, customers, payments, expenses and reporting in one workspace for vehicle rental businesses.',
      links: ['/#features', '/#operations', '/#pricing', '/help'],
    }
  }

  return {
    heading: entry.title,
    body: entry.description,
    links: ['/', '/#pricing', '/help'],
  }
}

function structuredData(entry: MarketingPrerenderEntry, heading: string) {
  return entry.path === '/'
    ? {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: 'Pevvy',
        url: entry.canonical,
        description: entry.description,
      }
    : {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: heading,
        url: entry.canonical,
        description: entry.description,
      }
}

/**
 * Replaces the neutral Vite shell with safe, public marketing HTML. Only
 * entries already admitted by the publication manifest may reach this helper.
 */
export function renderMarketingHtml(template: string, entry: MarketingPrerenderEntry): string {
  const [title, description, robots, xRobots, canonical, ogTitle, ogDescription, ogUrl] =
    metadataHtml(entry)
  const { heading, body, links } = pageBody(entry)
  const structured = JSON.stringify(structuredData(entry, heading)).replaceAll('<', '\\u003c')
  const content = `
    <main id="main" data-prerendered-marketing="true">
      <p>Vehicle rental &amp; fleet management software</p>
      <h1>${escapeHtml(heading)}</h1>
      <p>${escapeHtml(body)}</p>
      <nav aria-label="Marketing links">
        ${links.map((href) => `<a href="${href}">${href === '/' ? 'Pevvy home' : href}</a>`).join('\n        ')}
      </nav>
    </main>`

  let html = template.replace(/<title>[\s\S]*?<\/title>/i, title)
  html = replaceOrInsert(html, /<meta\s+name=["']description["'][^>]*>/i, description)
  html = replaceOrInsert(html, /<meta\s+name=["']robots["'][^>]*>/i, robots)
  html = replaceOrInsert(html, /<meta\s+http-equiv=["']X-Robots-Tag["'][^>]*>/i, xRobots)
  html = replaceOrInsert(html, /<link\s+rel=["']canonical["'][^>]*>/i, canonical)
  html = replaceOrInsert(html, /<meta\s+property=["']og:title["'][^>]*>/i, ogTitle)
  html = replaceOrInsert(html, /<meta\s+property=["']og:description["'][^>]*>/i, ogDescription)
  html = replaceOrInsert(html, /<meta\s+property=["']og:url["'][^>]*>/i, ogUrl)
  html = html.replace(
    /<div\s+id=["']root["'][^>]*>[\s\S]*?<\/div>/i,
    `<div id="root">${content}</div>`,
  )
  return html.replace(
    '</head>',
    `  <script type="application/ld+json">${structured}</script>\n  </head>`,
  )
}
