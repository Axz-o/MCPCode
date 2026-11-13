import { FolderPlus, Plus } from 'lucide-react'
import type { Project } from './api'
import type { AppearanceSettings } from './appearance'
import { ProjectGlyph } from './ProjectGlyph'
import type { ProjectAppearances } from './projectAppearance'

interface Props {
  projects: Project[]
  activeProjectId: number | null
  appearances: ProjectAppearances
  defaults: AppearanceSettings
  theme: 'light' | 'dark'
  onSelect: (project: Project) => void
  onAdd: () => void
}

export function SidebarProjectList({ projects, activeProjectId, appearances, defaults, theme, onSelect, onAdd }: Props) {
  return <section className="workspace-projects" aria-label="Projects in this workspace">
    <div className="workspace-projects-heading"><h2>Projects</h2><button type="button" onClick={onAdd} aria-label="Add project" title="Add project"><Plus size={16} /></button></div>
    {projects.length ? <div className="workspace-project-list">{projects.map(project => <button
      key={project.id}
      type="button"
      className="workspace-project"
      aria-current={project.id === activeProjectId ? 'true' : undefined}
      title={project.root}
      onClick={() => onSelect(project)}
    ><ProjectGlyph project={project} overrides={appearances} defaults={defaults} theme={theme} size={17} /><span className="workspace-project-copy"><strong>{project.name}</strong><small>{project.root}</small></span></button>)}</div>
      : <div className="workspace-project-empty"><FolderPlus size={17} aria-hidden="true" /><span>No projects yet</span><button type="button" onClick={onAdd}>Add a project</button></div>}
  </section>
}
