import { useEffect, useMemo, useState } from 'react'
import {
  LayoutDashboard, FileText, Megaphone, MessageSquare, HelpCircle, Settings,
  Plus, Search, Download, Upload, Pencil, Trash2, Eye, Check, X, Menu,
  Leaf, ArrowUpRight, Clock3, Inbox, ChevronRight, AlertCircle
} from 'lucide-react'

const STORAGE_KEY = 'retreats-canna-admin-v1'

const defaults = {
  posts: [
    {
      id: 'p1',
      title: 'Building Retreats Canna Co. From the Ground Up',
      category: 'Company Update',
      excerpt: 'Laying the foundation with research, planning, and purpose.',
      body: 'We are in our development and planning stage—building our brand, researching the industry, and planning the business foundation.',
      status: 'Draft',
      date: '2025-01-15'
    },
    {
      id: 'p2',
      title: 'Our Principles: Purpose Over Shortcuts',
      category: 'Our Philosophy',
      excerpt: 'Responsibility, transparency, consistency, and quality guide us.',
      body: 'Our philosophy is simple: build something worth being proud of. We prioritize responsibility, transparency, education, consistency, and continuous improvement.',
      status: 'Published',
      date: '2025-01-10'
    }
  ],
  announcements: [
    {
      id: 'a1',
      title: 'Welcome to Retreats Canna Co.',
      message: 'Our website is the starting point for sharing our company vision and documenting our journey.',
      status: 'Active',
      date: '2025-01-01'
    }
  ],
  faqs: [
    {
      id: 'f1',
      question: 'What is Retreats Canna Co.?',
      answer: 'A developing botanical agricultural venture focused on responsible business practices, quality, education, and long-term growth.',
      status: 'Published'
    },
    {
      id: 'f2',
      question: 'Is the company currently operating?',
      answer: 'We are in the development and planning stage. Updates will be shared as verified milestones are reached.',
      status: 'Published'
    }
  ],
  messages: []
}

const navigation = [
  ['overview', 'Overview', LayoutDashboard],
  ['posts', 'Journal & Updates', FileText],
  ['announcements', 'Announcements', Megaphone],
  ['messages', 'Inbox', MessageSquare],
  ['faqs', 'FAQs', HelpCircle],
  ['settings', 'Settings', Settings]
]

function loadData() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')
    return {
      posts: Array.isArray(stored.posts) ? stored.posts : defaults.posts,
      announcements: Array.isArray(stored.announcements) ? stored.announcements : defaults.announcements,
      faqs: Array.isArray(stored.faqs) ? stored.faqs : defaults.faqs,
      messages: Array.isArray(stored.messages) ? stored.messages : defaults.messages
    }
  } catch {
    return defaults
  }
}

function makeBlank(type) {
  const today = new Date().toISOString().slice(0, 10)
  if (type === 'faqs') return { question: '', answer: '', status: 'Published' }
  if (type === 'announcements') return { title: '', message: '', status: 'Draft', date: today }
  return { title: '', category: 'Company Update', excerpt: '', body: '', status: 'Draft', date: today }
}

export default function AdminDashboard() {
  const [data, setData] = useState(loadData)
  const [page, setPage] = useState('overview')
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(null)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [toast, setToast] = useState('')

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
    } catch {
      setToast('Could not save locally. Browser storage may be full or disabled.')
    }
  }, [data])

  const content = [...data.posts, ...data.announcements]
  const liveCount = content.filter(item => ['Published', 'Active'].includes(item.status)).length
  const draftCount = content.filter(item => item.status === 'Draft').length
  const unreadCount = data.messages.filter(message => !message.read).length

  const filteredItems = useMemo(() => {
    let items = []
    if (page === 'posts') items = data.posts
    else if (page === 'announcements') items = data.announcements
    else if (page === 'faqs') items = data.faqs
    else if (page === 'messages') items = data.messages

    const normalizedQuery = query.trim().toLowerCase()
    if (!normalizedQuery) return items
    return items.filter(item => Object.values(item).some(value => String(value).toLowerCase().includes(normalizedQuery)))
  }, [data, page, query])

  function flash(message) {
    setToast(message)
    window.setTimeout(() => setToast(''), 2400)
  }

  function startCreate(type) {
    setEditing({ type, id: null })
    setForm(makeBlank(type))
  }

  function startEdit(type, item) {
    setEditing({ type, id: item.id })
    setForm({ ...item })
  }

  function closeEditor() {
    setEditing(null)
    setForm(null)
  }

  function saveItem() {
    if (!editing || !form) return
    const collection = editing.type
    const id = editing.id || `${collection}-${Date.now()}`
    const savedItem = { ...form, id }

    setData(current => ({
      ...current,
      [collection]: editing.id
        ? current[collection].map(item => item.id === id ? savedItem : item)
        : [savedItem, ...current[collection]]
    }))
    closeEditor()
    flash('Saved in this browser.')
  }

  function deleteItem(collection, id) {
    if (!window.confirm('Delete this item? This cannot be undone unless you have a backup.')) return
    setData(current => ({ ...current, [collection]: current[collection].filter(item => item.id !== id) }))
    flash('Item deleted.')
  }

  function toggleStatus(collection, item) {
    const nextStatus = ['Published', 'Active'].includes(item.status)
      ? 'Draft'
      : collection === 'announcements' ? 'Active' : 'Published'
    setData(current => ({
      ...current,
      [collection]: current[collection].map(entry => entry.id === item.id ? { ...entry, status: nextStatus } : entry)
    }))
    flash(`Status changed to ${nextStatus}.`)
  }

  function exportBackup() {
    const backupBlob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const downloadUrl = URL.createObjectURL(backupBlob)
    const link = document.createElement('a')
    link.href = downloadUrl
    link.download = 'retreats-canna-admin-backup.json'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000)
  }

  function importBackup(event) {
    const file = event.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const imported = JSON.parse(reader.result)
        if (!['posts', 'announcements', 'faqs', 'messages'].every(key => Array.isArray(imported[key]))) {
          throw new Error('Backup does not contain all required collections.')
        }
        setData(imported)
        flash('Backup imported successfully.')
      } catch {
        flash('That backup file is invalid or incomplete.')
      }
    }
    reader.readAsText(file)
    event.target.value = ''
  }

  function markMessageRead(id) {
    setData(current => ({
      ...current,
      messages: current.messages.map(message => message.id === id ? { ...message, read: true } : message)
    }))
  }

  const currentLabel = navigation.find(([id]) => id === page)?.[1] || 'Overview'

  return (
    <div className="admin-shell">
      <aside className={`admin-sidebar ${mobileMenuOpen ? 'open' : ''}`}>
        <div className="admin-brand">
          <span className="admin-brand-icon"><Leaf /></span>
          <div><b>RETREATS</b><small>CANNA CO. · ADMIN</small></div>
        </div>
        <p className="admin-nav-label">WORKSPACE</p>
        {navigation.map(([id, label, Icon]) => (
          <button
            key={id}
            className={`admin-nav-item ${page === id ? 'selected' : ''}`}
            onClick={() => { setPage(id); setQuery(''); setMobileMenuOpen(false) }}
          >
            <Icon size={17} />
            <span>{label}</span>
            {id === 'messages' && unreadCount > 0 && <em>{unreadCount}</em>}
          </button>
        ))}
        <div className="admin-sidebar-bottom">
          <i />Local dashboard mode
          <small>Browser storage only</small>
          <a href="/" target="_blank" rel="noreferrer">View public website <ArrowUpRight size={13} /></a>
        </div>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar">
          <button className="admin-mobile-menu" onClick={() => setMobileMenuOpen(open => !open)} aria-label="Toggle menu"><Menu /></button>
          <div className="admin-breadcrumb">Admin <ChevronRight size={14} /><b>{currentLabel}</b></div>
          <div className="admin-top-actions"><span>© 2025</span><strong>RC</strong></div>
        </header>

        <div className="admin-content">
          {toast && <div className="admin-toast"><Check size={15} />{toast}</div>}
          {page === 'overview' && (
            <Overview
              content={content}
              liveCount={liveCount}
              draftCount={draftCount}
              messageCount={data.messages.length}
              unreadCount={unreadCount}
              goTo={setPage}
            />
          )}

          {page === 'settings' && (
            <SettingsPage onExport={exportBackup} onImport={importBackup} />
          )}

          {['posts', 'announcements', 'faqs', 'messages'].includes(page) && (
            <ContentPage
              page={page}
              label={currentLabel}
              items={filteredItems}
              query={query}
              setQuery={setQuery}
              onCreate={() => startCreate(page)}
              onEdit={item => startEdit(page, item)}
              onDelete={id => deleteItem(page, id)}
              onToggle={item => toggleStatus(page, item)}
              onMarkRead={markMessageRead}
            />
          )}
        </div>
      </main>

      {editing && form && (
        <Editor type={editing.type} form={form} setForm={setForm} close={closeEditor} save={saveItem} />
      )}
    </div>
  )
}

function Overview({ content, liveCount, draftCount, messageCount, unreadCount, goTo }) {
  return (
    <>
      <div className="admin-page-heading">
        <div>
          <p className="admin-eyebrow">YOUR COMPANY CONTENT</p>
          <h1>Welcome back.</h1>
          <p className="admin-subtitle">A clear view of your website's content and activity.</p>
        </div>
        <button className="admin-primary" onClick={() => goTo('posts')}><FileText size={16} />Manage content</button>
      </div>

      <div className="admin-stats">
        <Stat Icon={FileText} label="Total content" value={content.length} detail="Journal + announcements" />
        <Stat Icon={Eye} label="Live / active" value={liveCount} detail="Visible content items" />
        <Stat Icon={Clock3} label="Drafts" value={draftCount} detail="Still being prepared" />
        <Stat Icon={Inbox} label="Inbox" value={messageCount} detail={`${unreadCount} unread`} accent />
      </div>

      <div className="admin-overview-grid">
        <section className="admin-panel">
          <div className="admin-panel-heading">
            <div><h2>Recent content</h2><p>Latest items across your site</p></div>
            <button className="admin-text-button" onClick={() => goTo('posts')}>View all <ChevronRight size={14} /></button>
          </div>
          {content.slice(0, 4).map(item => (
            <div className="admin-recent-row" key={item.id}>
              <span className="admin-file-icon"><FileText size={17} /></span>
              <div className="admin-recent-copy"><strong>{item.title}</strong><small>{item.category || 'Announcement'} · {item.date || 'Undated'}</small></div>
              <Status value={item.status} />
            </div>
          ))}
        </section>

        <section className="admin-panel admin-quick">
          <div className="admin-panel-heading"><div><h2>Quick actions</h2><p>Common tasks</p></div></div>
          {[
            ['posts', 'Write a journal post', 'Share a company update', FileText],
            ['announcements', 'Create announcement', 'Highlight important news', Megaphone],
            ['faqs', 'Update FAQs', 'Keep answers current', HelpCircle],
            ['messages', 'Review inbox', 'Manage inquiries', Inbox]
          ].map(([target, title, description, Icon]) => (
            <button key={target} onClick={() => goTo(target)}>
              <Icon size={18} /><span><strong>{title}</strong><small>{description}</small></span><ChevronRight size={16} />
            </button>
          ))}
        </section>
      </div>
      <LocalNotice />
    </>
  )
}

function ContentPage({ page, label, items, query, setQuery, onCreate, onEdit, onDelete, onToggle, onMarkRead }) {
  const isMessages = page === 'messages'
  return (
    <>
      <PageHeading
        title={label}
        subtitle="Manage and maintain website content from one place."
        action={!isMessages && <button className="admin-primary" onClick={onCreate}><Plus size={16} />Create {page === 'faqs' ? 'FAQ' : page === 'announcements' ? 'announcement' : 'post'}</button>}
      />
      <div className="admin-toolbar">
        <div className="admin-search"><Search size={16} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder={`Search ${page}...`} /></div>
        <span>{items.length} item{items.length === 1 ? '' : 's'}</span>
      </div>

      {isMessages ? (
        <div className="admin-content-list">
          {items.length ? items.map(message => (
            <article className="admin-message-card" key={message.id}>
              <div className="admin-message-top">
                <div><strong>{message.name || 'Website visitor'}</strong><small>{message.email} · {message.date || 'Date unknown'}</small></div>
                <Status value={message.read ? 'Read' : 'Unread'} />
              </div>
              <b>{message.subject || 'General inquiry'}</b>
              <p>{message.message}</p>
              <div className="admin-list-actions">
                {!message.read && <button title="Mark read" onClick={() => onMarkRead(message.id)}><Check /></button>}
                <button className="danger" title="Delete" onClick={() => onDelete(message.id)}><Trash2 /></button>
              </div>
            </article>
          )) : <Empty text="Your inbox is empty." />}
        </div>
      ) : (
        <div className="admin-content-list">
          {items.length ? items.map(item => (
            <article className="admin-list-card" key={item.id}>
              <div className="admin-list-main">
                <div className="admin-list-meta"><span>{item.category || (page === 'faqs' ? 'FAQ' : 'Announcement')}</span>{item.date && <span>{item.date}</span>}<Status value={item.status} /></div>
                <h3>{item.title || item.question}</h3>
                <p>{item.excerpt || item.message || item.answer}</p>
              </div>
              <div className="admin-list-actions">
                <button title="Edit" onClick={() => onEdit(item)}><Pencil size={16} /></button>
                {page !== 'faqs' && <button title="Toggle status" onClick={() => onToggle(item)}><Eye size={16} /></button>}
                <button title="Delete" className="danger" onClick={() => onDelete(item.id)}><Trash2 size={16} /></button>
              </div>
            </article>
          )) : <Empty text="No items yet. Create one to get started." />}
        </div>
      )}
    <LocalNotice />
    </>
  )
}

function SettingsPage({ onExport, onImport }) {
  return (
    <>
      <PageHeading title="Settings" subtitle="Back up or restore locally stored dashboard content." />
      <section className="admin-panel admin-settings-panel">
        <h2>Content backup</h2>
        <p>Export posts, announcements, FAQs, and messages to JSON. Importing replaces current dashboard data.</p>
        <div className="admin-settings-actions">
          <button className="admin-primary" onClick={onExport}><Download size={16} />Export backup</button>
          <label className="admin-secondary upload-button"><Upload size={16} />Import backup<input type="file" accept="application/json,.json" onChange={onImport} /></label>
        </div>
        <LocalNotice />
      </section>
    </>
  )
}

function PageHeading({ title, subtitle, action }) {
  return (
    <div className="admin-page-heading">
      <div><p className="admin-eyebrow">CONTENT MANAGEMENT</p><h1>{title}</h1><p className="admin-subtitle">{subtitle}</p></div>
      {action}
    </div>
  )
}

function Stat({ Icon, label, value, detail, accent }) {
  return <div className={`admin-stat ${accent ? 'stat-accent' : ''}`}><div className="admin-stat-top"><span>{label}</span><Icon size={17} /></div><strong>{value}</strong><small>{detail}</small></div>
}

function Status({ value }) {
  return <span className={`admin-status ${String(value).toLowerCase()}`}>{value}</span>
}

function Empty({ text }) {
  return <div className="admin-empty"><Inbox size={24} /><p>{text}</p></div>
}

function LocalNotice() {
  return (
    <div className="admin-notice">
      <AlertCircle size={18} />
      <div><strong>Local demo dashboard</strong><p>Saved in this browser only. Not connected to the public website, a database, or secure authentication. Avoid storing sensitive personal information here.</p></div>
    </div>
  )
}

function Editor({ type, form, setForm, close, save }) {
  const isFaq = type === 'faqs'
  const isAnnouncement = type === 'announcements'
  const contentTitle = isFaq ? 'FAQ' : isAnnouncement ? 'announcement' : 'journal post'
  const update = (field, value) => setForm(current => ({ ...current, [field]: value }))

  return (
    <div className="admin-modal-backdrop" onClick={close}>
      <div className="admin-modal" onClick={event => event.stopPropagation()}>
        <header>
          <div><p className="admin-eyebrow">CONTENT EDITOR</p><h2>{form.id ? 'Edit' : 'Create'} {contentTitle}</h2></div>
          <button className="admin-close" onClick={close} aria-label="Close editor"><X /></button>
        </header>
        <div className="admin-form-grid">
          {isFaq ? (
            <>
              <Field label="Question" value={form.question} onChange={value => update('question', value)} />
              <Field label="Answer" textarea value={form.answer} onChange={value => update('answer', value)} />
              <label className="admin-field"><span>Status</span><select value={form.status} onChange={event => update('status', event.target.value)}><option>Draft</option><option>Published</option></select></label>
            </>
          ) : (
            <>
              <Field label="Title" value={form.title} onChange={value => update('title', value)} />
              {isAnnouncement ? (
                <Field label="Announcement message" textarea value={form.message} onChange={value => update('message', value)} />
              ) : (
                <>
                  <Field label="Category" value={form.category} onChange={value => update('category', value)} />
                  <Field label="Short summary" textarea value={form.excerpt} onChange={value => update('excerpt', value)} />
                  <Field label="Article content" textarea value={form.body} onChange={value => update('body', value)} />
                </>
              )}
              <div className="admin-form-row">
                <label className="admin-field"><span>Date</span><input type="date" value={form.date || ''} onChange={event => update('date', event.target.value)} /></label>
                <label className="admin-field"><span>Status</span><select value={form.status} onChange={event => update('status', event.target.value)}><option>Draft</option><option>{isAnnouncement ? 'Active' : 'Published'}</option></select></label>
              </div>
            </>
          )}
        </div>
        <footer>
          <button className="admin-secondary" onClick={close}>Cancel</button>
          <button className="admin-primary" disabled={!isValid(type, form)} onClick={save}><Check size={16} />Save item</button>
        </footer>
      </div>
    </div>
  )
}

function isValid(type, form) {
  if (type === 'faqs') return Boolean(form.question?.trim() && form.answer?.trim())
  if (type === 'announcements') return Boolean(form.title?.trim() && form.message?.trim())
  return Boolean(form.title?.trim())
}

function Field({ label, value, onChange, textarea = false }) {
  return (
    <label className="admin-field">
      <span>{label}</span>
      {textarea
        ? <textarea rows={4} value={value || ''} onChange={event => onChange(event.target.value)} />
        : <input value={value || ''} onChange={event => onChange(event.target.value)} />}
    </label>
  )
}
