module.exports = ({ Schema, make, ref, str }) => {
  const topic = new Schema({
    title: str(),
    completedOn: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ },
    notes: { type: String, maxlength: 2000, default: '' }
  });
  const module = new Schema({ title: str(), topics: [topic] });
  const Coverage = make('Coverage', {
    section: ref('Section', true),
    subjectKey: str(),
    modules: [module]
  }, [[{ section: 1, subjectKey: 1 }, { unique: true }]]);
  Coverage.schema.set('optimisticConcurrency', true);

  const event = new Schema({
    title: str(),
    body: str(600),
    recipients: [ref('User')],
    readBy: [ref('User')],
    createdAt: { type: Date, default: Date.now }
  });
  const Substitution = make('Substitution', {
    section: ref('Section', true),
    period: { type: Schema.Types.ObjectId, required: true },
    date: { ...str(10), match: /^\d{4}-\d{2}-\d{2}$/ },
    start: str(5),
    end: str(5),
    subject: str(),
    room: str(80),
    requester: ref('User', true),
    substitute: ref('User', true),
    status: { type: String, enum: ['pending', 'accepted', 'declined', 'cancelled'], default: 'pending' },
    events: { type: [event], select: false }
  }, [
    [{ date: 1, status: 1 }, {}],
    [{ requester: 1, createdAt: -1 }, {}],
    [{ substitute: 1, createdAt: -1 }, {}],
    [{ 'events.recipients': 1 }, {}],
    [{ section: 1, period: 1, date: 1 }, { unique: true, partialFilterExpression: { status: { $in: ['pending', 'accepted'] } } }]
  ]);
  return { Coverage, Substitution };
};
