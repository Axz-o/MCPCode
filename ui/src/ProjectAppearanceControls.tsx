import { useState } from 'react'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import { Check, MoreHorizontal, RotateCcw } from 'lucide-react'
import type { Project } from './api'
import type { AppearanceSettings, ProjectColor, ProjectIconName } from './appearance'
import { getProjectAppearance, projectColors, projectIcons, type ProjectAppearances, type ProjectAppearanceOverride } from './projectAppearance'

interface Props {
  project: Project
  overrides: ProjectAppearances
  defaults: AppearanceSettings
  onChange: (project: Project, patch: Partial<ProjectAppearanceOverride>) => void
  onReset: (project: Project) => void
}

export function ProjectAppearanceMenu({ project, overrides, defaults, onChange, onReset }: Props) {
  const [open, setOpen] = useState(false)
  const appearance = getProjectAppearance(project, overrides, defaults)
  return <DropdownMenu.Root open={open} onOpenChange={setOpen}>
    <DropdownMenu.Trigger className="project-options-trigger" type="button" aria-label={`Appearance options for ${project.name}`} onClick={event => event.stopPropagation()}><MoreHorizontal size={18} /></DropdownMenu.Trigger>
    <DropdownMenu.Portal><DropdownMenu.Content className="project-options-menu" sideOffset={6} align="end" collisionPadding={12} onClick={event => event.stopPropagation()}>
      <DropdownMenu.Label className="project-options-heading">Folder color</DropdownMenu.Label>
      <div className="project-options-colors" role="group" aria-label={`Folder color for ${project.name}`}>{projectColors.map(color => <button key={color.id} type="button" title={color.label} aria-label={color.label} aria-pressed={!appearance.customAccent && appearance.palette.id === color.id} style={{ '--swatch-color': color.light, '--swatch-ink': color.lightInk } as React.CSSProperties} onClick={() => { onChange(project, { color: color.id, customAccent: undefined }); setOpen(false) }}>{!appearance.customAccent && appearance.palette.id === color.id && <Check size={13} />}</button>)}</div>
      <DropdownMenu.Separator className="project-options-divider" />
      <DropdownMenu.Item className="project-options-item" onSelect={() => onReset(project)}><RotateCcw size={15} /> Restore default appearance</DropdownMenu.Item>
    </DropdownMenu.Content></DropdownMenu.Portal>
  </DropdownMenu.Root>
}

export function ProjectAppearanceEditor({ project, overrides, defaults, onChange, onReset }: Props) {
  const appearance = getProjectAppearance(project, overrides, defaults)
  const saved = overrides[String(project.id)]?.root === project.root ? overrides[String(project.id)] : undefined
  return <section className="project-appearance-editor" aria-labelledby="project-appearance-title"><div className="project-appearance-heading"><div><h3 id="project-appearance-title">Appearance</h3><p>Visible only inside MCP Code. Project files and system folders stay unchanged.</p></div><button type="button" onClick={() => onReset(project)} disabled={!saved}><RotateCcw size={14} /> Reset</button></div>
    <div className="project-appearance-row"><span>Folder color</span><div className="project-color-options" role="group" aria-label={`Folder color for ${project.name}`}>{projectColors.map(color => <button type="button" key={color.id} className="project-color-option" title={color.label} aria-label={color.label} aria-pressed={!appearance.customAccent && appearance.palette.id === color.id} style={{ '--swatch-color': color.light, '--swatch-ink': color.lightInk } as React.CSSProperties} onClick={() => onChange(project, { color: color.id, customAccent: undefined })}>{!appearance.customAccent && appearance.palette.id === color.id && <Check size={15} />}</button>)}</div></div>
    <div className="project-appearance-row"><span>Folder icon</span><div className="project-icon-options" role="group" aria-label={`Folder icon for ${project.name}`}>{projectIcons.map(item => { const Icon = item.component; return <button type="button" key={item.id} title={item.label} aria-label={item.label} aria-pressed={appearance.icon === item.id} onClick={() => onChange(project, { icon: item.id as ProjectIconName })}><Icon size={18} /></button> })}</div></div>
    <div className="project-appearance-row"><span>Custom accent</span><label className="project-custom-color"><input type="color" aria-label={`Custom accent for ${project.name}`} value={appearance.customAccent ?? '#7189a6'} onChange={event => onChange(project, { customAccent: event.target.value, color: appearance.palette.id as ProjectColor })} /><span>{appearance.customAccent ?? 'Choose color'}</span></label></div>
  </section>
}
