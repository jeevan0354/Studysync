import React, { useEffect, useState } from 'react';
import { api, id, label } from './api';
import { Card, Empty } from './ui';
import './teaching.css';

const base = '/teaching';
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format();
const weekday = value => new Date(value + 'T00:00:00Z').getUTCDay();
const query = values => '?' + new URLSearchParams(values);
const titleField = { name: 'title', label: 'Title', maxLength: 200 };
const noteField = { name: 'notes', label: 'Faculty notes', type: 'textarea', required: false, maxLength: 2000 };
const completedField = { name: 'completedOn', label: 'Completion date (leave blank for pending)', type: 'date', required: false, max: today() };

function useTeachingData(token, path, version = 0) {
  const [result, setResult] = useState(null);
  const [retry, setRetry] = useState(0);
  const requestKey = path + '|' + version + '|' + retry;
  useEffect(() => {
    if (!path) return;
    let active = true;
    api(token, base + path)
      .then(data => { if (active) setResult({ requestKey, data }); })
      .catch(error => { if (active) setResult({ requestKey, error: error.message }); });
    return () => { active = false; };
  }, [token, path, requestKey]);
  return {
    ...(path && result?.requestKey === requestKey ? result : { loading: Boolean(path) }),
    retry: () => setRetry(value => value + 1)
  };
}

function QueryState({ result, children }) {
  if (result.loading) return <p role="status" className="mut">Loading…</p>;
  if (result.error) return <div>
    <p role="alert" className="error">{result.error}</p>
    <button className="btn" onClick={result.retry}>Retry</button>
  </div>;
  return result.data ? children(result.data) : null;
}

function SubstitutionPicker({ token, periods, sections, version, changed }) {
  const [date, setDate] = useState(today);
  const [periodId, setPeriodId] = useState('');
  const [substitute, setSubstitute] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const availablePeriods = periods.filter(period => period.day === weekday(date));
  const selected = availablePeriods.find(period => id(period) === periodId);
  const slot = selected ? { section: selected.section, period: periodId, date } : null;
  const availability = useTeachingData(token, slot && '/availability' + query(slot), version);
  const selectedCandidate = availability.data?.available.find(person => id(person) === substitute);

  async function submit(event) {
    event.preventDefault();
    if (!slot || !selectedCandidate) return;
    setBusy(true);
    setMessage(null);
    try {
      await api(token, base + '/substitutions', 'POST', { ...slot, substitute });
      setMessage({ text: 'Substitution requested.' });
      setPeriodId('');
      setSubstitute('');
      changed();
    } catch (error) {
      setMessage({ text: error.message, error: true });
      availability.retry();
    } finally {
      setBusy(false);
    }
  }

  if (!periods.length) return <Empty>No periods are assigned to you. Ask your administrator to assign faculty in the weekly timetable.</Empty>;
  return <form onSubmit={submit}>
    <fieldset className="teaching-fields" disabled={busy}>
      <label className="f">Date (IST)
        <input className="in" type="date" value={date} min={today()} required onChange={event => {
          setDate(event.target.value); setPeriodId(''); setSubstitute(''); setMessage(null);
        }}/>
      </label>
      <label className="f">Assigned period
        <select className="in" value={periodId} required onChange={event => {
          setPeriodId(event.target.value); setSubstitute(''); setMessage(null);
        }}>
          <option value="">Select a period</option>
          {availablePeriods.map(period => <option value={id(period)} key={id(period)}>
            {period.start}–{period.end} · {label(sections.find(section => id(section) === period.section))} · {period.subject} · {period.room}
          </option>)}
        </select>
      </label>
      {date && !availablePeriods.length && <p className="mut">You have no assigned periods on this date.</p>}
      <QueryState result={availability}>{({ available, unknown }) => <>
        {unknown > 0 && <p className="mut">Availability couldn’t be verified for {unknown} eligible {unknown === 1 ? 'faculty member' : 'faculty members'}.</p>}
        {available.length ? <label className="f">Available substitute
          <select className="in" value={selectedCandidate ? substitute : ''} required onChange={event => setSubstitute(event.target.value)}>
            <option value="">Select faculty</option>
            {available.map(person => <option key={id(person)} value={id(person)}>{person.name}</option>)}
          </select>
        </label> : <Empty>No eligible faculty have verified availability for this period.</Empty>}
      </>}</QueryState>
      <button className="btn pri" disabled={!selectedCandidate || busy}>{busy ? 'Requesting…' : 'Request substitute'}</button>
    </fieldset>
    {message && <p role={message.error ? 'alert' : 'status'} className={message.error ? 'error' : ''}>{message.text}</p>}
  </form>;
}

function Substitutions({ token, data, me, periods, version, changed, open }) {
  const history = useTeachingData(token, '/substitutions', version);
  const [working, setWorking] = useState('');
  const [message, setMessage] = useState(null);
  async function decide(item, status, propagate = false) {
    setWorking(id(item));
    setMessage(null);
    try {
      await api(token, base + '/substitutions/' + id(item), 'PATCH', { status });
      changed();
      setMessage({ text: 'Request ' + status + '.' });
    } catch (error) {
      setMessage({ text: error.message, error: true });
      history.retry();
      if (propagate) throw error;
    } finally {
      setWorking('');
    }
  }

  return <Card title="Faculty Substitution Manager">
    <QueryState result={periods}>{entries => <SubstitutionPicker token={token} periods={entries}
      sections={data.sections} version={version} changed={changed}/>}</QueryState>
    <div className="tools teaching-heading">
      <h3 className="grow">Request history</h3>
      <button className="btn" onClick={changed}>Refresh requests</button>
    </div>
    {message && <p role={message.error ? 'alert' : 'status'} className={message.error ? 'error' : ''}>{message.text}</p>}
    <QueryState result={history}>{items => items.length ? items.map(item => {
      const outgoing = id(item.requester) === id(me);
      const beforeStart = Date.parse(item.date + 'T' + item.start + ':00+05:30') > Date.now();
      return <div className="row teaching-row" key={id(item)}>
        <div className="grow break">
          <b>{item.subject} · {label(data.sections.find(section => id(section) === id(item.section)))}</b>
          <div className="mut sm">{item.date} · {item.start}–{item.end} IST · {item.room}</div>
          <div className="mut sm">{outgoing ? 'To ' + item.substitute?.name : 'From ' + item.requester?.name}</div>
        </div>
        <span className="pill teaching-status">{item.status}</span>
        {item.status === 'pending' && !outgoing && <>
          {beforeStart && <button className="mini" disabled={!!working} onClick={() => decide(item, 'accepted')}>Accept</button>}
          <button className="mini" disabled={!!working} onClick={() => decide(item, 'declined')}>Decline</button>
        </>}
        {outgoing && (item.status === 'pending' || item.status === 'accepted' && beforeStart) &&
          <button className="mini" disabled={!!working} onClick={() => {
            if (item.status === 'accepted') open('Cancel confirmed substitution?', [], () => decide(item, 'cancelled', true), {}, 'Cancel substitution');
            else decide(item, 'cancelled');
          }}>Cancel request</button>}
      </div>;
    }) : <Empty>No substitution requests yet.</Empty>}</QueryState>
  </Card>;
}

function CoverageBoard({ token, open, section, subject, student }) {
  const scope = { section, subject };
  const coverage = useTeachingData(token, '/coverage' + query(scope));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [saved, setSaved] = useState(null);

  async function change(board, action, fields = {}) {
    setBusy(true);
    setMessage(null);
    try {
      const result = await api(token, base + '/coverage', 'PATCH', { ...scope, action, revision: board.revision, ...fields });
      setSaved(result);
      setMessage({ text: 'Coverage saved.' });
    } catch (error) {
      setSaved(null);
      coverage.retry();
      setMessage({ text: error.message, error: true });
      throw error;
    } finally {
      setBusy(false);
    }
  }

  const result = saved ? { data: saved } : coverage;
  return <>
    <div className="tools"><button className="btn" disabled={busy} onClick={() => {
      setSaved(null); coverage.retry(); setMessage(null);
    }}>Refresh coverage</button></div>
    {message && <p role={message.error ? 'alert' : 'status'} className={message.error ? 'error' : ''}>{message.text}</p>}
    <QueryState result={result}>{board => {
      const percent = board.total ? Math.round(board.taught / board.total * 100) : 0;
      const editModule = module => open(module ? 'Edit module' : 'Add module', [{ ...titleField, label: 'Module title' }],
        fields => change(board, module ? 'editModule' : 'addModule', { ...fields, moduleId: module?._id }), module);
      const editTopic = (module, topic) => open(topic ? 'Edit topic' : 'Add topic',
        [{ ...titleField, label: 'Topic title' }, completedField, noteField],
        fields => change(board, topic ? 'editTopic' : 'addTopic',
          { ...fields, completedOn: fields.completedOn || null, moduleId: module._id, topicId: topic?._id }), topic);
      return <>
        <div className="tools teaching-heading">
          <b className="grow">{board.taught} of {board.total} topics taught · {percent}%</b>
          {!student && <button className="btn pri" disabled={busy} onClick={() => editModule()}>Add module</button>}
        </div>
        <progress className="teaching-progress" value={percent} max="100" aria-label="Topics taught"/>
        {!board.modules.length && <Empty>No syllabus modules yet.</Empty>}
        {board.modules.map(module => <section className="teaching-module" key={module._id}>
          <div className="tools teaching-heading">
            <h3 className="grow break">{module.title}</h3>
            {!student && <>
              <button className="mini" disabled={busy} onClick={() => editTopic(module)}>Add topic</button>
              <button className="mini" disabled={busy} onClick={() => editModule(module)}>Edit module</button>
              <button className="mini" disabled={busy} onClick={() => open('Delete module and all its topics?', [],
                () => change(board, 'deleteModule', { moduleId: module._id }), {}, 'Delete module')}>Delete module</button>
            </>}
          </div>
          {!module.topics.length && <Empty>No topics in this module.</Empty>}
          {module.topics.map(topic => <div className="row teaching-row" key={topic._id}>
            <div className="grow break">
              <b>{topic.title}</b>
              <div className="mut sm">{topic.completedOn ? 'Taught · ' + topic.completedOn : 'Pending'}</div>
              {topic.notes && <div className="mut teaching-notes">{topic.notes}</div>}
            </div>
            {!student && <>
              <button className="mini" disabled={busy} onClick={() => change(board, 'editTopic', {
                moduleId: module._id, topicId: topic._id, title: topic.title, notes: topic.notes,
                completedOn: topic.completedOn ? null : today()
              }).catch(() => {})}>{topic.completedOn ? 'Mark pending' : 'Mark taught'}</button>
              <button className="mini" disabled={busy} onClick={() => editTopic(module, topic)}>Edit topic</button>
              <button className="mini" disabled={busy} onClick={() => open('Delete topic?', [],
                () => change(board, 'deleteTopic', { moduleId: module._id, topicId: topic._id }), {}, 'Delete topic')}>Delete topic</button>
            </>}
          </div>)}
        </section>)}
      </>;
    }}</QueryState>
  </>;
}

function CoveragePicker({ token, data, open, student, entries }) {
  const [sectionId, setSectionId] = useState('');
  const [subject, setSubject] = useState('');
  const section = data.sections.some(item => id(item) === sectionId) ? sectionId : id(data.sections[0]);
  const subjects = [...new Map(entries.filter(entry => entry.section === section)
    .map(entry => [entry.subject.trim().toLowerCase(), entry.subject])).values()].sort();
  const selected = subjects.includes(subject) ? subject : subjects[0];
  return <>
    {data.sections.length > 0 && <div className="teaching-fields">
      <label className="f">Section
        <select className="in" aria-label="Section" value={section} onChange={event => {
          setSectionId(event.target.value); setSubject('');
        }}>
          {data.sections.map(item => <option key={id(item)} value={id(item)}>{label(item)}</option>)}
        </select>
      </label>
      <label className="f">Subject
        <select className="in" aria-label="Subject" value={selected || ''} disabled={!subjects.length} onChange={event => setSubject(event.target.value)}>
          {subjects.length ? subjects.map(item => <option key={item}>{item}</option>) : <option value="">No assigned subjects</option>}
        </select>
      </label>
    </div>}
    {selected ? <CoverageBoard key={JSON.stringify([section, selected])} {...{ token, open, section, subject: selected, student }}/>
      : <Empty>No subjects are available for this section.</Empty>}
  </>;
}

export default function TeachingTools({ token, me, data, open, socket }) {
  const [version, setVersion] = useState(0);
  const changed = () => setVersion(value => value + 1);
  const student = me.role === 'student';
  const periods = useTeachingData(token, student ? null : '/periods');
  useEffect(() => {
    if (!socket) return;
    socket.on('teaching-refresh', changed);
    socket.on('connect', changed);
    return () => {
      socket.off('teaching-refresh', changed);
      socket.off('connect', changed);
    };
  }, [socket]);

  const studentPeriods = data.timetables.flatMap(table => table.entries.map(entry => ({ ...entry, section: id(table.section) })));
  return <>
    {!student && <Substitutions {...{ token, data, me, periods, version, changed, open }}/>}
    <Card title="Smart Syllabus Coverage Tracker">
      <QueryState result={student ? { data: studentPeriods } : periods}>{entries =>
        <CoveragePicker {...{ token, data, open, student, entries }}/>}</QueryState>
    </Card>
  </>;
}
