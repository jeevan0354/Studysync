const assert = require('node:assert/strict');

module.exports = async ({ browser, base, accounts, password, slotDate, period, subject }) => {
  const contexts = [];
  async function enter(name, navigation, width) {
    const { user } = accounts[name];
    const context = await browser.newContext({ viewport: { width, height: 800 } });
    contexts.push(context);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base + '/' + user.role);
    await page.getByLabel('College email').fill(user.email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.getByRole('button', { name: navigation, exact: true }).click();
    return { page, errors };
  }
  try {
    const owner = await enter('Teaching Owner', 'Teaching tools', 430);
    const cover = await enter('Teaching Substitute', 'Teaching tools', 1150);
    const pupil = await enter('Teaching Student', 'Syllabus coverage', 430);
    const { page } = owner;
    await page.getByLabel('Date (IST)').fill(slotDate);
    await page.getByLabel('Assigned period').selectOption(period._id);
    const substitutes = page.getByLabel('Available substitute');
    await substitutes.selectOption({ label: 'Teaching Substitute' });
    assert.match(await page.getByText(/Availability couldn’t be verified/).innerText(), /1 eligible/);
    await page.getByRole('button', { name: 'Request substitute', exact: true }).click();
    await page.getByText('Substitution requested.').waitFor();
    const incoming = cover.page.locator('.teaching-row').filter({ hasText: slotDate });
    await incoming.getByRole('button', { name: 'Accept', exact: true }).click();
    await incoming.getByText('accepted', { exact: true }).waitFor();
    await pupil.page.getByRole('button', { name: 'Notifications', exact: true }).click();
    await pupil.page.locator('.ni').filter({ hasText: slotDate }).getByText('Substitute confirmed').waitFor();
    await pupil.page.locator('#np').getByRole('button', { name: '×' }).click();

    await page.getByRole('button', { name: 'Add module', exact: true }).click();
    const dialog = page.getByRole('dialog');
    const moduleTitle = dialog.getByLabel('Module title');
    await moduleTitle.waitFor();
    assert.equal(await moduleTitle.evaluate(input => input === document.activeElement), true);
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Add module', exact: true }).click();
    await moduleTitle.fill('Browser module');
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    const module = page.locator('.teaching-module').filter({ hasText: 'Browser module' });
    await module.getByRole('button', { name: 'Add topic', exact: true }).click();
    await dialog.getByLabel('Topic title').fill('Browser topic');
    await dialog.getByLabel('Faculty notes').fill('Faculty eyes only');
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await module.getByRole('button', { name: 'Mark taught', exact: true }).click();
    await page.getByText('2 of 2 topics taught · 100%').waitFor();

    await pupil.page.getByLabel('Subject', { exact: true }).selectOption(subject);
    await pupil.page.getByRole('button', { name: 'Refresh coverage', exact: true }).click();
    await pupil.page.getByText('2 of 2 topics taught · 100%').waitFor();
    assert.equal(await pupil.page.getByText('Faculty eyes only', { exact: true }).count(), 0);
    assert.equal(await pupil.page.getByRole('button', { name: 'Add module', exact: true }).count(), 0);

    await module.getByRole('button', { name: 'Mark pending', exact: true }).click();
    await page.getByText('1 of 2 topics taught · 50%').waitFor();
    await module.getByRole('button', { name: 'Edit topic', exact: true }).click();
    await dialog.getByLabel('Topic title').fill('Edited browser topic');
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await module.getByText('Edited browser topic').waitFor();
    await module.getByRole('button', { name: 'Delete topic', exact: true }).click();
    await dialog.getByRole('button', { name: 'Delete topic', exact: true }).click();
    await page.getByText('1 of 1 topics taught · 100%').waitFor();
    await module.getByRole('button', { name: 'Delete module', exact: true }).click();
    await dialog.getByRole('button', { name: 'Delete module', exact: true }).click();
    await module.waitFor({ state: 'hidden' });
    for (const view of [owner, cover, pupil]) assert.deepEqual(view.errors, []);
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
};
