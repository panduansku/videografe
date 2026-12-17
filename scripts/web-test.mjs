// Uji E2E versi web/PWA dengan emulasi iPad & desktop. Dijalankan di CI (Playwright + Chromium).
import { chromium } from 'playwright'
import fs from 'node:fs'

const URL = process.env.TEST_URL || 'http://localhost:4173/'
fs.mkdirSync('shots', { recursive: true })
let failed = 0
const ok = (cond, msg) => {
  if (cond) console.log('  ok  ', msg)
  else {
    failed++
    console.error('  FAIL', msg)
  }
}

const profiles = [
  ['ipad-portrait', { viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, true],
  ['ipad-landscape', { viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, true],
  ['ipad-pro-landscape', { viewport: { width: 1366, height: 1024 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, true],
  ['desktop', { viewport: { width: 1600, height: 900 } }, false],
]


// ---- tiruan API Anthropic: respons tool_use sesuai skema, tanpa biaya dan tanpa jaringan ----
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="1000" height="600" fill="#f1eee6"/><circle cx="500" cy="300" r="120" fill="none" stroke="#1f2328" stroke-width="4"/><script>alert(1)</script></svg>'
const STORY = {
  title: 'Pulang ke Desa',
  logline: 'Seorang perantau pulang dan menemukan desanya berubah. Gaya hangat sinematik.',
  defaultLens: '35mm',
  shots: [
    ['01', 'EWS', "Bird's Eye", 'Crane/Drone', 4], ['01', 'MS', 'Eye Level', 'Gimbal', 3],
    ['02', 'CU', 'Eye Level', 'Static', 3], ['02', 'WS', 'Low Angle', 'Pan', 4],
  ].map(([scene, size, angle, movement, duration], i) => ({
    scene, size, angle, movement, lens: '35mm', lighting: 'golden hour', audio: i === 1 ? 'VO: aku pulang' : '',
    notes: `Aksi shot ${i + 1}`, duration, sketchBrief: 'a figure walking, centered',
  })),
  music: {
    brief: 'Hangat dan nostalgik.', mood: 'nostalgik', bpm: 84, key: 'D', mode: 'major', instruments: 'piano, gitar akustik',
    structure: 'intro lembut -> build -> klimaks -> outro', prompt: 'warm nostalgic acoustic piano, 84 bpm',
    cues: [{ scene: '01', mood: 'tenang', energy: 2, bpm: 80, instruments: 'piano', notes: 'masuk perlahan' }],
  },
}
const MUSIC = STORY.music
async function mockAnthropic(page, stats) {
  await page.route('https://api.anthropic.com/**', async (route) => {
    const req = route.request()
    if (req.method() === 'OPTIONS') {
      return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' } })
    }
    const body = JSON.parse(req.postData() || '{}')
    const tool = body.tool_choice?.name
    stats.calls.push(tool)
    stats.key = req.headers()['x-api-key']
    const input = tool === 'create_storyboard' ? STORY : tool === 'submit_sketch' ? { svg: SVG } : tool === 'plan_music' ? MUSIC : {}
    await route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' },
      body: JSON.stringify({ id: 'msg_test', type: 'message', role: 'assistant', model: body.model, stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'tu_1', name: tool, input }], usage: { input_tokens: 1, output_tokens: 1 } }),
    })
  })
}

const browser = await chromium.launch()

for (const [name, opts, compact] of profiles) {
  console.log(`\n== ${name} ==`)
  const ctx = await browser.newContext(opts)
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))

  try {
    await page.goto(URL)
    await page.waitForSelector('[data-testid=project-card]', { timeout: 15000 })
    ok((await page.locator('h1:has-text("Dashboard")').count()) === 1, 'aplikasi dibuka di dashboard')
    const headTop = await page.evaluate(() => Math.round(document.querySelector('header').getBoundingClientRect().top))
    ok(headTop >= 0, `header dashboard terlihat penuh (top=${headTop})`)
    await page.locator('[data-testid=project-card]').first().click()
    await page.waitForSelector('main [draggable=true]', { timeout: 10000 })
    const cards = () => page.locator('main [draggable=true]').count()
    const n = await cards()
    ok(n >= 4, `kartu contoh tampil (${n})`)

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
    ok(!overflow, 'tanpa scroll horizontal halaman')
    const headerFits = await page.evaluate(() => {
      const h = document.querySelector('header')
      return h.scrollWidth <= h.clientWidth + 1
    })
    ok(headerFits, 'topbar muat tanpa terpotong')
    await page.screenshot({ path: `shots/${name}-1-grid.png` })

    // Tambah shot lewat tombol di grid
    await page.locator('main button:has-text("Tambah shot")').click()
    await page.waitForTimeout(300)
    ok((await cards()) === n + 1, 'tambah shot -> jumlah kartu +1')

    // Inspector: terbuka otomatis di layar ringkas, permanen di desktop
    await page.waitForSelector('text=Status Syuting', { timeout: 5000 })
    ok(true, compact ? 'inspector terbuka sebagai panel geser' : 'inspector tampil di panel kanan')
    await page.screenshot({ path: `shots/${name}-2-inspector.png` })

    // Status shot -> badge muncul di kartu
    await page.getByRole('button', { name: 'Pick', exact: true }).click()
    await page.waitForTimeout(200)
    ok((await page.locator('main span:text-is("Pick")').count()) >= 1, 'status Pick tampil di kartu')

    // Geser urutan dengan tombol (pengganti drag di layar sentuh)
    const idxOf = () => page.evaluate(() => Array.from(document.querySelectorAll('main [draggable=true]')).findIndex((c) => c.textContent.includes('Pick')))
    const before = await idxOf()
    await page.getByRole('button', { name: 'Geser ke kiri' }).click()
    await page.waitForTimeout(200)
    const after = await idxOf()
    ok(after === before - 1, `geser ke kiri (${before} -> ${after})`)

    // Sketsa: gambar garis dengan pointer, simpan, pastikan vektor muncul di kartu
    await page.locator('aside button:has-text("Sketsa")').first().click()
    const pad = page.locator('.cursor-crosshair')
    await pad.waitFor({ timeout: 5000 })
    const box = await pad.boundingBox()
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.3)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5, { steps: 8 })
    await page.mouse.up()
    await page.screenshot({ path: `shots/${name}-3-sketch.png` })
    await page.getByRole('button', { name: 'Selesai' }).click()
    await page.waitForTimeout(300)
    ok((await page.locator('main svg[viewBox^="0 0 1000"] path').count()) >= 1, 'sketsa tersimpan & tampil di kartu')

    if (compact) {
      await page.getByRole('button', { name: 'Tutup panel' }).click()
      await page.waitForTimeout(200)
      ok((await page.locator('text=Status Syuting').count()) === 0, 'panel inspector bisa ditutup')
      // Ketuk kartu -> inspector terbuka lagi
      await page.locator('main [draggable=true]').first().click()
      await page.waitForSelector('text=Status Syuting', { timeout: 3000 })
      ok(true, 'ketuk kartu membuka inspector')
      await page.getByRole('button', { name: 'Tutup panel' }).click()
    }

    // Persistensi (IndexedDB): muat ulang, data harus tetap ada
    await page.waitForTimeout(1200)
    await page.reload()
    await page.waitForSelector('[data-testid=project-card]')
    await page.locator('[data-testid=project-card]').first().click()
    await page.waitForSelector('main [draggable=true]')
    ok((await cards()) === n + 1, 'data bertahan setelah reload (IndexedDB)')
    ok((await page.locator('main span:text-is("Pick")').count()) >= 1, 'status bertahan setelah reload')
    await page.screenshot({ path: `shots/${name}-4-after-reload.png` })

    // PWA: manifest, service worker, offline (satu profil cukup)
    if (name === 'ipad-portrait') {
      const m = await page.evaluate(async () => {
        const link = document.querySelector('link[rel=manifest]')
        const r = await fetch(link.href)
        return { status: r.status, json: await r.json(), apple: !!document.querySelector('link[rel=apple-touch-icon]') }
      })
      ok(m.status === 200 && m.json.display === 'standalone' && m.json.icons.length >= 3, 'manifest valid (standalone + ikon)')
      ok(m.apple, 'apple-touch-icon terpasang')
      await page.evaluate(() =>
        Promise.race([navigator.serviceWorker.ready, new Promise((_, rej) => setTimeout(() => rej(new Error('service worker tidak aktif dalam 15 dtk')), 15000))]),
      )
      const cached = await page.evaluate(async () => {
        const keys = await caches.keys()
        const c = await caches.open(keys[0])
        return { keys, n: (await c.keys()).length }
      })
      ok(cached.keys.includes('shotflow-v1') && cached.n >= 8, `service worker mem-cache aset (${cached.n} entri)`)
      await page.reload() // sekarang dikontrol SW
      await page.waitForSelector('[data-testid=project-card]')
      await ctx.setOffline(true)
      await page.reload()
      await page.waitForSelector('[data-testid=project-card]', { timeout: 10000 })
      ok(true, 'aplikasi terbuka saat offline')
      await page.screenshot({ path: `shots/${name}-5-offline.png` })
      await ctx.setOffline(false)
    }

    // Kembali ke dashboard (setelah reload halaman berada di dashboard, jadi buka proyek dulu bila perlu)
    if ((await page.getByRole('button', { name: 'Kembali ke dashboard' }).count()) === 0) {
      await page.locator('[data-testid=project-card]').first().click()
      await page.waitForSelector('main [draggable=true]')
    }
    await page.getByRole('button', { name: 'Kembali ke dashboard' }).click()
    await page.waitForSelector('[data-testid=project-card]')
    ok((await page.locator('h1:has-text("Dashboard")').count()) === 1, 'tombol kembali ke dashboard berfungsi')
    await page.screenshot({ path: `shots/${name}-6-dashboard.png` })

    // Cerita -> storyboard otomatis (API ditiru)
    if (name !== 'ipad-landscape') {
      const stats = { calls: [], key: '' }
      await mockAnthropic(page, stats)
      const projectsBefore = await page.locator('[data-testid=project-card]').count()
      await page.getByRole('button', { name: /Buat dari cerita/ }).click()
      const create = page.getByRole('button', { name: /Buat Storyboard/ })
      ok(await create.isDisabled(), 'tombol Buat nonaktif sebelum cerita dan API key terisi')
      await page.getByLabel('Cerita', { exact: true }).fill('Seorang perantau pulang ke desa setelah sepuluh tahun dan menemukan sawah masa kecilnya telah menjadi jalan raya.')
      await page.getByLabel('API key').fill('sk-ant-test-key-1234567890')
      await create.click()
      await page.waitForSelector('main [draggable=true]', { timeout: 20000 })
      ok((await cards()) === 4, 'storyboard otomatis menghasilkan 4 shot')
      ok(stats.calls[0] === 'create_storyboard' && stats.calls.filter((c) => c === 'submit_sketch').length === 4, `AI dipanggil: 1 cerita + 4 sketsa (${stats.calls.join(',')})`)
      ok(stats.key === 'sk-ant-test-key-1234567890', 'API key dikirim lewat header x-api-key')
      const sketches = await page.evaluate(() => Array.from(document.querySelectorAll('main [draggable=true] img')).map((i) => i.src.startsWith('data:image/svg+xml')))
      ok(sketches.length === 4 && sketches.every(Boolean), 'setiap kartu punya sketsa gambar')
      const svgText = await page.evaluate(() => {
        const src = document.querySelector('main [draggable=true] img').src
        return atob(src.split(',')[1])
      })
      ok(!/<script/i.test(svgText) && /viewBox="0 0 1000 /.test(svgText), 'SVG dari AI dibersihkan (tanpa script, viewBox dipaksa)')
      ok((await page.locator('main [draggable=true]').first().textContent()).includes('SC-01'), 'penomoran SC/SH otomatis')

      // Sketsa AI per shot + rencana musik
      if (compact) await page.locator('main [draggable=true]').first().click() // di iPad panel detail terbuka saat kartu diketuk
      await page.waitForSelector('text=Status Syuting')
      await page.getByRole('button', { name: /Sketsa AI/ }).click()
      // CSP produksi memblokir waitForFunction (eval), jadi tunggu lewat polling biasa
      for (let i = 0; i < 60 && stats.calls.filter((c) => c === 'submit_sketch').length < 5; i++) await page.waitForTimeout(250)
      await page.locator('button:has-text("Menggambar…")').waitFor({ state: 'detached', timeout: 10000 })
      ok(stats.calls.filter((c) => c === 'submit_sketch').length === 5, 'tombol Sketsa AI per shot memanggil AI')
      if (compact) await page.getByRole('button', { name: 'Tutup panel' }).click()
      await page.getByRole('button', { name: 'Rencana musik' }).click()
      await page.waitForSelector('text=Rencana Musik')
      ok((await page.getByRole('dialog').locator('input[type=number]').first().inputValue()) === '84', 'rencana musik dari AI tampil (84 BPM)')
      ok((await page.locator('text=SC-01').count()) >= 1, 'cue musik per scene tampil')
      await page.getByRole('button', { name: 'Pratinjau musik' }).click()
      await page.waitForTimeout(500)
      await page.screenshot({ path: `shots/${name}-7-music.png` })
      await page.getByRole('button', { name: 'Pratinjau musik' }).click() // toggle: berhenti
      await page.getByRole('button', { name: 'Tutup' }).first().click()

      // Pengaturan AI tersimpan, tapi TIDAK ikut ekspor JSON
      await page.waitForTimeout(1200)
      const exported = await page.evaluate(async () => {
        const db = await new Promise((res, rej) => { const r = indexedDB.open('shotflow', 1); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) })
        return await new Promise((res) => { const g = db.transaction('kv').objectStore('kv').get('shotflow:v1'); g.onsuccess = () => res(g.result) })
      })
      ok(String(exported).includes('sk-ant-test-key'), 'API key tersimpan lokal di perangkat')
      await page.getByRole('button', { name: 'Kembali ke dashboard' }).click()
      await page.waitForSelector('[data-testid=project-card]')
      ok((await page.locator('[data-testid=project-card]').count()) === projectsBefore + 1, 'proyek hasil AI muncul di dashboard')
    }

    ok(errors.length === 0, `tanpa galat console/page${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`)
  } catch (e) {
    failed++
    console.error('  FAIL pengecualian:', String(e).split('\n')[0])
    await page.screenshot({ path: `shots/${name}-error.png` }).catch(() => {})
  }
  await ctx.close()
}

await browser.close()
console.log(failed ? `\nWEB TEST: ${failed} gagal` : '\nWEB TEST OK')
process.exit(failed ? 1 : 0)
