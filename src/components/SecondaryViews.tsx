import { useState, type ReactNode } from 'react';
import type { StoreShape, SubscriptionEntry, WatchListItem } from '../types';

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return <section className="panel"><div className="panel-heading"><h2>{title}</h2></div>{children}</section>;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}

function Chip({ children }: { children: ReactNode }) {
  return <span className="chip neutral">{children}</span>;
}

const formatDate = (value?: string) => value ? new Date(value).toLocaleDateString() : 'Unset';
const formatDateTime = (value: string) => new Date(value).toLocaleString();

export function PeopleView({ store, createPerson }: { store: StoreShape; createPerson: (name: string, tag: string, photo?: string) => void }) {
  const [name, setName] = useState(''); const [tag, setTag] = useState('contact'); const [photo, setPhoto] = useState('');
  return <div className="stack"><Panel title="Add contact"><div className="form-grid"><Field label="Name"><input className="input" name="contact-name" value={name} onChange={(e) => setName(e.target.value)} /></Field><Field label="Tag"><input className="input" name="contact-tag" value={tag} onChange={(e) => setTag(e.target.value)} /></Field><Field label="Photo URL"><input className="input" name="contact-photo" value={photo} onChange={(e) => setPhoto(e.target.value)} /></Field></div><div className="inline-actions"><button className="button" onClick={() => { createPerson(name, tag, photo); setName(''); setPhoto(''); }}>Save contact</button></div></Panel><Panel title="Relationships"><div className="cards">{store.people.map((person) => <article key={person.id} className="card person-card"><div className="avatar">{person.photo ? <img src={person.photo} alt={person.name} /> : person.name.slice(0, 1)}</div><div><strong>{person.name}</strong><div className="muted">{person.tag}</div><div className="muted">Last contacted {formatDate(person.lastContacted)}</div><p>{person.notes || 'No notes yet.'}</p></div></article>)}</div></Panel></div>;
}

export function DocumentsView({ store, createDocument }: { store: StoreShape; createDocument: (title: string, type: string, version?: string) => void }) {
  const [title, setTitle] = useState(''); const [type, setType] = useState('resume'); const [version, setVersion] = useState('v1');
  return <div className="stack"><Panel title="Add document"><div className="form-grid"><Field label="Title"><input className="input" name="document-title" value={title} onChange={(e) => setTitle(e.target.value)} /></Field><Field label="Type"><input className="input" name="document-type" value={type} onChange={(e) => setType(e.target.value)} /></Field><Field label="Version"><input className="input" name="document-version" value={version} onChange={(e) => setVersion(e.target.value)} /></Field></div><div className="inline-actions"><button className="button" onClick={() => { createDocument(title, type, version); setTitle(''); }}>Save document</button></div></Panel><Panel title="Document vault"><div className="table">{store.documents.map((doc) => <div key={doc.id} className="table-row stacked"><div><strong>{doc.title}</strong><div className="muted">{doc.type} {doc.version ? `· ${doc.version}` : ''} · uploaded {formatDateTime(doc.uploadedAt)}</div></div><div className="muted">{doc.extractedText || 'No extracted text.'}</div></div>)}</div></Panel></div>;
}

export function JournalView({ store, createJournal }: { store: StoreShape; createJournal: (content: string) => void }) {
  const [content, setContent] = useState('');
  return <div className="stack"><Panel title="Add reflection"><textarea className="textarea" name="journal-entry" rows={4} value={content} onChange={(e) => setContent(e.target.value)} /><div className="inline-actions"><button className="button" onClick={() => { createJournal(content); setContent(''); }}>Save entry</button></div></Panel><Panel title="Journal entries"><div className="stack tight">{store.journalEntries.map((entry) => <article key={entry.id} className="note"><div className="muted">{formatDateTime(entry.createdAt)}</div><p>{entry.content}</p></article>)}</div></Panel></div>;
}

export function HabitsView({ store, createHabit }: { store: StoreShape; createHabit: (name: string, cadence: string) => void }) {
  const [name, setName] = useState(''); const [cadence, setCadence] = useState('daily');
  return <div className="stack"><Panel title="Add habit"><div className="form-grid"><Field label="Name"><input className="input" name="habit-name" value={name} onChange={(e) => setName(e.target.value)} /></Field><Field label="Cadence"><input className="input" name="habit-cadence" value={cadence} onChange={(e) => setCadence(e.target.value)} /></Field></div><div className="inline-actions"><button className="button" onClick={() => { createHabit(name, cadence); setName(''); }}>Save habit</button></div></Panel><Panel title="Habit tracker"><div className="cards compact-grid">{store.habits.map((habit) => <div key={habit.id} className="card"><strong>{habit.name}</strong><div className="muted">{habit.cadence}</div><div className="metric small">{habit.streak}</div><div className="muted">best {habit.longestStreak}</div></div>)}</div></Panel></div>;
}

export function GoalsView({ store, createGoal }: { store: StoreShape; createGoal: (title: string, timeframe: string, description: string) => void }) {
  const [title, setTitle] = useState(''); const [timeframe, setTimeframe] = useState('quarter'); const [description, setDescription] = useState('');
  return <div className="stack"><Panel title="Add goal"><div className="form-grid"><Field label="Title"><input className="input" name="goal-title" value={title} onChange={(e) => setTitle(e.target.value)} /></Field><Field label="Timeframe"><input className="input" name="goal-timeframe" value={timeframe} onChange={(e) => setTimeframe(e.target.value)} /></Field><Field label="Description"><input className="input" name="goal-description" value={description} onChange={(e) => setDescription(e.target.value)} /></Field></div><div className="inline-actions"><button className="button" onClick={() => { createGoal(title, timeframe, description); setTitle(''); setDescription(''); }}>Save goal</button></div></Panel><Panel title="Goals"><div className="stack tight">{store.goals.map((goal) => <div key={goal.id} className="list-row stacked"><div><strong>{goal.title}</strong><div className="muted">{goal.timeframe} · {goal.status}</div></div><div className="muted">{goal.description}</div></div>)}</div></Panel></div>;
}

export function SubscriptionsView({ store, createSubscription }: { store: StoreShape; createSubscription: (name: string, amount: number, cycle: SubscriptionEntry['cycle']) => void }) {
  const [name, setName] = useState(''); const [amount, setAmount] = useState('0'); const [cycle, setCycle] = useState<SubscriptionEntry['cycle']>('monthly');
  return <div className="stack"><Panel title="Add subscription"><div className="form-grid"><Field label="Name"><input className="input" name="subscription-name" value={name} onChange={(e) => setName(e.target.value)} /></Field><Field label="Amount"><input className="input" name="subscription-amount" type="number" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field><Field label="Cycle"><select className="input" name="subscription-cycle" value={cycle} onChange={(e) => setCycle(e.target.value as SubscriptionEntry['cycle'])}><option value="monthly">monthly</option><option value="annual">annual</option></select></Field></div><div className="inline-actions"><button className="button" onClick={() => { createSubscription(name, Number(amount), cycle); setName(''); }}>Track subscription</button></div></Panel><Panel title="Recurring spend"><div className="table">{store.subscriptions.map((entry) => <div key={entry.id} className="table-row"><div><strong>{entry.name}</strong><div className="muted">{entry.category} · renews {formatDate(entry.renewalDate)}</div></div><Chip>{entry.cycle}</Chip><strong>{entry.amount}</strong></div>)}</div></Panel></div>;
}

export function WatchlistView({ store, createWatchlist }: { store: StoreShape; createWatchlist: (title: string, type: WatchListItem['type']) => void }) {
  const [title, setTitle] = useState(''); const [type, setType] = useState<WatchListItem['type']>('article');
  return <div className="stack"><Panel title="Add item"><div className="form-grid"><Field label="Title"><input className="input" name="watchlist-title" value={title} onChange={(e) => setTitle(e.target.value)} /></Field><Field label="Type"><select className="input" name="watchlist-type" value={type} onChange={(e) => setType(e.target.value as WatchListItem['type'])}>{['article', 'video', 'book', 'paper'].map((item) => <option key={item}>{item}</option>)}</select></Field></div><div className="inline-actions"><button className="button" onClick={() => { createWatchlist(title, type); setTitle(''); }}>Add to list</button></div></Panel><Panel title="Reading list"><div className="cards compact-grid">{store.watchlist.map((item) => <div key={item.id} className="card"><strong>{item.title}</strong><div className="muted">{item.type} · {item.status}</div><div className="muted">{item.tags.join(', ') || 'No tags'}</div></div>)}</div></Panel></div>;
}
