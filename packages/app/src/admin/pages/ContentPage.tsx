import { useState, useEffect, useRef, Fragment } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import ContentDialog from '../components/content/ContentDialog'
import ContentRow from '../components/content/ContentRow'
import { ContentRowOverlay, GroupBlockOverlay } from '../components/content/DragOverlays'
import GroupBlock from '../components/content/GroupBlock'
import GroupDialog from '../components/content/GroupDialog'
import {
  entryId, findContainerOf, getInsertPosition, moveToContainer, reorderInContainer, sortByStartDate,
  type GroupEntry, type RootEntry,
} from '../components/content/list-model'
import { useDialogSearchParam, dialogKey } from '../hooks/useDialogSearchParam'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  closestCenter,
  type DragStartEvent,
  type DragOverEvent,
  type DragEndEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { api, type ContentItem, type Group } from '../api/client'
import { useToast } from '../context/ToastContext'

export default function ContentPage() {
  const qc = useQueryClient()
  const { toast } = useToast()
  const { data: contentData, isLoading, dataUpdatedAt: contentUpdatedAt } = useQuery({ queryKey: ['admin-content'], queryFn: api.content.list })
  const { data: groupsData, dataUpdatedAt: groupsUpdatedAt } = useQuery({ queryKey: ['admin-groups'], queryFn: api.groups.list })
  const { data: sitesData } = useQuery({ queryKey: ['sites'], queryFn: api.sites.list })
  const availableSites = sitesData?.sites ?? []

  // ── Create/edit dialogs (spec 09): the open dialog is in the URL (FR-113) ──
  const dialogs = useDialogSearchParam()
  const dialog = dialogs.dialog
  const dataReady = !!contentData && !!groupsData
  const dialogItem = dialog?.kind === 'edit' ? contentData?.items.find(i => i.id === dialog.id) : undefined
  const dialogGroup = dialog?.kind === 'editGroup' ? groupsData?.groups.find(g => g.id === dialog.id) : undefined
  const missingTarget = dataReady && (
    (dialog?.kind === 'edit' && !dialogItem) || (dialog?.kind === 'editGroup' && !dialogGroup))

  useEffect(() => {
    if (!dialog || !dataReady) return
    if (missingTarget) {
      toast(dialog.kind === 'edit' ? 'Elementul nu mai există' : 'Grupul nu mai există', 'error')
      dialogs.strip()
      return
    }
    dialogs.normalizeDeepLink()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dialog && dialogKey(dialog), dataReady, missingTarget])

  // ── After-save landing (FR-112): expand, scroll into view, highlight, focus ──
  type Landing = { kind: 'item' | 'group'; id: string; savedAt: number }
  const [landing, setLanding] = useState<Landing | null>(null)
  const [highlight, setHighlight] = useState<{ kind: 'item' | 'group'; id: string } | null>(null)

  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set())
  const initialCollapseApplied = useRef(false)

  // Collapse all groups by default on first load
  useEffect(() => {
    if (!groupsData || initialCollapseApplied.current) return
    initialCollapseApplied.current = true
    setCollapsedGroups(new Set(groupsData.groups.map(g => g.id)))
  }, [groupsData])

  const toggleGroupCollapse = (id: string) =>
    setCollapsedGroups(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })

  const [rootEntries, setRootEntries] = useState<RootEntry[]>([])
  const rootEntriesRef = useRef<RootEntry[]>([])
  useEffect(() => { rootEntriesRef.current = rootEntries }, [rootEntries])

  const [activeId, setActiveId] = useState<UniqueIdentifier | null>(null)
  const [activeDragType, setActiveDragType] = useState<string | null>(null)
  const dragOriginRef = useRef<string | null>(null)
  const lastOverIdRef = useRef<string | null>(null)
  const activatorYRef = useRef<number | null>(null)

  // Build root entries from server data.
  // Groups and standalone items are interleaved by their respective orderPosition values
  // (groups.orderPosition for groups, content_items.orderPosition for standalone items).
  // When positions tie (e.g. initial data before first root-order call), standalone items
  // sort before groups to preserve the legacy behaviour.
  useEffect(() => {
    if (!contentData || !groupsData) return
    const items = contentData.items
    const allGroups = groupsData.groups

    type WithPos = RootEntry & { _pos: number; _isGroup: boolean }

    const combined: WithPos[] = [
      ...items
        .filter(i => !i.groupId)
        .map(item => ({ kind: 'item' as const, item, _pos: item.orderPosition, _isGroup: false })),
      ...allGroups.map(g => ({
        kind: 'group' as const,
        id: g.id,
        title: g.title,
        sites: g.sites ?? [],
        items: items
          .filter(i => i.groupId === g.id)
          .sort((a, b) => a.orderPosition - b.orderPosition),
        _pos: g.orderPosition,
        _isGroup: true,
      })),
    ]

    combined.sort((a, b) => a._pos !== b._pos ? a._pos - b._pos : (a._isGroup ? 1 : -1))
    setRootEntries(combined.map(({ _pos: _, _isGroup: __, ...e }) => e as RootEntry))
  }, [contentData, groupsData])

  const invalidate = () => qc.invalidateQueries({ queryKey: ['admin-content'] })

  const setContentCache = (items: ContentItem[]) =>
    qc.setQueryData(['admin-content'], { items })
  const setAllCache = (items: ContentItem[], groups: Group[]) => {
    qc.setQueryData(['admin-content'], { items })
    qc.setQueryData(['admin-groups'], { groups })
  }

  const deleteMut      = useMutation({ mutationFn: api.content.remove,      onSuccess: () => { invalidate(); toast('Element șters') } })
  const publishMut     = useMutation({ mutationFn: api.content.publish,     onSuccess: () => { invalidate(); toast('Publicat') } })
  const archiveMut     = useMutation({ mutationFn: api.content.archive,     onSuccess: () => { invalidate(); toast('Ascuns') } })
  const duplicateMut   = useMutation({ mutationFn: api.content.duplicate,   onSuccess: () => { invalidate(); toast('Element duplicat') } })

  const togglePublishMut = useMutation({
    mutationFn: ({ id, currentState }: { id: string; currentState: string }) =>
      currentState === 'published'
        ? api.content.update(id, { state: 'draft' })
        : api.content.publish(id),
    onMutate: async ({ id, currentState }) => {
      await qc.cancelQueries({ queryKey: ['admin-content'] })
      const previous = qc.getQueryData<{ items: ContentItem[] }>(['admin-content'])
      const newState = currentState === 'published' ? 'draft' : 'published'
      qc.setQueryData<{ items: ContentItem[] }>(['admin-content'], old =>
        old ? { items: old.items.map(i => i.id === id ? { ...i, state: newState } : i) } : old
      )
      return { previous }
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) qc.setQueryData(['admin-content'], context.previous)
      toast('Eroare la actualizarea stării')
    },
    onSuccess: (_data, { currentState }) => {
      invalidate()
      toast(currentState === 'published' ? 'Depublicat' : 'Publicat')
    },
  })
  const reorderMut     = useMutation({ mutationFn: api.content.reorder,     onSuccess: data => setContentCache(data.items) })
  const reorderRootMut = useMutation({ mutationFn: api.content.reorderRoot, onSuccess: data => setAllCache(data.items, data.groups) })

  const sortGroupChronologically = (groupId: string) => {
    setRootEntries(prev => prev.map(e => {
      if (e.kind !== 'group' || e.id !== groupId) return e
      const sorted = sortByStartDate(e.items)
      reorderMut.mutate(sorted.map(i => i.id))
      return { ...e, items: sorted }
    }))
  }
  const createGroupMut = useMutation({
    mutationFn: ({ title, sites, sectionPreview }: { title: string; sites: string[]; sectionPreview: boolean }) =>
      api.groups.create(title, sites, sectionPreview),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin-groups'] }); toast('Grup creat') },
  })
  const updateGroupMut = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: { title?: string; sites?: string[]; sectionPreview?: boolean } }) =>
      api.groups.update(id, patch),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin-groups'] }); toast('Grup actualizat') },
  })
  const deleteGroupMut = useMutation({
    mutationFn: (groupId: string) => api.groups.remove(groupId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-groups'] })
      qc.invalidateQueries({ queryKey: ['admin-content'] })
      toast('Grup șters')
    },
  })

  useEffect(() => {
    if (!landing || dialog) return
    const fresh = (landing.kind === 'item' ? contentUpdatedAt : groupsUpdatedAt) >= landing.savedAt
    if (landing.kind === 'item') {
      const item = contentData?.items.find(i => i.id === landing.id)
      // Not in the refreshed list (e.g. filtered out): focus stays on the trigger.
      if (!item) { if (fresh) setLanding(null); return }
      if (item.groupId && collapsedGroups.has(item.groupId)) {
        const groupId = item.groupId
        setCollapsedGroups(prev => { const next = new Set(prev); next.delete(groupId); return next })
        return
      }
    } else if (!groupsData?.groups.some(g => g.id === landing.id)) {
      if (fresh) setLanding(null)
      return
    }
    const prefix = landing.kind === 'item' ? 'content' : 'group'
    const block = document.querySelector<HTMLElement>(
      `[data-testid="${landing.kind === 'item' ? 'content-row' : 'group-block'}-${landing.id}"]`)
    if (!block) return // the list is rebuilt from the refreshed data in an effect; try again then
    block.scrollIntoView({ block: 'nearest' })
    document.querySelector<HTMLElement>(`[data-testid="${prefix}-name-${landing.id}"]`)?.focus({ preventScroll: true })
    setHighlight({ kind: landing.kind, id: landing.id })
    setLanding(null)
  }, [landing, dialog, contentData, groupsData, rootEntries, collapsedGroups, contentUpdatedAt, groupsUpdatedAt])

  useEffect(() => {
    if (!highlight) return
    const t = setTimeout(() => setHighlight(null), 2500)
    return () => clearTimeout(t)
  }, [highlight])

  const sensors = useSensors(useSensor(PointerSensor))

  const handleDragStart = ({ active, activatorEvent }: DragStartEvent) => {
    setActiveId(active.id)
    setActiveDragType(active.data.current?.type ?? 'item')
    dragOriginRef.current = findContainerOf(rootEntriesRef.current, active.id as string)
    lastOverIdRef.current = null
    const pt = activatorEvent as PointerEvent
    activatorYRef.current = typeof pt.clientY === 'number' ? pt.clientY : null
  }

  const handleDragOver = ({ active, over }: DragOverEvent) => {
    if (!over) return
    lastOverIdRef.current = over.id as string
    const overType = over.data.current?.type
    const activeType = active.data.current?.type
    const entries = rootEntriesRef.current

    const NON_GROUPABLE = ['video', 'richtext']

    // Items can't be dragged into groups by hovering the group-body droppable
    if (overType === 'group-body') {
      const targetGroupId = over.data.current?.groupId as string | undefined
      if (!targetGroupId) return
      const fromContainer = findContainerOf(entries, active.id as string)
      if (!fromContainer || fromContainer === targetGroupId) return
      // Groups can't be put into groups
      if (activeType === 'group') return
      // Video and richtext cards can't be dropped into groups
      if (NON_GROUPABLE.includes(active.data.current?.contentType)) return
      setRootEntries(prev => moveToContainer(prev, active.id as string, fromContainer, targetGroupId, null))
      return
    }

    const fromContainer = findContainerOf(entries, active.id as string)
    const toContainer   = findContainerOf(entries, over.id  as string)
    if (!fromContainer || !toContainer || fromContainer === toContainer) return

    // Whole group blocks stay at root level only
    if (activeType === 'group') return

    // Video and richtext cards can't be dropped into groups
    if (toContainer !== '__root__' && NON_GROUPABLE.includes(active.data.current?.contentType)) return

    // An item inside group G hovering over group G's own sortable header would
    // compute toContainer = '__root__', incorrectly ejecting the item from the group.
    if (fromContainer !== '__root__' && over.id === fromContainer) return

    setRootEntries(prev => moveToContainer(prev, active.id as string, fromContainer, toContainer, over.id as string))
  }

  const handleDragEnd = ({ active, over, delta }: DragEndEvent) => {
    const origin = dragOriginRef.current
    const rawOverId = (over?.id as string | undefined) ?? lastOverIdRef.current
    const activatorY = activatorYRef.current
    setActiveId(null)
    setActiveDragType(null)
    dragOriginRef.current = null
    lastOverIdRef.current = null
    activatorYRef.current = null

    const entries = rootEntriesRef.current
    if (!rawOverId || !origin) return

    const current = findContainerOf(entries, active.id as string)
    if (!current) return

    // Resolve group-body droppable IDs (e.g. "<groupId>-body") to the group ID itself
    const resolvedOverId = rawOverId.endsWith('-body') ? rawOverId.slice(0, -5) : rawOverId

    // Same container → apply arrayMove and persist
    if (current === origin) {
      if (active.id === resolvedOverId) return

      // For root-level drags: if `over` is an item inside a group, snap to that group
      let overId = resolvedOverId
      if (current === '__root__') {
        const overContainer = findContainerOf(entries, overId)
        if (overContainer && overContainer !== '__root__') overId = overContainer
      }

      if (overId === active.id) return
      const overContainer = findContainerOf(entries, overId)
      if (overContainer !== current) return

      // Determine insert position using the 50% threshold:
      // compare the current pointer Y (activator start + total delta) against
      // the vertical midpoint of the over element.  This approach works reliably
      // in both real-browser drags and Cypress synthetic-event drags, unlike
      // active.rect.current.translated which can be inaccurate when DragOverlay
      // positioning is not measured correctly.
      let insertBefore = false
      if (over && activatorY !== null) {
        const pointerY = activatorY + delta.y
        insertBefore = getInsertPosition(over, pointerY) === 'before'
      }

      const newEntries = reorderInContainer(entries, current, active.id as string, overId, insertBefore)
      setRootEntries(newEntries)

      if (current === '__root__') {
        // Single call: send all root entries (groups + standalone items) in new order
        reorderRootMut.mutate(newEntries.map(e => ({
          id: entryId(e),
          kind: e.kind === 'item' ? 'item' as const : 'group' as const,
        })))
      } else {
        // Within-group: only send items belonging to this group
        const groupEntry = newEntries.find(e => e.kind === 'group' && e.id === current) as GroupEntry | undefined
        if (groupEntry) reorderMut.mutate(groupEntry.items.map(i => i.id))
      }
      return
    }

    // Cross-container → already moved by onDragOver; persist all changes atomically.
    // All requests run in parallel; on completion the query cache is updated directly
    // from the responses so no additional GET is required.
    const itemId = active.id as string
    const targetGroupId = current === '__root__' ? null : current

    const rootPayload = entries.map(e => ({
      id: entryId(e),
      kind: e.kind === 'item' ? 'item' as const : 'group' as const,
    }))
    const targetGroup = targetGroupId
      ? entries.find(e => e.kind === 'group' && e.id === targetGroupId) as GroupEntry | undefined
      : null
    const sourceGroup = origin !== '__root__'
      ? entries.find(e => e.kind === 'group' && e.id === origin) as GroupEntry | undefined
      : null

    Promise.all([
      api.content.reorderRoot(rootPayload),
      api.content.update(itemId, { groupId: targetGroupId }),
      targetGroup?.items.length ? api.content.reorder(targetGroup.items.map(i => i.id)) : null,
      sourceGroup?.items.length ? api.content.reorder(sourceGroup.items.map(i => i.id)) : null,
    ] as const).then(([rootResult, patchedItem, tgResult, sgResult]) => {
      // Synthesize the final item list:
      // 1. rootResult has all items with updated root-level positions
      // 2. patchedItem has the correct groupId for the moved item
      // 3. tgResult/sgResult have correct within-group positions
      const itemMap = new Map(rootResult.items.map(i => [i.id, { ...i }]))
      itemMap.set(patchedItem.id, { ...itemMap.get(patchedItem.id)!, groupId: patchedItem.groupId })
      if (tgResult) for (const i of tgResult.items) itemMap.set(i.id, { ...itemMap.get(i.id)!, orderPosition: i.orderPosition })
      if (sgResult) for (const i of sgResult.items) itemMap.set(i.id, { ...itemMap.get(i.id)!, orderPosition: i.orderPosition })
      setAllCache(Array.from(itemMap.values()), rootResult.groups)
    })
  }

  const activeItem = activeId && activeDragType !== 'group'
    ? rootEntriesRef.current.flatMap(e => e.kind === 'item' ? [e.item] : e.items).find(i => i.id === activeId)
    : null
  const activeGroup = activeId && activeDragType === 'group'
    ? rootEntriesRef.current.find(e => e.kind === 'group' && e.id === activeId) as GroupEntry | undefined
    : undefined

  const groups = groupsData?.groups ?? []
  const rootIds = rootEntries.map(entryId)

  const groupEntries = rootEntries.filter(e => e.kind === 'group') as GroupEntry[]
  const allGroupsCollapsed = groupEntries.length > 0 && groupEntries.every(e => collapsedGroups.has(e.id))
  const toggleAllGroups = () => {
    if (allGroupsCollapsed) setCollapsedGroups(new Set())
    else setCollapsedGroups(new Set(groupEntries.map(e => e.id)))
  }

  return (
    <div className="p-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
        <h1 className="text-2xl font-bold">Conținut</h1>
        <div className="flex gap-2 flex-wrap">
          {groupEntries.length > 0 && (
            <button
              onClick={toggleAllGroups}
              data-testid="toggle-all-groups-btn"
              title={allGroupsCollapsed ? 'Extinde toate grupurile' : 'Restrânge toate grupurile'}
              className="px-4 py-2 theme-secondary text-xs tracking-widest uppercase font-content
                         hover:bg-(--surface-3) hover:text-(--accent) transition-colors">
              {allGroupsCollapsed ? <><ChevronDown size={14} className="inline" /> Extinde toate</> : <><ChevronUp size={14} className="inline" /> Restrânge toate</>}
            </button>
          )}
          <button
            onClick={() => dialogs.open({ kind: 'newGroup' })}
            data-testid="create-group-btn"
            className="px-4 py-2 theme-secondary text-xs tracking-widest uppercase font-content
                       hover:bg-(--surface-3) hover:text-(--accent) transition-colors">
            + Grup nou
          </button>
          <button
            onClick={() => dialogs.open({ kind: 'create', groupId: null })}
            data-testid="create-content-btn"
            className="px-4 py-2 theme-secondary text-xs tracking-widest uppercase font-content
                       hover:bg-(--surface-3) hover:text-(--accent) transition-colors">
            + Adaugă
          </button>
        </div>
      </div>

      {isLoading && <p className="text-(--muted) font-content text-sm">Se încarcă…</p>}

      <DndContext sensors={sensors} collisionDetection={closestCenter}
        onDragStart={handleDragStart} onDragOver={handleDragOver} onDragEnd={handleDragEnd}>
        <SortableContext items={rootIds} strategy={verticalListSortingStrategy}>
          <div data-testid="content-list" className="flex flex-col gap-2">
            {rootEntries.map(entry => (
              <Fragment key={entryId(entry)}>
                {entry.kind === 'item' ? (
                  <>
                    <ContentRow
                      item={entry.item}
                      dragData={{ type: 'item' }}
                      availableSites={availableSites}
                      highlighted={highlight?.kind === 'item' && highlight.id === entry.item.id}
                      onEdit={() => dialogs.open({ kind: 'edit', id: entry.item.id })}
                      onPublish={() => publishMut.mutate(entry.item.id)}
                      onArchive={() => archiveMut.mutate(entry.item.id)}
                      onDelete={() => { if (confirm('Muți acest element în arhivă?')) deleteMut.mutate(entry.item.id) }}
                      onDuplicate={() => duplicateMut.mutate(entry.item.id)}
                      onTogglePublish={() => togglePublishMut.mutate({ id: entry.item.id, currentState: entry.item.state })}
                    />
                  </>
                ) : (
                  <GroupBlock
                    entry={entry}
                    availableSites={availableSites}
                    isCollapsed={collapsedGroups.has(entry.id)}
                    onToggleCollapse={() => toggleGroupCollapse(entry.id)}
                    highlightedId={highlight?.id ?? null}
                    onEdit={item => dialogs.open({ kind: 'edit', id: item.id })}
                    onEditGroup={() => dialogs.open({ kind: 'editGroup', id: entry.id })}
                    onPublish={id => publishMut.mutate(id)}
                    onArchive={id => archiveMut.mutate(id)}
                    onDelete={id => { if (confirm('Muți acest element în arhivă?')) deleteMut.mutate(id) }}
                    onDuplicate={id => duplicateMut.mutate(id)}
                    onTogglePublish={(id, currentState) => togglePublishMut.mutate({ id, currentState })}
                    onDeleteGroup={() => {
                      if (confirm(`Ștergi grupul "${entry.title}"? Elementele din grup vor fi mutate în arhivă.`))
                        deleteGroupMut.mutate(entry.id)
                    }}
                    onAddContent={() => dialogs.open({ kind: 'create', groupId: entry.id })}
                    onSortChronological={() => sortGroupChronologically(entry.id)}
                  />
                )}
              </Fragment>
            ))}
          </div>
        </SortableContext>
        <DragOverlay>
          {activeGroup && <GroupBlockOverlay title={activeGroup.title} />}
          {activeItem  && <ContentRowOverlay item={activeItem} />}
        </DragOverlay>
      </DndContext>

      {dataReady && dialog?.kind === 'create' && (
        <ContentDialog
          key={dialogKey(dialog)}
          groups={groups}
          availableSites={availableSites}
          defaultGroupId={dialog.groupId && groups.some(g => g.id === dialog.groupId) ? dialog.groupId : undefined}
          onClose={dialogs.close}
          onSaved={saved => {
            invalidate()
            if (saved?.id) setLanding({ kind: 'item', id: saved.id, savedAt: Date.now() })
            dialogs.close()
          }}
        />
      )}
      {dialog?.kind === 'edit' && dialogItem && (
        <ContentDialog
          key={dialogKey(dialog)}
          item={dialogItem}
          groups={groups}
          availableSites={availableSites}
          onClose={dialogs.close}
          onSaved={() => {
            invalidate()
            setLanding({ kind: 'item', id: dialogItem.id, savedAt: Date.now() })
            dialogs.close()
          }}
        />
      )}
      {dataReady && dialog?.kind === 'newGroup' && (
        <GroupDialog
          key={dialogKey(dialog)}
          availableSites={availableSites}
          onSubmit={(title, sites, sectionPreview) => createGroupMut.mutateAsync({ title, sites, sectionPreview })}
          onClose={dialogs.close}
          onSaved={saved => {
            if (saved?.id) setLanding({ kind: 'group', id: saved.id, savedAt: Date.now() })
            dialogs.close()
          }}
        />
      )}
      {dialog?.kind === 'editGroup' && dialogGroup && (
        <GroupDialog
          key={dialogKey(dialog)}
          group={dialogGroup}
          availableSites={availableSites}
          onSubmit={(title, sites, sectionPreview) => updateGroupMut.mutateAsync({ id: dialogGroup.id, patch: { title, sites, sectionPreview } })}
          onClose={dialogs.close}
          onSaved={() => {
            setLanding({ kind: 'group', id: dialogGroup.id, savedAt: Date.now() })
            dialogs.close()
          }}
        />
      )}
    </div>
  )
}
