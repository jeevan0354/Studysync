import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api, download, id } from './api';
import { Card, Empty } from './ui';
import './study.css';

const tabs = {
  doubts: 'Doubt forum',
  groups: 'Study groups',
  projects: 'Project boards',
  peers: 'Peer learning',
  papers: 'Question paper bank',
  tasks: 'Personal tasks'
};
const statuses = ['To do', 'In progress', 'Done'];
const field = (name, label, type = 'text', extra = {}) => ({ name, label, type, ...extra });
const options = items => items.map(item => ({ value: id(item), label: item.name }));
const choices = items => items.map(value => ({ value, label: value }));
const titleField = field('title', 'Title');
const descriptionField = field('description', 'Description', 'textarea');
const dueField = field('due', 'Due date', 'date', { required: false });
const files = '.pdf,.png,.jpg,.jpeg,.webp,.zip,.docx,.xlsx,.pptx';
const dateOnly = value => value ? value.slice(0, 10) : '';
const dueLabel = value => value && <>Due <time dateTime={dateOnly(value)}>{dateOnly(value)}</time></>;
const subjectField = subjects => field('subject', 'Subject', 'text', { options: options(subjects) });
const contains = (query, ...values) => values.join(' ').toLowerCase().includes(query.trim().toLowerCase());

function Button({ children, onClick, primary = false, ...props }) {
  return <button type="button" className={'btn' + (primary ? ' pri' : '')} onClick={onClick} {...props}>{children}</button>;
}

function Filter({ label, value, onChange, items, all }) {
  return <select className="in compact" aria-label={label} value={value} onChange={event => onChange(event.target.value)}>
    <option value="">{all}</option>
    {items.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
  </select>;
}

function Doubts({ rows, subjects, me, open, save, run }) {
  const [filter, setFilter] = useState('');
  const visible = rows.filter(doubt => !filter || id(doubt.subject) === filter);
  return <>
    <div className="tools study-toolbar">
      <Filter label="Filter doubts by subject" value={filter} onChange={setFilter} items={options(subjects)} all="All subjects" />
      <Button primary disabled={!subjects.length} onClick={() => open('Post a doubt', [
        subjectField(subjects), titleField, field('text', 'Question', 'textarea')
      ], values => save('/doubts', 'POST', values), { subject: filter })}>Post a doubt</Button>
    </div>
    {!subjects.length && <Empty>A subject must be added to the Digital Library before you can post.</Empty>}
    {!!subjects.length && !visible.length && <Empty>No doubts for this selection.</Empty>}
    {visible.map(doubt => <Card key={id(doubt)} title={doubt.title} extra={<span className="pill">{doubt.resolvedAnswer ? 'Resolved' : 'Open'}</span>}>
      <p className="mut sm">{doubt.subject?.name || 'Archived subject'} · {doubt.author?.name || 'Former student'}</p>
      <p className="study-text">{doubt.text}</p>
      {[...doubt.answers].sort((a, b) =>
        Number(id(b) === doubt.resolvedAnswer) - Number(id(a) === doubt.resolvedAnswer) || b.votes.length - a.votes.length
      ).map(answer => {
        const voted = answer.votes.includes(id(me));
        const accepted = id(answer) === doubt.resolvedAnswer;
        return <div key={id(answer)} className="study-answer">
          <b>{answer.author?.name || 'Former student'}</b>{accepted && <span className="pill"> Accepted answer</span>}
          <p className="study-text">{answer.text}</p>
          <div className="tools study-toolbar">
            <Button aria-pressed={voted} onClick={() => run('/doubts/' + id(doubt) + '/answers/' + id(answer) + '/vote', 'PUT', { voted: !voted })}>
              {voted ? 'Remove upvote' : 'Upvote'} · {answer.votes.length}
            </Button>
            {id(doubt.author) === id(me) && !accepted && <Button
              onClick={() => run('/doubts/' + id(doubt) + '/resolve', 'PUT', { answer: id(answer) })}
            >{doubt.resolvedAnswer ? 'Accept this answer' : 'Resolve with this answer'}</Button>}
          </div>
        </div>;
      })}
      {!doubt.resolvedAnswer && <Button onClick={() => open('Answer doubt', [field('text', 'Answer', 'textarea')],
        values => save('/doubts/' + id(doubt) + '/answers', 'POST', values))}>Answer</Button>}
    </Card>)}
  </>;
}

function addMember({ entity, path, students, open, save }) {
  const available = students.filter(student => !entity.members.some(member => id(member) === id(student)));
  return <Button disabled={!available.length} onClick={() => open('Add a student', [
    field('student', 'Student', 'text', { options: options(available) })
  ], values => save(path + '/members/' + values.student, 'PUT'))}>Add member</Button>;
}

function Groups({ rows, subjects, students, me, open, save, run }) {
  const [filter, setFilter] = useState('');
  const visible = rows.filter(group => !filter || id(group.subject) === filter);
  return <>
    <div className="tools study-toolbar">
      <Filter label="Filter groups by subject" value={filter} onChange={setFilter} items={options(subjects)} all="All subjects" />
      <Button primary disabled={!subjects.length} onClick={() => open('Create a study group', [
        titleField, descriptionField, subjectField(subjects),
        field('visibility', 'Visibility', 'text', { options: choices(['public', 'private']) })
      ], values => save('/groups', 'POST', values), { subject: filter, visibility: 'public' })}>Create group</Button>
    </div>
    {!subjects.length && <Empty>A subject must be added to the Digital Library before you can create a group.</Empty>}
    {!!subjects.length && !visible.length && <Empty>No study groups for this selection.</Empty>}
    {visible.map(group => {
      const path = '/groups/' + id(group);
      const owns = id(group.owner) === id(me);
      const joined = group.members.some(member => id(member) === id(me));
      return <Card key={id(group)} title={group.title} extra={<span className="pill">{group.visibility === 'private' ? 'Private' : 'Public'}</span>}>
        <p className="mut sm">{group.subject?.name || 'Archived subject'} · {group.members.length} members</p>
        <p className="study-text">{group.description}</p>
        {joined && <p className="mut sm">{group.members.map(member => member.name).join(', ')}</p>}
        {owns ? addMember({ entity: group, path, students, open, save }) : joined
          ? <Button onClick={() => run(path + '/membership', 'DELETE')}>Leave group</Button>
          : <Button onClick={() => run(path + '/join', 'PUT')}>Join group</Button>}
      </Card>;
    })}
  </>;
}

function Status({ task, onChange }) {
  return <select className="in compact" aria-label={'Status for ' + task.title} value={task.status}
    onChange={event => onChange(event.target.value)}>
    {statuses.map(status => <option key={status}>{status}</option>)}
  </select>;
}

function Projects({ rows, students, me, token, open, save, run, report }) {
  return <>
    <div className="tools study-toolbar">
      <Button primary onClick={() => open('Create a project', [titleField, descriptionField, dueField],
        values => save('/projects', 'POST', values))}>Create project</Button>
    </div>
    {!rows.length && <Empty>You haven’t joined any project boards.</Empty>}
    {rows.map(project => {
      const path = '/projects/' + id(project);
      const owns = id(project.owner) === id(me);
      const done = project.tasks.filter(task => task.status === 'Done').length;
      const taskForm = [titleField, dueField, field('assignee', 'Assignee', 'text', { options: options(project.members), required: false })];
      return <Card key={id(project)} title={project.title}>
        <p className="study-text">{project.description}</p>
        {project.due && <p className="mut sm">{dueLabel(project.due)}</p>}
        <p className="mut sm">Team · {project.members.map(member => member.name).join(', ')}</p>
        <label className="study-progress">
          <progress value={done} max={project.tasks.length || 1} /> {done} of {project.tasks.length} tasks complete
        </label>
        <div className="tools study-toolbar">
          {owns && addMember({ entity: project, path, students, open, save })}
          <Button onClick={() => open('Add project task', taskForm, values => save(path + '/tasks', 'POST', values))}>Add task</Button>
          <Button onClick={() => open('Upload project file', [field('file', 'File', 'file', { accept: files })], values => {
            const form = new FormData();
            form.append('file', values.file);
            return save(path + '/files', 'POST', form);
          })}>Upload file</Button>
        </div>
        <div className="study-board">
          {statuses.map(status => <section className="study-column" key={status}>
            <h4>{status}</h4>
            {project.tasks.filter(task => task.status === status).map(task => {
              const taskPath = path + '/tasks/' + id(task);
              return <div className="study-task" key={id(task)}>
                <b>{task.title}</b>
                <div className="mut sm">{project.members.find(member => id(member) === id(task.assignee))?.name || 'Unassigned'}</div>
                {task.due && <div className="mut sm">{dueLabel(task.due)}</div>}
                <Status task={task} onChange={status => run(taskPath, 'PATCH', { status })} />
                <div className="tools study-toolbar">
                  <button className="mini" onClick={() => open('Edit project task', taskForm, values => save(taskPath, 'PATCH', values),
                    { ...task, due: dateOnly(task.due), assignee: id(task.assignee) })}>Edit</button>
                  {owns && <button className="mini" onClick={() => run(taskPath, 'DELETE')}>Remove</button>}
                </div>
              </div>;
            })}
          </section>)}
        </div>
        <h4>Project files</h4>
        {!project.files.length && <p className="mut sm">No files uploaded.</p>}
        {project.files.map(file => <div className="row break" key={file.id}>
          <span className="grow">{file.name}</span>
          <Button onClick={() => download(token, '/study' + path + '/files/' + file.id, file.name).catch(report)}>Download</Button>
        </div>)}
      </Card>;
    })}
  </>;
}

function Peers({ rows, me, open, save, run }) {
  const [filter, setFilter] = useState('');
  const profiles = rows.profiles.filter(profile => contains(filter, profile.user.name, ...profile.skills));
  return <>
    <Card title="My teaching skills" extra={<Button onClick={() => open('Edit teaching skills', [
      field('skills', 'Skills separated by commas', 'textarea', { required: false })
    ], values => save('/peers/skills', 'PUT', { skills: values.skills.split(',').map(skill => skill.trim()).filter(Boolean) }),
    { skills: rows.skills.join(', ') })}>Edit skills</Button>}>
      <p className="study-text">{rows.skills.join(', ') || 'Add skills you’re willing to teach.'}</p>
    </Card>
    <Card title="Find a peer">
      <input className="in" aria-label="Search peers by name or skill" placeholder="Search by name or skill"
        value={filter} onChange={event => setFilter(event.target.value)} />
      {!profiles.length && <Empty>No matching peers.</Empty>}
      {profiles.map(profile => <div className="row study-toolbar" key={id(profile)}>
        <div className="grow break"><b>{profile.user.name}</b><div className="mut sm">{profile.skills.join(', ')}</div></div>
        <Button onClick={() => open('Request a learning session', [
          field('skill', 'Skill', 'text', { options: choices(profile.skills) }),
          field('message', 'Message', 'textarea')
        ], values => save('/peers/requests', 'POST', { ...values, recipient: id(profile.user) }))}>Request session</Button>
      </div>)}
    </Card>
    <Card title="Learning requests">
      {!rows.requests.length && <Empty>No learning requests yet.</Empty>}
      {rows.requests.map(request => {
        const incoming = id(request.recipient) === id(me);
        return <div className="row study-toolbar" key={id(request)}>
          <div className="grow break">
            <b>{request.skill}</b>
            <div className="mut sm">{incoming ? 'From ' + request.sender?.name : 'To ' + request.recipient?.name} · {request.status}</div>
            <p className="study-text">{request.message}</p>
          </div>
          {incoming && request.status === 'pending' && <>
            <Button onClick={() => run('/peers/requests/' + id(request), 'PATCH', { status: 'accepted' })}>Accept</Button>
            <Button onClick={() => run('/peers/requests/' + id(request), 'PATCH', { status: 'declined' })}>Decline</Button>
          </>}
        </div>;
      })}
    </Card>
  </>;
}

function Papers({ rows, subjects }) {
  const [query, setQuery] = useState('');
  const [subject, setSubject] = useState('');
  const [semester, setSemester] = useState('');
  const [type, setType] = useState('');
  const visible = rows.filter(paper => (!subject || id(paper.subject) === subject) &&
    (!semester || String(paper.subject?.semester) === semester) && (!type || paper.type === type) &&
    contains(query, paper.title, paper.subject?.name, paper.subject?.code));
  return <Card title="Question paper bank">
    <div className="tools study-toolbar">
      <input className="in" aria-label="Search question papers" placeholder="Search papers or subject codes"
        value={query} onChange={event => setQuery(event.target.value)} />
      <Filter label="Subject" value={subject} onChange={setSubject} items={options(subjects)} all="All subjects" />
      <Filter label="Semester" value={semester} onChange={setSemester}
        items={Array.from({ length: 8 }, (_, index) => ({ value: index + 1, label: 'Semester ' + (index + 1) }))} all="All semesters" />
      <Filter label="Paper type" value={type} onChange={setType} items={choices(['Question paper', 'Solved paper'])} all="All paper types" />
    </div>
    {!visible.length && <Empty>No papers match these filters.</Empty>}
    {visible.map(paper => <div className="row study-toolbar" key={id(paper)}>
      <div className="grow break">
        <b>{paper.title}</b>
        <div className="mut sm">{[paper.type, paper.subject?.name, paper.subject?.semester && 'Semester ' + paper.subject.semester].filter(Boolean).join(' · ')}</div>
      </div>
      <a className="btn" href={paper.url} target="_blank" rel="noopener noreferrer">Open paper</a>
    </div>)}
  </Card>;
}

function Tasks({ rows, open, save, run }) {
  const [filter, setFilter] = useState('');
  const fields = [titleField, dueField];
  const tasks = rows.filter(task => !filter || task.status === filter);
  return <Card title="Personal tasks" extra={<Button primary onClick={() =>
    open('Add a personal task', fields, values => save('/tasks', 'POST', values))}>Add task</Button>}>
    <Filter label="Filter tasks by status" value={filter} onChange={setFilter} items={choices(statuses)} all="All statuses" />
    {!tasks.length && <Empty>No personal tasks for this selection.</Empty>}
    {tasks.map(task => {
      const path = '/tasks/' + id(task);
      return <div className="row study-toolbar" key={id(task)}>
        <div className="grow break"><b>{task.title}</b><div className="mut sm">{dueLabel(task.due)}</div></div>
        <Status task={task} onChange={status => run(path, 'PATCH', { status })} />
        <Button onClick={() => open('Edit personal task', fields, values => save(path, 'PATCH', values),
          { ...task, due: dateOnly(task.due) })}>Edit</Button>
        <Button onClick={() => run(path, 'DELETE')}>Remove</Button>
      </div>;
    })}
  </Card>;
}

const views = { doubts: Doubts, groups: Groups, projects: Projects, peers: Peers, papers: Papers, tasks: Tasks };

export default function StudyWorkspace({ token, data, me, open, report }) {
  const [tab, setTab] = useState('doubts');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const request = useRef(0);
  const selected = useRef(tab);
  const load = useCallback(async () => {
    if (selected.current !== tab) return;
    const version = ++request.current;
    try {
      const [rows, students] = await Promise.all([
        api(token, '/study/' + tab),
        ['groups', 'projects'].includes(tab) ? api(token, '/study/students') : []
      ]);
      if (version === request.current) {
        setResult({ tab, rows, students });
        setError('');
      }
    } catch (failure) {
      if (version === request.current) setError(failure.message);
    }
  }, [tab, token]);
  useEffect(() => {
    load();
    const timer = setInterval(load, 30000);
    return () => { clearInterval(timer); request.current++; };
  }, [load]);
  const save = async (path, method, values) => {
    await api(token, '/study' + path, method, values);
    await load();
  };
  const run = (...args) => save(...args).catch(report);
  const View = views[tab];
  return <div className="study-workspace">
    <nav className="tools study-toolbar study-nav" aria-label="Study workspace">
      {Object.entries(tabs).map(([key, label]) => <Button key={key} primary={tab === key}
        aria-current={tab === key ? 'page' : undefined} onClick={() => {
          selected.current = key;
          setError('');
          setTab(key);
        }}>{label}</Button>)}
    </nav>
    {error && <div className="row study-toolbar" role="alert"><span className="grow">{error}</span><Button onClick={load}>Retry</Button></div>}
    {result?.tab === tab ? <View {...result} subjects={data.subjects} me={me} token={token}
      open={open} save={save} run={run} report={report} /> : !error && <Empty>Loading {tabs[tab].toLowerCase()}…</Empty>}
  </div>;
}
