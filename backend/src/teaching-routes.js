const { Router } = require('express');
const { mongoose, User, Section, Timetable, Coverage, Substitution } = require('./models');
const { id, sections } = require('./policy');
const { withSectionWrite } = require('./section-writes');
const { subjectKey, dayOf, localDay, upcoming, assignments, candidates } = require('./teaching-schedule');

const scheduleWrite = (section, write) => withSectionWrite(section ? [section] : [], write, { schedule: true });
const historyFields = 'section period date start end subject room requester substitute status createdAt updatedAt';
const objectId = value => typeof value === 'string' && mongoose.isObjectIdOrHexString(value);

module.exports = ({ wrap, fail, check, emitUser }) => {
  const router = Router();
  const route = (method, path, handler) => router[method](path, wrap(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await handler(req, req.user));
  }));
  const facultyOnly = user => check(user.role === 'faculty');
  const classroom = (user, section) => {
    if (!objectId(section)) fail(400, 'Invalid section');
    check(sections(user).includes(section));
  };
  const currentFaculty = async user => {
    const fresh = await User.findOne({ _id: user._id, active: true, role: 'faculty' }).lean();
    check(fresh, 'Faculty access has changed');
    return fresh;
  };
  const timetable = () => Timetable.find().lean();

  function selectedPeriod(tables, person, input) {
    classroom(person, input.section);
    if (!objectId(input.period) || !dayOf(input.date)) fail(400, 'Select a valid Monday–Saturday date and period');
    const period = assignments(tables, person).find(entry =>
      entry.section === input.section && id(entry) === input.period && entry.day === dayOf(input.date));
    check(period, 'Choose a period assigned to you on this day');
    const selected = { ...period, period: period._id, date: input.date };
    if (!upcoming(selected)) fail(400, 'Choose a period that has not started');
    return selected;
  }

  route('get', '/periods', async (req, user) => {
    facultyOnly(user);
    return assignments(await Timetable.find({ section: { $in: sections(user) } }).lean(), user);
  });
  route('get', '/availability', async (req, user) => {
    facultyOnly(user);
    const tables = await timetable();
    const period = selectedPeriod(tables, user, req.query);
    const existing = await Substitution.exists({
      section: period.section, period: period.period, date: period.date, status: { $in: ['pending', 'accepted'] }
    });
    if (existing) fail(409, 'This period already has an open or confirmed request');
    return candidates(tables, period, user._id);
  });
  route('get', '/substitutions', async (req, user) => {
    facultyOnly(user);
    return Substitution.find({
      section: { $in: sections(user) }, $or: [{ requester: user._id }, { substitute: user._id }]
    }).select(historyFields).sort({ createdAt: -1 }).limit(100).populate('requester substitute', 'name').lean();
  });
  route('post', '/substitutions', async (req, user) => {
    facultyOnly(user);
    classroom(user, req.body.section);
    if (!objectId(req.body.substitute)) fail(400, 'Select a substitute');
    const request = await scheduleWrite(req.body.section, async () => {
      const person = await currentFaculty(user);
      const tables = await timetable();
      const period = selectedPeriod(tables, person, req.body);
      const { available } = await candidates(tables, period, person._id);
      if (!available.some(candidate => id(candidate) === req.body.substitute)) fail(409, 'Faculty availability has changed');
      const { section, subject, room, start, end, date } = period;
      const record = await Substitution.create({
        section, period: period.period, subject, room, start, end, date,
        requester: person._id, substitute: req.body.substitute
      });
      return { _id: record._id, status: record.status };
    });
    emitUser(req.body.substitute, 'teaching-refresh');
    return request;
  });
  route('patch', '/substitutions/:id', async (req, user) => {
    facultyOnly(user);
    if (!objectId(req.params.id)) fail(400, 'Invalid request');
    const { status } = req.body;
    if (!['accepted', 'declined', 'cancelled'].includes(status)) fail(400, 'Invalid request status');
    const result = await scheduleWrite(null, async () => {
      const person = await currentFaculty(user);
      const record = await Substitution.findById(req.params.id).lean();
      if (!record) fail(404, 'Request not found');
      classroom(person, id(record.section));
      check(id(status === 'cancelled' ? record.requester : record.substitute) === id(person));
      if (record.status === status) return { record, recipients: [] };
      const confirmedCancellation = status === 'cancelled' && record.status === 'accepted';
      if (record.status !== 'pending' && !confirmedCancellation) fail(409, 'This request has already been resolved');
      if ((status === 'accepted' || confirmedCancellation) && !upcoming(record)) fail(409, 'This period has already started');

      if (status === 'accepted') {
        const tables = await timetable();
        const requester = await currentFaculty({ _id: record.requester });
        const original = assignments(tables, requester).find(entry =>
          id(entry) === id(record.period) && entry.section === id(record.section) &&
          entry.day === dayOf(record.date) && ['subject', 'room', 'start', 'end'].every(key => entry[key] === record[key]));
        if (!original) fail(409, 'The original period has changed');
        const { available } = await candidates(tables, record, record.requester);
        if (!available.some(candidate => id(candidate) === id(person))) fail(409, 'The substitute or section now has a scheduling conflict, or availability is unknown');
      }

      const recipients = await User.find({ active: true, $or: [
        { _id: { $in: [record.requester, record.substitute] } },
        ...(status === 'accepted' || confirmedCancellation ? [{ role: 'student', section: record.section }] : [])
      ] }).distinct('_id');
      const substitute = status === 'accepted' ? person.name : '';
      const title = ({ accepted: 'Substitute confirmed', declined: 'Substitution declined', cancelled: 'Substitution cancelled' })[status];
      const section = await Section.findById(record.section).populate('department', 'code').lean();
      const className = section && [section.department?.code, section.year + section.name].filter(Boolean).join(' ');
      const body = [record.subject, className, record.date, record.start + '–' + record.end + ' IST', record.room, substitute].filter(Boolean).join(' · ');
      const update = await Substitution.updateOne({ _id: record._id, status: record.status }, {
        $set: { status },
        $push: { events: { title, body, recipients } }
      }, { runValidators: true });
      if (!update.matchedCount) fail(409, 'This request has already changed');
      return { record, recipients };
    });
    for (const recipient of result.recipients) {
      emitUser(recipient, 'refresh');
      emitUser(recipient, 'teaching-refresh');
    }
    return { _id: result.record._id, status };
  });

  async function coverageAccess(user, section, subject, tables) {
    classroom(user, section);
    check(['student', 'faculty'].includes(user.role));
    if (typeof subject !== 'string' || !subject.trim() || subject.trim().length > 200) fail(400, 'Select a valid subject');
    const key = subjectKey(subject);
    const entries = user.role === 'faculty' ? assignments(tables, user).filter(entry => entry.section === section) :
      tables.find(table => id(table.section) === section)?.entries || [];
    check(entries.some(entry => subjectKey(entry.subject) === key), 'This subject is not assigned to you');
    return key;
  }
  function present(record, student) {
    const modules = (record?.toObject().modules || []).map(module => ({
      ...module,
      topics: module.topics.map(({ notes, ...topic }) => student ? topic : { ...topic, notes })
    }));
    const topics = modules.flatMap(module => module.topics);
    return { modules, revision: record?.__v ?? null, total: topics.length, taught: topics.filter(topic => topic.completedOn).length };
  }
  route('get', '/coverage', async (req, user) => {
    const { section, subject } = req.query;
    classroom(user, section);
    const key = await coverageAccess(user, section, subject, await Timetable.find({ section }).lean());
    return present(await Coverage.findOne({ section, subjectKey: key }), user.role === 'student');
  });
  route('patch', '/coverage', async (req, user) => {
    facultyOnly(user);
    const { section, subject, action, moduleId, topicId, revision } = req.body;
    classroom(user, section);
    return scheduleWrite(section, async () => {
      const person = await currentFaculty(user);
      const key = await coverageAccess(person, section, subject, await Timetable.find({ section }).lean());
      let record = await Coverage.findOne({ section, subjectKey: key });
      if (revision !== (record?.__v ?? null)) fail(409, 'Coverage has changed. Refresh and try again.');
      if (!record) record = new Coverage({ section, subjectKey: key });
      const module = objectId(moduleId) && record.modules.id(moduleId);
      const topic = objectId(topicId) && module && module.topics.id(topicId);
      const title = () => {
        if (typeof req.body.title !== 'string' || !req.body.title.trim() || req.body.title.trim().length > 200) {
          fail(400, 'Enter a title of up to 200 characters');
        }
        return req.body.title.trim();
      };
      const topicFields = () => {
        const { completedOn = null, notes = '' } = req.body;
        if (completedOn !== null && (dayOf(completedOn) === null || completedOn > localDay())) {
          fail(400, 'Enter a valid completion date up to today');
        }
        if (typeof notes !== 'string' || notes.length > 2000) fail(400, 'Notes can contain up to 2,000 characters');
        return { title: title(), completedOn, notes: notes.trim() };
      };
      if (action !== 'addModule' && !module) fail(404, 'Module not found');
      if (['editTopic', 'deleteTopic'].includes(action) && !topic) fail(404, 'Topic not found');
      switch (action) {
        case 'addModule':
          if (record.modules.length >= 50) fail(400, 'A syllabus can contain up to 50 modules');
          record.modules.push({ title: title() });
          break;
        case 'editModule':
          module.title = title();
          break;
        case 'deleteModule':
          module.deleteOne();
          break;
        case 'addTopic':
          if (record.modules.reduce((count, item) => count + item.topics.length, 0) >= 500) {
            fail(400, 'A syllabus can contain up to 500 topics');
          }
          if (module.topics.length >= 100) fail(400, 'A module can contain up to 100 topics');
          module.topics.push(topicFields());
          break;
        case 'editTopic':
          topic.set(topicFields());
          break;
        case 'deleteTopic':
          topic.deleteOne();
          break;
        default:
          fail(400, 'Unknown coverage action');
      }
      return present(await record.save(), false);
    });
  });
  return router;
};

module.exports.teachingNotifications = async user => {
  const assigned = sections(user).map(value => new mongoose.Types.ObjectId(value));
  if (!assigned.length) return [];
  return Substitution.aggregate([
    { $match: { section: { $in: assigned }, 'events.recipients': user._id } },
    { $unwind: '$events' },
    { $match: { 'events.recipients': user._id } },
    { $sort: { 'events.createdAt': -1 } },
    { $limit: 100 },
    { $project: { _id: '$events._id', title: '$events.title', body: '$events.body',
      createdAt: '$events.createdAt', read: { $in: [user._id, '$events.readBy'] } } }
  ]);
};

module.exports.readTeachingNotifications = user => Substitution.updateMany({
  section: { $in: sections(user) }, 'events.recipients': user._id
}, { $addToSet: { 'events.$[event].readBy': user._id } }, { arrayFilters: [{ 'event.recipients': user._id }] });
