import { ArrowRight, Check, CircleAlert, Clipboard, Code2, FolderPlus, GitBranch, Link2, Play, TerminalSquare } from 'lucide-react'
import type { Project, Snapshot, TunnelStatus } from './api'
import { ProjectSelect } from './ProjectSelect'

interface Props {
  snapshot: Snapshot
  tunnel: TunnelStatus | null
  project: Project | null
  busy: boolean
  reducedMotion: boolean
  onProject: (id: number) => void
  onAddProject: () => void
  onStartMcp: () => void
  onConnections: () => void
  onChanges: () => void
  onTasks: () => void
  onActivity: () => void
  onOpenChatGPT: () => void
  onCopyEndpoint: () => void
}

function recordedAt(value: string) {
  const date = new Date(`${value.replace(' ', 'T')}Z`)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

export function CodeWorkspace({ snapshot, tunnel, project, busy, reducedMotion, onProject, onAddProject, onStartMcp, onConnections, onChanges, onTasks, onActivity, onOpenChatGPT, onCopyEndpoint }: Props) {
  const running = snapshot.server.state === 'running'
  const projectChanges = snapshot.changes.filter(change => change.project_id === project?.id)
  const projectTasks = snapshot.tasks.filter(task => task.project_id === project?.id)
  const projectEvents = snapshot.events.filter(event => event.project_id === project?.id)
  const pendingChanges = projectChanges.filter(change => change.status === 'pending')
  const pendingTasks = projectTasks.filter(task => task.status === 'pending')
  const activeTasks = projectTasks.filter(task => task.status === 'running')

  return <div className="code-workspace">
    <header className="code-workspace-header">
      <div><span className="code-overline">LOCAL DEVELOPMENT</span><h1>Code</h1><p>Work with an AI client through your approved MCP tools.</p></div>
      <ProjectSelect projects={snapshot.projects} projectId={project?.id ?? null} onSelect={onProject} reducedMotion={reducedMotion} />
    </header>

    {!project ? <section className="code-start-empty"><FolderPlus size={28} strokeWidth={1.5} aria-hidden="true" /><h2>Choose a project to begin</h2><p>MCP Code only exposes folders you register. Add a local project, then connect a compatible AI client.</p><button type="button" className="code-primary-action" onClick={onAddProject}><FolderPlus size={16} /> Add a project</button></section> : <>
      <section className="code-project-intro" aria-label="Current project">
        <div><span className="code-overline">CURRENT PROJECT</span><h2>{project.name}</h2><p title={project.root}>{project.root}</p></div>
        <div className="code-project-state"><span className={`code-state-dot ${running ? 'is-running' : ''}`} />{running ? 'Local MCP ready' : snapshot.server.state === 'starting' ? 'Starting local MCP' : snapshot.server.state === 'error' ? 'MCP needs attention' : 'Local MCP stopped'}</div>
      </section>

      <div className="code-workspace-grid"><div className="code-workspace-main">
        <section className="code-connect" aria-labelledby="code-connect-heading">
          <span className="code-overline">CONNECT AI</span><h2 id="code-connect-heading">Continue in your AI client</h2>
          <p>Start the local server, connect your client using the instructions, then ask it to work on <strong>{project.name}</strong>. MCP Code records project, change and task events and keeps file changes behind local approval.</p>
          <div className="code-connect-actions">
            {!running && <button type="button" className="code-primary-action" disabled={busy || snapshot.server.state === 'starting'} onClick={onStartMcp}><Play size={15} />{snapshot.server.state === 'starting' ? 'Starting…' : 'Start local MCP'}</button>}
            <button type="button" className={running ? 'code-primary-action' : 'code-secondary-action'} onClick={onConnections}><Link2 size={15} /> Connection guide <ArrowRight size={15} /></button>
            <button type="button" className="code-secondary-action" onClick={onOpenChatGPT}>Open ChatGPT <ArrowRight size={15} /></button>
          </div>
          {running && snapshot.server.endpoint && <button type="button" className="code-endpoint" onClick={onCopyEndpoint} title="Copy local endpoint"><span>Local endpoint</span><code>{snapshot.server.endpoint}</code><Clipboard size={14} aria-hidden="true" /></button>}
          <p className="code-client-note">{snapshot.server.client_seen ? 'An authorized local request was observed in this server session. ' : 'No authorized local request has been observed in this server session. '}The tunnel process is {tunnel?.state === 'process_running' ? 'running; remote connectivity remains unverified' : 'not running'}. This does not confirm a ChatGPT connection.</p>
        </section>

        <section className="code-activity" aria-labelledby="code-activity-heading"><div className="code-section-heading"><div><span className="code-overline">RECORDED LOCALLY</span><h2 id="code-activity-heading">Project activity</h2></div><button type="button" onClick={onActivity}>All activity <ArrowRight size={14} /></button></div>
          {projectEvents.length ? <ul>{projectEvents.slice(0, 6).map(event => <li key={event.id}><span className="code-event-mark" aria-hidden="true" /><span><strong>{event.kind.replaceAll('_', ' ')}</strong><small>{event.detail}</small></span><time dateTime={`${event.created_at.replace(' ', 'T')}Z`}>{recordedAt(event.created_at)}</time></li>)}</ul> : <div className="code-quiet-state"><Code2 size={20} aria-hidden="true" /><p>No project, change or task events recorded for this project yet.</p></div>}
        </section>
      </div>

      <aside className="code-workspace-side" aria-label="Project work status">
        <section className="code-work-group"><div className="code-section-heading"><div><span className="code-overline">NEEDS YOUR DECISION</span><h2>Approvals</h2></div></div>
          {pendingChanges.length + pendingTasks.length ? <><p>{pendingChanges.length} {pendingChanges.length === 1 ? 'change' : 'changes'} and {pendingTasks.length} {pendingTasks.length === 1 ? 'task' : 'tasks'} awaiting review in recent records.</p>{pendingChanges.length > 0 && <button type="button" onClick={onChanges}><GitBranch size={16} /> Review changes <ArrowRight size={14} /></button>}{pendingTasks.length > 0 && <button type="button" onClick={onTasks}><TerminalSquare size={16} /> Review tasks <ArrowRight size={14} /></button>}</> : <p className="code-all-clear"><Check size={15} /> No approvals in recent records for this project.</p>}
        </section>
        <section className="code-work-group"><div className="code-section-heading"><div><span className="code-overline">TASKS</span><h2>Recent work</h2></div><button type="button" onClick={onTasks}>Open <ArrowRight size={14} /></button></div>
          {activeTasks.length > 0 && <p className="code-work-active">{activeTasks.length} {activeTasks.length === 1 ? 'task is' : 'tasks are'} running.</p>}
          {projectTasks.length ? <ul className="code-task-list">{projectTasks.slice(0, 4).map(task => <li key={task.id}><span><strong>{task.task_key.replaceAll('_', ' ')}</strong><small>{recordedAt(task.created_at)}</small></span><em>{task.status.replaceAll('_', ' ')}</em></li>)}</ul> : <p>No tasks recorded for this project.</p>}
        </section>
        {snapshot.server.state === 'error' && <div className="code-server-error"><CircleAlert size={16} /><span>{snapshot.server.error ?? 'The local server needs attention.'}</span><button type="button" onClick={onConnections}>Details</button></div>}
      </aside></div>
    </>}
  </div>
}
