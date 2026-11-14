export type PreviewProject = { id: string; name: string; path: string; color: string; icon: 'folder' | 'code' | 'terminal' }
export type PreviewMessage =
  | { id: string; type: 'user' | 'assistant'; text: string; time: string }
  | { id: string; type: 'work'; label: string; detail: string }
  | { id: string; type: 'change'; files: string[] }
export type PreviewConversation = { id: string; title: string; excerpt: string; time: string; projectId: string; unread?: boolean; messages: PreviewMessage[] }

export const initialProjects: PreviewProject[] = [
  { id: 'mcp', name: 'MCP Code', path: 'D:\\Pulpit\\MCPCode', color: '#8eacd5', icon: 'code' },
  { id: 'atlas', name: 'Atlas CLI', path: 'D:\\Projects\\atlas-cli', color: '#b1a18f', icon: 'terminal' },
  { id: 'notes', name: 'Field Notes', path: 'D:\\Projects\\field-notes', color: '#97b7a3', icon: 'folder' },
]

export const initialConversations: PreviewConversation[] = [
  {
    id: 'picker', title: 'Project picker', excerpt: 'A clearer folder selection', time: '14:25', projectId: 'mcp', unread: true,
    messages: [
      { id: '1', type: 'user', text: 'Can you make the project picker easier to scan without changing permissions?', time: '14:18' },
      { id: '2', type: 'assistant', text: 'Yes. I would put recent folders first, keep each path on a quiet second line, and make the active project unmistakable. Permissions and approvals stay where they are.', time: '14:19' },
      { id: '3', type: 'work', label: 'Reviewing project navigation', detail: '3 interface files' },
      { id: '4', type: 'assistant', text: 'The change is small: one clearer project list and a picker that opens with search ready. Arrow keys, Enter and Escape remain available.', time: '14:25' },
      { id: '5', type: 'change', files: ['ui/src/WorkspaceSidebar.tsx', 'ui/src/ProjectPopover.tsx'] },
    ],
  },
  {
    id: 'readme', title: 'README wording', excerpt: 'Shorter setup steps for new users', time: 'Yesterday', projectId: 'mcp',
    messages: [
      { id: '1', type: 'user', text: 'The first-run instructions feel too long. Can we make them easier to follow?', time: '10:07' },
      { id: '2', type: 'assistant', text: 'I would lead with three actions: choose a folder, connect an AI provider, then start a conversation. Detailed MCP setup can follow in a separate section.', time: '10:08' },
    ],
  },
  {
    id: 'tests', title: 'Test run notes', excerpt: 'Summarize the failed checks', time: 'Mon', projectId: 'atlas',
    messages: [
      { id: '1', type: 'user', text: 'Summarize the failing checks for the release notes.', time: '09:42' },
      { id: '2', type: 'assistant', text: 'I can summarize results you share here. This sample conversation has no access to a test runner.', time: '09:43' },
    ],
  },
]
