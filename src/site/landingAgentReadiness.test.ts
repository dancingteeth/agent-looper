import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const siteRoot = path.resolve(import.meta.dirname, '../../site')

function readSite(...parts: string[]): string {
  return fs.readFileSync(path.join(siteRoot, ...parts), 'utf8')
}

function visibleText(html: string): string {
  const without = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
  return without.replace(/\s+/g, ' ').trim()
}

function jsonLdGraph(html: string): unknown[] {
  const match = html.match(
    /<script type="application\/ld\+json">\s*([\s\S]*?)\s*<\/script>/,
  )
  expect(match?.[1]).toBeTruthy()
  const parsed: unknown = JSON.parse(match![1]!)
  expect(parsed).toMatchObject({ '@graph': expect.any(Array) })
  return (parsed as { '@graph': unknown[] })['@graph']
}

describe('landing agent readiness', () => {
  it('homepage HTML has an H1 and 500+ chars without JavaScript', () => {
    const html = readSite('index.html')
    expect(html).toMatch(/<h1>[^<]+<\/h1>/)
    expect(visibleText(html).length).toBeGreaterThanOrEqual(500)
  })

  it('advertises markdown alternate and llms.txt describedby', () => {
    const html = readSite('index.html')
    expect(html).toContain('rel="alternate" type="text/markdown"')
    expect(html).toContain('https://looper.dancingteeth.net/index.md')
    expect(html).toContain('rel="describedby"')
    expect(html).toContain('https://looper.dancingteeth.net/llms.txt')
  })

  it('ships markdown siblings for crawlable pages', () => {
    const files = [
      'index.md',
      '404.md',
      'about/index.md',
      'contact/index.md',
      'privacy/index.md',
      'docs/index.md',
    ]
    for (const file of files) {
      const body = readSite(file)
      expect(body.startsWith('# '), file).toBe(true)
      expect(body.length, file).toBeGreaterThan(200)
    }
  })

  it('404 page points agents at sitemap and llms.txt with root-relative assets', () => {
    const html = readSite('404.html')
    expect(html).toMatch(/<h1>Not found<\/h1>/)
    expect(html).toContain('noindex')
    expect(html).not.toMatch(/rel="canonical"/)
    expect(html).toContain('href="/styles.css?v=')
    expect(html).toContain('href="/docs/"')
    expect(html).toContain('href="/llms.txt"')
    expect(html).toContain('href="/sitemap.xml"')
    const md = readSite('404.md')
    expect(md).toContain('# Not found')
    expect(md).toContain('llms.txt')
  })

  it('trust and docs pages have Agent Looper in the H1 and 500+ chars', () => {
    const pages = ['about/index.html', 'contact/index.html', 'privacy/index.html', 'docs/index.html']
    for (const file of pages) {
      const html = readSite(file)
      expect(html, file).toMatch(/<h1>[^<]*Agent Looper[^<]*<\/h1>/)
      expect(visibleText(html).length, file).toBeGreaterThanOrEqual(500)
    }
  })

  it('site version labels say 0.10.0 current with no stale 0.7.x as current', () => {
    const versionPaths = [
      'about/index.html',
      'about/index.md',
      'docs/index.html',
      'docs/index.md',
      'index.md',
      'llms.txt',
    ]
    for (const file of versionPaths) {
      const body = readSite(file)
      expect(body, file).toContain('0.10.0')
      expect(body, file).not.toMatch(/Current npm: \*\*0\.7\./)
    }
    const llms = readSite('llms.txt')
    expect(llms).toContain('Current npm: **0.10.0**')
    expect(llms).toContain('supported line **0.10.x**')
    expect(llms).not.toContain('supported line **0.7.x**')
    expect(llms).toMatch(/Changelog.*0\.10\.0/)
  })

  it('llms.txt follows llmstxt.org v2 and includes when-to-use guidance', () => {
    const text = readSite('llms.txt')
    expect(text.startsWith('# Agent Looper\n')).toBe(true)
    expect(text).toMatch(/^> /m)
    expect(text).toMatch(/When to use Agent Looper:/)
    expect(text).toMatch(/When not to use Agent Looper:/)
    expect(text).toMatch(/How an agent should call it:/)
    expect(text).toMatch(/^## Developer resources$/m)
    expect(text).toMatch(/- \[Agent Looper developer resources\]\(/)
    expect(text).toContain('@dancingteeth/agent-looper')
  })

  it('JSON-LD includes Organization contactPoint', () => {
    const graph = jsonLdGraph(readSite('index.html'))
    const org = graph.find(
      (node) =>
        typeof node === 'object' &&
        node !== null &&
        (node as { '@type'?: string })['@type'] === 'Organization',
    ) as {
      contactPoint?: { contactType?: string; url?: string }
      name?: string
    }
    expect(org?.name).toBe('dancingteeth')
    expect(org?.contactPoint?.contactType).toBe('customer support')
    expect(org?.contactPoint?.url).toContain('github.com/dancingteeth/agent-looper/issues')
  })

  it('ships .nojekyll so markdown files stay markdown on static hosts', () => {
    expect(fs.existsSync(path.join(siteRoot, '.nojekyll'))).toBe(true)
  })

  it('robots.txt and license.xml declare RSL 1.0 AI training permission', () => {
    const robots = readSite('robots.txt')
    expect(robots).toContain(
      'Content-Signal: search=yes, ai-input=yes, ai-train=yes',
    )
    expect(robots).toContain(
      'License: https://looper.dancingteeth.net/license.xml',
    )
    const licenseLineIdx = robots.indexOf('License:')
    const userAgentIdx = robots.indexOf('User-agent:')
    expect(licenseLineIdx).toBeGreaterThanOrEqual(0)
    expect(userAgentIdx).toBeGreaterThan(licenseLineIdx)
    expect(robots).toContain('Allow: /')
    expect(robots).toContain(
      'Sitemap: https://looper.dancingteeth.net/sitemap.xml',
    )

    const license = readSite('license.xml')
    expect(license).toContain('xmlns="https://rslstandard.org/rsl"')
    expect(license).toContain(
      '<permits type="usage">search ai-input ai-train</permits>',
    )
    expect(license).toContain('<payment type="free"/>')
    expect(license).not.toMatch(/server=/)

    const sitemap = readSite('sitemap.xml')
    expect(sitemap).toContain(
      'https://looper.dancingteeth.net/license.xml',
    )
  })

  it('install section has For agent / For human switcher with agent as default', () => {
    const html = readSite('index.html')
    expect(html).toContain('For agent')
    expect(html).toContain('For human')
    expect(html).toMatch(/id="install-view-agent"[^>]*checked/)
    expect(html).toMatch(/aria-selected="true"[^>]*>For agent</)

    const agentPanel = html.slice(
      html.indexOf('id="install-panel-agent"'),
      html.indexOf('id="install-panel-human"'),
    )
    expect(agentPanel).toContain('Set up Agent Looper in this repo')
    expect(agentPanel).toContain('pnpm add -D @dancingteeth/agent-looper @cursor/sdk')
    expect(agentPanel).toContain(
      'Keep @dancingteeth/agent-looper in package.json even if you gitignore',
    )
    expect(agentPanel).toContain("Don't only npx it.")

    const humanSnippet = html.slice(
      html.indexOf('id="install-snippet-human"'),
      html.indexOf('</pre>', html.indexOf('id="install-snippet-human"')),
    )
    expect(humanSnippet).toContain('pnpm add -D @dancingteeth/agent-looper @cursor/sdk')
    expect(humanSnippet).toContain(
      '# keep @dancingteeth/agent-looper in package.json even if .cursor/loops is gitignored',
    )
    expect(humanSnippet).toContain("don't only npx it")
    expect(humanSnippet).toContain('export CURSOR_API_KEY=…')
    expect(humanSnippet).toContain('pnpm exec agent-loop-setup')
    expect(humanSnippet).toContain('pnpm exec agent-loop-prompt --out .cursor/loops/my-task')
    expect(humanSnippet).not.toContain('doppler')
    expect(humanSnippet).toContain(
      'pnpm exec agent-loop run .cursor/loops/my-task --runtime cursor --review-gate',
    )
    expect(humanSnippet).not.toContain('@0.5.0')
    expect(humanSnippet).not.toContain('@dancingteeth/agent-looper@')
  })

  it('index.md includes agent install prompt before human terminal commands', () => {
    const md = readSite('index.md')
    const agentIdx = md.indexOf('Set up Agent Looper in this repo')
    const humanIdx = md.indexOf('### For human')
    expect(agentIdx).toBeGreaterThan(-1)
    expect(humanIdx).toBeGreaterThan(agentIdx)
    expect(md).toContain('pnpm add -D @dancingteeth/agent-looper @cursor/sdk')
    expect(md).toContain("Don't loop on subjective taste.")
    expect(md).toContain(
      'Keep @dancingteeth/agent-looper in package.json even if you gitignore',
    )
    expect(md).toContain(
      '# keep @dancingteeth/agent-looper in package.json even if .cursor/loops is gitignored',
    )
    expect(md).toContain('pnpm exec agent-loop-setup')
    expect(md).toContain('pnpm exec agent-loop-prompt --out .cursor/loops/my-task')
    expect(md).toContain('<cursor|cline|opencode|pi|codex|dsh|muse|claude>')
    expect(md).not.toContain('@0.5.0')
  })

  it('every HTML page cache-busts styles.css when linked', () => {
    const htmlFiles: string[] = []
    function walk(dir: string) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) walk(full)
        else if (entry.name.endsWith('.html')) htmlFiles.push(full)
      }
    }
    walk(siteRoot)
    expect(htmlFiles.length).toBeGreaterThan(0)
    for (const file of htmlFiles) {
      const html = fs.readFileSync(file, 'utf8')
      if (!html.includes('styles.css')) continue
      expect(html, path.relative(siteRoot, file)).toMatch(/styles\.css\?v=/)
    }
  })

  it('names cost presets and reverse repair copy in HTML, markdown, and JSON-LD', () => {
    const html = readSite('index.html')
    const md = readSite('index.md')
    const graph = jsonLdGraph(html)

    const faq = graph.find(
      (node) =>
        typeof node === 'object' &&
        node !== null &&
        (node as { '@type'?: string })['@type'] === 'FAQPage',
    ) as {
      mainEntity?: Array<{
        name?: string
        acceptedAnswer?: { text?: string }
      }>
    }

    const presetsQuestion = faq?.mainEntity?.find(
      (q) => q.name === 'How do worker and judge presets work?',
    )
    const reverseQuestion = faq?.mainEntity?.find(
      (q) => q.name === 'What if the code is already broken?',
    )

    for (const preset of ['minmax', 'balanced', 'cursor'] as const) {
      expect(html).toContain(preset)
      expect(md).toContain(preset)
      expect(presetsQuestion?.acceptedAnswer?.text).toContain(preset)
    }

    expect(html).toContain('What if the code is already broken?')
    expect(html).toContain('Reverse starts from a red check')
    expect(md).toContain('What if the code is already broken?')
    expect(md).toContain('Reverse starts from a red check')
    expect(reverseQuestion?.acceptedAnswer?.text).toContain(
      'Reverse starts from a red check',
    )
    expect(reverseQuestion?.acceptedAnswer?.text).toContain(
      'without copying broken internals',
    )
  })

  it('names hang switch, alive skill, and report card in HTML, markdown, and JSON-LD', () => {
    const html = readSite('index.html')
    const md = readSite('index.md')
    const graph = jsonLdGraph(html)

    const faq = graph.find(
      (node) =>
        typeof node === 'object' &&
        node !== null &&
        (node as { '@type'?: string })['@type'] === 'FAQPage',
    ) as {
      mainEntity?: Array<{
        name?: string
        acceptedAnswer?: { text?: string }
      }>
    }

    const stuckQuestion = faq?.mainEntity?.find(
      (q) => q.name === 'What happens if the worker gets stuck?',
    )
    const reportQuestion = faq?.mainEntity?.find(
      (q) => q.name === 'What do I get when a loop finishes?',
    )

    const hangSwitch =
      'switches right away without waiting for the stuck-check count'
    const aliveSkill = 'check-running-loops'
    const reportCard = 'report card'

    for (const surface of [html, md] as const) {
      expect(surface).toContain(hangSwitch)
      expect(surface).toContain(aliveSkill)
      expect(surface.toLowerCase()).toContain(reportCard)
    }

    expect(stuckQuestion?.acceptedAnswer?.text).toContain(hangSwitch)
    expect(reportQuestion?.acceptedAnswer?.text).toContain(aliveSkill)
    expect(reportQuestion?.acceptedAnswer?.text?.toLowerCase()).toContain(
      reportCard,
    )

    expect(html).toContain('tui-answer--report')
    expect(html).toContain('tui-answer--prompt')
  })

  it('ships the shadcn/improve import FAQ on html, md, JSON-LD, docs and llms.txt', () => {
    const html = readSite('index.html')
    const md = readSite('index.md')
    const question = 'Can Agent Looper run a plan from shadcn/improve?'
    const faq = jsonLdGraph(html).find(
      (node) =>
        typeof node === 'object' &&
        node !== null &&
        (node as { '@type'?: string })['@type'] === 'FAQPage',
    ) as { mainEntity?: Array<{ name?: string; acceptedAnswer?: { text?: string } }> }
    const answer = faq?.mainEntity?.find((q) => q.name === question)?.acceptedAnswer?.text
    expect(answer).toContain('agent-loop-import')
    expect(html).toContain(`<h2>${question}</h2>`)
    expect(md).toContain(`## ${question}`)
    for (const surface of [html, md, answer ?? ''] as const) {
      expect(surface).toContain('pnpm exec agent-loop-import plans/001-your-plan.md')
      expect(surface).toContain('STOP conditions')
    }
    expect(html).toContain('href="https://github.com/shadcn/improve"')
    for (const file of ['docs/index.html', 'docs/index.md', 'llms.txt']) {
      expect(readSite(file), file).toContain('docs/improve-import.md')
    }
    expect(readSite('llms.txt')).toContain('`agent-loop-import`')
  })

  it('ships prompt FAQ with agent + terminal paths, Claude, Muse 1.3, list/billed spend, no version pins', () => {
    const html = readSite('index.html')
    const md = readSite('index.md')
    const harnessHtml = readSite('harnesses/index.html')
    const harnessMd = readSite('harnesses/index.md')
    const graph = jsonLdGraph(html)

    const faq = graph.find(
      (node) =>
        typeof node === 'object' &&
        node !== null &&
        (node as { '@type'?: string })['@type'] === 'FAQPage',
    ) as {
      mainEntity?: Array<{
        name?: string
        acceptedAnswer?: { text?: string }
      }>
    }

    const promptQuestion = faq?.mainEntity?.find(
      (q) => q.name === 'How do I start a loop from an idea?',
    )
    const reportQuestion = faq?.mainEntity?.find(
      (q) => q.name === 'What do I get when a loop finishes?',
    )

    const agentPathBeat = 'with Agent Looper'
    const setupBeat = 'agent-loop-setup'
    const promptBeat = 'agent-loop-prompt'
    const spendBeat = 'public API rates, including prompt-cache'
    const runtimeUnion = 'cursor|cline|opencode|pi|codex|dsh|muse|claude'

    for (const surface of [html, md] as const) {
      expect(surface).toContain(agentPathBeat)
      expect(surface).toContain(setupBeat)
      expect(surface).toContain(promptBeat)
      expect(surface).toContain(spendBeat)
      expect(surface).toContain(runtimeUnion)
      expect(surface).not.toContain('@0.5.0')
      expect(surface).not.toMatch(/@dancingteeth\/agent-looper@/)
    }

    const promptFaqSurfaces = [
      html.slice(
        html.indexOf('tui-answer--prompt'),
        html.indexOf('tui-answer--report'),
      ),
      md.slice(
        md.indexOf('## How do I start a loop from an idea?'),
        md.indexOf('## What do I get when a loop finishes?'),
      ),
      promptQuestion?.acceptedAnswer?.text ?? '',
    ]
    for (const surface of promptFaqSurfaces) {
      expect(surface).toMatch(/coding agent.*logo/i)
      expect(surface).toContain(agentPathBeat)
      expect(surface).toContain(setupBeat)
      expect(surface).toContain(promptBeat)
      expect(surface).not.toMatch(/\bInk\b/i)
      expect(surface).not.toMatch(/\bDoppler\b/i)
      expect(surface).not.toMatch(/freeze lint/i)
      expect(surface).not.toMatch(/gameable greps/i)
      expect(surface).not.toMatch(/judge \(not the worker\)/i)
    }

    const promptCard =
      html.match(
        /<article class="tui-answer tui-answer--prompt">[\s\S]*?<\/article>/,
      )?.[0] ?? ''
    expect(promptCard).not.toContain('<ol>')
    expect(promptCard).not.toContain('<ul>')
    expect(promptCard).toMatch(/<p>[\s\S]*<\/p>\s*<p>/)

    expect(reportQuestion?.acceptedAnswer?.text).toContain('billed')
    expect(reportQuestion?.acceptedAnswer?.text).toContain('$0 subscription turns')

    const claudeCard =
      harnessHtml.match(
        /<article class="harness-card" id="claude">[\s\S]*?<\/article>/,
      )?.[0] ?? ''
    expect(claudeCard).toContain('--runtime claude')
    expect(claudeCard).toContain('sonnet')
    expect(claudeCard).toContain('opus')
    expect(claudeCard).toContain('2.1.169+')
    expect(claudeCard).toContain('claude login')
    expect(claudeCard).toContain('--safe-mode')
    expect(claudeCard).toContain('docs/claude-runtime.md')
    expect(claudeCard).not.toMatch(/\bMCP\b/i)

    expect(harnessHtml).toContain('muse-spark-1.3-contributor')
    expect(harnessMd).toContain('muse-spark-1.3-contributor')
    expect(harnessHtml).not.toContain('muse-spark-1.2-contributor')
    expect(harnessMd).not.toContain('muse-spark-1.2-contributor')

    const agentPanel = html.slice(
      html.indexOf('id="install-panel-agent"'),
      html.indexOf('id="install-panel-human"'),
    )
    expect(agentPanel).toContain('implement it with Agent Looper')
    expect(agentPanel).toContain('pnpm exec agent-loop-setup')
    expect(agentPanel).toContain('pnpm exec agent-loop-prompt --out .cursor/loops/')
    expect(agentPanel).toContain(runtimeUnion)
    expect(agentPanel).not.toMatch(/\bDoppler\b/i)
  })

  it('Claude runtime card describes judge as optional without MCP on the site', () => {
    const html = readSite('harnesses/index.html')
    const clineCard =
      html.match(/<article class="harness-card" id="claude">[\s\S]*?<\/article>/)?.[0] ?? ''
    expect(clineCard).toMatch(/optional/i)
    expect(clineCard).toContain('opus')
    expect(clineCard).not.toMatch(/\bMCP\b/i)

    const md = readSite('harnesses/index.md')
    const claudeSection = md.slice(md.indexOf('### Claude'))
    expect(claudeSection).toMatch(/optional/i)
    expect(claudeSection).toContain('opus')
    expect(claudeSection).not.toMatch(/\bMCP\b/i)
  })

  it('docs and llms.txt link embed API and SECURITY without hosted API negation', () => {
    const docsHtml = readSite('docs/index.html')
    const docsMd = readSite('docs/index.md')
    const llms = readSite('llms.txt')

    for (const body of [docsHtml, docsMd, llms]) {
      expect(body).toContain('docs/embed-api.md')
      expect(body).toContain('SECURITY.md')
    }

    expect(docsHtml).toContain('no separate hosted OpenAPI')
    expect(docsMd).toMatch(/no separate hosted OpenAPI/i)
  })

  it('privacy pages describe cookieless PostHog EU analytics', () => {
    const html = readSite('privacy/index.html')
    const md = readSite('privacy/index.md')
    for (const body of [html, md]) {
      expect(body).toMatch(/PostHog/i)
      expect(body).toMatch(/EU|eu\.i\.posthog\.com/i)
      expect(body).toMatch(/cookieless/i)
      expect(body).toMatch(/\$pageview|page view/i)
      expect(body).toContain('install_copy_clicked')
      expect(body).toContain('grok_bot_add_clicked')
    }
  })

  it('site tree has no committed PostHog project keys', () => {
    function walk(dir: string) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) walk(full)
        else {
          const body = fs.readFileSync(full, 'utf8')
          expect(body, path.relative(siteRoot, full)).not.toMatch(/phc_/)
        }
      }
    }
    walk(siteRoot)
  })

  it('analytics.js uses cookieless PostHog with install copy and Grok Bot add capture', () => {
    const js = readSite('analytics.js')
    expect(js).toContain("cookieless_mode: 'always'")
    expect(js).toContain('autocapture: false')
    expect(js).toContain("person_profiles: 'never'")
    expect(js).toContain('install_copy_clicked')
    expect(js).toContain('installCopyQueue')
    expect(js).toContain('flushInstallCopyQueue')
    expect(js).toContain('grok_bot_add_clicked')
    expect(js).toContain('grokBotAddQueue')
    expect(js).toContain('flushGrokBotAddQueue')
    expect(js).toContain('#grok-bot-add')
    expect(js).toMatch(/posthogReady\s*=\s*true/)
    expect(js).toContain('flushInstallCopyQueue()')
    expect(js).toContain('flushGrokBotAddQueue()')
  })

  it('index.html only emits install copy analytics for install snippet ids', () => {
    const html = readSite('index.html')
    const guard = "id === 'install-snippet-agent' || id === 'install-snippet-human'"
    expect(html).toContain(guard)
    expect(html.indexOf('looper:install_copy_clicked')).toBeGreaterThan(html.indexOf(guard))
  })

  it('harnesses Grok Bot operator card links to the public x.ai bot', () => {
    const html = readSite('harnesses/index.html')
    expect(html).toContain('https://x.ai/bot/AETdGbRRNWfckrRGv22LD')
    expect(html).toContain('id="grok-bot-add"')
    expect(html).toContain('harness-operator')
    expect(html).toContain('looper-bot.png')
    expect(html).toContain('Add to Grok Bot')
    expect(html).toMatch(/width="120"/)
    expect(html).toContain('harness-operator__shot')
    expect(html).toContain('harness-operator__title">Agent Looper Grok Bot')
    expect(html).toContain('harness-section-label">Operator')
    expect(html).toContain('id="harness-runtimes-heading">Runtimes')
    expect(html).toContain('class="harness-grid"')
    const jumpRow = html.match(/<nav class="harness-logos"[\s\S]*?<\/nav>/)?.[0] ?? ''
    expect(jumpRow).not.toMatch(/grok-bot/i)
    expect(jumpRow).not.toContain('looper-bot')
    expect(html).not.toContain('href="#grok-bot"')

    const md = readSite('harnesses/index.md')
    expect(md).toContain('https://x.ai/bot/AETdGbRRNWfckrRGv22LD')
    expect(md).toContain('[Add to Grok Bot]')
    const operatorTagline =
      "You say what to build and how to know it's done. It keeps a coding agent working on your computer until that check passes."
    expect(html).toContain(operatorTagline)
    expect(md).toContain(operatorTagline)
    const taglineText =
      html.match(/class="harness-operator__tagline">([^<]+)/)?.[1]?.trim() ?? ''
    expect(taglineText).toBe(operatorTagline)
    expect(taglineText).not.toMatch(/\bloop\b/i)
    expect(taglineText).not.toMatch(/fresh worker/i)
    expect(md).toContain('## Operator — Agent Looper Grok Bot')
    expect(md).toContain('## Runtimes')
    expect(md).toContain('looper-bot.png')
  })

  it('runtime cards describe judge-on-worker defaults, not a Cursor default', () => {
    const html = readSite('harnesses/index.html')
    const md = readSite('harnesses/index.md')
    const cases = [
      {
        id: 'cline',
        chip: /worker model by default, override any/i,
        mdHeading: '### Cline',
        mdEnd: '### OpenCode',
        mdNeedle: /worker model by default, override any/i,
      },
      {
        id: 'opencode',
        chip: /same runtime by default.*opencode-go\/deepseek-v4-pro/i,
        mdHeading: '### OpenCode',
        mdEnd: '### Pi',
        mdNeedle: /same runtime by default.*opencode-go\/deepseek-v4-pro/i,
      },
      {
        id: 'pi',
        chip: /worker model by default, override any/i,
        mdHeading: '### Pi',
        mdEnd: '### Codex',
        mdNeedle: /worker model by default, override any/i,
      },
      {
        id: 'codex',
        chip: /same runtime by default.*gpt-5\.6-sol/i,
        mdHeading: '### Codex',
        mdEnd: '### Muse',
        mdNeedle: /same runtime by default.*gpt-5\.6-sol/i,
      },
      {
        id: 'muse',
        chip: /same runtime by default.*PAYG Spark/i,
        mdHeading: '### Muse',
        mdEnd: '### Claude',
        mdNeedle: /same runtime by default.*PAYG Spark/i,
      },
      {
        id: 'claude',
        chip: /same runtime by default.*opus/i,
        mdHeading: '### Claude',
        mdEnd: undefined,
        mdNeedle: /same runtime by default.*`opus`/i,
      },
    ] as const

    for (const { id, chip, mdHeading, mdEnd, mdNeedle } of cases) {
      const card =
        html.match(
          new RegExp(`<article class="harness-card" id="${id}">[\\s\\S]*?<\\/article>`),
        )?.[0] ?? ''
      expect(card, id).toMatch(/optional/i)
      expect(card, id).toMatch(/override any/i)
      expect(card, id).not.toMatch(/Judge Cursor/i)
      expect(card, id).not.toMatch(/Judge: Cursor/i)
      expect(card, id).not.toMatch(/any runtime, optional/i)
      expect(card, id).toMatch(chip)

      const mdStart = md.indexOf(mdHeading)
      const mdSlice = mdEnd ? md.slice(mdStart, md.indexOf(mdEnd)) : md.slice(mdStart)
      expect(mdSlice, id).toMatch(/optional/i)
      expect(mdSlice, id).not.toMatch(/Judge: Cursor/i)
      expect(mdSlice, id).toMatch(mdNeedle)
    }

    const cursorCard =
      html.match(
        /<article class="harness-card" id="cursor">[\s\S]*?<\/article>/,
      )?.[0] ?? ''
    expect(cursorCard).toContain('grok-4.7')
    expect(cursorCard).toMatch(/optional/i)

    const grokBot = html.slice(
      html.indexOf('id="grok-bot"'),
      html.indexOf('id="harness-runtimes-heading"'),
    )
    expect(grokBot).toMatch(/defaults to the worker's runtime/i)
    expect(grokBot).not.toMatch(/judge by default/i)

    const opencodeCard =
      html.match(
        /<article class="harness-card" id="opencode">[\s\S]*?<\/article>/,
      )?.[0] ?? ''
    expect(opencodeCard).toContain('@dancingteeth/opencode-agent-looper')
    expect(opencodeCard).toContain('agent:loop')
    expect(opencodeCard).toContain('launchPrefix')
    expect(opencodeCard).toContain(
      'opencode plugin add @dancingteeth/opencode-agent-looper',
    )
    expect(opencodeCard).toContain(
      '"plugin": ["@dancingteeth/opencode-agent-looper"]',
    )
  })

  it('homepage and llms do not claim a Cursor default judge for non-Cursor workers', () => {
    const llms = readSite('llms.txt')
    expect(llms).toMatch(/no Cursor default judge/i)
    expect(llms).toMatch(/reviewRuntime.*cursor/i)

    const html = readSite('index.html')
    const md = readSite('index.md')
    for (const surface of [html, md] as const) {
      expect(surface).toMatch(/Leave [`<code>]*reviewRuntime[`<\/code>]* unset/i)
      expect(surface).toMatch(/not Cursor by default/i)
      expect(surface).not.toMatch(/default judge.*grok-4\.7.*opencode/i)
    }
    const graph = jsonLdGraph(html)
    const faq = graph.find(
      (node) =>
        typeof node === 'object' &&
        node !== null &&
        (node as { '@type'?: string })['@type'] === 'FAQPage',
    ) as {
      mainEntity?: Array<{
        name?: string
        acceptedAnswer?: { text?: string }
      }>
    }
    const presetsQuestion = faq?.mainEntity?.find(
      (q) => q.name === 'How do worker and judge presets work?',
    )
    expect(presetsQuestion?.acceptedAnswer?.text).toMatch(/not Cursor by default/i)
  })

  it('help section leads with dep, issues, optional telemetry, and Ko-fi', () => {
    const html = readSite('index.html')
    expect(html).toContain('id="help"')
    expect(html).toContain('public <code>package.json</code>')
    expect(html).toContain('gitignore')
    expect(html).toContain('AGENT_LOOPER_TELEMETRY=1')
    expect(html).toContain('https://ko-fi.com/dancingteeth')
    expect(html).toContain('class="kofi-btn"')

    const footer = html.slice(html.indexOf('class="site-footer"'))
    expect(footer).toContain('https://ko-fi.com/dancingteeth')

    const md = readSite('index.md')
    expect(md).toContain('## If this is useful')
    expect(md).toContain('package.json')
    expect(md).toContain('gitignore')
    expect(md).toContain('AGENT_LOOPER_TELEMETRY=1')
    expect(md).toContain('https://ko-fi.com/dancingteeth')
  })

  it('each page with nav has header Ko-fi link with coffee SVG', () => {
    const pages = [
      'index.html',
      'about/index.html',
      'contact/index.html',
      'docs/index.html',
      'privacy/index.html',
      'harnesses/index.html',
      '404.html',
    ]
    const coffeeSvg = '<path d="M10 2v2"/>'
    for (const page of pages) {
      const html = readSite(page)
      expect(html, page).toContain('<nav class="nav">')
      const navStart = html.indexOf('<nav class="nav">')
      const navEnd = html.indexOf('</nav>', navStart)
      const nav = html.slice(navStart, navEnd)
      expect(nav, page).toContain('class="nav-kofi"')
      expect(nav, page).toContain('https://ko-fi.com/dancingteeth')
      expect(nav, page).toContain(coffeeSvg)
      expect(nav, page).toMatch(/aria-label="Support on Ko-fi"/)
      expect(nav, page).toContain('target="_blank"')
      expect(nav, page).toContain('rel="noopener noreferrer"')
    }
  })

  it('footer Ko-fi link on every page with site-footer', () => {
    const pages = [
      'index.html',
      'about/index.html',
      'contact/index.html',
      'docs/index.html',
      'privacy/index.html',
      'harnesses/index.html',
      '404.html',
    ]
    for (const page of pages) {
      const html = readSite(page)
      expect(html, page).toContain('class="site-footer"')
      const footer = html.slice(html.indexOf('class="site-footer"'))
      expect(footer, page).toContain('https://ko-fi.com/dancingteeth')
      expect(footer, page).toMatch(/Privacy[\s\S]{0,120}Ko-fi/)
    }
  })

  it('keeps homepage copy concise while llms.txt and harnesses carry technical runtime details', () => {
    const html = readSite('index.html')
    const md = readSite('index.md')
    const llms = readSite('llms.txt')
    const harnessHtml = readSite('harnesses/index.html')
    const harnessMd = readSite('harnesses/index.md')
    const graph = jsonLdGraph(html)

    const faq = graph.find(
      (node) =>
        typeof node === 'object' &&
        node !== null &&
        (node as { '@type'?: string })['@type'] === 'FAQPage',
    ) as {
      mainEntity?: Array<{
        name?: string
        acceptedAnswer?: { text?: string }
      }>
    }

    const promptQuestion = faq?.mainEntity?.find(
      (q) => q.name === 'How do I start a loop from an idea?',
    )

    const setupWizardBeat = 'one-screen setup wizard'
    const plantBeat = 'removes any frozen basename'
    const modelsDevBeat = 'models.dev'
    const flashDefault = 'deepseek-flash'
    const flash41Slug = 'deepseek-v4.1-flash'
    const grok47Beat = 'grok-4.7'
    const codexAstraBeat = 'gpt-6-astra'
    const claudeAliasBeat = 'latest-per-family'
    const dshEnvKeyBeat = 'DEEPSEEK_API_KEY'
    const dshPreflightBeat = 'agent-check dsh'
    const dshLayoutV1Beat = 'layout v1'

    const presetsQuestion = faq?.mainEntity?.find(
      (q) => q.name === 'How do worker and judge presets work?',
    )

    for (const surface of [html, md] as const) {
      expect(surface).toContain(setupWizardBeat)
      expect(surface).toContain(grok47Beat)
      expect(surface).not.toContain('0.5.0')
      expect(surface).not.toMatch(/\bInk\b/i)
      expect(surface).not.toMatch(/Current npm.*0\.6\.0/i)
      expect(surface).not.toMatch(/Current npm.*0\.6\.1/i)
      expect(surface).not.toMatch(/Current npm.*0\.6\.2/i)
      expect(surface).not.toMatch(/Current npm.*0\.6\.3/i)
      expect(surface).not.toMatch(/Current npm.*0\.7\.0/i)
      expect(surface).not.toMatch(/Current npm.*0\.7\.1/i)
      expect(surface).not.toMatch(/Current npm.*0\.7\.2/i)
      expect(surface).not.toMatch(/Current npm.*0\.7\.[3-9]/i)
      expect(surface).not.toMatch(/supported line \*\*0\.6\.x\*\*/i)
      expect(surface).not.toMatch(/supported line \*\*0\.7\.x\*\*/i)
    }

    expect(llms).toContain('Current npm: **0.10.0**')
    expect(llms).toContain('0.10.x')
    expect(llms).not.toContain('Current npm: **0.8.6**')
    expect(llms).not.toContain('Current npm: **0.7.')
    expect(llms).toContain('@dancingteeth/opencode-agent-looper')
    expect(llms).toMatch(/no Cursor default judge/i)
    expect(llms).toContain('agent-loop --version')
    expect(llms).toMatch(/unknown flags fail/i)
    expect(llms).not.toMatch(/package.bin/i)
    expect(llms).not.toMatch(/lints only its own loop/i)
    expect(llms).not.toContain('0.5.0')
    expect(llms).not.toContain('Current npm: **0.7.2**')
    expect(llms).not.toContain('Current npm: **0.7.1**')
    expect(llms).not.toContain('Current npm: **0.7.0**')
    expect(llms).not.toContain('Current npm: **0.6.3**')
    expect(llms).not.toMatch(/supported line \*\*0\.6\.x\*\*/)
    expect(llms).not.toContain('Current npm: **0.6.2**')
    expect(llms).not.toContain('Current npm: **0.6.1**')
    expect(llms).not.toContain('Current npm: **0.6.0**')
    expect(llms).toContain(grok47Beat)
    expect(llms).toContain(flash41Slug)
    expect(llms).toContain(dshPreflightBeat)
    expect(llms).toContain(dshEnvKeyBeat)
    expect(llms).not.toContain('must be a flat')
    expect(llms).toContain(dshLayoutV1Beat)
    expect(llms).toContain(setupWizardBeat)
    expect(llms).toContain(plantBeat)
    expect(llms).toContain(modelsDevBeat)

    expect(promptQuestion?.acceptedAnswer?.text).toContain(setupWizardBeat)
    expect(presetsQuestion?.acceptedAnswer?.text).toContain(grok47Beat)

    const cursorCard =
      harnessHtml.match(
        /<article class="harness-card" id="cursor">[\s\S]*?<\/article>/,
      )?.[0] ?? ''
    expect(cursorCard).toContain(grok47Beat)
    expect(cursorCard).toMatch(/optional/i)

    const codexCard =
      harnessHtml.match(
        /<article class="harness-card" id="codex">[\s\S]*?<\/article>/,
      )?.[0] ?? ''
    expect(codexCard).toContain(codexAstraBeat)
    expect(codexCard).toContain('gpt-5.6-sol')

    const claudeCard =
      harnessHtml.match(
        /<article class="harness-card" id="claude">[\s\S]*?<\/article>/,
      )?.[0] ?? ''
    expect(claudeCard).toContain(claudeAliasBeat)

    const dshCard =
      harnessHtml.match(
        /<article class="harness-card" id="dsh">[\s\S]*?<\/article>/,
      )?.[0] ?? ''
    expect(dshCard).toContain(dshEnvKeyBeat)
    expect(dshCard).toContain(dshPreflightBeat)
    expect(dshCard).not.toContain('version: "1"')
    expect(dshCard).toContain(flashDefault)
    expect(dshCard).toContain('deepseek-v4-flash')
    expect(dshCard).toMatch(/same runtime by default.*V4 Pro/i)
    expect(harnessMd).toContain(flashDefault)
    expect(harnessMd).toContain('deepseek-v4-flash')
    expect(harnessMd).toContain(flash41Slug)
    expect(harnessMd).toContain(grok47Beat)
    expect(harnessMd).toContain(codexAstraBeat)
    expect(harnessMd).toContain(claudeAliasBeat)
    expect(harnessMd).toContain(dshEnvKeyBeat)
    expect(harnessMd).toContain(dshPreflightBeat)
    expect(harnessMd).toContain(dshLayoutV1Beat)
    expect(harnessMd).not.toContain('version: "1"')
  })

  it('docs pages link the OpenCode companion plugin next to providers', () => {
    const docsHtml = readSite('docs/index.html')
    const docsMd = readSite('docs/index.md')
    const pluginUrl =
      'https://www.npmjs.com/package/@dancingteeth/opencode-agent-looper'
    for (const body of [docsHtml, docsMd]) {
      expect(body).toContain(pluginUrl)
      expect(body).toContain('@dancingteeth/opencode-agent-looper')
      expect(body).toContain('opencode-providers')
      expect(body).toContain('agent-loop --version')
      expect(body).toMatch(/unknown flags/i)
      expect(body).not.toMatch(/package-bin/i)
      expect(body).not.toMatch(/lints only its own loop/i)
    }
  })

  it('every HTML page loads analytics.js', () => {
    const htmlFiles: string[] = []
    function walk(dir: string) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) walk(full)
        else if (entry.name.endsWith('.html')) htmlFiles.push(full)
      }
    }
    walk(siteRoot)
    expect(htmlFiles.length).toBeGreaterThanOrEqual(6)
    for (const file of htmlFiles) {
      const html = fs.readFileSync(file, 'utf8')
      expect(html, path.relative(siteRoot, file)).toContain('analytics.js')
    }
  })
})
