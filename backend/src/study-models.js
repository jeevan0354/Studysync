module.exports = ({ Schema, make, ref, str, file }) => {
  const user = (required = false) => ref('User', required);
  const statuses = ['To do', 'In progress', 'Done'];
  const task = {
    title: str(),
    due: Date,
    status: { type: String, enum: statuses, default: statuses[0] }
  };
  const members = { owner: user(true), members: [user()] };
  return {
    Doubt: make('Doubt', {
      subject: ref('Subject', true), author: user(true), title: str(), text: str(4000), resolvedAnswer: Schema.Types.ObjectId,
      answers: [{ author: user(true), text: str(4000), votes: [user()] }]
    }, [[{ subject: 1, createdAt: -1 }, {}]]),
    StudyGroup: make('StudyGroup', {
      ...members, title: str(), subject: ref('Subject', true), description: str(1000),
      visibility: { type: String, enum: ['public', 'private'], required: true }
    }, [[{ members: 1 }, {}]]),
    StudyProject: make('StudyProject', {
      ...members, title: str(), description: str(1000), due: Date,
      tasks: [{ ...task, assignee: user() }], files: [file]
    }, [[{ members: 1 }, {}]]),
    PeerProfile: make('PeerProfile', { user: { ...user(true), unique: true }, skills: [String] }),
    LearningRequest: make('LearningRequest', {
      sender: user(true), recipient: user(true), skill: str(60), skillKey: str(60), message: str(1000),
      status: { type: String, enum: ['pending', 'accepted', 'declined'], default: 'pending' }
    }, [
      [{ sender: 1, recipient: 1, skillKey: 1 }, { unique: true, partialFilterExpression: { status: 'pending' } }],
      [{ recipient: 1, createdAt: -1 }, {}]
    ]),
    PersonalTask: make('PersonalTask', { ...task, owner: user(true) }, [[{ owner: 1, due: 1 }, {}]])
  };
};
