import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { verify } from './browser.mjs';
import { compareRenderers } from './renderers.mjs';

await verify(async (page, checkPage) => {
  await compareRenderers(page, '.stage');
  const text = id => page.textContent('#' + id);
  const run = async state => {
    await page.click('#run');
    await page.waitForSelector(`body[data-run=${state}]`, { timeout: 90000 });
  };
  const total = async () => Number(await page.textContent('#score dd.total'));
  await page.fill('#speed', '2');

  // 기본 예제: 공의 힘이 도미노·레버·망치·양동이를 거쳐 서랍을 연다.
  await run('success');
  assert.ok(parseInt(await text('open')) >= 70, '서랍이 실제로 열려야 한다');
  const chain = await page.locator('#chain button').allTextContents();
  assert.match(chain[0], /^공/);
  assert.match(chain.at(-1), /^서랍장/);
  for (const name of ['도미노', '상자', '레버', '망치', '쇠블록', '도르래']) assert.ok(chain.some(c => c.startsWith(name)), `경로에 ${name}`);
  const time = await text('time'), score = await total();
  assert.ok(score > 1000);

  // 같은 설계는 재생 속도와 관계없이 같은 결과를 낸다.
  await page.fill('#speed', '1.5');
  await page.click('#reset');
  await page.waitForSelector('body[data-run=idle]');
  assert.equal(await text('open'), '0%');
  await run('success');
  assert.equal(await text('time'), time);
  assert.equal(await total(), score);
  await page.fill('#speed', '2');

  // 망치를 지우면 레버에서 끊기고, 되돌리면 다시 성공한다.
  await page.click('#reset');
  await page.waitForSelector('body[data-run=idle]');
  const hammer = await page.locator('#part option', { hasText: '망치' }).getAttribute('value');
  await page.selectOption('#part', hammer);
  await page.click('#remove');
  assert.equal(await text('count'), '11/40');
  await run('fail');
  assert.equal(await text('open'), '0%');
  assert.match(await text('reason'), /레버/);
  await page.click('#undo');
  await page.waitForSelector('body[data-run=idle]');
  assert.equal(await text('count'), '12/40');
  await run('success');

  // 나머지 완성 예제도 성공한다.
  for (const example of ['1', '2']) {
    await page.selectOption('#example', example);
    await page.waitForSelector('body[data-run=idle]');
    await run('success');
  }

  // 공이 아니라 떠 있던 쇠블록이 서랍을 열면 성공으로 치지 않는다.
  await page.selectOption('#example', '4');
  await page.waitForSelector('body[data-run=idle]');
  await page.click('#palette [data-kind=block]');
  await page.fill('#x', '9.8'); await page.press('#x', 'Enter');
  await page.fill('#y', '3.4'); await page.press('#y', 'Enter');
  assert.match(await text('issues'), /쇠블록: 받쳐 주는 것이 없어/);
  await run('fail');
  assert.ok(parseInt(await text('open')) >= 70);
  assert.match(await text('reason'), /공에서 시작한 연쇄가 아닙니다/);

  // 겹친 부품은 실행을 막고, 회전·길이 조절은 Sculta 형상과 설계에 반영된다.
  await page.selectOption('#example', '4');
  await page.click('#palette [data-kind=domino]');
  await page.fill('#y', '0.1'); await page.press('#y', 'Enter');
  assert.match(await text('issues'), /겹쳐/);
  assert.ok(await page.isDisabled('#run'));
  await page.click('#remove');
  await page.click('#palette [data-kind=ramp]');
  await page.fill('#size', '3.4');
  await page.fill('#turn', '-15');
  const x = Number(await page.inputValue('#x'));
  await page.focus('#view');
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('KeyQ');
  assert.equal(Number(await page.inputValue('#x')), x + .5);
  assert.equal(await text('turn-value'), '-14°');

  // 캔버스에서 부품을 잡아 끌어 옮긴다.
  const box = await page.locator('#view').boundingBox();
  const grab = async () => {
    for (let fy = .1; fy < .8; fy += .03) for (let fx = .04; fx < .9; fx += .02) {
      const at = [box.x + box.width * fx, box.y + box.height * fy];
      await page.mouse.move(...at); await page.mouse.down();
      if (await page.inputValue('#part') === '3') return at;
      await page.mouse.up();
    }
    assert.fail('작업대에서 경사로를 잡지 못했다');
  };
  await page.selectOption('#part', '0');
  await page.click('#home');
  const place = async () => [Number(await page.inputValue('#x')), Number(await page.inputValue('#y'))];
  const [gx, gy] = await grab(), from = await place();
  await page.mouse.move(gx + 40, gy + 30, { steps: 4 }); await page.mouse.up();
  const to = await place();
  assert.ok(to[0] > from[0] + .3 && to[1] < from[1] - .2, `끌어 옮긴 거리 ${from} → ${to}`);

  // 저장한 JSON과 공유 링크가 같은 설계를 복원한다.
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save')]);
  const saved = JSON.parse(await readFile(await download.path(), 'utf8'));
  assert.equal(saved.parts.length, 2);
  assert.deepEqual([saved.parts[1].k, saved.parts[1].s, saved.parts[1].r], ['ramp', 3.4, -14]);
  await page.click('#share');
  await page.waitForFunction(() => location.hash.startsWith('#d='));
  const link = page.url();
  await page.selectOption('#example', '0');
  const upload = json => page.setInputFiles('#file', { name: 'design.json', mimeType: 'application/json', buffer: Buffer.from(json) });
  await upload(JSON.stringify(saved));
  await page.waitForFunction(() => document.querySelector('#count').textContent === '2/40');
  await upload('{"v":1,"ball":{},"cabinet":{},"parts":[{"k":"rocket"}]}');
  await page.waitForFunction(() => /알 수 없는 부품/.test(document.querySelector('#note').textContent));
  await upload('{broken');
  await page.waitForFunction(() => /JSON 형식/.test(document.querySelector('#note').textContent));
  assert.equal(await text('count'), '2/40', '잘못된 파일은 지금 설계를 바꾸지 않는다');
  await page.goto('about:blank');
  await page.goto(link);
  await checkPage();
  assert.equal(await text('count'), '2/40');
  assert.match(await text('note'), /공유받은 설계/);

  // 개발 노트를 오가도 새로고침할 때 복원할 공유 주소가 사라지지 않는다.
  await page.getByRole('link', { name: '개발 노트' }).click();
  assert.equal(page.url(), link);
  assert.ok(await page.getByRole('heading', { name: '개발 노트' }).evaluate(h => {
    const box = h.getBoundingClientRect();
    return box.top >= 0 && box.bottom <= innerHeight;
  }));
  await page.getByRole('link', { name: '작업대로 돌아가기' }).click();
  assert.equal(page.url(), link);
  assert.ok(await page.locator('#view').evaluate(view => document.activeElement === view));
  console.log(`✓ 기본 예제 ${time}, ${score}점 · 실패·재현·편집·저장·공유 확인`);
});
