const { Timetable, User, Substitution } = require('./models');
const { id, sections } = require('./policy');

const subjectKey = value => value.trim().toLowerCase();
const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
const overlaps = (a, b) => a.start < b.end && b.start < a.end;
function dayOf(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value ? date.getUTCDay() : null;
}
const localDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format();
const upcoming = period => Date.parse(period.date + 'T' + period.start + ':00+05:30') > Date.now();

function assignments(tables, faculty) {
  const own = new Set(sections(faculty));
  return tables.filter(table => own.has(id(table.section))).flatMap(table => table.entries
    .filter(entry => id(entry.faculty) === id(faculty))
    .map(entry => ({ ...entry, section: id(table.section) })));
}

function availability(tables, faculty, period) {
  const day = dayOf(period.date);
  const bySection = new Map(tables.map(table => [id(table.section), table.entries]));
  for (const section of sections(faculty)) {
    const entries = bySection.get(section);
    if (!entries?.length) return 'unknown';
    for (const entry of entries) {
      if (entry.day !== day) continue;
      if (!clock.test(entry.start) || !clock.test(entry.end) || entry.start >= entry.end) return 'unknown';
      if (!overlaps(entry, period)) continue;
      if (id(entry.faculty) === id(faculty)) return 'busy';
      if (!entry.faculty) return 'unknown';
    }
  }
  // A recorded assignment still occupies the slot if made outside the current roster.
  return tables.some(table => table.entries.some(entry =>
    entry.day === day && id(entry.faculty) === id(faculty) && overlaps(entry, period))) ? 'busy' : 'free';
}

const qualified = (tables, faculty, period) => sections(faculty).includes(id(period.section)) &&
  (subjectKey(faculty.subject || '') === subjectKey(period.subject) ||
    assignments(tables, faculty).some(entry => subjectKey(entry.subject) === subjectKey(period.subject)));

async function candidates(tables, period, requester) {
  const faculty = await User.find({ role: 'faculty', active: true, sections: period.section, _id: { $ne: requester } })
    .select('name sections subject').lean();
  const accepted = await Substitution.find({ date: period.date, status: 'accepted' }).lean();
  let unknown = 0;
  const available = [];
  for (const person of faculty.filter(person => qualified(tables, person, period))) {
    if (accepted.some(other => overlaps(other, period) &&
      (id(other.substitute) === id(person) || id(other.section) === id(period.section)))) continue;
    const state = availability(tables, person, period);
    if (state === 'unknown') unknown++;
    if (state === 'free') available.push({ _id: person._id, name: person.name });
  }
  return { available, unknown };
}

async function protectTimetable(section, entries, fail) {
  const accepted = (await Substitution.find({ date: { $gte: localDay() }, status: 'accepted' }).lean()).filter(upcoming);
  if (!accepted.length) return;
  const tables = await Timetable.find({ section: { $ne: section } }).lean();
  tables.push({ section, entries });
  const substitutes = await User.find({ _id: { $in: accepted.map(item => item.substitute) } }).lean();
  for (const item of accepted) {
    const original = tables.find(table => id(table.section) === id(item.section))?.entries.find(entry =>
      id(entry) === id(item.period) && id(entry.faculty) === id(item.requester) &&
      entry.day === dayOf(item.date) && ['start', 'end', 'subject', 'room'].every(key => entry[key] === item[key]));
    const substitute = substitutes.find(person => id(person) === id(item.substitute));
    if (!original || !substitute || !qualified(tables, substitute, item) || availability(tables, substitute, item) !== 'free') {
      fail(409, 'This timetable change would invalidate an upcoming confirmed substitution. Cancel it first.');
    }
  }
}

module.exports = { subjectKey, dayOf, localDay, upcoming, assignments, candidates, overlaps, protectTimetable, clock };
