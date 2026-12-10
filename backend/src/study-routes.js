const { Router } = require('express');
const { id } = require('./policy');
const {
  mongoose, User, Subject, Library, Doubt, StudyGroup, StudyProject,
  PeerProfile, LearningRequest, PersonalTask
} = require('./models');

module.exports = ({ wrap, fail, check, upload, store, removeFile, download }) => {
  const router = Router();
  router.use(wrap((req, res, next) => {
    check(req.user.role === 'student');
    res.set('Cache-Control', 'private, no-store');
    next();
  }));

  const route = (method, path, handler) => router[method](path, wrap(async (req, res) => {
    const result = await handler(req, req.user._id);
    res.json(result);
  }));
  const key = value => {
    if (!mongoose.isObjectIdOrHexString(value)) fail(400, 'Invalid identifier');
    return value;
  };
  const text = (value, max) => {
    if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
      fail(400, 'Enter text between 1 and ' + max + ' characters');
    }
    return value.trim();
  };
  const choice = (value, values) => {
    if (!values.includes(value)) fail(400, 'Invalid option');
    return value;
  };
  const due = value => {
    if (!value && value !== 0) return null;
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) fail(400, 'Invalid due date');
    const parsed = new Date(value);
    if (!Number.isFinite(+parsed) || parsed.toISOString().slice(0, 10) !== value) fail(400, 'Invalid due date');
    return parsed;
  };
  const found = async query => {
    const result = await query;
    if (!result) fail(404, 'Not found');
    return result;
  };
  const update = (Model, filter, changes) => found(Model.findOneAndUpdate(filter, changes, {
    new: true, runValidators: true
  }));
  const subject = async value => (await found(Subject.findById(key(value)).select('_id')))._id;
  const student = async value => (await found(User.findOne({ _id: key(value), role: 'student', active: true }).select('_id')))._id;
  const sorted = query => query.sort({ createdAt: -1, _id: -1 });
  const membership = (req, user) => ({ _id: key(req.params.id), members: user });
  const owner = (req, user) => ({ _id: key(req.params.id), owner: user });
  const withPeople = query => query.populate('owner members', 'name');
  const statuses = ['To do', 'In progress', 'Done'];
  const taskFields = body => ({ title: text(body.title, 200), due: due(body.due) });

  route('get', '/doubts', async req => {
    const filter = req.query.subject ? { subject: key(req.query.subject) } : {};
    return sorted(Doubt.find(filter)).populate('subject', 'name code').populate('author answers.author', 'name');
  });
  route('post', '/doubts', async (req, user) => Doubt.create({
    subject: await subject(req.body.subject), author: user,
    title: text(req.body.title, 200), text: text(req.body.text, 4000)
  }));
  route('post', '/doubts/:id/answers', (req, user) => update(Doubt, {
    _id: key(req.params.id), resolvedAnswer: null
  }, { $push: { answers: { author: user, text: text(req.body.text, 4000) } } }));
  route('put', '/doubts/:id/answers/:answer/vote', (req, user) => {
    const voted = choice(req.body.voted, [true, false]);
    return update(Doubt, { _id: key(req.params.id), 'answers._id': key(req.params.answer) }, {
      [voted ? '$addToSet' : '$pull']: { 'answers.$.votes': user }
    });
  });
  route('put', '/doubts/:id/resolve', (req, user) => update(Doubt, {
    _id: key(req.params.id), author: user, 'answers._id': key(req.body.answer)
  }, { $set: { resolvedAnswer: req.body.answer } }));

  route('get', '/groups', async (req, user) => sorted(withPeople(StudyGroup.find({
    $or: [{ visibility: 'public' }, { members: user }]
  }))).populate('subject', 'name code'));
  route('post', '/groups', async (req, user) => StudyGroup.create({
    title: text(req.body.title, 200), description: text(req.body.description, 1000),
    subject: await subject(req.body.subject), visibility: choice(req.body.visibility, ['public', 'private']),
    owner: user, members: [user]
  }));
  route('put', '/groups/:id/join', (req, user) => update(StudyGroup, {
    _id: key(req.params.id), visibility: 'public'
  }, { $addToSet: { members: user } }));
  route('delete', '/groups/:id/membership', (req, user) => update(StudyGroup, {
    ...membership(req, user), owner: { $ne: user }
  }, { $pull: { members: user } }));
  route('put', '/groups/:id/members/:student', async (req, user) => {
    const filter = owner(req, user);
    await found(StudyGroup.exists(filter));
    return update(StudyGroup, filter, { $addToSet: { members: await student(req.params.student) } });
  });

  route('get', '/projects', (req, user) => sorted(withPeople(StudyProject.find({ members: user }))));
  route('post', '/projects', (req, user) => StudyProject.create({
    title: text(req.body.title, 200), description: text(req.body.description, 1000),
    due: due(req.body.due), owner: user, members: [user]
  }));
  route('put', '/projects/:id/members/:student', async (req, user) => {
    const filter = owner(req, user);
    await found(StudyProject.exists(filter));
    return update(StudyProject, filter, { $addToSet: { members: await student(req.params.student) } });
  });
  route('post', '/projects/:id/tasks', async (req, user) => {
    const filter = membership(req, user);
    const task = taskFields(req.body);
    if (req.body.assignee) {
      task.assignee = await student(req.body.assignee);
      filter.$and = [{ members: task.assignee }];
    }
    return update(StudyProject, filter, { $push: { tasks: task } });
  });
  route('patch', '/projects/:id/tasks/:task', async (req, user) => {
    const filter = { ...membership(req, user), 'tasks._id': key(req.params.task) };
    const changes = {};
    if (req.body.status !== undefined) changes['tasks.$.status'] = choice(req.body.status, statuses);
    if (req.body.title !== undefined) changes['tasks.$.title'] = text(req.body.title, 200);
    if (req.body.due !== undefined) changes['tasks.$.due'] = due(req.body.due);
    if (req.body.assignee !== undefined) {
      const assignee = req.body.assignee ? await student(req.body.assignee) : null;
      if (assignee) filter.$and = [{ members: assignee }];
      changes['tasks.$.assignee'] = assignee;
    }
    if (!Object.keys(changes).length) fail(400, 'Specify a task change');
    return update(StudyProject, filter, { $set: changes });
  });
  route('delete', '/projects/:id/tasks/:task', (req, user) => update(StudyProject, {
    ...owner(req, user), 'tasks._id': key(req.params.task)
  }, { $pull: { tasks: { _id: req.params.task } } }));
  router.post('/projects/:id/files', wrap(async (req, res, next) => {
    await found(StudyProject.exists(membership(req, req.user._id)));
    next();
  }), upload, wrap(async (req, res) => {
    if (!req.file) fail(400, 'Select a file');
    const file = await store(req.file);
    try {
      await update(StudyProject, membership(req, req.user._id), { $push: { files: file } });
    } catch (error) {
      await removeFile(file);
      throw error;
    }
    res.json({ ok: true });
  }));
  router.get('/projects/:id/files/:file', wrap(async (req, res) => {
    const file = key(req.params.file);
    const project = await found(StudyProject.findOne({
      ...membership(req, req.user._id), 'files.id': file
    }).select({ 'files.$': 1 }));
    download(res, project.files[0]);
  }));

  route('get', '/students', () => User.find({ role: 'student', active: true }).select('name').sort({ name: 1, _id: 1 }));
  route('get', '/peers', async (req, user) => {
    const [profiles, requests, own] = await Promise.all([
      PeerProfile.find({ user: { $ne: user }, 'skills.0': { $exists: true } })
        .populate({ path: 'user', select: 'name', match: { role: 'student', active: true } }),
      sorted(LearningRequest.find({ $or: [{ sender: user }, { recipient: user }] })).populate('sender recipient', 'name'),
      PeerProfile.findOne({ user }).select('skills')
    ]);
    return { profiles: profiles.filter(profile => profile.user), requests, skills: own?.skills || [] };
  });
  route('put', '/peers/skills', (req, user) => {
    if (!Array.isArray(req.body.skills) || req.body.skills.length > 15) fail(400, 'Enter up to 15 skills');
    const skills = [...new Map(req.body.skills.map(value => {
      const skill = text(value, 60);
      return [skill.toLowerCase(), skill];
    })).values()];
    return PeerProfile.findOneAndUpdate({ user }, { $set: { skills } }, {
      new: true, upsert: true, runValidators: true
    });
  });
  route('post', '/peers/requests', async (req, user) => {
    const recipient = await student(req.body.recipient);
    check(id(recipient) !== id(user), 'Choose another student');
    const profile = await found(PeerProfile.findOne({ user: recipient }));
    const skillKey = text(req.body.skill, 60).toLowerCase();
    const skill = profile.skills.find(value => value.toLowerCase() === skillKey);
    if (!skill) fail(400, 'Choose a skill this student offers');
    return LearningRequest.create({
      sender: user, recipient, skill, skillKey, message: text(req.body.message, 1000)
    });
  });
  route('patch', '/peers/requests/:id', (req, user) => update(LearningRequest, {
    _id: key(req.params.id), recipient: user, status: 'pending'
  }, { $set: { status: choice(req.body.status, ['accepted', 'declined']) } }));

  route('get', '/papers', () => Library.find({ type: { $in: ['Question paper', 'Solved paper'] } })
    .populate('subject', 'name code semester').sort({ title: 1, _id: 1 }));

  route('get', '/tasks', (req, user) => PersonalTask.find({ owner: user }).sort({ due: 1, createdAt: -1 }));
  route('post', '/tasks', (req, user) => PersonalTask.create({ ...taskFields(req.body), owner: user }));
  route('patch', '/tasks/:id', (req, user) => {
    const fields = {};
    if (req.body.status !== undefined) fields.status = choice(req.body.status, statuses);
    if (req.body.title !== undefined) fields.title = text(req.body.title, 200);
    if (req.body.due !== undefined) fields.due = due(req.body.due);
    if (!Object.keys(fields).length) fail(400, 'Specify a task change');
    return update(PersonalTask, owner(req, user), { $set: fields });
  });
  route('delete', '/tasks/:id', async (req, user) => {
    await found(PersonalTask.findOneAndDelete(owner(req, user)));
    return { ok: true };
  });
  return router;
};
