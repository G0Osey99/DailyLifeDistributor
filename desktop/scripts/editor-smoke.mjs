// Run after npm run build. Uses a temporary profile and generated media only.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron } from 'playwright-core'

const dir = mkdtempSync(join(tmpdir(), 'daily-life-'))
const video = join(dir, 'clip.webm'),
  photo = join(dir, 'photo.png')
const launch = () =>
  _electron.launch({
    args: ['dist/main.mjs', `--user-data-dir=${dir}`],
    env: { ...process.env, DLD_DATA_DIR: dir },
  })
let app
try {
  for (const file of [video, photo])
    execFileSync('ffmpeg', [
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=s=360x640:d=1',
      ...(file === photo ? ['-frames:v', '1'] : []),
      file,
    ])
  app = await launch()
  const page = await app.firstWindow()
  page.setDefaultTimeout(4000)
  page.on('pageerror', console.error)
  page.on('console', (msg) => console.log(msg.text()))
  const button = (name) => page.getByRole('button', { name, exact: true })
  const click = (name) => button(name).click()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1070, 700))
  await app.evaluate(
    ({ dialog, shell }, files) => {
      dialog.showOpenDialog = async () => ({ filePaths: [files.shift()], canceled: false })
      shell.showItemInFolder = () => {}
    },
    [...Array(7).fill(video), photo, photo, dir, dir, dir],
  )
  await page.locator('[type=date]').fill('2027-01-04')
  for (let i = 1; i <= 7; i++) {
    await page.locator('#title').fill(`A quieter morning ${i}`)
    if (i !== 7) {
      await page.locator('#description').fill(`Devotional ${i}`)
      await page.locator('.media').getByText('Vertical video', { exact: true }).click()
      await page.getByText('clip.webm').waitFor()
      await click('Next day')
    }
  }
  await page.locator('#description').fill('Where do you find stillness?')
  // D6: approving the title, then editing it, clears the approval.
  await click('Approve title')
  await page.getByText('Title approved', { exact: true }).waitFor()
  await page.locator('#title').fill('A quieter morning 7?')
  await page.getByText('Title not approved yet', { exact: true }).waitFor()
  await page.locator('#title').fill('A quieter morning 7')
  await page.getByText('Title not approved yet', { exact: true }).waitFor()
  await click('Approve title')
  await page.getByText('Title ideas from the transcript').click()
  await page.locator('#transcript').fill('Be still and know.')
  await button('Suggest titles').waitFor()
  if (process.env.DLD_SCREENSHOT)
    await page.screenshot({ path: `${process.env.DLD_SCREENSHOT}.titles.png` })
  await page.locator('.media').getByText('Vertical video', { exact: true }).click()
  await page.locator('.previewContent video').evaluate((v) => v.play())
  await page.getByText('Email thumbnail', { exact: true }).click()
  await page.getByRole('tab', { name: 'Devotional' }).click()
  for (const [id, value] of Object.entries({
    passage: 'Psalm 46:10',
    scripture: 'Be still',
    prayer: 'Help us to listen.',
    credit: 'Studio',
  }))
    await page.locator(`#${id}`).fill(value)
  await page.getByText('Verse photo', { exact: true }).click()
  await page.getByRole('tab', { name: 'Links & timing' }).click()
  await page.locator('#youtube').fill('https://youtu.be/example1234')
  await page.locator('#wistia').fill('app 270110')
  await page.locator('[type=time]').nth(1).fill('08:00')
  await page.getByText('6 of 6 posts ready').waitFor()
  assert.equal(await page.title(), 'Airfold')
  await click('Overview')
  assert.equal(await page.locator('.overview button').count(), 6)
  assert.equal(await page.locator('.overview button strong').first().innerText(), 'YouTube Shorts')
  await page.locator('nav button').first().click()
  await page.locator('.overview').getByText('January 4, 2027 · Eastern Time').waitFor()
  await page.locator('nav button').last().click()
  await page.locator('.overview button').filter({ hasText: 'Spotify' }).click()
  await page.locator('.platformName strong').getByText('Spotify').waitFor()
  for (const name of [
    'Spotify',
    'Wistia',
    'Vista Social',
    'Daily Experience',
    'Email & SMS',
    'YouTube Shorts',
  ]) {
    await page.getByTitle(name, { exact: true }).click()
    await page.locator('.platformName strong').getByText(name).waitFor()
  }
  assert.ok(await page.locator('aside').evaluate((el) => el.scrollWidth <= el.clientWidth))
  await page.getByRole('button', { name: /^Staff handoff/ }).click()
  await page.waitForTimeout(320)
  if (process.env.DLD_SCREENSHOT) await page.screenshot({ path: process.env.DLD_SCREENSHOT })
  await click('Export selected (6)')
  await page.getByText('Exported 6 items').waitFor()
  const packet = join(
    dir,
    readdirSync(dir).find((name) => name.startsWith('Daily Life ')),
  )
  assert.equal(readdirSync(packet).length, 10)
  assert.match(readFileSync(join(packet, 'Spotify.txt'), 'utf8'), /08:00 · America\/New_York/)
  await button('Mark published').nth(1).click()
  await click('Multiple dates')
  await page.getByLabel('Select Monday, January 4').check()
  await page.getByLabel('Select Friday, January 8').check()
  await page.getByLabel('Friday, January 8 · Wistia').uncheck()
  await page.getByTitle('Later week').click()
  await page.getByTitle('Earlier week').click()
  await click('Export selected (5)')
  await page.getByText('Exported 5 items').waitFor()
  const findBatch = (end) =>
    join(
      dir,
      readdirSync(dir).find((n) => n.startsWith(`Daily Life 2027-01-04 to ${end}`)),
    )
  const pair = findBatch('2027-01-08')
  assert.deepEqual(readdirSync(pair).sort(), ['2027-01-04', '2027-01-08', 'Checklist.txt'])
  assert.ok(!readdirSync(join(pair, '2027-01-08')).includes('Wistia.txt'))
  await click('Select entire week')
  if (process.env.DLD_SCREENSHOT) await page.screenshot({ path: process.env.DLD_SCREENSHOT })
  await click('Export selected (23)')
  await page.getByText('Exported 23 items').waitFor()
  const all = findBatch('2027-01-10')
  assert.equal(readdirSync(all).length, 8)
  assert.equal(readFileSync(join(all, 'Checklist.txt'), 'utf8').split('[ ]').length - 1, 23)
  assert.ok(!readdirSync(join(all, '2027-01-10')).includes('Spotify.txt'))
  await click('Close')
  await click('Connections')
  await page
    .locator('.channel')
    .first()
    .getByText('Connect practice channel', { exact: true })
    .click()
  await page.getByText('Connected', { exact: true }).waitFor()
  if (process.env.DLD_SCREENSHOT)
    await page.screenshot({ path: `${process.env.DLD_SCREENSHOT}.connect.png` })
  await click('Open Publishing')
  await click('Select 7 ready dates')
  await click('Run selected (7)')
  await page.locator('.job').first().waitFor()
  assert.equal(await page.locator('.job').count(), 7)
  await page.locator('.job').first().getByText('Cancel', { exact: true }).click()
  await page.locator('.job .status').getByText('Cancelled').waitFor()
  await page.locator('.job .status').getByText('Uploading').first().waitFor()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1380, 910))
  await page.waitForTimeout(200)
  if (process.env.DLD_SCREENSHOT)
    await page.screenshot({ path: `${process.env.DLD_SCREENSHOT}.queue.png` })
  await click('Planner')
  await app.close()
  app = await launch()
  const reopened = await app.firstWindow()
  await reopened.getByText('6 of 6 posts ready').waitFor({ timeout: 5000 })
  assert.equal(await reopened.locator('nav small').count(), 7)
  assert.equal(await reopened.locator('#title').inputValue(), 'A quieter morning 7')
  await reopened.getByRole('button', { name: 'Staff handoff' }).click()
  await reopened.getByRole('button', { name: 'Published', exact: true }).waitFor({ timeout: 3000 })
  await reopened.getByTitle('Close', { exact: true }).click()
  await reopened.getByRole('button', { name: 'Publishing', exact: true }).click()
  await reopened.getByRole('button', { name: 'Scheduled 6' }).waitFor({ timeout: 18000 })
  assert.equal(await reopened.locator('.job').count(), 7)
  await reopened.locator('.practice summary').click()
  await reopened.locator('.runner select').selectOption('expired')
  await reopened.getByRole('button', { name: 'Run sample' }).click()
  const sample = reopened.locator('.job').filter({ hasText: 'A moment to pause' })
  await sample.getByText('Failed', { exact: true }).waitFor({ timeout: 9000 })
  await reopened.getByRole('button', { name: 'Manage' }).click()
  await reopened
    .locator('.channel')
    .first()
    .getByText('Connect practice channel', { exact: true })
    .click()
  await reopened.getByRole('button', { name: 'Open Publishing' }).click()
  await sample.getByRole('button', { name: 'Retry' }).click()
  await sample.locator('.status').getByText('Scheduled').waitFor({ timeout: 10000 })
  await sample.locator('summary').first().click()
  await sample.getByText('Practice ID', { exact: false }).waitFor()
  await sample.getByRole('button', { name: 'Unschedule' }).click()
  await sample.locator('.status').getByText('Cancelled').waitFor()
  await reopened.getByRole('button', { name: 'Connections', exact: true }).click()
  const folder = reopened
    .locator('.channel')
    .filter({ has: reopened.getByRole('heading', { name: 'Wistia', exact: true }) })
  await folder.getByText('Connect practice channel', { exact: true }).click()
  await folder.getByText('Open Publishing').click()
  await reopened.locator('.queueWeek input').last().check()
  await reopened.locator('.practice summary').click()
  await reopened.locator('.runner select').selectOption('interrupted')
  await reopened.getByText('Run selected (1)').click()
  const wistiaJob = reopened.locator('.job').filter({ hasText: 'app 270110' })
  await wistiaJob.locator('.status').getByText('Processed').waitFor({ timeout: 12000 })
  await wistiaJob.locator('summary').first().click()
  await wistiaJob.getByText('restarting from byte 0', { exact: false }).waitFor()
  await reopened.locator('.destinations').getByText('Email & SMS', { exact: true }).click()
  await reopened.getByRole('heading', { name: 'Rock · Email & SMS' }).waitFor()
  await reopened.getByText('Waiting holds no upload slot', { exact: false }).waitFor()
  // Gate 1 rehearsal: shipping the day finds what already ran and skips what isn't connected.
  await reopened.locator('.shipDay summary').click()
  await reopened.locator('.shipDay select').selectOption('2027-01-10')
  await reopened.getByRole('button', { name: 'Ship to all' }).click()
  const ship = reopened.locator('.shipDay tbody')
  await ship.getByText('Already there', { exact: true }).first().waitFor()
  assert.equal(await ship.getByText('Already there', { exact: true }).count(), 2)
  assert.equal(await ship.getByText('Skipped', { exact: true }).count(), 3)
  if (process.env.DLD_SCREENSHOT)
    await reopened.screenshot({ path: `${process.env.DLD_SCREENSHOT}.ship.png` })
  if (process.env.DLD_SCREENSHOT)
    await reopened.screenshot({ path: `${process.env.DLD_SCREENSHOT}.rock.png` })
  if (process.env.DLD_SCREENSHOT)
    await reopened.screenshot({ path: `${process.env.DLD_SCREENSHOT}.wistia.png` })
  await reopened.getByRole('button', { name: 'Planner', exact: true }).click()
  await reopened.getByText('Links & timing', { exact: true }).click()
  assert.equal(await reopened.locator('#wistia').inputValue(), 'app 270110')
  console.log(
    'Seven dates, handoffs, publishing, cancellation, restart, reconnection and retry passed.',
  )
} finally {
  await app?.close()
  rmSync(dir, { recursive: true, force: true })
}
