import { useState } from 'react'
import type { BotAvatarState } from 'bot-avatars'
import { Bot, Check, Monitor, Moon, Sun } from 'lucide-react'
import type { AppearanceSettings } from './appearance'
import { projectColors, projectIcons } from './projectAppearance'
import { MicoAvatar } from './MicoAvatar'
import { MicoPlayground } from './MicoPlayground'
import { AnimatedSegmentedControl } from './AnimatedSegmentedControl'
import { swatchStyle } from './projectStyle'

type InterfaceMode = 'simple' | 'advanced'

interface Props {
  value: AppearanceSettings
  mode: InterfaceMode
  onChange: (patch: Partial<AppearanceSettings>) => void
  onModeChange: (mode: InterfaceMode) => void
}

function Choice<T extends string>({ label, options, value, onChange, reducedMotion }: { label: string; options: { id: T; name: string; icon?: typeof Sun }[]; value: T; onChange: (value: T) => void; reducedMotion: boolean }) {
  return <AnimatedSegmentedControl label={label} options={options.map(option => ({ value: option.id, label: option.name, icon: option.icon }))} value={value} onChange={onChange} reducedMotion={reducedMotion} className="appearance-choice" />
}

function Row({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return <div className="appearance-row"><div className="appearance-row-copy"><strong>{title}</strong><p>{description}</p></div><div className="appearance-row-control">{children}</div></div>
}

export function AppearanceSettingsView({ value, mode, onChange, onModeChange }: Props) {
  const [micoPreview, setMicoPreview] = useState<BotAvatarState>('default')
  return <div className="appearance-settings-view">
    <header className="appearance-page-header"><h1>Settings</h1><p>Choose how MCP Code looks and feels on this device.</p></header>
    <section className="appearance-group" aria-labelledby="appearance-style-heading"><div className="appearance-group-heading"><h2 id="appearance-style-heading">Interface</h2><p>Style and theme are independent.</p></div>
      <Row title="Visual style" description="The same workspace and tools in two visual treatments."><Choice label="Visual style" value={value.style} onChange={style => onChange({ style })} reducedMotion={value.reducedMotion} options={[{ id: 'native', name: 'macOS Native' }, { id: 'liquid', name: 'iOS Liquid' }]} /></Row>
      <Row title="Theme" description="Follow the system or set a theme for MCP Code."><Choice label="Theme" value={value.theme} onChange={theme => onChange({ theme })} reducedMotion={value.reducedMotion} options={[{ id: 'system', name: 'System', icon: Monitor }, { id: 'light', name: 'Light', icon: Sun }, { id: 'dark', name: 'Dark', icon: Moon }]} /></Row>
      <Row title="Workspace mode" description="Advanced reveals the complete MCP toolset."><Choice label="Workspace mode" value={mode} onChange={onModeChange} reducedMotion={value.reducedMotion} options={[{ id: 'simple', name: 'Simple' }, { id: 'advanced', name: 'Advanced' }]} /></Row>
      <Row title="Accent" description="Used for selection and primary controls."><div className="appearance-accent-list" role="group" aria-label="Accent color">{([['blue', '#4b75ad'], ['teal', '#418b83'], ['plum', '#816c9f'], ['graphite', '#737984']] as const).map(([id, color]) => <button type="button" key={id} className="appearance-accent" style={{ background: color }} aria-label={`${id} accent`} aria-pressed={value.accent === id} onClick={() => onChange({ accent: id })}>{value.accent === id && <Check size={15} strokeWidth={2.4} />}</button>)}</div></Row>
    </section>
    <section className="appearance-group" aria-labelledby="appearance-reading-heading"><div className="appearance-group-heading"><h2 id="appearance-reading-heading">Reading and motion</h2><p>Changes apply immediately.</p></div>
      <Row title="Text size" description="Increase the size of navigation, labels and body text."><Choice label="Text size" value={value.typeSize} onChange={typeSize => onChange({ typeSize })} reducedMotion={value.reducedMotion} options={[{ id: 'standard', name: 'Standard' }, { id: 'large', name: 'Larger' }]} /></Row>
      <Row title="Density" description="Adjust spacing in lists and controls."><Choice label="Density" value={value.density} onChange={density => onChange({ density })} reducedMotion={value.reducedMotion} options={[{ id: 'comfortable', name: 'Comfortable' }, { id: 'compact', name: 'Compact' }]} /></Row>
      <Row title="Motion" description="Choose subtle transitions or fluid expansion."><Choice label="Motion intensity" value={value.motionIntensity} onChange={motionIntensity => onChange({ motionIntensity })} reducedMotion={value.reducedMotion} options={[{ id: 'subtle', name: 'Subtle' }, { id: 'fluid', name: 'Fluid' }]} /></Row>
      <Row title="Reduce motion" description="Suppress movement while keeping state changes clear."><button type="button" className={`appearance-toggle ${value.reducedMotion ? 'on' : ''}`} role="switch" aria-checked={value.reducedMotion} aria-label="Reduce motion" onClick={() => onChange({ reducedMotion: !value.reducedMotion })}><span /></button></Row>
      <Row title="Mico" description="Show Mico on Home. Preview states here without starting a task."><div className="appearance-mico-preview"><MicoAvatar state={micoPreview} size={52} reducedMotion={value.reducedMotion} label={`Mico preview: ${micoPreview}. Activate to jump.`} /><AnimatedSegmentedControl label="Mico preview state" options={[{ value: 'default', label: 'Idle' }, { value: 'working', label: 'Working' }, { value: 'sleeping', label: 'Sleeping' }]} value={micoPreview} onChange={setMicoPreview} reducedMotion={value.reducedMotion} className="mico-preview-states" /><button type="button" className={`appearance-toggle ${value.botAvatar ? 'on' : ''}`} role="switch" aria-checked={value.botAvatar} aria-label="Show Mico on Home" onClick={() => onChange({ botAvatar: !value.botAvatar })}><span /></button></div></Row>
    </section>
    {import.meta.env.DEV && <MicoPlayground reducedMotion={value.reducedMotion} />}
    <section className="appearance-group" aria-labelledby="appearance-projects-heading"><div className="appearance-group-heading"><h2 id="appearance-projects-heading">New project appearance</h2><p>Projects can override these defaults in their own settings.</p></div>
      <Row title="Folder color" description="Default color for projects without a custom choice."><div className="project-color-options" role="group" aria-label="Default project color">{projectColors.map(color => <button type="button" key={color.id} className="project-color-option" title={color.label} aria-label={color.label} aria-pressed={value.defaultProjectColor === color.id} style={swatchStyle(color.light, color.lightInk)} onClick={() => onChange({ defaultProjectColor: color.id })}>{value.defaultProjectColor === color.id && <Check size={15} />}</button>)}</div></Row>
      <Row title="Folder icon" description="A visual hint inside MCP Code only."><div className="project-icon-options" role="group" aria-label="Default project icon">{projectIcons.map(item => { const Icon = item.component; return <button type="button" key={item.id} title={item.label} aria-label={item.label} aria-pressed={value.defaultProjectIcon === item.id} onClick={() => onChange({ defaultProjectIcon: item.id })}><Icon size={18} /></button> })}</div></Row>
    </section>
    <p className="appearance-storage-note"><Bot size={15} /> Appearance preferences stay on this device. Project files and operating system folders are unchanged.</p>
  </div>
}
