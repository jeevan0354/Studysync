const assert = require('node:assert/strict');

module.exports = async ({ json, request, a, f, s, t, outsider, subject, bytes }) => {
  const study = (account, path, method, body, status) => json(account?.token, '/study' + path, method, body, status);
  for (const account of [a, f, null]) {
    await study(account, '/doubts', 'GET', undefined, account ? 403 : 401);
    await study(account, '/papers', 'GET', undefined, account ? 403 : 401);
  }
  const doubt = await study(s, '/doubts', 'POST', { subject, title: 'Runtime doubt', text: 'How does this work?' });
  const answered = await study(t, '/doubts/' + doubt._id + '/answers', 'POST', { text: 'Example answer' });
  const answer = answered.answers[0]._id;
  const doubtPath = '/doubts/' + doubt._id;
  const vote = doubtPath + '/answers/' + answer + '/vote';
  await Promise.all([study(s, vote, 'PUT', { voted: true }), study(s, vote, 'PUT', { voted: true })]);
  assert.equal((await study(s, '/doubts?subject=' + subject))[0].answers[0].votes.length, 1);
  await study(t, doubtPath + '/resolve', 'PUT', { answer }, 404);
  await study(s, doubtPath + '/resolve', 'PUT', { answer });
  await study(t, doubtPath + '/answers', 'POST', { text: 'Late answer' }, 404);

  const group = await study(s, '/groups', 'POST', { subject, title: 'Private group', description: 'Review', visibility: 'private' });
  const groupPath = '/groups/' + group._id;
  assert(!(await study(t, '/groups')).some(entry => entry._id === group._id));
  await study(t, groupPath + '/join', 'PUT', undefined, 404);
  await study(t, groupPath + '/members/' + t.user._id, 'PUT', undefined, 404);
  await study(s, groupPath + '/members/' + t.user._id, 'PUT');
  assert((await study(t, '/groups')).some(entry => entry._id === group._id));
  const publicGroup = await study(t, '/groups', 'POST', { subject, title: 'Public group', description: 'Practice', visibility: 'public' });
  const publicPath = '/groups/' + publicGroup._id;
  await study(s, publicPath + '/join', 'PUT');
  await study(s, publicPath + '/membership', 'DELETE');
  assert(!(await study(s, '/groups')).find(entry => entry._id === publicGroup._id).members.some(member => member._id === s.user._id));

  const project = await study(s, '/projects', 'POST', { title: 'Runtime board', description: 'Test a board', due: '2030-06-01' });
  const projectPath = '/projects/' + project._id;
  assert.deepEqual(await study(t, '/projects'), []);
  await study(s, projectPath + '/tasks', 'POST', { title: 'Wrong assignee', assignee: t.user._id }, 404);
  await study(s, projectPath + '/members/' + t.user._id, 'PUT');
  const board = await study(s, projectPath + '/tasks', 'POST', { title: 'Runtime card', assignee: t.user._id, due: '2030-05-01' });
  const taskPath = projectPath + '/tasks/' + board.tasks[0]._id;
  await study(outsider, taskPath, 'PATCH', { status: 'Done' }, 404);
  await study(t, taskPath, 'PATCH', { status: 'Done', assignee: t.user._id });
  const upload = new FormData();
  upload.append('file', new Blob([bytes]), 'project.pdf');
  await study(t, projectPath + '/files', 'POST', upload);
  const file = (await study(s, '/projects'))[0].files[0];
  const projectFile = '/study' + projectPath + '/files/' + file.id;
  await request(outsider.token, projectFile, 'GET', undefined, 404);

  await study(t, '/peers/skills', 'PUT', { skills: ['React', 'react'] });
  const discovery = await study(s, '/peers');
  assert.deepEqual(discovery.profiles.find(entry => entry.user._id === t.user._id).skills, ['react']);
  const learning = await study(s, '/peers/requests', 'POST', { recipient: t.user._id, skill: 'React', message: 'Can we review hooks?' });
  await study(s, '/peers/requests', 'POST', { recipient: t.user._id, skill: 'react', message: 'Duplicate' }, 409);
  await study(s, '/peers/requests/' + learning._id, 'PATCH', { status: 'accepted' }, 404);
  await study(t, '/peers/requests/' + learning._id, 'PATCH', { status: 'accepted' });
  assert.deepEqual((await study(outsider, '/peers')).requests, []);

  const paper = await json(a.token, '/library', 'POST', { subject, title: 'Runtime question paper', type: 'Question paper', url: 'https://example.org/paper.pdf' });
  const papers = await study(s, '/papers');
  assert(papers.some(entry => entry._id === paper._id && entry.subject._id === subject));
  assert(papers.every(entry => ['Question paper', 'Solved paper'].includes(entry.type)));

  const personal = await study(s, '/tasks', 'POST', { title: 'Private test task', due: '2030-03-01' });
  assert.deepEqual(await study(t, '/tasks'), []);
  await study(t, '/tasks/' + personal._id, 'DELETE', undefined, 404);
  await study(s, '/tasks/' + personal._id, 'PATCH', { title: 'Updated test task', status: 'Done' });
  await study(s, '/tasks', 'POST', { title: 'Invalid date', due: '2030-02-30' }, 400);

  return async () => {
    assert.equal((await study(t, '/doubts?subject=' + subject))[0].resolvedAnswer, answer);
    assert((await study(t, '/groups')).some(entry => entry._id === group._id));
    assert.equal((await study(t, '/projects'))[0].tasks[0].status, 'Done');
    assert.deepEqual(Buffer.from(await (await request(s.token, projectFile)).arrayBuffer()), bytes);
    assert.equal((await study(s, '/peers')).requests[0].status, 'accepted');
    assert((await study(s, '/papers')).some(entry => entry._id === paper._id));
    assert.equal((await study(s, '/tasks')).find(task => task._id === personal._id)?.title, 'Updated test task');
  };
};
