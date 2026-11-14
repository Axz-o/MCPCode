import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowUp, ChevronDown, FileCode2, Folder, Info, Paperclip, Sparkles } from 'lucide-react'
import { MicoAvatar } from '../MicoAvatar'
import type { PreviewConversation, PreviewMessage, PreviewProject } from './sampleData'

function MicoAssistant({ size = 34, reduced }: { size?: number; reduced: boolean }) {
  return <span className="aurora-mico-avatar"><MicoAvatar state="default" size={size} reducedMotion={reduced} label="Mico preview avatar" /></span>
}

function ChangeSummary({ files, reduced }: { files: string[]; reduced: boolean }) {
  const [open, setOpen] = useState(false)
  const summary = useRef<HTMLDivElement>(null)
  return <div ref={summary} className="aurora-change-summary">
    <button type="button" className="aurora-change-trigger" aria-expanded={open} onClick={() => setOpen(value => !value)}>
      <span className="aurora-change-icon"><FileCode2 size={18} /></span>
      <span><strong>Proposed changes</strong><small>{files.length} files · sample summary</small></span>
      <ChevronDown size={16} className={open ? 'aurora-rotate' : ''} />
    </button>
    <AnimatePresence initial={false}>
      {open && <motion.div className="aurora-change-detail" initial={reduced ? false : { height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: reduced ? 0 : 0.22 }} onAnimationComplete={() => summary.current?.scrollIntoView({ block: 'nearest', behavior: reduced ? 'instant' : 'smooth' })}>
        {files.map(file => <div key={file}><FileCode2 size={15} /><span>{file}</span></div>)}
        <p>Visual example only. No files were changed.</p>
      </motion.div>}
    </AnimatePresence>
  </div>
}

function Message({ item, reduced }: { item: PreviewMessage; reduced: boolean }) {
  if (item.type === 'work') return <div className="aurora-work-line"><span className="aurora-work-mark"><Sparkles size={15} /></span><div><strong>{item.label}</strong><small>{item.detail}</small></div><span className="aurora-work-sample">Sample</span></div>
  if (item.type === 'change') return <div className="aurora-inline-change"><ChangeSummary files={item.files} reduced={reduced} /></div>
  if (item.type === 'user') return <article className="aurora-message aurora-message-user"><div className="aurora-message-content"><p>{item.text}</p><time>{item.time}</time></div></article>
  return <article className="aurora-message aurora-message-assistant"><MicoAssistant reduced={reduced} /><div className="aurora-message-content"><strong>Mico</strong><p>{item.text}</p><time>{item.time}</time></div></article>
}

function MessageComposer({ project, onSend }: { project: PreviewProject; onSend: (text: string) => void }) {
  const [text, setText] = useState('')
  const textarea = useRef<HTMLTextAreaElement>(null)
  function submit() {
    const value = text.trim()
    if (!value) return
    onSend(value)
    setText('')
    if (textarea.current) textarea.current.style.height = 'auto'
  }
  function resize() {
    if (!textarea.current) return
    textarea.current.style.height = 'auto'
    textarea.current.style.height = `${Math.min(textarea.current.scrollHeight, 136)}px`
  }
  return <div className="aurora-composer-wrap">
    <div className="aurora-composer" data-filled={Boolean(text.trim())}>
      <textarea ref={textarea} aria-label="Preview message to Mico" placeholder="Message Mico about your project…" value={text} onChange={event => setText(event.target.value)} onInput={resize} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); submit() } }} rows={1} maxLength={6000} />
      <div className="aurora-composer-toolbar">
        <span className="aurora-composer-context"><Folder size={15} />{project.name}</span>
        <span className="aurora-composer-shortcut">Enter to add · Shift+Enter for a new line</span>
        <button type="button" className="aurora-composer-attach" aria-label="Attachments unavailable in visual preview" title="Attachments unavailable in preview" disabled><Paperclip size={17} /></button>
        <button type="button" className="aurora-composer-send" aria-label="Add preview message" title="Add preview message" disabled={!text.trim()} onClick={submit}><ArrowUp size={18} /></button>
      </div>
    </div>
    <span className="aurora-composer-disclosure"><Info size={13} /> Visual preview · messages stay in this window</span>
  </div>
}

export function ConversationView({ conversation, project, previewMessages, notice, reduced, theme, onSend }: {
  conversation: PreviewConversation | null; project: PreviewProject; previewMessages: string[]; notice: string;
  reduced: boolean; theme: 'dark' | 'light'; onSend: (text: string) => void
}) {
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (previewMessages.length > 0) end.current?.scrollIntoView({ block: 'end', behavior: reduced ? 'instant' : 'smooth' })
  }, [previewMessages, reduced])
  const empty = !conversation || (conversation.messages.length === 0 && previewMessages.length === 0)
  return <div className="aurora-conversation-view" data-theme={theme}>
    <section className="aurora-thread-scroll" aria-label="Sample conversation">
      {empty ? <div className="aurora-empty"><MicoAvatar state="default" size={88} reducedMotion={reduced} label="Mico preview avatar" /><h2>Start a conversation</h2><p>Choose a folder and write what you want to work on.</p></div>
        : <div className="aurora-thread">
          <div className="aurora-date-divider"><span>Today</span></div>
          {conversation?.messages.map(item => <Message key={item.id} item={item} reduced={reduced} />)}
          {previewMessages.map((text, index) => <motion.article key={`${index}-${text}`} className="aurora-message aurora-message-user aurora-preview-added" initial={reduced ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }}><div className="aurora-message-content"><p>{text}</p><time>Local preview</time></div></motion.article>)}
          <div ref={end} />
        </div>}
    </section>
    <AnimatePresence>{notice && <motion.div className="aurora-notice" role="status" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }}>{notice}</motion.div>}</AnimatePresence>
    <MessageComposer project={project} onSend={onSend} />
  </div>
}
