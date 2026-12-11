const assert = require('node:assert/strict');

module.exports = async ({ json, a, makeSection }) => {
  const first = await makeSection('TEACH A');
  const second = await makeSection('TEACH B');
  const missing = await makeSection('MISSING SCHEDULE');
  const password = 'TeachingTest@123';
  const subject = 'Teaching test subject';
  const accounts = {};
  async function create(name, role, assigned) {
    const email = name.toLowerCase().replaceAll(' ', '.') + '@college.edu';
    await json(a.token, '/users', 'POST', { name, email, role, password, subject,
      ...role === 'faculty' ? { sections: assigned } : { section: assigned[0] } });
    const account = await json(null, '/login', 'POST', { email, password, role });
    accounts[name] = account;
    return account;
  }
  const teacher = await create('Teaching Owner', 'faculty', [first._id]);
  const other = await create('Teaching Second', 'faculty', [second._id]);
  const cover = await create('Teaching Substitute', 'faculty', [first._id, second._id]);
  const unknown = await create('Teaching Unknown', 'faculty', [first._id, missing._id]);
  const pupil = await create('Teaching Student', 'student', [first._id]);
  const outsider = await create('Teaching Outsider', 'student', [missing._id]);
  const invalid = await create('Teaching Ineligible', 'faculty', [missing._id]);
  const day = 1;
  const buildPeriod = (faculty, start, end) => ({ day, start, end, subject, room: 'Teaching room', faculty: faculty.user._id });
  const original = buildPeriod(teacher, '09:00', '10:00');
  const free = buildPeriod(cover, '10:00', '11:00');
  const write = (section, entries, status) => json(a.token, '/timetables/' + section._id, 'PUT', { entries }, status);
  await write(first, [buildPeriod(invalid, '09:00', '10:00')], 400);
  const { entries: [period, ownPeriod] } = await write(first, [original, free]);
  const { entries: [secondPeriod] } = await write(second, [buildPeriod(other, '09:30', '10:00')]);
  const teaching = (account, path, method, body, status) => json(account?.token, '/teaching' + path, method, body, status);
  const params = values => '?' + new URLSearchParams(values);
  const upcomingMonday = new Date(Date.now() + 14 * 86400000);
  upcomingMonday.setUTCDate(upcomingMonday.getUTCDate() + (8 - upcomingMonday.getUTCDay()) % 7);
  const dates = [0, 7, 14, 21].map(days => new Date(+upcomingMonday + days * 86400000).toISOString().slice(0, 10));
  const slot = { section: first._id, period: period._id, date: dates[0] };
  const availability = account => teaching(account, '/availability' + params(slot));
  for (const account of [pupil, a, null]) await teaching(account, '/periods', 'GET', undefined, account ? 403 : 401);
  await teaching(other, '/availability' + params(slot), 'GET', undefined, 403);
  await teaching(teacher, '/availability' + params({ ...slot, date: '2099-02-30' }), 'GET', undefined, 400);
  const available = await availability(teacher);
  assert.equal(available.unknown, 1);
  assert.deepEqual(available.available.map(person => person._id), [cover.user._id]);
  await write(first, [period, { ...ownPeriod, start: '09:30' }]);
  assert.deepEqual((await availability(teacher)).available, []);
  await write(first, [period, ownPeriod]);

  const submit = (account, input, status) => teaching(account, '/substitutions', 'POST', { ...input, substitute: cover.user._id }, status);
  const decide = (account, change, status, expected) =>
    teaching(account, '/substitutions/' + change._id, 'PATCH', { status }, expected);
  const request = await submit(teacher, slot);
  await submit(teacher, slot, 409);
  const rival = await submit(other, { section: second._id, period: secondPeriod._id, date: dates[0] });
  await decide(teacher, request, 'accepted', 403);
  await decide(unknown, request, 'accepted', 403);
  const decisions = await Promise.allSettled([decide(cover, request, 'accepted'), decide(cover, rival, 'accepted')]);
  assert.equal(decisions.filter(item => item.status === 'fulfilled').length, 1);
  assert.match(decisions.find(item => item.status === 'rejected').reason.message, /scheduling conflict/);
  const histories = await teaching(cover, '/substitutions');
  const accepted = histories.find(row => row.status === 'accepted');
  assert(accepted._id === request._id || accepted._id === rival._id);
  assert.equal(histories.some(row => row.events), false);
  assert.deepEqual(await teaching(invalid, '/substitutions'), []);

  // Ensure the student's section wins a confirmed slot on the next date.
  const confirmed = await submit(teacher, { ...slot, date: dates[1] });
  await decide(cover, confirmed, 'accepted');
  await decide(cover, confirmed, 'accepted');
  await write(first, [period, { ...ownPeriod, start: '09:45' }], 409);
  await json(a.token, '/users/' + cover.user._id, 'PATCH', { active: false }, 409);
  const pupilAlerts = () => json(pupil.token, '/data').then(data =>
    data.notifications.filter(event => event.body.includes(dates[1])));
  assert.equal((await pupilAlerts()).length, 1);
  assert.equal((await pupilAlerts())[0].title, 'Substitute confirmed');
  assert((await json(teacher.token, '/data')).notifications.some(event =>
    event.title === 'Substitute confirmed' && event.body.includes(dates[1])));
  assert(!(await json(outsider.token, '/data')).notifications.some(event => event.title === 'Substitute confirmed'));
  await json(pupil.token, '/notifications/read', 'POST');
  assert.equal((await pupilAlerts())[0].read, true);
  await decide(teacher, confirmed, 'cancelled');
  assert((await pupilAlerts()).some(event => event.title === 'Substitution cancelled' && !event.read));
  const declined = await submit(teacher, { ...slot, date: dates[2] });
  await decide(cover, declined, 'declined');
  const cancelled = await submit(teacher, { ...slot, date: dates[2] });
  await decide(teacher, cancelled, 'cancelled');

  const scope = { section: first._id, subject };
  const read = (account, values = scope, status) => teaching(account, '/coverage' + params(values), 'GET', undefined, status);
  const edit = (account, values, status) => teaching(account, '/coverage', 'PATCH', { ...scope, ...values }, status);
  await read(other, scope, 403);
  await read(pupil, { section: second._id, subject }, 403);
  await read(teacher, { ...scope, subject: 'Unknown' }, 403);
  await edit(pupil, { action: 'addModule', revision: null, title: 'Forbidden' }, 403);
  const empty = await read(teacher);
  assert.equal(empty.total, 0);
  const { modules: [module], revision } = await edit(teacher, { action: 'addModule', title: 'Foundations', revision: empty.revision });
  await edit(teacher, { action: 'addModule', title: 'Stale edit', revision: empty.revision }, 409);
  const topicInput = { action: 'addTopic', moduleId: module._id, title: 'Syntax', notes: 'Private lesson note', revision };
  await edit(teacher, { ...topicInput, completedOn: '2020-02-30' }, 400);
  const board = await edit(teacher, { ...topicInput, completedOn: '2020-02-29' });
  assert.deepEqual([board.taught, board.total], [1, 1]);
  assert.equal((await read(cover)).modules[0].topics[0].notes, topicInput.notes);
  assert.equal((await read(pupil)).modules[0].topics[0].notes, undefined);
  assert.equal((await read(other, { section: second._id, subject })).total, 0);

  return {
    slotDate: dates[3], period, subject, accounts, password,
    verify: async () => {
      assert.equal((await read(pupil)).taught, 1);
      assert((await teaching(cover, '/substitutions')).some(row => row._id === accepted._id && row.status === 'accepted'));
      assert((await pupilAlerts()).some(event => event.title === 'Substitute confirmed' && event.read));
    }
  };
};
