import { describe, expect, it } from 'vitest'

import { renderMarketingHtml } from './prerender-html'

const template = `<!doctype html><html><head><title>Shell</title><meta name="description" content="Shell"><meta name="robots" content="noindex, nofollow, noarchive"><meta property="og:title" content="Shell"><meta property="og:description" content="Shell"></head><body><a href="#main">Skip</a><div id="root"></div><script src="/assets/app.js"></script></body></html>`

describe('marketing prerender HTML', () => {
  it('renders meaningful homepage HTML with managed metadata and internal links', () => {
    const html = renderMarketingHtml(template, {
      path: '/',
      canonical: 'https://pevvy.io/',
      title: 'Vehicle rental software | Pevvy',
      description: 'Vehicle rental software for growing rental businesses.',
      robots: 'index, follow',
    })

    expect(html).toContain('<title>Vehicle rental software | Pevvy</title>')
    expect(html).toContain('rel="canonical" href="https://pevvy.io/"')
    expect(html).toContain('<h1>Run your entire vehicle rental business from one place.</h1>')
    expect(html).toContain('id="main"')
    expect(html).toContain('href="/#features"')
    expect(html).toContain('application/ld+json')
    expect(html).toContain('index, follow')
    expect(html).not.toContain('id="root"></div>')
  })

  it('renders approved non-home entries from their publication manifest without fixtures', () => {
    const html = renderMarketingHtml(template, {
      path: '/vehicle-rental-software/united-states',
      canonical: 'https://pevvy.io/vehicle-rental-software/united-states',
      title: 'Vehicle rental software in the United States | Pevvy',
      description: 'Vehicle rental software for United States operators.',
      robots: 'index, follow',
    })

    expect(html).toContain('<h1>Vehicle rental software in the United States | Pevvy</h1>')
    expect(html).toContain('href="https://pevvy.io/vehicle-rental-software/united-states"')
    expect(html).toContain('href="/"')
    expect(html).not.toContain('__preview')
  })
})
