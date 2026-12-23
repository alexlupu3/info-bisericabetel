import { useRef } from 'react'
import { Settings } from 'lucide-react'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '../../../ui/Menu'
import { Tooltip } from '../../../ui/Tooltip'

/** Row menus of the Content page. Each trigger is named for its row (FR-133). */

const TRIGGER_CLASS = 'shrink-0 text-(--muted) hover:text-(--text) transition-colors p-1'

/**
 * Runs a menu action with focus already back on the menu button. The item that had focus is
 * removed as the menu closes, and a dialog the action opens returns focus to whatever had it.
 */
function useRowMenu() {
  const trigger = useRef<HTMLButtonElement>(null)
  const run = (action: () => void) => () => {
    trigger.current?.focus()
    action()
  }
  return { trigger, run }
}

export function ItemMenu({ itemId, title, itemState, onEdit, onDelete, onPublish, onArchive, onDuplicate }: {
  itemId: string
  title: string
  itemState: string
  onEdit: () => void
  onDelete: () => void
  onPublish: () => void
  onArchive: () => void
  onDuplicate: () => void
}) {
  const { trigger, run } = useRowMenu()
  return (
    <Menu>
      <Tooltip label={`Opțiuni: ${title}`}>
        <MenuTrigger ref={trigger} data-testid={`item-menu-trigger-${itemId}`} aria-label={`Opțiuni: ${title}`} className={TRIGGER_CLASS}>
          <Settings size={14} aria-hidden="true" />
        </MenuTrigger>
      </Tooltip>
      <MenuContent>
        {itemState === 'published'
          ? <MenuItem tone="warning" data-testid={`item-menu-hide-${itemId}`} onSelect={run(onArchive)}>Ascunde</MenuItem>
          : <MenuItem tone="success" data-testid={`item-menu-publish-${itemId}`} onSelect={run(onPublish)}>Publică</MenuItem>}
        <MenuItem data-testid={`item-menu-edit-${itemId}`} onSelect={run(onEdit)}>Editează</MenuItem>
        <MenuItem data-testid={`item-menu-duplicate-${itemId}`} onSelect={run(onDuplicate)}>Duplică</MenuItem>
        <MenuItem tone="danger" data-testid={`item-menu-delete-${itemId}`} data-agent-confirm={`Mută în arhivă „${title}”`} onSelect={run(onDelete)}>
          Șterge
        </MenuItem>
      </MenuContent>
    </Menu>
  )
}

export function GroupMenu({ groupId, title, onEdit, onDelete }: {
  groupId: string
  title: string
  onEdit: () => void
  onDelete: () => void
}) {
  const { trigger, run } = useRowMenu()
  return (
    <Menu>
      <Tooltip label={`Opțiuni grup: ${title}`}>
        <MenuTrigger ref={trigger} data-testid={`group-menu-trigger-${groupId}`} aria-label={`Opțiuni grup: ${title}`} className={TRIGGER_CLASS}>
          <Settings size={14} aria-hidden="true" />
        </MenuTrigger>
      </Tooltip>
      <MenuContent>
        <MenuItem data-testid={`group-menu-edit-${groupId}`} onSelect={run(onEdit)}>Editează</MenuItem>
        <MenuItem tone="danger" data-testid={`group-menu-delete-${groupId}`} data-agent-confirm={`Șterge grupul „${title}”`} onSelect={run(onDelete)}>
          Șterge grup
        </MenuItem>
      </MenuContent>
    </Menu>
  )
}
